import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { confirmLogout } from '@/auth/confirm';
import { formatNumber, UNAVAILABLE } from '@/capabilities';
import { GardenScene } from '@/components/GardenScene';
import { Icon, type IconKey } from '@/components/Icon';
import { Card, TAB_BAR_SPACE } from '@/components/Layout';
import { MoistureGauge } from '@/components/MoistureGauge';
import { FadeIn, PulseDot } from '@/components/motion';
import { PumpControl } from '@/components/PumpControl';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { Txt, type } from '@/components/Txt';
import { WeatherCard } from '@/components/WeatherCard';
import { findAirSensor, findPump, findSoilProbe, has, isPumpOn, numeric } from '@/live/garden';
import { useLiveData } from '@/live/LiveDataProvider';
import { useQuery } from '@/hooks/useQuery';
import { colors, fonts, shadow } from '@/theme';
import { relativeTime, today } from '@/utils/time';

// Plage par défaut de la règle d'arrosage, si le résumé n'est pas disponible.
const DEFAULT_IDEAL = { min: 30, max: 45 };

// Message principal selon l'humidité et la plage idéale.
function soilMood(value: number, ideal: { min: number; max: number }) {
  const range = `Idéal entre ${ideal.min} et ${ideal.max} %.`;
  if (value < ideal.min) return { title: 'Le sol a soif', text: `${range} Il manque un peu d’eau.`, color: '#C8643B', textColor: colors.terraDark };
  if (value > ideal.max) return { title: 'Le sol est gorgé d’eau', text: `${range} Inutile d’arroser.`, color: colors.water, textColor: colors.waterDark };
  return { title: 'Le sol est bien hydraté', text: `${range} Tout va bien.`, color: colors.green, textColor: colors.greenDark };
}

export default function GardenScreen() {
  const { logout } = useAuth();
  const { devices, duration, reachable } = useLiveData();
  const list = devices.data ?? [];
  const soil = findSoilProbe(list);
  const air = findAirSensor(list);
  const pump = findPump(list);
  // Rechargé quand la pompe démarre ou s'arrête, et quand la connexion revient.
  const summary = useQuery(() => api.getGardenSummary(), [isPumpOn(pump), reachable]);
  const error = devices.error ?? summary.error;
  const s = reachable && !summary.error ? summary.data : undefined;
  // Valeurs temps réel uniquement : un capteur hors ligne donne « N/A », pas une vieille mesure.
  const moisture = numeric(soil, 'soil_moisture');
  const anyOnline = list.some((d) => d.online);
  const link = list.length === 0 && !error ? null : anyOnline ? { text: 'Jardin en ligne', color: colors.greenMid } : { text: 'Jardin hors ligne', color: colors.terraDark };
  const mood = moisture === null ? null : soilMood(moisture, s?.ideal ?? DEFAULT_IDEAL);
  const month = {
    water: typeof s?.month.waterLiters === 'number' ? `≈ ${formatNumber(s.month.waterLiters, 'L')}` : UNAVAILABLE,
    energy: typeof s?.month.energyKwh === 'number' ? formatNumber(s.month.energyKwh, 'kWh') : UNAVAILABLE,
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE }}>
      <View style={styles.hero}>
        <GardenScene height={270} />
        <View style={styles.header}>
          <View style={{ flexShrink: 1 }}>
            <Txt style={styles.date}>{today()}</Txt>
            <Txt style={type.h1} accessibilityRole="header">
              Mon jardin
            </Txt>
          </View>
          <View style={styles.headerRight}>
            {link && (
              <View style={styles.linkPill} accessible accessibilityLabel={link.text}>
                <PulseDot color={link.color} />
                <Txt style={[styles.linkText, { color: link.color }]}>{link.text}</Txt>
              </View>
            )}
            <Pressable style={styles.iconButton} onPress={() => confirmLogout(logout)} accessibilityRole="button" accessibilityLabel="Se déconnecter">
              <Icon name="logout" color={colors.greenDarker} />
            </Pressable>
          </View>
        </View>
      </View>

      <View style={styles.body}>
        {!error && ((devices.loading && !devices.data) || (summary.loading && !summary.data)) ? (
          <LoadingState label="On regarde le jardin…" />
        ) : (
          <>
            <FadeIn>
              <View style={styles.soilCard} accessibilityLabel="État du sol du potager">
                {moisture !== null && mood ? (
                  <>
                    <MoistureGauge value={moisture} color={mood.color} textColor={mood.textColor} />
                    <View style={styles.soilText}>
                      <Txt style={type.eyebrow}>{soil?.zone ?? 'Potager'}</Txt>
                      <Txt style={styles.mood}>{mood.title}</Txt>
                      <Txt style={{ fontSize: 14 }}>{mood.text}</Txt>
                      {soil && <Txt style={type.small}>Mesuré {relativeTime(soil.lastSeen)}</Txt>}
                    </View>
                  </>
                ) : (
                  <View style={styles.soilText}>
                    <Txt style={type.eyebrow}>Humidité du sol</Txt>
                    <Txt style={styles.mood}>{UNAVAILABLE}</Txt>
                    <Txt>
                      {!reachable
                        ? 'Le jardin n’est pas joignable pour le moment.'
                        : !soil
                          ? 'Aucune sonde de sol : appairez-en une au terminal, elle apparaîtra ici toute seule.'
                          : soil.online
                            ? 'La sonde n’a pas encore envoyé de mesure.'
                            : `La sonde ou le terminal ne répond plus (dernier message ${relativeTime(soil.lastSeen)}).`}
                    </Txt>
                  </View>
                )}
              </View>
            </FadeIn>

            {Boolean(error) && (
              <ErrorState
                error={error}
                onRetry={() => {
                  devices.reload();
                  summary.reload();
                }}
              />
            )}

            {s && s.nextWatering.status !== 'none' && (
              <FadeIn delay={100}>
                <View style={styles.forecast} accessible accessibilityRole="summary">
                  <Icon name={s.nextWatering.status === 'postponed' ? 'rain' : 'drop'} color="#BFE0F2" size={30} />
                  <View style={{ flexShrink: 1 }}>
                    <Txt style={styles.forecastTitle}>
                      {s.nextWatering.status === 'postponed' ? 'Arrosage automatique reporté' : 'Arrosage automatique prévu'}
                    </Txt>
                    {s.nextWatering.reason && <Txt style={styles.forecastText}>{s.nextWatering.reason}</Txt>}
                  </View>
                </View>
              </FadeIn>
            )}

            <WeatherCard reachable={reachable} />

            <FadeIn delay={200} style={styles.measures}>
              <MeasureTile label="Température de l’air" value={numeric(air, 'temperature')} seen={air?.lastSeen} unit="°C" icon="thermo" tint={colors.terraPale} color={colors.terraDark} />
              <MeasureTile label="Humidité de l’air" value={numeric(air, 'humidity')} seen={air?.lastSeen} unit="%" icon="drop" tint={colors.waterPale} color={colors.waterDark} />
              {/* Toutes les sondes de sol ne mesurent pas la température. */}
              {soil && has(soil, 'temperature') && (
                <MeasureTile label="Température du sol" value={numeric(soil, 'temperature')} seen={soil.lastSeen} unit="°C" icon="thermo" tint={colors.greenPale} color={colors.greenMid} />
              )}
            </FadeIn>

            <FadeIn delay={300}>
              {pump ? (
                <PumpControl device={pump.device} capability={pump.capability} duration={duration} variant="hero" />
              ) : (
                <EmptyState title={`Pompe : ${UNAVAILABLE}`} message={reachable ? 'Branchez la pompe sur une prise connectée appairée au terminal.' : 'Le jardin n’est pas joignable pour le moment.'} />
              )}
            </FadeIn>

            <FadeIn delay={400}>
                <Card style={{ gap: 12 }}>
                  <Txt style={type.strong}>Ce mois-ci</Txt>
                  <View style={styles.tempRow}>
                    <View style={styles.flex1}>
                      <Txt style={[styles.month, { color: colors.waterDark }]}>
                        {month.water}
                      </Txt>
                      <Txt style={type.small}>d’eau, estimée</Txt>
                    </View>
                    <View style={styles.flex1}>
                      <Txt style={[styles.month, { color: colors.greenMid }]}>
                        {month.energy}
                      </Txt>
                      <Txt style={type.small}>d’électricité, mesurée</Txt>
                    </View>
                  </View>
                </Card>
            </FadeIn>
          </>
        )}
      </View>
    </ScrollView>
  );
}

