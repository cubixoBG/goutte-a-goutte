// Interface unique du client API : implémentée en « live » (HTTP) et en mode démo (src/api/mock).
import { z } from 'zod';

import { request } from './http';
import {
  alertSchema,
  commandResponseSchema,
  demoResultSchema,
  deviceSchema,
  gardenSummarySchema,
  historySchema,
  loginResponseSchema,
  ruleSchema,
  terminalSchema,
  userSchema,
  wateringSchema,
  weatherSchema,
  type Alert,
  type DemoResult,
  type DemoValues,
  type Device,
  type GardenSummary,
  type GardenWeather,
  type HistoryPoint,
  type Period,
  type Rule,
  type ServerMessage,
  type StateValue,
  type Terminal,
  type User,
  type Watering,
} from './schemas';

export interface ApiClient {
  login(email: string, password: string): Promise<{ token: string; user: User }>;
  logout(): Promise<void>;
  me(): Promise<User>;
  registerPushToken(token: string, platform: string): Promise<void>;
  deletePushToken(token: string): Promise<void>;
  getDevices(): Promise<Device[]>;
  getHistory(deviceId: string, capability: string, period: Period): Promise<HistoryPoint[]>;
  sendCommand(deviceId: string, capability: string, value: StateValue, durationMin?: number): Promise<string>;
  getGardenSummary(): Promise<GardenSummary>;
  getWeather(): Promise<GardenWeather>;
  getRules(): Promise<Rule[]>;
  setRuleEnabled(id: string, enabled: boolean): Promise<Rule>;
  getWateringHistory(): Promise<Watering[]>;
  getAlerts(): Promise<Alert[]>;
  getTerminals(): Promise<Terminal[]>;
  claimTerminal(code: string, name: string): Promise<Terminal>;
  deleteTerminal(id: string): Promise<void>;
  setLocation(terminalId: string, position: { lat: number; lon: number }): Promise<void>;
  deleteLocation(terminalId: string): Promise<void>;
  triggerDemo(terminalId: string, values: DemoValues): Promise<DemoResult>;
  clearDemo(terminalId: string): Promise<void>;
}

export type RealtimeStatus = 'connecting' | 'open' | 'closed';

export interface Realtime {
  connect(token: string): void;
  disconnect(): void;
  onMessage(listener: (message: ServerMessage) => void): () => void;
  onStatus(listener: (status: RealtimeStatus) => void): () => void;
}

const enc = encodeURIComponent;

export const liveClient: ApiClient = {
  login: (email, password) => request('/auth/login', loginResponseSchema, { method: 'POST', body: { email, password } }),
  logout: () => request('/auth/logout', null, { method: 'POST' }),
  me: () => request('/me', userSchema),
  registerPushToken: (token, platform) => request('/me/push-tokens', null, { method: 'POST', body: { token, platform } }),
  deletePushToken: (token) => request(`/me/push-tokens/${enc(token)}`, null, { method: 'DELETE' }),
  getDevices: () => request('/devices', z.array(deviceSchema)),
  getHistory: async (id, capability, period) =>
    (await request(`/devices/${enc(id)}/history?capability=${enc(capability)}&period=${period}`, historySchema)).points,
  sendCommand: async (id, capability, value, durationMin) =>
    (await request(`/devices/${enc(id)}/commands`, commandResponseSchema, { method: 'POST', body: { capability, value, durationMin } }))
      .commandId,
  getGardenSummary: () => request('/garden/summary', gardenSummarySchema),
  getWeather: () => request('/garden/weather', weatherSchema),
  getRules: () => request('/rules', z.array(ruleSchema)),
  setRuleEnabled: (id, enabled) => request(`/rules/${enc(id)}`, ruleSchema, { method: 'PATCH', body: { enabled } }),
  getWateringHistory: () => request('/watering-history?limit=20', z.array(wateringSchema)),
  getAlerts: () => request('/alerts?limit=50', z.array(alertSchema)),
  getTerminals: () => request('/terminals', z.array(terminalSchema)),
  claimTerminal: (code, name) => request('/terminals/claim', terminalSchema, { method: 'POST', body: { code, name } }),
  deleteTerminal: (id) => request(`/terminals/${enc(id)}`, null, { method: 'DELETE' }),
  setLocation: (id, position) => request(`/terminals/${enc(id)}/location`, null, { method: 'PUT', body: position }),
  deleteLocation: (id) => request(`/terminals/${enc(id)}/location`, null, { method: 'DELETE' }),
  triggerDemo: (id, values) => request(`/terminals/${enc(id)}/demo-alerts`, demoResultSchema, { method: 'POST', body: values }),
  clearDemo: (id) => request(`/terminals/${enc(id)}/demo-alerts`, null, { method: 'DELETE' }),
};
