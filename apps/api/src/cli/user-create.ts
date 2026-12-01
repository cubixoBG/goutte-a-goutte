// npm run user:create -- --email vous@exemple.fr --name "Jardinier" --role user
// Le mot de passe est demandé en saisie masquée (ou lu dans USER_PASSWORD pour un script),
// jamais en argument : il finirait dans l'historique du terminal.
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';

import { z } from 'zod';

import { hashPassword } from '../auth.ts';
import { db, journal, now } from '../db.ts';
import { MIN_PASSWORD } from '../schemas.ts';

async function askHidden(question: string): Promise<string> {
  // Masque la saisie : readline recopie les touches dans une sortie qui n'affiche rien.
  const hidden = new Writable({ write: (_chunk, _encoding, done) => done() });
  const rl = createInterface({ input: process.stdin, output: hidden, terminal: true });
  process.stdout.write(question);
  const answer = await rl.question('');
  rl.close();
  process.stdout.write('\n');
  return answer;
}

const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' }, role: { type: 'string', default: 'user' } } });
const input = z
  .object({ email: z.email().max(254), name: z.string().trim().min(1).max(60), role: z.enum(['admin', 'user']) })
  .safeParse(values);
if (!input.success) {
  console.error('Usage : npm run user:create -- --email vous@exemple.fr --name "Jardinier" --role admin|user');
  process.exit(1);
}
const { email, name, role } = input.data;
if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
  console.error('Un compte existe déjà avec cet email.');
  process.exit(1);
}

let password = process.env.USER_PASSWORD;
if (!password) {
  password = await askHidden('Mot de passe : ');
  if (password !== (await askHidden('Confirmez le mot de passe : '))) {
    console.error('Les deux mots de passe ne correspondent pas.');
    process.exit(1);
  }
}
if (password.length < MIN_PASSWORD) {
  console.error(`Mot de passe trop court (${MIN_PASSWORD} caractères minimum).`);
  process.exit(1);
}

const id = randomUUID();
db.prepare('INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
  id,
  email.toLowerCase(),
  name,
  role,
  await hashPassword(password),
  now(),
);
journal('user.created', `Compte ${role} créé : ${id}`);
console.log(`Compte ${role} créé pour ${email}.`);
