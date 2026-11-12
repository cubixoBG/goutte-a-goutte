import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { ApiError, api, TERMINAL_CODE, TERMINAL_NAME_MAX, userMessage } from '@/api';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Layout';
import { FadeIn } from '@/components/motion';
import { Txt, type } from '@/components/Txt';
import { useLiveData } from '@/live/LiveDataProvider';
import { colors, fonts } from '@/theme';

const STEPS = [
  'Branchez le terminal près du jardin.',
  'Attendez que son voyant reste allumé (environ 1 minute).',
  'Entrez le code inscrit sous le boîtier.',
];

export default function ClaimTerminalScreen() {
  const { devices } = useLiveData();
  const [code, setCode] = useState('');
  const [name, setName] = useState('Terminal du jardin');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (loading) return;
    const trimmedName = name.trim();
    if (!TERMINAL_CODE.test(code)) return setError('Le code doit avoir la forme GAG-XXXX-XXXX.');
    if (trimmedName.length === 0 || trimmedName.length > TERMINAL_NAME_MAX) {
      return setError(`Donnez un nom au terminal (${TERMINAL_NAME_MAX} caractères maximum).`);
    }
    setError(null);
    setLoading(true);
    try {
      await api.claimTerminal(code, trimmedName);
      devices.reload();
      setDone(true);
    } catch (e) {
      const known = e instanceof ApiError && (e.kind === 'notFound' || e.kind === 'conflict' || e.kind === 'invalidRequest');
      setError(known ? 'Ce code n’est pas reconnu ou il est déjà utilisé.' : userMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/reglages'));

  if (done) {
    return (
      <Screen>
        <FadeIn style={styles.success}>
          <Svg width={120} height={120} viewBox="0 0 120 120" accessible={false}>
            <Circle cx={60} cy={60} r={40} fill={colors.greenMid} />
            <Path d="M44 61l11 11 22-24" fill="none" stroke={colors.cream} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
          <Txt style={[type.h1, { fontSize: 28, textAlign: 'center' }]} accessibilityRole="header">
            Terminal connecté
          </Txt>
          <Txt style={{ textAlign: 'center', fontSize: 16 }}>
            Le terminal du jardin envoie ses mesures. Les capteurs déjà appairés apparaissent dans l’onglet Capteurs.
          </Txt>
          <Button label="Voir les capteurs" onPress={() => router.navigate('/capteurs')} style={styles.stretch} />
          <Button label="Retour aux réglages" variant="link" onPress={back} style={styles.stretch} />
        </FadeIn>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen glow={colors.border}>
        <Pressable onPress={back} style={styles.back} accessibilityRole="button" accessibilityLabel="Retour aux réglages">
          <Icon name="back" color={colors.greenDark} />
          <Txt style={styles.backText}>Réglages</Txt>
        </Pressable>
        <Txt style={[type.h1, { fontSize: 28 }]} accessibilityRole="header">
          Connecter un terminal
        </Txt>
        <View style={{ gap: 10 }} accessibilityRole="list">
          {STEPS.map((step, i) => (
            <View key={step} style={styles.step} accessible accessibilityLabel={`Étape ${i + 1} : ${step}`}>
              <View style={styles.stepNumber}>
                <Txt style={styles.stepNumberText}>{i + 1}</Txt>
              </View>
              <Txt style={{ flex: 1 }}>{step}</Txt>
            </View>
          ))}
        </View>

        <View style={styles.field}>
          <Txt style={styles.label} nativeID="codeLabel">
            Code du terminal
          </Txt>
          <TextInput
            value={code}
            // Majuscules imposées : le code est insensible à la casse pour l'utilisateur.
            onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
            style={[styles.input, styles.code]}
            placeholder="GAG-XXXX-XXXX"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            maxLength={13}
            accessibilityLabel="Code du terminal, format GAG tiret quatre caractères tiret quatre caractères"
            accessibilityLabelledBy="codeLabel"
          />
        </View>
        <View style={styles.field}>
          <Txt style={styles.label} nativeID="nameLabel">
            Nom du terminal
          </Txt>
          <TextInput
            value={name}
            onChangeText={setName}
            style={styles.input}
            placeholder="Terminal du jardin"
            placeholderTextColor={colors.textMuted}
            maxLength={TERMINAL_NAME_MAX}
            accessibilityLabel="Nom du terminal"
            accessibilityLabelledBy="nameLabel"
          />
        </View>
        {error && (
          <Txt style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="assertive">
            {error}
          </Txt>
        )}
        <Button label="Associer le terminal" onPress={submit} loading={loading} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 8, paddingRight: 14, borderRadius: 14, backgroundColor: 'rgba(251,250,245,0.8)' },
  backText: { fontFamily: fonts.heavy, fontSize: 16, color: colors.greenDark },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.creamLight },
  stepNumber: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.greenDarker, alignItems: 'center', justifyContent: 'center' },
  stepNumberText: { color: colors.cream, fontFamily: fonts.heavy },
  field: { gap: 6 },
  label: { fontFamily: fonts.heavy, color: colors.greenDarker },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: 14,
    paddingHorizontal: 16,
    fontSize: 17,
    fontFamily: fonts.regular,
    backgroundColor: colors.white,
    color: colors.greenDarker,
  },
  code: { fontSize: 19, letterSpacing: 2 },
  error: { color: colors.terraDark, fontFamily: fonts.bold },
  success: { alignItems: 'center', gap: 14, paddingTop: 80 },
  stretch: { alignSelf: 'stretch' },
});
