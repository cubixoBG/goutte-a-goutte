import { StyleSheet, Text, type TextProps } from 'react-native';

import { colors, fonts } from '../theme';

// Texte de base : police et couleur de la charte. La taille suit le réglage du téléphone (allowFontScaling).
export function Txt({ style, ...props }: TextProps) {
  return <Text {...props} style={[styles.base, style]} />;
}

export const type = StyleSheet.create({
  h1: { fontFamily: fonts.title, fontSize: 32, color: colors.greenDarker },
  h2: { fontFamily: fonts.title, fontSize: 21, color: colors.greenDarker },
  eyebrow: { fontFamily: fonts.heavy, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase', color: colors.greenMid },
  strong: { fontFamily: fonts.heavy, fontSize: 16, color: colors.greenDarker },
  small: { fontSize: 14, color: colors.textMuted },
  value: { fontFamily: fonts.title, fontSize: 22, color: colors.greenDarker },
});

const styles = StyleSheet.create({
  base: { fontFamily: fonts.regular, fontSize: 15, color: colors.text },
});
