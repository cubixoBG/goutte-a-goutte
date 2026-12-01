// Parc : Raspberry (droits d'accès, appairage) et appareils (nom, lieu, activation).
import { useEffect, useState } from 'react';

import { api } from '../api';
import { capabilityLabel, isPump, readings, relativeTime } from '../format';
import type { Account, Device, Terminal } from '../schemas';
import { errorText, Field, FormDialog, Loaded, Status, Switch, useLive, useLoad, useMinute } from '../ui';

const JOIN_SECONDS = 120;
const loadAll = async () => {
  const [devices, terminals, users] = await Promise.all([api.devices(), api.terminals(), api.users()]);
  return { devices, terminals, users };
};

export function Fleet() {
  const query = useLoad(loadAll);
  const { reload } = query;
  const [editing, setEditing] = useState<{ device?: Device; terminal?: Terminal } | null>(null);
  useMinute();
  useLive((event) => {
    // Un appareil appairé apparaît tout seul, avec ses mesures, sans code propre à son modèle.
    if (event.type !== 'alert' && event.type !== 'device.state') void reload();
  });

  return (
    <Loaded query={query}>
      {({ devices, terminals, users }) => (
        <>
          <section aria-labelledby="terminaux">
            <h2 id="terminaux">Raspberry</h2>
            {terminals.length === 0 && <p>Aucun Raspberry. Créez-en un avec « npm run terminal:create » dans apps/api.</p>}
            <ul className="rows">
              {terminals.map((t) => (
                <li key={t.id} className="card row">
                  <div className="grow">
                    <span className="title">
                      <b>{t.name}</b> <Status online={t.online} />
                    </span>
                    <small>
                      Dernier signal {relativeTime(t.lastHeartbeat)} · {t.deviceCount} appareil{t.deviceCount > 1 && 's'} actif{t.deviceCount > 1 && 's'} ·{' '}
                      {t.pendingEvents} mesure{t.pendingEvents > 1 && 's'} en attente
                    </small>
                    <small>Accès : {users.find((u) => u.id === t.ownerId)?.name ?? 'administrateurs seulement'}</small>
                  </div>
                  <div className="actions">
                    <PermitJoin terminal={t} />
                    <button type="button" className="btn" onClick={() => setEditing({ terminal: t })} aria-label={`Modifier ${t.name}`}>
                      Modifier
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="appareils">
            <h2 id="appareils">Appareils</h2>
            {devices.length === 0 && <p>Aucun appareil. Ouvrez l’appairage, puis mettez le capteur en mode appairage.</p>}
            <ul className="rows">
              {devices.map((d) => (
                <li key={d.id} className="card row">
                  <div className="grow">
                    <span className="title">
                      <b>{d.name}</b> <Status online={d.online} disabled={d.disabled} />
                    </span>
                    <small>
                      {d.zone ?? 'Lieu non renseigné'} · {d.battery === null ? 'Batterie : non indiquée' : `Batterie : ${d.battery} %`} · Dernier message{' '}
                      {relativeTime(d.lastSeen)}
                    </small>
                    <small>
                      {d.model} · {d.ieee}
                    </small>
                    <ul className="tags" aria-label="Mesures">
                      {readings(d).map((c) => (
                        <li key={c.name}>{capabilityLabel(c.name)}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="actions">
                    {isPump(d) ? (
                      <small>Toujours active (sécurité de la pompe)</small>
                    ) : (
                      <Switch label={`Activer ${d.name}`} checked={!d.disabled} onChange={(on) => api.updateDevice(d.id, { disabled: !on }).then(reload)} />
                    )}
                    <button type="button" className="btn" onClick={() => setEditing({ device: d })} aria-label={`Modifier ${d.name}`}>
                      Modifier
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {editing?.device && <EditDevice device={editing.device} onClose={() => setEditing(null)} onSaved={reload} />}
          {editing?.terminal && <EditTerminal terminal={editing.terminal} users={users} onClose={() => setEditing(null)} onSaved={reload} />}
        </>
      )}
    </Loaded>
  );
}

function PermitJoin({ terminal }: { terminal: Terminal }) {
  const [until, setUntil] = useState(0);
  const [left, setLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const update = () => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    update();
    if (until <= Date.now()) return;
    const timer = setInterval(() => {
      update();
      if (until <= Date.now()) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);

  const open = async () => {
    setError(null);
    try {
      await api.permitJoin(terminal.id, JOIN_SECONDS);
      setUntil(Date.now() + JOIN_SECONDS * 1000);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <>
      <button type="button" className="btn primary" onClick={open} disabled={left > 0} aria-label={`Appairer un capteur sur ${terminal.name}`}>
        {left > 0 ? `Demande envoyée : ${left} s` : 'Appairer un capteur'}
      </button>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

function EditDevice({ device, onClose, onSaved }: { device: Device; onClose: () => void; onSaved: () => void }) {
  const save = async (form: FormData) => {
    const name = text(form, 'name');
    await api.updateDevice(device.id, { name: name && name !== device.originalName ? name : null, zone: text(form, 'zone') || null });
    onSaved();
  };
  return (
    <FormDialog title={`Modifier ${device.name}`} onSubmit={save} onClose={onClose}>
      <Field label="Nom" hint={`Vide = nom donné par Zigbee2MQTT (${device.originalName})`}>
        {(id) => <input id={id} name="name" defaultValue={device.name} maxLength={60} />}
      </Field>
      <Field label="Lieu" hint="Exemples : Potager, Portillon, Réserve d’eau">
        {(id) => <input id={id} name="zone" defaultValue={device.zone ?? ''} maxLength={60} />}
      </Field>
    </FormDialog>
  );
}

function EditTerminal({ terminal, users, onClose, onSaved }: { terminal: Terminal; users: Account[]; onClose: () => void; onSaved: () => void }) {
  const save = async (form: FormData) => {
    await api.updateTerminal(terminal.id, { name: text(form, 'name'), ownerId: text(form, 'ownerId') || null });
    onSaved();
  };
  return (
    <FormDialog title={`Modifier ${terminal.name}`} onSubmit={save} onClose={onClose}>
      <Field label="Nom">{(id) => <input id={id} name="name" defaultValue={terminal.name} maxLength={40} required />}</Field>
      <Field label="Utilisateur qui y a accès" hint="Cette personne voit ses appareils et peut piloter la pompe. Les administrateurs ont toujours accès.">
        {(id) => (
          <select id={id} name="ownerId" defaultValue={terminal.ownerId ?? ''}>
            <option value="">Administrateurs seulement</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </select>
        )}
      </Field>
    </FormDialog>
  );
}
