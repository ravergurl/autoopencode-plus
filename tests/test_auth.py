#!/usr/bin/env python3
"""
Tests for Authentication System
================================

Tests the auth.py module functionality including:
- Environment variable token resolution
- OpenCode CLI auth.json integration
- Multi-provider support
"""

import json
import os
import platform
from pathlib import Path
from unittest.mock import patch, MagicMock

import pytest
from core.auth import (
    AUTH_TOKEN_ENV_VARS,
    get_auth_token,
    get_auth_token_source,
    get_opencode_data_dir,
    get_auth_config,
    get_authenticated_providers,
    is_provider_authenticated,
    get_provider_token,
    require_auth_token,
    get_sdk_env_vars,
)

# Mock auth.json content
MOCK_AUTH_JSON = {
    "providers": {
        "anthropic": {
            "authenticated": True,
            "accessToken": "sk-ant-test-token"
        },
        "google": {
            "authenticated": True,
            "accessToken": "ya29-test-token"
        },
        "openai": {
            "authenticated": False
        }
    }
}

class TestEnvVarTokenResolution:
    """Tests for environment variable token resolution."""

    @pytest.fixture(autouse=True)
    def clear_env(self):
        """Clear auth environment variables before each test."""
        for var in AUTH_TOKEN_ENV_VARS:
            os.environ.pop(var, None)
        yield
        # Cleanup after test
        for var in AUTH_TOKEN_ENV_VARS:
            os.environ.pop(var, None)

    def test_opencode_oauth_token_from_env(self):
        """Reads OPENCODE_AUTH_TOKEN from environment."""
        test_token = "sk-ant-oat01-test-token"
        os.environ["OPENCODE_AUTH_TOKEN"] = test_token

        token = get_auth_token()
        assert token == test_token

    def test_anthropic_auth_token_from_env(self):
        """Reads ANTHROPIC_AUTH_TOKEN from environment."""
        test_token = "sk-ant-oat01-test-enterprise-token"
        os.environ["ANTHROPIC_AUTH_TOKEN"] = test_token

        token = get_auth_token()
        assert token == test_token

    def test_opencode_oauth_takes_precedence(self):
        """OPENCODE_AUTH_TOKEN takes precedence over ANTHROPIC_AUTH_TOKEN."""
        opencode_token = "sk-ant-oat01-opencode-token"
        anthropic_token = "sk-ant-oat01-anthropic-token"

        os.environ["ANTHROPIC_AUTH_TOKEN"] = anthropic_token
        os.environ["OPENCODE_AUTH_TOKEN"] = opencode_token

        token = get_auth_token()
        assert token == opencode_token

class TestOpenCodeAuthJson:
    """Tests for OpenCode CLI auth.json integration."""

    @pytest.fixture
    def mock_auth_file(self, tmp_path):
        """Create a mock auth.json file."""
        auth_dir = tmp_path / "opencode"
        auth_dir.mkdir(parents=True)
        auth_file = auth_dir / "auth.json"
        auth_file.write_text(json.dumps(MOCK_AUTH_JSON))
        return auth_file

    def test_get_opencode_data_dir(self):
        """Test getting data directory."""
        # Just check it returns a Path and looks reasonable for the OS
        path = get_opencode_data_dir()
        assert isinstance(path, Path)
        if os.name == 'nt':
            assert "opencode" in str(path)
        else:
            assert ".local/share/opencode" in str(path)

    @patch("core.auth.get_opencode_data_dir")
    def test_get_auth_config(self, mock_get_dir, mock_auth_file):
        """Test reading auth config."""
        mock_get_dir.return_value = mock_auth_file.parent
        
        config = get_auth_config()
        assert config == MOCK_AUTH_JSON

    @patch("core.auth.get_auth_config")
    def test_get_authenticated_providers(self, mock_get_config):
        """Test listing authenticated providers."""
        mock_get_config.return_value = MOCK_AUTH_JSON
        
        providers = get_authenticated_providers()
        assert "anthropic" in providers
        assert "google" in providers
        assert "openai" not in providers

    @patch("core.auth.get_auth_config")
    def test_is_provider_authenticated(self, mock_get_config):
        """Test checking provider authentication status."""
        mock_get_config.return_value = MOCK_AUTH_JSON
        
        assert is_provider_authenticated("anthropic")
        assert is_provider_authenticated("google")
        assert not is_provider_authenticated("openai")
        assert not is_provider_authenticated("unknown")

    @patch("core.auth.get_auth_config")
    def test_get_provider_token(self, mock_get_config):
        """Test retrieving provider tokens."""
        mock_get_config.return_value = MOCK_AUTH_JSON
        
        # Test 'accessToken' field (preferred for OAuth)
        assert get_provider_token("anthropic") == "sk-ant-test-token"
        assert get_provider_token("google") == "ya29-test-token"
        # Test missing/unauthenticated
        assert get_provider_token("openai") is None
        assert get_provider_token("unknown") is None

    @patch("core.auth.get_provider_token")
    def test_get_auth_token_defaults_to_anthropic(self, mock_get_token):
        """Test get_auth_token defaults to anthropic provider."""
        mock_get_token.return_value = "anthropic-token"
        assert get_auth_token() == "anthropic-token"
        mock_get_token.assert_called_with("anthropic")

class TestRequireAuthToken:
    """Tests for require_auth_token function."""

    @pytest.fixture(autouse=True)
    def clear_env(self):
        for var in AUTH_TOKEN_ENV_VARS:
            os.environ.pop(var, None)
        yield
        for var in AUTH_TOKEN_ENV_VARS:
            os.environ.pop(var, None)

    @patch("core.auth.get_provider_token")
    def test_require_token_success(self, mock_get_token):
        mock_get_token.return_value = "valid-token"
        assert require_auth_token() == "valid-token"

    @patch("core.auth.get_provider_token")
    def test_require_token_failure(self, mock_get_token):
        mock_get_token.return_value = None
        with pytest.raises(ValueError, match="Authentication required"):
            require_auth_token()

class TestSdkEnvVars:
    """Tests for get_sdk_env_vars function."""

    def test_returns_non_empty_vars(self, monkeypatch):
        """Only returns non-empty environment variables."""
        monkeypatch.setenv("ANTHROPIC_BASE_URL", "https://api.anthropic.com")
        monkeypatch.setenv("DISABLE_TELEMETRY", "1")

        env = get_sdk_env_vars()

        assert env["ANTHROPIC_BASE_URL"] == "https://api.anthropic.com"
        assert env["DISABLE_TELEMETRY"] == "1"

    @patch("core.auth.get_provider_token")
    def test_injects_provider_tokens(self, mock_get_token, monkeypatch):
        """Test that provider tokens are injected into env."""
        def get_token_side_effect(provider):
            if provider == "anthropic": return "ant-token"
            if provider == "google": return "goog-token"
            return None
        
        mock_get_token.side_effect = get_token_side_effect
        
        env = get_sdk_env_vars()
        
        assert env["ANTHROPIC_AUTH_TOKEN"] == "ant-token"
        # We don't inject API keys anymore
        assert "GOOGLE_API_KEY" not in env
        assert "OPENAI_API_KEY" not in env