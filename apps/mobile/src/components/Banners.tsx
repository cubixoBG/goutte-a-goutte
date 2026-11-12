// Bandeaux d'état global : mode démo, téléphone hors ligne, temps réel coupé.
import { useNetInfo } from '@react-native-community/netinfo';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isDemo, type RealtimeStatus } from '../api';
import { colors, fonts } from '../theme';
import { Icon } from './Icon';
import { Txt } from './Txt';

export function StatusBanners({ realtime }: { realtime: RealtimeStatus }) {
  const { isConnected } = useNetInfo();
  const insets = useSafeAreaInsets();
  const offline = isConnected === false;

  let message: string | null = null;
  if (offline) message = 'Hors ligne : les valeurs affichées peuvent dater.';
  else if (realtime === 'closed') message = 'Connexion temps réel perdue, reconnexion…';

  // Le conteneur réserve aussi la place de la barre d'état du téléphone.
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: colors.cream }}>
      {message && (
        <View style={[styles.banner, styles.warning]} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Icon name="wifiOff" size={18} color={colors.creamLight} />
          <Txt style={styles.warningText}>{message}</Txt>
        </View>
      )}
      {isDemo && (
        <View style={[styles.banner, styles.demo]}>
          <Txt style={styles.demoText}>Mode démo : données simulées</Txt>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 16 },
  warning: { backgroundColor: colors.terraDark },
  warningText: { color: colors.creamLight, fontFamily: fonts.bold, fontSize: 14, flexShrink: 1 },
  demo: { backgroundColor: colors.greenSoft },
  demoText: { color: colors.greenDark, fontFamily: fonts.bold, fontSize: 13 },
});
