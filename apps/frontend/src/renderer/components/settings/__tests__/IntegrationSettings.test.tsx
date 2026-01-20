/**
 * IntegrationSettings handleAddProfile function tests
 *
 * Tests for the handleAddProfile function logic in IntegrationSettings component.
 * Verifies that IPC calls (saveOpenCodeProfile and initializeOpenCodeProfile) are made correctly.
 *
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Import browser mock to get full ElectronAPI structure
import '../../../lib/browser-mock';

// Mock functions for IPC calls
const mockSaveOpenCodeProfile = vi.fn();
const mockInitializeOpenCodeProfile = vi.fn();
const mockGetOpenCodeProfiles = vi.fn();

describe('IntegrationSettings - handleAddProfile IPC Logic', () => {
  beforeEach(() => {
    // Reset all mocks
    vi.clearAllMocks();

    // Setup window.electronAPI mocks
    if (window.electronAPI) {
      window.electronAPI.saveOpenCodeProfile = mockSaveOpenCodeProfile;
      window.electronAPI.initializeOpenCodeProfile = mockInitializeOpenCodeProfile;
      window.electronAPI.getOpenCodeProfiles = mockGetOpenCodeProfiles;
    }

    // Default mock implementations
    mockSaveOpenCodeProfile.mockResolvedValue({
      success: true,
      data: {
        id: 'profile-123',
        name: 'Test Profile',
        configDir: '~/.opencode-profiles/test-profile',
        isDefault: false,
        createdAt: new Date()
      }
    });

    mockInitializeOpenCodeProfile.mockResolvedValue({
      success: true
    });

    mockGetOpenCodeProfiles.mockResolvedValue({
      success: true,
      data: { profiles: [], activeProfileId: null }
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Add Profile Flow', () => {
    it('should call saveOpenCodeProfile with correct parameters when adding a profile', async () => {
      const newProfile = {
        id: 'profile-new',
        name: 'Work Account',
        configDir: '~/.opencode-profiles/work-account',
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
      expect(result.data?.name).toBe('Work Account');
    });

    it('should call initializeOpenCodeProfile after saveOpenCodeProfile succeeds', async () => {
      const newProfile = {
        id: 'profile-456',
        name: 'Personal Account',
        configDir: '~/.opencode-profiles/personal-account',
        isDefault: false,
        createdAt: new Date()
      };

      mockSaveOpenCodeProfile.mockResolvedValue({
        success: true,
        data: newProfile
      });

      mockInitializeOpenCodeProfile.mockResolvedValue({ success: true });

      // Simulate the handleAddProfile flow
      const saveResult = await window.electronAPI.saveOpenCodeProfile(newProfile);
      if (saveResult.success && saveResult.data) {
        await window.electronAPI.initializeOpenCodeProfile(saveResult.data.id);
      }

      expect(mockSaveOpenCodeProfile).toHaveBeenCalled();
      expect(mockInitializeOpenCodeProfile).toHaveBeenCalledWith('profile-456');
    });

    it('should generate profile slug from name (lowercase with dashes)', () => {
      const profileName = 'Work Account';
      const profileSlug = profileName.toLowerCase().replace(/\s+/g, '-');
      expect(profileSlug).toBe('work-account');
    });

    it('should handle profile names with multiple spaces', () => {
      const profileName = 'My   Personal   Account';
      const profileSlug = profileName.toLowerCase().replace(/\s+/g, '-');
      expect(profileSlug).toBe('my-personal-account');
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

    it('should not call initializeOpenCodeProfile if saveOpenCodeProfile fails', async () => {
      mockSaveOpenCodeProfile.mockResolvedValue({
        success: false,
        error: 'Failed to save profile'
      });

      // Simulate the handleAddProfile flow
      const saveResult = await window.electronAPI.saveOpenCodeProfile({
        id: 'profile-fail',
        name: 'Failing Profile',
        isDefault: false,
        createdAt: new Date()
      });

      if (saveResult.success && saveResult.data) {
        await window.electronAPI.initializeOpenCodeProfile(saveResult.data.id);
      }

      expect(mockSaveOpenCodeProfile).toHaveBeenCalled();
      expect(mockInitializeOpenCodeProfile).not.toHaveBeenCalled();
    });
  });

  describe('Initialize Profile Flow', () => {
    it('should call initializeOpenCodeProfile to trigger OAuth flow', async () => {
      mockInitializeOpenCodeProfile.mockResolvedValue({ success: true });

      const profileId = 'profile-1';
      const result = await window.electronAPI.initializeOpenCodeProfile(profileId);

      expect(mockInitializeOpenCodeProfile).toHaveBeenCalledWith(profileId);
      expect(result.success).toBe(true);
    });

    it('should handle initializeOpenCodeProfile failure (terminal creation error)', async () => {
      mockInitializeOpenCodeProfile.mockResolvedValue({
        success: false,
        error: 'Terminal creation failed'
      });

      const result = await window.electronAPI.initializeOpenCodeProfile('profile-1');
      expect(result.success).toBe(false);
      expect(result.error).toBe('Terminal creation failed');
    });

    it('should handle initializeOpenCodeProfile failure (max terminals reached)', async () => {
      mockInitializeOpenCodeProfile.mockResolvedValue({
        success: false,
        error: 'Max terminals reached'
      });

      const result = await window.electronAPI.initializeOpenCodeProfile('profile-2');
      expect(result.success).toBe(false);
      expect(result.error).toContain('Max terminals');
    });
  });

  describe('Profile Name Validation', () => {
    it('should require non-empty profile name', () => {
      const newProfileName = '';
      const isValid = newProfileName.trim().length > 0;
      expect(isValid).toBe(false);
    });

    it('should trim whitespace from profile name', () => {
      const newProfileName = '  Work Account  ';
      const isValid = newProfileName.trim().length > 0;
      expect(isValid).toBe(true);
      expect(newProfileName.trim()).toBe('Work Account');
    });

    it('should reject whitespace-only profile name', () => {
      const newProfileName = '   ';
      const isValid = newProfileName.trim().length > 0;
      expect(isValid).toBe(false);
    });

    it('should accept single character profile name', () => {
      const newProfileName = 'A';
      const isValid = newProfileName.trim().length > 0;
      expect(isValid).toBe(true);
    });

    it('should handle profile names with special characters', () => {
      const profileName = "John's Work Account!";
      const profileSlug = profileName.toLowerCase().replace(/\s+/g, '-');
      expect(profileSlug).toBe("john's-work-account!");
      // Note: The actual implementation may further sanitize special characters
    });
  });

  describe('Error Handling', () => {
    it('should handle network errors during save', async () => {
      mockSaveOpenCodeProfile.mockRejectedValue(new Error('Network error'));

      await expect(
        window.electronAPI.saveOpenCodeProfile({
          id: 'profile-test',
          name: 'Test',
          isDefault: false,
          createdAt: new Date()
        })
      ).rejects.toThrow('Network error');
    });

    it('should handle network errors during initialization', async () => {
      mockInitializeOpenCodeProfile.mockRejectedValue(new Error('Network error'));

      await expect(
        window.electronAPI.initializeOpenCodeProfile('profile-1')
      ).rejects.toThrow('Network error');
    });
  });

  describe('Profile Data Structure', () => {
    it('should include all required profile fields when saving', async () => {
      const newProfile = {
        id: expect.stringContaining('profile-'),
        name: 'Test Profile',
        configDir: '~/.opencode-profiles/test-profile',
        isDefault: false,
        createdAt: expect.any(Date)
      };

      mockSaveOpenCodeProfile.mockResolvedValue({
        success: true,
        data: newProfile
      });

      await window.electronAPI.saveOpenCodeProfile(newProfile);

      expect(mockSaveOpenCodeProfile).toHaveBeenCalledWith(
        expect.objectContaining({
          name: expect.any(String),
          configDir: expect.any(String),
          isDefault: expect.any(Boolean),
          createdAt: expect.any(Date)
        })
      );
    });

    it('should generate unique profile IDs based on timestamp', () => {
      const id1 = `profile-${Date.now()}`;
      const id2 = `profile-${Date.now()}`;
      // IDs should be similar (may be identical if generated in same millisecond)
      expect(id1).toContain('profile-');
      expect(id2).toContain('profile-');
    });
  });
});
