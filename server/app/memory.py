"""Unified Memory Engine — supports dedicated Neon Postgres (BRAIN_DATABASE_URL) or SQLite/Turso FTS5."""
import os
import re
import sqlite3
from typing import Optional

from app import db

BRAIN_DB_PATH = db.DB_PATH.parent / "brain.db"
_BRAIN_TURSO_READY = False


def _mem_connect():
    """Use dedicated 2nd Turso DB (BRAIN_TURSO_DATABASE_URL) if configured, else main office.db."""
    global _BRAIN_TURSO_READY
    url = os.getenv("BRAIN_TURSO_DATABASE_URL", "").strip()
    tok = os.getenv("BRAIN_TURSO_AUTH_TOKEN", "").strip()
    if url and tok and getattr(db, "libsql", None) is not None:
        conn = db.libsql.connect(str(BRAIN_DB_PATH), sync_url=url, auth_token=tok)
        try:
            conn.sync()
        except Exception:
            pass
        if not _BRAIN_TURSO_READY:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS memory_items (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    scope TEXT NOT NULL DEFAULT 'global',
                    agent_id INTEGER,
                    category TEXT NOT NULL DEFAULT 'general',
                    content TEXT NOT NULL,
                    tags TEXT NOT NULL DEFAULT '',
                    importance INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL DEFAULT (datetime('now')),
                    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
                );
                """
            )
            _BRAIN_TURSO_READY = True
        return conn, True
    return db.connect(), False

try:
    import psycopg
    from psycopg.rows import dict_row
except ImportError:
    psycopg = None
    dict_row = None

_PG_INITIALIZED = False


def _pg_url() -> str:
    url = os.getenv("BRAIN_DATABASE_URL", "").strip()
    return url if url.startswith(("postgres://", "postgresql://")) and psycopg is not None else ""


def _pg_connect():
    global _PG_INITIALIZED
    conn = psycopg.connect(_pg_url(), row_factory=dict_row, autocommit=True)
    if not _PG_INITIALIZED:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS memory_items (
                id SERIAL PRIMARY KEY,
                scope TEXT NOT NULL DEFAULT 'global',
                agent_id INTEGER,
                category TEXT NOT NULL DEFAULT 'general',
                content TEXT NOT NULL,
                tags TEXT NOT NULL DEFAULT '',
                importance INTEGER NOT NULL DEFAULT 1,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """
        )
        _PG_INITIALIZED = True
    return conn


def add_memory(
    content: str,
    scope: str = "global",
    agent_id: Optional[int] = None,
    category: str = "general",
    tags: str = "",
    importance: int = 1,
) -> dict:
    scope = scope if scope in ("global", "agent", "session") else "global"
    importance = max(1, min(5, int(importance or 1)))
    if _pg_url():
        with _pg_connect() as conn:
            row = conn.execute(
                "INSERT INTO memory_items (scope, agent_id, category, content, tags, importance) "
                "VALUES (%s, %s, %s, %s, %s, %s) RETURNING *",
                (scope, agent_id, category or "general", content.strip(), tags or "", importance),
            ).fetchone()
            return {k: str(v) if hasattr(v, "isoformat") else v for k, v in dict(row).items()}

    with db.connect() as conn:
        cur = conn.execute(
            "INSERT INTO memory_items (scope, agent_id, category, content, tags, importance) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (scope, agent_id, category or "general", content.strip(), tags or "", importance),
        )
        row = conn.execute(
            "SELECT m.*, a.name AS agent_name FROM memory_items m "
            "LEFT JOIN agents a ON a.id = m.agent_id WHERE m.id = ?",
            (cur.lastrowid,),
        ).fetchone()
    return dict(row)


def list_memories(
    scope: Optional[str] = None,
    agent_id: Optional[int] = None,
    limit: int = 100,
) -> list[dict]:
    if _pg_url():
        clauses, params = [], []
        if scope and scope in ("global", "agent", "session"):
            clauses.append("scope = %s")
            params.append(scope)
        if agent_id is not None:
            clauses.append("agent_id = %s")
            params.append(agent_id)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(limit)
        with _pg_connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM memory_items {where} ORDER BY importance DESC, id DESC LIMIT %s",
                params,
            ).fetchall()
        return [{k: str(v) if hasattr(v, "isoformat") else v for k, v in dict(r).items()} for r in rows]

    clauses = []
    params: list = []
    if scope and scope in ("global", "agent", "session"):
        clauses.append("m.scope = ?")
        params.append(scope)
    if agent_id is not None:
        clauses.append("m.agent_id = ?")
        params.append(agent_id)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(limit)
    with db.connect() as conn:
        rows = conn.execute(
            f"SELECT m.*, a.name AS agent_name FROM memory_items m "
            f"LEFT JOIN agents a ON a.id = m.agent_id {where} "
            f"ORDER BY m.importance DESC, m.id DESC LIMIT ?",
            tuple(params),
        ).fetchall()
    return [dict(r) for r in rows]


