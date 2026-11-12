import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { api, type Period } from '@/api';
import { capabilityLabel, describeDevice, formatNumber, formatValue, isFeatured, primaryCapability } from '@/capabilities';
import { DeviceTile } from '@/components/DeviceTile';
import { Icon } from '@/components/Icon';
import { Card, InfoRow, Pill, Screen } from '@/components/Layout';
import { LineChart } from '@/components/LineChart';
import { FadeIn } from '@/components/motion';
import { Segmented } from '@/components/Segmented';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { Txt, type } from '@/components/Txt';
import { useQuery } from '@/hooks/useQuery';
import { useLiveData } from '@/live/LiveDataProvider';
import { colors, fonts } from '@/theme';
import { axisLabels, relativeTime } from '@/utils/time';

const PERIODS: { value: Period; label: string }[] = [
  { value: '24h', label: '24 h' },
  { value: '7d', label: '7 jours' },
];

export default function SensorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { devices } = useLiveData();
  const device = devices.data?.find((d) => d.id === id);

  const primary = device && primaryCapability(device);
  // Seules les capacités numériques ont une courbe (la batterie est affichée à part).
  const chartCaps = device?.capabilities.filter((c) => c.type === 'numeric' && isFeatured(c) && c.name !== 'battery') ?? [];
  const [chosen, setChosen] = useState<string>();
  const [period, setPeriod] = useState<Period>('24h');
  const selected = chartCaps.find((c) => c.name === chosen) ?? chartCaps.find((c) => c.name === primary?.name) ?? chartCaps[0];

  const history = useQuery(
    () => (device && selected ? api.getHistory(device.id, selected.name, period) : Promise.resolve([])),
    [device?.id, selected?.name, period],
  );
  // Seuil d'arrosage affiché sur la courbe d'humidité du sol.
  const summary = useQuery(() => (selected?.name === 'soil_moisture' ? api.getGardenSummary() : Promise.resolve(null)), [selected?.name]);

  const back = (
    <Pressable onPress={() => router.back()} style={styles.back} accessibilityRole="button" accessibilityLabel="Retour aux capteurs">
      <Icon name="back" color={colors.greenDark} />
      <Txt style={styles.backText}>Capteurs</Txt>
    </Pressable>
  );

  if (!device) {
    return (
      <Screen glow="#DDEBE0">
        {back}
        {devices.loading ? (
          <LoadingState />
        ) : devices.error ? (
          <ErrorState error={devices.error} onRetry={devices.reload} />
        ) : (
          <EmptyState title="Capteur introuvable" message="Il a peut-être été retiré du terminal." />
        )}
      </Screen>
    );
  }

  const points = history.data ?? [];
  const values = points.map((p) => p.value);
  const unit = selected?.unit;
  const fmt = (v: number) => formatNumber(v, unit);
  const periodText = period === '24h' ? '24 heures' : '7 jours';
  const otherValues = device.capabilities.filter((c) => isFeatured(c) && c.name !== 'battery');

  return (
    <Screen glow={primary?.name === 'soil_moisture' ? '#F3E1D3' : '#DDEBE0'}>
      {back}
      <FadeIn style={styles.titleRow}>
        <DeviceTile capability={primary} size={60} />
        <View style={{ flex: 1 }}>
          <Txt style={[type.h1, { fontSize: 26 }]} accessibilityRole="header">
            {device.name}
          </Txt>
          <Txt style={{ fontSize: 14 }}>{describeDevice(device)}</Txt>
        </View>
      </FadeIn>

      <View style={styles.nowRow} accessible accessibilityLabel={`${primary ? capabilityLabel(primary.name) : 'Valeur'} : ${primary ? formatValue(primary, device.state[primary.name]) : '—'}, ${device.online ? 'en ligne' : 'hors ligne'}`}>
        <Txt style={styles.now}>{primary ? formatValue(primary, device.state[primary.name]) : '—'}</Txt>
        <Pill text={device.online ? 'En ligne' : 'Hors ligne'} tone={device.online ? 'ok' : 'warn'} />
      </View>

      {selected && (
        <>
          {chartCaps.length > 1 && (
            <Segmented label="Mesure affichée" options={chartCaps.map((c) => ({ value: c.name, label: capabilityLabel(c.name) }))} value={selected.name} onChange={setChosen} />
          )}
          <Segmented label="Période" options={PERIODS} value={period} onChange={setPeriod} />

          <Card style={{ gap: 6, paddingHorizontal: 12 }}>
            {history.loading ? (
              <LoadingState label="Chargement de l’historique…" />
            ) : history.error ? (
              <ErrorState error={history.error} onRetry={history.reload} />
            ) : points.length < 2 ? (
              <Txt style={styles.noData}>Pas encore assez de mesures sur cette période.</Txt>
            ) : (
              <>
                <LineChart
                  points={points}
                  min={selected.min}
                  max={selected.max}
                  threshold={summary.data?.ideal.min}
                  accessibilityLabel={`Courbe de ${capabilityLabel(selected.name).toLowerCase()} sur ${periodText}, de ${fmt(Math.min(...values))} à ${fmt(Math.max(...values))}`}
                />
                <View style={styles.axis} importantForAccessibility="no-hide-descendants">
                  {axisLabels(period).map((l, i) => (
                    <Txt key={`${l}-${i}`} style={type.small}>
                      {l}
                    </Txt>
                  ))}
                </View>
                {summary.data && (
                  <View style={styles.legend}>
                    <View style={styles.dash} />
                    <Txt style={{ fontSize: 14, color: colors.terraDark }}>Seuil d’arrosage à {summary.data.ideal.min} %</Txt>
                  </View>
                )}
              </>
            )}
          </Card>
        </>
      )}

      <View style={styles.stats}>
        <Stat label="Minimum" value={values.length ? fmt(Math.min(...values)) : '—'} />
        <Stat label="Maximum" value={values.length ? fmt(Math.max(...values)) : '—'} />
        <Stat label="Batterie" value={device.battery === null ? 'Secteur' : formatNumber(device.battery, '%')} />
      </View>

      {otherValues.length > 1 && (
        <Card style={{ paddingVertical: 4 }}>
          {otherValues.map((c, i) => (
            <InfoRow key={c.name} label={capabilityLabel(c.name)} value={formatValue(c, device.state[c.name])} last={i === otherValues.length - 1} />
          ))}
        </Card>
      )}

      <Card style={{ paddingVertical: 4 }}>
        <InfoRow label="Zone" value={device.zone ?? 'Non renseignée'} />
        <InfoRow label="Dernier message" value={relativeTime(device.lastSeen)} last />
      </Card>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card style={styles.stat}>
      <View accessible accessibilityLabel={`${label} : ${value}`}>
        <Txt style={{ fontSize: 13, color: colors.textMuted }}>{label}</Txt>
        <Txt style={styles.statValue}>{value}</Txt>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 8, paddingRight: 14, borderRadius: 14, backgroundColor: 'rgba(251,250,245,0.8)' },
  backText: { fontFamily: fonts.heavy, fontSize: 16, color: colors.greenDark },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  nowRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  now: { fontFamily: fonts.title, fontSize: 54, color: colors.greenDarker },
  axis: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dash: { width: 18, borderTopWidth: 2, borderStyle: 'dashed', borderColor: colors.terra },
  noData: { textAlign: 'center', paddingVertical: 24 },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, padding: 12, borderRadius: 18 },
  statValue: { fontFamily: fonts.heavy, fontSize: 18, color: colors.greenDarker },
});
