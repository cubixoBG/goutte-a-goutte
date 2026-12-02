// Animations sobres, coupées si l'utilisateur a activé « Réduire les animations ».
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, type StyleProp, type ViewStyle } from 'react-native';

export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce, () => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

/** Apparition en fondu + légère montée, décalée de `delay` ms. */
export function FadeIn({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const progress = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (reduce) return progress.setValue(1);
    Animated.timing(progress, { toValue: 1, duration: 450, delay, useNativeDriver: true }).start();
  }, [reduce, delay, progress]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });
  return <Animated.View style={[style, { opacity: progress, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

/** Point qui « respire » pour signaler un état vivant (en ligne, arrosage en cours). */
export function PulseDot({ color, size = 8 }: { color: string; size?: number }) {
  const reduce = useReduceMotion();
  const scale = useState(() => new Animated.Value(1))[0];
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.6, duration: 800, useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1, duration: 800, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, scale]);
  return (
    <Animated.View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, transform: [{ scale }] }}
      importantForAccessibility="no"
    />
  );
}
