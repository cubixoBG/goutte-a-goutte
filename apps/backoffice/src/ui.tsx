// Briques communes : chargement, erreurs, fenêtre de saisie, interrupteur.
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { onLive, type LiveEvent } from './api';

export const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Une erreur est survenue.');

/** Charge des données ; `load` doit être stable (fonction du module ou useCallback). */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const id = ++latest.current; // seule la dernière demande compte
    try {
      const result = await load();
      if (id !== latest.current) return;
      setData(result);
      setError(null);
    } catch (e) {
      if (id === latest.current) setError(errorText(e));
    }
  }, [load]);

  useEffect(() => {
    void reload();
    return () => void latest.current++;
  }, [reload]);

  return { data, error, reload, setData };
}

export function useLive(listener: (event: LiveEvent) => void) {
  const ref = useRef(listener);
  useEffect(() => {
    ref.current = listener;
  });
  useEffect(() => onLive((event) => ref.current(event)), []);
}

/** Met à jour les « il y a 5 min » chaque minute. */
export function useMinute() {
  const [, setCount] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setCount((c) => c + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
}

/** Affiche l'état de chargement, l'erreur ou le contenu. Une erreur n'efface pas les données déjà affichées. */
export function Loaded<T>({ query, children }: { query: { data: T | undefined; error: string | null; reload: () => void }; children: (data: T) => ReactNode }) {
  return (
    <>
      {query.error && (
        <div className="notice error" role="alert">
          <span>{query.error}</span>
          <button type="button" className="btn small" onClick={query.reload}>
            Réessayer
          </button>
        </div>
      )}
      {query.data !== undefined ? children(query.data) : !query.error && <p role="status">Chargement…</p>}
    </>
  );
}

export function Status({ online, disabled }: { online: boolean; disabled?: boolean }) {
  if (disabled) return <span className="pill">Désactivé</span>;
  return <span className={online ? 'pill ok' : 'pill warn'}>{online ? 'En ligne' : 'Hors ligne'}</span>;
}

/** Interrupteur : l'affichage ne change qu'après la réponse de l'API. */
export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (next: boolean) => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      await onChange(!checked);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="switch-wrap">
      <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" disabled={busy} onClick={toggle}>
        <span />
      </button>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <small>{hint}</small>}
    </div>
  );
}

type FormDialogProps = {
  title: string;
  submitLabel?: string;
  danger?: boolean;
  onSubmit: (form: FormData) => Promise<unknown>;
  onClose: () => void;
  children: ReactNode;
};

/** Fenêtre avec formulaire. <dialog> gère le focus, la touche Échap et le reste de la page. */
export function FormDialog({ title, submitLabel = 'Enregistrer', danger, onSubmit, onClose, children }: FormDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await onSubmit(form);
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <dialog ref={ref} aria-labelledby={titleId} onClose={onClose} onCancel={(e) => busy && e.preventDefault()}>
      <form onSubmit={submit}>
        <h2 id={titleId}>{title}</h2>
        {children}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <div className="actions end">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Annuler
          </button>
          <button type="submit" className={danger ? 'btn danger' : 'btn primary'} disabled={busy}>
            {busy ? 'Envoi…' : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
