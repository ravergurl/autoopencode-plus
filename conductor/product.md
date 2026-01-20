# Product Definition - autoopencode

## Vision
autoopencode is an autonomous multi-agent coding framework that plans, builds, and validates software by leveraging the **opencode CLI**. It provides a unified, agentic interface for autonomous development, moving away from model-specific branding.

## Core Goals
1. **OpenCode Integration:** Replace specific OpenCode/Gemini CLI dependencies with the opencode CLI as the primary execution engine.
2. **Autonomous Execution:** Orchestrate multiple agents to handle planning, implementation, and validation via opencode.
3. **Framework Agnostic:** Design the system to be capable of utilizing various backends while presenting a consistent opencode-based workflow.

## Key Features
- **Opencode Orchestrator:** Agents specialized in driving the opencode CLI for complex tasks.
- **Parallel Agent Terminals:** Multiple instances of opencode running in parallel for faster iteration.
- **Self-Healing QA:** Automated validation loop that uses opencode to fix detected issues.
