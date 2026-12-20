import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { ThemeProvider, useTheme } from '../src/context/ThemeContext';
import { AppLockModal } from '../src/components/AppLockModal';
import ToastContainer from '../src/components/Toast';
import TogetherInviteToast from '../src/components/TogetherInviteToast';
import { ConfigProvider, useSystemConfig } from '../src/context/ConfigContext';
import { View, Text, ActivityIndicator, StyleSheet, TouchableOpacity, Linking, Platform } from 'react-native';
import { getAppVersion } from '../src/utils/clientTelemetry';

function isVersionLower(current: string, minRequired: string): boolean {
  const c = current.split('.').map((n) => parseInt(n, 10) || 0);
  const m = minRequired.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(c.length, m.length);
  for (let i = 0; i < len; i++) {
    const cv = c[i] ?? 0;
    const mv = m[i] ?? 0;
    if (cv < mv) return true;
    if (cv > mv) return false;
  }
  return false;
}

function RootLayoutNav() {
  const { isAuthenticated, isLoading } = useAuth();
  const { mode, theme } = useTheme();
  const { maintenance, config, refreshConfig } = useSystemConfig();
  const appVersion = getAppVersion();
  const mobilePolicy = config?.mobile_app;
  const requiresForceUpdate =
    mobilePolicy?.forceUpdateEnabled === true &&
    typeof mobilePolicy?.minSupportedVersion === 'string' &&
    isVersionLower(appVersion, mobilePolicy.minSupportedVersion);
  const storeUrl = Platform.OS === 'ios' ? mobilePolicy?.appStoreUrl : mobilePolicy?.playStoreUrl;
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === '(auth)';

    if (!isAuthenticated && !inAuthGroup) {
      // Redirect to login screen
      router.replace('/(auth)/login');
    } else if (isAuthenticated && inAuthGroup) {
      // Redirect to main app tabs
      router.replace('/(app)/(tabs)');
    }
  }, [isAuthenticated, isLoading, segments, router]);

  if (isLoading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text style={{ marginTop: 12, color: theme.mutedText, fontSize: 14, fontWeight: '600' }}>
          Chugli...
        </Text>
      </View>
    );
  }

  if (maintenance.enabled) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background, padding: 24 }]}>
        <StatusBar style="light" backgroundColor={theme.background} translucent />
        <Text style={{ fontSize: 36, marginBottom: 12 }}>🛠️</Text>
        <Text style={{ color: theme.foreground, fontSize: 20, fontWeight: '800', marginBottom: 8 }}>
          Under Maintenance
        </Text>
        <Text style={{ color: theme.mutedText, fontSize: 14, textAlign: 'center', marginBottom: 20 }}>
          {maintenance.message}
        </Text>
        <TouchableOpacity
          onPress={() => refreshConfig()}
          style={{
            backgroundColor: theme.primary,
            paddingVertical: 10,
            paddingHorizontal: 22,
            borderRadius: 12,
          }}
        >
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Retry Connection</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (requiresForceUpdate) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background, padding: 24 }]}>
        <StatusBar style="light" backgroundColor={theme.background} translucent />
        <Text style={{ fontSize: 36, marginBottom: 12 }}>⬆️</Text>
        <Text style={{ color: theme.foreground, fontSize: 20, fontWeight: '800', marginBottom: 8 }}>
          Update Required
        </Text>
        <Text style={{ color: theme.mutedText, fontSize: 14, textAlign: 'center', marginBottom: 20 }}>
          Your version (v{appVersion}) is no longer supported. Please update to v
          {mobilePolicy?.minSupportedVersion} or newer to continue using Chugli.
        </Text>
        {storeUrl ? (
          <TouchableOpacity
            onPress={() => Linking.openURL(storeUrl).catch(() => {})}
            style={{
              backgroundColor: theme.primary,
              paddingVertical: 10,
              paddingHorizontal: 22,
              borderRadius: 12,
            }}
          >
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Update Now</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  return (
    <>
      <StatusBar
        style={mode === 'light' ? 'dark' : 'light'}
        backgroundColor={theme.background}
        translucent
      />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'fade',
          contentStyle: { backgroundColor: theme.background },
        }}
      >
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(app)" options={{ headerShown: false }} />
      </Stack>
      <AppLockModal />
      <ToastContainer />
      <TogetherInviteToast />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ConfigProvider>
        <ThemeProvider>
          <AuthProvider>
            <RootLayoutNav />
          </AuthProvider>
        </ThemeProvider>
      </ConfigProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

