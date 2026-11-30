// Commande de la pompe. L'état « allumée » vient uniquement de l'appareil (temps réel),
// jamais du clic : pendant l'attente, bouton désactivé + indicateur.
import { StyleSheet, View } from 'react-native';

import type { Capability, Device } from '../api';
import { formatNumber, UNAVAILABLE } from '../capabilities';
import { isPumpOn, numeric } from '../live/garden';
import { useCommand } from '../live/useCommand';
import { colors, fonts, shadow } from '../theme';
import { Button } from './Button';
import { Icon } from './Icon';
import { PulseDot } from './motion';
import { Txt } from './Txt';

type Props = { device: Device; capability: Capability; duration: number; variant: 'hero' | 'card' };

export function PumpControl({ device, capability, duration, variant }: Props) {
  const { send, pending, error } = useCommand();
  const on = isPumpOn({ device, capability });
  const power = numeric(device, 'power');
  const powerText = power === null ? '' : ` · ${formatNumber(power, 'W')}`;
  const offline = !device.online;

  const toggle = () =>
    send(device.id, capability.name, on ? (capability.valueOff ?? false) : (capability.valueOn ?? true), on ? undefined : duration);

  const feedback = (
    <>
      {offline && (
        <Txt style={styles.note}>
          La prise est hors ligne : on ne sait pas si la pompe tourne. Vérifiez sur place et débranchez la pompe si besoin.
        </Txt>
      )}
      {error && (
        <Txt style={[styles.note, variant === 'hero' && on && styles.noteLight]} accessibilityRole="alert" accessibilityLiveRegion="assertive">
          {error}
        </Txt>
      )}
    </>
  );

  if (variant === 'card') {
    return (
      <View style={styles.cardActions}>
        <Txt style={styles.status} accessibilityLiveRegion="polite">
          {offline ? `État : ${UNAVAILABLE}` : on ? `Allumée${powerText}` : `Éteinte${powerText}`}
        </Txt>
        <Button
          label={pending ? 'Envoi à la prise…' : on ? 'Arrêter la pompe' : `Arroser ${duration} min`}
          variant={on ? 'stop' : 'primary'}
          onPress={toggle}
          loading={pending}
          disabled={offline}
        />
        {feedback}
      </View>
    );
  }

  if (on) {
    return (
      <View style={styles.running} accessibilityLiveRegion="polite">
        <View style={styles.runningRow}>
          <View style={styles.runningText}>
            <PulseDot color={colors.white} size={12} />
            <View style={{ flexShrink: 1 }}>
              <Txt style={styles.runningTitle}>Arrosage en cours</Txt>
              <Txt style={styles.runningSub}>Pompe allumée{powerText}</Txt>
            </View>
          </View>
          <Button label={pending ? 'Envoi…' : 'Arrêter'} variant="stop" onPress={toggle} loading={pending} disabled={offline} accessibilityLabel="Arrêter l’arrosage" />
        </View>
        {feedback}
      </View>
    );
  }

  return (
    <View style={{ gap: 8 }}>
      <Button
        label={pending ? 'Envoi à la prise…' : 'Arroser maintenant'}
        accessibilityLabel={`Arroser maintenant, ${duration} minutes, environ ${Math.round(duration * 1.2)} litres`}
        onPress={toggle}
        loading={pending}
        disabled={offline}
        icon={<Icon name="drop" color={colors.creamLight} size={26} />}
        style={styles.hero}
      />
      {!pending && <Txt style={styles.heroSub}>{`${duration} min · environ ${Math.round(duration * 1.2)} L`}</Txt>}
      {feedback}
    </View>
  );
}

const styles = StyleSheet.create({
  cardActions: { gap: 12 },
  status: { color: colors.text },
  note: { color: colors.terraDark, fontFamily: fonts.bold, fontSize: 14 },
  noteLight: { color: colors.white },
  hero: { minHeight: 72, borderRadius: 24 },
  heroSub: { textAlign: 'center', color: colors.textMuted, fontSize: 14 },
  running: { backgroundColor: colors.waterDark, borderRadius: 24, padding: 18, gap: 10, ...shadow },
  runningRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  runningText: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 },
  runningTitle: { fontFamily: fonts.heavy, fontSize: 18, color: colors.white },
  runningSub: { fontSize: 14, color: '#EAF3FA' },
});
