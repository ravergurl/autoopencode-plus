"""
AI Resolver Module
==================

AI-based conflict resolution for the AutoOpenCode merge system.

This module provides intelligent conflict resolution using AI with
minimal context to reduce token usage and cost.

Components:
- AIResolver: Main resolver class
- ConflictContext: Minimal context for AI prompts
- create_opencode_resolver: Factory for opencode-based resolver

Usage:
    from merge.ai_resolver import AIResolver, create_opencode_resolver

    # Create resolver with opencode integration
    resolver = create_opencode_resolver()

    # Or create with custom AI function
    resolver = AIResolver(ai_call_fn=my_ai_function)

    # Resolve a conflict
    result = resolver.resolve_conflict(conflict, baseline_code, task_snapshots)
"""

from .opencode_client import create_opencode_resolver
from .context import ConflictContext
from .resolver import AIResolver

__all__ = [
    "AIResolver",
    "ConflictContext",
    "create_opencode_resolver",
]
