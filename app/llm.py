"""Provider-agnostic LLM client with Quota Relay failover and cost estimation."""
import os

import httpx

OPENAI_COMPATIBLE = {
    # Free, keyless relay used by the ChatGPT desk. Anonymous tier, no card,
    # no account: POST https://text.pollinations.ai/openai
    "pollinations": "https://text.pollinations.ai/openai",
    "mistral": "https://api.mistral.ai/v1",
    "sambanova": "https://api.sambanova.ai/v1",
    "openai": "https://api.openai.com/v1",
    "deepseek": "https://api.deepseek.com/v1",
    "groq": "https://api.groq.com/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "ollama": "http://localhost:11434/v1",
    "vllm": "http://localhost:8000/v1",
    "grok": "https://api.x.ai/v1",
}

SUPPORTED_PROVIDERS = [
    {"id": "telegram", "name": "Telegram Bot AI (الأساسي)", "kind": "telegram", "default_model": ""},
    {"id": "openai", "name": "OpenAI (اختياري)", "kind": "openai-compatible", "default_model": "gpt-4o-mini"},
    {"id": "anthropic", "name": "Anthropic Claude", "kind": "anthropic", "default_model": "claude-sonnet-4-5"},
    {"id": "gemini", "name": "Google Gemini", "kind": "gemini", "default_model": os.getenv("GEMINI_MODEL", "gemini-3.5-flash")},
    {"id": "deepseek", "name": "DeepSeek", "kind": "openai-compatible", "default_model": "deepseek-chat"},
    {"id": "groq", "name": "Groq", "kind": "openai-compatible", "default_model": "llama-3.3-70b-versatile"},
    {"id": "grok", "name": "xAI Grok", "kind": "openai-compatible", "default_model": "grok-2-latest"},
    {"id": "ollama", "name": "Ollama (local)", "kind": "openai-compatible", "default_model": "llama3.1"},
    {"id": "vllm", "name": "vLLM (local)", "kind": "openai-compatible", "default_model": "meta-llama/Llama-3.1-8B-Instruct"},
    {"id": "openrouter", "name": "OpenRouter", "kind": "openai-compatible", "default_model": "openai/gpt-4o-mini"},
    {"id": "custom", "name": "Custom OpenAI-compatible endpoint", "kind": "openai-compatible", "default_model": ""},
    {"id": "pollinations", "name": "Pollinations (قناة مجانية بدون مفتاح)", "kind": "openai-compatible", "default_model": "openai-fast"},
    {"id": "mistral", "name": "Mistral AI", "kind": "openai-compatible", "default_model": "mistral-small-latest"},
    {"id": "sambanova", "name": "SambaNova Cloud", "kind": "openai-compatible", "default_model": "Meta-Llama-3.3-70B-Instruct"},
]

# Approximate blended USD per 1M tokens for dashboard tracking.
COST_PER_1M_TOKENS = {
    "openai": 0.60,
    "anthropic": 3.00,
    "gemini": 0.25,
    "deepseek": 0.27,
    "groq": 0.15,
    "grok": 2.00,
    "openrouter": 0.50,
    "pollinations": 0.0,
    "mistral": 0.20,
    "sambanova": 0.15,
    "ollama": 0.0,
    "vllm": 0.0,
    "demo": 0.0,
}


def estimate_cost_usd(provider: str, model: str, tokens: int) -> float:
    rate = COST_PER_1M_TOKENS.get((provider or "").lower(), 0.50)
    return round((max(0, int(tokens or 0)) / 1_000_000.0) * rate, 6)


def demo_reply(agent_name: str, role: str, message: str) -> dict:
    return {
        "content": (
            f"[DEMO MODE — no API key set for {agent_name}] "
            f"As {role}, I received: “{message}”. "
            "Add an API key for this agent in the dashboard (or in .env) to get a live reply from the real provider."
        ),
        "provider": "demo",
        "model": "demo",
        "tokens": 0,
        "cost_usd": 0.0,
        "failover_used": False,
    }


def _is_quota_error(exc: Exception) -> bool:
    if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code in (402, 429):
        return True
    msg = str(exc).lower()
    return any(k in msg for k in ("429", "quota", "rate_limit", "rate limit", "insufficient"))


