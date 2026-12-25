import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { ComponentProps, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const TAB_ITEMS = {
  index: {
    label: "Home",
    icon: "home-outline",
    activeIcon: "home",
  },
  zoodex: {
    label: "ZooDex",
    icon: "paw-outline",
    activeIcon: "paw",
  },
  map: {
    label: "Map",
    icon: "map-outline",
    activeIcon: "map",
  },
  missions: {
    label: "Mission",
    icon: "compass-outline",
    activeIcon: "compass-outline",
  },
  profile: {
    label: "Profile",
    icon: "person-outline",
    activeIcon: "person",
  },
} as const;

const COLORS = {
  page: "#F7F6F2",
  bar: "#12483F",
  pill: "#FFFFFF",
  activeIcon: "#12483F",
  inactive: "#BCD8D1",
  activeLabel: "#FFFFFF",
};

const PILL_WIDTH = 48;
const BAR_PADDING = 6;

type TabName = keyof typeof TAB_ITEMS;

// Take the props type from Tabs itself, so it always matches the installed SDK
type TabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>["tabBar"]>
>[0];

function FloatingTabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const [barWidth, setBarWidth] = useState(0);

  const visibleRoutes = state.routes.filter((route) => route.name in TAB_ITEMS);

  const selectedRoute = state.routes[state.index];

  const selectedIndex = Math.max(
    0,
    visibleRoutes.findIndex((route) => route.key === selectedRoute?.key),
  );

  const indicatorX = useSharedValue(0);
  const stretchX = useSharedValue(1);
  const squashY = useSharedValue(1);
  const hasPlaced = useRef(false);

  useEffect(() => {
    if (!barWidth || !visibleRoutes.length) return;

    const itemWidth = (barWidth - BAR_PADDING * 2) / visibleRoutes.length;

    const position =
      BAR_PADDING + selectedIndex * itemWidth + (itemWidth - PILL_WIDTH) / 2;

    // Place the pill without animating the first time
    if (!hasPlaced.current) {
      hasPlaced.current = true;
      indicatorX.set(position);
      return;
    }

    // Glide
    indicatorX.set(
      withSpring(position, { damping: 18, stiffness: 180, mass: 0.7 }),
    );

    // Stretch while moving, then settle back
    stretchX.set(
      withSequence(
        withTiming(1.5, { duration: 120 }),
        withSpring(1, { damping: 10, stiffness: 180 }),
      ),
    );
    squashY.set(
      withSequence(
        withTiming(0.75, { duration: 120 }),
        withSpring(1, { damping: 10, stiffness: 180 }),
      ),
    );
  }, [
    barWidth,
    selectedIndex,
    visibleRoutes.length,
    indicatorX,
    stretchX,
    squashY,
  ]);

  const animatedIndicatorStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: indicatorX.get() },
      { scaleX: stretchX.get() },
      { scaleY: squashY.get() },
    ],
  }));

  return (
    <View
      style={[styles.wrapper, { paddingBottom: Math.max(insets.bottom, 8) }]}
    >
      <View
        style={styles.bar}
        onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}
      >
        <Animated.View style={[styles.activePill, animatedIndicatorStyle]} />

        {visibleRoutes.map((route) => {
          const tab = TAB_ITEMS[route.name as TabName];
          const isFocused = selectedRoute?.key === route.key;

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={tab.label}
              onPress={() => {
                const event = emitter.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });

                if (!isFocused && !event.defaultPrevented) {
                  navigateToTab(route.key);
                }
              }}
              style={styles.tab}
            >
              <View style={styles.iconSlot}>
                <Ionicons
                  name={isFocused ? tab.activeIcon : tab.icon}
                  size={22}
                  color={isFocused ? COLORS.activeIcon : COLORS.inactive}
                />
              </View>

              <Text style={[styles.label, isFocused && styles.activeLabel]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function AppTabs() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
      }}
      tabBar={(props) => <FloatingTabBar {...props} />}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="zoodex" />
      <Tabs.Screen name="map" />
      <Tabs.Screen name="missions" />
      <Tabs.Screen name="profile" />

      {/* Keep this route out of the visible tab bar */}
      <Tabs.Screen name="explore" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  // Not absolute, so screens end above the bar instead of going under it
  wrapper: {
    backgroundColor: COLORS.page,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  bar: {
    height: 68,
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.bar,
    borderRadius: 25,
    paddingHorizontal: BAR_PADDING,
    elevation: 8,
    shadowColor: "#1C2B23",
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
  },
  activePill: {
    position: "absolute",
    pointerEvents: "none",
    left: 0,
    top: 9,
    width: PILL_WIDTH,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.pill,
  },
  tab: {
    flex: 1,
    height: "100%",
    alignItems: "center",
    paddingTop: 9,
    gap: 4,
    zIndex: 1,
  },
  iconSlot: {
    height: 32,
    justifyContent: "center",
  },
  label: {
    fontSize: 10,
    fontWeight: "500",
    color: COLORS.inactive,
  },
  activeLabel: {
    color: COLORS.activeLabel,
    fontWeight: "700",
  },
});
