/**
 * OpenCode CLI API for renderer process
 *
 * Provides access to OpenCode CLI CLI management:
 * - Check installed vs latest version
 * - Install or update OpenCode CLI
 * - Get available versions for rollback
 * - Install specific version
 */

import { IPC_CHANNELS } from '../../../shared/constants';
import type { OpenCodeCodeVersionInfo, OpenCodeCodeVersionList, OpenCodeInstallationList } from '../../../shared/types/cli';
import { invokeIpc } from './ipc-utils';

/**
 * Result of OpenCode CLI installation attempt
 */
export interface OpenCodeCodeInstallResult {
  success: boolean;
  data?: {
    command: string;
  };
  error?: string;
}

/**
 * Result of version check
 */
export interface OpenCodeCodeVersionResult {
  success: boolean;
  data?: OpenCodeCodeVersionInfo;
  error?: string;
}

/**
 * Result of fetching available versions
 */
export interface OpenCodeCodeVersionsResult {
  success: boolean;
  data?: OpenCodeCodeVersionList;
  error?: string;
}

/**
 * Result of installing a specific version
 */
export interface OpenCodeCodeInstallVersionResult {
  success: boolean;
  data?: {
    command: string;
    version: string;
  };
  error?: string;
}

/**
 * Result of getting installations
 */
export interface OpenCodeCodeInstallationsResult {
  success: boolean;
  data?: OpenCodeInstallationList;
  error?: string;
}

/**
 * Result of setting active path
 */
export interface OpenCodeCodeSetActivePathResult {
  success: boolean;
  data?: {
    path: string;
  };
  error?: string;
}

/**
 * OpenCode CLI API interface exposed to renderer
 */
export interface OpenCodeCodeAPI {
  /**
   * Check OpenCode CLI CLI version status
   * Returns installed version, latest version, and whether update is available
   */
  checkOpenCodeCodeVersion: () => Promise<OpenCodeCodeVersionResult>;

  /**
   * Install or update OpenCode CLI CLI
   * Opens the user's terminal with the install command
   */
  installOpenCodeCode: () => Promise<OpenCodeCodeInstallResult>;

  /**
   * Get available OpenCode CLI CLI versions
   * Returns list of versions sorted newest first
   */
  getOpenCodeCodeVersions: () => Promise<OpenCodeCodeVersionsResult>;

  /**
   * Install a specific version of OpenCode CLI CLI
   * Opens the user's terminal with the install command for the specified version
   */
  installOpenCodeCodeVersion: (version: string) => Promise<OpenCodeCodeInstallVersionResult>;

  /**
   * Get all OpenCode CLI installations found on the system
   * Returns list of installations with paths, versions, and sources
   */
  getOpenCodeCodeInstallations: () => Promise<OpenCodeCodeInstallationsResult>;

  /**
   * Set the active OpenCode CLI path
   * Updates settings and CLI tool manager cache
   */
  setOpenCodeCodeActivePath: (cliPath: string) => Promise<OpenCodeCodeSetActivePathResult>;

  /**
   * Get all available models from OpenCode CLI
   */
  getOpenCodeModels: (provider?: string) => Promise<{ success: boolean; data?: { modelId: string; name: string }[]; error?: string }>;
}


/**
 * Creates the OpenCode CLI API implementation
 */
export const createOpenCodeCodeAPI = (): OpenCodeCodeAPI => ({
  checkOpenCodeCodeVersion: (): Promise<OpenCodeCodeVersionResult> =>
    invokeIpc(IPC_CHANNELS.OPENCODE_CODE_CHECK_VERSION),

  installOpenCodeCode: (): Promise<OpenCodeCodeInstallResult> =>
    invokeIpc(IPC_CHANNELS.OPENCODE_CODE_INSTALL),

  getOpenCodeCodeVersions: (): Promise<OpenCodeCodeVersionsResult> =>
    invokeIpc(IPC_CHANNELS.OPENCODE_CODE_GET_VERSIONS),

  installOpenCodeCodeVersion: (version: string): Promise<OpenCodeCodeInstallVersionResult> =>
    invokeIpc(IPC_CHANNELS.OPENCODE_CODE_INSTALL_VERSION, version),

  getOpenCodeCodeInstallations: (): Promise<OpenCodeCodeInstallationsResult> =>
    invokeIpc(IPC_CHANNELS.OPENCODE_CODE_GET_INSTALLATIONS),

  setOpenCodeCodeActivePath: (cliPath: string): Promise<OpenCodeCodeSetActivePathResult> =>
    invokeIpc(IPC_CHANNELS.OPENCODE_CODE_SET_ACTIVE_PATH, cliPath),

  getOpenCodeModels: (provider?: string) =>
    invokeIpc(IPC_CHANNELS.OPENCODE_CODE_GET_MODELS, provider),
});

