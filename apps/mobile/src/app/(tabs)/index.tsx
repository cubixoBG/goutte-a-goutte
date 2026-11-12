import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { confirmLogout } from '@/auth/confirm';
import { formatNumber } from '@/capabilities';
import { GardenScene } from '@/components/GardenScene';
import { Icon } from '@/components/Icon';
import { Card, TAB_BAR_SPACE } from '@/components/Layout';
import { MoistureGauge } from '@/components/MoistureGauge';
import { FadeIn, PulseDot } from '@/components/motion';
import { PumpControl } from '@/components/PumpControl';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { Txt, type } from '@/components/Txt';
import { findAirSensor, findPump, findSoilProbe, numeric } from '@/live/garden';
import { useLiveData } from '@/live/LiveDataProvider';
import { useQuery } from '@/hooks/useQuery';
import { colors, fonts, shadow } from '@/theme';
import { today } from '@/utils/time';

// Message principal selon l'humidité et la plage idéale.
function soilMood(value: number, ideal: { min: number; max: number }) {
  const range = `Idéal entre ${ideal.min} et ${ideal.max} %.`;
  if (value < ideal.min) return { title: 'Le sol a soif', text: `${range} Il manque un peu d’eau.`, color: '#C8643B', textColor: colors.terraDark };
  if (value > ideal.max) return { title: 'Le sol est gorgé d’eau', text: `${range} Inutile d’arroser.`, color: colors.water, textColor: colors.waterDark };
  return { title: 'Le sol est bien hydraté', text: `${range} Tout va bien.`, color: colors.green, textColor: colors.greenDark };
}

export default function GardenScreen() {
  const { logout } = useAuth();
  const { devices, duration } = useLiveData();
  const summary = useQuery(() => api.getGardenSummary(), []);

  const list = devices.data ?? [];
  const soil = findSoilProbe(list);
  const air = findAirSensor(list);
  const pump = findPump(list);
  const s = summary.data;
  // Valeurs temps réel des capteurs, sinon celles du résumé.
  const moisture = numeric(soil, 'soil_moisture') ?? s?.soilMoisture ?? null;
  const soilTemp = numeric(soil, 'temperature') ?? s?.soilTemperature ?? null;
  const airTemp = numeric(air, 'temperature') ?? s?.airTemperature ?? null;
  const anyOnline = list.some((d) => d.online);
  const link = list.length === 0 ? null : anyOnline ? { text: 'Jardin en ligne', color: colors.greenMid } : { text: 'Jardin hors ligne', color: colors.terraDark };
  const mood = moisture !== null && s ? soilMood(moisture, s.ideal) : null;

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
        {(devices.loading || summary.loading) && !devices.data ? (
          <LoadingState label="On regarde le jardin…" />
        ) : devices.error || summary.error ? (
          <ErrorState
            error={devices.error ?? summary.error}
            onRetry={() => {
              devices.reload();
              summary.reload();
            }}
          />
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
                    </View>
                  </>
                ) : (
                  <View style={styles.soilText}>
                    <Txt style={styles.mood}>Aucune sonde de sol</Txt>
                    <Txt>Appairez une sonde d’humidité au terminal : elle apparaîtra ici toute seule.</Txt>
                  </View>
                )}
              </View>
            </FadeIn>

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

            <FadeIn delay={200} style={styles.tempRow}>
              <TempTile label="Sol" value={soilTemp} tint={colors.greenPale} color={colors.greenMid} />
              <TempTile label="Air" value={airTemp} tint={colors.terraPale} color={colors.terraDark} />
            </FadeIn>

            <FadeIn delay={300}>
              {pump ? (
                <PumpControl device={pump.device} capability={pump.capability} duration={duration} variant="hero" />
              ) : (
                <EmptyState title="Aucune pompe" message="Branchez la pompe sur une prise connectée appairée au terminal." />
              )}
            </FadeIn>

            {s && (
              <FadeIn delay={400}>
                <Card style={{ gap: 12 }}>
                  <Txt style={type.strong}>Ce mois-ci</Txt>
                  <View style={styles.tempRow}>
                    <View style={styles.flex1}>
                      <Txt style={[styles.month, { color: colors.waterDark }]}>
                        {s.month.waterLiters === null ? '—' : `≈ ${formatNumber(s.month.waterLiters, 'L')}`}
                      </Txt>
                      <Txt style={type.small}>d’eau, estimée</Txt>
                    </View>
                    <View style={styles.flex1}>
                      <Txt style={[styles.month, { color: colors.greenMid }]}>
                        {s.month.energyKwh === null ? '—' : formatNumber(s.month.energyKwh, 'kWh')}
                      </Txt>
                      <Txt style={type.small}>d’électricité, mesurée</Txt>
                    </View>
                  </View>
                </Card>
              </FadeIn>
            )}
          </>
        )}
      </View>
    </ScrollView>
  );
}

function TempTile({ label, value, tint, color }: { label: string; value: number | null; tint: string; color: string }) {
  const text = value === null ? '—' : formatNumber(value, '°C');
  return (
    <Card style={[styles.flex1, styles.tempTile]}>
      <View style={[styles.tempIcon, { backgroundColor: tint }]}>
        <Icon name="thermo" color={color} />
      </View>
      <View accessible accessibilityLabel={`Température ${label === 'Sol' ? 'du sol' : 'de l’air'} : ${text}`}>
        <Txt style={styles.tempValue}>{text}</Txt>
        <Txt style={type.small}>{label}</Txt>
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
  tempTile: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  tempIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tempValue: { fontFamily: fonts.heavy, fontSize: 21, color: colors.greenDarker },
  month: { fontFamily: fonts.title, fontSize: 26 },
});
