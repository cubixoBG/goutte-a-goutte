import { useState } from 'react';
import { Alert, Linking } from 'react-native';

import { api, userMessage, type Terminal } from '../api';
import { colors } from '../theme';
import { getApproximatePosition, PositionError } from '../utils/position';
import { Button } from './Button';
import { Card } from './Layout';
import { Txt, type } from './Txt';

// Position du jardin pour la météo : enregistrée seulement quand l'utilisateur le demande.
export function GardenPosition({ terminal, onChanged }: { terminal: Terminal; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; settings: boolean } | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (e) {
      setError(e instanceof PositionError ? { message: e.message, settings: e.settings } : { message: userMessage(e), settings: false });
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    Alert.alert(
      'Êtes-vous au jardin ?',
      'La position du téléphone est arrondie à environ 1 km, puis enregistrée. Elle est aussi envoyée à Open-Meteo pour obtenir la météo. Le téléphone n’est pas suivi.',
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Oui, l’enregistrer', onPress: () => run(async () => api.setLocation(terminal.id, await getApproximatePosition())) },
      ],
    );

  const remove = () =>
    Alert.alert('Supprimer la position ?', 'La pluie prévue pourrait ne plus être prise en compte pour l’arrosage automatique.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: () => run(() => api.deleteLocation(terminal.id)) },
    ]);

  return (
    <Card style={{ gap: 10 }}>
      <Txt style={type.strong}>Météo : {terminal.name}</Txt>
      <Txt>
        {terminal.hasLocation
          ? 'Position du jardin enregistrée (à environ 1 km près).'
          : 'Au jardin, enregistrez sa position pour connaître la météo et la pluie prévue.'}
      </Txt>
      <Button label={terminal.hasLocation ? 'Mettre à jour la position' : 'Utiliser ma position'} variant="outline" onPress={save} loading={busy} />
      {terminal.hasLocation && <Button label="Supprimer la position" variant="link" onPress={remove} disabled={busy} />}
      {error && (
        <Txt style={{ color: colors.terraDark }} accessibilityRole="alert" accessibilityLiveRegion="polite">
          {error.message}
        </Txt>
      )}
      {error?.settings && <Button label="Ouvrir les réglages du téléphone" variant="link" onPress={() => void Linking.openSettings()} />}
    </Card>
  );
}
