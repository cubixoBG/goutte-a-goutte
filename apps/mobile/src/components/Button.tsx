import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, fonts, shadow } from '../theme';
import { Txt } from './Txt';

type Variant = 'primary' | 'outline' | 'danger' | 'link' | 'stop';

const VARIANTS: Record<Variant, { bg: string; fg: string; border?: string }> = {
  primary: { bg: colors.greenDark, fg: colors.creamLight },
  outline: { bg: colors.creamLight, fg: colors.greenDarker, border: colors.greenDarker },
  danger: { bg: 'transparent', fg: colors.peach, border: colors.peach },
  link: { bg: 'transparent', fg: colors.greenDark },
  stop: { bg: colors.peach, fg: colors.greenDarker },
};

type Props = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, onPress, variant = 'primary', loading, disabled, accessibilityLabel, accessibilityHint, icon, style }: Props) {
  const v = VARIANTS[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: v.bg, borderColor: v.border ?? 'transparent' },
        variant === 'primary' && shadow,
        (pressed || inactive) && { opacity: 0.7 },
        style,
      ]}>
      <View style={styles.row}>
        {loading ? <ActivityIndicator color={v.fg} /> : icon}
        <Txt style={[styles.label, { color: v.fg }, variant === 'link' && styles.underline]}>{label}</Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 52, borderRadius: 16, borderWidth: 1, paddingHorizontal: 18, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  label: { fontFamily: fonts.heavy, fontSize: 17, textAlign: 'center' },
  underline: { textDecorationLine: 'underline' },
});
