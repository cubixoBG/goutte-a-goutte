// Notifications push via Expo Push : le jeton du téléphone est confié à l'API,
// qui l'utilise quand une règle se déclenche.
import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { api, realtime } from '../api';

const PREF_KEY = 'push_enabled';
let registeredToken: string | null = null;

// Expo Go (Android) ne reçoit plus les push ; seules les notifications programmées par le téléphone y marchent.
export const pushUnavailableInExpoGo = isRunningInExpoGo();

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

const CHANNEL_ID = 'default'; // canal utilisé par Expo Push quand l'API n'en précise pas
// Vide si Android refuse de créer notre canal : Expo utilise alors son canal de secours (« Miscellaneous »).
let channelId: string | undefined;

/** Crée le canal Android et demande l'autorisation si besoin. */
async function requestPermission(): Promise<boolean> {
  const Notifications = await loadNotifications();
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Alertes du jardin',
        importance: Notifications.AndroidImportance.HIGH,
      });
      channelId = CHANNEL_ID;
    } catch {
      // Vu dans Expo Go (Android 16) : NullPointerException. Sans ce repli, plus aucune notification ne partait.
      channelId = undefined;
    }
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
  return status === 'granted';
}

async function getPushToken(): Promise<string | null> {
  if (pushUnavailableInExpoGo || !Device.isDevice) return null; // Expo Go ou émulateur : pas de push
  if (!(await requestPermission())) return null;
  const Notifications = await loadNotifications();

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

/** Démonstration : le téléphone peut-il afficher des notifications ? */
export const allowNotifications = () => requestPermission().catch(() => false);

/**
 * Démonstration : notifications programmées par le téléphone, donc possibles dans Expo Go.
 * Rien à faire si le téléphone reçoit déjà les push de l'API (sinon elles arriveraient en double).
 */
export async function notifyIn(seconds: number, alerts: { title: string; message: string }[]): Promise<void> {
  if (registeredToken) return;
  if (alerts.length === 0) return;
  const Notifications = await loadNotifications();
  let shown = false;
  // Sans autorisation d'alarme exacte, Android peut retarder l'alarme : dès que l'app le peut, elle affiche elle-même.
  const showNow = async () => {
    if (shown) return;
    shown = true;
    clearTimeout(timer);
    stopListening();
    // Alarme déjà passée (app revenue au premier plan) : ne pas notifier une deuxième fois.
    const waiting = new Set((await Notifications.getAllScheduledNotificationsAsync()).map((n) => n.identifier));
    for (const { identifier, content } of requests.filter((r) => waiting.has(r.identifier))) {
      // Même identifiant : si l'alarme part au même moment, elle remplace la notification au lieu de la doubler.
      await Notifications.scheduleNotificationAsync({ identifier, content, trigger: channelId ? { channelId } : null });
      await Notifications.cancelScheduledNotificationAsync(identifier);
    }
  };
  const show = () => void showNow().catch(warnInDev);

  const requests = await Promise.all(
    alerts.map(async ({ title, message }) => {
      const content = { title, body: message, sound: true };
      const identifier = await Notifications.scheduleNotificationAsync({
        content,
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId },
      });
      return { identifier, content };
    }),
  );
  const timer = setTimeout(show, seconds * 1000); // app ouverte
  // App en arrière-plan : les minuteries sont suspendues, mais le message de l'API peut encore arriver.
  const stopListening = realtime.onMessage((m) => {
    if (m.type === 'alert' && m.alert.title.startsWith('Démo : ')) show();
  });
}

function warnInDev(error: unknown) {
  if (__DEV__) console.warn('Notification de démonstration :', error);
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
