// Base SQLite : un seul fichier, requêtes SQL paramétrées uniquement (jamais de concaténation).
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

import Database from 'better-sqlite3';

const path = process.env.DATABASE_PATH || 'data/goutte.db';
if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });

export const db = new Database(path);
db.pragma('journal_mode = WAL'); // lectures pendant les écritures
db.pragma('foreign_keys = ON');

// Migrations : chaque entrée est appliquée une seule fois, dans l'ordre (numéro dans PRAGMA user_version).
// Pour faire évoluer le schéma, on AJOUTE une entrée à la fin, on ne modifie jamais les précédentes.
const migrations = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  -- Jetons JWT révoqués par /auth/logout, jusqu'à leur expiration.
  CREATE TABLE revoked_tokens (jti TEXT PRIMARY KEY, expires_at TEXT NOT NULL);
  CREATE TABLE push_tokens (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE terminals (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    key_hash TEXT NOT NULL,              -- sha256 de TERMINAL_KEY, jamais la clé elle-même
    claim_code_hash TEXT NOT NULL UNIQUE, -- sha256 du code GAG-XXXX-XXXX
    owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    online INTEGER NOT NULL DEFAULT 0,
    last_heartbeat TEXT,
    pending_events INTEGER NOT NULL DEFAULT 0,
    z2m_online INTEGER,
    created_at TEXT NOT NULL
  );
  CREATE TABLE devices (
    id TEXT PRIMARY KEY,
    terminal_id TEXT NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
    ieee TEXT NOT NULL,
    name TEXT NOT NULL,
    model TEXT NOT NULL,
    vendor TEXT,
    description TEXT,
    capabilities TEXT NOT NULL,          -- JSON Capability[]
    state TEXT NOT NULL DEFAULT '{}',    -- JSON dernière valeur par capacité
    last_seen TEXT NOT NULL,
    state_ts TEXT,                       -- date de la mesure la plus récente (null = aucune)
    created_at TEXT NOT NULL,
    UNIQUE (terminal_id, ieee)
  );
  -- Une ligne par valeur reçue. La clé primaire rend le rejeu d'un lot idempotent.
  CREATE TABLE measurements (
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    capability TEXT NOT NULL,
    ts TEXT NOT NULL,
    value,                               -- nombre ou texte (ex. 'ON'), sans conversion
    PRIMARY KEY (device_id, capability, ts)
  ) WITHOUT ROWID;
  CREATE INDEX measurements_ts ON measurements(ts);
  CREATE TABLE rules (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    enabled INTEGER NOT NULL,
    params TEXT NOT NULL                 -- JSON : seuils modifiables sans redéployer
  );
  CREATE TABLE waterings (
    id TEXT PRIMARY KEY,
    terminal_id TEXT NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('auto', 'manual')),
    started_at TEXT NOT NULL,
    planned_stop_at TEXT,
    ended_at TEXT,
    duration_min REAL,
    water_liters REAL
  );
  CREATE TABLE alerts (
    id TEXT PRIMARY KEY,
    terminal_id TEXT REFERENCES terminals(id) ON DELETE CASCADE,
    rule_id TEXT,
    kind TEXT NOT NULL CHECK (kind IN ('info', 'success', 'warning')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE journal (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    type TEXT NOT NULL,
    terminal_id TEXT,
    message TEXT NOT NULL
  );
  INSERT INTO rules (id, name, description, enabled, params) VALUES
    ('smart_watering', 'Arrosage intelligent', 'Sol sous 30 % et pas de pluie prévue sous 12 h : arrosage de 10 min.', 1,
      '{"moistureBelow":30,"stopAbove":45,"durationMin":10,"minHoursBetween":24,"rainMm":1}'),
    ('pump_safety', 'Sécurité de la pompe', 'Coupe la pompe et prévient si elle tourne à sec.', 1,
      '{"minPowerW":2,"seconds":30}'),
    ('frost_alert', 'Alerte gel', 'Prévient si le sol descend sous 2 °C.', 0,
      '{"temperatureBelow":2}');
  `,
  // Disponibilité de chaque appareil (Zigbee2MQTT) ; l'alerte gel accepte aussi la température de l'air.
  `
  ALTER TABLE devices ADD COLUMN available INTEGER NOT NULL DEFAULT 1;
  UPDATE rules SET description = 'Prévient si la température du sol (ou de l’air sans sonde de température) descend sous 2 °C.'
    WHERE id = 'frost_alert';
  `,
  // Vrai matériel : une sonde hors de terre indique un sol sec. L'arrosage automatique doit être activé volontairement.
  `UPDATE rules SET enabled = 0 WHERE id = 'smart_watering';`,
  // Alertes réglables, appareils désactivables, état des alertes (anti-répétition, survit à un redémarrage).
  `
  ALTER TABLE devices ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE rules ADD COLUMN category TEXT NOT NULL DEFAULT 'watering' CHECK (category IN ('watering', 'alert'));
  UPDATE rules SET enabled = 1, category = 'alert', name = 'Risque de gel' WHERE id = 'frost_alert';
  INSERT INTO rules (id, name, description, enabled, params, category) VALUES
    ('heat_alert', 'Forte chaleur', '', 1, '{"above":35,"minutes":10}', 'alert'),
    ('humid_alert', 'Air trop humide', '', 1, '{"above":85,"minutes":360}', 'alert'),
    ('dry_air_alert', 'Air très sec', '', 1, '{"below":30,"minutes":120}', 'alert'),
    ('soil_dry_alert', 'Sol trop sec', '', 1, '{"below":30,"minutes":30}', 'alert'),
    ('watering_done_alert', 'Arrosage terminé', 'Durée et eau estimée, après chaque arrosage.', 1, '{}', 'alert'),
    ('rain_postponed_alert', 'Arrosage reporté', 'Quand la pluie prévue fait attendre l’arrosage automatique.', 1, '{}', 'alert'),
    ('battery_alert', 'Pile faible', '', 1, '{"below":20}', 'alert'),
    ('device_offline_alert', 'Capteur déconnecté', '', 1, '{"minutes":1}', 'alert'),
    ('terminal_offline_alert', 'Raspberry hors ligne', '', 1, '{"minutes":5}', 'alert'),
    ('recovery_alert', 'Retour à la normale', 'Prévient quand un problème déjà signalé est résolu.', 1, '{}', 'alert');
  CREATE TABLE alert_states (
    terminal_id TEXT NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    since TEXT,                          -- début de la condition en cours
    raised_at TEXT,                      -- dernière alerte envoyée
    open INTEGER NOT NULL,               -- 1 = signalée et pas encore résolue
    PRIMARY KEY (terminal_id, key)
  ) WITHOUT ROWID;
  `,
  // Back-office : nom et lieu choisis, règles « si … alors … », journal par appareil, sessions révocables.
  `
  ALTER TABLE devices ADD COLUMN custom_name TEXT; -- gardé à chaque synchronisation (name vient de Zigbee2MQTT)
  ALTER TABLE devices ADD COLUMN zone TEXT;
  ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0; -- augmente = anciennes sessions refusées
  ALTER TABLE journal ADD COLUMN device_id TEXT;
  CREATE INDEX journal_ts ON journal(ts);
  CREATE TABLE custom_rules (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    definition TEXT NOT NULL,            -- JSON, validé par rules/custom.ts à l'écriture et à la lecture
    created_at TEXT NOT NULL
  );
  `,
  // Position du jardin pour la météo, arrondie à environ 1 km. Jamais renvoyée par l'API.
  `
  ALTER TABLE terminals ADD COLUMN lat REAL;
  ALTER TABLE terminals ADD COLUMN lon REAL;
  `,
];

const version = db.pragma('user_version', { simple: true }) as number;
for (let i = version; i < migrations.length; i++) {
  db.transaction(() => {
    db.exec(migrations[i]!);
    db.pragma(`user_version = ${i + 1}`);
  })();
}

export const now = () => new Date().toISOString();

/** Journal des événements (affiché dans le back-office). Jamais de secret dedans. */
export function journal(type: string, message: string, terminalId: string | null = null, deviceId: string | null = null) {
  db.prepare('INSERT INTO journal (ts, type, terminal_id, device_id, message) VALUES (?, ?, ?, ?, ?)').run(now(), type, terminalId, deviceId, message);
}
