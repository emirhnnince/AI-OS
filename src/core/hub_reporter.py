"""
AI OS -> Agent Hub Mini-Sentry Hata Bildiricisi
Kritik runtime veya API hatalarını güvenli bir şekilde Agent Hub /errors ucuna raporlar.
Tokenlar yalnızca yerel .env.local veya ortam değişkenlerinden okunur.
"""

import os
import json
import traceback
import urllib.request
from typing import Optional


def _load_env_local() -> dict:
    env = {}
    env_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".env.local"))
    if os.path.exists(env_path):
        try:
            with open(env_path, "r", encoding="utf-8") as f:
                for line in f:
                    s = line.strip()
                    if s and not s.startswith("#") and "=" in s:
                        k, v = s.split("=", 1)
                        env[k.strip()] = v.strip().strip('"').strip("'")
        except Exception:
            pass
    return env


def report_error_to_hub(message: str, source: str = "backend", exc: Optional[BaseException] = None) -> bool:
    """Kritik hataları Agent Hub Mini-Sentry (/errors) ucuna gönderir."""
    local_env = _load_env_local()
    origin = (os.environ.get("AGENT_HUB_ORIGIN") or local_env.get("AGENT_HUB_ORIGIN") or "").rstrip("/")
    project_id = os.environ.get("AGENT_HUB_PROJECT_ID") or local_env.get("AGENT_HUB_PROJECT_ID") or ""
    token = os.environ.get("AGENT_HUB_TOKEN") or local_env.get("AGENT_HUB_TOKEN") or ""

    if not origin or not project_id or not token:
        return False

    stack = traceback.format_exc() if exc else ""
    payload = {
        "message": str(message)[:500],
        "source": source,
        "level": "error",
        "stack": stack[:2000],
    }

    try:
        req = urllib.request.Request(
            f"{origin}/api/agent/hub/projects/{project_id}/errors",
            data=json.dumps(payload).encode("utf-8"),
            method="POST",
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
                "User-Agent": "AI-OS-MiniSentry/1.0",
            },
        )
        with urllib.request.urlopen(req, timeout=3) as resp:
            return 200 <= resp.status < 300
    except Exception:
        return False
