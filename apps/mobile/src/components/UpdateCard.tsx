// Mises à jour à distance (EAS Update) : expo-updates les télécharge déjà à l'ouverture de l'app.
// Cette carte permet d'en chercher une à la main et de redémarrer pour l'appliquer, jamais tout seul.
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { useState } from 'react';

import { dayAndTime } from '../utils/time';
import { Button } from './Button';
import { Card, InfoRow } from './Layout';
import { Txt, type } from './Txt';

// Impossible dans Expo Go et en développement : le code y vient déjà directement du PC.
const supported = Updates.isEnabled && !__DEV__;

export function UpdateCard() {
  const { isUpdatePending, isChecking, isDownloading } = Updates.useUpdates();
  const [note, setNote] = useState<string | null>(null);
  const updatedAt = supported && !Updates.isEmbeddedLaunch ? Updates.createdAt : null;

  const check = async () => {
    setNote(null);
    try {
      const result = await Updates.checkForUpdateAsync();
      // Un retour à la version d'origine de l'APK se télécharge comme une mise à jour.
      if (result.isAvailable || result.isRollBackToEmbedded) await Updates.fetchUpdateAsync();
      else setNote('Vous avez déjà la dernière version.');
    } catch {
      setNote('Recherche impossible. Vérifiez votre connexion Internet, puis réessayez.');
    }
  };

  const restart = async () => {
    try {
      await Updates.reloadAsync();
    } catch {
      setNote('Fermez complètement l’application, puis rouvrez-la pour appliquer la mise à jour.');
    }
  };

  return (
    <Card style={{ gap: 10 }}>
      <InfoRow label="Version" value={Constants.expoConfig?.version ?? 'N/A'} last={!updatedAt} />
      {updatedAt && <InfoRow label="Mise à jour du" value={dayAndTime(updatedAt.toISOString())} last />}
      {!supported ? (
        <Txt style={type.small}>Les mises à jour à distance sont disponibles dans l’application installée (APK).</Txt>
      ) : isUpdatePending ? (
        <>
          <Txt accessibilityLiveRegion="polite">Une mise à jour est prête.</Txt>
          <Button label="Redémarrer pour l’appliquer" onPress={restart} />
        </>
      ) : (
        <Button
          label={isDownloading ? 'Téléchargement…' : 'Rechercher une mise à jour'}
          variant="outline"
          onPress={check}
          loading={isChecking || isDownloading}
        />
      )}
      {note && (
        <Txt style={type.small} accessibilityLiveRegion="polite">
          {note}
        </Txt>
      )}
    </Card>
  );
}
