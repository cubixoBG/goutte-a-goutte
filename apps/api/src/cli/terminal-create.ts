// npm run terminal:create -- --name "Terminal du jardin"
// Crée un terminal et affiche UNE SEULE FOIS sa clé et son code d'association (seuls leurs hash sont gardés).
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';

import { sha256 } from '../auth.ts';
import { db, journal, now } from '../db.ts';

// Sans I, L, O, 0, 1 : impossibles à confondre en recopiant le code inscrit sous le boîtier.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const part = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

const { values } = parseArgs({ options: { name: { type: 'string' } } });
const name = values.name?.trim();
if (!name || name.length > 40) {
  console.error('Usage : npm run terminal:create -- --name "Terminal du jardin"  (1 à 40 caractères)');
  process.exit(1);
}

const id = randomUUID();
const key = randomBytes(32).toString('base64url'); // 256 bits : impossible à deviner
let code = '';
// Code unique : on retire au sort en cas de collision (rarissime).
do code = `GAG-${part()}-${part()}`;
while (db.prepare('SELECT 1 FROM terminals WHERE claim_code_hash = ?').get(sha256(code).toString('hex')));

db.prepare('INSERT INTO terminals (id, name, key_hash, claim_code_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(
  id,
  name,
  sha256(key).toString('hex'),
  sha256(code).toString('hex'),
  now(),
);
journal('terminal.created', `Terminal créé : ${name}`, id);

console.log(`
Terminal créé. Ces valeurs ne seront PLUS JAMAIS affichées : notez-les maintenant.

  À mettre dans le .env de la passerelle (Raspberry Pi) :
    TERMINAL_ID=${id}
    TERMINAL_KEY=${key}

  Code d'association (à inscrire sous le boîtier, saisi dans l'app) :
    ${code}
`);
