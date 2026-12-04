"""FastAPI endpoints for starting, approving, and inspecting agent threads."""

from __future__ import annotations

import hmac
import os

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictStr

from agent.runtime import AgentRuntime, AgentState


class RunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    request: StrictStr = Field(min_length=1, max_length=4000)


class ResumeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    approved: StrictBool
    reviewer_note: StrictStr = Field(default="", max_length=1000)


def create_app(
    runtime: AgentRuntime | None = None,
    *,
    reviewer_token: str | None = None,
) -> FastAPI:
    agent_runtime = runtime or AgentRuntime()
    configured_reviewer_token = (
        reviewer_token if reviewer_token is not None else os.getenv("FLAVYO_REVIEWER_TOKEN")
    )
    app = FastAPI(
        title="Flavyo Order Agent",
        description="A checkpointed dessert-ordering agent with human approval for writes.",
        version="1.0.0",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.state.agent_runtime = agent_runtime

    @app.post("/agent/run", response_model=AgentState)
    def run_agent(payload: RunRequest) -> AgentState:
        try:
            return agent_runtime.run(payload.request)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @app.post("/agent/resume/{thread_id}", response_model=AgentState)
    def resume_agent(
        thread_id: str,
        payload: ResumeRequest,
        x_reviewer_token: str | None = Header(default=None),
    ) -> AgentState:
        if payload.approved:
            if not configured_reviewer_token:
                raise HTTPException(
                    status_code=503,
                    detail="Order approval is disabled until FLAVYO_REVIEWER_TOKEN is configured.",
                )
            if not x_reviewer_token or not hmac.compare_digest(
                x_reviewer_token, configured_reviewer_token
            ):
                raise HTTPException(status_code=403, detail="A valid reviewer token is required.")
        try:
            return agent_runtime.resume(
                thread_id,
                approved=payload.approved,
                reviewer_note=payload.reviewer_note,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="Thread not found") from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc

    @app.get("/agent/threads/{thread_id}", response_model=AgentState)
    def get_thread(thread_id: str) -> AgentState:
        state = agent_runtime.get_thread(thread_id)
        if state is None:
            raise HTTPException(status_code=404, detail="Thread not found")
        return state

    return app


app = create_app()
