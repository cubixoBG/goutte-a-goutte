// Arrêt de secours local : l'API arrête normalement la pompe, mais si le Pi perd la connexion
// pendant un arrosage, c'est la passerelle qui coupe la prise.
// shortcut: s'applique à tout actionneur « state » (prise, lampe), à limiter à la pompe si d'autres sont ajoutés.

// Juste au-dessus des 15 min maximum de l'API, qui doit agir en premier.
const MAX_ON_MS = 16 * 60_000;
const RETRY_MS = 30_000;

/** Renvoie une fonction à appeler à chaque état connu ; coupe puis insiste jusqu'à ce que l'appareil confirme l'arrêt. */
export function createFailsafe(turnOff: (ieee: string) => void, maxOnMs = MAX_ON_MS, retryMs = RETRY_MS) {
  const timers = new Map<string, NodeJS.Timeout>();

  return (ieee: string, on: boolean): void => {
    if (!on) {
      clearTimeout(timers.get(ieee));
      timers.delete(ieee);
      return;
    }
    if (timers.has(ieee)) return; // déjà allumé : les mesures suivantes ne prolongent pas le délai
    const cut = () => {
      timers.set(ieee, setTimeout(cut, retryMs));
      turnOff(ieee);
    };
    timers.set(ieee, setTimeout(cut, maxOnMs));
  };
}
