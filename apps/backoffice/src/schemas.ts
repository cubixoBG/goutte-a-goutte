// Schémas du contrat d'API (Docs/api-contrat.md) : toute réponse et tout message temps réel passent par ici.
import { z } from 'zod';

const scalar = z.union([z.string(), z.boolean(), z.number()]);
const stateValue = z.union([z.number(), z.boolean(), z.string(), z.null()]);

export const userSchema = z.object({ id: z.string(), email: z.string(), name: z.string(), role: z.enum(['admin', 'user']) });
export const accountSchema = userSchema.extend({ createdAt: z.string() });

const capabilitySchema = z.object({
  name: z.string(),
  type: z.enum(['numeric', 'binary', 'enum', 'text']),
  unit: z.string().optional(),
  access: z.enum(['read', 'write', 'readwrite']),
  min: z.number().optional(),
  max: z.number().optional(),
  values: z.array(z.string()).optional(),
  valueOn: scalar.optional(),
  valueOff: scalar.optional(),
});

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
  ieee: z.string(),
  disabled: z.boolean(),
  originalName: z.string(),
});

export const terminalSchema = z.object({
  id: z.string(),
  name: z.string(),
  online: z.boolean(),
  lastHeartbeat: z.string(),
  pendingEvents: z.number(),
  deviceCount: z.number(),
  ownerId: z.string().nullable(),
});

export const historySchema = z.object({ points: z.array(z.object({ ts: z.string(), value: z.number() })) });

export const alertSchema = z.object({
  id: z.string(),
  kind: z.enum(['info', 'success', 'warning']),
  title: z.string(),
  message: z.string(),
  createdAt: z.string(),
});

/** Règle fournie avec l'API : on peut l'activer et changer ses seuils. */
export const builtinRuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  enabled: z.boolean(),
  category: z.enum(['watering', 'alert']),
  params: z.record(z.string(), z.number()),
});

/** Règle « si … alors … » créée dans le back-office. */
export const ruleSchema = z.object({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  when: z.object({
    deviceId: z.string(),
    capability: z.string(),
    operator: z.enum(['lt', 'gt', 'eq', 'ne']),
    value: scalar,
    forMinutes: z.number(),
  }),
  between: z.object({ from: z.string(), to: z.string() }).nullable(),
  cooldownMinutes: z.number(),
  message: z.string().nullable(),
  pump: z.union([z.object({ on: z.literal(true), durationMin: z.number() }), z.object({ on: z.literal(false) })]).nullable(),
});

export const journalSchema = z.object({
  entries: z.array(
    z.object({
      id: z.number(),
      ts: z.string(),
      type: z.string(),
      deviceId: z.string().nullable(),
      deviceName: z.string().nullable(),
      message: z.string(),
    }),
  ),
  types: z.array(z.string()),
});

export const liveMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('device.state'), deviceId: z.string(), state: z.record(z.string(), stateValue), ts: z.string() }),
  z.object({ type: z.literal('device.status'), deviceId: z.string(), online: z.boolean(), battery: z.number().nullable(), lastSeen: z.string() }),
  z.object({ type: z.literal('device.added') }),
  z.object({ type: z.literal('alert'), alert: alertSchema }),
]);

export type User = z.infer<typeof userSchema>;
export type Account = z.infer<typeof accountSchema>;
export type Capability = z.infer<typeof capabilitySchema>;
export type Device = z.infer<typeof deviceSchema>;
export type StateValue = z.infer<typeof stateValue>;
export type Terminal = z.infer<typeof terminalSchema>;
export type Alert = z.infer<typeof alertSchema>;
export type BuiltinRule = z.infer<typeof builtinRuleSchema>;
export type Rule = z.infer<typeof ruleSchema>;
export type JournalEntry = z.infer<typeof journalSchema>['entries'][number];
export type LiveMessage = z.infer<typeof liveMessageSchema>;