def update_memory(memory_id: int, **fields) -> Optional[dict]:
    allowed = {"content", "scope", "category", "tags", "importance", "agent_id"}
    clean = {k: v for k, v in fields.items() if k in allowed and v is not None}
    if _pg_url():
        if not clean:
            return None
        sets = ", ".join(f"{k} = %s" for k in clean)
        with _pg_connect() as conn:
            row = conn.execute(
                f"UPDATE memory_items SET {sets}, updated_at = NOW() WHERE id = %s RETURNING *",
                (*clean.values(), memory_id),
            ).fetchone()
        return {k: str(v) if hasattr(v, "isoformat") else v for k, v in dict(row).items()} if row else None

    if not clean:
        with db.connect() as conn:
            row = conn.execute(
                "SELECT m.*, a.name AS agent_name FROM memory_items m "
                "LEFT JOIN agents a ON a.id = m.agent_id WHERE m.id = ?",
                (memory_id,),
            ).fetchone()
            return dict(row) if row else None
    with db.connect() as conn:
        if not conn.execute("SELECT id FROM memory_items WHERE id = ?", (memory_id,)).fetchone():
            return None
        sets = ", ".join(f"{k} = ?" for k in clean)
        conn.execute(
            f"UPDATE memory_items SET {sets}, updated_at = datetime('now') WHERE id = ?",
            (*clean.values(), memory_id),
        )
        row = conn.execute(
            "SELECT m.*, a.name AS agent_name FROM memory_items m "
            "LEFT JOIN agents a ON a.id = m.agent_id WHERE m.id = ?",
            (memory_id,),
        ).fetchone()
    return dict(row)


def delete_memory(memory_id: int) -> bool:
    if _pg_url():
        with _pg_connect() as conn:
            cur = conn.execute("DELETE FROM memory_items WHERE id = %s", (memory_id,))
            return cur.rowcount > 0
    with db.connect() as conn:
        cur = conn.execute("DELETE FROM memory_items WHERE id = ?", (memory_id,))
        return cur.rowcount > 0


def _fts_query(raw: str) -> str:
    tokens = re.findall(r"[\w\u0600-\u06FF]+", raw)
    if not tokens:
        return ""
    return " OR ".join(f'"{t}"*' for t in tokens[:8])


def search_memory(
    query: str,
    agent_id: Optional[int] = None,
    scope: Optional[str] = None,
    limit: int = 8,
) -> list[dict]:
    query = (query or "").strip()
    if not query:
        return list_memories(scope=scope, agent_id=agent_id, limit=limit)

    if _pg_url():
        like = f"%{query}%"
        clauses, params = ["(content ILIKE %s OR tags ILIKE %s OR category ILIKE %s)"], [like, like, like]
        if scope and scope in ("global", "agent", "session"):
            clauses.append("scope = %s")
            params.append(scope)
        if agent_id is not None:
            clauses.append("(scope = 'global' OR agent_id = %s)")
            params.append(agent_id)
        params.append(limit)
        with _pg_connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM memory_items WHERE {' AND '.join(clauses)} "
                f"ORDER BY importance DESC, id DESC LIMIT %s",
                params,
            ).fetchall()
        return [{k: str(v) if hasattr(v, "isoformat") else v for k, v in dict(r).items()} for r in rows]

    clauses = []
    params: list = []
    if scope and scope in ("global", "agent", "session"):
        clauses.append("m.scope = ?")
        params.append(scope)
    if agent_id is not None:
        clauses.append("(m.scope = 'global' OR m.agent_id = ?)")
        params.append(agent_id)
    extra_where = f"AND {' AND '.join(clauses)}" if clauses else ""

    fts_q = _fts_query(query)
    with db.connect() as conn:
        rows = []
        if fts_q:
            try:
                rows = conn.execute(
                    f"SELECT m.*, a.name AS agent_name FROM memory_fts f "
                    f"JOIN memory_items m ON m.id = f.rowid "
                    f"LEFT JOIN agents a ON a.id = m.agent_id "
                    f"WHERE memory_fts MATCH ? {extra_where} "
                    f"ORDER BY m.importance DESC, bm25(memory_fts) LIMIT ?",
                    (fts_q, *params, limit),
                ).fetchall()
            except sqlite3.OperationalError:
                rows = []

        if not rows:
            like = f"%{query}%"
            rows = conn.execute(
                f"SELECT m.*, a.name AS agent_name FROM memory_items m "
                f"LEFT JOIN agents a ON a.id = m.agent_id "
                f"WHERE (m.content LIKE ? OR m.tags LIKE ? OR m.category LIKE ?) {extra_where} "
                f"ORDER BY m.importance DESC, m.id DESC LIMIT ?",
                (like, like, like, *params, limit),
            ).fetchall()
    return [dict(r) for r in rows]


