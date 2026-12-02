// Règles « si … alors … » créées dans le back-office : format et condition. Fonctions PURES, comme les autres règles.
import { z } from 'zod';

import { MAX_PUMP_MIN } from './engine.ts';

/** Allumer la pompe en boucle sur une réserve vide l'abîmerait : au moins 1 h entre deux allumages par une même règle. */
export const MIN_PUMP_COOLDOWN = 60;

const id = z.string().min(1).max(100);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const customRuleBody = z
  .strictObject({
    name: z.string().trim().min(1).max(60),
    enabled: z.boolean(),
    /** SI */
    when: z.strictObject({
      deviceId: id,
      capability: z.string().min(1).max(64),
      operator: z.enum(['lt', 'gt', 'eq', 'ne']),
      value: z.union([z.number(), z.boolean(), z.string().max(64)]),
      forMinutes: z.number().int().min(0).max(1440), // durée pendant laquelle la condition doit rester vraie
    }),
    /** Plage horaire (heure de Paris), qui peut passer minuit ; null = tout le temps */
    between: z
      .strictObject({ from: time, to: time })
      .refine((b) => b.from !== b.to)
      .nullable(),
    cooldownMinutes: z.number().int().min(1).max(1440),
    /** ALORS : notification et/ou pompe */
    message: z.string().trim().min(1).max(200).nullable(),
    pump: z
      .discriminatedUnion('on', [
        z.strictObject({ on: z.literal(true), durationMin: z.number().int().min(1).max(MAX_PUMP_MIN) }),
        z.strictObject({ on: z.literal(false) }),
      ])
      .nullable(),
  })
  .refine((r) => r.message !== null || r.pump !== null)
  .refine((r) => !r.pump?.on || r.cooldownMinutes >= MIN_PUMP_COOLDOWN);
export type CustomRule = z.infer<typeof customRuleBody>;

const parisTime = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Paris' });

function inWindow({ from, to }: { from: string; to: string }, now: Date) {
  const current = parisTime.format(now);
  return from < to ? current >= from && current < to : current >= from || current < to; // ex. 22:00 → 06:00
}

/** La condition est-elle vraie ? null = valeur inconnue : la règle ne conclut rien. */
export function matches(rule: Pick<CustomRule, 'when' | 'between'>, value: unknown, now: Date): boolean | null {
  if (rule.between && !inWindow(rule.between, now)) return false;
  if (value === undefined || value === null) return null;
  const { operator, value: expected } = rule.when;
  if (operator === 'eq') return value === expected;
  if (operator === 'ne') return value !== expected;
  if (typeof value !== 'number' || typeof expected !== 'number') return null;
  return operator === 'lt' ? value < expected : value > expected;
}
