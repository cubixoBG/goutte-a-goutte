import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { capabilityLabel, deviceValue, primaryCapability, UNAVAILABLE } from '@/capabilities';
import { DeviceTile } from '@/components/DeviceTile';
import { Icon } from '@/components/Icon';
import { Pill, Screen, ScreenTitle } from '@/components/Layout';
import { FadeIn, PulseDot } from '@/components/motion';
import { ErrorState, LoadingState } from '@/components/States';
import { Txt, type } from '@/components/Txt';
import { useLiveData } from '@/live/LiveDataProvider';
import { colors, fonts, shadow } from '@/theme';

export default function SensorsScreen() {
  const { devices } = useLiveData();
  const list = devices.data ?? [];
  const offline = list.filter((d) => !d.online).length;
  const count = `${list.length} appareil${list.length > 1 ? 's' : ''}`;
  const summary = offline === 0 ? `${count} · tous en ligne` : `${count} · ${offline} hors ligne`;

  return (
    <Screen glow="#DDEBE0">
      <ScreenTitle eyebrow="Mon jardin" title="Capteurs" />
      {devices.loading && !devices.data && !devices.error ? (
        <LoadingState />
      ) : devices.error && !devices.data ? (
        <ErrorState error={devices.error} onRetry={devices.reload} />
      ) : (
        <>
          {list.length > 0 && (
            <View style={styles.summary}>
              <PulseDot color={offline ? colors.terraDark : colors.greenMid} />
              <Txt>{summary}</Txt>
            </View>
          )}
          {list.map((device, i) => {
            const cap = primaryCapability(device);
            const value = deviceValue(device, cap);
            const detail = device.zone ?? (cap ? capabilityLabel(cap.name) : 'Appareil');
            const status = device.online ? 'En ligne' : 'Hors ligne';
            return (
              <FadeIn key={device.id} delay={80 * i}>
                <Pressable
                  onPress={() => router.push(`/capteurs/${encodeURIComponent(device.id)}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`${device.name}, ${cap ? capabilityLabel(cap.name) : ''} ${value}, ${detail}, ${status.toLowerCase()}`}
                  accessibilityHint="Ouvre la fiche du capteur"
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}>
                  <DeviceTile capability={cap} />
                  <View style={styles.text}>
                    <Txt style={styles.name}>{device.name}</Txt>
                    <Txt style={type.small}>{detail}</Txt>
                  </View>
                  <View style={styles.right}>
                    <Txt style={value === UNAVAILABLE ? type.small : type.value}>{value}</Txt>
                    <Pill text={status} tone={device.online ? 'ok' : 'warn'} />
                  </View>
                </Pressable>
              </FadeIn>
            );
          })}
          <View style={styles.hint}>
            <View style={styles.plus}>
              <Icon name="plus" color={colors.greenMid} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt style={type.strong}>{list.length === 0 ? 'Aucun capteur pour l’instant' : 'Un nouveau capteur ?'}</Txt>
              <Txt style={{ fontSize: 14 }}>Dès qu’il est appairé au terminal, il apparaît ici tout seul.</Txt>
            </View>
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: -8 },
  row: {
    minHeight: 88,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.creamLight,
    ...shadow,
  },
  text: { flex: 1, gap: 2 },
  name: { fontFamily: fonts.heavy, fontSize: 17, color: colors.greenDarker },
  right: { alignItems: 'flex-end', gap: 6 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 24, borderWidth: 2, borderStyle: 'dashed', borderColor: '#A9B6A8' },
  plus: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#E7EFE6', alignItems: 'center', justifyContent: 'center' },
});
