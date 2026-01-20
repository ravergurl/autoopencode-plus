import asyncio
import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any, AsyncIterator, Dict, List, Optional, Union

from .types import (
    AssistantMessage,
    Message,
    OpenCodeAgentOptions,
    ResultMessage,
    SystemMessage,
    TextBlock,
    ToolResultBlock,
    ToolUseBlock,
    UserMessage,
)
from ._errors import (
    OpenCodeSDKError,
    CLIConnectionError,
    CLINotFoundError,
    ProcessError,
    CLIJSONDecodeError,
)

class OpenCodeSDKClient:
    """
    Drop-in replacement for ClaudeSDKClient that uses opencode acp.
    """
    def __init__(self, options: Optional[OpenCodeAgentOptions] = None):
        self.options = options or OpenCodeAgentOptions()
        self._process = None
        self._reader = None
        self._writer = None
        self._session_id = None
        self._response_queue = asyncio.Queue()
        self._request_id = 1
        self._background_tasks = []
        self._pending_requests = {}

    async def connect(self):
        # Find opencode
        cli_path = self.options.cli_path or shutil.which("opencode")
        if not cli_path:
            raise CLINotFoundError("opencode CLI not found")

        args = ["acp"]
        if self.options.cwd:
            args.extend(["--cwd", self.options.cwd])

        try:
            self._process = await asyncio.create_subprocess_exec(
                cli_path,
                *args,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                env={**os.environ, **self.options.env}
            )
        except Exception as e:
            raise CLIConnectionError(f"Failed to start opencode process: {e}")

        self._reader = self._process.stdout
        self._writer = self._process.stdin

        # Start background reader
        self._background_tasks.append(asyncio.create_task(self._read_loop()))

        # Initialize
        await self._send_request("initialize", {
            "protocolVersion": 1,
            "clientCapabilities": {},
            "clientInfo": {"name": "AutoOpenCode", "version": "1.0.0"}
        })
        
        # Create session
        resp = await self._send_request("session/new", {
            "cwd": self.options.cwd or os.getcwd(),
            "mcpServers": []
        })
        self._session_id = resp["sessionId"]

    async def _read_loop(self):
        try:
            while True:
                line = await self._reader.readline()
                if not line:
                    break
                try:
                    data = json.loads(line)
                    if "method" in data:
                        if data["method"] == "session/update":
                            await self._response_queue.put(data["params"]["update"])
                    elif "id" in data:
                        req_id = data["id"]
                        if req_id in self._pending_requests:
                            self._pending_requests[req_id].set_result(data)
                except Exception as e:
                    # Ignore decode errors for non-json output (logs, etc.)
                    pass
        except asyncio.CancelledError:
            pass

    async def _send_request(self, method: str, params: dict) -> dict:
        req_id = self._request_id
        self._request_id += 1
        
        loop = asyncio.get_running_loop()
        future = loop.create_future()
        self._pending_requests[req_id] = future
        
        req = {
            "jsonrpc": "2.0",
            "id": req_id,
            "method": method,
            "params": params
        }
        
        try:
            self._writer.write(json.dumps(req).encode() + b"\n")
            await self._writer.drain()
            
            # Wait for response with timeout
            response = await asyncio.wait_for(future, timeout=30.0)
            
            if "error" in response:
                error = response["error"]
                raise OpenCodeSDKError(f"ACP Error ({error.get('code')}): {error.get('message')}")
            
            return response.get("result", {})
        finally:
            self._pending_requests.pop(req_id, None)

    async def query(self, prompt: str):
        if not self._session_id:
            await self.connect()
            
        params = {
            "sessionId": self._session_id,
            "prompt": [{"type": "text", "text": prompt}]
        }
        # ACP session/prompt returns immediately, updates come via session/update
        await self._send_request("session/prompt", params)

    async def receive_response(self) -> AsyncIterator[Union[Message, ResultMessage]]:
        while True:
            update = await self._response_queue.get()
            
            u_type = update.get("sessionUpdate") or update.get("type")
            
            if u_type == "agent_thought":
                # thinking = update.get("thought", "")
                pass
            elif u_type == "agent_message_chunk":
                content = update.get("content", {})
                if content.get("type") == "text":
                    yield AssistantMessage(content=[TextBlock(text=content["text"])])
            elif u_type == "tool_call":
                yield AssistantMessage(content=[ToolUseBlock(
                    id=update["toolCallId"],
                    name=update["title"],
                    input=update.get("rawInput", {})
                )])
            elif u_type == "step-finish":
                # In ACP, step-finish usually means the agent is done with the current turn
                yield ResultMessage(status="success")
                return
            
            # TODO: Handle more ACP update types (e.g. tool_call_update, errors)

    async def disconnect(self):
        for task in self._background_tasks:
            task.cancel()
        if self._process:
            try:
                self._process.terminate()
                await self._process.wait()
            except:
                pass

    async def __aenter__(self):
        await self.connect()
        return self

    async def __aexit__(self, exc_type, exc, tb):
        await self.disconnect()

async def query(prompt: str, **kwargs) -> str:
    """Simplified query function."""
    options = OpenCodeAgentOptions(**kwargs)
    async with OpenCodeSDKClient(options) as client:
        await client.query(prompt)
        full_text = ""
        async for msg in client.receive_response():
            if isinstance(msg, AssistantMessage):
                for block in msg.content:
                    if isinstance(block, TextBlock):
                        full_text += block.text
        return full_text
