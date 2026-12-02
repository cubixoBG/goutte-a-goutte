import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { api, userMessage, type DemoResult, type DemoValues } from '@/api';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Card, Screen, ScreenTitle } from '@/components/Layout';
import { ErrorState, LoadingState } from '@/components/States';
import { Toggle } from '@/components/Toggle';
import { Txt, type } from '@/components/Txt';
import { useQuery } from '@/hooks/useQuery';
import { allowNotifications, notifyIn } from '@/notifications/push';
import { colors, fonts } from '@/theme';

// Valeurs normales : avec les seuils par défaut, elles ne déclenchent aucune alerte.
const NORMAL: DemoValues = {
  airTemperature: 20,
  airHumidity: 55,
  soilMoisture: 45,
  battery: 50,
  sensorOffline: false,
  terminalOffline: false,
  pumpStuck: false,
  rainPostponed: false,
  wateringDone: false,
};

const STEP = 5;
const NUMBERS = [
  { key: 'airTemperature', label: 'Température de l’air', unit: '°C', min: -30, max: 60 },
  { key: 'airHumidity', label: 'Humidité de l’air', unit: '%', min: 0, max: 100 },
  { key: 'soilMoisture', label: 'Humidité du sol', unit: '%', min: 0, max: 100 },
  { key: 'battery', label: 'Pile d’un capteur', unit: '%', min: 0, max: 100 },
] as const;

const EVENTS = [
  { key: 'sensorOffline', label: 'Capteur déconnecté' },
  { key: 'terminalOffline', label: 'Raspberry hors ligne' },
  { key: 'pumpStuck', label: 'La pompe ne s’arrête pas' },
  { key: 'rainPostponed', label: 'Arrosage reporté (pluie)' },
  { key: 'wateringDone', label: 'Arrosage terminé' },
] as const;

export default function DemoScreen() {
  const terminals = useQuery(() => api.getTerminals(), []);
  const terminal = terminals.data?.[0];
  const [values, setValues] = useState(NORMAL);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [result, setResult] = useState<DemoResult | null>(null);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/reglages'));

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNote(null);
    setResult(null);
    try {
      await action();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const trigger = (terminalId: string) =>
    run(async () => {
      // Autorisation demandée avant l'envoi : la fenêtre d'Android ne doit pas manger les 5 s.
      const allowed = await allowNotifications();
      const sent = await api.triggerDemo(terminalId, values);
      setResult(sent);
      if (!allowed) return setNote('Notifications refusées ou indisponibles : les alertes s’afficheront seulement dans l’onglet Alertes.');
      // Les alertes sont déjà prévues côté API : un échec ici ne concerne que la notification du téléphone.
      await notifyIn(sent.delaySeconds, sent.alerts).catch(() => setNote('Notification impossible sur ce téléphone. Regardez l’onglet Alertes.'));
    });

  const clear = (terminalId: string) =>
    run(async () => {
      await api.clearDemo(terminalId);
      setNote('Alertes de démonstration effacées.');
    });

  return (
    <Screen glow="#F3E4D8">
      <Pressable onPress={back} style={styles.back} accessibilityRole="button" accessibilityLabel="Retour aux réglages">
        <Icon name="back" color={colors.greenDark} />
        <Txt style={styles.backText}>Réglages</Txt>
      </Pressable>
      <ScreenTitle eyebrow="Valeurs fictives" title="Démonstration" eyebrowColor={colors.terraDark} />
      <Txt>
        Changez les valeurs, puis déclenchez les alertes. Ces valeurs ne remplacent jamais les vraies mesures et ne peuvent pas démarrer la pompe.
      </Txt>

      {terminals.loading ? (
        <LoadingState />
      ) : terminals.error ? (
        <ErrorState error={terminals.error} onRetry={terminals.reload} />
      ) : !terminal ? (
        <Txt>Associez d’abord un terminal dans les réglages.</Txt>
      ) : (
        <>
          <Txt style={type.h2} accessibilityRole="header">
            Mesures
          </Txt>
          <Card style={styles.list}>
            {NUMBERS.map(({ key, label, unit, min, max }) => {
              const value = values[key];
              const change = (by: number) => setValues((v) => ({ ...v, [key]: Math.min(max, Math.max(min, v[key] + by)) }));
              return (
                <View key={key} style={styles.row}>
                  <Txt style={styles.label}>{label}</Txt>
                  <StepButton sign="−" label={`Diminuer : ${label}`} onPress={() => change(-STEP)} disabled={value <= min} />
                  <Txt style={[type.strong, styles.value]} accessibilityLiveRegion="polite">
                    {value} {unit}
                  </Txt>
                  <StepButton sign="+" label={`Augmenter : ${label}`} onPress={() => change(STEP)} disabled={value >= max} />
                </View>
              );
            })}
          </Card>

          <Txt style={type.h2} accessibilityRole="header">
            Événements
          </Txt>
          <Card style={styles.list}>
            {EVENTS.map(({ key, label }) => (
              <View key={key} style={styles.row}>
                <Txt style={styles.label}>{label}</Txt>
                <Toggle value={values[key]} onChange={(next) => setValues((v) => ({ ...v, [key]: next }))} label={label} />
              </View>
            ))}
          </Card>

          <Button label="Déclencher dans 5 s" onPress={() => trigger(terminal.id)} loading={busy} />
          <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
            {result && (
              <Card style={{ gap: 6 }}>
                <Txt style={type.strong}>
                  {result.alerts.length > 0
                    ? `Prévu dans ${result.delaySeconds} s :`
                    : 'Aucune alerte : les valeurs sont normales, ou ces alertes sont désactivées dans Alertes › Choisir.'}
                </Txt>
                {result.alerts.map((a) => (
                  <Txt key={a.title}>• {a.title}</Txt>
                ))}
              </Card>
            )}
            {note && <Txt style={type.small}>{note}</Txt>}
            {error && <Txt style={{ color: colors.terraDark, fontFamily: fonts.bold }}>{error}</Txt>}
          </View>
          <Button label="Remettre les valeurs normales" variant="outline" onPress={() => setValues(NORMAL)} disabled={busy} />
          <Button label="Effacer les alertes de démonstration" variant="link" onPress={() => clear(terminal.id)} disabled={busy} />
        </>
      )}
    </Screen>
  );
}

function StepButton({ sign, label, onPress, disabled }: { sign: string; label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.step, (pressed || disabled) && { opacity: 0.5 }]}>
      <Txt style={styles.stepText}>{sign}</Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 8, paddingRight: 14, borderRadius: 14, backgroundColor: 'rgba(251,250,245,0.8)' },
  backText: { fontFamily: fonts.heavy, fontSize: 16, color: colors.greenDark },
  list: { gap: 10 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { flex: 1 },
  value: { minWidth: 62, textAlign: 'center' },
  step: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.greenSoft },
  stepText: { fontFamily: fonts.heavy, fontSize: 22, color: colors.greenDarker },
});
