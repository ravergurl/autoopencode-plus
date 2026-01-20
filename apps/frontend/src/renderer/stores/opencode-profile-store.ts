import { create } from 'zustand';
import type { OpenCodeProfile, OpenCodeProfileSettings } from '../../shared/types';

interface OpenCodeProfileState {
  profiles: OpenCodeProfile[];
  activeProfileId: string;
  isLoading: boolean;
  isSwitching: boolean;

  // Actions
  setProfiles: (settings: OpenCodeProfileSettings) => void;
  setActiveProfile: (profileId: string) => void;
  addProfile: (profile: OpenCodeProfile) => void;
  updateProfile: (profile: OpenCodeProfile) => void;
  removeProfile: (profileId: string) => void;
  setLoading: (loading: boolean) => void;
  setSwitching: (switching: boolean) => void;
}

export const useOpenCodeProfileStore = create<OpenCodeProfileState>((set) => ({
  profiles: [],
  activeProfileId: 'default',
  isLoading: false,
  isSwitching: false,

  setProfiles: (settings: OpenCodeProfileSettings) => {
    set({
      profiles: settings.profiles,
      activeProfileId: settings.activeProfileId
    });
  },

  setActiveProfile: (profileId: string) => {
    set({ activeProfileId: profileId });
  },

  addProfile: (profile: OpenCodeProfile) => {
    set((state) => ({
      profiles: [...state.profiles, profile]
    }));
  },

  updateProfile: (profile: OpenCodeProfile) => {
    set((state) => ({
      profiles: state.profiles.map((p) =>
        p.id === profile.id ? profile : p
      )
    }));
  },

  removeProfile: (profileId: string) => {
    set((state) => ({
      profiles: state.profiles.filter((p) => p.id !== profileId)
    }));
  },

  setLoading: (loading: boolean) => {
    set({ isLoading: loading });
  },

  setSwitching: (switching: boolean) => {
    set({ isSwitching: switching });
  },
}));

/**
 * Load OpenCode profiles from the main process
 */
export async function loadOpenCodeProfiles(): Promise<void> {
  const store = useOpenCodeProfileStore.getState();
  store.setLoading(true);

  try {
    const result = await window.electronAPI.getOpenCodeProfiles();
    if (result.success && result.data) {
      store.setProfiles(result.data);
    }
  } catch (error) {
    console.error('[OpenCodeProfileStore] Error loading profiles:', error);
  } finally {
    store.setLoading(false);
  }
}

/**
 * Switch to a different OpenCode profile in a terminal
 */
export async function switchTerminalToProfile(
  terminalId: string,
  profileId: string
): Promise<boolean> {
  const store = useOpenCodeProfileStore.getState();
  store.setSwitching(true);

  try {
    const result = await window.electronAPI.switchOpenCodeProfile(terminalId, profileId);
    if (result.success) {
      store.setActiveProfile(profileId);
      return true;
    }
    return false;
  } catch (error) {
    console.error('[OpenCodeProfileStore] Error switching profile:', error);
    return false;
  } finally {
    store.setSwitching(false);
  }
}
