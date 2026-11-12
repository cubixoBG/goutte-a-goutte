// Charte de la maquette. Le bleu est réservé à ce qui concerne l'eau.
export const colors = {
  green: '#3A8254',
  greenDark: '#245A3A',
  greenDarker: '#1E3A2C',
  greenSoft: '#DCEDE1',
  greenPale: '#E3EFE6',
  greenMid: '#2D5A40',
  cream: '#F5F2E8',
  creamLight: '#FBFAF5',
  water: '#2E7DB5',
  waterDark: '#1C5480',
  waterPale: '#E3EEF6',
  terra: '#B4532C',
  terraDark: '#9A4422',
  terraPale: '#F7E3D6',
  peach: '#F5C9A8',
  text: '#3F4A44',
  textMuted: '#5E6862',
  border: '#E3E7E0',
  inputBorder: '#7C8680',
  white: '#FFFFFF',
} as const;

export const fonts = {
  title: 'Fredoka_600SemiBold',
  regular: 'NunitoSans_400Regular',
  semibold: 'NunitoSans_600SemiBold',
  bold: 'NunitoSans_700Bold',
  heavy: 'NunitoSans_800ExtraBold',
} as const;

export const radius = { card: 22, button: 16, pill: 999 } as const;

// Ombre douce commune aux cartes.
export const shadow = {
  shadowColor: '#1E3A2C',
  shadowOpacity: 0.08,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 6 },
  elevation: 2,
} as const;
