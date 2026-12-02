import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { api, userMessage, type Terminal } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { confirmLogout } from '@/auth/confirm';
import { Button } from '@/components/Button';
import { GardenPosition } from '@/components/GardenPosition';
import { Icon } from '@/components/Icon';
import { Card, InfoRow, Screen, ScreenTitle } from '@/components/Layout';
import { FadeIn } from '@/components/motion';
import { ErrorState, LoadingState } from '@/components/States';
import { Toggle } from '@/components/Toggle';
import { Txt, type } from '@/components/Txt';
import { UpdateCard } from '@/components/UpdateCard';
import { useQuery } from '@/hooks/useQuery';
import { useLiveData } from '@/live/LiveDataProvider';
import { isPushEnabled, pushUnavailableInExpoGo, setPushEnabled } from '@/notifications/push';
import { colors, fonts, shadow } from '@/theme';
import { relativeTime } from '@/utils/time';

export default function SettingsScreen() {
  const { user, logout } = useAuth();
  const { devices } = useLiveData();
  const terminals = useQuery(() => api.getTerminals(), []);

  return (
    <Screen glow={colors.border}>
      <ScreenTitle eyebrow="Application" title="Réglages" eyebrowColor={colors.text} />

      <Txt style={type.h2} accessibilityRole="header">
        Terminal
      </Txt>
      {terminals.loading ? (
        <LoadingState />
      ) : terminals.error ? (
        <ErrorState error={terminals.error} onRetry={terminals.reload} />
      ) : terminals.data?.length === 0 ? (
        <FadeIn>
          <View style={styles.noTerminal}>
            <Txt style={[type.strong, { fontSize: 17 }]}>Aucun terminal connecté</Txt>
            <Txt>Sans terminal, l’application ne reçoit plus les mesures du jardin et ne peut pas lancer la pompe.</Txt>
            <Button label="Connecter un terminal" onPress={() => router.push('/reglages/associer')} />
          </View>
        </FadeIn>
      ) : (
        <>
          {terminals.data?.map((t) => (
            <TerminalCard
              key={t.id}
              terminal={t}
              onRemoved={() => {
                terminals.reload();
                devices.reload(); // ses capteurs disparaissent de la liste
              }}
            />
          ))}
          {terminals.data?.map((t) => (
            <GardenPosition key={t.id} terminal={t} onChanged={terminals.reload} />
          ))}
          <Button label="Associer un autre terminal" variant="link" onPress={() => router.push('/reglages/associer')} />
        </>
      )}

      <Txt style={type.h2} accessibilityRole="header">
        Notifications
      </Txt>
      <NotificationsCard />

      <Txt style={type.h2} accessibilityRole="header">
        Mises à jour
      </Txt>
      <UpdateCard />

      {user?.role === 'admin' && (
        <>
          <Txt style={type.h2} accessibilityRole="header">
            Démonstration
          </Txt>
          <Button label="Tester les alertes" variant="outline" onPress={() => router.push('/reglages/demo')} />
        </>
      )}

      <Txt style={type.h2} accessibilityRole="header">
        Compte
      </Txt>
      <Card style={{ paddingVertical: 4 }}>
        {user?.name ? <InfoRow label="Nom" value={user.name} /> : null}
        <InfoRow label="E-mail" value={user?.email ?? '—'} last />
      </Card>
      <Button label="Se déconnecter" variant="outline" onPress={() => confirmLogout(logout)} />
    </Screen>
  );
}

function TerminalCard({ terminal, onRemoved }: { terminal: Terminal; onRemoved: () => void }) {
  const [removing, setRemoving] = useState(false);

  // Action sensible : confirmation avant de dissocier.
  const confirmRemove = () =>
    Alert.alert('Dissocier ce terminal ?', 'L’application ne recevra plus ses mesures et ne pourra plus lancer la pompe.', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Dissocier',
        style: 'destructive',
        onPress: async () => {
          setRemoving(true);
          try {
            await api.deleteTerminal(terminal.id);
            onRemoved();
          } catch (e) {
            Alert.alert('Dissociation impossible', userMessage(e));
            setRemoving(false);
          }
        },
      },
    ]);

  return (
    <FadeIn>
      <View style={styles.terminal} accessibilityLabel={`Terminal ${terminal.name}`}>
        <View style={styles.terminalHead}>
          <View style={styles.terminalIcon}>
            <Icon name="terminal" color={colors.greenDarker} />
          </View>
          <View style={{ flex: 1 }}>
            <Txt style={[styles.light, { fontFamily: fonts.heavy, fontSize: 17 }]}>{terminal.name}</Txt>
            <Txt style={styles.lightMuted}>Raspberry Pi · {terminal.id}</Txt>
          </View>
          <View style={[styles.status, { backgroundColor: terminal.online ? '#9FD0B4' : colors.peach }]}>
            <Txt style={styles.statusText}>{terminal.online ? 'En ligne' : 'Hors ligne'}</Txt>
          </View>
        </View>
        <View style={styles.stats}>
          <TerminalStat value={relativeTime(terminal.lastHeartbeat)} label="Dernier signal" />
          <TerminalStat value={String(terminal.deviceCount)} label="Capteurs" />
          <TerminalStat value={String(terminal.pendingEvents)} label="En attente" />
        </View>
        <Button label="Dissocier ce terminal" variant="danger" onPress={confirmRemove} loading={removing} />
      </View>
    </FadeIn>
  );
}

function TerminalStat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label} : ${value}`}>
      <Txt style={[styles.light, { fontFamily: fonts.heavy, fontSize: 16 }]}>{value}</Txt>
      <Txt style={[styles.lightMuted, { fontSize: 12 }]}>{label}</Txt>
    </View>
  );
}

function NotificationsCard() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    isPushEnabled().then(setEnabled);
  }, []);

  const toggle = async (next: boolean) => {
    setSaving(true);
    setNote(null);
    const ok = await setPushEnabled(next);
    setEnabled(next);
    if (!ok) setNote('Notifications refusées par le téléphone ou indisponibles sur cet appareil.');
    setSaving(false);
  };

  return (
    <Card style={styles.notif}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={type.strong}>Alertes sur ce téléphone</Txt>
        <Txt style={type.small}>Arrosages, sol sec, problèmes de pompe.</Txt>
        {pushUnavailableInExpoGo && (
          <Txt style={type.small}>Vous utilisez Expo Go : les notifications sont disponibles dans l’application installée.</Txt>
        )}
        {note && <Txt style={{ fontSize: 14, color: colors.terraDark }}>{note}</Txt>}
      </View>
      {enabled !== null && (
        <Toggle
          value={enabled}
          onChange={toggle}
          disabled={saving || pushUnavailableInExpoGo}
          label={`Alertes sur ce téléphone, ${enabled ? 'activées' : 'désactivées'}`}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  noTerminal: { gap: 10, padding: 20, borderRadius: 26, borderWidth: 2, borderStyle: 'dashed', borderColor: '#A9B6A8', backgroundColor: colors.creamLight },
  terminal: { gap: 14, padding: 18, borderRadius: 26, backgroundColor: colors.greenDarker, ...shadow },
  terminalHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  terminalIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  light: { color: colors.cream },
  lightMuted: { color: '#CFE0D4', fontSize: 14 },
  status: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  statusText: { fontFamily: fonts.heavy, fontSize: 12, color: colors.greenDarker },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, padding: 10, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.1)' },
  notif: { flexDirection: 'row', alignItems: 'center', gap: 14 },
});