def build_context(
    agent_id: Optional[int],
    user_message: str,
    session_id: Optional[int] = None,
    limit: int = 8,
) -> str:
    """Build a unified memory + recent conversation context block for an LLM turn."""
    memories = search_memory(user_message, agent_id=agent_id, limit=limit)
    b2_memories = search_brain2(user_message, limit=4)
    if b2_memories:
        memories = memories + b2_memories
    if not memories:
        memories = list_memories(scope="global", limit=4)

    lines = []
    if memories:
        lines.append("=== UNIFIED COMMANDER BRAIN MEMORY ===")
        for m in memories:
            tag_str = f" [{m['tags']}]" if m.get("tags") else ""
            lines.append(f"- ({m['scope']}/{m['category']}){tag_str}: {m['content']}")

    with db.connect() as conn:
        if session_id:
            recent = conn.execute(
                "SELECT role, content FROM logs WHERE session_id = ? AND role IN ('user','assistant') "
                "ORDER BY id DESC LIMIT 6",
                (session_id,),
            ).fetchall()
        else:
            recent = conn.execute(
                "SELECT role, content FROM logs WHERE role IN ('user','assistant') "
                "ORDER BY id DESC LIMIT 6"
            ).fetchall()
    if recent:
        lines.append("=== RECENT CONVERSATION ===")
        for r in reversed(recent):
            lines.append(f"{r['role']}: {r['content'][:300]}")

    return "\n".join(lines)


LEARN_TRIGGERS = (
    "اسمي", "شغلي", "مشروعي", "عميل", "بحب", "عايز", "لازم", "دايما", "افتكر", "احفظ",
    "my name", "my business", "my project", "prefer", "always", "never", "remember", "client", "rule"
)


def auto_learn_from_message(text: str, agent_id: Optional[int] = None, channel: str = "dashboard") -> Optional[dict]:
    """Automatically extract & store commander facts, preferences, and work context."""
    clean = (text or "").strip()
    if len(clean) < 10:
        return None
    low = clean.lower()
    if not any(k in low for k in LEARN_TRIGGERS):
        return None
    existing = search_memory(clean[:40], limit=5)
    if any(e.get("content") == clean for e in existing):
        return None
    category = "work_context" if any(k in low for k in ("شغلي", "مشروعي", "عميل", "business", "project", "client")) else "commander_pref"
    return add_memory(
        content=clean,
        scope="global",
        agent_id=agent_id,
        category=category,
        tags=f"auto,{channel}",
        importance=3,
    )


def get_brain_summary() -> dict:
    """Return a structured summary of what the Unified Brain knows about the Commander & their work."""
    backend = "neon_postgres" if _pg_url() else ("turso_brain_db" if os.getenv("BRAIN_TURSO_DATABASE_URL", "").strip() else "sqlite_turso")
    if _pg_url():
        with _pg_connect() as conn:
            total = conn.execute("SELECT COUNT(*) AS c FROM memory_items").fetchone()["c"]
            by_cat = [
                dict(r)
                for r in conn.execute(
                    "SELECT category, COUNT(*) AS count FROM memory_items GROUP BY category ORDER BY count DESC"
                ).fetchall()
            ]
            top_facts = [
                {k: str(v) if hasattr(v, "isoformat") else v for k, v in dict(r).items()}
                for r in conn.execute(
                    "SELECT id, category, content, tags, importance, created_at FROM memory_items "
                    "ORDER BY importance DESC, id DESC LIMIT 15"
                ).fetchall()
            ]
        return {"backend": backend, "total_memories": total, "categories": by_cat, "top_facts": top_facts}


def get_brain_nodes() -> list[dict]:
    """List all connected Brain & Memory nodes (Brain 1, Brain 2, Neon, Local/Turso)."""
    nodes = [
        {
            "id": "brain-1",
            "name": "Brain 1 (Core Commander Brain)",
            "memory": "Memory 1",
            "backend": "turso" if os.getenv("BRAIN_TURSO_DATABASE_URL", "").strip() else ("neon" if _pg_url() else "office.db"),
            "active": True,
        }
    ]
    b2_url = os.getenv("BRAIN2_TURSO_DATABASE_URL", "").strip()
    b2_tok = os.getenv("BRAIN2_TURSO_AUTH_TOKEN", "").strip()
    nodes.append(
        {
            "id": "brain-2",
            "name": "Brain 2 (Strategy & Specialist Brain)",
            "memory": "Memory 2",
            "backend": "turso" if (b2_url and b2_tok) else "standby",
            "active": bool(b2_url and b2_tok),
        }
    )
    return nodes


