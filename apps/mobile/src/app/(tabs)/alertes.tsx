import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { api, realtime, type Alert } from '@/api';
import { Icon, type IconKey } from '@/components/Icon';
import { Card, Screen, ScreenTitle } from '@/components/Layout';
import { FadeIn } from '@/components/motion';
import { RuleRow } from '@/components/RuleRow';
import { Segmented } from '@/components/Segmented';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { Txt, type } from '@/components/Txt';
import { useQuery } from '@/hooks/useQuery';
import { colors } from '@/theme';
import { relativeTime } from '@/utils/time';

const KINDS: Record<Alert['kind'], { icon: IconKey; bg: string; fg: string }> = {
  info: { icon: 'bell', bg: colors.greenPale, fg: colors.greenMid },
  success: { icon: 'check', bg: colors.greenPale, fg: colors.greenMid },
  warning: { icon: 'bell', bg: colors.terraPale, fg: colors.terraDark },
};

type AlertView = 'feed' | 'settings';
const VIEWS: { value: AlertView; label: string }[] = [
  { value: 'feed', label: 'Dernières alertes' },
  { value: 'settings', label: 'Choisir' },
];

export default function AlertsScreen() {
  const [view, setView] = useState<AlertView>('feed');
  const alerts = useQuery(() => api.getAlerts(), []);
  const { setData } = alerts;

  // Les nouvelles alertes arrivent en direct, en tête de liste.
  useEffect(
    () =>
      realtime.onMessage((m) => {
        if (m.type === 'alert') setData((list) => list && [m.alert, ...list.filter((a) => a.id !== m.alert.id)]);
      }),
    [setData],
  );

  // Au retour sur l'onglet : rattrape les alertes manquées pendant une coupure et retire celles de démo effacées.
  useFocusEffect(
    useCallback(() => {
      api.getAlerts().then(
        (list) => setData(() => list),
        () => {}, // la liste déjà affichée reste en place
      );
    }, [setData]),
  );

  return (
    <Screen glow="#F3E4D8">
      <ScreenTitle eyebrow="Fil d’actualité" title="Alertes" eyebrowColor={colors.terraDark} />
      <Segmented label="Affichage" options={VIEWS} value={view} onChange={setView} />
      {view === 'settings' ? (
        <AlertSettings />
      ) : alerts.loading ? (
        <LoadingState />
      ) : alerts.error ? (
        <ErrorState error={alerts.error} onRetry={alerts.reload} />
      ) : alerts.data?.length === 0 ? (
        <EmptyState title="Rien à signaler" message="Le jardin se porte bien. Les alertes apparaîtront ici." />
      ) : (
        alerts.data?.map((a, i) => {
          const kind = KINDS[a.kind];
          const when = relativeTime(a.createdAt);
          return (
            <FadeIn key={a.id} delay={Math.min(i, 6) * 80}>
              <Card style={styles.row}>
                <View style={[styles.icon, { backgroundColor: kind.bg }]}>
                  <Icon name={kind.icon} color={kind.fg} />
                </View>
                <View style={styles.body} accessible accessibilityLabel={`${a.title}, ${when}. ${a.message}`}>
                  <View style={styles.head}>
                    <Txt style={[type.strong, { flexShrink: 1 }]}>{a.title}</Txt>
                    <Txt style={{ fontSize: 13, color: colors.textMuted }}>{when}</Txt>
                  </View>
                  <Txt style={{ fontSize: 14 }}>{a.message}</Txt>
                </View>
              </Card>
            </FadeIn>
          );
        })
      )}
    </Screen>
  );
}

// Chargé à l'ouverture seulement : les choix affichés sont toujours ceux de l'API.
function AlertSettings() {
  const rules = useQuery(() => api.getRules(), []);
  if (rules.loading) return <LoadingState />;
  if (rules.error) return <ErrorState error={rules.error} onRetry={rules.reload} />;
  return (
    <>
      {rules.data
        ?.filter((r) => r.category === 'alert')
        .map((rule) => (
          <RuleRow key={rule.id} rule={rule} onSaved={(saved) => rules.setData((list) => list?.map((r) => (r.id === saved.id ? saved : r)))} />
        ))}
      <Txt style={type.small}>L’alerte « La pompe ne s’arrête pas » reste toujours active, par sécurité.</Txt>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingVertical: 14 },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 3 },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
});
