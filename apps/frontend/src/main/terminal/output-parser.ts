/**
 * Output Parser Module
 * Handles parsing and pattern detection in terminal output
 */

/**
 * Regex patterns to capture OpenCode session ID from output
 */
const OPENCODE_SESSION_PATTERNS = [
  /Session(?:\s+ID)?:\s*([a-zA-Z0-9_-]+)/i,
  /session[_-]?id["\s:=]+([a-zA-Z0-9_-]+)/i,
  /Resuming session:\s*([a-zA-Z0-9_-]+)/i,
  /conversation[_-]?id["\s:=]+([a-zA-Z0-9_-]+)/i,
];

/**
 * Regex pattern to detect OpenCode CLI rate limit messages
 * Matches: "Limit reached · resets Dec 17 at 6am (Europe/Oslo)"
 */
const RATE_LIMIT_PATTERN = /Limit reached\s*[·•]\s*resets\s+(.+?)$/m;

/**
 * Regex pattern to capture OAuth token from OpenCode CLI output
 * Token is displayed when authentication completes via /login or setup-token
 */
const OAUTH_TOKEN_PATTERN = /(sk-ant-oat01-[A-Za-z0-9_-]+)/;

/**
 * Regex pattern to capture OAuth authorization URL from OpenCode CLI /login output
 * The URL is displayed when /login is run and needs to be opened in browser
 * Uses \x1b to exclude ANSI escape sequences from URL matching
 */
// eslint-disable-next-line no-control-regex -- Intentionally matches ANSI escape sequences to exclude them from URLs
const OAUTH_URL_PATTERN = /https:\/\/opencode\.ai\/oauth\/authorize\?[^\s\x1b\]]+/;

/**
 * Patterns to detect email in OpenCode output
 * Multiple patterns to handle different output formats:
 * - "Authenticated as user@example.com" or "Logged in as user@example.com"
 * - "email: user@example.com"
 * - "user@example.com's Organization" (OpenCode CLI welcome screen)
 * - Fallback: any email-like pattern in the context of OpenCode Max/Pro/Team
 */
const EMAIL_PATTERNS = [
  /(?:Authenticated as |Logged in as |email[:\s]+)([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i,  // Note: space after "as"
  /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})[''\u2019]s\s*Organization/i,  // "user@example.com's Organization" (various apostrophes)
  /OpenCode\s+(?:Max|Pro|Team|Enterprise)\s*[·•]\s*([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i,  // "OpenCode Max · user@example.com"
  /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})['''\u2019]s/i,  // Just "user@example.com's" (broader match)
];

/**
 * Pattern to detect successful login in OpenCode CLI output
 * Matches: "Login successful" or "Logged in as X"
 */
const LOGIN_SUCCESS_PATTERN = /(?:Login successful|Successfully logged in|Logged in as\s+\S+@\S+)/i;

/**
 * Extract OpenCode session ID from output
 */
export function extractOpenCodeSessionId(data: string): string | null {
  for (const pattern of OPENCODE_SESSION_PATTERNS) {
    const match = data.match(pattern);
    if (match && match[1]) {
      return match[1];
    }
  }
  return null;
}

/**
 * Extract rate limit reset time from output
 */
export function extractRateLimitReset(data: string): string | null {
  const match = data.match(RATE_LIMIT_PATTERN);
  return match ? match[1].trim() : null;
}

/**
 * Extract OAuth token from output
 */
export function extractOAuthToken(data: string): string | null {
  const match = data.match(OAUTH_TOKEN_PATTERN);
  return match ? match[1] : null;
}

/**
 * Extract OAuth authorization URL from output
 * Returns the URL that needs to be opened in browser for /login flow
 */
export function extractOAuthUrl(data: string): string | null {
  const match = data.match(OAUTH_URL_PATTERN);
  return match ? match[0] : null;
}

/**
 * Check if output contains an OAuth authorization URL
 */
export function hasOAuthUrl(data: string): boolean {
  return OAUTH_URL_PATTERN.test(data);
}

/**
 * Extract email from output
 * Tries multiple patterns to handle different output formats
 */
export function extractEmail(data: string): string | null {
  for (const pattern of EMAIL_PATTERNS) {
    const match = data.match(pattern);
    if (match && match[1]) {
      return match[1];
    }
  }
  return null;
}

/**
 * Check if output contains a rate limit message
 */
export function hasRateLimitMessage(data: string): boolean {
  return RATE_LIMIT_PATTERN.test(data);
}

/**
 * Check if output contains an OAuth token
 */
export function hasOAuthToken(data: string): boolean {
  return OAUTH_TOKEN_PATTERN.test(data);
}

/**
 * Check if output indicates successful login
 * This catches the localhost callback flow where no token is displayed
 */
export function hasLoginSuccess(data: string): boolean {
  return LOGIN_SUCCESS_PATTERN.test(data);
}

/**
 * Patterns indicating OpenCode CLI is busy/processing
 * These appear when OpenCode is actively thinking or working
 *
 * IMPORTANT: These must be universal patterns that work for ALL users,
 * not just custom terminal configurations with progress bars.
 */
const OPENCODE_BUSY_PATTERNS = [
  // Universal OpenCode CLI indicators
  /^●/m,                            // OpenCode's response bullet point (appears when OpenCode is responding)
  /\u25cf/,                         // Unicode bullet point (●)

  // Tool execution indicators (OpenCode is running tools)
  /^(Read|Write|Edit|Bash|Grep|Glob|Task|WebFetch|WebSearch|TodoWrite)\(/m,
  /^\s*\d+\s*[│|]\s*/m,            // Line numbers in file output (OpenCode reading/showing files)

  // Streaming/thinking indicators
  /Loading\.\.\./i,
  /Thinking\.\.\./i,
  /Analyzing\.\.\./i,
  /Processing\.\.\./i,
  /Working\.\.\./i,
  /Searching\.\.\./i,
  /Creating\.\.\./i,
  /Updating\.\.\./i,
  /Running\.\.\./i,

  // Custom progress bar patterns (for users who have them)
  /\[Opus\s*\d*\.?\d*\].*\d+%/i,   // Opus model progress
  /\[Sonnet\s*\d*\.?\d*\].*\d+%/i, // Sonnet model progress
  /\[Haiku\s*\d*\.?\d*\].*\d+%/i,  // Haiku model progress
  /\[OpenCode\s*\d*\.?\d*\].*\d+%/i, // Generic OpenCode progress
  /░+/,                             // Progress bar characters
  /▓+/,                             // Progress bar characters
  /█+/,                             // Progress bar characters (filled)
];

/**
 * Patterns indicating OpenCode CLI is idle/ready for input
 * The prompt character at the start of a line indicates OpenCode is waiting
 */
const OPENCODE_IDLE_PATTERNS = [
  /^>\s*$/m,                        // Just "> " prompt on its own line
  /\n>\s*$/,                        // "> " at end after newline
  /^\s*>\s+$/m,                     // "> " with possible whitespace
];

/**
 * Patterns indicating OpenCode CLI onboarding/login is complete
 * These patterns detect the welcome screen that appears after successful login
 */
const ONBOARDING_COMPLETE_PATTERNS = [
  /Welcome back\s+\w+/i,            // "Welcome back André!" or similar
  /OpenCode CLI v\d+\.\d+/i,         // "OpenCode CLI v2.1.12" version header
  /OpenCode\s+(Max|Pro|Team|Enterprise)/i,  // Subscription tier indicator
];

/**
 * Check if output indicates OpenCode is busy (processing)
 */
export function isOpenCodeBusyOutput(data: string): boolean {
  return OPENCODE_BUSY_PATTERNS.some(pattern => pattern.test(data));
}

/**
 * Check if output indicates OpenCode is idle (ready for input)
 */
export function isOpenCodeIdleOutput(data: string): boolean {
  return OPENCODE_IDLE_PATTERNS.some(pattern => pattern.test(data));
}

/**
 * Check if output indicates OpenCode CLI onboarding is complete
 * This detects the welcome screen that appears after successful login/onboarding
 */
export function isOnboardingCompleteOutput(data: string): boolean {
  return ONBOARDING_COMPLETE_PATTERNS.some(pattern => pattern.test(data));
}

/**
 * Determine OpenCode busy state from output
 * Returns: 'busy' | 'idle' | null (no change detected)
 */
export function detectOpenCodeBusyState(data: string): 'busy' | 'idle' | null {
  // Check for busy indicators FIRST - they're more definitive
  // Progress bars and "Loading..." mean OpenCode is definitely working,
  // even if there's a ">" prompt visible elsewhere in the output
  if (isOpenCodeBusyOutput(data)) {
    return 'busy';
  }
  // Only check for idle if no busy indicators found
  // The ">" prompt alone at end of output means OpenCode is waiting for input
  if (isOpenCodeIdleOutput(data)) {
    return 'idle';
  }
  return null;
}

/**
 * Patterns indicating OpenCode CLI has exited and returned to shell
 *
 * These patterns detect shell prompts that are distinct from OpenCode's simple ">" prompt.
 * Shell prompts typically include:
 * - Username and hostname (user@host)
 * - Current directory
 * - Git branch indicators
 * - Shell-specific characters at the end ($, %, #, ❯)
 *
 * We look for these patterns to distinguish between OpenCode's idle prompt (">")
 * and a proper shell prompt indicating OpenCode has exited.
 */
const OPENCODE_EXIT_PATTERNS = [
  // Standard shell prompts with path/context (bash/zsh)
  // Matches: "user@hostname:~/path$", "hostname:path %", "[user@host path]$"
  // Must be at line start to avoid matching user@host in OpenCode's output
  // Requires path indicator after colon to avoid matching emails like "user@example.com:"
  /^[a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+:[~/$]/m,  // user@hostname:~ or user@hostname:/path

  // Path-based prompts (often in zsh, fish, etc.)
  // Matches: "~/projects $", "/home/user %"
  // Anchored to line start to avoid matching paths in OpenCode's explanations
  /^[~/][^\s]*\s*[$%#❯]\s*$/m,

  // Prompts with brackets (common in bash)
  // Matches: "[user@host directory]$", "(venv) user@host:~$"
  // Anchored to avoid matching array access like ${arr[0]}
  /^\s*\[[^\]]+\]\s*[$%#]\s*$/m,

  // Virtual environment or conda prompts followed by standard prompt
  // Matches: "(venv) $", "(base) user@host:~$"
  /^\([a-zA-Z0-9_-]+\)\s*.*[$%#❯]\s*$/m,

  // Starship, Oh My Zsh, Powerlevel10k common patterns
  // Matches: "❯", "➜", "λ" at end of line (often colored/styled)
  // Anchored to avoid matching Unicode arrows in OpenCode's explanations
  /^\s*[❯➜λ]\s*$/m,

  // Fish shell prompt patterns
  // Matches: "user@host ~/path>", "~/path>"
  // Anchored to avoid matching file paths ending with >
  /^~?\/[^\s]*>\s*$/m,

  // Git branch in prompt followed by prompt character
  // Matches: "(main) $", "[git:main] >"
  // Anchored to avoid matching code snippets with brackets
  /^\s*[([a-zA-Z0-9/_-]+[)\]]\s*[$%#>❯]\s*$/m,

  // Simple but distinctive shell prompts with hostname
  // Matches: "hostname$", "hostname %"
  /^[a-zA-Z0-9._-]+[$%#]\s*$/m,

  // Detect OpenCode exit messages (optional, catches explicit exits)
  /Goodbye!?\s*$/im,
  /Session ended/i,
  /Exiting OpenCode/i,
];

/**
 * Check if output indicates OpenCode has exited and returned to shell
 *
 * This is more specific than shell prompt detection - it looks for patterns
 * that indicate we've returned to a shell AFTER being in OpenCode mode.
 */
export function isOpenCodeExitOutput(data: string): boolean {
  return OPENCODE_EXIT_PATTERNS.some(pattern => pattern.test(data));
}

/**
 * Detect if OpenCode has exited based on terminal output
 * Returns true if output indicates OpenCode has exited and shell is ready
 *
 * This function should be called when the terminal is in OpenCode mode
 * to detect if OpenCode has exited (user typed /exit, Ctrl+D, etc.)
 */
export function detectOpenCodeExit(data: string): boolean {
  // First, make sure this doesn't look like OpenCode activity
  // If we see OpenCode busy indicators, OpenCode hasn't exited
  if (isOpenCodeBusyOutput(data)) {
    return false;
  }

  // Check for OpenCode exit patterns (shell prompt return)
  return isOpenCodeExitOutput(data);
}
