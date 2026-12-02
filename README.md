# Flavyo Order Agent

An original, stateful ReAct service for Flavyo artisan ice cream and waffle orders. The runtime checks a local menu, validates customizations, calculates a quote and discount, then stops at a durable human-approval checkpoint before attempting the order write. The local order adapter is a demo: it does not charge a payment method or contact a kitchen.

**Author:** Abhay Kishor · IIT Roorkee · [abhaykishor.me](https://abhaykishor.me)

## Workflow

```mermaid
stateDiagram-v2
    [*] --> Planning
    Planning --> ToolValidation: tool call
    ToolValidation --> ToolExecution: schema valid / read tool
    ToolValidation --> Planning: malformed args / correction feedback
    ToolExecution --> Planning: inventory or quote result
    ToolExecution --> ApprovalCheckpoint: place_confirmed_order
    ApprovalCheckpoint --> Rejected: reviewer rejects
    ApprovalCheckpoint --> WriteExecution: reviewer approves
    WriteExecution --> Planning: order result
    Planning --> Completed: final response
    Planning --> Failed: max steps / repeated call / planner failure
    Rejected --> [*]
    Completed --> [*]
    Failed --> [*]
```

Each thread is serialized to SQLite after state transitions. The trace records planner decisions, validated tool calls, results, errors, reviewer decisions, and timestamps. Restarting the process does not discard an approval checkpoint.

## Tools and guardrails

- `check_menu_inventory` reports in-stock menu items and gives available alternatives for misspellings or unavailable items.
- `calculate_order_quote` validates quantities, bases, topping availability, and incompatible topping pairs. Orders of at least $25 receive a 10% discount.
- `place_confirmed_order` verifies the quote, but the runtime never executes it until a reviewer approves the checkpoint.
- Tool arguments use strict Pydantic schemas with extra fields forbidden. The ReAct loop is bounded to six steps by default and blocks a repeated identical tool call with identical arguments.
- Gemini function calling is used when `GEMINI_API_KEY` is set; otherwise a deterministic offline planner is used.

| Failure mode | Mitigation |
| --- | --- |
| Infinite/repeated agent loop | Six-step ceiling plus exact consecutive tool-and-argument duplicate detection; the thread ends in `failed` with an audit entry. |
| Malformed or unexpected tool arguments | Strict Pydantic validation prevents execution; validation details are recorded so the planner can correct its next call. |
| Unknown/out-of-stock menu item | Tools return structured errors and the current valid alternatives for self-correction. |
| Unauthorized order write | Writes are approval-gated in the runtime. The HTTP API also requires `X-Reviewer-Token` for an approval; configure `FLAVYO_REVIEWER_TOKEN` before enabling approvals. A rejection needs no token. |
| Planner/API unavailable | Planner failures are surfaced in the thread trace; offline mode avoids requiring Gemini for local development and tests. |
| Process restart during review | SQLite checkpoints preserve the thread and pending tool call; resume using the original `thread_id`. |

## Quickstart

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export FLAVYO_REVIEWER_TOKEN='replace-with-a-secret'
uvicorn api.main:app --reload
```

The API persists threads in `flavyo_agent.db` by default. Set `FLAVYO_AGENT_DB_PATH` to choose another SQLite file. To use Gemini, also set `GEMINI_API_KEY`; omit it to use the built-in mock planner.

Run the test suite:

```bash
pytest -q
```

## API

Start an order thread. The response is either completed, failed, or paused at the approval checkpoint:

```bash
curl -sS http://127.0.0.1:8000/agent/run \
  -H 'Content-Type: application/json' \
  -d '{"request":"Order one scoop of Madagascar Vanilla with Salted Caramel for Alex."}'
```

Approve the pending write. Supply the reviewer token only from a trusted reviewer integration:

```bash
curl -sS http://127.0.0.1:8000/agent/resume/THREAD_ID \
  -H 'Content-Type: application/json' \
  -H 'X-Reviewer-Token: replace-with-a-secret' \
  -d '{"approved":true,"reviewer_note":"Quote and customer confirmed."}'
```

Reject instead (no reviewer token required):

```bash
curl -sS http://127.0.0.1:8000/agent/resume/THREAD_ID \
  -H 'Content-Type: application/json' \
  -d '{"approved":false,"reviewer_note":"Customer cancelled."}'
```

Inspect the complete trace at any time:

```bash
curl -sS http://127.0.0.1:8000/agent/threads/THREAD_ID
```

The OpenAPI schema is available at `/docs`. The included menu, stock, discount policy, and order adapter are deterministic demo data; connect the tool functions to trusted inventory, pricing, payment, and kitchen systems before production use.
