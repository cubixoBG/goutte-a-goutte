// Notifications push via Expo Push : le jeton du téléphone est confié à l'API,
// qui l'utilise quand une règle se déclenche.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { api } from '../api';

const PREF_KEY = 'push_enabled';
let registeredToken: string | null = null;

// Expo Go (Android) ne gère plus les push : on n'y charge même pas expo-notifications.
export const pushUnavailableInExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

let notificationsModule: Promise<typeof import('expo-notifications')> | null = null;
function loadNotifications() {
  notificationsModule ??= import('expo-notifications').then((Notifications) => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    return Notifications;
  });
  return notificationsModule;
}

async function getPushToken(): Promise<string | null> {
  if (pushUnavailableInExpoGo || !Device.isDevice) return null; // Expo Go ou émulateur : pas de push
  const Notifications = await loadNotifications();
  if (Platform.OS === 'android') {
    // « default » : canal utilisé par Expo Push quand l'API n'en précise pas.
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Alertes du jardin',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== 'granted') return null;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    if (__DEV__) console.warn('Notifications désactivées : projectId EAS absent de app.json (extra.eas.projectId).');
    return null;
  }
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

export async function isPushEnabled(): Promise<boolean> {
  return (await SecureStore.getItemAsync(PREF_KEY).catch(() => null)) !== 'false';
}

/** Enregistre le téléphone auprès de l'API. Renvoie false si impossible (refus, Expo Go, émulateur, pas de projectId). */
export async function registerPush(): Promise<boolean> {
  try {
    const token = await getPushToken();
    if (!token) return false;
    await api.registerPushToken(token, Platform.OS);
    registeredToken = token;
    return true;
  } catch {
    return false; // pas de log : le jeton ne doit pas finir dans les journaux
  }
}

export async function unregisterPush(): Promise<void> {
  const token = registeredToken;
  registeredToken = null;
  if (token) await api.deletePushToken(token).catch(() => {});
}

export async function setPushEnabled(enabled: boolean): Promise<boolean> {
  await SecureStore.setItemAsync(PREF_KEY, String(enabled));
  if (!enabled) {
    await unregisterPush();
    return true;
  }
  return registerPush();
}
