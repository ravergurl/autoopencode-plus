import { useState, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Brain, Scale, Zap, Check, Sparkles, ChevronDown, ChevronUp, RotateCcw, Settings2, RefreshCw, LogIn, AlertCircle } from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  DEFAULT_AGENT_PROFILES,
  AVAILABLE_MODELS as CONSTANT_MODELS,
  THINKING_LEVELS,
  DEFAULT_PHASE_MODELS,
  DEFAULT_PHASE_THINKING
} from '../../../shared/constants';
import { useSettingsStore, saveSettings } from '../../stores/settings-store';
import { useOpenCodeProfileStore } from '../../stores/opencode-profile-store';
import { SettingsSection } from './SettingsSection';
import { Label } from '../ui/label';
import { Button } from '../ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { AuthPromptDialog } from './AuthPromptDialog';
import { ProfileEditDialog } from './ProfileEditDialog';
import type { AgentProfile, PhaseModelConfig, PhaseThinkingConfig, ModelTypeShort, ThinkingLevel } from '../../../shared/types/settings';

// Icon mapping for agent profile icons
const iconMap: Record<string, React.ElementType> = {
  Brain,
  Scale,
  Zap,
  Sparkles,
  Settings2
};

const PHASE_KEYS: Array<keyof PhaseModelConfig> = ['spec', 'planning', 'coding', 'qa'];

interface OpenCodeModel {
  modelId: string;
  name: string;
}

/**
 * Agent Profile Settings component
 * Displays preset agent profiles for quick model/thinking level configuration
 * All presets show phase configuration for full customization
 */
