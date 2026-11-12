// Barre d'onglets flottante de la maquette.
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, shadow } from '../theme';
import { Icon, type IconKey } from './Icon';
import { Txt } from './Txt';

const TABS: Record<string, { label: string; icon: IconKey }> = {
  index: { label: 'Jardin', icon: 'leaf' },
  capteurs: { label: 'Capteurs', icon: 'activity' },
  arrosage: { label: 'Arrosage', icon: 'drop' },
  alertes: { label: 'Alertes', icon: 'bell' },
  reglages: { label: 'Réglages', icon: 'gear' },
};

export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { bottom: 14 + insets.bottom }]} accessibilityRole="tablist">
      {state.routes.map((route, index) => {
        const tab = TABS[route.name];
        if (!tab) return null;
        const focused = index === state.index;
        const color = focused ? colors.greenDark : colors.textMuted;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: focused }}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            }}
            style={[styles.tab, focused && { backgroundColor: colors.greenSoft }]}>
            <Icon name={tab.icon} color={color} size={24} />
            <Txt style={[styles.label, { color, fontFamily: focused ? fonts.heavy : fonts.bold }]} numberOfLines={1}>
              {tab.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    gap: 2,
    padding: 6,
    backgroundColor: colors.creamLight,
    borderWidth: 1,
    borderColor: colors.white,
    borderRadius: 26,
    ...shadow,
    shadowOpacity: 0.18,
    elevation: 8,
  },
  tab: { flex: 1, minHeight: 58, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 20 },
  label: { fontSize: 12 },
});
