#!/usr/bin/env python3
"""
Tests for Client Creation and Token Validation
===============================================

Tests the client.py and simple_client.py module functionality including:
- Token validation before SDK initialization
- Client creation with valid tokens
"""

from unittest.mock import MagicMock, patch
import os
import pytest

class TestClientTokenValidation:
    """Tests for client token validation."""

    def test_create_client_accepts_valid_plaintext_token(self, tmp_path, monkeypatch):
        """Verify create_client() accepts valid plaintext tokens and creates SDK client."""
        valid_token = "sk-ant-oat01-valid-plaintext-token"
        monkeypatch.setenv("OPENCODE_AUTH_TOKEN", valid_token)
        
        # Mock get_provider_token to return None so we fallback to env var
        monkeypatch.setattr("core.auth.get_provider_token", lambda p: None)
        
        # Mock ensure_authenticated to return True
        monkeypatch.setattr("core.auth.ensure_authenticated", lambda p: True)

        # Mock the SDK client to avoid actual initialization
        mock_sdk_client = MagicMock()
        with patch("core.client.OpenCodeSDKClient", return_value=mock_sdk_client):
            from core.client import create_client

            client = create_client(tmp_path, tmp_path, "opencode-sonnet-4", "coder")

            # Verify SDK client was created
            assert client is mock_sdk_client

    def test_create_simple_client_accepts_valid_plaintext_token(self, monkeypatch):
        """Verify create_simple_client() accepts valid plaintext tokens and creates SDK client."""
        valid_token = "sk-ant-oat01-valid-plaintext-token"
        monkeypatch.setenv("OPENCODE_AUTH_TOKEN", valid_token)
        
        monkeypatch.setattr("core.auth.get_provider_token", lambda p: None)
        monkeypatch.setattr("core.auth.ensure_authenticated", lambda p: True)

        # Mock the SDK client to avoid actual initialization
        mock_sdk_client = MagicMock()
        with patch(
            "core.simple_client.OpenCodeSDKClient", return_value=mock_sdk_client
        ):
            from core.simple_client import create_simple_client

            client = create_simple_client(agent_type="merge_resolver")

            # Verify SDK client was created
            assert client is mock_sdk_client