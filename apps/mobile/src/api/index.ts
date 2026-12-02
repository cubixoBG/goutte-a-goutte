// Point d'entrée : les écrans importent `api` et `realtime` sans savoir si le mode démo est actif.
import { config } from '../config';
import { liveClient, type ApiClient, type Realtime } from './client';
import { configureHttp } from './http';
import { mockClient, mockRealtime } from './mock';
import { createLiveRealtime } from './realtime';

const live = config.ok && config.mode === 'live' ? config : null;
if (live) configureHttp({ baseUrl: live.apiUrl });

export const isDemo = config.ok && config.mode === 'mock';
export const api: ApiClient = live ? liveClient : mockClient;
export const realtime: Realtime = live ? createLiveRealtime(live.wsUrl) : mockRealtime;

export { configureHttp, userMessage, ApiError } from './http';
export type { RealtimeStatus } from './client';
export * from './schemas';
