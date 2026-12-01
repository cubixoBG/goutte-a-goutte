// Authentification : mots de passe (scrypt), jetons JWT des utilisateurs, clés des terminaux.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

import type { FastifyInstance, FastifyRequest } from 'fastify';

import { db } from './db.ts';
import type { Role } from './schemas.ts';

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

export type AuthUser = { id: string; email: string; name: string; role: Role; jti: string; exp: number };

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; jti: string; v: number };
    user: AuthUser;
  }
}
declare module 'fastify' {
  interface FastifyRequest {
    terminalId: string;
  }
}

/** Erreur HTTP : le message public est volontairement générique (voir le gestionnaire d'erreurs). */
export function httpError(statusCode: number, publicMessage?: string) {
  return Object.assign(new Error(publicMessage ?? `HTTP ${statusCode}`), { statusCode, publicMessage });
}

// --- Mots de passe ---

/** Format stocké : scrypt$<sel hex>$<hash hex>. Le sel aléatoire empêche les tables précalculées. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, saltHex, hashHex] = stored.split('$');
  if (algo !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected); // temps constant : ne révèle pas où ça diffère
}

// Hash factice pour un email inconnu : la réponse prend le même temps, on ne devine pas les comptes existants.
export const DUMMY_HASH = await hashPassword(randomBytes(16).toString('hex'));

// --- Utilisateurs (JWT) ---

type UserRow = { id: string; email: string; name: string; role: Role; token_version: number };

export function userFromToken(app: FastifyInstance, token: string): AuthUser | null {
  let payload: { sub: string; jti: string; exp: number; v?: number };
  try {
    payload = app.jwt.verify(token);
  } catch {
    return null;
  }
  if (db.prepare('SELECT 1 FROM revoked_tokens WHERE jti = ?').get(payload.jti)) return null;
  // Relu en base à chaque requête : un compte supprimé ou un rôle modifié s'applique tout de suite.
  const user = db.prepare('SELECT id, email, name, role, token_version FROM users WHERE id = ?').get(payload.sub) as UserRow | undefined;
  // Mot de passe changé depuis : session refusée. (Jeton sans version = émis avant cette vérification.)
  if (!user || user.token_version !== (payload.v ?? 0)) return null;
  const { id, email, name, role } = user;
  return { id, email, name, role, jti: payload.jti, exp: payload.exp };
}

/** preHandler des routes utilisateur : `Authorization: Bearer <jwt>`. */
export function authenticate(app: FastifyInstance) {
  return async (request: FastifyRequest) => {
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    const user = scheme === 'Bearer' && token ? userFromToken(app, token) : null;
    if (!user) throw httpError(401);
    request.user = user;
  };
}

export async function requireAdmin(request: FastifyRequest) {
  if (request.user.role !== 'admin') throw httpError(403);
}

/** Un utilisateur voit un terminal s'il en est propriétaire, ou s'il est admin. */
export function canSeeTerminal(user: { id: string; role: Role }, terminalId: string): boolean {
  if (user.role === 'admin') return Boolean(db.prepare('SELECT 1 FROM terminals WHERE id = ?').get(terminalId));
  return Boolean(db.prepare('SELECT 1 FROM terminals WHERE id = ? AND owner_id = ?').get(terminalId, user.id));
}

// --- Terminaux (clé par terminal) ---

export const sha256 = (value: string) => createHash('sha256').update(value).digest();

/** Vérifie identifiant + clé. Comparaison en temps constant, même si le terminal n'existe pas. */
export function verifyTerminalKey(terminalId: string, key: string): boolean {
  const row = db.prepare('SELECT key_hash FROM terminals WHERE id = ?').get(terminalId) as { key_hash: string } | undefined;
  const expected = row ? Buffer.from(row.key_hash, 'hex') : sha256('terminal-inconnu');
  return timingSafeEqual(sha256(key), expected) && Boolean(row);
}

/** preHandler des routes /terminal/* : `Authorization: Terminal <TERMINAL_ID>:<TERMINAL_KEY>`. */
export async function authenticateTerminal(request: FastifyRequest) {
  const match = /^Terminal ([^:\s]{1,100}):(\S{1,200})$/.exec(request.headers.authorization ?? '');
  if (!match || !verifyTerminalKey(match[1]!, match[2]!)) throw httpError(401);
  request.terminalId = match[1]!;
}
