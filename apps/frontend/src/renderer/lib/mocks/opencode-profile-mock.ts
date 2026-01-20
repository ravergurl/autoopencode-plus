/**
 * Mock implementation for OpenCode profile management operations
 */

export const opencodeProfileMock = {
  getOpenCodeProfiles: async () => ({
    success: true,
    data: {
      profiles: [],
      activeProfileId: 'default'
    }
  }),

  saveOpenCodeProfile: async (profile: { id: string; name: string; oauthToken?: string; email?: string; isDefault?: boolean; createdAt?: Date }) => ({
    success: true,
    data: {
      id: profile.id,
      name: profile.name,
      oauthToken: profile.oauthToken,
      email: profile.email,
      isDefault: profile.isDefault ?? false,
      createdAt: profile.createdAt ?? new Date(),
    }
  }),

  deleteOpenCodeProfile: async () => ({ success: true }),

  renameOpenCodeProfile: async () => ({ success: true }),

  setActiveOpenCodeProfile: async () => ({ success: true }),

  switchOpenCodeProfile: async () => ({ success: true }),

  initializeOpenCodeProfile: async () => ({ success: true }),

  setOpenCodeProfileToken: async () => ({ success: true }),

  getAutoSwitchSettings: async () => ({
    success: true,
    data: {
      enabled: false,
      proactiveSwapEnabled: false,
      sessionThreshold: 95,
      weeklyThreshold: 99,
      autoSwitchOnRateLimit: false,
      usageCheckInterval: 30000
    }
  }),

  updateAutoSwitchSettings: async () => ({ success: true }),

  fetchOpenCodeUsage: async () => ({ success: true }),

  getBestAvailableProfile: async () => ({
    success: true,
    data: null
  }),

  onSDKRateLimit: () => () => {},

  retryWithProfile: async () => ({ success: true }),

  // Usage Monitoring (Proactive Account Switching)
  requestUsageUpdate: async () => ({
    success: true,
    data: null
  }),

  onUsageUpdated: () => () => {},

  onProactiveSwapNotification: () => () => {},

  // Returns terminal config for embedded authentication
  authenticateOpenCodeProfile: async (profileId: string) => ({
    success: true,
    data: { terminalId: `opencode-login-${profileId}-${Date.now()}`, configDir: '/mock/config' }
  }),

  verifyOpenCodeProfileAuth: async (_profileId: string) => ({
    success: true,
    data: { authenticated: false, email: undefined }
  })
};
