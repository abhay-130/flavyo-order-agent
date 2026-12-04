"""Checkpointed, bounded ReAct runtime for Flavyo ordering."""

from __future__ import annotations

import json
import os
import re
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field

from agent.tools import (
    MENU,
    MenuInventoryInput,
    OrderQuoteInput,
    PlaceOrderInput,
    calculate_order_quote,
    check_menu_inventory,
    place_confirmed_order,
)


class PlannerDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tool_name: str | None = None
    arguments: dict[str, Any] = Field(default_factory=dict)
    response: str | None = None


class Planner(Protocol):
    def plan(self, state: AgentState) -> PlannerDecision: ...


class TraceStep(BaseModel):
    model_config = ConfigDict(extra="forbid")

    step: int
    kind: Literal["planner", "tool", "approval"]
    tool_name: str | None = None
    arguments: dict[str, Any] = Field(default_factory=dict)
    result: Any = None
    status: str
    message: str | None = None
    timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class PendingToolCall(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tool_name: str
    arguments: dict[str, Any]


class AgentState(BaseModel):
    model_config = ConfigDict(extra="forbid")

    thread_id: str
    request: str
    status: Literal["running", "pending_approval", "completed", "rejected", "failed"] = "running"
    step_count: int = 0
    trace: list[TraceStep] = Field(default_factory=list)
    pending_tool: PendingToolCall | None = None
    last_tool_call_key: str | None = None
    final_answer: str | None = None
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    updated_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class ToolSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    input_model: type[BaseModel]
    function: Any
    requires_approval: bool = False


TOOL_SPECS: dict[str, ToolSpec] = {
    "check_menu_inventory": ToolSpec(input_model=MenuInventoryInput, function=check_menu_inventory),
    "calculate_order_quote": ToolSpec(input_model=OrderQuoteInput, function=calculate_order_quote),
    "place_confirmed_order": ToolSpec(
        input_model=PlaceOrderInput,
        function=place_confirmed_order,
        requires_approval=True,
    ),
}


class _ThreadStore:
    def __init__(self, path: str | Path) -> None:
        self.path = str(path)
        if self.path != ":memory:":
            Path(self.path).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._connection = sqlite3.connect(self.path, check_same_thread=False, timeout=10)
        self._connection.execute(
            "CREATE TABLE IF NOT EXISTS agent_threads "
            "(thread_id TEXT PRIMARY KEY, state_json TEXT NOT NULL, updated_at TEXT NOT NULL)"
        )
        self._connection.commit()

    def save(self, state: AgentState) -> None:
        state.updated_at = datetime.now(timezone.utc).isoformat()
        payload = state.model_dump_json()
        with self._lock:
            self._connection.execute(
                "INSERT INTO agent_threads(thread_id, state_json, updated_at) VALUES (?, ?, ?) "
                "ON CONFLICT(thread_id) DO UPDATE SET "
                "state_json=excluded.state_json, updated_at=excluded.updated_at",
                (state.thread_id, payload, state.updated_at),
            )
            self._connection.commit()

    def get(self, thread_id: str) -> AgentState | None:
        with self._lock:
            row = self._connection.execute(
                "SELECT state_json FROM agent_threads WHERE thread_id = ?", (thread_id,)
            ).fetchone()
        return AgentState.model_validate_json(row[0]) if row else None


class MockPlanner:
    """Deterministic offline planner used by tests and local development."""

    def plan(self, state: AgentState) -> PlannerDecision:
        tool_steps = [step for step in state.trace if step.kind == "tool"]
        inventory_steps = [step for step in tool_steps if step.tool_name == "check_menu_inventory"]
        quote_steps = [step for step in tool_steps if step.tool_name == "calculate_order_quote"]
        order_steps = [step for step in tool_steps if step.tool_name == "place_confirmed_order"]

        if not inventory_steps:
            return PlannerDecision(
                tool_name="check_menu_inventory",
                arguments={"item_name": _requested_menu_item(state.request)},
            )

        latest_inventory = inventory_steps[-1]
        if not latest_inventory.result.get("ok"):
            return PlannerDecision(
                tool_name="check_menu_inventory",
                arguments={"item_name": _fallback_menu_item()},
            )

        selected_item = latest_inventory.result["item"]
        if not quote_steps:
            return PlannerDecision(
                tool_name="calculate_order_quote",
                arguments={"items": [_order_line_from_request(state.request, selected_item)]},
            )

        latest_quote = quote_steps[-1]
        if not latest_quote.result.get("ok"):
            issues = latest_quote.result.get("issues", [])
            item = _fallback_menu_item()
            toppings = [
                topping
                for topping in _requested_toppings(state.request)
                if all(
                    issue.get("field") != "toppings"
                    or topping not in issue.get("error", "")
                    for issue in issues
                )
            ]
            return PlannerDecision(
                tool_name="calculate_order_quote",
                arguments={
                    "items": [
                        {
                            "item_name": item,
                            "quantity": _requested_quantity(state.request),
                            "toppings": toppings,
                            "base": "Waffle Cone",
                        }
                    ]
                },
            )

        if not order_steps:
            quote = latest_quote.result
            return PlannerDecision(
                tool_name="place_confirmed_order",
                arguments={
                    "customer_name": _customer_name(state.request),
                    "items": quote["items"],
                    "quote_id": quote["quote_id"],
                    "total": quote["total"],
                },
            )

        result = order_steps[-1].result
        if result.get("ok"):
            return PlannerDecision(
                response=(
                    f"Your Flavyo order {result['order_id']} is confirmed for "
                    f"${result['total']:.2f}. {result['message']}"
                )
            )
        return PlannerDecision(response=f"I could not place the order: {result.get('error', 'unknown error')}")


class GeminiPlanner:
    """Gemini function-calling adapter. The deterministic planner remains the offline default."""

    _FUNCTIONS = [
        {
            "name": "check_menu_inventory",
            "description": "Check Flavyo menu stock. Use this before quoting an order.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "item_name": {"type": "STRING", "description": "Exact menu item name"},
                    "category": {"type": "STRING", "description": "Optional menu category"},
                },
            },
        },
        {
            "name": "calculate_order_quote",
            "description": "Validate dessert choices and return an itemized total and discount.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "items": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "item_name": {"type": "STRING"},
                                "quantity": {"type": "INTEGER"},
                                "toppings": {"type": "ARRAY", "items": {"type": "STRING"}},
                                "base": {"type": "STRING"},
                            },
                            "required": ["item_name"],
                        },
                    }
                },
                "required": ["items"],
            },
        },
        {
            "name": "place_confirmed_order",
            "description": "Request approval-gated placement of the quoted order.",
            "parameters": {
                "type": "OBJECT",
                "properties": {
                    "customer_name": {"type": "STRING"},
                    "items": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "item_name": {"type": "STRING"},
                                "quantity": {"type": "INTEGER"},
                                "toppings": {"type": "ARRAY", "items": {"type": "STRING"}},
                                "base": {"type": "STRING"},
                            },
                            "required": ["item_name"],
                        },
                    },
                    "quote_id": {"type": "STRING"},
                    "total": {"type": "NUMBER"},
                },
                "required": ["customer_name", "items", "quote_id", "total"],
            },
        },
    ]

    def __init__(self, api_key: str, model: str = "gemini-2.0-flash") -> None:
        from google import genai
        from google.genai import types

        self._client = genai.Client(api_key=api_key)
        self._types = types
        self._model = model

    def plan(self, state: AgentState) -> PlannerDecision:
        history = [
            f"Customer request: {state.request}",
            "Continue from the audit trail. Use tool feedback to correct invalid items. "
            "Never claim a write completed before its tool result. Return a concise final answer when done.",
        ]
        for step in state.trace:
            if step.kind == "tool":
                history.append(
                    f"Tool {step.tool_name} returned: {json.dumps(step.result, ensure_ascii=False)}"
                )
            elif step.kind == "approval":
                history.append(f"Human approval decision: {step.status}. {step.message or ''}")

        function_declarations = [
            self._types.FunctionDeclaration(
                name=function["name"],
                description=function["description"],
                parameters=function["parameters"],
            )
            for function in self._FUNCTIONS
        ]
        response = self._client.models.generate_content(
            model=self._model,
            contents="\n".join(history),
            config=self._types.GenerateContentConfig(
                tools=[self._types.Tool(function_declarations=function_declarations)]
            ),
        )
        for candidate in response.candidates or []:
            content = candidate.content
            if content is None:
                continue
            for part in content.parts or []:
                function_call = getattr(part, "function_call", None)
                if function_call and function_call.name:
                    return PlannerDecision(
                        tool_name=function_call.name,
                        arguments=dict(function_call.args or {}),
                    )
        if response.text:
            return PlannerDecision(response=response.text)
        return PlannerDecision(response="I could not produce a response for that request.")


