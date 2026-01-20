/**
 * Terminal Manager
 * Main orchestrator for terminal lifecycle, OpenCode integration, and profile management
 */

import type { TerminalCreateOptions } from '../../shared/types';
import type { TerminalSession } from '../terminal-session-store';

// Internal modules
import type {
  TerminalProcess,
  WindowGetter,
  TerminalOperationResult,
  TerminalProfileChangeInfo
} from './types';
import * as PtyManager from './pty-manager';
import * as SessionHandler from './session-handler';
import * as TerminalLifecycle from './terminal-lifecycle';
import * as TerminalEventHandler from './terminal-event-handler';
import * as OpenCodeIntegration from './opencode-integration-handler';
import { debugLog, debugError } from '../../shared/utils/debug-logger';

export class TerminalManager {
  private terminals: Map<string, TerminalProcess> = new Map();
  private getWindow: WindowGetter;
  private saveTimer: NodeJS.Timeout | null = null;
  private lastNotifiedRateLimitReset: Map<string, string> = new Map();
  private eventCallbacks: TerminalEventHandler.EventHandlerCallbacks;

  constructor(getWindow: WindowGetter) {
    this.getWindow = getWindow;

    // Create event callbacks with bound context
    this.eventCallbacks = TerminalEventHandler.createEventCallbacks(
      this.getWindow,
      this.lastNotifiedRateLimitReset,
      async (terminalId, profileId) => {
        await this.switchOpenCodeProfile(terminalId, profileId);
      }
    );

    // Periodically save session data (every 30 seconds)
    this.saveTimer = setInterval(() => {
      SessionHandler.persistAllSessionsAsync(this.terminals).catch((error) => {
        console.error('[TerminalManager] Failed to persist sessions:', error);
      });
    }, 30000);
  }

  /**
   * Create a new terminal process
   */
  async create(
    options: TerminalCreateOptions & { projectPath?: string }
  ): Promise<TerminalOperationResult> {
    return TerminalLifecycle.createTerminal(
      options,
      this.terminals,
      this.getWindow,
      (terminal, data) => this.handleTerminalData(terminal, data)
    );
  }

  /**
   * Restore a terminal session
   */
  async restore(
    session: TerminalSession,
    cols = 80,
    rows = 24
  ): Promise<TerminalOperationResult> {
    return TerminalLifecycle.restoreTerminal(
      session,
      this.terminals,
      this.getWindow,
      (terminal, data) => this.handleTerminalData(terminal, data),
      {
        resumeOpenCodeSession: true,
        captureSessionId: (terminalId, projectPath, startTime) => {
          SessionHandler.captureOpenCodeSessionId(
            terminalId,
            projectPath,
            startTime,
            this.terminals,
            this.getWindow
          );
        },
        onResumeNeeded: (terminalId, sessionId) => {
          // Use async version to avoid blocking main process
          this.resumeOpenCodeAsync(terminalId, sessionId).catch((error) => {
            debugError('[terminal-manager] Failed to resume OpenCode session:', error);
          });
        }
      },
      cols,
      rows
    );
  }

  /**
   * Destroy a terminal process
   */
  async destroy(id: string): Promise<TerminalOperationResult> {
    return TerminalLifecycle.destroyTerminal(
      id,
      this.terminals,
      (terminalId) => {
        this.lastNotifiedRateLimitReset.delete(terminalId);
      }
    );
  }

  /**
   * Kill all terminal processes
   */
  async killAll(): Promise<void> {
    this.saveTimer = await TerminalLifecycle.destroyAllTerminals(
      this.terminals,
      this.saveTimer
    );
  }

  /**
   * Send input to a terminal
   */
  write(id: string, data: string): void {
    debugLog('[TerminalManager:write] Writing to terminal:', id, 'data length:', data.length);
    const terminal = this.terminals.get(id);
    if (terminal) {
      debugLog('[TerminalManager:write] Terminal found, calling writeToPty...');
      PtyManager.writeToPty(terminal, data);
      debugLog('[TerminalManager:write] writeToPty completed');
    } else {
      debugError('[TerminalManager:write] Terminal NOT found:', id);
    }
  }

