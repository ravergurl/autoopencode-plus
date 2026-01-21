from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Union

@dataclass
class TextBlock:
    text: str
    type: str = "text"

@dataclass
class ThinkingBlock:
    thinking: str
    signature: str
    type: str = "thinking"

@dataclass
class ToolUseBlock:
    id: str
    name: str
    input: Dict[str, Any]
    type: str = "tool_use"

@dataclass
class ToolResultBlock:
    tool_use_id: str
    content: Union[str, List[Dict[str, Any]]]
    is_error: bool = False
    type: str = "tool_result"

ContentBlock = Union[TextBlock, ThinkingBlock, ToolUseBlock, ToolResultBlock]

@dataclass(kw_only=True)
class Message:
    role: str
    content: List[ContentBlock]

@dataclass(kw_only=True)
class AssistantMessage(Message):
    role: str = "assistant"

@dataclass(kw_only=True)
class UserMessage(Message):
    role: str = "user"

@dataclass(kw_only=True)
class SystemMessage(Message):
    role: str = "system"

@dataclass
class ResultMessage:
    status: str
    total_cost_usd: float = 0.0
    type: str = "result"

@dataclass
class HookMatcher:
    matcher: str
    hooks: List[Any]
    timeout: Optional[float] = None

@dataclass
class ClaudeAgentOptions: # Kept name for drop-in compatibility
    model: Optional[str] = None
    system_prompt: Optional[str] = None
    allowed_tools: Optional[List[str]] = None
    mcp_servers: Optional[Dict[str, Any]] = None
    hooks: Optional[Dict[str, List[HookMatcher]]] = None
    cwd: Optional[str] = None
    env: Dict[str, str] = field(default_factory=dict)
    max_thinking_tokens: Optional[int] = None
    max_turns: int = 1000
    max_buffer_size: int = 1024 * 1024
    enable_file_checkpointing: bool = False
    cli_path: Optional[str] = None
    user: Optional[str] = None
    settings: Optional[str] = None
    sandbox: Optional[Dict[str, Any]] = None
    tools: Optional[Union[List[str], str]] = None
    disallowed_tools: Optional[List[str]] = None
    fallback_model: Optional[str] = None
    betas: Optional[List[str]] = None
    permission_prompt_tool_name: Optional[str] = None
    permission_mode: Optional[str] = None
    continue_conversation: bool = False
    resume: Optional[str] = None
    add_dirs: Optional[List[str]] = None
    include_partial_messages: bool = False
    fork_session: bool = False
    agents: Optional[Dict[str, Any]] = None
    setting_sources: Optional[List[str]] = None
    plugins: Optional[List[Dict[str, Any]]] = None
    extra_args: Dict[str, Any] = field(default_factory=dict)
    stderr: Optional[Any] = None
    debug_stderr: Optional[Any] = None

OpenCodeAgentOptions = ClaudeAgentOptions