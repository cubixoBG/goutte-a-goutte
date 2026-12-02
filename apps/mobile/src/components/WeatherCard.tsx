import { router, useFocusEffect } from 'expo-router';
import { useEffect } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { api } from '../api';
import { formatNumber, UNAVAILABLE } from '../capabilities';
import { useQuery } from '../hooks/useQuery';
import { colors, fonts } from '../theme';
import { relativeTime } from '../utils/time';
import { describeRain, describeWeather } from '../utils/weather';
import { Button } from './Button';
import { Icon } from './Icon';
import { Card } from './Layout';
import { Txt, type } from './Txt';

const REFRESH_MS = 15 * 60_000;

// Météo du jardin (et non du téléphone), fournie par l'API.
export function WeatherCard({ reachable }: { reachable: boolean }) {
  const { data, error, loading, reload } = useQuery(() => api.getWeather(), [reachable]);

  // Au retour sur l'accueil : la position vient peut-être d'être enregistrée dans Réglages.
  useFocusEffect(reload);
  useEffect(() => {
    const timer = setInterval(reload, REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);

  if (!data && loading && !error) return null;

  if (reachable && !error && data && !data.located) {
    return (
      <Card style={styles.card}>
        <Txt style={type.strong}>Météo du jardin</Txt>
        <Txt>Enregistrez la position du jardin pour voir la météo et reporter l’arrosage automatique s’il va pleuvoir.</Txt>
        <Button label="Ajouter la position" variant="outline" onPress={() => router.navigate('/reglages')} />
      </Card>
    );
  }

  // Hors connexion ou en erreur : une ancienne météo ne doit pas passer pour l'actuelle.
  const weather = reachable && !error ? data?.weather : null;
  const { label, icon } = describeWeather(weather?.code ?? null);
  const temperature = typeof weather?.temperature === 'number' ? formatNumber(weather.temperature, '°C') : UNAVAILABLE;
  const description = weather ? `${label}. ${describeRain(weather.rainMm)}.` : 'La météo est indisponible pour le moment.';

  return (
    <Card style={styles.card}>
      <View style={styles.row} accessible accessibilityLabel={`Météo du jardin : ${temperature}. ${description}`}>
        <View style={styles.icon}>
          <Icon name={icon} color={colors.waterDark} size={28} />
        </View>
        <View style={styles.text}>
          <Txt style={type.strong}>Météo du jardin</Txt>
          <Txt style={{ fontSize: 14 }}>{description}</Txt>
        </View>
        <Txt style={weather ? styles.temperature : type.small}>{temperature}</Txt>
      </View>
      <View style={styles.footer}>
        {weather && <Txt style={type.small}>Mise à jour {relativeTime(weather.updatedAt)}</Txt>}
        {/* Lien demandé par la licence des données. */}
        <Pressable
          onPress={() => void Linking.openURL('https://open-meteo.com/').catch(() => {})}
          accessibilityRole="link"
          accessibilityLabel="Données météo par Open-Meteo.com, ouvre le navigateur"
          style={styles.link}>
          <Txt style={[type.small, styles.linkText]}>Données : Open-Meteo.com</Txt>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.waterPale },
  text: { flex: 1, gap: 2 },
  temperature: { fontFamily: fonts.title, fontSize: 24, color: colors.waterDark },
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: colors.waterDark, textDecorationLine: 'underline' },
});