  /**
   * Resize a terminal
   */
  resize(id: string, cols: number, rows: number): void {
    const terminal = this.terminals.get(id);
    if (terminal) {
      PtyManager.resizePty(terminal, cols, rows);
    }
  }

  /**
   * Invoke OpenCode in a terminal with optional profile override (async - non-blocking)
   */
  async invokeOpenCodeAsync(id: string, cwd?: string, profileId?: string, dangerouslySkipPermissions?: boolean): Promise<void> {
    const terminal = this.terminals.get(id);
    if (!terminal) {
      return;
    }

    await OpenCodeIntegration.invokeOpenCodeAsync(
      terminal,
      cwd,
      profileId,
      this.getWindow,
      (terminalId, projectPath, startTime) => {
        SessionHandler.captureOpenCodeSessionId(
          terminalId,
          projectPath,
          startTime,
          this.terminals,
          this.getWindow
        );
      },
      dangerouslySkipPermissions
    );
  }

  /**
   * Invoke OpenCode in a terminal with optional profile override
   * @deprecated Use invokeOpenCodeAsync for non-blocking behavior
   */
  invokeOpenCode(id: string, cwd?: string, profileId?: string, dangerouslySkipPermissions?: boolean): void {
    const terminal = this.terminals.get(id);
    if (!terminal) {
      return;
    }

    OpenCodeIntegration.invokeOpenCode(
      terminal,
      cwd,
      profileId,
      this.getWindow,
      (terminalId, projectPath, startTime) => {
        SessionHandler.captureOpenCodeSessionId(
          terminalId,
          projectPath,
          startTime,
          this.terminals,
          this.getWindow
        );
      },
      dangerouslySkipPermissions
    );
  }

  /**
   * Switch a terminal to a different OpenCode profile
   */
  async switchOpenCodeProfile(id: string, profileId: string): Promise<TerminalOperationResult> {
    const terminal = this.terminals.get(id);
    if (!terminal) {
      return { success: false, error: 'Terminal not found' };
    }

    return OpenCodeIntegration.switchOpenCodeProfile(
      terminal,
      profileId,
      this.getWindow,
      async (terminalId, cwd, profileId, dangerouslySkipPermissions) => this.invokeOpenCodeAsync(terminalId, cwd, profileId, dangerouslySkipPermissions),
      (terminalId) => this.lastNotifiedRateLimitReset.delete(terminalId)
    );
  }

  /**
   * Resume OpenCode in a terminal asynchronously (non-blocking)
   */
  async resumeOpenCodeAsync(id: string, sessionId?: string): Promise<void> {
    const terminal = this.terminals.get(id);
    if (!terminal) {
      return;
    }

    await OpenCodeIntegration.resumeOpenCodeAsync(terminal, sessionId, this.getWindow);
  }

  /**
   * Activate deferred OpenCode resume for a terminal
   * Called when a terminal with pendingOpenCodeResume becomes active (user views it)
   */
  async activateDeferredResume(id: string): Promise<void> {
    const terminal = this.terminals.get(id);
    if (!terminal) {
      return;
    }

    // Check if terminal has a pending resume
    if (!terminal.pendingOpenCodeResume) {
      return;
    }

    // Clear the pending flag
    terminal.pendingOpenCodeResume = false;

    // Now actually resume OpenCode
    await OpenCodeIntegration.resumeOpenCodeAsync(terminal, undefined, this.getWindow);
  }

  /**
   * Resume OpenCode in a terminal with a specific session ID
   * @deprecated Use resumeOpenCodeAsync for non-blocking behavior
   */
  resumeOpenCode(id: string, sessionId?: string): void {
    const terminal = this.terminals.get(id);
    if (!terminal) {
      return;
    }

    OpenCodeIntegration.resumeOpenCode(terminal, sessionId, this.getWindow);
  }

  /**
   * Get saved sessions for a project
   */
  getSavedSessions(projectPath: string): TerminalSession[] {
    return SessionHandler.getSavedSessions(projectPath);
  }

  /**
   * Clear saved sessions for a project
   */
  clearSavedSessions(projectPath: string): void {
    SessionHandler.clearSavedSessions(projectPath);
  }

