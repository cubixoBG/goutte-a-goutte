// Briques de mise en page communes aux écrans.
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, fonts, shadow } from '../theme';
import { TopGlow } from './GardenScene';
import { Txt, type } from './Txt';

// Espace réservé sous le contenu pour la barre d'onglets flottante.
export const TAB_BAR_SPACE = 110;

export function Screen({ children, glow, header }: { children: ReactNode; glow?: string; header?: ReactNode }) {
  return (
    <View style={styles.screen}>
      {glow && <TopGlow color={glow} />}
      <ScrollView contentContainerStyle={styles.content}>
        {header}
        <View style={styles.stack}>{children}</View>
      </ScrollView>
    </View>
  );
}

export function ScreenTitle({ eyebrow, title, eyebrowColor }: { eyebrow: string; title: string; eyebrowColor?: string }) {
  return (
    <View>
      <Txt style={[type.eyebrow, eyebrowColor ? { color: eyebrowColor } : null]}>{eyebrow}</Txt>
      <Txt style={type.h1} accessibilityRole="header">
        {title}
      </Txt>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Pill({ text, tone }: { text: string; tone: 'ok' | 'warn' }) {
  const ok = tone === 'ok';
  return (
    <View style={[styles.pill, { backgroundColor: ok ? colors.greenPale : colors.terraPale }]}>
      <Txt style={[styles.pillText, { color: ok ? colors.greenMid : colors.terraDark }]}>{text}</Txt>
    </View>
  );
}

/** Ligne « libellé : valeur » des cartes d'informations. */
export function InfoRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.infoRow, !last && styles.infoBorder]} accessible accessibilityLabel={`${label} : ${value}`}>
      <Txt style={{ color: colors.textMuted }}>{label}</Txt>
      <Txt style={[type.strong, styles.infoValue]}>{value}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  content: { paddingHorizontal: 18, paddingTop: 26, paddingBottom: TAB_BAR_SPACE },
  stack: { gap: 14 },
  card: {
    backgroundColor: colors.creamLight,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
    padding: 16,
    ...shadow,
  },
  pill: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  pillText: { fontSize: 12, fontFamily: fonts.heavy },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 12 },
  infoBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  infoValue: { fontSize: 15, flexShrink: 1, textAlign: 'right' },
});
