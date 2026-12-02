import { Stack } from 'expo-router/stack';

import { useAuth } from '@/auth/AuthProvider';
import { colors } from '@/theme';

export default function SettingsLayout() {
  const { user } = useAuth();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.cream } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="associer" />
      {/* L'API vérifie aussi le rôle : ici, on évite seulement d'afficher une page inutilisable. */}
      <Stack.Protected guard={user?.role === 'admin'}>
        <Stack.Screen name="demo" />
      </Stack.Protected>
    </Stack>
  );
}
