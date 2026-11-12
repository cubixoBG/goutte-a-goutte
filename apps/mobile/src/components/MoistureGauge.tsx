import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { colors, fonts } from '../theme';
import { useReduceMotion } from './motion';
import { Txt } from './Txt';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const R = 50;
const CIRCUMFERENCE = 2 * Math.PI * R;

// Jauge circulaire d'humidité du sol (0–100 %).
export function MoistureGauge({ value, color, textColor }: { value: number; color: string; textColor: string }) {
  const reduce = useReduceMotion();
  const progress = useState(() => new Animated.Value(reduce ? value : 0))[0];
  useEffect(() => {
    Animated.timing(progress, { toValue: value, duration: reduce ? 0 : 1200, useNativeDriver: false }).start();
  }, [value, reduce, progress]);
  const offset = progress.interpolate({ inputRange: [0, 100], outputRange: [CIRCUMFERENCE, 0], extrapolate: 'clamp' });
  const label = `${Math.round(value)} %`;

  return (
    <View style={styles.box} accessible accessibilityRole="image" accessibilityLabel={`Humidité du sol : ${label}`}>
      <Svg width={116} height={116} viewBox="0 0 116 116">
        <Circle cx={58} cy={58} r={R} fill="none" stroke="#EDE6DA" strokeWidth={11} />
        <AnimatedCircle
          cx={58}
          cy={58}
          r={R}
          fill="none"
          stroke={color}
          strokeWidth={11}
          strokeLinecap="round"
          strokeDasharray={`${CIRCUMFERENCE}`}
          strokeDashoffset={offset}
          transform="rotate(-90 58 58)"
        />
      </Svg>
      <View style={styles.center}>
        <Txt style={[styles.value, { color: textColor }]}>{label}</Txt>
        <Txt style={styles.caption}>humidité</Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: 116, height: 116 },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  value: { fontFamily: fonts.title, fontSize: 28 },
  caption: { fontFamily: fonts.bold, fontSize: 12, color: colors.textMuted },
});