class AgentRuntime:
    def __init__(
        self,
        planner: Planner | None = None,
        *,
        db_path: str | Path | None = None,
        max_steps: int = 6,
    ) -> None:
        if max_steps < 1:
            raise ValueError("max_steps must be at least 1")
        self.max_steps = max_steps
        self.planner = planner or _configured_planner()
        self._store = _ThreadStore(db_path or os.getenv("FLAVYO_AGENT_DB_PATH", "flavyo_agent.db"))
        self._run_lock = threading.RLock()

    def run(self, request: str) -> AgentState:
        clean_request = request.strip()
        if not clean_request:
            raise ValueError("request must not be empty")
        state = AgentState(thread_id=str(uuid.uuid4()), request=clean_request)
        self._store.save(state)
        with self._run_lock:
            return self._continue(state)

    def resume(self, thread_id: str, *, approved: bool, reviewer_note: str = "") -> AgentState:
        with self._run_lock:
            state = self.get_thread(thread_id)
            if state is None:
                raise KeyError(thread_id)
            if state.status != "pending_approval" or state.pending_tool is None:
                raise RuntimeError("thread has no pending approval")

            pending = state.pending_tool
            state.pending_tool = None
            if not approved:
                state.status = "rejected"
                state.final_answer = "The pending order was rejected and no order was placed."
                state.trace.append(
                    TraceStep(
                        step=state.step_count,
                        kind="approval",
                        status="rejected",
                        message=reviewer_note or "Rejected by reviewer.",
                        result={"tool_name": pending.tool_name, "executed": False},
                    )
                )
                self._store.save(state)
                return state

            state.trace.append(
                TraceStep(
                    step=state.step_count,
                    kind="approval",
                    status="approved",
                    message=reviewer_note or "Approved by reviewer.",
                    result={"tool_name": pending.tool_name, "executed": True},
                )
            )
            state.status = "running"
            self._execute_tool(state, pending.tool_name, pending.arguments)
            self._store.save(state)
            if state.status == "running":
                return self._continue(state)
            return state

    def get_thread(self, thread_id: str) -> AgentState | None:
        return self._store.get(thread_id)

    def _continue(self, state: AgentState) -> AgentState:
        state.status = "running"
        while state.status == "running":
            if state.step_count >= self.max_steps:
                state.status = "failed"
                state.final_answer = f"Stopped after reaching the {self.max_steps}-step limit."
                state.trace.append(
                    TraceStep(
                        step=state.step_count,
                        kind="planner",
                        status="max_steps",
                        message=state.final_answer,
                    )
                )
                self._store.save(state)
                break

            state.step_count += 1
            try:
                decision = self.planner.plan(state)
            except Exception as exc:
                state.status = "failed"
                state.final_answer = "The planner failed; inspect the execution trace for details."
                state.trace.append(
                    TraceStep(
                        step=state.step_count,
                        kind="planner",
                        status="error",
                        message=f"{type(exc).__name__}: {exc}",
                    )
                )
                self._store.save(state)
                break

            state.trace.append(
                TraceStep(
                    step=state.step_count,
                    kind="planner",
                    status="response" if decision.response is not None else "tool_call",
                    tool_name=decision.tool_name,
                    arguments=decision.arguments,
                    message=decision.response,
                )
            )
            if decision.response is not None:
                state.status = "completed"
                state.final_answer = decision.response
                self._store.save(state)
                break
            if decision.tool_name is None:
                state.status = "failed"
                state.final_answer = "Planner returned neither a tool call nor a final response."
                self._store.save(state)
                break

            tool = TOOL_SPECS.get(decision.tool_name)
            if tool is None:
                state.status = "failed"
                state.final_answer = f"Planner requested unknown tool '{decision.tool_name}'."
                state.trace.append(
                    TraceStep(
                        step=state.step_count,
                        kind="tool",
                        tool_name=decision.tool_name,
                        arguments=decision.arguments,
                        status="unknown_tool",
                        message=state.final_answer,
                    )
                )
                self._store.save(state)
                break

            call_key = json.dumps(
                {"tool_name": decision.tool_name, "arguments": decision.arguments},
                sort_keys=True,
                separators=(",", ":"),
            )
            if call_key == state.last_tool_call_key:
                state.status = "failed"
                state.final_answer = "Stopped a repeated tool call to prevent an agent loop."
                state.trace.append(
                    TraceStep(
                        step=state.step_count,
                        kind="tool",
                        tool_name=decision.tool_name,
                        arguments=decision.arguments,
                        status="duplicate_blocked",
                        message=state.final_answer,
                    )
                )
                self._store.save(state)
                break
            state.last_tool_call_key = call_key

            try:
                arguments = tool.input_model.model_validate(decision.arguments)
            except Exception as exc:
                state.trace.append(
                    TraceStep(
                        step=state.step_count,
                        kind="tool",
                        tool_name=decision.tool_name,
                        arguments=decision.arguments,
                        status="invalid_arguments",
                        result={"error": str(exc)},
                    )
                )
                self._store.save(state)
                continue

            validated_arguments = arguments.model_dump(mode="json", exclude_none=True)
            if tool.requires_approval:
                state.status = "pending_approval"
                state.pending_tool = PendingToolCall(
                    tool_name=decision.tool_name,
                    arguments=validated_arguments,
                )
                state.trace.append(
                    TraceStep(
                        step=state.step_count,
                        kind="tool",
                        tool_name=decision.tool_name,
                        arguments=validated_arguments,
                        status="approval_required",
                        message="Write tool paused; human approval is required before execution.",
                    )
                )
                self._store.save(state)
                break

            self._execute_tool(state, decision.tool_name, validated_arguments)
            self._store.save(state)
        return state

    def _execute_tool(self, state: AgentState, tool_name: str, arguments: dict[str, Any]) -> None:
        spec = TOOL_SPECS[tool_name]
        try:
            validated = spec.input_model.model_validate(arguments)
            result = spec.function(validated)
        except Exception as exc:
            state.trace.append(
                TraceStep(
                    step=state.step_count,
                    kind="tool",
                    tool_name=tool_name,
                    arguments=arguments,
                    status="execution_error",
                    result={"error": f"{type(exc).__name__}: {exc}"},
                )
            )
            return
        state.trace.append(
            TraceStep(
                step=state.step_count,
                kind="tool",
                tool_name=tool_name,
                arguments=arguments,
                status="succeeded" if result.get("ok") else "tool_error",
                result=result,
            )
        )


