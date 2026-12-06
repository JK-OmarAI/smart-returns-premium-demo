"""Project-local configuration for Smart Returns Automation MVP."""
from __future__ import annotations

import os
from pathlib import Path
from tempfile import TemporaryDirectory

from app.demo_access import hosted_mode

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def resolve_data_dir() -> Path:
    """Resolve data directory while ensuring it remains inside PROJECT_ROOT."""
    raw = os.getenv("SMART_RETURNS_DATA_DIR")
    target = Path(raw).resolve() if raw else (PROJECT_ROOT / "data").resolve()
    if not target.is_relative_to(PROJECT_ROOT):
        raise ValueError("SMART_RETURNS_DATA_DIR must remain inside Projects/Smart-Returns-Automation")
    target.mkdir(parents=True, exist_ok=True)
    return target


# Hosted instances always start from packaged fixtures and a fresh SQLite database.
_HOSTED_STATE = TemporaryDirectory(prefix="smart-returns-") if hosted_mode() else None
DATA_DIR = Path(_HOSTED_STATE.name) if _HOSTED_STATE else resolve_data_dir()
DEFAULT_POLICY_PATH = PROJECT_ROOT / "data" / "policy.default.json"
ACTIVE_POLICY_PATH = DATA_DIR / "policy.active.json"
DB_PATH = DATA_DIR / "returns.sqlite3"
STATIC_DIR = PROJECT_ROOT / "app" / "static"
