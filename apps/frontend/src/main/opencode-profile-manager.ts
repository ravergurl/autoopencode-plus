/**
 * OpenCode Profile Manager
 * Main coordinator for multi-account profile management
 *
 * This class delegates to specialized modules:
 * - token-encryption: OAuth token encryption/decryption
 * - usage-parser: Usage data parsing and reset time calculations
 * - rate-limit-manager: Rate limit event tracking
 * - profile-storage: Disk persistence
 * - profile-scorer: Profile availability scoring and auto-switch logic
 * - profile-utils: Helper utilities
 */

import { app } from 'electron';
import { join } from 'path';
import { mkdir } from 'fs/promises';
import type {
  OpenCodeProfile,
  OpenCodeProfileSettings,
  OpenCodeUsageData,
  OpenCodeRateLimitEvent,
  OpenCodeAutoSwitchSettings
} from '../shared/types';

// Module imports
import { encryptToken, decryptToken } from './opencode-profile/token-encryption';
import { parseUsageOutput } from './opencode-profile/usage-parser';
import {
  recordRateLimitEvent as recordRateLimitEventImpl,
  isProfileRateLimited as isProfileRateLimitedImpl,
  clearRateLimitEvents as clearRateLimitEventsImpl
} from './opencode-profile/rate-limit-manager';
import {
  loadProfileStore,
  loadProfileStoreAsync,
  saveProfileStore,
  ProfileStoreData,
  DEFAULT_AUTO_SWITCH_SETTINGS
} from './opencode-profile/profile-storage';
import {
  getBestAvailableProfile,
  shouldProactivelySwitch as shouldProactivelySwitchImpl,
  getProfilesSortedByAvailability as getProfilesSortedByAvailabilityImpl
} from './opencode-profile/profile-scorer';
import {
  DEFAULT_OPENCODE_CONFIG_DIR,
  generateProfileId as generateProfileIdImpl,
  createProfileDirectory as createProfileDirectoryImpl,
  isProfileAuthenticated as isProfileAuthenticatedImpl,
  hasValidToken,
  expandHomePath
} from './opencode-profile/profile-utils';

/**
 * Manages OpenCode CLI profiles for multi-account support.
 * Profiles are stored in the app's userData directory.
 * Each profile points to a separate OpenCode config directory.
 */
export class OpenCodeProfileManager {
  private storePath: string;
  private configDir: string;
  private data: ProfileStoreData;
  private initialized: boolean = false;

  constructor() {
    this.configDir = join(app.getPath('userData'), 'config');
    this.storePath = join(this.configDir, 'opencode-profiles.json');

    // DON'T do file I/O here - defer to async initialize()
    // Start with default data until initialized
    this.data = this.createDefaultData();
  }

  /**
   * Initialize the profile manager asynchronously (non-blocking)
   * This should be called at app startup via initializeOpenCodeProfileManager()
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    // Ensure directory exists (async) - mkdir with recursive:true is idempotent
    await mkdir(this.configDir, { recursive: true });

    // Load existing data asynchronously
    const loadedData = await loadProfileStoreAsync(this.storePath);
    if (loadedData) {
      this.data = loadedData;
    }

    this.initialized = true;
  }

  /**
   * Check if the profile manager has been initialized
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Load profiles from disk
   */
  private load(): ProfileStoreData {
    const loadedData = loadProfileStore(this.storePath);
    if (loadedData) {
      return loadedData;
    }

    // Return default with a single "Default" profile
    return this.createDefaultData();
  }

  /**
   * Create default profile data
   */
  private createDefaultData(): ProfileStoreData {
    const defaultProfile: OpenCodeProfile = {
      id: 'default',
      name: 'Default',
      configDir: DEFAULT_OPENCODE_CONFIG_DIR,
      isDefault: true,
      description: 'Default OpenCode configuration (~/.opencode)',
      createdAt: new Date()
    };

    return {
      version: 3,
      profiles: [defaultProfile],
      activeProfileId: 'default',
      autoSwitch: DEFAULT_AUTO_SWITCH_SETTINGS
    };
  }

  /**
   * Save profiles to disk
   */
  private save(): void {
    saveProfileStore(this.storePath, this.data);
  }

