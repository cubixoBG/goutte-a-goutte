import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { api, userMessage, type Rule } from '../api';
import { colors } from '../theme';
import { Card } from './Layout';
import { Toggle } from './Toggle';
import { Txt, type } from './Txt';

// Interrupteur d'une règle ou d'une alerte : on attend la réponse de l'API avant de changer l'affichage.
export function RuleRow({ rule, onSaved }: { rule: Rule; onSaved: (rule: Rule) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = async (enabled: boolean) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      onSaved(await api.setRuleEnabled(rule.id, enabled));
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Card style={styles.rule}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={type.strong}>{rule.name}</Txt>
        <Txt style={type.small}>{rule.description}</Txt>
        {error && (
          <Txt style={{ color: colors.terraDark, fontSize: 14 }} accessibilityRole="alert">
            {error}
          </Txt>
        )}
      </View>
      <Toggle value={rule.enabled} onChange={toggle} disabled={saving} label={`${rule.name}, ${rule.enabled ? 'activée' : 'désactivée'}`} />
    </Card>
  );
}

const styles = StyleSheet.create({
  rule: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
});
