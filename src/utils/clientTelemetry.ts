import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

const INSTALL_ID_KEY = 'chugli_mobile_installation_id';
let cachedInstallId: string | null = null;

export async function getMobileInstallationId(): Promise<string> {
  if (cachedInstallId) return cachedInstallId;
  try {
    let id = await AsyncStorage.getItem(INSTALL_ID_KEY);
    if (!id) {
      id = `mob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      await AsyncStorage.setItem(INSTALL_ID_KEY, id);
    }
    cachedInstallId = id;
    return id;
  } catch {
    return 'mob_ephemeral';
  }
}

export function getAppVersion(): string {
  return Constants.expoConfig?.version || '1.0.0';
}

export async function getClientTelemetryHeaders(): Promise<Record<string, string>> {
  const installationId = await getMobileInstallationId();
  return {
    'x-client-platform': 'mobile',
    'x-app-version': getAppVersion(),
    'x-installation-id': installationId,
  };
}
