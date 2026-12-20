import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import { getApiUrl } from '../utils/apiUrl';
import { getSocket } from '../hooks/useSocket';
import { getClientTelemetryHeaders } from '../utils/clientTelemetry';

export interface FeatureFlag {
  name: string;
  enabled: boolean;
  platform?: 'all' | 'web' | 'mobile';
  description?: string;
  message?: string;
}

export interface MobileThemeTokenSet {
  id?: string;
  name?: string;
  background?: string;
  foreground?: string;
  primary?: string;
  secondary?: string;
  accent?: string;
  muted?: string;
  mutedText?: string;
  card?: string;
  border?: string;
  input?: string;
  bubbleSent?: string;
  bubbleSentText?: string;
  bubbleReceived?: string;
  bubbleReceivedText?: string;
  [key: string]: any;
}

export interface MobileThemesConfig {
  activeDefault?: string;
  themes?: {
    light?: MobileThemeTokenSet;
    dark?: MobileThemeTokenSet;
    aurora?: MobileThemeTokenSet;
    [key: string]: any;
  };
}

export interface MobileAppConfig {
  minSupportedVersion?: string;
  latestVersion?: string;
  forceUpdateEnabled?: boolean;
  playStoreUrl?: string;
  appStoreUrl?: string;
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  appLockPolicy?: {
    enforced?: boolean;
    minPinLength?: number;
    allowedTimeouts?: string[];
    allowBiometrics?: boolean;
  };
  pushSettings?: {
    enabled?: boolean;
    provider?: string;
  };
}

export interface PublicMobileSystemConfig {
  features?: Record<string, FeatureFlag>;
  themes?: MobileThemesConfig;
  animated_bg?: Record<string, any>;
  together_games?: Record<string, any>;
  couple_activities?: Record<string, any>;
  mobile_app?: MobileAppConfig;
}

interface ConfigContextValue {
  config: PublicMobileSystemConfig | null;
  loading: boolean;
  isFeatureEnabled: (key: string) => boolean;
  isGameEnabled: (gameId: string) => boolean;
  isActivityEnabled: (activityId: string) => boolean;
  maintenance: { enabled: boolean; message: string };
  refreshConfig: () => Promise<void>;
}

const ConfigContext = createContext<ConfigContextValue>({
  config: null,
  loading: false,
  isFeatureEnabled: () => true,
  isGameEnabled: () => true,
  isActivityEnabled: () => true,
  maintenance: { enabled: false, message: '' },
  refreshConfig: async () => {},
});

export const ConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<PublicMobileSystemConfig | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchConfig = async () => {
    try {
      const baseUrl = getApiUrl();
      const telemetry = await getClientTelemetryHeaders();
      const res = await fetch(`${baseUrl}/api/config/public`, {
        headers: { Accept: 'application/json', ...telemetry },
      });
      if (res.ok) {
        const json = await res.json();
        if (json.config) {
          setConfig(json.config);
        }
      }
    } catch (e) {
      console.warn('Failed to fetch public config on mobile:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfig();

    let attachedSocket: ReturnType<typeof getSocket> = null;

    const onAdminConfigUpdated = (payload: { category: string; data: any }) => {
      setConfig((prev) => ({ ...(prev || {}), [payload.category]: payload.data }));
    };
    const onFeaturesUpdated = (featuresData: any) => {
      setConfig((prev) => ({ ...(prev || {}), features: featuresData }));
    };
    const onThemeUpdated = (themeData: any) => {
      setConfig((prev) => ({ ...(prev || {}), themes: themeData }));
    };
    const onAnimatedBgUpdated = (bgData: any) => {
      setConfig((prev) => ({ ...(prev || {}), animated_bg: bgData }));
    };
    const onMobileAppUpdated = (appData: any) => {
      setConfig((prev) => ({ ...(prev || {}), mobile_app: appData }));
    };
    const onTogetherGamesUpdated = (gamesData: any) => {
      setConfig((prev) => ({ ...(prev || {}), together_games: gamesData }));
    };
    const onCoupleActivitiesUpdated = (actData: any) => {
      setConfig((prev) => ({ ...(prev || {}), couple_activities: actData }));
    };

    const detach = (sock: ReturnType<typeof getSocket>) => {
      if (!sock) return;
      sock.off('admin:config_updated', onAdminConfigUpdated);
      sock.off('features:updated', onFeaturesUpdated);
      sock.off('theme:updated', onThemeUpdated);
      sock.off('animated_bg:updated', onAnimatedBgUpdated);
      sock.off('mobile_app:updated', onMobileAppUpdated);
      sock.off('together_games:updated', onTogetherGamesUpdated);
      sock.off('couple_activities:updated', onCoupleActivitiesUpdated);
    };

    const checkSocketInterval = setInterval(() => {
      const socket = getSocket();
      if (socket && socket !== attachedSocket) {
        detach(attachedSocket);
        attachedSocket = socket;
        socket.on('admin:config_updated', onAdminConfigUpdated);
        socket.on('features:updated', onFeaturesUpdated);
        socket.on('theme:updated', onThemeUpdated);
        socket.on('animated_bg:updated', onAnimatedBgUpdated);
        socket.on('mobile_app:updated', onMobileAppUpdated);
        socket.on('together_games:updated', onTogetherGamesUpdated);
        socket.on('couple_activities:updated', onCoupleActivitiesUpdated);
      }
    }, 1500);

    return () => {
      clearInterval(checkSocketInterval);
      detach(attachedSocket);
    };
  }, []);

  const isFeatureEnabled = (key: string): boolean => {
    if (!config?.features) return true;
    const feat = config.features[key];
    if (!feat) return true;
    // If flagged for web only, disable on mobile
    if (feat.platform === 'web') return false;
    return feat.enabled !== false;
  };

  const isGameEnabled = (gameId: string): boolean => {
    if (!config?.together_games) return true;
    const game = config.together_games[gameId];
    if (!game) return true;
    return game.enabled !== false;
  };

  const isActivityEnabled = (activityId: string): boolean => {
    if (!config?.couple_activities) return true;
    const act = config.couple_activities[activityId];
    if (!act) return true;
    return act.enabled !== false;
  };

  const maintenance = useMemo(() => {
    const isMaintenance =
      config?.features?.maintenance_mode?.enabled === true ||
      config?.mobile_app?.maintenanceMode === true;
    const message =
      config?.mobile_app?.maintenanceMessage ||
      config?.features?.maintenance_mode?.message ||
      'Chugli is currently undergoing scheduled maintenance. Please check back shortly.';
    return { enabled: isMaintenance, message };
  }, [config]);

  const value: ConfigContextValue = {
    config,
    loading,
    isFeatureEnabled,
    isGameEnabled,
    isActivityEnabled,
    maintenance,
    refreshConfig: fetchConfig,
  };

  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
};

export const useSystemConfig = () => useContext(ConfigContext);
