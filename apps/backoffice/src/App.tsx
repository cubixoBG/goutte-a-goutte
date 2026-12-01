import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

import { api, connectLive, hasSession, setOnExpired } from './api';
import { Dashboard } from './pages/Dashboard';
import { Fleet } from './pages/Fleet';
import { Journal } from './pages/Journal';
import { Rules } from './pages/Rules';
import { Users } from './pages/Users';
import type { User } from './schemas';
import { errorText, Field } from './ui';

const PAGES: Record<string, { label: string; render: (user: User) => ReactNode }> = {
  '#tableau': { label: 'Tableau de bord', render: () => <Dashboard /> },
  '#parc': { label: 'Parc', render: () => <Fleet /> },
  '#regles': { label: 'Règles', render: () => <Rules /> },
  '#utilisateurs': { label: 'Utilisateurs', render: (user) => <Users me={user} /> },
  '#journal': { label: 'Journal', render: () => <Journal /> },
};
const HOME = '#tableau';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(hasSession);
  const [startError, setStartError] = useState<string | null>(null);

  const restore = async () => {
    setStartError(null);
    try {
      const me = await api.me();
      if (me.role === 'admin') setUser(me);
      else await api.logout();
    } catch (e) {
      if (hasSession()) return setStartError(errorText(e)); // API injoignable : la session est gardée
    }
    setChecking(false);
  };

  useEffect(() => {
    setOnExpired(() => {
      setUser(null);
      setChecking(false);
    });
    if (hasSession()) void restore();
  }, []);

  if (startError) {
    return (
      <main className="login">
        <p className="notice error" role="alert">
          {startError}
        </p>
        <button type="button" className="btn primary" onClick={restore}>
          Réessayer
        </button>
      </main>
    );
  }
  if (checking) {
    return (
      <p className="login" role="status">
        Chargement…
      </p>
    );
  }
  if (!user) return <Login onLogin={setUser} />;
  return <Shell key={user.id} user={user} onLogout={() => api.logout().then(() => setUser(null))} />;
}

function Brand() {
  return (
    <p className="brand">
      <img src="./favicon.svg" alt="" width="36" height="36" />
      <span>
        Goutte à Goutte <small>Back-office</small>
      </span>
    </p>
  );
}

function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      onLogin(await api.login(String(form.get('email')), String(form.get('password'))));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <main className="login">
      <form className="card" onSubmit={submit}>
        <Brand />
        <h1>Connexion</h1>
        <Field label="E-mail">{(id) => <input id={id} name="email" type="email" autoComplete="username" required />}</Field>
        <Field label="Mot de passe">{(id) => <input id={id} name="password" type="password" autoComplete="current-password" required />}</Field>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>
    </main>
  );
}

function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [hash, setHash] = useState(location.hash);
  const [connected, setConnected] = useState(true);
  const current = hash in PAGES ? hash : HOME;
  const page = PAGES[current]!;

  useEffect(() => connectLive(setConnected), []);
  useEffect(() => {
    const update = () => setHash(location.hash);
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  useEffect(() => {
    document.title = `${page.label} | Goutte à Goutte`;
  }, [page.label]);

  return (
    <div className="shell">
      <header className="sidebar">
        <Brand />
        <nav aria-label="Navigation principale">
          {Object.entries(PAGES).map(([href, { label }]) => (
            <a key={href} href={href} aria-current={href === current ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
        <div className="account">
          <span>{user.name}</span>
          <button type="button" className="btn small" onClick={onLogout}>
            Se déconnecter
          </button>
        </div>
      </header>
      <main className="content">
        {!connected && (
          <p className="notice error" role="status">
            Temps réel interrompu : les valeurs affichées peuvent dater. Reconnexion en cours…
          </p>
        )}
        <h1>{page.label}</h1>
        {page.render(user)}
      </main>
    </div>
  );
}
