// Schémas zod du contrat (Docs/api-contrat.md). Ils valident les entrées et documentent l'API (Swagger).
import { z } from 'zod';

export const stateValue = z.union([z.number(), z.boolean(), z.string().max(200), z.null()]);
const scalar = z.union([z.string(), z.boolean(), z.number()]);
const capabilityName = z.string().min(1).max(64);
export type StateValue = z.infer<typeof stateValue>;
export type DeviceState = Record<string, StateValue>;

export const capabilitySchema = z.object({
  name: capabilityName,
  type: z.enum(['numeric', 'binary', 'enum', 'text']),
  unit: z.string().max(16).optional(),
  access: z.enum(['read', 'write', 'readwrite']),
  min: z.number().optional(),
  max: z.number().optional(),
  values: z.array(z.string().max(64)).max(50).optional(),
  valueOn: scalar.optional(),
  valueOff: scalar.optional(),
});
export type Capability = z.infer<typeof capabilitySchema>;

export const userSchema = z.object({ id: z.string(), email: z.string(), name: z.string(), role: z.enum(['admin', 'user']) });
export const MIN_PASSWORD = 10;
export type Role = z.infer<typeof userSchema>['role'];

export const deviceSchema = z.object({
  id: z.string(),
  name: z.string(),
  model: z.string(),
  terminalId: z.string(),
  zone: z.string().nullable(),
  online: z.boolean(),
  lastSeen: z.string(),
  battery: z.number().nullable(),
  capabilities: z.array(capabilitySchema),
  state: z.record(z.string(), stateValue),
});
export type Device = z.infer<typeof deviceSchema>;

export const terminalSchema = z.object({
  id: z.string(),
  name: z.string(),
  online: z.boolean(),
  lastHeartbeat: z.string(),
  pendingEvents: z.number(),
  deviceCount: z.number(),
  hasLocation: z.boolean(), // position enregistrée ou non ; les coordonnées ne sortent jamais de l'API
});

export const ruleSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  enabled: z.boolean(),
  category: z.enum(['watering', 'alert']),
  params: z.record(z.string(), z.number()), // seuils, modifiables par un admin
});

export const alertSchema = z.object({
  id: z.string(),
  kind: z.enum(['info', 'success', 'warning']),
  title: z.string(),
  message: z.string(),
  createdAt: z.string(),
});
export type Alert = z.infer<typeof alertSchema>;

export const idParams = z.object({ id: z.string().min(1).max(100) });
export const limitQuery = (max: number, def: number) => z.object({ limit: z.coerce.number().int().min(1).max(max).default(def) });

// --- Entrées du terminal (passerelle du Raspberry Pi) ---

const ieee = z.string().min(1).max(64);
const isoDate = z.iso.datetime({ offset: true });

export const heartbeatBody = z.object({
  pendingEvents: z.number().int().min(0).max(1_000_000),
  z2mOnline: z.boolean(),
  // Appareils que Zigbee2MQTT n'arrive plus à joindre (liste complète à chaque battement).
  offlineDevices: z.array(ieee).max(200).default([]),
});

export const devicesSyncBody = z.object({
  devices: z
    .array(
      z.object({
        ieee,
        friendlyName: z.string().min(1).max(100),
        model: z.string().max(100),
        vendor: z.string().max(100).optional(),
        description: z.string().max(300).optional(),
        capabilities: z.array(capabilitySchema).max(100),
      }),
    )
    .max(200),
});

export const eventsBody = z.object({
  events: z
    .array(
      z.object({
        ieee,
        readings: z.record(capabilityName, stateValue).refine((r) => Object.keys(r).length <= 100),
        // Normalisé en ISO UTC : une même mesure rejouée garde la même clé.
        ts: isoDate.transform((ts) => new Date(ts).toISOString()),
      }),
    )
    .min(1)
    .max(500),
});
export type TerminalEvent = z.infer<typeof eventsBody>['events'][number];
