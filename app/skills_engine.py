"""Dynamic Skills & Playbooks Engine backed by Brain 3 (BRAIN2_TURSO_DATABASE_URL) or office.db."""
import os
from typing import List, Optional

from app import db

SKILLS_DB_PATH = db.DB_PATH.parent / "skills_brain.db"
_SKILLS_INIT = False

SEED_SKILLS = [
    ("Sales & Client Pitch", "sales", "مبيعات,عرض,عميل,سعر,sales,pitch,client",
     "1) حدد احتياج العميل بدقة\n2) اعرض القيمة والحل المختصر\n3) اختم بدعوة واضحة للخطوة الجاية."),
    ("Content & Social Copy", "marketing", "بوست,محتوى,تسويق,إعلان,post,content,copy",
     "1) اكتب Hook قوي في أول سطر\n2) قدّم 3 نقاط عملية مختصرة\n3) أضف Call-To-Action مباشر."),
    ("Research & Competitor Intel", "intel", "بحث,منافس,تقرير,تحليل,research,intel,report",
     "1) اجمع الحقائق والأرقام الأساسية\n2) قارن نقاط القوة والضعف\n3) قدّم توصية تنفيذية في 3 سطور."),
    ("Ops & Task Breakdown", "ops", "خطة,مهام,تقسيم,تنفيذ,plan,tasks,workflow",
     "1) قسّم الهدف لمهام صغيرة مستقلة\n2) وزّع كل مهمة على الجندي المختص\n3) حدد معيار التحقق لكل خطوة."),
]


def _skills_connect():
    global _SKILLS_INIT
    url = os.getenv("BRAIN2_TURSO_DATABASE_URL", "").strip()
    tok = os.getenv("BRAIN2_TURSO_AUTH_TOKEN", "").strip()
    if url and tok and getattr(db, "libsql", None) is not None:
        conn = db.libsql.connect(str(SKILLS_DB_PATH), sync_url=url, auth_token=tok)
        try:
            conn.sync()
        except Exception:
            pass
    else:
        conn = db.connect()

    if not _SKILLS_INIT:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS skills (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                category TEXT NOT NULL DEFAULT 'general',
                triggers TEXT NOT NULL DEFAULT '',
                instructions TEXT NOT NULL,
                enabled INTEGER NOT NULL DEFAULT 1,
                usage_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            """
        )
        cnt = conn.execute("SELECT COUNT(*) FROM skills").fetchone()[0]
        if cnt == 0:
            conn.executemany(
                "INSERT OR IGNORE INTO skills (name, category, triggers, instructions) VALUES (?,?,?,?)",
                SEED_SKILLS,
            )
            conn.commit()
        _SKILLS_INIT = True
    return conn


def _row_to_skill(r) -> dict:
    if isinstance(r, dict):
        d = dict(r)
    elif hasattr(r, "keys"):
        d = dict(r)
    else:
        cols = ("id", "name", "category", "triggers", "instructions", "enabled", "usage_count", "created_at")
        d = dict(zip(cols, r))
    d["enabled"] = bool(d.get("enabled", 1))
    return d


def list_skills(only_enabled: bool = False) -> List[dict]:
    conn = _skills_connect()
    sql = "SELECT id, name, category, triggers, instructions, enabled, usage_count, created_at FROM skills"
    if only_enabled:
        sql += " WHERE enabled = 1"
    sql += " ORDER BY usage_count DESC, id ASC"
    rows = conn.execute(sql).fetchall()
    return [_row_to_skill(r) for r in rows]


def add_skill(name: str, instructions: str, category: str = "general", triggers: str = "") -> dict:
    conn = _skills_connect()
    cur = conn.execute(
        "INSERT INTO skills (name, category, triggers, instructions) VALUES (?,?,?,?)",
        (name.strip(), category or "general", triggers or "", instructions.strip()),
    )
    conn.commit()
    row = conn.execute(
        "SELECT id, name, category, triggers, instructions, enabled, usage_count, created_at FROM skills WHERE id=?",
        (cur.lastrowid,),
    ).fetchone()
    return _row_to_skill(row)


def update_skill(skill_id: int, **fields) -> Optional[dict]:
    allowed = {"name", "category", "triggers", "instructions", "enabled"}
    clean = {k: (1 if v else 0) if k == "enabled" else v for k, v in fields.items() if k in allowed and v is not None}
    conn = _skills_connect()
    if not clean:
        row = conn.execute(
            "SELECT id, name, category, triggers, instructions, enabled, usage_count, created_at FROM skills WHERE id=?",
            (skill_id,),
        ).fetchone()
        return _row_to_skill(row) if row else None
    sets = ", ".join(f"{k}=?" for k in clean)
    conn.execute(f"UPDATE skills SET {sets} WHERE id=?", (*clean.values(), skill_id))
    conn.commit()
    row = conn.execute(
        "SELECT id, name, category, triggers, instructions, enabled, usage_count, created_at FROM skills WHERE id=?",
        (skill_id,),
    ).fetchone()
    return _row_to_skill(row) if row else None


def delete_skill(skill_id: int) -> bool:
    conn = _skills_connect()
    cur = conn.execute("DELETE FROM skills WHERE id=?", (skill_id,))
    conn.commit()
    return cur.rowcount > 0


def match_skills(text: str, limit: int = 2) -> List[dict]:
    """Match enabled skills whose comma-separated trigger keywords appear in text."""
    low = (text or "").lower()
    if not low:
        return []
    matched = []
    for sk in list_skills(only_enabled=True):
        trigs = [t.strip().lower() for t in (sk.get("triggers") or "").split(",") if t.strip()]
        if any(t in low for t in trigs):
            matched.append(sk)
            if len(matched) >= limit:
                break
    if matched:
        conn = _skills_connect()
        for sk in matched:
            conn.execute("UPDATE skills SET usage_count = usage_count + 1 WHERE id=?", (sk["id"],))
        conn.commit()
    return matched
