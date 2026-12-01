// Règles : création « si … alors … » à partir des vrais capteurs, et réglage des règles fournies.
import { useState } from 'react';

import { api } from '../api';
import { binaryValues, capabilityLabel, describeRule, formatValue, isPump, OPERATORS, paramLabel, readings } from '../format';
import type { BuiltinRule, Capability, Device, Rule } from '../schemas';
import { Field, FormDialog, Loaded, Switch, useLive, useLoad } from '../ui';

const loadAll = async () => {
  const [rules, builtin, devices] = await Promise.all([api.rules(), api.builtinRules(), api.devices()]);
  return { rules, builtin, devices };
};
type Editing = { kind: 'rule'; rule: Rule | null } | { kind: 'delete'; rule: Rule } | { kind: 'builtin'; rule: BuiltinRule };

export function Rules() {
  const query = useLoad(loadAll);
  const { reload } = query;
  const [editing, setEditing] = useState<Editing | null>(null);
  const close = () => setEditing(null);
  useLive((event) => {
    if (event.type === 'device.added' || event.type === 'resync') void reload();
  });

  return (
    <Loaded query={query}>
      {({ rules, builtin, devices }) => (
        <>
          <section aria-labelledby="personnalisees">
            <div className="spread">
              <h2 id="personnalisees">Règles « si… alors… »</h2>
              <button type="button" className="btn primary" onClick={() => setEditing({ kind: 'rule', rule: null })} disabled={!devices.some(usable)}>
                Nouvelle règle
              </button>
            </div>
            {rules.length === 0 && <p>Aucune règle pour l’instant. Elles s’appliquent dès leur enregistrement, sans redémarrer l’API.</p>}
            <ul className="rows">
              {rules.map(({ id, ...rule }) => (
                <li key={id} className="card row">
                  <div className="grow">
                    <b>{rule.name}</b>
                    <p>{describeRule(rule, devices)}</p>
                    <small>Au moins {rule.cooldownMinutes} min entre deux déclenchements</small>
                  </div>
                  <div className="actions">
                    <Switch label={`Activer ${rule.name}`} checked={rule.enabled} onChange={(enabled) => api.updateRule(id, { ...rule, enabled }).then(reload)} />
                    <button type="button" className="btn" onClick={() => setEditing({ kind: 'rule', rule: { id, ...rule } })} aria-label={`Modifier ${rule.name}`}>
                      Modifier
                    </button>
                    <button type="button" className="btn" onClick={() => setEditing({ kind: 'delete', rule: { id, ...rule } })} aria-label={`Supprimer ${rule.name}`}>
                      Supprimer
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {(['watering', 'alert'] as const).map((category) => (
            <section key={category} aria-labelledby={category}>
              <h2 id={category}>{category === 'watering' ? 'Arrosage et sécurité' : 'Alertes fournies'}</h2>
              <ul className="rows">
                {builtin
                  .filter((r) => r.category === category)
                  .map((rule) => (
                    <li key={rule.id} className="card row">
                      <div className="grow">
                        <b>{rule.name}</b>
                        <p>{rule.description}</p>
                      </div>
                      <div className="actions">
                        <Switch
                          label={`Activer ${rule.name}`}
                          checked={rule.enabled}
                          onChange={(enabled) => api.updateBuiltinRule(rule.id, { enabled }).then(reload)}
                        />
                        {Object.keys(rule.params).length > 0 && (
                          <button type="button" className="btn" onClick={() => setEditing({ kind: 'builtin', rule })} aria-label={`Régler ${rule.name}`}>
                            Régler
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
              </ul>
            </section>
          ))}

          {editing?.kind === 'rule' && <RuleForm rule={editing.rule} devices={devices} onClose={close} onSaved={reload} />}
          {editing?.kind === 'builtin' && <BuiltinForm rule={editing.rule} onClose={close} onSaved={reload} />}
          {editing?.kind === 'delete' && (
            <FormDialog
              title="Supprimer cette règle ?"
              submitLabel="Supprimer"
              danger
              onSubmit={() => api.deleteRule(editing.rule.id).then(reload)}
              onClose={close}>
              <p>« {editing.rule.name} » ne se déclenchera plus.</p>
            </FormDialog>
          )}
        </>
      )}
    </Loaded>
  );
}

const usable = (device: Device) => !device.disabled && readings(device).length > 0;

function RuleForm({ rule, devices, onClose, onSaved }: { rule: Rule | null; devices: Device[]; onClose: () => void; onSaved: () => void }) {
  const available = devices.filter((d) => usable(d) || d.id === rule?.when.deviceId);
  const [deviceId, setDeviceId] = useState(rule?.when.deviceId ?? available[0]?.id ?? '');
  const [capability, setCapability] = useState(rule?.when.capability ?? '');
  const [window, setWindow] = useState(Boolean(rule?.between));
  const [pump, setPump] = useState(!rule?.pump ? 'none' : rule.pump.on ? 'on' : 'off');

  const device = available.find((d) => d.id === deviceId);
  const caps = device ? readings(device) : [];
  const cap = caps.find((c) => c.name === capability) ?? caps.find((c) => c.name !== 'linkquality') ?? caps[0];
  const hasPump = devices.some((d) => d.terminalId === device?.terminalId && !d.disabled && isPump(d));
  const initial = rule && rule.when.deviceId === deviceId && rule.when.capability === cap?.name ? rule.when : null;

  const save = async (form: FormData) => {
    if (!cap) throw new Error('Choisissez un capteur et une mesure.');
    const get = (name: string) => String(form.get(name) ?? '').trim();
    const message = get('message') || null;
    if (!message && pump === 'none') throw new Error('Ajoutez une notification ou une action sur la pompe.');
    const body = {
      name: get('name'),
      enabled: rule?.enabled ?? true,
      when: {
        deviceId,
        capability: cap.name,
        operator: get('operator') as Rule['when']['operator'],
        value: readValue(cap, get('value')),
        forMinutes: Number(get('forMinutes')),
      },
      between: window ? { from: get('from'), to: get('to') } : null,
      cooldownMinutes: Number(get('cooldownMinutes')),
      message,
      pump: pump === 'on' ? { on: true as const, durationMin: Number(get('durationMin')) } : pump === 'off' ? { on: false as const } : null,
    };
    if (body.between && body.between.from === body.between.to) throw new Error('Les deux heures doivent être différentes.');
    await (rule ? api.updateRule(rule.id, body) : api.createRule(body));
    onSaved();
  };

  return (
    <FormDialog title={rule ? 'Modifier la règle' : 'Nouvelle règle'} onSubmit={save} onClose={onClose}>
      <Field label="Nom (titre de la notification)">
        {(id) => <input id={id} name="name" defaultValue={rule?.name} maxLength={60} placeholder="Portillon resté ouvert" required />}
      </Field>

      <fieldset>
        <legend>Si</legend>
        <div className="filters">
          <Field label="Capteur">
            {(id) => (
              <select
                id={id}
                value={deviceId}
                onChange={(e) => {
                  setDeviceId(e.target.value);
                  setCapability('');
                  setPump('none');
                }}>
                {available.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.disabled && ' (désactivé)'}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Mesure">
            {(id) => (
              <select id={id} value={cap?.name ?? ''} onChange={(e) => setCapability(e.target.value)}>
                {caps.map((c) => (
                  <option key={c.name} value={c.name}>
                    {capabilityLabel(c.name)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {cap && (
            // La clé remet les champs à zéro quand on change de mesure.
            <div key={`${deviceId}-${cap.name}`} className="filters">
              <Field label="Condition">
                {(id) => (
                  <select id={id} name="operator" defaultValue={initial?.operator}>
                    {(cap.type === 'numeric' ? (['lt', 'gt'] as const) : (['eq', 'ne'] as const)).map((op) => (
                      <option key={op} value={op}>
                        {OPERATORS[op]}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label={cap.unit ? `Valeur (${cap.unit})` : 'Valeur'}>{(id) => <ValueInput id={id} cap={cap} value={initial?.value} />}</Field>
            </div>
          )}
          <Field label="Pendant au moins (min)" hint="0 = tout de suite">
            {(id) => <input id={id} name="forMinutes" type="number" min={0} max={1440} step={1} defaultValue={rule?.when.forMinutes ?? 0} required />}
          </Field>
        </div>
        <label className="check">
          <input type="checkbox" checked={window} onChange={(e) => setWindow(e.target.checked)} /> Seulement à certaines heures (heure de Paris)
        </label>
        {window && (
          <div className="filters">
            <Field label="De">{(id) => <input id={id} name="from" type="time" defaultValue={rule?.between?.from ?? '22:00'} required />}</Field>
            <Field label="À" hint="Peut être le lendemain">
              {(id) => <input id={id} name="to" type="time" defaultValue={rule?.between?.to ?? '06:00'} required />}
            </Field>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend>Alors</legend>
        <Field label="Texte de la notification" hint="Vide = pas de notification, sauf si la commande de la pompe échoue">
          {(id) => <input id={id} name="message" defaultValue={rule?.message ?? ''} maxLength={200} />}
        </Field>
        <div className="filters">
          <Field label="Pompe" hint={hasPump ? undefined : 'Aucune pompe sur ce Raspberry'}>
            {(id) => (
              <select id={id} value={pump} onChange={(e) => setPump(e.target.value)}>
                <option value="none">Ne rien faire</option>
                <option value="on" disabled={!hasPump}>
                  Allumer
                </option>
                <option value="off" disabled={!hasPump}>
                  Arrêter
                </option>
              </select>
            )}
          </Field>
          {pump === 'on' && (
            <Field label="Durée (min)" hint="15 min maximum">
              {(id) => (
                <input id={id} name="durationMin" type="number" min={1} max={15} step={1} defaultValue={rule?.pump?.on ? rule.pump.durationMin : 5} required />
              )}
            </Field>
          )}
          <Field label="Délai entre deux déclenchements (min)" hint={pump === 'on' ? '60 min minimum pour allumer la pompe' : undefined}>
            {(id) => (
              <input
                key={pump === 'on' ? 'pompe' : 'autre'}
                id={id}
                name="cooldownMinutes"
                type="number"
                min={pump === 'on' ? 60 : 1}
                max={1440}
                step={1}
                defaultValue={Math.max(rule?.cooldownMinutes ?? 10, pump === 'on' ? 60 : 1)}
                required
              />
            )}
          </Field>
        </div>
      </fieldset>
      <p className="notice">
        Si elle est active et que sa condition est déjà vraie, la règle peut se déclencher juste après l’enregistrement.
        {pump === 'on' && ' La pompe peut donc démarrer : restez à côté pour le premier essai.'}
      </p>
    </FormDialog>
  );
}

/** Valeurs proposées d'après la description du capteur, jamais d'après son modèle. */
function ValueInput({ id, cap, value }: { id: string; cap: Capability; value: Rule['when']['value'] | undefined }) {
  if (cap.type === 'numeric') {
    return (
      <input id={id} name="value" type="number" step="any" min={cap.min} max={cap.max} defaultValue={typeof value === 'number' ? value : undefined} required />
    );
  }
  if (cap.type === 'binary') {
    const values = binaryValues(cap);
    return (
      <select id={id} name="value" defaultValue={value === values[1] ? '1' : '0'}>
        {values.map((v, i) => (
          <option key={i} value={i}>
            {formatValue(cap, v)}
          </option>
        ))}
      </select>
    );
  }
  if (cap.type === 'enum' && cap.values?.length) {
    return (
      <select id={id} name="value" defaultValue={String(value ?? cap.values[0])}>
        {cap.values.map((v) => (
          <option key={v} value={v}>
            {formatValue(cap, v)}
          </option>
        ))}
      </select>
    );
  }
  return <input id={id} name="value" maxLength={64} defaultValue={value === undefined ? '' : String(value)} required />;
}

function readValue(cap: Capability, raw: string): Rule['when']['value'] {
  if (cap.type === 'numeric') return Number(raw);
  if (cap.type === 'binary') return binaryValues(cap)[raw === '1' ? 1 : 0];
  return raw;
}

function BuiltinForm({ rule, onClose, onSaved }: { rule: BuiltinRule; onClose: () => void; onSaved: () => void }) {
  const names = Object.keys(rule.params);
  const save = async (form: FormData) => {
    await api.updateBuiltinRule(rule.id, { params: Object.fromEntries(names.map((name) => [name, Number(form.get(name))])) });
    onSaved();
  };
  return (
    <FormDialog title={`Régler : ${rule.name}`} onSubmit={save} onClose={onClose}>
      {rule.id === 'pump_safety' && (
        <p className="notice error">Cette règle protège la pompe quand elle tourne à sec. Changez ces valeurs seulement d’après des mesures réelles.</p>
      )}
      {names.map((name) => (
        <Field key={name} label={paramLabel(name)}>
          {(id) => <input id={id} name={name} type="number" step="any" defaultValue={rule.params[name]} required />}
        </Field>
      ))}
    </FormDialog>
  );
}
