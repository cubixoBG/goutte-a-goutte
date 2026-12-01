// Position approximative du téléphone, lue une seule fois quand l'utilisateur touche le bouton. Aucun suivi.
import * as Location from 'expo-location';

const TIMEOUT_MS = 20_000;

/** Message affichable tel quel. `settings` : l'autorisation se règle dans les paramètres du téléphone. */
export class PositionError extends Error {
  constructor(
    message: string,
    public settings = false,
  ) {
    super(message);
  }
}

const round = (value: number) => Math.round(value * 100) / 100; // environ 1 km : l'adresse exacte ne quitte pas le téléphone

export async function getApproximatePosition(): Promise<{ lat: number; lon: number }> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new PositionError('La localisation est refusée pour cette application.', !permission.canAskAgain);
  if (!(await Location.hasServicesEnabledAsync())) throw new PositionError('Activez la localisation du téléphone, puis réessayez.');

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new PositionError('Position introuvable. Réessayez dehors ou près d’une fenêtre.')), TIMEOUT_MS);
  });
  try {
    // Expo ne propose pas de délai maximal : sans lui, l'attente pourrait ne jamais finir.
    const { coords } = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }), timeout]);
    return { lat: round(coords.latitude), lon: round(coords.longitude) };
  } catch (error) {
    throw error instanceof PositionError ? error : new PositionError('Position introuvable. Vérifiez la localisation du téléphone, puis réessayez.');
  } finally {
    clearTimeout(timer);
  }
}
