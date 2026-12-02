// Schémas zod du contrat d'API (Docs/api-contrat.md).
// Toute réponse HTTP et tout message temps réel passent par ici avant d'être utilisés.
import { z } from 'zod';

const isoDate = z.iso.datetime({ offset: true });
const scalar = z.union([z.string(), z.boolean(), z.number()]);
const stateValue = z.union([z.number(), z.boolean(), z.string(), z.null()]);

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  role: z.enum(['admin', 'user']),
});

export const loginResponseSchema = z.object({
  token: z.string().min(1),
  user: userSchema,
});

export const capabilitySchema = z.object({
  name: z.string().min(1),
  type: z.enum(['numeric', 'binary', 'enum', 'text']),
  unit: z.string().optional(),
  access: z.enum(['read', 'write', 'readwrite']),
  min: z.number().optional(),
  max: z.number().optional(),
  values: z.array(z.string()).optional(),
  valueOn: scalar.optional(),
  valueOff: scalar.optional(),
});

export const deviceStateSchema = z.record(z.string(), stateValue);

export const deviceSchema = z.object({
  id: z.string(),
  name: z.string(),
  model: z.string(),
  terminalId: z.string(),
  zone: z.string().nullable(),
  online: z.boolean(),
  lastSeen: isoDate,
  battery: z.number().nullable(),
  capabilities: z.array(capabilitySchema),
  state: deviceStateSchema,
});

export const historySchema = z.object({
  points: z.array(z.object({ ts: isoDate, value: z.number() })),
});

export const commandResponseSchema = z.object({ commandId: z.string() });

export const gardenSummarySchema = z.object({
  soilMoisture: z.number().nullable(),
  soilTemperature: z.number().nullable(),
  airTemperature: z.number().nullable(),
  ideal: z.object({ min: z.number(), max: z.number() }),
  nextWatering: z.object({
    status: z.enum(['scheduled', 'postponed', 'none']),
    reason: z.string().nullable(),
  }),
  month: z.object({ waterLiters: z.number().nullable(), energyKwh: z.number().nullable() }),
});

export const weatherSchema = z.object({
  located: z.boolean(),
  weather: z
    .object({ rainMm: z.number(), temperature: z.number().nullable(), code: z.number().nullable(), updatedAt: isoDate })
    .nullable(),
});

export const ruleSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  enabled: z.boolean(),
  category: z.enum(['watering', 'alert']),
});

export const wateringSchema = z.object({
  id: z.string(),
  startedAt: isoDate,
  durationMin: z.number(),
  mode: z.enum(['auto', 'manual']),
  waterLiters: z.number().nullable(),
});

export const alertSchema = z.object({
  id: z.string(),
  kind: z.enum(['info', 'success', 'warning']),
  title: z.string(),
  message: z.string(),
  createdAt: isoDate,
});

export const terminalSchema = z.object({
  id: z.string(),
  name: z.string(),
  online: z.boolean(),
  lastHeartbeat: isoDate,
  pendingEvents: z.number(),
  deviceCount: z.number(),
  hasLocation: z.boolean(),
});

export const serverMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('device.state'), deviceId: z.string(), state: deviceStateSchema, ts: isoDate }),
  z.object({
    type: z.literal('device.status'),
    deviceId: z.string(),
    online: z.boolean(),
    battery: z.number().nullable(),
    lastSeen: isoDate,
  }),
  z.object({ type: z.literal('device.added'), device: deviceSchema }),
  z.object({ type: z.literal('alert'), alert: alertSchema }),
  z.object({ type: z.literal('command.result'), commandId: z.string(), ok: z.boolean(), error: z.string().optional() }),
]);

// Démonstration (admin) : valeurs fictives envoyées à l'API, alertes prévues en réponse.
export type DemoValues = Record<'airTemperature' | 'airHumidity' | 'soilMoisture' | 'battery', number> &
  Record<'sensorOffline' | 'terminalOffline' | 'pumpStuck' | 'rainPostponed' | 'wateringDone', boolean>;
export const demoResultSchema = z.object({
  delaySeconds: z.number().positive(),
  alerts: z.array(alertSchema.pick({ kind: true, title: true, message: true })),
});
export type DemoResult = z.infer<typeof demoResultSchema>;

// Formulaires
export const TERMINAL_CODE = /^GAG-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
export const TERMINAL_NAME_MAX = 40;
export const emailSchema = z.email();

export type User = z.infer<typeof userSchema>;
export type Capability = z.infer<typeof capabilitySchema>;
export type Device = z.infer<typeof deviceSchema>;
export type DeviceState = z.infer<typeof deviceStateSchema>;
export type StateValue = z.infer<typeof stateValue>;
export type HistoryPoint = z.infer<typeof historySchema>['points'][number];
export type GardenSummary = z.infer<typeof gardenSummarySchema>;
export type GardenWeather = z.infer<typeof weatherSchema>;
export type Rule = z.infer<typeof ruleSchema>;
export type Watering = z.infer<typeof wateringSchema>;
export type Alert = z.infer<typeof alertSchema>;
export type Terminal = z.infer<typeof terminalSchema>;
export type ServerMessage = z.infer<typeof serverMessageSchema>;
export type Period = '24h' | '7d';
