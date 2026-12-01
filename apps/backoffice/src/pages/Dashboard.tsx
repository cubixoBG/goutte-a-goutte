// Tableau de bord : état général, mesures en direct, courbe par capteur et dernières alertes.
import { useCallback, useState } from 'react';

import { api } from '../api';
import { capabilityLabel, dateTime, deviceValue, formatValue, mainReading, readings, relativeTime } from '../format';
import type { Capability, Device } from '../schemas';
import { Field, Loaded, Status, useLive, useLoad, useMinute } from '../ui';

const loadAll = async () => {
  const [devices, terminals, alerts] = await Promise.all([api.devices(), api.terminals(), api.alerts()]);
  return { devices: devices.filter((d) => !d.disabled), terminals, alerts };
};

export function Dashboard() {
  const query = useLoad(loadAll);
  const { setData, reload } = query;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useMinute();

  useLive((event) => {
    switch (event.type) {
      case 'device.state':
        return setData((d) => d && { ...d, devices: d.devices.map((x) => (x.id === event.deviceId ? { ...x, state: { ...x.state, ...event.state }, lastSeen: event.ts } : x)) });
      case 'alert':
        return setData((d) => d && { ...d, alerts: [event.alert, ...d.alerts.filter((a) => a.id !== event.alert.id)].slice(0, 8) });
      default:
        // Appareil ajouté, changement de statut (le Raspberry a pu changer aussi) ou reconnexion.
        void reload();
    }
  });

  return (
    <Loaded query={query}>
      {({ devices, terminals, alerts }) => {
        const selected = devices.find((d) => d.id === selectedId) ?? devices[0];
        const online = (list: { online: boolean }[]) => `${list.filter((x) => x.online).length} / ${list.length}`;
        return (
          <>
            <dl className="stats">
              <div className="card">
                <dt>Raspberry en ligne</dt>
                <dd>{online(terminals)}</dd>
              </div>
              <div className="card">
                <dt>Appareils en ligne</dt>
                <dd>{online(devices)}</dd>
              </div>
              <div className="card">
                <dt>Mesures en attente sur les Raspberry</dt>
                <dd>{terminals.reduce((sum, t) => sum + t.pendingEvents, 0)}</dd>
              </div>
            </dl>

            <section aria-labelledby="direct">
              <h2 id="direct">En direct</h2>
              {devices.length === 0 && <p>Aucun appareil. Ouvrez l’appairage dans la page Parc.</p>}
              <div className="grid">
                {devices.map((device) => (
                  <DeviceCard key={device.id} device={device} selected={device.id === selected?.id} onSelect={() => setSelectedId(device.id)} />
                ))}
              </div>
            </section>

            {selected && <History key={selected.id} device={selected} />}

            <section aria-labelledby="alertes">
              <h2 id="alertes">Dernières alertes</h2>
              {alerts.length === 0 && <p>Aucune alerte.</p>}
              <ul className="rows">
                {alerts.map((a) => (
                  <li key={a.id} className={`card alert ${a.kind}`}>
                    <div>
                      <b>{a.title}</b>
                      <p>{a.message}</p>
                    </div>
                    <time dateTime={a.createdAt}>{dateTime(a.createdAt)}</time>
                  </li>
                ))}
              </ul>
            </section>
          </>
        );
      }}
    </Loaded>
  );
}

function DeviceCard({ device, selected, onSelect }: { device: Device; selected: boolean; onSelect: () => void }) {
  const main = mainReading(device);
  const others = readings(device)
    .filter((c) => c.name !== main?.name && c.name !== 'linkquality')
    .slice(0, 3);
  return (
    <button type="button" className="card device" aria-pressed={selected} onClick={onSelect}>
      <span className="spread">
        <b>{device.name}</b>
        <Status online={device.online} />
      </span>
      {device.zone && <small>{device.zone}</small>}
      {main && (
        <span className="value">
          {deviceValue(device, main)} <small>{capabilityLabel(main.name)}</small>
        </span>
      )}
      {others.map((c) => (
        <span key={c.name} className="spread">
          <span>{capabilityLabel(c.name)}</span>
          <span>{deviceValue(device, c)}</span>
        </span>
      ))}
      <small>Dernier message {relativeTime(device.lastSeen)}</small>
    </button>
  );
}

