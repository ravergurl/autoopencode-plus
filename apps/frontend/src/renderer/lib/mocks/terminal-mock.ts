/**
 * Mock implementation for terminal operations
 */

export const terminalMock = {
  createTerminal: async () => {
    console.warn('[Browser Mock] createTerminal called');
    return { success: true };
  },

  destroyTerminal: async () => {
    console.warn('[Browser Mock] destroyTerminal called');
    return { success: true };
  },

  sendTerminalInput: () => {
    console.warn('[Browser Mock] sendTerminalInput called');
  },

  resizeTerminal: () => {
    console.warn('[Browser Mock] resizeTerminal called');
  },

  invokeOpenCodeInTerminal: () => {
    console.warn('[Browser Mock] invokeOpenCodeInTerminal called');
  },

  generateTerminalName: async () => ({
    success: true,
    data: 'Mock Terminal'
  }),

  setTerminalTitle: () => {
    console.warn('[Browser Mock] setTerminalTitle called');
  },

  setTerminalWorktreeConfig: () => {
    console.warn('[Browser Mock] setTerminalWorktreeConfig called');
  },

  // Terminal session management
  getTerminalSessions: async () => ({
    success: true,
    data: []
  }),

  restoreTerminalSession: async () => ({
    success: true,
    data: {
      success: true,
      terminalId: 'restored-terminal'
    }
  }),

  clearTerminalSessions: async () => ({ success: true }),

  resumeOpenCodeInTerminal: () => {
    console.warn('[Browser Mock] resumeOpenCodeInTerminal called');
  },

  activateDeferredOpenCodeResume: () => {
    console.warn('[Browser Mock] activateDeferredOpenCodeResume called');
  },

  getTerminalSessionDates: async () => ({
    success: true,
    data: []
  }),

  getTerminalSessionsForDate: async () => ({
    success: true,
    data: []
  }),

  restoreTerminalSessionsFromDate: async () => ({
    success: true,
    data: {
      restored: 0,
      failed: 0,
      sessions: []
    }
  }),

  saveTerminalBuffer: async () => {},

  checkTerminalPtyAlive: async () => ({
    success: true,
    data: { alive: false }
  }),

  updateTerminalDisplayOrders: async () => ({
    success: true
  }),

  // Terminal Event Listeners (no-op in browser)
  onTerminalOutput: () => () => {},
  onTerminalExit: () => () => {},
  onTerminalTitleChange: () => () => {},
  onTerminalWorktreeConfigChange: () => () => {},
  onTerminalOpenCodeSession: () => () => {},
  onTerminalRateLimit: () => () => {},
  onTerminalOAuthToken: () => () => {},
  onTerminalAuthCreated: () => () => {},
  onTerminalOpenCodeBusy: () => () => {},
  onTerminalOpenCodeExit: () => () => {},
  onTerminalOnboardingComplete: () => () => {},
  onTerminalPendingResume: () => () => {},
  onTerminalProfileChanged: () => () => {},
  onTerminalOAuthCodeNeeded: () => () => {},

  // OAuth code submission
  submitOAuthCode: async () => ({
    success: true
  })
};
