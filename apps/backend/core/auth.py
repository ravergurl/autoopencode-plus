"""
Authentication helpers for AutoOpenCode (OpenCode CLI).

Provides multi-provider authentication support for OpenCode CLI,
reading credentials from auth.json and handling login flows.
"""

import json
import logging
import os
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Optional

from core.platform import (
    find_executable,
    get_opencode_detection_paths,
    is_linux,
    is_macos,
    is_windows,
)

logger = logging.getLogger(__name__)

# Constants for OpenCode CLI
OPENCODE_AUTH_FILE = "auth.json"

def get_opencode_data_dir() -> Path:
    """Get the OpenCode CLI data directory where auth.json is stored."""
    if is_windows():
        # %USERPROFILE%\.local\share\opencode
        base = os.environ.get("USERPROFILE", os.path.expanduser("~"))
        return Path(base) / ".local" / "share" / "opencode"
    else:
        # ~/.local/share/opencode
        return Path.home() / ".local" / "share" / "opencode"

def get_auth_config() -> Dict[str, Any]:
    """Read the OpenCode CLI auth.json file."""
    auth_path = get_opencode_data_dir() / OPENCODE_AUTH_FILE
    if not auth_path.exists():
        return {}
    
    try:
        with open(auth_path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        logger.error(f"Failed to read OpenCode auth file: {e}")
        return {}

def get_authenticated_providers() -> List[str]:
    """Get a list of authenticated providers from auth.json."""
    config = get_auth_config()
    providers = config.get("providers", {})
    return [p_id for p_id, p_data in providers.items() if p_data.get("authenticated", False)]

def is_provider_authenticated(provider_id: str) -> bool:
    """Check if a specific provider is authenticated."""
    config = get_auth_config()
    provider_data = config.get("providers", {}).get(provider_id, {})
    return provider_data.get("authenticated", False)

def get_provider_token(provider_id: str) -> Optional[str]:
    """Get the token for a specific provider."""
    config = get_auth_config()
    provider_data = config.get("providers", {}).get(provider_id, {})
    return provider_data.get("token") or provider_data.get("accessToken")

# Environment variables to pass through to SDK subprocess
SDK_ENV_VARS = [
    "ANTHROPIC_BASE_URL",
    "ANTHROPIC_AUTH_TOKEN",
    "GOOGLE_API_KEY",
    "OPENAI_API_KEY",
    "DEEPSEEK_API_KEY",
    "GROQ_API_KEY",
    "NO_PROXY",
    "DISABLE_TELEMETRY",
    "DISABLE_COST_WARNINGS",
    "API_TIMEOUT_MS",
    "OPENCODE_GIT_BASH_PATH",
]

def _find_git_bash_path() -> Optional[str]:
    """Find git-bash (bash.exe) path on Windows."""
    if not is_windows():
        return None
    existing = os.environ.get("OPENCODE_GIT_BASH_PATH")
    if existing and os.path.exists(existing):
        return existing
    
    # Best-effort detection
    git_cmd = shutil.which("git")
    if git_cmd:
        git_dir = os.path.dirname(git_cmd)
        bash_path = os.path.join(os.path.dirname(git_dir), "bin", "bash.exe")
        if os.path.exists(bash_path):
            return bash_path
    return None

import shutil

def get_sdk_env_vars() -> dict[str, str]:
    """Get environment variables to pass to the agent subprocess."""
    env = {}
    for var in SDK_ENV_VARS:
        value = os.environ.get(var)
        if value:
            env[var] = value
            
    # Add provider tokens from auth.json to environment if not already set
    providers = ["anthropic", "google", "openai", "deepseek", "groq"]
    for p in providers:
        env_key = f"{p.upper()}_API_KEY"
        if p == "anthropic":
            env_key = "ANTHROPIC_AUTH_TOKEN"
            
        if env_key not in env:
            token = get_provider_token(p)
            if token:
                env[env_key] = token

    # Windows-specific: Git Bash path
    if is_windows() and "OPENCODE_GIT_BASH_PATH" not in env:
        bash_path = _find_git_bash_path()
        if bash_path:
            env["OPENCODE_GIT_BASH_PATH"] = bash_path

    env["PYTHONPATH"] = ""
    return env

def trigger_login(provider: Optional[str] = None) -> bool:
    """Trigger OpenCode CLI login flow."""
    cmd = ["opencode", "auth", "login"]
    if provider:
        cmd.append(provider)
    try:
        subprocess.run(cmd, check=True)
        return True
    except Exception as e:
        print(f"Login failed: {e}")
        return False

def ensure_authenticated(provider: str = "anthropic") -> bool:
    """Ensure the user is authenticated for a specific provider."""
    if is_provider_authenticated(provider):
        return True
    return trigger_login(provider)

def require_auth_token() -> str:
    """Legacy compatibility: Return primary token."""
    token = get_provider_token("anthropic") or os.environ.get("OPENCODE_AUTH_TOKEN")
    if not token:
        raise ValueError("Authentication required. Run 'opencode auth login'")
    return token

def validate_token_not_encrypted(token: str) -> None:
    """Placeholder for rebranding compatibility."""
    pass
