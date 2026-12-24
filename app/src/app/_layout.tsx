import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Loading } from '@/components/ui';
import { AuthProvider, useAuth } from '@/lib/auth';
import { destinationFor, isAllowed, pathFor } from '@/lib/routing';

SplashScreen.preventAutoHideAsync();

// Sends people to the right screen for where they are in setup.
function Gate() {
  const { loading, gate, claims } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const dest = destinationFor(gate);
  const allowed = isAllowed(dest, segments[0]);

  useEffect(() => {
    if (loading) return;
    SplashScreen.hideAsync();
    if (!allowed) router.replace(pathFor(dest, gate.pendingJoin) as never);
  }, [loading, allowed, dest, gate.pendingJoin, router]);

  if (loading) return <Loading />;
  // Re-mount every screen when the organization changes, so nothing from the
  // previous organization stays in memory or on screen.
  return <Stack key={claims.org_id ?? 'no-org'} screenOptions={{ headerShown: false }} />;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <Gate />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
