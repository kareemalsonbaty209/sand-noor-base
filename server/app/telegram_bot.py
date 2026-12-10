"""Live Multi-Bot Telegram Bridge wired to Unified Memory, Orchestrator, and SQLite.

Design:
- One Telegram bot per agent (created manually in @BotFather).
- All bots join the SAME Telegram group.
- Leader receives first and routes/hands off to specialists; specialists answer on @mention.
- Inline Approve / Reject buttons update `approvals` directly in `office.db`.
"""
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db import connect, init_db  # noqa: E402
from app.orchestrator import run_turn  # noqa: E402


def load_agents_with_tokens():
    init_db()
    with connect() as conn:
        rows = conn.execute(
            "SELECT * FROM agents WHERE telegram_bot_token != '' ORDER BY is_leader DESC, id"
        ).fetchall()
    return [dict(r) for r in rows]


def route_message(text: str, agents: list) -> dict:
    """Leader-first routing (pure function, unit-testable)."""
    lowered = text.lower()
    for agent in agents:
        if agent["name"].lower() in lowered or f"@{agent['name'].lower()}" in lowered:
            return {"agent": agent, "reason": f"mentioned {agent['name']}"}
    leader = next((a for a in agents if a.get("is_leader")), agents[0] if agents else None)
    return {"agent": leader, "reason": "leader-first (no @mention)"}


def approval_keyboard(approval_id: int):
    from telegram import InlineKeyboardButton, InlineKeyboardMarkup

    return InlineKeyboardMarkup(
        [
            [
                InlineKeyboardButton("✅ Approve", callback_data=f"approve:{approval_id}"),
                InlineKeyboardButton("❌ Reject", callback_data=f"reject:{approval_id}"),
            ]
        ]
    )


def build_application():
    """Build one python-telegram-bot Application per agent bot."""
    from telegram import Update
    from telegram.ext import Application, CallbackQueryHandler, CommandHandler, ContextTypes, MessageHandler, filters

    agents = load_agents_with_tokens()
    if not agents:
        print("No agents have a Telegram bot token yet.")
        print("Create bots in @BotFather, add each token in the dashboard, then re-run.")
        return []

    apps = []
    for agent in agents:
        token = agent["telegram_bot_token"]

        async def on_message(update: Update, context: ContextTypes.DEFAULT_TYPE, agent=agent):
            if not update.message or not update.message.text:
                return
            # Optional Master Control Group & Supreme Commander User ID guard
            allowed_group = os.getenv("TELEGRAM_CONTROL_GROUP_ID", "").strip()
            commander_uid = os.getenv("COMMANDER_TELEGRAM_USER_ID", "").strip()
            chat_id = str(update.effective_chat.id) if update.effective_chat else ""
            user_id = str(update.effective_user.id) if update.effective_user else ""
            if allowed_group and chat_id != allowed_group and update.effective_chat.type != "private":
                return
            if commander_uid and user_id != commander_uid:
                return

            routed = route_message(update.message.text, agents)
            target = routed["agent"]
            if target and target["id"] == agent["id"]:
                try:
                    res = await run_turn(
                        message=update.message.text,
                        agent_id=target["id"],
                        channel="telegram",
                    )
                    reply = res["reply"]
                    if res.get("handoffs"):
                        for h in res["handoffs"]:
                            reply += f"\n\n↪️ [{h['agent']}]: {h['reply']}"
                    await update.message.reply_text(reply[:4000])
                except Exception as exc:
                    await update.message.reply_text(f"[{agent['name']}] Error: {exc}")

        async def on_start(update: Update, context: ContextTypes.DEFAULT_TYPE, agent=agent):
            await update.message.reply_text(
                f"Hello, I am {agent['name']} ({agent['role']}). "
                f"{'I am the leader of this office.' if agent.get('is_leader') else 'I am a specialist.'}"
            )

        async def on_approve(update: Update, context: ContextTypes.DEFAULT_TYPE, agent=agent):
            query = update.callback_query
            await query.answer()
            action, raw_id = query.data.split(":", 1)
            new_status = "approved" if action == "approve" else "rejected"
            try:
                approval_id = int(raw_id)
                with connect() as conn:
                    conn.execute("UPDATE approvals SET status=? WHERE id=?", (new_status, approval_id))
                    conn.execute(
                        "INSERT INTO logs (agent_id, channel, role, content) VALUES (?,?,?,?)",
                        (agent["id"], "telegram", "system", f"Approval #{approval_id} marked {new_status} via Telegram."),
                    )
                await query.edit_message_text(f"Approval #{approval_id}: {new_status.upper()} ✅")
            except Exception as exc:
                await query.edit_message_text(f"Failed to update approval: {exc}")

        app = Application.builder().token(token).build()
        app.add_handler(CommandHandler("start", on_start))
        app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, on_message))
        app.add_handler(CallbackQueryHandler(on_approve, pattern=r"^(approve|reject):"))
        apps.append(app)
        print(f"Prepared bot for agent {agent['name']} (leader={bool(agent.get('is_leader'))})")
    return apps


async def run_all_bots():
    """Self-healing python-telegram-bot v20+ concurrent multi-bot polling lifecycle."""
    # Brief delay on Render zero-downtime deploy so old container releases getUpdates lock
    await asyncio.sleep(4)
    while True:
        apps = build_application()
        if not apps:
            print("Waiting 30s for Telegram bot tokens...")
            await asyncio.sleep(30)
            continue
        try:
            for app in apps:
                await app.initialize()
                await app.bot.delete_webhook(drop_pending_updates=True)
                await app.start()
                await app.updater.start_polling(drop_pending_updates=True)
            print(f"Started {len(apps)} Telegram bot(s) successfully.")
            stop_event = asyncio.Event()
            await stop_event.wait()
        except (KeyboardInterrupt, asyncio.CancelledError):
            break
        except Exception as exc:
            print(f"Telegram polling error ({exc}) — retrying in 8s...")
            await asyncio.sleep(8)
        finally:
            for app in apps:
                try:
                    await app.updater.stop()
                    await app.stop()
                    await app.shutdown()
                except Exception:
                    pass


if __name__ == "__main__":
    asyncio.run(run_all_bots())