def search_brain2(query: str, limit: int = 5) -> list[dict]:
    """Search Memory 2 (BRAIN2_TURSO_DATABASE_URL) if connected, for federated multi-brain recall."""
    url = os.getenv("BRAIN2_TURSO_DATABASE_URL", "").strip()
    tok = os.getenv("BRAIN2_TURSO_AUTH_TOKEN", "").strip()
    if not (url and tok and getattr(db, "libsql", None) is not None):
        return []
    try:
        b2_path = db.DB_PATH.parent / "brain2.db"
        conn = db.libsql.connect(str(b2_path), sync_url=url, auth_token=tok)
        conn.sync()
        conn.execute(
            "CREATE TABLE IF NOT EXISTS memory_items ("
            "id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT DEFAULT 'global', "
            "category TEXT DEFAULT 'general', content TEXT NOT NULL, tags TEXT DEFAULT '', "
            "importance INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now')))"
        )
        like = f"%{query}%"
        rows = conn.execute(
            "SELECT id, scope, category, content, tags, importance FROM memory_items "
            "WHERE content LIKE ? OR tags LIKE ? ORDER BY importance DESC, id DESC LIMIT ?",
            (like, like, limit),
        ).fetchall()
        return [
            {"id": r[0], "scope": r[1], "category": r[2], "content": r[3], "tags": r[4], "importance": r[5], "source": "brain-2"}
            for r in rows
        ]
    except Exception:
        return []

    with db.connect() as conn:
        total = conn.execute("SELECT COUNT(*) FROM memory_items").fetchone()[0]
        by_cat = [
            dict(r)
            for r in conn.execute(
                "SELECT category, COUNT(*) AS count FROM memory_items GROUP BY category ORDER BY count DESC"
            ).fetchall()
        ]
        top_facts = [
            dict(r)
            for r in conn.execute(
                "SELECT id, category, content, tags, importance, created_at FROM memory_items "
                "ORDER BY importance DESC, id DESC LIMIT 15"
            ).fetchall()
        ]
    return {"backend": backend, "total_memories": total, "categories": by_cat, "top_facts": top_facts}


def get_brain_nodes() -> list[dict]:
    """List all connected Brain & Memory nodes (Brain 1, Brain 2, Neon, Local/Turso)."""
    nodes = [
        {
            "id": "brain-1",
            "name": "Brain 1 (Core Commander Brain)",
            "memory": "Memory 1",
            "backend": "turso" if os.getenv("BRAIN_TURSO_DATABASE_URL", "").strip() else ("neon" if _pg_url() else "office.db"),
            "active": True,
        }
    ]
    b2_url = os.getenv("BRAIN2_TURSO_DATABASE_URL", "").strip()
    b2_tok = os.getenv("BRAIN2_TURSO_AUTH_TOKEN", "").strip()
    nodes.append(
        {
            "id": "brain-2",
            "name": "Brain 2 (Strategy & Specialist Brain)",
            "memory": "Memory 2",
            "backend": "turso" if (b2_url and b2_tok) else "standby",
            "active": bool(b2_url and b2_tok),
        }
    )
    return nodes


def search_brain2(query: str, limit: int = 5) -> list[dict]:
    """Search Memory 2 (BRAIN2_TURSO_DATABASE_URL) if connected, for federated multi-brain recall."""
    url = os.getenv("BRAIN2_TURSO_DATABASE_URL", "").strip()
    tok = os.getenv("BRAIN2_TURSO_AUTH_TOKEN", "").strip()
    if not (url and tok and getattr(db, "libsql", None) is not None):
        return []
    try:
        b2_path = db.DB_PATH.parent / "brain2.db"
        conn = db.libsql.connect(str(b2_path), sync_url=url, auth_token=tok)
        conn.sync()
        conn.execute(
            "CREATE TABLE IF NOT EXISTS memory_items ("
            "id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT DEFAULT 'global', "
            "category TEXT DEFAULT 'general', content TEXT NOT NULL, tags TEXT DEFAULT '', "
            "importance INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now')))"
        )
        like = f"%{query}%"
        rows = conn.execute(
            "SELECT id, scope, category, content, tags, importance FROM memory_items "
            "WHERE content LIKE ? OR tags LIKE ? ORDER BY importance DESC, id DESC LIMIT ?",
            (like, like, limit),
        ).fetchall()
        return [
            {"id": r[0], "scope": r[1], "category": r[2], "content": r[3], "tags": r[4], "importance": r[5], "source": "brain-2"}
            for r in rows
        ]
    except Exception:
        return []
