import { StyleSheet, View } from 'react-native';

import type { Capability } from '../api';
import { capabilityIcon } from '../capabilities';
import { colors } from '../theme';
import { Icon } from './Icon';

// Couleurs de tuile par famille d'icône (le bleu reste réservé à l'eau).
const TONES = {
  drop: { bg: colors.waterPale, fg: colors.waterDark },
  thermo: { bg: colors.terraPale, fg: colors.terraDark },
  plug: { bg: colors.greenPale, fg: colors.greenMid },
  power: { bg: colors.greenPale, fg: colors.greenMid },
  activity: { bg: colors.greenPale, fg: colors.greenMid },
};

export function DeviceTile({ capability, size = 52 }: { capability: Capability | undefined; size?: number }) {
  const icon = capabilityIcon(capability);
  const tone = TONES[icon];
  return (
    <View style={[styles.tile, { width: size, height: size, backgroundColor: tone.bg }]}>
      <Icon name={icon} color={tone.fg} size={size / 2} />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
