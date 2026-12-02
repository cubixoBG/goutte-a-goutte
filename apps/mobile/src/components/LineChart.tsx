// Courbe d'historique dessinée avec react-native-svg (pas de bibliothèque de graphiques).
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Polygon, Polyline, Stop } from 'react-native-svg';

import type { HistoryPoint } from '../api';
import { colors } from '../theme';

const HEIGHT = 160;
const PAD = 8;

type Props = {
  points: HistoryPoint[];
  min?: number;
  max?: number;
  threshold?: number;
  accessibilityLabel: string;
};

export function LineChart({ points, min, max, threshold, accessibilityLabel }: Props) {
  const [width, setWidth] = useState(0);
  const values = points.map((p) => p.value);
  // Échelle : bornes de la capacité si connues, sinon celles des données avec une marge.
  let lo = min ?? Math.min(...values, threshold ?? Infinity);
  let hi = max ?? Math.max(...values, threshold ?? -Infinity);
  if (min === undefined || max === undefined) {
    const margin = Math.max(1, (hi - lo) * 0.15);
    if (min === undefined) lo -= margin;
    if (max === undefined) hi += margin;
  }

  const first = points.length ? Date.parse(points[0].ts) : 0;
  const span = points.length > 1 ? Date.parse(points[points.length - 1].ts) - first : 1;
  const x = (ts: string) => PAD + ((Date.parse(ts) - first) / span) * (width - 2 * PAD);
  const y = (v: number) => HEIGHT - PAD - ((v - lo) / (hi - lo || 1)) * (HEIGHT - 2 * PAD);
  const coords = points.map((p) => `${x(p.ts).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];

  return (
    <View
      style={styles.box}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}>
      {width > 0 && last && (
        <Svg width={width} height={HEIGHT}>
          <Defs>
            <LinearGradient id="area" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.green} stopOpacity={0.35} />
              <Stop offset="1" stopColor={colors.green} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Line x1={PAD} y1={HEIGHT - PAD} x2={width - PAD} y2={HEIGHT - PAD} stroke={colors.border} />
          {threshold !== undefined && (
            <Line x1={PAD} y1={y(threshold)} x2={width - PAD} y2={y(threshold)} stroke={colors.terra} strokeWidth={2} strokeDasharray="6 5" />
          )}
          <Polygon points={`${coords} ${x(last.ts)},${HEIGHT - PAD} ${PAD},${HEIGHT - PAD}`} fill="url(#area)" />
          <Polyline points={coords} fill="none" stroke="#2D6B45" strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" />
          <Circle cx={x(last.ts)} cy={y(last.value)} r={5} fill="#2D6B45" />
        </Svg>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ box: { height: HEIGHT, width: '100%' } });
