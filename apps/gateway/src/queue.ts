// File locale persistante (une ligne JSON par événement) : survit à une coupure réseau
// comme à un redémarrage du Pi. Les événements ne sont retirés qu'après un envoi réussi.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { HttpError } from './api.js';
import type { GatewayEvent } from './normalize.js';
import { log } from './log.js';

export class EventQueue {
  private events: GatewayEvent[] = [];

  constructor(
    private readonly path: string,
    private readonly maxSize = 50_000,
  ) {
    mkdirSync(dirname(path), { recursive: true });
    if (!existsSync(path)) return;
    let corrupted = 0;
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try {
        this.events.push(JSON.parse(line) as GatewayEvent);
      } catch {
        corrupted++; // ex. dernière ligne tronquée par une coupure de courant
      }
    }
    if (corrupted > 0) log(`File : ${corrupted} ligne(s) illisible(s) ignorée(s)`);
    if (this.events.length > 0) log(`File : ${this.events.length} événement(s) en attente relus depuis ${path}`);
  }

  get size(): number {
    return this.events.length;
  }

  push(event: GatewayEvent): void {
    this.events.push(event);
    if (this.events.length > this.maxSize) {
      const dropped = this.events.length - this.maxSize;
      this.events.splice(0, dropped);
      log(`File pleine (${this.maxSize}) : ${dropped} événement(s) le(s) plus ancien(s) supprimé(s)`);
      this.rewrite();
    } else {
      appendFileSync(this.path, JSON.stringify(event) + '\n');
    }
  }

  peek(count: number): GatewayEvent[] {
    return this.events.slice(0, count);
  }

  /** À appeler uniquement après une réponse 2xx de l'API. */
  remove(count: number): void {
    this.events.splice(0, count);
    this.rewrite();
  }

  // shortcut: réécrit tout le fichier à chaque retrait ; suffisant pour quelques milliers d'événements,
  // passer à SQLite si la file doit régulièrement contenir des dizaines de milliers de lignes.
  private rewrite(): void {
    const tmp = this.path + '.tmp';
    writeFileSync(tmp, this.events.map((e) => JSON.stringify(e) + '\n').join(''));
    renameSync(tmp, this.path); // renommage atomique : jamais de fichier à moitié écrit
  }
}

// Statuts où l'API refuse le lot lui-même : le renvoyer ne servirait à rien et bloquerait la file.
const REJECTED_STATUSES = [400, 413, 422];

/**
 * Envoie la file par lots jusqu'à la vider. Si un envoi échoue (réseau, 5xx, 401, 429…),
 * l'erreur remonte et le lot reste dans la file pour être renvoyé plus tard.
 * Un lot refusé définitivement par l'API est écarté et signalé via `onRejected`.
 */
export async function flushQueue(
  queue: EventQueue,
  send: (events: GatewayEvent[]) => Promise<void>,
  batchSize = 50,
  onRejected: (count: number, err: HttpError) => void = () => {},
): Promise<number> {
  let sent = 0;
  while (queue.size > 0) {
    const batch = queue.peek(batchSize);
    try {
      await send(batch);
      sent += batch.length;
    } catch (err) {
      if (!(err instanceof HttpError && REJECTED_STATUSES.includes(err.status))) throw err;
      onRejected(batch.length, err);
    }
    queue.remove(batch.length);
  }
  return sent;
}
