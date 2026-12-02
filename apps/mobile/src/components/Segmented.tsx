import { Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts } from '../theme';
import { Txt } from './Txt';

// Choix exclusif (période, capacité, durée).
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ selected, checked: selected }}
            style={[styles.option, selected && styles.selected]}>
            <Txt style={[styles.text, selected && styles.selectedText]}>{o.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 4, borderRadius: 16, backgroundColor: colors.border },
  option: { flexGrow: 1, minHeight: 44, minWidth: 64, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  selected: { backgroundColor: colors.greenDarker },
  text: { fontFamily: fonts.heavy, color: colors.greenDarker },
  selectedText: { color: colors.cream },
});