  /**
   * Get all profiles and settings
   * Computes isAuthenticated for each profile by checking configDir credentials
   */
  getSettings(): OpenCodeProfileSettings {
    // Compute isAuthenticated for each profile
    const profilesWithAuth = this.data.profiles.map(profile => ({
      ...profile,
      isAuthenticated: this.isProfileAuthenticated(profile) || hasValidToken(profile)
    }));

    return {
      profiles: profilesWithAuth,
      activeProfileId: this.data.activeProfileId,
      autoSwitch: this.data.autoSwitch || DEFAULT_AUTO_SWITCH_SETTINGS
    };
  }

  /**
   * Get auto-switch settings
   */
  getAutoSwitchSettings(): OpenCodeAutoSwitchSettings {
    return this.data.autoSwitch || DEFAULT_AUTO_SWITCH_SETTINGS;
  }

  /**
   * Update auto-switch settings
   */
  updateAutoSwitchSettings(settings: Partial<OpenCodeAutoSwitchSettings>): void {
    this.data.autoSwitch = {
      ...(this.data.autoSwitch || DEFAULT_AUTO_SWITCH_SETTINGS),
      ...settings
    };
    this.save();
  }

  /**
   * Get a specific profile by ID
   */
  getProfile(profileId: string): OpenCodeProfile | undefined {
    return this.data.profiles.find(p => p.id === profileId);
  }

  /**
   * Get the active profile
   */
  getActiveProfile(): OpenCodeProfile {
    const active = this.data.profiles.find(p => p.id === this.data.activeProfileId);
    if (!active) {
      // Fallback to default
      const defaultProfile = this.data.profiles.find(p => p.isDefault);
      if (defaultProfile) {
        return defaultProfile;
      }
      // If somehow no default exists, return first profile
      return this.data.profiles[0];
    }
    return active;
  }

  /**
   * Save or update a profile
   */
  saveProfile(profile: OpenCodeProfile): OpenCodeProfile {
    // Expand ~ in configDir path
    if (profile.configDir) {
      profile.configDir = expandHomePath(profile.configDir);
    }

    const index = this.data.profiles.findIndex(p => p.id === profile.id);

    if (index >= 0) {
      // Update existing
      this.data.profiles[index] = profile;
    } else {
      // Add new
      this.data.profiles.push(profile);
    }

    this.save();
    return profile;
  }

  /**
   * Delete a profile (cannot delete default or last profile)
   */
  deleteProfile(profileId: string): boolean {
    const profile = this.getProfile(profileId);
    if (!profile) {
      return false;
    }

    // Cannot delete default profile
    if (profile.isDefault) {
      return false;
    }

    // Cannot delete if it's the only profile
    if (this.data.profiles.length <= 1) {
      return false;
    }

    // Remove the profile
    this.data.profiles = this.data.profiles.filter(p => p.id !== profileId);

    // If we deleted the active profile, switch to default
    if (this.data.activeProfileId === profileId) {
      const defaultProfile = this.data.profiles.find(p => p.isDefault);
      this.data.activeProfileId = defaultProfile?.id || this.data.profiles[0].id;
    }

    this.save();
    return true;
  }

  /**
   * Rename a profile
   */
  renameProfile(profileId: string, newName: string): boolean {
    const profile = this.getProfile(profileId);
    if (!profile) {
      return false;
    }

    // Cannot rename to empty name
    if (!newName.trim()) {
      return false;
    }

    profile.name = newName.trim();
    this.save();
    return true;
  }

  /**
   * Set the active profile
   */
  setActiveProfile(profileId: string): boolean {
    const profile = this.getProfile(profileId);
    if (!profile) {
      return false;
    }

    this.data.activeProfileId = profileId;
    profile.lastUsedAt = new Date();
    this.save();
    return true;
  }

  /**
   * Update last used timestamp for a profile
   */
  markProfileUsed(profileId: string): void {
    const profile = this.getProfile(profileId);
    if (profile) {
      profile.lastUsedAt = new Date();
      this.save();
    }
  }

  /**
   * Get the OAuth token for the active profile (decrypted).
   * Returns undefined if no token is set (profile needs authentication).
   */
  getActiveProfileToken(): string | undefined {
    const profile = this.getActiveProfile();
    if (!profile?.oauthToken) {
      return undefined;
    }
    // Decrypt the token before returning
    return decryptToken(profile.oauthToken);
  }

  /**
   * Get the decrypted OAuth token for a specific profile.
   */
  getProfileToken(profileId: string): string | undefined {
    const profile = this.getProfile(profileId);
    if (!profile?.oauthToken) {
      return undefined;
    }
    return decryptToken(profile.oauthToken);
  }

