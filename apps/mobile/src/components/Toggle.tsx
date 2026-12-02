import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';

import { colors } from '../theme';
import { useReduceMotion } from './motion';

// Interrupteur de la maquette. Zone tactile agrandie à 44 px minimum (hitSlop).
export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  const reduce = useReduceMotion();
  const x = useState(() => new Animated.Value(value ? 22 : 0))[0];
  useEffect(() => {
    Animated.timing(x, { toValue: value ? 22 : 0, duration: reduce ? 0 : 220, useNativeDriver: true }).start();
  }, [value, reduce, x]);

  return (
    <Pressable
      onPress={() => onChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      hitSlop={6}
      style={[styles.track, { backgroundColor: value ? colors.green : colors.inputBorder }, disabled && { opacity: 0.5 }]}>
      <Animated.View style={[styles.knob, { transform: [{ translateX: x }] }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { width: 56, height: 34, borderRadius: 17, padding: 3 },
  knob: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.white, elevation: 2 },
});