function History({ device }: { device: Device }) {
  const caps = readings(device).filter((c) => c.type === 'numeric' || c.type === 'binary');
  const [name, setName] = useState(mainReading(device)?.name ?? '');
  const [period, setPeriod] = useState<'24h' | '7d'>('24h');
  const cap = caps.find((c) => c.name === name) ?? caps[0];
  if (!cap) return null;
  return (
    <section className="card" aria-labelledby="historique">
      <h2 id="historique">Historique : {device.name}</h2>
      <div className="filters">
        <Field label="Mesure">
          {(id) => (
            <select id={id} value={cap.name} onChange={(e) => setName(e.target.value)}>
              {caps.map((c) => (
                <option key={c.name} value={c.name}>
                  {capabilityLabel(c.name)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Période">
          {(id) => (
            <select id={id} value={period} onChange={(e) => setPeriod(e.target.value as '24h' | '7d')}>
              <option value="24h">24 heures</option>
              <option value="7d">7 jours</option>
            </select>
          )}
        </Field>
      </div>
      <Curve key={`${cap.name}-${period}`} deviceId={device.id} cap={cap} period={period} />
    </section>
  );
}

function Curve({ deviceId, cap, period }: { deviceId: string; cap: Capability; period: '24h' | '7d' }) {
  const { name } = cap;
  const query = useLoad(useCallback(() => api.history(deviceId, name, period), [deviceId, name, period]));
  useLive((event) => {
    if (event.type === 'resync' || (event.type === 'device.state' && event.deviceId === deviceId && name in event.state)) void query.reload();
  });
  return (
    <Loaded query={query}>
      {(points) => (points.length < 2 ? <p>Pas encore assez de mesures sur cette période.</p> : <Chart points={points} cap={cap} period={period} />)}
    </Loaded>
  );
}

const W = 800;
const H = 220;

function Chart({ points, cap, period }: { points: { ts: string; value: number }[]; cap: Capability; period: '24h' | '7d' }) {
  const binary = cap.type === 'binary';
  // Binaire : l'API renvoie, pour chaque tranche, la moyenne des états reçus (0 = inactif, 1 = actif).
  const format = (v: number) => (binary ? `${Math.round(v * 100)} %` : formatValue(cap, v));
  const values = points.map((p) => p.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const bottom = binary ? 0 : low === high ? low - 1 : low;
  const top = binary ? 1 : low === high ? high + 1 : high;
  const duration = period === '24h' ? 86_400_000 : 7 * 86_400_000;
  const end = Date.now();
  const x = (ts: string) => Math.min(W, Math.max(0, ((Date.parse(ts) - (end - duration)) / duration) * W));
  const y = (v: number) => H - ((v - bottom) / (top - bottom)) * H;
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.ts).toFixed(1)} ${y(p.value).toFixed(1)}`).join('');
  const label = `${capabilityLabel(cap.name)} sur ${period === '24h' ? '24 heures' : '7 jours'} : de ${format(low)} à ${format(high)}`;
  const axis = (fraction: number) =>
    new Date(end - duration * (1 - fraction)).toLocaleString('fr-FR', period === '24h' ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit' });

  return (
    <figure className="chart">
      <div className="chart-box">
        <div className="chart-y" aria-hidden="true">
          <span>{format(top)}</span>
          <span>{format(bottom)}</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
          <path className="chart-grid" d={`M0 0H${W}M0 ${H / 2}H${W}M0 ${H}H${W}`} />
          <path className="chart-line" d={line} />
        </svg>
      </div>
      <div className="chart-x" aria-hidden="true">
        <span>{axis(0)}</span>
        <span>{axis(0.5)}</span>
        <span>{axis(1)}</span>
      </div>
      <figcaption>
        {label}.{binary && ' La courbe montre la moyenne des états reçus (100 % = allumé, ouvert ou détecté), pas une durée.'}
      </figcaption>
    </figure>
  );
}