async def _invoke_provider(
    provider: str,
    model: str,
    api_key: str,
    system: str,
    messages: list,
    custom_base_url: str = "",
) -> dict:
    meta = next((p for p in SUPPORTED_PROVIDERS if p["id"] == provider), None)
    kind = meta["kind"] if meta else "openai-compatible"

    async with httpx.AsyncClient(timeout=60.0) as client:
        if kind == "anthropic":
            resp = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={"x-api-key": api_key, "anthropic-version": "2023-06-01", "content-type": "application/json"},
                json={
                    "model": model,
                    "max_tokens": 1024,
                    "system": system,
                    "messages": [{"role": m["role"], "content": m["content"]} for m in messages if m["role"] != "system"],
                },
            )
            resp.raise_for_status()
            data = resp.json()
            text = "".join(b.get("text", "") for b in data.get("content", []))
            tokens = data.get("usage", {}).get("input_tokens", 0) + data.get("usage", {}).get("output_tokens", 0)
            return {"content": text, "provider": provider, "model": model, "tokens": tokens}

        if kind == "gemini":
            resp = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": api_key, "content-type": "application/json"},
                json={
                    "system_instruction": {"parts": [{"text": system}]},
                    "contents": [
                        {"role": "user" if m["role"] == "user" else "model", "parts": [{"text": m["content"]}]}
                        for m in messages
                    ],
                },
            )
            resp.raise_for_status()
            data = resp.json()
            parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            tokens = data.get("usageMetadata", {}).get("totalTokenCount", 0)
            return {"content": "".join(p.get("text", "") for p in parts), "provider": provider, "model": model, "tokens": tokens}

        if provider == "pollinations":
            # The keyless relay takes the OpenAI body at /openai itself.
            resp = await client.post(
                "https://text.pollinations.ai/openai",
                headers={"content-type": "application/json"},
                json={"model": model or "openai-fast", "messages": [{"role": "system", "content": system}] + messages},
            )
            resp.raise_for_status()
            data = resp.json()
            choice = data.get("choices", [{}])[0].get("message", {})
            tokens = data.get("usage", {}).get("total_tokens", 0)
            return {"content": choice.get("content", ""), "provider": provider,
                    "model": data.get("model") or model, "tokens": tokens}

        base = (
            custom_base_url
            or os.getenv("CUSTOM_BASE_URL", "")
            or OPENAI_COMPATIBLE.get(provider, "https://api.openai.com/v1")
        ).rstrip("/")
        resp = await client.post(
            f"{base}/chat/completions",
            headers={"Authorization": f"Bearer {api_key}", "content-type": "application/json"},
            json={"model": model, "messages": [{"role": "system", "content": system}] + messages},
        )
        resp.raise_for_status()
        data = resp.json()
        choice = data.get("choices", [{}])[0].get("message", {})
        tokens = data.get("usage", {}).get("total_tokens", 0)
        return {"content": choice.get("content", ""), "provider": provider, "model": model, "tokens": tokens}


async def _send_via_telegram_bot(agent: dict, messages: list) -> dict:
    """Dispatch the command directly to the Master Telegram Control Group via the agent's bot."""
    token = agent.get("_telegram_bot_token") or agent.get("telegram_bot_token") or os.getenv("LEADER_TELEGRAM_TOKEN", "")
    group_id = agent.get("_telegram_group_id") or os.getenv("TELEGRAM_CONTROL_GROUP_ID", "")
    last = next((m["content"] for m in reversed(messages) if m.get("role") == "user"), "")
    name = agent.get("name", "Leader")

    if not token or token == "***":
        return {
            "content": f"⚠️ الجندي ({name}) غير مربوط بتوكن بوت تليجرام بعد. أضف التوكن من تبويب (الجنود والرتب) أو Render Environment.",
            "provider": "telegram",
            "model": "bot-relay",
            "tokens": 0,
            "cost_usd": 0.0,
            "failover_used": False,
        }
    if not group_id:
        return {
            "content": f"⚠️ لم يتم تحديد رقم جروب التحكم (TELEGRAM_CONTROL_GROUP_ID) لإرسال الأمر عبر بوت {name}.",
            "provider": "telegram",
            "model": "bot-relay",
            "tokens": 0,
            "cost_usd": 0.0,
            "failover_used": False,
        }

    text = f"🎖️ أمر من القائد الأعلى إلى [{name}]:\n{last}"
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json={"chat_id": group_id, "text": text},
        )
        data = resp.json()
        if data.get("ok"):
            return {
                "content": f"🫡 تم استلام الأمر وإرساله مباشرة إلى جروب تليجرام القيادة ({group_id}) عبر بوت [{name}] ✅",
                "provider": "telegram",
                "model": "bot-relay",
                "tokens": 0,
                "cost_usd": 0.0,
                "failover_used": False,
            }
        return {
            "content": f"❌ تليجرام رفض الإرسال ({data.get('description', resp.status_code)}). تأكد إن البوت Admin في الجروب.",
            "provider": "telegram",
            "model": "bot-relay",
            "tokens": 0,
            "cost_usd": 0.0,
            "failover_used": False,
        }


