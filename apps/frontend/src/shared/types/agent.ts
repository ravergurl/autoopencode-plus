/**
 * Agent-related types (OpenCode profiles and authentication)
 */

// ============================================
// OpenCode Profile Types (Multi-Account Support)
// ============================================

/**
 * Usage data parsed from OpenCode CLI's /usage command
 */
export interface OpenCodeUsageData {
  /** Session usage percentage (0-100) */
  sessionUsagePercent: number;
  /** When the session limit resets (ISO string or description like "11:59pm") */
  sessionResetTime: string;
  /** Weekly usage percentage across all models (0-100) */
  weeklyUsagePercent: number;
  /** When the weekly limit resets (ISO string or description) */
  weeklyResetTime: string;
  /** Weekly Opus usage percentage (0-100), if applicable */
  opusUsagePercent?: number;
  /** When this usage data was last updated */
  lastUpdated: Date;
}

/**
 * Real-time usage snapshot for proactive monitoring
 * Returned from API or CLI usage check
 */
export interface OpenCodeUsageSnapshot {
  /** Session usage percentage (0-100) */
  sessionPercent: number;
  /** Weekly usage percentage (0-100) */
  weeklyPercent: number;
  /** When the session limit resets (human-readable or ISO) */
  sessionResetTime?: string;
  /** When the weekly limit resets (human-readable or ISO) */
  weeklyResetTime?: string;
  /** Profile ID this snapshot belongs to */
  profileId: string;
  /** Profile name for display */
  profileName: string;
  /** When this snapshot was captured */
  fetchedAt: Date;
  /** Which limit is closest to threshold ('session' or 'weekly') */
  limitType?: 'session' | 'weekly';
}

/**
 * Rate limit event recorded for a profile
 */
export interface OpenCodeRateLimitEvent {
  /** Type of limit hit: 'session' or 'weekly' */
  type: 'session' | 'weekly';
  /** When the limit was hit */
  hitAt: Date;
  /** When it's expected to reset */
  resetAt: Date;
  /** The reset time string from OpenCode (e.g., "Dec 17 at 6am") */
  resetTimeString: string;
}

/**
 * A OpenCode CLI subscription profile for multi-account support.
 * Profiles store OAuth tokens for instant switching without browser re-auth.
 */
export interface OpenCodeProfile {
  id: string;
  name: string;
  /**
   * OAuth token (sk-ant-oat01-...) for this profile.
   * When set, OPENCODE_AUTH_TOKEN env var is used instead of config dir.
   * Token is valid for 1 year from creation.
   */
  oauthToken?: string;
  /** Email address associated with this profile (for display) */
  email?: string;
  /** When the OAuth token was created (for expiry tracking - 1 year validity) */
  tokenCreatedAt?: Date;
  /**
   * Path to the OpenCode config directory (e.g., ~/.opencode or ~/.opencode-profiles/work)
   * @deprecated Use oauthToken instead for reliable multi-profile switching
   */
  configDir?: string;
  /** Whether this is the default profile (uses ~/.opencode) */
  isDefault: boolean;
  /** Optional description/notes for this profile */
  description?: string;
  /** When the profile was created */
  createdAt: Date;
  /** Last time this profile was used */
  lastUsedAt?: Date;
  /** Current usage data from /usage command */
  usage?: OpenCodeUsageData;
  /** Recent rate limit events for this profile */
  rateLimitEvents?: OpenCodeRateLimitEvent[];
  /**
   * Whether this profile has valid authentication.
   * Computed server-side by checking configDir for credential files.
   * This is NOT persisted, it's computed dynamically on each getSettings() call.
   */
  isAuthenticated?: boolean;
}

/**
 * Settings for OpenCode profile management
 */
export interface OpenCodeProfileSettings {
  /** All configured OpenCode profiles */
  profiles: OpenCodeProfile[];
  /** ID of the currently active profile */
  activeProfileId: string;
  /** Auto-switch settings */
  autoSwitch?: OpenCodeAutoSwitchSettings;
}

/**
 * Settings for automatic profile switching
 */
export interface OpenCodeAutoSwitchSettings {
  /** Master toggle - enables all auto-switch features */
  enabled: boolean;

  // Proactive monitoring settings
  /** Enable proactive monitoring and swapping before hitting limits */
  proactiveSwapEnabled: boolean;
  /** Interval (ms) to check usage (default: 30000 = 30s, 0 = disabled) */
  usageCheckInterval: number;

  // Threshold settings
  /** Session usage threshold (0-100) to trigger proactive switch (default: 95) */
  sessionThreshold: number;
  /** Weekly usage threshold (0-100) to trigger proactive switch (default: 99) */
  weeklyThreshold: number;

  // Reactive recovery
  /** Whether to automatically switch on unexpected rate limit (vs. prompting user) */
  autoSwitchOnRateLimit: boolean;
}

export interface OpenCodeAuthResult {
  success: boolean;
  authenticated: boolean;
  error?: string;
}

/**
 * Payload for TERMINAL_PROFILE_CHANGED event.
 * Sent when profile switches and terminals need to be refreshed.
 */
export interface TerminalProfileChangedEvent {
  previousProfileId: string;
  newProfileId: string;
  terminals: Array<{
    id: string;
    /** Session ID if terminal had an active OpenCode session */
    sessionId?: string;
    /** Whether the session was successfully migrated to new profile */
    sessionMigrated?: boolean;
  }>;
}