type MeasureProps = { label: string; value: number | null; seen?: string; unit: string; icon: IconKey; tint: string; color: string };

function MeasureTile({ label, value, seen, unit, icon, tint, color }: MeasureProps) {
  const text = value === null ? UNAVAILABLE : formatNumber(value, unit);
  const when = value !== null && seen ? relativeTime(seen) : null;
  return (
    <Card style={styles.tempTile}>
      <View style={[styles.tempIcon, { backgroundColor: tint }]}>
        <Icon name={icon} color={color} />
      </View>
      <View style={styles.tileText} accessible accessibilityLabel={`${label} : ${text}${when ? `, mesuré ${when}` : ''}`}>
        <Txt style={[styles.tempValue, value === null && styles.unavailable]}>{text}</Txt>
        <Txt style={type.small}>{label}</Txt>
        {when && <Txt style={type.small}>{when}</Txt>}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  hero: { height: 270 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: 20, paddingTop: 22, gap: 8 },
  date: { fontFamily: fonts.bold, color: '#1C3F5C' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  linkPill: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: 'rgba(251,250,245,0.85)' },
  linkText: { fontFamily: fonts.heavy, fontSize: 14 },
  iconButton: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(251,250,245,0.85)' },
  body: { marginTop: -96, paddingHorizontal: 16, gap: 14 },
  soilCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    padding: 18,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.white,
    backgroundColor: 'rgba(251,250,245,0.95)',
    ...shadow,
  },
  soilText: { flex: 1, gap: 6 },
  mood: { fontFamily: fonts.title, fontSize: 23, color: colors.greenDarker },
  forecast: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, backgroundColor: colors.waterDark },
  forecastTitle: { fontFamily: fonts.heavy, fontSize: 16, color: colors.white },
  forecastText: { fontSize: 14, color: '#EAF3FA', marginTop: 4 },
  tempRow: { flexDirection: 'row', gap: 12 },
  flex1: { flex: 1, gap: 4 },
  measures: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tempTile: { flexGrow: 1, flexBasis: '45%', flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  tileText: { flex: 1 },
  unavailable: { fontSize: 15, color: colors.textMuted },
  tempIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tempValue: { fontFamily: fonts.heavy, fontSize: 21, color: colors.greenDarker },
  month: { fontFamily: fonts.title, fontSize: 26 },
});