async def chat(agent: dict, messages: list, custom_base_url: str = "") -> dict:
    """Call the agent's provider with auto-detection of Render Environment LLM keys."""
    provider = (agent.get("provider") or "telegram").lower()
    model = (agent.get("model") or "").strip()
    api_key = agent.get("_api_key") or os.getenv(f"{provider.upper()}_API_KEY", "").strip()
    system = agent.get("system_prompt") or f"You are {agent.get('name','Agent')}, role: {agent.get('role','assistant')}."
    base_url = agent.get("custom_base_url") or custom_base_url

    # Auto-detect any configured LLM key from Render Environment if agent has no key/provider set
    if not api_key and provider in ("telegram", "", "openai", "gemini", "anthropic"):
        for env_p, env_k, def_m in (
            ("groq", "GROQ_API_KEY", "llama-3.3-70b-versatile"),
            ("gemini", "GEMINI_API_KEY", os.getenv("GEMINI_MODEL", "gemini-3.5-flash")),
            ("openrouter", "OPENROUTER_API_KEY", "openai/gpt-4o-mini"),
            ("deepseek", "DEEPSEEK_API_KEY", "deepseek-chat"),
            ("openai", "OPENAI_API_KEY", "gpt-4o-mini"),
            ("anthropic", "ANTHROPIC_API_KEY", "claude-sonnet-4-5"),
        ):
            val = os.getenv(env_k, "").strip()
            if val:
                provider = env_p
                api_key = val
                if not model:
                    model = def_m
                break

    if not model:
        meta = next((p for p in SUPPORTED_PROVIDERS if p["id"] == provider), None)
        model = (meta["default_model"] if meta and meta.get("default_model") else "gpt-4o-mini")

    if provider == "telegram" and not api_key:
        return await _send_via_telegram_bot(agent, messages)

    if not api_key and provider not in ("ollama", "vllm", "pollinations", "instinct", "muse"):
        last = next((m["content"] for m in reversed(messages) if m.get("role") == "user"), "")
        return demo_reply(agent.get("name", "Agent"), agent.get("role", "assistant"), last)

    try:
        res = await _invoke_provider(provider, model, api_key, system, messages, base_url)
        res["cost_usd"] = estimate_cost_usd(res["provider"], res["model"], res.get("tokens", 0))
        res["failover_used"] = False
        return res
    except Exception as exc:
        fb_provider = (agent.get("fallback_provider") or "").strip().lower()
        fb_model = (agent.get("fallback_model") or "").strip()
        if _is_quota_error(exc) and fb_provider:
            fb_key = os.getenv(f"{fb_provider.upper()}_API_KEY", "") or api_key
            if not fb_model:
                meta = next((p for p in SUPPORTED_PROVIDERS if p["id"] == fb_provider), None)
                fb_model = meta["default_model"] if meta else model
            res = await _invoke_provider(fb_provider, fb_model, fb_key, system, messages, base_url)
            res["cost_usd"] = estimate_cost_usd(res["provider"], res["model"], res.get("tokens", 0))
            res["failover_used"] = True
            return res
        raise
