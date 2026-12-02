// Appareils tenus à jour en temps réel, partagés par tous les onglets.
import { useNetInfo } from '@react-native-community/netinfo';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { api, realtime, type Device, type RealtimeStatus, type ServerMessage } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { useQuery, type Query } from '../hooks/useQuery';
import { hideStale } from './garden';

// Relecture régulière : repère une API éteinte même si la coupure du WebSocket passe inaperçue.
const REFRESH_MS = 30_000;

type LiveData = {
  devices: Query<Device[]>;
  // Faux si l'API est injoignable : les anciennes valeurs ne doivent plus être affichées.
  reachable: boolean;
  status: RealtimeStatus;
  // Durée d'arrosage choisie (onglet Arrosage), reprise par le bouton de l'accueil.
  duration: number;
  setDuration: (minutes: number) => void;
};

const LiveDataContext = createContext<LiveData | null>(null);

export function applyMessage(devices: Device[], message: ServerMessage): Device[] {
  switch (message.type) {
    case 'device.state':
      return devices.map((d) =>
        d.id === message.deviceId ? { ...d, state: { ...d.state, ...message.state }, lastSeen: message.ts } : d,
      );
    case 'device.status':
      return devices.map((d) =>
        d.id === message.deviceId ? { ...d, online: message.online, battery: message.battery, lastSeen: message.lastSeen } : d,
      );
    case 'device.added':
      return [...devices.filter((d) => d.id !== message.device.id), message.device];
    default:
      return devices;
  }
}

export function LiveDataProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const devices = useQuery(() => api.getDevices(), []);
  const { isConnected } = useNetInfo();
  const [status, setStatus] = useState<RealtimeStatus>('connecting');
  const [socketLost, setSocketLost] = useState(false); // reste vrai pendant les tentatives de reconnexion
  const [duration, setDuration] = useState(10);
  const { setData, reload } = devices;

  useEffect(() => {
    if (!token) return;
    let previous: RealtimeStatus = 'connecting';
    const offStatus = realtime.onStatus((next) => {
      // Après une coupure, on recharge pour rattraper les messages manqués.
      if (next === 'open' && previous === 'closed') reload();
      if (next !== 'connecting') {
        previous = next;
        setSocketLost(next === 'closed');
      }
      setStatus(next);
    });
    const offMessage = realtime.onMessage((message) => setData((list) => list && applyMessage(list, message)));
    realtime.connect(token);
    const refresh = setInterval(reload, REFRESH_MS);
    return () => {
      clearInterval(refresh);
      offStatus();
      offMessage();
      realtime.disconnect();
    };
  }, [token, setData, reload]);

  const reachable = isConnected !== false && !socketLost && !devices.error;
  const visible = { ...devices, data: hideStale(devices.data, reachable) };

  return <LiveDataContext.Provider value={{ devices: visible, reachable, status, duration, setDuration }}>{children}</LiveDataContext.Provider>;
}

export function useLiveData(): LiveData {
  const value = useContext(LiveDataContext);
  if (!value) throw new Error('useLiveData doit être utilisé sous <LiveDataProvider>');
  return value;
}
