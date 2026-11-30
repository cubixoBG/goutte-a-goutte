// Petit hook de chargement : données, erreur, chargement et « Réessayer ».
import { useCallback, useEffect, useState } from 'react';

export type Query<T> = {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
  setData: (update: (current: T | undefined) => T | undefined) => void;
};

export function useQuery<T>(fetcher: () => Promise<T>, deps: unknown[]): Query<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    // Remise à zéro voulue quand les paramètres changent ou sur « Réessayer ».
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    fetcher().then(
      (result) => {
        if (cancelled) return;
        // L'erreur reste affichée jusqu'à un vrai succès : une nouvelle tentative ne veut pas dire que ça remarche.
        setError(undefined);
        setData(result);
        setLoading(false);
      },
      (err: unknown) => {
        if (cancelled) return;
        setError(err);
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
    // `fetcher` ne dépend que de `deps` : on relance quand elles changent, ou sur « Réessayer ».
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, loading, reload, setData };
}
