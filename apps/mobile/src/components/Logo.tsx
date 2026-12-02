import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { colors, shadow } from '../theme';

// Logo : goutte avec une pousse (maquette, écran Connexion).
export function Logo({ size = 68 }: { size?: number }) {
  return (
    <View
      style={[styles.tile, { width: size, height: size, borderRadius: size / 3 }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Logo Goutte à Goutte">
      <Svg width={size * 0.7} height={size * 0.7} viewBox="0 0 64 64">
        <Path d="M32 5C32 5 13 26 13 40.5A19 19 0 0 0 51 40.5C51 26 32 5 32 5Z" fill={colors.cream} />
        <Path d="M32 53V39" stroke="#2D6B45" strokeWidth={3.2} strokeLinecap="round" />
        <Path d="M32 45C25.5 45 21.5 40 21.5 34C28 34 32 38.5 32 45Z" fill={colors.green} />
        <Path d="M32 39C32 31.5 36.5 27 43 27C43 33.5 38.5 39 32 39Z" fill="#2D6B45" />
        <Path d="M25 53.5Q32 50.5 39 53.5" fill="none" stroke="#2D6B45" strokeWidth={2.6} strokeLinecap="round" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { backgroundColor: colors.greenDark, alignItems: 'center', justifyContent: 'center', ...shadow, shadowOpacity: 0.3 },
});