  /**
   * Set the OAuth token for a profile (encrypted storage).
   * Used when capturing token from `opencode auth login` output.
   */
  setProfileToken(profileId: string, token: string, email?: string): boolean {
    const profile = this.getProfile(profileId);
    if (!profile) {
      return false;
    }

    // Encrypt the token before storing
    profile.oauthToken = encryptToken(token);
    profile.tokenCreatedAt = new Date();
    if (email) {
      profile.email = email;
    }

    // Clear any rate limit events since this might be a new account
    profile.rateLimitEvents = [];

    this.save();
    return true;
  }

  /**
   * Check if a profile has a valid OAuth token.
   * Token is valid for 1 year from creation.
   */
  hasValidToken(profileId: string): boolean {
    const profile = this.getProfile(profileId);
    if (!profile) {
      return false;
    }
    return hasValidToken(profile);
  }

  /**
   * Get environment variables for spawning processes with the active profile.
   * Sets OPENCODE_CONFIG_DIR to point OpenCode CLI to the profile's config directory.
   * OpenCode CLI handles token storage in the system Keychain.
   *
   * IMPORTANT: When OPENCODE_CONFIG_DIR is set, we do NOT set OPENCODE_AUTH_TOKEN
   * because OpenCode CLI prioritizes OPENCODE_AUTH_TOKEN over Keychain lookup.
   * The OAuth token alone doesn't contain subscription tier info (like "max"),
   * causing OpenCode CLI to show "OpenCode API" instead of "OpenCode Max".
   * By only setting OPENCODE_CONFIG_DIR, OpenCode CLI reads from the Keychain which
   * has the full credential object including subscriptionType and rateLimitTier.
   */
  getActiveProfileEnv(): Record<string, string> {
    const profile = this.getActiveProfile();
    const env: Record<string, string> = {};

    // For non-default profiles, set OPENCODE_CONFIG_DIR
    // OpenCode CLI will use credentials stored in that directory's Keychain
    if (profile?.configDir && !profile.isDefault) {
      // Expand ~ to home directory for the environment variable
      const expandedConfigDir = profile.configDir.startsWith('~')
        ? profile.configDir.replace(/^~/, require('os').homedir())
        : profile.configDir;
      env.OPENCODE_CONFIG_DIR = expandedConfigDir;
      console.warn('[OpenCodeProfileManager] Using configDir for profile:', profile.name, expandedConfigDir);
      // DO NOT set OPENCODE_AUTH_TOKEN here - let OpenCode CLI use Keychain
      // credentials which include subscription tier info. See comment above.
    } else if (profile?.oauthToken) {
      // Only use stored OAuth token for default profile (no configDir)
      // This is a legacy path for backward compatibility
      const decryptedToken = decryptToken(profile.oauthToken);
      if (decryptedToken) {
        env.OPENCODE_AUTH_TOKEN = decryptedToken;
        console.warn('[OpenCodeProfileManager] Using stored OAuth token for profile:', profile.name);
      }
    }

    return env;
  }

  /**
   * Update usage data for a profile (parsed from /usage output)
   */
  updateProfileUsage(profileId: string, usageOutput: string): OpenCodeUsageData | null {
    const profile = this.getProfile(profileId);
    if (!profile) {
      return null;
    }

    const usage = parseUsageOutput(usageOutput);
    profile.usage = usage;
    this.save();
    return usage;
  }

  /**
   * Record a rate limit event for a profile
   */
  recordRateLimitEvent(profileId: string, resetTimeStr: string): OpenCodeRateLimitEvent {
    const profile = this.getProfile(profileId);
    if (!profile) {
      throw new Error('Profile not found');
    }

    const event = recordRateLimitEventImpl(profile, resetTimeStr);
    this.save();
    return event;
  }

  /**
   * Check if a profile is currently rate-limited
   */
  isProfileRateLimited(profileId: string): { limited: boolean; type?: 'session' | 'weekly'; resetAt?: Date } {
    const profile = this.getProfile(profileId);
    if (!profile) {
      return { limited: false };
    }
    return isProfileRateLimitedImpl(profile);
  }

  /**
   * Get the best profile to switch to based on usage and rate limit status
   * Returns null if no good alternative is available
   */
  getBestAvailableProfile(excludeProfileId?: string): OpenCodeProfile | null {
    const settings = this.getAutoSwitchSettings();
    return getBestAvailableProfile(this.data.profiles, settings, excludeProfileId);
  }

