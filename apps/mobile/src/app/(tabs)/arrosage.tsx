import { StyleSheet, View } from 'react-native';

import { api } from '@/api';
import { formatNumber } from '@/capabilities';
import { Icon } from '@/components/Icon';
import { Card, Screen, ScreenTitle } from '@/components/Layout';
import { FadeIn } from '@/components/motion';
import { PumpControl } from '@/components/PumpControl';
import { RuleRow } from '@/components/RuleRow';
import { Segmented } from '@/components/Segmented';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { Txt, type } from '@/components/Txt';
import { useQuery } from '@/hooks/useQuery';
import { findPump, isPumpOn } from '@/live/garden';
import { useLiveData } from '@/live/LiveDataProvider';
import { colors } from '@/theme';
import { dayAndTime } from '@/utils/time';

const DURATIONS = [5, 10, 15].map((m) => ({ value: m, label: `${m} min` }));

export default function WateringScreen() {
  const { devices, duration, setDuration } = useLiveData();
  const rules = useQuery(() => api.getRules(), []);
  // Les alertes se règlent dans l'onglet Alertes.
  const wateringRules = rules.data?.filter((r) => r.category === 'watering');
  const pump = findPump(devices.data ?? []);
  const on = isPumpOn(pump);
  // Rechargé quand la pompe démarre ou s'arrête.
  const history = useQuery(() => api.getWateringHistory(), [on]);

  return (
    <Screen glow="#D5E8DA">
      <ScreenTitle eyebrow="Potager" title="Arrosage" eyebrowColor={colors.greenDark} />

      <FadeIn>
        <Card style={{ gap: 14 }}>
          <View style={styles.pumpHead}>
            <View style={[styles.pumpIcon, { backgroundColor: on ? colors.greenDark : colors.greenSoft }]}>
              <Icon name="drop" color={on ? colors.white : colors.greenDark} size={26} />
            </View>
            <Txt style={[type.strong, { fontSize: 17, flex: 1 }]}>{pump?.device.name ?? 'Pompe du potager'}</Txt>
          </View>
          {devices.loading && !devices.data && !devices.error ? (
            <LoadingState />
          ) : devices.error && !devices.data ? (
            <ErrorState error={devices.error} onRetry={devices.reload} />
          ) : pump ? (
            <>
              {!on && <Segmented label="Durée d’arrosage" options={DURATIONS} value={duration} onChange={setDuration} />}
              <PumpControl device={pump.device} capability={pump.capability} duration={duration} variant="card" />
            </>
          ) : (
            <Txt>État : N/A. Aucune prise pilotable n’est appairée au terminal.</Txt>
          )}
        </Card>
      </FadeIn>

      <Txt style={[type.h2, styles.section]} accessibilityRole="header">
        Règles automatiques
      </Txt>
      {rules.loading ? (
        <LoadingState />
      ) : rules.error ? (
        <ErrorState error={rules.error} onRetry={rules.reload} />
      ) : wateringRules?.length === 0 ? (
        <EmptyState title="Aucune règle" message="Les règles se créent depuis le back-office." />
      ) : (
        wateringRules?.map((rule, i) => (
          <FadeIn key={rule.id} delay={80 * i}>
            <RuleRow rule={rule} onSaved={(saved) => rules.setData((list) => list?.map((r) => (r.id === saved.id ? saved : r)))} />
          </FadeIn>
        ))
      )}

      <Txt style={[type.h2, styles.section]} accessibilityRole="header">
        Derniers arrosages
      </Txt>
      {history.loading && !history.data ? (
        <LoadingState />
      ) : history.error ? (
        <ErrorState error={history.error} onRetry={history.reload} />
      ) : history.data?.length === 0 ? (
        <EmptyState title="Pas encore d’arrosage" message="Les arrosages, automatiques ou lancés d’ici, s’afficheront ici." />
      ) : (
        <Card style={{ paddingVertical: 8 }}>
          {history.data?.map((w, i, all) => (
            <View key={w.id} style={styles.timelineRow} accessible accessibilityLabel={`${dayAndTime(w.startedAt)}, ${w.mode === 'auto' ? 'automatique' : 'depuis l’application'}, ${w.durationMin} minutes${w.waterLiters === null ? '' : `, environ ${w.waterLiters} litres`}`}>
              <View style={styles.rail}>
                <View style={styles.dot} />
                {i < all.length - 1 && <View style={styles.line} />}
              </View>
              <View style={styles.timelineBody}>
                <View style={{ flexShrink: 1 }}>
                  <Txt style={[type.strong, { fontSize: 15 }]}>{dayAndTime(w.startedAt)}</Txt>
                  <Txt style={type.small}>{w.mode === 'auto' ? 'Automatique' : 'Depuis l’application'}</Txt>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Txt style={[type.strong, { fontSize: 15 }]}>{w.durationMin} min</Txt>
                  {w.waterLiters !== null && <Txt style={type.small}>≈ {formatNumber(w.waterLiters, 'L')}</Txt>}
                </View>
              </View>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 6 },
  pumpHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  pumpIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  timelineRow: { flexDirection: 'row', gap: 14, paddingVertical: 10 },
  rail: { alignItems: 'center', paddingTop: 5 },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.green, borderWidth: 3, borderColor: colors.greenSoft },
  line: { flex: 1, width: 2, marginTop: 6, backgroundColor: '#CFE3D5' },
  timelineBody: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
});
