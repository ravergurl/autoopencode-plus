# Implementation Plan - AutoOpenCode Transition

## Phase 1: Rebranding
- [x] Task: Global rebranding search and replace
    - [x] Rename package.json name fields (root and frontend)
    - [x] Update root README.md
    - [x] Update frontend translation files (i18n)
    - [x] Perform global string replacement (Auto-Claude -> AutoOpenCode, etc.)
    - [x] Rename directories and files containing 'opencode'
- [x] Task: Conductor - User Manual Verification 'Phase 1: Rebranding' (Protocol in workflow.md)

## Phase 2: Core CLI Integration (OpenCode CLI)
- [x] Task: Backend Authentication Refactor
    - [x] Implement multi-provider auth logic in `core/auth.py`
    - [x] Update `core/client.py` to use `find_opencode_cli`
    - [x] Update environment variable passthrough for multiple providers
- [x] Task: Terminal/Agent Execution Swap
    - [x] Locate and modify terminal/agent execution logic to use 'opencode' CLI
    - [x] Create drop-in replacement SDK `opencode_agent_sdk` using ACP protocol
- [x] Task: Verification
    - [x] Verify 'opencode auth list' integration
    - [x] Verify basic 'opencode' command execution from within the app
- [x] Task: Conductor - User Manual Verification 'Phase 2: Core CLI Integration' (Protocol in workflow.md)