export function AgentProfileSettings() {
  const { t } = useTranslation('settings');
  const settings = useSettingsStore((state) => state.settings);
  const profiles = useSettingsStore((state) => state.profiles);
  const opencodeProfiles = useOpenCodeProfileStore((state) => state.profiles);
  const selectedProfileId = settings.selectedAgentProfile || 'auto';
  const [showPhaseConfig, setShowPhaseConfig] = useState(true);
  const [opencodeModels, setOpencodeModels] = useState<OpenCodeModel[]>([]);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [isAuthPromptOpen, setIsAuthPromptOpen] = useState(false);
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);

  // Check if any authentication is set up (either opencode profiles or API profiles)
  const isAuthenticated = useMemo(() => {
    const hasOpencodeAuth = opencodeProfiles.some(p => p.oauthToken || (p.isDefault && p.isAuthenticated));
    const hasApiProfiles = profiles.length > 0;
    return hasOpencodeAuth || hasApiProfiles;
  }, [opencodeProfiles, profiles]);

  // Combine constant models with dynamically fetched models
  const allModels = useMemo(() => {
    const models = [...CONSTANT_MODELS];
    
    // Add models from OpenCode that aren't already in the constant list
    opencodeModels.forEach(ocm => {
      // Avoid duplicates based on value/modelId
      if (!models.some(m => m.value === ocm.modelId)) {
        models.push({ value: ocm.modelId as ModelTypeShort, label: ocm.name });
      }
    });
    
    return models;
  }, [opencodeModels]);

  // Fetch models from OpenCode CLI
  const fetchOpenCodeModels = async () => {
    if (!isAuthenticated) {
      setIsAuthPromptOpen(true);
      return;
    }
    
    setIsLoadingModels(true);
    try {
      const result = await window.electronAPI.getOpenCodeModels();
      if (result.success && result.data) {
        setOpencodeModels(result.data);
      }
    } catch (err) {
      console.error('Failed to fetch OpenCode models:', err);
    } finally {
      setIsLoadingModels(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      fetchOpenCodeModels();
    }
  }, [isAuthenticated]);

  const handleSelectOAuth = () => {
    // Navigate to integrations settings to add an OpenCode profile
    window.dispatchEvent(new CustomEvent('open-app-settings', { detail: 'integrations' }));
  };

  const handleSelectApiKey = () => {
    setIsProfileDialogOpen(true);
  };

  // Find the selected profile
  const selectedProfile = useMemo(() =>
    DEFAULT_AGENT_PROFILES.find(p => p.id === selectedProfileId) || DEFAULT_AGENT_PROFILES[0],
    [selectedProfileId]
  );


  // Get profile's default phase config
  const profilePhaseModels = selectedProfile.phaseModels || DEFAULT_PHASE_MODELS;
  const profilePhaseThinking = selectedProfile.phaseThinking || DEFAULT_PHASE_THINKING;

  // Get current phase config from settings (custom) or fall back to profile defaults
  const currentPhaseModels: PhaseModelConfig = settings.customPhaseModels || profilePhaseModels;
  const currentPhaseThinking: PhaseThinkingConfig = settings.customPhaseThinking || profilePhaseThinking;

  /**
   * Check if current config differs from the selected profile's defaults
   */
  const hasCustomConfig = useMemo((): boolean => {
    if (!settings.customPhaseModels && !settings.customPhaseThinking) {
      return false; // No custom settings, using profile defaults
    }
    return PHASE_KEYS.some(
      phase =>
        currentPhaseModels[phase] !== profilePhaseModels[phase] ||
        currentPhaseThinking[phase] !== profilePhaseThinking[phase]
    );
  }, [settings.customPhaseModels, settings.customPhaseThinking, currentPhaseModels, currentPhaseThinking, profilePhaseModels, profilePhaseThinking]);

  const handleSelectProfile = async (profileId: string) => {
    const profile = DEFAULT_AGENT_PROFILES.find(p => p.id === profileId);
    if (!profile) return;

    // When selecting a preset, reset to that preset's defaults
    const success = await saveSettings({
      selectedAgentProfile: profileId,
      // Clear custom settings to use profile defaults
      customPhaseModels: undefined,
      customPhaseThinking: undefined
    });
    if (!success) {
      console.error('Failed to save agent profile selection');
      return;
    }
  };

  const handlePhaseModelChange = async (phase: keyof PhaseModelConfig, value: ModelTypeShort) => {
    // Save as custom config (deviating from preset)
    const newPhaseModels = { ...currentPhaseModels, [phase]: value };
    await saveSettings({ customPhaseModels: newPhaseModels });
  };

  const handlePhaseThinkingChange = async (phase: keyof PhaseThinkingConfig, value: ThinkingLevel) => {
    // Save as custom config (deviating from preset)
    const newPhaseThinking = { ...currentPhaseThinking, [phase]: value };
    await saveSettings({ customPhaseThinking: newPhaseThinking });
  };

  const handleResetToProfileDefaults = async () => {
    // Reset to the selected profile's defaults
    await saveSettings({
      customPhaseModels: undefined,
      customPhaseThinking: undefined
    });
  };

  /**
   * Get human-readable model label
   */
  const getModelLabel = (modelValue: string): string => {
    const model = allModels.find((m) => m.value === modelValue);
    return model?.label || modelValue;
  };

  /**
   * Get human-readable thinking level label
   */
  const getThinkingLabel = (thinkingValue: string): string => {
    const level = THINKING_LEVELS.find((l) => l.value === thinkingValue);
    return level?.label || thinkingValue;
  };

  /**
   * Render a single profile card
   */
  const renderProfileCard = (profile: AgentProfile) => {
    const isSelected = selectedProfileId === profile.id;
    const isCustomized = isSelected && hasCustomConfig;
    const Icon = iconMap[profile.icon || 'Brain'] || Brain;

    return (
      <button
        key={profile.id}
        onClick={() => handleSelectProfile(profile.id)}
        className={cn(
          'relative w-full rounded-lg border p-4 text-left transition-all duration-200',
          'hover:border-primary/50 hover:shadow-sm',
          isSelected
            ? 'border-primary bg-primary/5'
            : 'border-border bg-card'
        )}
      >
        {/* Selected indicator */}
        {isSelected && (
          <div className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-primary">
            <Check className="h-3 w-3 text-primary-foreground" />
          </div>
        )}

        {/* Profile content */}
        <div className="flex items-start gap-3">
          <div
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-lg shrink-0',
              isSelected ? 'bg-primary/10' : 'bg-muted'
            )}
          >
            <Icon
              className={cn(
                'h-5 w-5',
                isSelected ? 'text-primary' : 'text-muted-foreground'
              )}
            />
          </div>

          <div className="flex-1 min-w-0 pr-6">
            <div className="flex items-center gap-2">
              <h3 className="font-medium text-sm text-foreground">{profile.name}</h3>
              {isCustomized && (
                <span className="inline-flex items-center rounded bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-medium text-amber-600 dark:text-amber-400">
                  {t('agentProfile.customized')}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
              {profile.description}
            </p>

            {/* Model and thinking level badges */}
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="inline-flex items-center rounded bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                {getModelLabel(profile.model)}
              </span>
              <span className="inline-flex items-center rounded bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                {getThinkingLabel(profile.thinkingLevel)} {t('agentProfile.thinking')}
              </span>
            </div>
          </div>
        </div>
      </button>
    );
  };

  return (
    <>
      <SettingsSection
        title={t('agentProfile.title')}
        description={t('agentProfile.sectionDescription')}
      >
        <div className="space-y-4">
          {/* Description */}
          {!isAuthenticated && (
            <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-3 flex items-start gap-3">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                  {t('agentProfile.authRequiredTitle')}
                </p>
                <p className="text-[10px] text-amber-600 dark:text-amber-500 mt-0.5">
                  {t('agentProfile.authRequiredDescription')}
                </p>
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="mt-2 h-7 text-[10px] border-amber-500/30 hover:bg-amber-500/10"
                  onClick={() => setIsAuthPromptOpen(true)}
                >
                  <LogIn className="h-3 w-3 mr-1" />
                  {t('agentProfile.connectAccount')}
                </Button>
              </div>
            </div>
          )}

          <div className="rounded-lg bg-muted/50 p-3">
            <p className="text-xs text-muted-foreground">
              {t('agentProfile.profilesInfo')}
            </p>
          </div>

          {/* Profile cards - 2 column grid on larger screens */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {DEFAULT_AGENT_PROFILES.map(renderProfileCard)}
          </div>

          {/* Phase Configuration - shown for all profiles */}
          <div className="mt-6 rounded-lg border border-border bg-card">
            {/* Header - Collapsible */}
            <button
              type="button"
              onClick={() => setShowPhaseConfig(!showPhaseConfig)}
              className="flex w-full items-center justify-between p-4 text-left hover:bg-muted/50 transition-colors rounded-t-lg"
            >
              <div>
                <h4 className="font-medium text-sm text-foreground">{t('agentProfile.phaseConfiguration')}</h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t('agentProfile.phaseConfigurationDescription')}
                </p>
              </div>
              {showPhaseConfig ? (
                <ChevronUp className="h-4 w-4 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              )}
            </button>

            {/* Phase Configuration Content */}
            {showPhaseConfig && (
              <div className="border-t border-border p-4 space-y-4">
                {/* Reset button - shown when customized */}
                {hasCustomConfig && (
                  <div className="flex justify-end">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleResetToProfileDefaults}
                      className="text-xs h-7"
                    >
                      <RotateCcw className="h-3 w-3 mr-1.5" />
                      {t('agentProfile.resetToProfileDefaults', { profile: selectedProfile.name })}
                    </Button>
                  </div>
                )}

                {/* Phase Configuration Grid */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-border/50">
                     <div className="flex items-center gap-2">
                       <Settings2 className="h-4 w-4 text-muted-foreground" />
                       <span className="text-sm font-medium">{t('agentProfile.allAvailableModels')}</span>
                     </div>
                     <Button 
                       variant="ghost" 
                       size="sm" 
                       onClick={fetchOpenCodeModels} 
                       disabled={isLoadingModels}
                       className="h-7 px-2 text-xs"
                     >
                       {isLoadingModels ? (
                         <RefreshCw className="h-3 w-3 animate-spin mr-1" />
                       ) : (
                         <RefreshCw className="h-3 w-3 mr-1" />
                       )}
                       {t('agentProfile.refreshModels')}
                     </Button>
                  </div>
                  {PHASE_KEYS.map((phase) => (

                    <div key={phase} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-sm font-medium text-foreground">
                          {t(`agentProfile.phases.${phase}.label`)}
                        </Label>
                        <span className="text-xs text-muted-foreground">
                          {t(`agentProfile.phases.${phase}.description`)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        {/* Model Select */}
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">{t('agentProfile.model')}</Label>
                          <Select
                            value={currentPhaseModels[phase]}
                            onValueChange={(value) => handlePhaseModelChange(phase, value as ModelTypeShort)}
                          >
                            <SelectTrigger className="h-9">
                              <SelectValue />
                            </SelectTrigger>
                             <SelectContent>
                              {allModels.map((m) => (
                                <SelectItem key={m.value} value={m.value}>
                                  {m.label}
                                </SelectItem>
                              ))}
                            </SelectContent>

                          </Select>
                        </div>
                        {/* Thinking Level Select */}
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">{t('agentProfile.thinkingLevel')}</Label>
                          <Select
                            value={currentPhaseThinking[phase]}
                            onValueChange={(value) => handlePhaseThinkingChange(phase, value as ThinkingLevel)}
                          >
                            <SelectTrigger className="h-9">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {THINKING_LEVELS.map((level) => (
                                <SelectItem key={level.value} value={level.value}>
                                  {level.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Info note */}
                <p className="text-[10px] text-muted-foreground mt-4 pt-3 border-t border-border">
                  {t('agentProfile.phaseConfigNote')}
                </p>
              </div>
            )}
          </div>

        </div>
      </SettingsSection>

      <AuthPromptDialog
        open={isAuthPromptOpen}
        onOpenChange={setIsAuthPromptOpen}
        onSelectOAuth={handleSelectOAuth}
        onSelectApiKey={handleSelectApiKey}
      />

      <ProfileEditDialog
        open={isProfileDialogOpen}
        onOpenChange={setIsProfileDialogOpen}
        onSaved={() => {
          setIsProfileDialogOpen(false);
          // Refresh models after saving a profile
          fetchOpenCodeModels();
        }}
      />
    </>
  );
}
