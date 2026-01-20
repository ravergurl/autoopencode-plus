/**
 * Terminal Event Handler
 * Manages terminal data output events and processing
 */

import * as OutputParser from './output-parser';
import * as OpenCodeIntegration from './opencode-integration-handler';
import type { TerminalProcess, WindowGetter } from './types';
import { IPC_CHANNELS } from '../../shared/constants';

/**
 * Event handler callbacks
 */
export interface EventHandlerCallbacks {
  onOpenCodeSessionId: (terminal: TerminalProcess, sessionId: string) => void;
  onRateLimit: (terminal: TerminalProcess, data: string) => void;
  onOAuthToken: (terminal: TerminalProcess, data: string) => void;
  onOnboardingComplete: (terminal: TerminalProcess, data: string) => void;
  onOpenCodeBusyChange: (terminal: TerminalProcess, isBusy: boolean) => void;
  onOpenCodeExit: (terminal: TerminalProcess) => void;
}

// Track the last known busy state per terminal to avoid duplicate events
const lastBusyState = new Map<string, boolean>();

/**
 * Handle terminal data output
 */
export function handleTerminalData(
  terminal: TerminalProcess,
  data: string,
  callbacks: EventHandlerCallbacks
): void {
  // Try to extract OpenCode session ID
  if (terminal.isOpenCodeMode && !terminal.opencodeSessionId) {
    const sessionId = OutputParser.extractOpenCodeSessionId(data);
    if (sessionId) {
      callbacks.onOpenCodeSessionId(terminal, sessionId);
    }
  }

  // Check for rate limit messages
  if (terminal.isOpenCodeMode) {
    callbacks.onRateLimit(terminal, data);
  }

  // Check for OAuth token
  callbacks.onOAuthToken(terminal, data);

  // Check for onboarding complete (after login, OpenCode shows ready state)
  callbacks.onOnboardingComplete(terminal, data);

  // Detect OpenCode busy state changes (only when in OpenCode mode)
  if (terminal.isOpenCodeMode) {
    const busyState = OutputParser.detectOpenCodeBusyState(data);
    if (busyState !== null) {
      const isBusy = busyState === 'busy';
      const lastState = lastBusyState.get(terminal.id);

      // Only emit if state actually changed
      if (lastState !== isBusy) {
        lastBusyState.set(terminal.id, isBusy);
        callbacks.onOpenCodeBusyChange(terminal, isBusy);
      }
    }

    // Detect OpenCode exit (returned to shell prompt)
    // Only check if not busy - busy output takes precedence
    if (busyState !== 'busy' && OutputParser.detectOpenCodeExit(data)) {
      callbacks.onOpenCodeExit(terminal);
      // Clear busy state tracking since OpenCode has exited
      lastBusyState.delete(terminal.id);
    }
  }
}

/**
 * Clear busy state tracking for a terminal (call on terminal destruction)
 */
export function clearBusyState(terminalId: string): void {
  lastBusyState.delete(terminalId);
}

/**
 * Create event handler callbacks from TerminalManager context
 */
export function createEventCallbacks(
  getWindow: WindowGetter,
  lastNotifiedRateLimitReset: Map<string, string>,
  switchProfileCallback: (terminalId: string, profileId: string) => Promise<void>
): EventHandlerCallbacks {
  return {
    onOpenCodeSessionId: (terminal, sessionId) => {
      OpenCodeIntegration.handleOpenCodeSessionId(terminal, sessionId, getWindow);
    },
    onRateLimit: (terminal, data) => {
      OpenCodeIntegration.handleRateLimit(
        terminal,
        data,
        lastNotifiedRateLimitReset,
        getWindow,
        switchProfileCallback
      );
    },
    onOAuthToken: (terminal, data) => {
      OpenCodeIntegration.handleOAuthToken(terminal, data, getWindow);
    },
    onOnboardingComplete: (terminal, data) => {
      OpenCodeIntegration.handleOnboardingComplete(terminal, data, getWindow);
    },
    onOpenCodeBusyChange: (terminal, isBusy) => {
      const win = getWindow();
      if (win) {
        win.webContents.send(IPC_CHANNELS.TERMINAL_OPENCODE_BUSY, terminal.id, isBusy);
      }
    },
    onOpenCodeExit: (terminal) => {
      OpenCodeIntegration.handleOpenCodeExit(terminal, getWindow);
    }
  };
}
