"""
OpenCode SDK Client Factory
===========================

Provides utilities for finding the OpenCode CLI and creating SDK clients.
"""

import os
import shutil
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

from opencode_agent_sdk import OpenCodeAgentOptions, OpenCodeSDKClient

logger = logging.getLogger(__name__)

# Alias for compatibility with other modules
opencodeClient = OpenCodeSDKClient


def find_opencode_cli() -> Optional[str]:
    """
    Find the opencode CLI executable path.

    Checks environment variables and platform-specific standard paths.
    """
    # 1. Check environment variable override
    env_path = os.environ.get("OPENCODE_CLI_PATH")
    if env_path and os.path.exists(env_path):
        return env_path

    # 2. Check system PATH
    system_path = shutil.which("opencode")
    if system_path:
        return system_path

    # 3. Check common platform-specific locations
    from core.platform import get_opencode_detection_paths

    for path in get_opencode_detection_paths():
        if os.path.exists(path):
            return path

    return None


def create_client(
    project_dir: Path,
    spec_dir: Path,
    model: str,
    agent_type: str = "coder",
    max_thinking_tokens: Optional[int] = None,
    **kwargs,
) -> OpenCodeSDKClient:
    """
    Create a configured opencode SDK client instance.

    Args:
        project_dir: Working directory for the agent
        spec_dir: Directory containing the implementation spec
        model: Model identifier to use
        agent_type: Type of agent (determines tool permissions)
        max_thinking_tokens: Optional budget for extended thinking
        **kwargs: Additional options passed to OpenCodeAgentOptions

    Returns:
        Configured OpenCodeSDKClient instance
    """
    from core.auth import get_sdk_env_vars
    from agents.tools_pkg import get_allowed_tools

    # Get environment variables for SDK subprocess
    sdk_env = get_sdk_env_vars()

    # Get allowed tools for this agent type
    # This respects AGENT_CONFIGS defined in agents/tools_pkg/models.py
    allowed_tools = get_allowed_tools(agent_type)

    # Find opencode CLI path
    cli_path = find_opencode_cli()

    # Configure options
    options = OpenCodeAgentOptions(
        model=model,
        allowed_tools=allowed_tools,
        cwd=str(project_dir.resolve()),
        env=sdk_env,
        cli_path=cli_path,
        max_thinking_tokens=max_thinking_tokens,
        **kwargs,
    )

    return OpenCodeSDKClient(options=options)


def create_opencode_client(*args, **kwargs) -> OpenCodeSDKClient:
    """Compatibility alias for create_client."""
    return create_client(*args, **kwargs)
