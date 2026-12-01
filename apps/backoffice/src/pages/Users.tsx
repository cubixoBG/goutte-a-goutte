// Utilisateurs : comptes, rôles et mots de passe. L'accès à un Raspberry se règle dans la page Parc.
import { useState } from 'react';

import { api } from '../api';
import type { Account, User } from '../schemas';
import { Field, FormDialog, Loaded, useLoad } from '../ui';

const MIN_PASSWORD = 10;
const ROLES = { admin: 'Administrateur', user: 'Utilisateur' };
type Editing = { kind: 'edit'; account: Account | null } | { kind: 'delete'; account: Account };

export function Users({ me }: { me: User }) {
  const query = useLoad(api.users);
  const { reload } = query;
  const [editing, setEditing] = useState<Editing | null>(null);
  const close = () => setEditing(null);

  return (
    <Loaded query={query}>
      {(users) => (
        <>
          <div className="spread">
            <p>Un utilisateur voit seulement les Raspberry auxquels il a accès. Un administrateur voit tout et utilise ce back-office.</p>
            <button type="button" className="btn primary" onClick={() => setEditing({ kind: 'edit', account: null })}>
              Nouveau compte
            </button>
          </div>
          <ul className="rows">
            {users.map((u) => (
              <li key={u.id} className="card row">
                <div className="grow">
                  <span className="title">
                    <b>{u.name}</b> <span className={u.role === 'admin' ? 'pill ok' : 'pill'}>{ROLES[u.role]}</span>
                    {u.id === me.id && <span className="pill">Vous</span>}
                  </span>
                  <small>{u.email}</small>
                  <small>Créé le {new Date(u.createdAt).toLocaleDateString('fr-FR')}</small>
                </div>
                <div className="actions">
                  <button type="button" className="btn" onClick={() => setEditing({ kind: 'edit', account: u })} aria-label={`Modifier ${u.name}`}>
                    Modifier
                  </button>
                  {u.id !== me.id && (
                    <button type="button" className="btn" onClick={() => setEditing({ kind: 'delete', account: u })} aria-label={`Supprimer ${u.name}`}>
                      Supprimer
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {editing?.kind === 'edit' && <AccountForm account={editing.account} isMe={editing.account?.id === me.id} onClose={close} onSaved={reload} />}
          {editing?.kind === 'delete' && (
            <FormDialog
              title="Supprimer ce compte ?"
              submitLabel="Supprimer"
              danger
              onSubmit={() => api.deleteUser(editing.account.id).then(reload)}
              onClose={close}>
              <p>
                {editing.account.name} ({editing.account.email}) n’aura plus accès à l’application. Ses Raspberry resteront visibles par les administrateurs.
                Cette action est définitive.
              </p>
            </FormDialog>
          )}
        </>
      )}
    </Loaded>
  );
}

function AccountForm({ account, isMe, onClose, onSaved }: { account: Account | null; isMe: boolean; onClose: () => void; onSaved: () => void }) {
  const save = async (form: FormData) => {
    const name = String(form.get('name')).trim();
    const password = String(form.get('password'));
    const role = form.get('role') as Account['role'];
    if (account) await api.updateUser(account.id, { name, ...(!isMe && { role }), ...(password && { password }) });
    else await api.createUser({ name, email: String(form.get('email')).trim(), role, password });
    onSaved();
  };
  return (
    <FormDialog title={account ? `Modifier ${account.name}` : 'Nouveau compte'} onSubmit={save} onClose={onClose}>
      <Field label="Nom">{(id) => <input id={id} name="name" defaultValue={account?.name} maxLength={60} autoComplete="off" required />}</Field>
      {!account && <Field label="E-mail">{(id) => <input id={id} name="email" type="email" maxLength={254} autoComplete="off" required />}</Field>}
      {!isMe && (
        <Field label="Rôle">
          {(id) => (
            <select id={id} name="role" defaultValue={account?.role ?? 'user'}>
              <option value="user">{ROLES.user}</option>
              <option value="admin">{ROLES.admin}</option>
            </select>
          )}
        </Field>
      )}
      <Field
        label={account ? 'Nouveau mot de passe' : 'Mot de passe'}
        hint={
          account
            ? `Laissez vide pour le garder. Sinon, ${MIN_PASSWORD} caractères minimum ; ${isMe ? 'vous devrez vous reconnecter' : 'ce compte sera déconnecté partout'}.`
            : `${MIN_PASSWORD} caractères minimum`
        }>
        {(id) => <input id={id} name="password" type="password" minLength={MIN_PASSWORD} maxLength={200} autoComplete="new-password" required={!account} />}
      </Field>
    </FormDialog>
  );
}
