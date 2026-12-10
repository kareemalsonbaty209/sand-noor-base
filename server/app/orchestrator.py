"""Multi-Agent Orchestrator: Leader-first Triage, Handoff, Unified Memory, and Peer Review."""
import os
import re
from typing import Optional

from app import db, memory
from app.llm import chat as llm_chat, estimate_cost_usd

HANDOFF_RE = re.compile(r"HANDOFF:\s*@?([\w\-]+)\s*\|\s*(.+)", re.IGNORECASE)
REMEMBER_RE = re.compile(r"\[REMEMBER:\s*(.+?)\]", re.IGNORECASE)


def _load_agent(conn, agent_id: Optional[int]) -> Optional[dict]:
    if agent_id is not None:
        row = conn.execute("SELECT * FROM agents WHERE id = ?", (agent_id,)).fetchone()
    else:
        row = conn.execute("SELECT * FROM agents WHERE is_leader = 1").fetchone()
    if not row:
        return None
    d = dict(row)
    d["_api_key"] = row["api_key"]
    d["_telegram_bot_token"] = row["telegram_bot_token"]
    hs = conn.execute("SELECT default_group_id FROM hub_settings WHERE id = 1").fetchone()
    d["_telegram_group_id"] = (hs["default_group_id"] if hs and hs["default_group_id"] else "") or os.getenv("TELEGRAM_CONTROL_GROUP_ID", "")
    return d


def _specialist_roster(conn, exclude_id: int) -> list[dict]:
    rows = conn.execute(
        "SELECT id, name, role, provider, model FROM agents WHERE id != ? ORDER BY id",
        (exclude_id,),
    ).fetchall()
    return [dict(r) for r in rows]


