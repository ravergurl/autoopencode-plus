import { ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import { IPC_CHANNELS } from '../../shared/constants';
import type { IPCResult, TerminalCreateOptions, OpenCodeProfile, OpenCodeProfileSettings, OpenCodeUsageSnapshot } from '../../shared/types';
import { getOpenCodeProfileManager } from '../opencode-profile-manager';
import { getUsageMonitor } from '../opencode-profile/usage-monitor';
import { TerminalManager } from '../terminal-manager';
import { projectStore } from '../project-store';
import { terminalNameGenerator } from '../terminal-name-generator';
import { readSettingsFileAsync } from '../settings-utils';
import { debugLog, debugError } from '../../shared/utils/debug-logger';
import { migrateSession } from '../opencode-profile/session-utils';
import { DEFAULT_OPENCODE_CONFIG_DIR } from '../opencode-profile/profile-utils';
import { isValidConfigDir } from '../utils/config-path-validator';


/**
 * Register all terminal-related IPC handlers
 */
export function registerTerminalHandlers(
  terminalManager: TerminalManager,
  getMainWindow: () => BrowserWindow | null
): void {

  // ============================================
  // Terminal Operations
  // ============================================

  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_CREATE,
    async (_, options: TerminalCreateOptions): Promise<IPCResult> => {
      try {
        const result = await terminalManager.create(options);
        return result;
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to create terminal (exception)'
        };
      }
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_DESTROY,
    async (_, id: string): Promise<IPCResult> => {
      return terminalManager.destroy(id);
    }
  );

  ipcMain.on(
    IPC_CHANNELS.TERMINAL_INPUT,
    (_, id: string, data: string) => {
      terminalManager.write(id, data);
    }
  );

  ipcMain.on(
    IPC_CHANNELS.TERMINAL_RESIZE,
    (_, id: string, cols: number, rows: number) => {
      terminalManager.resize(id, cols, rows);
    }
  );

  ipcMain.on(
    IPC_CHANNELS.TERMINAL_INVOKE_OPENCODE,
    (_, id: string, cwd?: string) => {
      // Wrap in async IIFE to allow async settings read without blocking
      (async () => {
        // Read settings asynchronously to check for YOLO mode (dangerously skip permissions)
        const settings = await readSettingsFileAsync();
        const dangerouslySkipPermissions = settings?.dangerouslySkipPermissions === true;

        // Use async version to avoid blocking main process during CLI detection
        await terminalManager.invokeOpenCodeAsync(id, cwd, undefined, dangerouslySkipPermissions);
      })().catch((error) => {
        console.warn('[terminal-handlers] Failed to invoke OpenCode:', error);
      });
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_GENERATE_NAME,
    async (_, command: string, cwd?: string): Promise<IPCResult<string>> => {
      try {
        const name = await terminalNameGenerator.generateName(command, cwd);
        if (name) {
          return { success: true, data: name };
        } else {
          return { success: false, error: 'Failed to generate terminal name' };
        }
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to generate terminal name'
        };
      }
    }
  );

  // Set terminal title (user renamed terminal in renderer)
  ipcMain.on(
    IPC_CHANNELS.TERMINAL_SET_TITLE,
    (_, id: string, title: string) => {
      terminalManager.setTitle(id, title);
    }
  );

  // Set terminal worktree config (user changed worktree association in renderer)
  ipcMain.on(
    IPC_CHANNELS.TERMINAL_SET_WORKTREE_CONFIG,
    (_, id: string, config: import('../../shared/types').TerminalWorktreeConfig | undefined) => {
      terminalManager.setWorktreeConfig(id, config);
    }
  );

  // OpenCode profile management (multi-account support)
  ipcMain.handle(
    IPC_CHANNELS.OPENCODE_PROFILES_GET,
    async (): Promise<IPCResult<OpenCodeProfileSettings>> => {
      try {
        const profileManager = getOpenCodeProfileManager();
        const settings = profileManager.getSettings();
        return { success: true, data: settings };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to get OpenCode profiles'
        };
      }
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.OPENCODE_PROFILE_SAVE,
    async (_, profile: OpenCodeProfile): Promise<IPCResult<OpenCodeProfile>> => {
      try {
        const profileManager = getOpenCodeProfileManager();

        // If this is a new profile without an ID, generate one
        if (!profile.id) {
          profile.id = profileManager.generateProfileId(profile.name);
        }

        // Security: Validate configDir path to prevent path traversal attacks
        // Only validate non-default profiles with custom configDir
        if (!profile.isDefault && profile.configDir) {
          if (!isValidConfigDir(profile.configDir)) {
            return {
              success: false,
              error: `Invalid config directory path: ${profile.configDir}. Config directories must be within the user's home directory.`
            };
          }

          // Ensure config directory exists for non-default profiles
          const { mkdirSync, existsSync } = await import('fs');
          if (!existsSync(profile.configDir)) {
            mkdirSync(profile.configDir, { recursive: true });
          }
        }

        const savedProfile = profileManager.saveProfile(profile);
        return { success: true, data: savedProfile };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to save OpenCode profile'
        };
      }
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.OPENCODE_PROFILE_DELETE,
    async (_, profileId: string): Promise<IPCResult> => {
      try {
        const profileManager = getOpenCodeProfileManager();
        const success = profileManager.deleteProfile(profileId);
        if (!success) {
          return { success: false, error: 'Cannot delete default or last profile' };
        }
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to delete OpenCode profile'
        };
      }
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.OPENCODE_PROFILE_RENAME,
    async (_, profileId: string, newName: string): Promise<IPCResult> => {
      try {
        const profileManager = getOpenCodeProfileManager();
        const success = profileManager.renameProfile(profileId, newName);
        if (!success) {
          return { success: false, error: 'Profile not found or invalid name' };
        }
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to rename OpenCode profile'
        };
      }
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.OPENCODE_PROFILE_SET_ACTIVE,
    async (_, profileId: string): Promise<IPCResult> => {
      try {
        const profileManager = getOpenCodeProfileManager();
        const previousProfile = profileManager.getActiveProfile();
        const previousProfileId = previousProfile.id;

        const success = profileManager.setActiveProfile(profileId);

        if (!success) {
          return { success: false, error: 'Profile not found' };
        }

        const newProfile = profileManager.getProfile(profileId);

        // If the profile actually changed, restart OpenCode in active terminals
        // This ensures existing OpenCode sessions use the new profile's OAuth token
        const profileChanged = previousProfileId !== profileId;

        if (profileChanged) {
          // Get all terminal info for profile change
          const terminals = terminalManager.getTerminalsForProfileChange();
          debugLog('[terminal-handlers:OPENCODE_PROFILE_SET_ACTIVE] Terminals for profile change:', terminals.length);

          // Determine config directories for session migration
          const sourceConfigDir = previousProfile.isDefault
            ? DEFAULT_OPENCODE_CONFIG_DIR
            : previousProfile.configDir;
          const targetConfigDir = newProfile?.isDefault
            ? DEFAULT_OPENCODE_CONFIG_DIR
            : newProfile?.configDir;

          // Build terminal refresh info for frontend
          const terminalsNeedingRefresh: Array<{
            id: string;
            sessionId?: string;
            sessionMigrated?: boolean;
          }> = [];

          // Process each terminal
          for (const terminal of terminals) {
            debugLog('[terminal-handlers:OPENCODE_PROFILE_SET_ACTIVE] Processing terminal:', {
              id: terminal.id,
              isOpenCodeMode: terminal.isOpenCodeMode,
              opencodeSessionId: terminal.opencodeSessionId,
              cwd: terminal.cwd
            });

            let sessionMigrated = false;

            // If terminal has an active OpenCode session, migrate it to new profile
            if (terminal.opencodeSessionId && sourceConfigDir && targetConfigDir) {
              debugLog('[terminal-handlers:OPENCODE_PROFILE_SET_ACTIVE] Migrating session:', {
                sessionId: terminal.opencodeSessionId,
                from: sourceConfigDir,
                to: targetConfigDir
              });

              const migrationResult = migrateSession(
                sourceConfigDir,
                targetConfigDir,
                terminal.cwd,
                terminal.opencodeSessionId
              );

              sessionMigrated = migrationResult.success;
              debugLog('[terminal-handlers:OPENCODE_PROFILE_SET_ACTIVE] Session migration result:', migrationResult);
            }

            // All terminals need refresh (PTY env vars can't be updated)
            terminalsNeedingRefresh.push({
              id: terminal.id,
              sessionId: terminal.opencodeSessionId,
              sessionMigrated
            });
          }

          debugLog('[terminal-handlers:OPENCODE_PROFILE_SET_ACTIVE] Terminals needing refresh:', terminalsNeedingRefresh);

          // Notify frontend that terminals need to be refreshed
          // Frontend will destroy and recreate terminals with new profile env vars
          const mainWindow = getMainWindow();
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send(IPC_CHANNELS.TERMINAL_PROFILE_CHANGED, {
              previousProfileId,
              newProfileId: profileId,
              terminals: terminalsNeedingRefresh
            });
            debugLog('[terminal-handlers:OPENCODE_PROFILE_SET_ACTIVE] Sent TERMINAL_PROFILE_CHANGED event to frontend');
          }
        }

        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to set active OpenCode profile'
        };
      }
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.OPENCODE_PROFILE_SWITCH,
    async (_, terminalId: string, profileId: string): Promise<IPCResult> => {
      try {
        const result = await terminalManager.switchOpenCodeProfile(terminalId, profileId);
        return result;
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to switch OpenCode profile'
        };
      }
    }
  );

  // OPENCODE_PROFILE_INITIALIZE handler has been removed.
  // Use OPENCODE_PROFILE_AUTHENTICATE (in opencode-handlers.ts) instead,
  // which opens a visible terminal for the user to run /login manually.
  // Authentication status is checked via OPENCODE_PROFILE_VERIFY_AUTH with polling.

  // Set OAuth token for a profile (used when capturing from terminal or manual input)
  ipcMain.handle(
    IPC_CHANNELS.OPENCODE_PROFILE_SET_TOKEN,
    async (_, profileId: string, token: string, email?: string): Promise<IPCResult> => {
      try {
        const profileManager = getOpenCodeProfileManager();
        const success = profileManager.setProfileToken(profileId, token, email);
        if (!success) {
          return { success: false, error: 'Profile not found' };
        }
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to set OAuth token'
        };
      }
    }
  );

  // TERMINAL_OAUTH_CODE_SUBMIT handler has been removed.
  // The new authentication flow (OPENCODE_PROFILE_AUTHENTICATE) doesn't require
  // manual code submission - the user completes OAuth directly in the browser.

  // Get auto-switch settings
  ipcMain.handle(
    IPC_CHANNELS.OPENCODE_PROFILE_AUTO_SWITCH_SETTINGS,
    async (): Promise<IPCResult<import('../../shared/types').OpenCodeAutoSwitchSettings>> => {
      try {
        const profileManager = getOpenCodeProfileManager();
        const settings = profileManager.getAutoSwitchSettings();
        return { success: true, data: settings };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to get auto-switch settings'
        };
      }
    }
  );

  // Update auto-switch settings
  ipcMain.handle(
    IPC_CHANNELS.OPENCODE_PROFILE_UPDATE_AUTO_SWITCH,
    async (_, settings: Partial<import('../../shared/types').OpenCodeAutoSwitchSettings>): Promise<IPCResult> => {
      try {
        const profileManager = getOpenCodeProfileManager();
        profileManager.updateAutoSwitchSettings(settings);

        // Restart usage monitor with new settings
        const monitor = getUsageMonitor();
        monitor.stop();
        monitor.start();

        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to update auto-switch settings'
        };
      }
    }
  );

  // Fetch usage by sending /usage command to terminal
  ipcMain.handle(
    IPC_CHANNELS.OPENCODE_PROFILE_FETCH_USAGE,
    async (_, terminalId: string): Promise<IPCResult> => {
      try {
        // Send /usage command to the terminal
        terminalManager.write(terminalId, '/usage\r');
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to fetch usage'
        };
      }
    }
  );

  // Get best available profile
  ipcMain.handle(
    IPC_CHANNELS.OPENCODE_PROFILE_GET_BEST_PROFILE,
    async (_, excludeProfileId?: string): Promise<IPCResult<OpenCodeProfile | null>> => {
      try {
        const profileManager = getOpenCodeProfileManager();
        const bestProfile = profileManager.getBestAvailableProfile(excludeProfileId);
        return { success: true, data: bestProfile };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to get best profile'
        };
      }
    }
  );

  // Retry rate-limited operation with a different profile
  ipcMain.handle(
    IPC_CHANNELS.OPENCODE_RETRY_WITH_PROFILE,
    async (_, request: import('../../shared/types').RetryWithProfileRequest): Promise<IPCResult> => {
      try {
        const profileManager = getOpenCodeProfileManager();

        // Set the new active profile
        profileManager.setActiveProfile(request.profileId);

        // Get the project
        const project = projectStore.getProject(request.projectId);
        if (!project) {
          return { success: false, error: 'Project not found' };
        }

        // Retry based on the source
        switch (request.source) {
          case 'changelog':
            // The changelog UI will handle retrying by re-submitting the form
            // We just need to confirm the profile switch was successful
            return { success: true };

          case 'task':
            // For tasks, we would need to restart the task
            // This is complex and would need task state restoration
            return { success: true, data: { message: 'Please restart the task manually' } };

          case 'roadmap':
            // For roadmap, the UI can trigger a refresh
            return { success: true };

          case 'ideation':
            // For ideation, the UI can trigger a refresh
            return { success: true };

          default:
            return { success: true };
        }
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to retry with profile'
        };
      }
    }
  );

  // ============================================
  // Usage Monitoring (Proactive Account Switching)
  // ============================================

  // Request current usage snapshot
  ipcMain.handle(
    IPC_CHANNELS.USAGE_REQUEST,
    async (): Promise<IPCResult<import('../../shared/types').OpenCodeUsageSnapshot | null>> => {
      try {
        const monitor = getUsageMonitor();
        const usage = monitor.getCurrentUsage();
        return { success: true, data: usage };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to get current usage'
        };
      }
    }
  );


  // Terminal session management (persistence/restore)
  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_GET_SESSIONS,
    async (_, projectPath: string): Promise<IPCResult<import('../../shared/types').TerminalSession[]>> => {
      try {
        const sessions = terminalManager.getSavedSessions(projectPath);
        return { success: true, data: sessions };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to get terminal sessions'
        };
      }
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_RESTORE_SESSION,
    async (_, session: import('../../shared/types').TerminalSession, cols?: number, rows?: number): Promise<IPCResult<import('../../shared/types').TerminalRestoreResult>> => {
      try {
        const result = await terminalManager.restore(session, cols, rows);
        return {
          success: result.success,
          data: {
            success: result.success,
            terminalId: session.id,
            outputBuffer: result.outputBuffer,
            error: result.error
          }
        };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to restore terminal session'
        };
      }
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_CLEAR_SESSIONS,
    async (_, projectPath: string): Promise<IPCResult> => {
      try {
        terminalManager.clearSavedSessions(projectPath);
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to clear terminal sessions'
        };
      }
    }
  );

  ipcMain.on(
    IPC_CHANNELS.TERMINAL_RESUME_OPENCODE,
    (_, id: string, sessionId?: string) => {
      // Use async version to avoid blocking main process during CLI detection
      terminalManager.resumeOpenCodeAsync(id, sessionId).catch((error) => {
        console.warn('[terminal-handlers] Failed to resume OpenCode:', error);
      });
    }
  );

  // Activate deferred OpenCode resume when terminal becomes active
  // This is triggered by the renderer when a terminal with pendingOpenCodeResume becomes the active tab
  ipcMain.on(
    IPC_CHANNELS.TERMINAL_ACTIVATE_DEFERRED_RESUME,
    (_, id: string) => {
      terminalManager.activateDeferredResume(id).catch((error) => {
        console.warn('[terminal-handlers] Failed to activate deferred resume:', error);
      });
    }
  );

  // Get available session dates for a project
  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_GET_SESSION_DATES,
    async (_, projectPath?: string) => {
      try {
        const dates = terminalManager.getAvailableSessionDates(projectPath);
        return { success: true, data: dates };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to get session dates'
        };
      }
    }
  );

  // Get sessions for a specific date and project
  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_GET_SESSIONS_FOR_DATE,
    async (_, date: string, projectPath: string) => {
      try {
        const sessions = terminalManager.getSessionsForDate(date, projectPath);
        return { success: true, data: sessions };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to get sessions for date'
        };
      }
    }
  );

  // Restore all sessions from a specific date
  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_RESTORE_FROM_DATE,
    async (_, date: string, projectPath: string, cols?: number, rows?: number) => {
      try {
        const result = await terminalManager.restoreSessionsFromDate(
          date,
          projectPath,
          cols || 80,
          rows || 24
        );
        return { success: true, data: result };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to restore sessions from date'
        };
      }
    }
  );

  // Check if a terminal's PTY process is alive
  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_CHECK_PTY_ALIVE,
    async (_, terminalId: string): Promise<IPCResult<{ alive: boolean }>> => {
      try {
        const alive = terminalManager.isTerminalAlive(terminalId);
        return { success: true, data: { alive } };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to check terminal status'
        };
      }
    }
  );

  // Update terminal display orders after drag-drop reorder
  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_UPDATE_DISPLAY_ORDERS,
    async (
      _,
      projectPath: string,
      orders: Array<{ terminalId: string; displayOrder: number }>
    ): Promise<IPCResult> => {
      try {
        terminalManager.updateDisplayOrders(projectPath, orders);
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to update display orders'
        };
      }
    }
  );
}

/**
 * Initialize usage monitor event forwarding to renderer process
 * Call this after mainWindow is created
 */
export function initializeUsageMonitorForwarding(mainWindow: BrowserWindow): void {
  const monitor = getUsageMonitor();

  // Forward usage updates to renderer
  monitor.on('usage-updated', (usage: OpenCodeUsageSnapshot) => {
    mainWindow.webContents.send(IPC_CHANNELS.USAGE_UPDATED, usage);
  });

  // Forward proactive swap notifications to renderer
  monitor.on('show-swap-notification', (notification: unknown) => {
    mainWindow.webContents.send(IPC_CHANNELS.PROACTIVE_SWAP_NOTIFICATION, notification);
  });
}
