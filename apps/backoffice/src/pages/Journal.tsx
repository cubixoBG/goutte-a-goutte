// Journal des événements, filtrable par type, capteur et période.
import { useCallback, useState } from 'react';

import { api } from '../api';
import { dateTime, journalLabel } from '../format';
import type { JournalEntry } from '../schemas';
import { errorText, Field, Loaded, useLoad } from '../ui';

const PAGE = 50;
const EMPTY = { type: '', deviceId: '', from: '', to: '' };
/** Heure locale du champ → date complète ; la minute de fin est comprise. */
const toIso = (local: string, endOfMinute = false) => (local ? new Date(Date.parse(local) + (endOfMinute ? 59_999 : 0)).toISOString() : '');

export function Journal() {
  const [filters, setFilters] = useState(EMPTY);
  const set = (name: keyof typeof EMPTY) => (e: { target: { value: string } }) => setFilters((f) => ({ ...f, [name]: e.target.value }));
  const devices = useLoad(api.devices);
  const first = useLoad(
    useCallback(
      () => api.journal({ type: filters.type, deviceId: filters.deviceId, from: toIso(filters.from), to: toIso(filters.to, true) }),
      [filters],
    ),
  );

  return (
    <>
      <form className="card filters" onSubmit={(e) => e.preventDefault()} aria-label="Filtres du journal">
        <Field label="Type">
          {(id) => (
            <select id={id} value={filters.type} onChange={set('type')}>
              <option value="">Tous</option>
              {first.data?.types.map((t) => (
                <option key={t} value={t}>
                  {journalLabel(t)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Capteur">
          {(id) => (
            <select id={id} value={filters.deviceId} onChange={set('deviceId')}>
              <option value="">Tous</option>
              {devices.data?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Du">{(id) => <input id={id} type="datetime-local" value={filters.from} onChange={set('from')} />}</Field>
        <Field label="Au">{(id) => <input id={id} type="datetime-local" value={filters.to} onChange={set('to')} />}</Field>
        <div className="actions">
          <button type="button" className="btn" onClick={() => setFilters(EMPTY)}>
            Effacer
          </button>
          <button type="button" className="btn" onClick={first.reload}>
            Actualiser
          </button>
        </div>
      </form>
      {devices.error && <p className="notice error">{devices.error}</p>}
      <Loaded query={first}>
        {({ entries }) => <Entries key={`${JSON.stringify(filters)}-${entries[0]?.id}`} first={entries} filters={filters} />}
      </Loaded>
    </>
  );
}

function Entries({ first, filters }: { first: JournalEntry[]; filters: typeof EMPTY }) {
  const [older, setOlder] = useState<JournalEntry[]>([]);
  const [done, setDone] = useState(first.length < PAGE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const entries = [...first, ...older];

  const more = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.journal({
        type: filters.type,
        deviceId: filters.deviceId,
        from: toIso(filters.from),
        to: toIso(filters.to, true),
        before: entries.at(-1)!.id,
      });
      setOlder((list) => [...list, ...next.entries]);
      setDone(next.entries.length < PAGE);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (entries.length === 0) return <p>Aucun événement ne correspond à ces filtres.</p>;
  return (
    <>
      <div className="card table">
        <table>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Type</th>
              <th scope="col">Capteur</th>
              <th scope="col">Événement</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <td data-label="Date">
                  <time dateTime={e.ts}>{dateTime(e.ts)}</time>
                </td>
                <td data-label="Type">{journalLabel(e.type)}</td>
                <td data-label="Capteur">{e.deviceName ?? '–'}</td>
                <td data-label="Événement">{e.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {!done && (
        <button type="button" className="btn" onClick={more} disabled={busy}>
          {busy ? 'Chargement…' : 'Afficher plus'}
        </button>
      )}
    </>
  );
}