async def run_turn(
    message: str,
    agent_id: Optional[int] = None,
    channel: str = "dashboard",
    session_id: Optional[int] = None,
    verify: bool = False,
    log_user: bool = True,
) -> dict:
    """Execute one orchestrated turn with Unified Memory, Handoffs, and optional Peer Review.

    log_user=False skips the user-message log row — used by the Telegram
    poller, which already logged the commander's message before starting
    the background turn.
    """
    with db.connect() as conn:
        agent = _load_agent(conn, agent_id)
        if not agent:
            raise ValueError("No agent / leader found")
        specialists = _specialist_roster(conn, agent["id"])
        if log_user:
            conn.execute(
                "INSERT INTO logs (agent_id, session_id, channel, role, content) VALUES (?,?,?,?,?)",
                (agent["id"], session_id, channel, "user", message),
            )

    # 1. Auto-learn commander preferences/work context + inject Unified Memory
    try:
        memory.auto_learn_from_message(message, agent_id=agent["id"], channel=channel)
    except Exception:
        pass
    ctx = ""
    try:
        ctx = memory.build_context(agent["id"], message, session_id=session_id, limit=8)
    except Exception:
        ctx = ""

    base_sys = agent.get("system_prompt") or f"You are {agent['name']}, role: {agent['role']}."
    parts = [base_sys]
    if agent.get("personality"):
        parts.append(f"Personality: {agent['personality']}")
    if agent.get("is_leader") and specialists:
        roster = "\n".join(f"- @{s['name']} ({s['role']})" for s in specialists)
        parts.append(
            "Available specialists:\n" + roster + "\n"
            "To delegate work, include a line: HANDOFF: @AgentName | <subtask>\n"
            "To save an important fact to Unified Memory, include: [REMEMBER: <fact>]"
        )
    else:
        parts.append("To save an important fact to Unified Memory, include: [REMEMBER: <fact>]")
    if ctx:
        parts.append(ctx)

    agent_for_call = dict(agent)
    agent_for_call["system_prompt"] = "\n\n".join(parts)

    # 2. Primary LLM call (with automatic Quota Relay inside llm_chat)
    result = await llm_chat(
        agent_for_call,
        [{"role": "user", "content": message}],
        custom_base_url=os.getenv("CUSTOM_BASE_URL", ""),
    )
    reply_text = result["content"]
    total_tokens = result.get("tokens", 0)
    cost_usd = result.get("cost_usd", estimate_cost_usd(result["provider"], result["model"], total_tokens))

    # 3. Auto-save [REMEMBER: ...] facts into Unified Memory
    saved_memories = []
    for fact in REMEMBER_RE.findall(reply_text):
        fact_clean = fact.strip()
        if fact_clean:
            m = memory.add_memory(
                content=fact_clean,
                scope="global",
                agent_id=agent["id"],
                category="auto",
                tags=f"agent:{agent['name'].lower()}",
                importance=2,
            )
            saved_memories.append(m)

    # 4. Execute HANDOFF: @AgentName | <subtask> directives (chain / fan-out)
    handoffs = []
    for target_name, subtask in HANDOFF_RE.findall(reply_text):
        spec = next((s for s in specialists if s["name"].lower() == target_name.lower()), None)
        if not spec:
            continue
        with db.connect() as conn:
            cur = conn.execute(
                "INSERT INTO tasks (title, description, status, assignee_agent_id) VALUES (?,?,?,?)",
                (subtask.strip()[:120], f"Delegated by {agent['name']}", "working", spec["id"]),
            )
            task_id = cur.lastrowid
            spec_full = _load_agent(conn, spec["id"])
        spec_res = await llm_chat(
            spec_full,
            [{"role": "user", "content": subtask.strip()}],
            custom_base_url=os.getenv("CUSTOM_BASE_URL", ""),
        )
        with db.connect() as conn:
            conn.execute("UPDATE tasks SET status='done' WHERE id=?", (task_id,))
            conn.execute(
                "INSERT INTO logs (agent_id, session_id, channel, role, content) VALUES (?,?,?,?,?)",
                (spec["id"], session_id, channel, "assistant", spec_res["content"]),
            )
            conn.execute(
                "INSERT INTO usage (agent_id, provider, model, tokens, cost_usd) VALUES (?,?,?,?,?)",
                (spec["id"], spec_res["provider"], spec_res["model"], spec_res.get("tokens", 0), spec_res.get("cost_usd", 0.0)),
            )
        handoffs.append({"agent": spec["name"], "task_id": task_id, "reply": spec_res["content"]})

    # 5. Optional Cross-Model Peer Verification
    verification = None
    if verify and specialists:
        reviewer_meta = specialists[0]
        with db.connect() as conn:
            reviewer = _load_agent(conn, reviewer_meta["id"])
        rev_prompt = (
            f"Review the following response from {agent['name']} for accuracy, clarity, and safety. "
            f"Reply briefly with APPROVED or concrete corrections:\n\n{reply_text}"
        )
        rev_res = await llm_chat(
            reviewer,
            [{"role": "user", "content": rev_prompt}],
            custom_base_url=os.getenv("CUSTOM_BASE_URL", ""),
        )
        verification = {
            "reviewer": reviewer["name"],
            "provider": rev_res["provider"],
            "model": rev_res["model"],
            "notes": rev_res["content"],
        }

    # 6. Persist primary reply & usage
    with db.connect() as conn:
        conn.execute(
            "INSERT INTO logs (agent_id, session_id, channel, role, content) VALUES (?,?,?,?,?)",
            (agent["id"], session_id, channel, "assistant", reply_text),
        )
        conn.execute(
            "INSERT INTO usage (agent_id, provider, model, tokens, cost_usd) VALUES (?,?,?,?,?)",
            (agent["id"], result["provider"], result["model"], total_tokens, cost_usd),
        )
        row = conn.execute("SELECT * FROM agents WHERE id = ?", (agent["id"],)).fetchone()

    return {
        "agent": db.row_to_dict(row),
        "reply": reply_text,
        "provider": result["provider"],
        "model": result["model"],
        "tokens": total_tokens,
        "cost_usd": cost_usd,
        "failover_used": result.get("failover_used", False),
        "handoffs": handoffs,
        "saved_memories": saved_memories,
        "verification": verification,
    }
