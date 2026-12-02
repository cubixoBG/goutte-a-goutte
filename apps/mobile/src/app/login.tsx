import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ApiError, emailSchema, userMessage } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/Button';
import { GardenScene } from '@/components/GardenScene';
import { Logo } from '@/components/Logo';
import { FadeIn } from '@/components/motion';
import { Txt, type } from '@/components/Txt';
import { colors, fonts, shadow } from '@/theme';

export default function LoginScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (loading) return;
    // Le mot de passe n'est pas « trimé » : un espace peut en faire partie.
    if (!emailSchema.safeParse(email.trim()).success) return setError('Entrez une adresse e-mail valide.');
    if (password.length === 0) return setError('Entrez votre mot de passe.');
    setError(null);
    setLoading(true);
    try {
      await login(email.trim(), password);
    } catch (e) {
      setError(e instanceof ApiError && e.kind === 'unauthorized' ? 'E-mail ou mot de passe incorrect.' : userMessage(e));
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <View style={styles.hero}>
          <GardenScene height={340} />
          <View style={styles.heroText}>
            <Logo />
            <Txt style={styles.title} accessibilityRole="header">
              Goutte à Goutte
            </Txt>
            <Txt style={styles.tagline}>Votre jardin, arrosé au bon moment.</Txt>
          </View>
        </View>

        <FadeIn delay={150} style={styles.card}>
          <View style={styles.field}>
            <Txt style={styles.label} nativeID="emailLabel">
              Adresse e-mail
            </Txt>
            <TextInput
              value={email}
              onChangeText={setEmail}
              style={styles.input}
              placeholder="vous@exemple.fr"
              placeholderTextColor={colors.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              maxLength={254}
              accessibilityLabel="Adresse e-mail"
              accessibilityLabelledBy="emailLabel"
            />
          </View>
          <View style={styles.field}>
            <Txt style={styles.label} nativeID="passwordLabel">
              Mot de passe
            </Txt>
            <TextInput
              value={password}
              onChangeText={setPassword}
              style={styles.input}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              textContentType="password"
              maxLength={256}
              onSubmitEditing={submit}
              accessibilityLabel="Mot de passe"
              accessibilityLabelledBy="passwordLabel"
            />
          </View>
          {error && (
            <Txt style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="assertive">
              {error}
            </Txt>
          )}
          <Button label="Se connecter" onPress={submit} loading={loading} />
        </FadeIn>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  scroll: { paddingBottom: 32 },
  hero: { height: 340 },
  heroText: { paddingTop: 56, paddingHorizontal: 28, gap: 14 },
  title: { ...type.h1, fontSize: 36 },
  tagline: { fontFamily: fonts.semibold, fontSize: 17, color: colors.greenDarker },
  card: {
    marginTop: -40,
    marginHorizontal: 16,
    padding: 20,
    gap: 16,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.white,
    backgroundColor: colors.creamLight,
    ...shadow,
  },
  field: { gap: 6 },
  label: { fontFamily: fonts.bold, color: colors.greenDarker },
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
  error: { color: colors.terraDark, fontFamily: fonts.bold },
});
