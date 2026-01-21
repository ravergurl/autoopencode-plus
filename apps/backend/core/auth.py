"""
Authentication helpers for AutoOpenCode (OpenCode CLI).

Provides multi-provider authentication support for OpenCode CLI,
reading credentials from auth.json and handling login flows.
"""

import json
import logging
import os
import subprocess
import shutil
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

# Priority order for auth token resolution (Legacy/Override support)
AUTH_TOKEN_ENV_VARS = [
    "OPENCODE_AUTH_TOKEN",
    # Legacy/Enterprise env vars - kept for compatibility but OAuth preferred
    "ANTHROPIC_AUTH_TOKEN",
]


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
    # TOP LEVEL in auth.json are the providers
    return [p_id for p_id, p_data in config.items() if isinstance(p_data, dict)]


def is_provider_authenticated(provider_id: str) -> bool:
    """Check if a specific provider is authenticated via OAuth."""
    config = get_auth_config()
    return provider_id in config


def get_provider_token(provider_id: str) -> Optional[str]:
    """Get the OAuth token for a specific provider."""
    config = get_auth_config()
    provider_data = config.get(provider_id, {})
    # Prioritize access token for OAuth flows
    return (
        provider_data.get("access")
        or provider_data.get("token")
        or provider_data.get("key")
    )


# Environment variables to pass through to SDK subprocess
SDK_ENV_VARS = [
    "ANTHROPIC_BASE_URL",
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


def get_sdk_env_vars() -> dict[str, str]:
    """Get environment variables to pass to the agent subprocess."""
    env = {}
    for var in SDK_ENV_VARS:
        value = os.environ.get(var)
        if value:
            env[var] = value

    # Inject OAuth tokens from auth.json if available
    # This allows the agent to use the authenticated session without API keys
    providers = ["anthropic", "google", "openai"]
    for p in providers:
        token = get_provider_token(p)
        if token:
            # We map OAuth tokens to specific env vars that the SDK expects
            # For Anthropic, ANTHROPIC_AUTH_TOKEN is used for OAuth/session tokens
            if p == "anthropic":
                env["ANTHROPIC_AUTH_TOKEN"] = token
            # For others, we might need specific handling or just pass as generic auth
            # Future expansion: Handle other provider OAuth mapping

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


def ensure_authenticated(provider: Optional[str] = None) -> bool:
    """Ensure the user is authenticated for at least one provider or a specific one."""
    if provider:
        if is_provider_authenticated(provider):
            return True
        return trigger_login(provider)

    # Check if any provider is authenticated
    authenticated = get_authenticated_providers()
    if authenticated:
        return True

    # Default to login
    return trigger_login()


def get_auth_token() -> Optional[str]:
    """
    Get the primary authentication token.
    Checks environment variables first, then defaults to 'anthropic' provider token.
    """
    # 1. Check env vars
    for var in AUTH_TOKEN_ENV_VARS:
        token = os.environ.get(var)
        if token:
            return token

    # 2. Check providers in order of preference
    for p in ["anthropic", "google", "openai"]:
        token = get_provider_token(p)
        if token:
            return token

    return None


def get_auth_token_source() -> Optional[str]:
    """Get the source of the auth token."""
    for var in AUTH_TOKEN_ENV_VARS:
        if os.environ.get(var):
            return var

    for p in ["anthropic", "google", "openai"]:
        if get_provider_token(p):
            return f"auth.json ({p})"

    return None


def require_auth_token() -> str:
    """Legacy compatibility: Return primary token."""
    token = get_auth_token()
    if not token:
        raise ValueError("Authentication required. Run 'opencode auth login'")
    return token


def ensure_OPENCODE_AUTH_TOKEN() -> bool:
    """Backward compatibility for rebranded auth check."""
    return ensure_authenticated()


def validate_token_not_encrypted(token: str) -> None:
    """Placeholder for rebranding compatibility."""
    pass
