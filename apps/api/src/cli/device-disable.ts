// npm run device:disable                              → liste les appareils
// npm run device:disable -- --ieee 0x1234             → désactive : invisible dans l'app, mesures non enregistrées
// npm run device:disable -- --ieee 0x1234 --enable    → réactive
import { parseArgs } from 'node:util';

import { db, journal } from '../db.ts';

const { values } = parseArgs({ options: { ieee: { type: 'string' }, enable: { type: 'boolean', default: false } } });

if (values.ieee) {
  const { changes } = db.prepare('UPDATE devices SET disabled = ? WHERE ieee = ?').run(Number(!values.enable), values.ieee);
  if (!changes) {
    console.error(`Aucun appareil avec l'adresse ${values.ieee}.`);
    process.exit(1);
  }
  journal(values.enable ? 'device.enabled' : 'device.disabled', `Appareil ${values.ieee} ${values.enable ? 'réactivé' : 'désactivé'}`);
}
for (const d of db.prepare('SELECT ieee, name, model, disabled FROM devices').all() as { ieee: string; name: string; model: string; disabled: number }[]) {
  console.log(`${d.disabled ? 'désactivé' : 'actif    '}  ${d.ieee}  ${d.model}  ${d.name}`);
}
