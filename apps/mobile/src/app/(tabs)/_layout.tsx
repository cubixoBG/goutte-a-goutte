import { Tabs } from 'expo-router/js-tabs';
import { View } from 'react-native';

import { StatusBanners } from '@/components/Banners';
import { TabBar } from '@/components/TabBar';
import { LiveDataProvider, useLiveData } from '@/live/LiveDataProvider';
import { colors } from '@/theme';

function TabsWithBanners() {
  const { status } = useLiveData();
  return (
    <View style={{ flex: 1, backgroundColor: colors.cream }}>
      <StatusBanners realtime={status} />
      <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="capteurs" />
        <Tabs.Screen name="arrosage" />
        <Tabs.Screen name="alertes" />
        <Tabs.Screen name="reglages" />
      </Tabs>
    </View>
  );
}

// Les données temps réel n'existent que pour un utilisateur connecté.
export default function TabsLayout() {
  return (
    <LiveDataProvider>
      <TabsWithBanners />
    </LiveDataProvider>
  );
}
