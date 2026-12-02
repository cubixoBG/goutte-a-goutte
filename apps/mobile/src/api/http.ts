// Appels HTTP vers l'API : timeout, jeton, validation zod, erreurs typées.
import type { z } from 'zod';

export type ApiErrorKind = 'network' | 'timeout' | 'unauthorized' | 'notFound' | 'conflict' | 'invalidRequest' | 'server' | 'invalidData';

export class ApiError extends Error {
  constructor(public kind: ApiErrorKind) {
    super(kind);
  }
}

// Messages volontairement génériques : jamais de détail technique à l'écran.
export function userMessage(error: unknown): string {
  const kind = error instanceof ApiError ? error.kind : 'server';
  switch (kind) {
    case 'network':
      return 'Impossible de joindre le serveur. Vérifiez votre connexion.';
    case 'timeout':
      return 'Le serveur met trop de temps à répondre.';
    case 'unauthorized':
      return 'Votre session a expiré. Reconnectez-vous.';
    case 'invalidData':
      return 'Les données reçues sont illisibles.';
    default:
      return 'Une erreur est survenue. Réessayez dans un instant.';
  }
}

const TIMEOUT_MS = 10_000;

let session: { baseUrl: string; token: string | null; onUnauthorized: () => void } = {
  baseUrl: '',
  token: null,
  onUnauthorized: () => {},
};

export function configureHttp(next: Partial<typeof session>) {
  session = { ...session, ...next };
}

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown };

export async function request<S extends z.ZodType>(path: string, schema: S, options?: Options): Promise<z.infer<S>>;
export async function request(path: string, schema: null, options?: Options): Promise<void>;
export async function request(path: string, schema: z.ZodType | null, { method = 'GET', body }: Options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const sentWithToken = session.token !== null;
  let response: Response;
  try {
    response = await fetch(session.baseUrl + path, {
      method,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(session.token && { Authorization: `Bearer ${session.token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 401) {
    if (sentWithToken) session.onUnauthorized();
    throw new ApiError('unauthorized');
  }
  if (response.status === 404) throw new ApiError('notFound');
  if (response.status === 409) throw new ApiError('conflict');
  if (response.status >= 400 && response.status < 500) throw new ApiError('invalidRequest');
  if (!response.ok) throw new ApiError('server');
  if (!schema) return;

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new ApiError('invalidData');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new ApiError('invalidData');
  return parsed.data;
}
