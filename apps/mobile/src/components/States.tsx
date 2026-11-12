// États communs : chargement, erreur (avec Réessayer), vide.
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { userMessage } from '../api';
import { colors } from '../theme';
import { Button } from './Button';
import { Txt, type } from './Txt';

export function LoadingState({ label = 'Chargement…' }: { label?: string }) {
  return (
    <View style={styles.box} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator color={colors.greenDark} size="large" />
      <Txt style={type.small}>{label}</Txt>
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <View style={styles.box} accessibilityLiveRegion="polite">
      <Txt style={type.strong}>Oups, ça n’a pas marché</Txt>
      <Txt style={styles.center}>{userMessage(error)}</Txt>
      <Button label="Réessayer" variant="outline" onPress={onRetry} style={styles.retry} />
    </View>
  );
}

export function EmptyState({ title, message }: { title: string; message: string }) {
  return (
    <View style={[styles.box, styles.dashed]}>
      <Txt style={type.strong}>{title}</Txt>
      <Txt style={styles.center}>{message}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: 10, paddingVertical: 28, paddingHorizontal: 16 },
  dashed: { borderWidth: 2, borderStyle: 'dashed', borderColor: '#A9B6A8', borderRadius: 24 },
  center: { textAlign: 'center' },
  retry: { alignSelf: 'stretch', marginTop: 6 },
});
