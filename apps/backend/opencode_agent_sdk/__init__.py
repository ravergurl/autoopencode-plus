import asyncio
import json
import os
import shutil
import sys
import subprocess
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
        node_exe = shutil.which("node") or "node"
        cli_js = os.path.join(
            os.environ.get("APPDATA", ""), "npm/node_modules/opencode-ai/bin/opencode"
        )

        if not os.path.exists(cli_js):
            # Fallback to standard CLI find
            cli_path = self.options.cli_path or shutil.which("opencode")
            if not cli_path:
                raise CLINotFoundError("opencode CLI not found")

            if sys.platform == "win32":
                cmd_str = f'"{cli_path}" acp'
                self._process = await asyncio.create_subprocess_shell(
                    cmd_str,
                    stdin=asyncio.subprocess.PIPE,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.DEVNULL,
                    env={**os.environ, **self.options.env},
                )
            else:
                self._process = await asyncio.create_subprocess_exec(
                    cli_path,
                    "acp",
                    stdin=asyncio.subprocess.PIPE,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.DEVNULL,
                    env={**os.environ, **self.options.env},
                )
        else:
            self._process = await asyncio.create_subprocess_exec(
                node_exe,
                cli_js,
                "acp",
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
                env={**os.environ, **self.options.env},
            )

        self._reader = self._process.stdout
        self._writer = self._process.stdin

        # Start background reader
        self._background_tasks.append(asyncio.create_task(self._read_loop()))

        # Initialize
        await self._send_request(
            "initialize",
            {
                "protocolVersion": 1,
                "clientCapabilities": {},
                "clientInfo": {"name": "AutoOpenCode", "version": "1.0.0"},
            },
        )

        # Create session
        resp = await self._send_request(
            "session/new", {"cwd": self.options.cwd or os.getcwd(), "mcpServers": []}
        )
        self._session_id = resp["sessionId"]

        # Set session model if provided
        if self.options.model:
            model_id = self.options.model
            # Ensure we use provider/model format if it's a known model
            if model_id == "gemini-3-flash-preview":
                model_id = "google/gemini-3-flash-preview"

            await self._send_request(
                "session/setModel",
                {"sessionId": self._session_id, "modelId": model_id},
            )

    async def _stderr_loop(self):
        try:
            while True:
                line = await self._process.stderr.readline()
                if not line:
                    break
                print(f"DEBUG [opencode-stderr]: {line.decode().strip()}")
        except Exception:
            pass

    async def _read_loop(self):
        try:
            buffer = bytearray()
            while True:
                chunk = await self._reader.read(4096)
                if not chunk:
                    break

                buffer.extend(chunk)
                while b"\n" in buffer:
                    line, buffer = buffer.split(b"\n", 1)
                    line_str = line.decode().strip()
                    if not line_str:
                        continue

                    try:
                        data = json.loads(line_str)
                        if "method" in data:
                            if data["method"] == "session/update":
                                await self._response_queue.put(data["params"]["update"])
                        elif "id" in data:
                            req_id = data["id"]
                            if req_id in self._pending_requests:
                                self._pending_requests[req_id].set_result(data)
                    except Exception:
                        pass
        except asyncio.CancelledError:
            pass
        except Exception:
            pass

    async def _send_request(self, method: str, params: dict) -> dict:
        req_id = self._request_id
        self._request_id += 1

        loop = asyncio.get_running_loop()
        future = loop.create_future()
        self._pending_requests[req_id] = future

        req = {"jsonrpc": "2.0", "id": req_id, "method": method, "params": params}

        try:
            self._writer.write(json.dumps(req).encode() + b"\n")
            await self._writer.drain()

            # Wait for response with longer timeout (120s)
            try:
                response = await asyncio.wait_for(future, timeout=120.0)
            except asyncio.TimeoutError:
                raise OpenCodeSDKError(
                    f"Request {method} (ID: {req_id}) timed out after 120s"
                )

            if "error" in response:
                error = response["error"]
                raise OpenCodeSDKError(
                    f"ACP Error ({error.get('code')}): {error.get('message')}"
                )

            return response.get("result", {})
        finally:
            self._pending_requests.pop(req_id, None)

    async def query(self, prompt: str):
        if not self._session_id:
            print("DEBUG: Client not connected, connecting now...")
            await self.connect()

        params = {
            "sessionId": self._session_id,
            "prompt": [{"type": "text", "text": prompt}],
        }
        # ACP session/prompt returns immediately, updates come via session/update
        await self._send_request("session/prompt", params)

    async def receive_response(self) -> AsyncIterator[Union[Message, ResultMessage]]:
        while True:
            try:
                # Use a timeout for receiving chunks to avoid hanging forever
                update = await asyncio.wait_for(
                    self._response_queue.get(), timeout=300.0
                )
            except asyncio.TimeoutError:
                print("DEBUG: Timed out waiting for session update")
                yield ResultMessage(status="error")
                return

            u_type = update.get("sessionUpdate") or update.get("type")
            print(f"DEBUG: Processing update type: {u_type}")

            if u_type == "agent_thought":
                # thinking = update.get("thought", "")
                pass
            elif u_type == "agent_message_chunk":
                content = update.get("content", {})
                if content.get("type") == "text":
                    yield AssistantMessage(content=[TextBlock(text=content["text"])])
            elif u_type == "tool_call":
                yield AssistantMessage(
                    content=[
                        ToolUseBlock(
                            id=update["toolCallId"],
                            name=update["title"],
                            input=update.get("rawInput", {}),
                        )
                    ]
                )
            elif u_type == "step-finish":
                # In ACP, step-finish usually means the agent is done with the current turn
                print("DEBUG: Turn finished (step-finish)")
                yield ResultMessage(status="success")
                return
            elif u_type == "session-finish":
                print("DEBUG: Session finished (session-finish)")
                yield ResultMessage(status="success")
                return

    async def disconnect(self):
        print("DEBUG: Disconnecting...")
        for task in self._background_tasks:
            task.cancel()

        if self._background_tasks:
            # Wait for tasks to be cancelled
            await asyncio.gather(*self._background_tasks, return_exceptions=True)
            self._background_tasks = []

        if self._process:
            try:
                self._process.terminate()
                await self._process.wait()
            except:
                pass
            self._process = None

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
