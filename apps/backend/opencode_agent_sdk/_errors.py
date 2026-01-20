class OpenCodeSDKError(Exception):
    """Base class for SDK errors."""
    pass

class CLIConnectionError(OpenCodeSDKError):
    """Error connecting to the CLI."""
    pass

class CLINotFoundError(OpenCodeSDKError):
    """CLI binary not found."""
    pass

class ProcessError(OpenCodeSDKError):
    """Error in the CLI process."""
    def __init__(self, message, exit_code=None, stderr=None):
        super().__init__(message)
        self.exit_code = exit_code
        self.stderr = stderr

class CLIJSONDecodeError(OpenCodeSDKError):
    """Error decoding JSON from CLI."""
    pass
