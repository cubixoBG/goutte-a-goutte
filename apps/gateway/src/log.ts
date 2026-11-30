// Journal console (récupéré par journald sur le Pi, qui ajoute déjà la date).
export function log(message: string): void {
  console.log(message);
}

export function logError(message: string, error?: unknown): void {
  // Les erreurs réseau cachent souvent la vraie raison dans un code (ex. « fetch failed » → ECONNREFUSED).
  let detail = error === undefined ? '' : String(error);
  if (error instanceof Error) {
    const code = (error as NodeJS.ErrnoException).code ?? (error.cause as NodeJS.ErrnoException | undefined)?.code;
    detail = [error.message, code].filter(Boolean).join(' ') || error.name;
  }
  console.error(detail ? `${message} : ${detail}` : message);
}
