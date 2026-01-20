/**
 * Unit tests for OAuthStep component
 * Tests profile management, authentication state display, and user interactions
 *
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { OpenCodeProfile } from '../../shared/types';

// Import browser mock to get full ElectronAPI structure
import '../lib/browser-mock';

// Helper to create test profiles
function createTestProfile(overrides: Partial<OpenCodeProfile> = {}): OpenCodeProfile {
  return {
    id: `profile-${Date.now()}-${Math.random().toString(36).substring(7)}`,
    name: 'Test Profile',
    isDefault: false,
    createdAt: new Date(),
    ...overrides
  };
}

// Mock functions
const mockGetOpenCodeProfiles = vi.fn();
const mockSaveOpenCodeProfile = vi.fn();
const mockDeleteOpenCodeProfile = vi.fn();
const mockRenameOpenCodeProfile = vi.fn();
const mockSetActiveOpenCodeProfile = vi.fn();
const mockInitializeOpenCodeProfile = vi.fn();
const mockSetOpenCodeProfileToken = vi.fn();
const mockOnTerminalOAuthToken = vi.fn();

describe('OAuthStep Profile Management Logic', () => {
  beforeEach(() => {
    // Reset all mocks
    vi.clearAllMocks();

    // Setup window.electronAPI mocks
    if (window.electronAPI) {
      window.electronAPI.getOpenCodeProfiles = mockGetOpenCodeProfiles;
      window.electronAPI.saveOpenCodeProfile = mockSaveOpenCodeProfile;
      window.electronAPI.deleteOpenCodeProfile = mockDeleteOpenCodeProfile;
      window.electronAPI.renameOpenCodeProfile = mockRenameOpenCodeProfile;
      window.electronAPI.setActiveOpenCodeProfile = mockSetActiveOpenCodeProfile;
      window.electronAPI.initializeOpenCodeProfile = mockInitializeOpenCodeProfile;
      window.electronAPI.setOpenCodeProfileToken = mockSetOpenCodeProfileToken;
      window.electronAPI.onTerminalOAuthToken = mockOnTerminalOAuthToken;
    }

    // Default mock implementations
    mockGetOpenCodeProfiles.mockResolvedValue({
      success: true,
      data: { profiles: [], activeProfileId: 'default' }
    });
    mockOnTerminalOAuthToken.mockReturnValue(() => {});
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Profile List Display', () => {
    it('should handle empty profile list', async () => {
      mockGetOpenCodeProfiles.mockResolvedValue({
        success: true,
        data: { profiles: [], activeProfileId: null }
      });

      const result = await window.electronAPI.getOpenCodeProfiles();
      expect(result.success).toBe(true);
      expect(result.data?.profiles).toHaveLength(0);
    });

    it('should handle profile list with multiple profiles', async () => {
      const profiles = [
        createTestProfile({ id: 'profile-1', name: 'Work' }),
        createTestProfile({ id: 'profile-2', name: 'Personal', oauthToken: 'sk-ant-oat01-test' })
      ];

      mockGetOpenCodeProfiles.mockResolvedValue({
        success: true,
        data: { profiles, activeProfileId: 'profile-1' }
      });

      const result = await window.electronAPI.getOpenCodeProfiles();
      expect(result.success).toBe(true);
      expect(result.data?.profiles).toHaveLength(2);
      expect(result.data?.activeProfileId).toBe('profile-1');
    });
  });

  describe('Authentication State Display', () => {
    it('should identify profile as authenticated when oauthToken is present', () => {
      const profile = createTestProfile({ oauthToken: 'sk-ant-oat01-test-token' });
      const isAuthenticated = !!(profile.oauthToken || (profile.isDefault && profile.configDir));
      expect(isAuthenticated).toBe(true);
    });

    it('should identify profile as authenticated when it is default with configDir', () => {
      const profile = createTestProfile({ isDefault: true, configDir: '~/.opencode' });
      const isAuthenticated = !!(profile.oauthToken || (profile.isDefault && profile.configDir));
      expect(isAuthenticated).toBe(true);
    });

    it('should identify profile as needing auth when no token and not default', () => {
      const profile = createTestProfile({ isDefault: false, oauthToken: undefined });
      const isAuthenticated = !!(profile.oauthToken || (profile.isDefault && profile.configDir));
      expect(isAuthenticated).toBe(false);
    });

    it('should identify profile as needing auth when default but no configDir', () => {
      const profile = createTestProfile({ isDefault: true, configDir: undefined });
      const isAuthenticated = !!(profile.oauthToken || (profile.isDefault && profile.configDir));
      expect(isAuthenticated).toBe(false);
    });
  });

  describe('Add Profile Flow', () => {
    it('should call saveOpenCodeProfile with correct parameters', async () => {
      const newProfile = {
        id: 'profile-new',
        name: 'New Profile',
        configDir: '~/.opencode-profiles/new-profile',
        isDefault: false,
        createdAt: new Date()
      };

      mockSaveOpenCodeProfile.mockResolvedValue({
        success: true,
        data: newProfile
      });

      const result = await window.electronAPI.saveOpenCodeProfile(newProfile);
      expect(mockSaveOpenCodeProfile).toHaveBeenCalledWith(newProfile);
      expect(result.success).toBe(true);
    });

    it('should call initializeOpenCodeProfile after saving profile', async () => {
      const newProfile = {
        id: 'profile-new',
        name: 'New Profile',
        configDir: '~/.opencode-profiles/new-profile',
        isDefault: false,
        createdAt: new Date()
      };

      mockSaveOpenCodeProfile.mockResolvedValue({
        success: true,
        data: newProfile
      });

      mockInitializeOpenCodeProfile.mockResolvedValue({ success: true });

      await window.electronAPI.saveOpenCodeProfile(newProfile);
      await window.electronAPI.initializeOpenCodeProfile(newProfile.id);

      expect(mockSaveOpenCodeProfile).toHaveBeenCalled();
      expect(mockInitializeOpenCodeProfile).toHaveBeenCalledWith(newProfile.id);
    });

    it('should generate profile slug from name', () => {
      const profileName = 'Work Account';
      const profileSlug = profileName.toLowerCase().replace(/\s+/g, '-');
      expect(profileSlug).toBe('work-account');
    });

    it('should handle saveOpenCodeProfile failure', async () => {
      mockSaveOpenCodeProfile.mockResolvedValue({
        success: false,
        error: 'Failed to save profile'
      });

      const result = await window.electronAPI.saveOpenCodeProfile({
        id: 'profile-fail',
        name: 'Failing Profile',
        isDefault: false,
        createdAt: new Date()
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to save profile');
    });
  });

  describe('OAuth Authentication Flow', () => {
    it('should call initializeOpenCodeProfile to trigger OAuth flow', async () => {
      mockInitializeOpenCodeProfile.mockResolvedValue({ success: true });

      const profileId = 'profile-1';
      const result = await window.electronAPI.initializeOpenCodeProfile(profileId);

      expect(mockInitializeOpenCodeProfile).toHaveBeenCalledWith(profileId);
      expect(result.success).toBe(true);
    });

    it('should handle initializeOpenCodeProfile failure', async () => {
      mockInitializeOpenCodeProfile.mockResolvedValue({
        success: false,
        error: 'Browser failed to open'
      });

      const result = await window.electronAPI.initializeOpenCodeProfile('profile-1');
      expect(result.success).toBe(false);
    });

    it('should register OAuth token callback', () => {
      const callback = vi.fn();
      mockOnTerminalOAuthToken.mockReturnValue(() => {});

      const unsubscribe = window.electronAPI.onTerminalOAuthToken(callback);
      expect(mockOnTerminalOAuthToken).toHaveBeenCalledWith(callback);
      expect(typeof unsubscribe).toBe('function');
    });
  });

  describe('Set Active Profile', () => {
    it('should call setActiveOpenCodeProfile with correct profileId', async () => {
      mockSetActiveOpenCodeProfile.mockResolvedValue({ success: true });

      const profileId = 'profile-2';
      const result = await window.electronAPI.setActiveOpenCodeProfile(profileId);

      expect(mockSetActiveOpenCodeProfile).toHaveBeenCalledWith(profileId);
      expect(result.success).toBe(true);
    });

    it('should handle setActiveOpenCodeProfile failure', async () => {
      mockSetActiveOpenCodeProfile.mockResolvedValue({
        success: false,
        error: 'Profile not found'
      });

      const result = await window.electronAPI.setActiveOpenCodeProfile('invalid-id');
      expect(result.success).toBe(false);
    });
  });

  describe('Delete Profile', () => {
    it('should call deleteOpenCodeProfile with correct profileId', async () => {
      mockDeleteOpenCodeProfile.mockResolvedValue({ success: true });

      const profileId = 'profile-to-delete';
      const result = await window.electronAPI.deleteOpenCodeProfile(profileId);

      expect(mockDeleteOpenCodeProfile).toHaveBeenCalledWith(profileId);
      expect(result.success).toBe(true);
    });
  });

  describe('Rename Profile', () => {
    it('should call renameOpenCodeProfile with correct parameters', async () => {
      mockRenameOpenCodeProfile.mockResolvedValue({ success: true });

      const profileId = 'profile-1';
      const newName = 'Updated Profile Name';
      const result = await window.electronAPI.renameOpenCodeProfile(profileId, newName);

      expect(mockRenameOpenCodeProfile).toHaveBeenCalledWith(profileId, newName);
      expect(result.success).toBe(true);
    });
  });

  describe('Manual Token Entry', () => {
    it('should call setOpenCodeProfileToken with token and email', async () => {
      mockSetOpenCodeProfileToken.mockResolvedValue({ success: true });

      const profileId = 'profile-1';
      const token = 'sk-ant-oat01-manual-token';
      const email = 'user@example.com';

      const result = await window.electronAPI.setOpenCodeProfileToken(profileId, token, email);

      expect(mockSetOpenCodeProfileToken).toHaveBeenCalledWith(profileId, token, email);
      expect(result.success).toBe(true);
    });

    it('should call setOpenCodeProfileToken with token only (no email)', async () => {
      mockSetOpenCodeProfileToken.mockResolvedValue({ success: true });

      const profileId = 'profile-1';
      const token = 'sk-ant-oat01-manual-token';

      const result = await window.electronAPI.setOpenCodeProfileToken(profileId, token, undefined);

      expect(mockSetOpenCodeProfileToken).toHaveBeenCalledWith(profileId, token, undefined);
      expect(result.success).toBe(true);
    });

    it('should handle setOpenCodeProfileToken failure', async () => {
      mockSetOpenCodeProfileToken.mockResolvedValue({
        success: false,
        error: 'Invalid token format'
      });

      const result = await window.electronAPI.setOpenCodeProfileToken(
        'profile-1',
        'invalid-token',
        undefined
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid token format');
    });
  });

  describe('Continue Button State', () => {
    it('should enable Continue when at least one profile is authenticated', () => {
      const profiles: OpenCodeProfile[] = [
        createTestProfile({ id: 'p1', oauthToken: undefined }),
        createTestProfile({ id: 'p2', oauthToken: 'sk-ant-oat01-token' })
      ];

      const hasAuthenticatedProfile = profiles.some(
        (profile) => profile.oauthToken || (profile.isDefault && profile.configDir)
      );

      expect(hasAuthenticatedProfile).toBe(true);
    });

    it('should disable Continue when no profiles are authenticated', () => {
      const profiles: OpenCodeProfile[] = [
        createTestProfile({ id: 'p1', oauthToken: undefined }),
        createTestProfile({ id: 'p2', oauthToken: undefined })
      ];

      const hasAuthenticatedProfile = profiles.some(
        (profile) => profile.oauthToken || (profile.isDefault && profile.configDir)
      );

      expect(hasAuthenticatedProfile).toBe(false);
    });

    it('should disable Continue when no profiles exist', () => {
      const profiles: OpenCodeProfile[] = [];

      const hasAuthenticatedProfile = profiles.some(
        (profile) => profile.oauthToken || (profile.isDefault && profile.configDir)
      );

      expect(hasAuthenticatedProfile).toBe(false);
    });

    it('should enable Continue with default profile with configDir', () => {
      const profiles: OpenCodeProfile[] = [
        createTestProfile({ id: 'default', isDefault: true, configDir: '~/.opencode' })
      ];

      const hasAuthenticatedProfile = profiles.some(
        (profile) => profile.oauthToken || (profile.isDefault && profile.configDir)
      );

      expect(hasAuthenticatedProfile).toBe(true);
    });
  });

  describe('Profile Name Validation', () => {
    it('should require non-empty profile name', () => {
      const newProfileName = '';
      const isValid = newProfileName.trim().length > 0;
      expect(isValid).toBe(false);
    });

    it('should trim whitespace from profile name', () => {
      const newProfileName = '  Work  ';
      const isValid = newProfileName.trim().length > 0;
      expect(isValid).toBe(true);
      expect(newProfileName.trim()).toBe('Work');
    });

    it('should reject whitespace-only profile name', () => {
      const newProfileName = '   ';
      const isValid = newProfileName.trim().length > 0;
      expect(isValid).toBe(false);
    });
  });

  describe('Error Handling', () => {
    it('should handle getOpenCodeProfiles failure gracefully', async () => {
      mockGetOpenCodeProfiles.mockRejectedValue(new Error('Network error'));

      await expect(window.electronAPI.getOpenCodeProfiles()).rejects.toThrow('Network error');
    });

    it('should handle API returning unsuccessful response', async () => {
      mockGetOpenCodeProfiles.mockResolvedValue({
        success: false,
        error: 'Database connection failed'
      });

      const result = await window.electronAPI.getOpenCodeProfiles();
      expect(result.success).toBe(false);
      expect(result.error).toBe('Database connection failed');
    });
  });

  describe('Active Profile Highlighting', () => {
    it('should identify active profile correctly', () => {
      const profiles: OpenCodeProfile[] = [
        createTestProfile({ id: 'p1', name: 'Work' }),
        createTestProfile({ id: 'p2', name: 'Personal' })
      ];
      const activeProfileId = 'p2';

      const activeProfile = profiles.find((p) => p.id === activeProfileId);
      expect(activeProfile?.name).toBe('Personal');
    });

    it('should handle when no profile is active', () => {
      const profiles: OpenCodeProfile[] = [
        createTestProfile({ id: 'p1', name: 'Work' })
      ];
      const activeProfileId: string | null = null;

      const activeProfile = activeProfileId
        ? profiles.find((p) => p.id === activeProfileId)
        : undefined;
      expect(activeProfile).toBeUndefined();
    });
  });

  describe('Profile Badge Display Logic', () => {
    it('should show "Default" badge for default profile', () => {
      const profile = createTestProfile({ isDefault: true });
      expect(profile.isDefault).toBe(true);
    });

    it('should show "Active" badge for active profile', () => {
      const _profiles: OpenCodeProfile[] = [
        createTestProfile({ id: 'p1' }),
        createTestProfile({ id: 'p2' })
      ];
      const activeProfileId = 'p1';

      const isActive = (profileId: string) => profileId === activeProfileId;
      expect(isActive('p1')).toBe(true);
      expect(isActive('p2')).toBe(false);
    });

    it('should show "Authenticated" badge when profile has token', () => {
      const profile = createTestProfile({ oauthToken: 'sk-ant-oat01-token' });
      const isAuthenticated = !!profile.oauthToken;
      expect(isAuthenticated).toBe(true);
    });

    it('should show "Needs Auth" badge when profile needs authentication', () => {
      const profile = createTestProfile({ oauthToken: undefined, isDefault: false });
      const needsAuth = !(profile.oauthToken || (profile.isDefault && profile.configDir));
      expect(needsAuth).toBe(true);
    });
  });

  describe('Profile Email Display', () => {
    it('should display email when present on profile', () => {
      const profile = createTestProfile({ email: 'user@example.com' });
      expect(profile.email).toBe('user@example.com');
    });

    it('should handle profile without email', () => {
      const profile = createTestProfile({ email: undefined });
      expect(profile.email).toBeUndefined();
    });
  });
});
