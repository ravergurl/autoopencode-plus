/**
 * Profile Utilities Module
 * Helper functions for profile operations
 */

import { homedir } from 'os';
import { join } from 'path';
import { existsSync, readFileSync, readdirSync, mkdirSync } from 'fs';
import type { OpenCodeProfile } from '../../shared/types';

/**
 * Default OpenCode config directory
 */
export const DEFAULT_OPENCODE_CONFIG_DIR = join(homedir(), '.opencode');

/**
 * Default profiles directory for additional accounts
 */
export const OPENCODE_PROFILES_DIR = join(homedir(), '.opencode-profiles');

/**
 * Generate a unique ID for a new profile
 */
export function generateProfileId(name: string, existingProfiles: OpenCodeProfile[]): string {
  const baseId = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  let id = baseId;
  let counter = 1;

  while (existingProfiles.some(p => p.id === id)) {
    id = `${baseId}-${counter}`;
    counter++;
  }

  return id;
}

/**
 * Create a new profile directory and initialize it
 */
export async function createProfileDirectory(profileName: string): Promise<string> {
  // Ensure profiles directory exists
  if (!existsSync(OPENCODE_PROFILES_DIR)) {
    mkdirSync(OPENCODE_PROFILES_DIR, { recursive: true });
  }

  // Create directory for this profile
  const sanitizedName = profileName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const profileDir = join(OPENCODE_PROFILES_DIR, sanitizedName);

  if (!existsSync(profileDir)) {
    mkdirSync(profileDir, { recursive: true });
  }

  return profileDir;
}

/**
 * Check if a profile has valid authentication
 * (checks for OAuth token or config directory credential files)
 */
export function isProfileAuthenticated(profile: OpenCodeProfile): boolean {
  // Check for direct OAuth token first (OAuth-only profiles without configDir)
  // This enables auto-switch to work with profiles that only have oauthToken set
  if (hasValidToken(profile)) {
    return true;
  }

  // Check for configDir-based credentials (legacy or CLI-authenticated profiles)
  const configDir = profile.configDir;
  if (!configDir || !existsSync(configDir)) {
    return false;
  }

  // Check for .opencode.json with OAuth account info (modern OpenCode CLI CLI)
  // This is how OpenCode CLI CLI stores OAuth authentication since v1.0
  const opencodeJsonPath = join(configDir, '.opencode.json');
  if (existsSync(opencodeJsonPath)) {
    try {
      const content = readFileSync(opencodeJsonPath, 'utf-8');
      const data = JSON.parse(content);
      // Check for oauthAccount which indicates successful OAuth authentication
      if (data && typeof data === 'object' && (data.oauthAccount?.accountUuid || data.oauthAccount?.emailAddress)) {
        return true;
      }
    } catch (error) {
      // Log parse errors for debugging, but fall through to legacy checks
      console.warn(`[profile-utils] Failed to read or parse ${opencodeJsonPath}:`, error);
    }
  }

  // Legacy: OpenCode stores auth in .opencode/credentials or similar files
  // Check for common auth indicators
  const possibleAuthFiles = [
    join(configDir, 'credentials'),
    join(configDir, 'credentials.json'),
    join(configDir, '.credentials'),
    join(configDir, 'settings.json'),  // Often contains auth tokens
  ];

  for (const authFile of possibleAuthFiles) {
    if (existsSync(authFile)) {
      try {
        const content = readFileSync(authFile, 'utf-8');
        // Check if file has actual content (not just empty or placeholder)
        if (content.length > 10) {
          return true;
        }
      } catch {
        // Ignore read errors
      }
    }
  }

  // Also check if there are any session files (indicates authenticated usage)
  const projectsDir = join(configDir, 'projects');
  if (existsSync(projectsDir)) {
    try {
      const projects = readdirSync(projectsDir);
      if (projects.length > 0) {
        return true;
      }
    } catch {
      // Ignore read errors
    }
  }

  return false;
}

/**
 * Check if a profile has a valid OAuth token.
 * Token is valid for 1 year from creation.
 */
export function hasValidToken(profile: OpenCodeProfile): boolean {
  if (!profile?.oauthToken) {
    return false;
  }

  // Check if token is expired (1 year validity)
  if (profile.tokenCreatedAt) {
    const oneYearAgo = new Date();
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
    if (new Date(profile.tokenCreatedAt) < oneYearAgo) {
      return false;
    }
  }

  return true;
}

/**
 * Expand ~ in path to home directory
 */
export function expandHomePath(path: string): string {
  if (path && path.startsWith('~')) {
    const home = homedir();
    return path.replace(/^~/, home);
  }
  return path;
}