  /**
   * Get available session dates
   */
  getAvailableSessionDates(projectPath?: string): import('../terminal-session-store').SessionDateInfo[] {
    return SessionHandler.getAvailableSessionDates(projectPath);
  }

  /**
   * Get sessions for a specific date
   */
  getSessionsForDate(date: string, projectPath: string): TerminalSession[] {
    return SessionHandler.getSessionsForDate(date, projectPath);
  }

  /**
   * Update display orders for terminals after drag-drop reorder
   */
  updateDisplayOrders(
    projectPath: string,
    orders: Array<{ terminalId: string; displayOrder: number }>
  ): void {
    SessionHandler.updateDisplayOrders(projectPath, orders);
  }

  /**
   * Restore all sessions from a specific date
   */
  async restoreSessionsFromDate(
    date: string,
    projectPath: string,
    cols = 80,
    rows = 24
  ): Promise<{ restored: number; failed: number; sessions: Array<{ id: string; success: boolean; error?: string }> }> {
    return TerminalLifecycle.restoreSessionsFromDate(
      date,
      projectPath,
      this.terminals,
      this.getWindow,
      (terminal, data) => this.handleTerminalData(terminal, data),
      {
        resumeOpenCodeSession: true,
        captureSessionId: (terminalId, projectPath, startTime) => {
          SessionHandler.captureOpenCodeSessionId(
            terminalId,
            projectPath,
            startTime,
            this.terminals,
            this.getWindow
          );
        },
        onResumeNeeded: (terminalId, sessionId) => {
          // Use async version to avoid blocking main process
          this.resumeOpenCodeAsync(terminalId, sessionId).catch((error) => {
            debugError('[terminal-manager] Failed to resume OpenCode session:', error);
          });
        }
      },
      cols,
      rows
    );
  }

  /**
   * Get all active terminal IDs
   */
  getActiveTerminalIds(): string[] {
    return Array.from(this.terminals.keys());
  }

  /**
   * Get a terminal by ID (for debugging/inspection)
   */
  getTerminal(id: string): TerminalProcess | undefined {
    return this.terminals.get(id);
  }

  /**
   * Check if a terminal is in OpenCode mode
   */
  isOpenCodeMode(id: string): boolean {
    const terminal = this.terminals.get(id);
    return terminal?.isOpenCodeMode ?? false;
  }

  /**
   * Get OpenCode session ID for a terminal
   */
  getOpenCodeSessionId(id: string): string | undefined {
    const terminal = this.terminals.get(id);
    return terminal?.opencodeSessionId;
  }

  /**
   * Get info about all terminals for profile change operations.
   * Returns info needed to migrate sessions and notify frontend.
   */
  getTerminalsForProfileChange(): TerminalProfileChangeInfo[] {
    const result: TerminalProfileChangeInfo[] = [];

    for (const [id, terminal] of this.terminals) {
      result.push({
        id,
        cwd: terminal.cwd,
        projectPath: terminal.projectPath,
        opencodeSessionId: terminal.opencodeSessionId,
        opencodeProfileId: terminal.opencodeProfileId,
        isOpenCodeMode: terminal.isOpenCodeMode
      });
    }

    return result;
  }

  /**
   * Update terminal title
   */
  setTitle(id: string, title: string): void {
    const terminal = this.terminals.get(id);
    if (terminal) {
      terminal.title = title;
    }
  }

  /**
   * Update terminal worktree config
   */
  setWorktreeConfig(id: string, config: import('../../shared/types').TerminalWorktreeConfig | undefined): void {
    const terminal = this.terminals.get(id);
    if (terminal) {
      terminal.worktreeConfig = config;
      // Persist immediately when worktree config changes (async to avoid blocking)
      if (terminal.projectPath) {
        SessionHandler.persistSessionAsync(terminal);
      }
    }
  }

  /**
   * Check if a terminal's PTY process is alive
   */
  isTerminalAlive(terminalId: string): boolean {
    return this.terminals.has(terminalId);
  }

  /**
   * Handle terminal data output
   */
  private handleTerminalData(terminal: TerminalProcess, data: string): void {
    TerminalEventHandler.handleTerminalData(terminal, data, this.eventCallbacks);
  }
}
