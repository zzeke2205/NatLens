import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useColorScheme } from "react-native";

import { AnimatedSplashOverlay } from "@/components/animated-icon";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();

  return (
    <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
      <AnimatedSplashOverlay />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="animal/[id]" />
        <Stack.Screen name="edit-profile" />
        <Stack.Screen name="reset-password" />

        {/* Staff Portal */}
        <Stack.Screen name="staff/index" />
        <Stack.Screen name="staff/animals" />
        <Stack.Screen name="staff/animal-location-picker" />
        <Stack.Screen name="staff/rewards" />
        <Stack.Screen name="staff/redemptions" />
      </Stack>
    </ThemeProvider>
  );
}
