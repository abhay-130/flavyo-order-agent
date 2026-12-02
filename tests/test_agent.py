from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from agent.runtime import AgentRuntime, MockPlanner, PlannerDecision
from api.main import create_app


def make_runtime(tmp_path: Path, *, planner=None, max_steps: int = 6) -> AgentRuntime:
    return AgentRuntime(
        planner=planner or MockPlanner(),
        db_path=tmp_path / "threads.sqlite3",
        max_steps=max_steps,
    )


def test_mock_planner_corrects_invalid_flavor_from_inventory_feedback(tmp_path: Path) -> None:
    runtime = make_runtime(tmp_path)

    state = runtime.run("Please order one scoop of flavor Unicorn Dream in a waffle cone.")

    inventory_results = [
        step.result for step in state.trace
        if step.kind == "tool" and step.tool_name == "check_menu_inventory"
    ]
    assert inventory_results[0]["ok"] is False
    assert "Madagascar Vanilla" in inventory_results[0]["available_items"]
    assert inventory_results[1]["ok"] is True
    assert inventory_results[1]["item"] == "Madagascar Vanilla"
    assert state.status == "pending_approval"
    quote = next(
        step.result
        for step in state.trace
        if step.kind == "tool" and step.tool_name == "calculate_order_quote"
    )
    assert quote["items"][0]["item_name"] == "Madagascar Vanilla"


def test_place_order_always_pauses_for_human_approval(tmp_path: Path) -> None:
    runtime = make_runtime(tmp_path)

    state = runtime.run("I would like one scoop of Dark Chocolate.")

    assert state.status == "pending_approval"
    assert state.pending_tool is not None
    assert state.pending_tool.tool_name == "place_confirmed_order"
    assert any(step.status == "approval_required" for step in state.trace)
    assert not any(
        step.tool_name == "place_confirmed_order" and step.status in {"succeeded", "tool_error"}
        for step in state.trace
    )


def test_resume_executes_order_only_after_approval(tmp_path: Path) -> None:
    runtime = make_runtime(tmp_path)
    paused = runtime.run("Order one scoop of Madagascar Vanilla for Alex.")

    completed = runtime.resume(
        paused.thread_id,
        approved=True,
        reviewer_note="Verified the quote with the customer.",
    )

    assert completed.status == "completed"
    assert completed.pending_tool is None
    assert any(step.kind == "approval" and step.status == "approved" for step in completed.trace)
    order = next(
        step.result
        for step in completed.trace
        if step.tool_name == "place_confirmed_order" and step.status == "succeeded"
    )
    assert order["customer_name"] == "Alex"
    assert "no payment was charged" in order["message"]


def test_resume_rejection_never_executes_order(tmp_path: Path) -> None:
    runtime = make_runtime(tmp_path)
    paused = runtime.run("Order one scoop of Strawberry Basil.")

    rejected = runtime.resume(paused.thread_id, approved=False, reviewer_note="Customer cancelled.")

    assert rejected.status == "rejected"
    assert rejected.pending_tool is None
    assert rejected.final_answer == "The pending order was rejected and no order was placed."
    assert not any(
        step.tool_name == "place_confirmed_order" and step.status in {"succeeded", "tool_error"}
        for step in rejected.trace
    )
    persisted = runtime.get_thread(paused.thread_id)
    assert persisted is not None and persisted.status == "rejected"


class RepeatingPlanner:
    def plan(self, state) -> PlannerDecision:
        return PlannerDecision(
            tool_name="check_menu_inventory",
            arguments={"item_name": "Madagascar Vanilla"},
        )


class ChangingPlanner:
    def plan(self, state) -> PlannerDecision:
        return PlannerDecision(
            tool_name="check_menu_inventory",
            arguments={"category": "ice_cream" if state.step_count % 2 else "topping"},
        )


def test_duplicate_tool_call_is_blocked(tmp_path: Path) -> None:
    runtime = make_runtime(tmp_path, planner=RepeatingPlanner(), max_steps=6)

    state = runtime.run("Check inventory.")

    assert state.status == "failed"
    assert any(step.status == "duplicate_blocked" for step in state.trace)


def test_max_steps_stops_non_repeating_planner(tmp_path: Path) -> None:
    runtime = make_runtime(tmp_path, planner=ChangingPlanner(), max_steps=2)

    state = runtime.run("Check inventory.")

    assert state.status == "failed"
    assert state.step_count == 2
    assert any(step.status == "max_steps" for step in state.trace)


def test_api_can_pause_resume_and_inspect_thread(tmp_path: Path) -> None:
    client = TestClient(create_app(make_runtime(tmp_path), reviewer_token="test-reviewer-token"))

    started = client.post("/agent/run", json={"request": "Order one scoop of Pistachio."})
    assert started.status_code == 200
    thread_id = started.json()["thread_id"]
    assert started.json()["status"] == "pending_approval"

    resumed = client.post(
        f"/agent/resume/{thread_id}",
        json={"approved": True, "reviewer_note": "Approved."},
        headers={"X-Reviewer-Token": "test-reviewer-token"},
    )
    assert resumed.status_code == 200
    assert resumed.json()["status"] == "completed"

    inspected = client.get(f"/agent/threads/{thread_id}")
    assert inspected.status_code == 200
    assert inspected.json()["trace"][-1]["kind"] == "planner"


def test_api_refuses_approval_without_valid_reviewer_token(tmp_path: Path) -> None:
    client = TestClient(create_app(make_runtime(tmp_path), reviewer_token="reviewer-secret"))
    started = client.post("/agent/run", json={"request": "Order one scoop of Dark Chocolate."})
    thread_id = started.json()["thread_id"]

    denied = client.post(
        f"/agent/resume/{thread_id}",
        json={"approved": True},
        headers={"X-Reviewer-Token": "not-the-token"},
    )

    assert denied.status_code == 403
    still_pending = client.get(f"/agent/threads/{thread_id}")
    assert still_pending.json()["status"] == "pending_approval"


def test_runtime_state_survives_runtime_recreation(tmp_path: Path) -> None:
    db_path = tmp_path / "durable.sqlite3"
    first_runtime = AgentRuntime(db_path=db_path)
    paused = first_runtime.run("Order one scoop of Dark Chocolate.")

    restored_runtime = AgentRuntime(db_path=db_path)
    restored = restored_runtime.get_thread(paused.thread_id)

    assert restored is not None
    assert restored.status == "pending_approval"
    assert restored.pending_tool == paused.pending_tool