def _configured_planner() -> Planner:
    api_key = os.getenv("GEMINI_API_KEY")
    return GeminiPlanner(api_key) if api_key else MockPlanner()


def _fallback_menu_item() -> str:
    return next(
        name
        for name, details in MENU.items()
        if details["category"] == "ice_cream" and details["stock"] > 0
    )


def _requested_menu_item(request: str) -> str:
    lowered = request.casefold()
    candidates = [
        name
        for name, details in MENU.items()
        if details["category"] in {"ice_cream", "waffle"} and name.casefold() in lowered
    ]
    if candidates:
        return max(candidates, key=len)
    match = re.search(
        r"(?:flavou?r|ice cream|scoop of|order)\s+(?:called\s+)?[\"']?([a-z][a-z0-9 -]{1,39})",
        request,
        flags=re.IGNORECASE,
    )
    if not match:
        return _fallback_menu_item()
    value = re.split(
        r"\b(?:with|in|on|and|for|please|topped|served)\b|[,.;!?]",
        match.group(1),
        maxsplit=1,
        flags=re.IGNORECASE,
    )[0].strip(" \"'")
    return value or _fallback_menu_item()


def _requested_quantity(request: str) -> int:
    match = re.search(r"\b(\d+)\s+(?:scoops?|orders?|servings?)\b", request, flags=re.IGNORECASE)
    return min(max(int(match.group(1)), 1), 20) if match else 1


def _requested_toppings(request: str) -> list[str]:
    lowered = request.casefold()
    return [
        name
        for name, details in MENU.items()
        if details["category"] == "topping"
        and details["stock"] > 0
        and name.casefold() in lowered
    ][:3]


def _order_line_from_request(request: str, item_name: str) -> dict[str, Any]:
    lowered = request.casefold()
    selected_base = next(
        (
            name
            for name, details in MENU.items()
            if details["category"] == "base"
            and details["stock"] > 0
            and name.casefold() in lowered
        ),
        "Waffle Cone" if MENU[item_name]["category"] == "ice_cream" else None,
    )
    return {
        "item_name": item_name,
        "quantity": _requested_quantity(request),
        "toppings": _requested_toppings(request),
        "base": selected_base,
    }


def _customer_name(request: str) -> str:
    match = re.search(r"\bfor\s+([A-Z][a-zA-Z'-]{1,39})\b", request)
    return match.group(1) if match else "Guest"