  /**
   * Determine if we should proactively switch profiles based on current usage
   */
  shouldProactivelySwitch(profileId: string): { shouldSwitch: boolean; reason?: string; suggestedProfile?: OpenCodeProfile } {
    const profile = this.getProfile(profileId);
    if (!profile) {
      return { shouldSwitch: false };
    }

    const settings = this.getAutoSwitchSettings();
    return shouldProactivelySwitchImpl(profile, this.data.profiles, settings);
  }

  /**
   * Generate a unique ID for a new profile
   */
  generateProfileId(name: string): string {
    return generateProfileIdImpl(name, this.data.profiles);
  }

  /**
   * Create a new profile directory and initialize it
   */
  async createProfileDirectory(profileName: string): Promise<string> {
    return createProfileDirectoryImpl(profileName);
  }

  /**
   * Check if a profile has valid authentication
   * (checks if the config directory has credential files)
   */
  isProfileAuthenticated(profile: OpenCodeProfile): boolean {
    return isProfileAuthenticatedImpl(profile);
  }

  /**
   * Check if a profile has valid authentication for starting tasks.
   * A profile is considered authenticated if:
   * 1) It has a valid OAuth token (not expired), OR
   * 2) It has an authenticated configDir (credential files exist)
   *
   * @param profileId - Optional profile ID to check. If not provided, checks active profile.
   * @returns true if the profile can authenticate, false otherwise
   */
  hasValidAuth(profileId?: string): boolean {
    const profile = profileId ? this.getProfile(profileId) : this.getActiveProfile();
    if (!profile) {
      return false;
    }

    // Check 1: Profile has a valid OAuth token
    if (hasValidToken(profile)) {
      return true;
    }

    // Check 2 & 3: Profile has authenticated configDir (works for both default and non-default)
    if (this.isProfileAuthenticated(profile)) {
      return true;
    }

    return false;
  }

  /**
   * Get environment variables for invoking OpenCode with a specific profile
   */
  getProfileEnv(profileId: string): Record<string, string> {
    const profile = this.getProfile(profileId);
    if (!profile) {
      return {};
    }

    // Only set OPENCODE_CONFIG_DIR if not using default
    if (profile.isDefault) {
      return {};
    }

    // Only set OPENCODE_CONFIG_DIR if configDir is defined
    if (!profile.configDir) {
      return {};
    }

    return {
      OPENCODE_CONFIG_DIR: profile.configDir
    };
  }

  /**
   * Clear rate limit events for a profile (e.g., when they've reset)
   */
  clearRateLimitEvents(profileId: string): void {
    const profile = this.getProfile(profileId);
    if (profile) {
      clearRateLimitEventsImpl(profile);
      this.save();
    }
  }

  /**
   * Get profiles sorted by availability (best first)
   */
  getProfilesSortedByAvailability(): OpenCodeProfile[] {
    return getProfilesSortedByAvailabilityImpl(this.data.profiles);
  }
}

// Singleton instance and initialization promise
let profileManager: OpenCodeProfileManager | null = null;
let initPromise: Promise<OpenCodeProfileManager> | null = null;

/**
 * Get the singleton OpenCode profile manager instance
 * Note: For async contexts, prefer initializeOpenCodeProfileManager() to ensure initialization
 */
export function getOpenCodeProfileManager(): OpenCodeProfileManager {
  if (!profileManager) {
    profileManager = new OpenCodeProfileManager();
  }
  return profileManager;
}

/**
 * Initialize and get the singleton OpenCode profile manager instance (async)
 * This ensures the profile manager is fully initialized before use.
 * Uses promise caching to prevent concurrent initialization.
 * The cached promise is reset on failure to allow retries after transient errors.
 */
export async function initializeOpenCodeProfileManager(): Promise<OpenCodeProfileManager> {
  if (!profileManager) {
    profileManager = new OpenCodeProfileManager();
  }

  // If already initialized, return immediately
  if (profileManager.isInitialized()) {
    return profileManager;
  }

  // If initialization is in progress, wait for it (promise caching)
  if (!initPromise) {
    initPromise = profileManager.initialize()
      .then(() => {
        return profileManager!;
      })
      .catch((error) => {
        // Reset cached promise on failure so retries can succeed
        // This allows recovery from transient errors (e.g., disk full, permission issues)
        initPromise = null;
        throw error;
      });
  }

  return initPromise;
}
