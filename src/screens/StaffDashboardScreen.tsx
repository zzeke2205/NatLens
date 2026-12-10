import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { supabase } from "@/lib/supabase";

const COLORS = {
  primary: "#34857B",
  background: "#F5F7F8",
  text: "#1C2B23",
  muted: "#8E9A94",
  border: "#E5EAE8",
  white: "#FFFFFF",
  secondary: "#E9F1F0",
  body: "#52635B",
};

const managementItems = [
  {
    title: "Animal Management",
    description: "Add, edit and manage animal information.",
    icon: "🦁",
    route: "/staff/animals" as const,
  },
  {
    title: "Reward Management",
    description: "Manage available rewards, tokens and stock.",
    icon: "🎁",
    route: "/staff/rewards" as const,
  },
  {
    title: "Redemption Management",
    description: "Review and process visitor reward redemptions.",
    icon: "🎟️",
    route: "/staff/redemptions" as const,
  },
  {
    title: "Mission Management",
    description: "Create and manage visitor missions.",
    icon: "🎯",
    route: "/staff/missions" as const,
  },
];

const upcomingItems = [
  {
    title: "Visitor Management",
    description: "Manage visitor accounts and information.",
    icon: "👥",
  },
];

export default function StaffDashboardScreen() {
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    async function checkStaffAccess() {
      const { data, error } = await supabase.rpc("is_staff");

      if (error) {
        Alert.alert("Access Error", error.message);
        router.replace("/login");
        return;
      }

      if (!data) {
        Alert.alert(
          "Access Denied",
          "This account does not have staff access.",
        );
        router.replace("/(tabs)");
        return;
      }

      setCheckingAccess(false);
    }

    checkStaffAccess();
  }, []);

  async function handleLogout() {
    Alert.alert("Logout", "Are you sure you want to log out?", [
      {
        text: "Cancel",
        style: "cancel",
      },
      {
        text: "Logout",
        style: "destructive",
        onPress: async () => {
          setLoggingOut(true);

          const { error } = await supabase.auth.signOut();

          if (error) {
            setLoggingOut(false);
            Alert.alert("Logout Failed", error.message);
            return;
          }

          router.replace("/login");
        },
      },
    ]);
  }

  if (checkingAccess) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>Checking staff access...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>NATLENS</Text>
            <Text style={styles.headerTitle}>Staff Dashboard</Text>
            <Text style={styles.headerSubtitle}>Manage your zoo platform.</Text>
          </View>

          <TouchableOpacity
            style={styles.logoutButton}
            onPress={handleLogout}
            disabled={loggingOut}
          >
            <Text style={styles.logoutText}>
              {loggingOut ? "Logging out..." : "Logout"}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Welcome Card */}
        <View style={styles.welcomeCard}>
          <Text style={styles.welcomeLabel}>STAFF PORTAL</Text>
          <Text style={styles.welcomeTitle}>Welcome back!</Text>
          <Text style={styles.welcomeDescription}>
            Select a management section to get started.
          </Text>
        </View>

        {/* Available Management */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Management</Text>
          <Text style={styles.sectionCount}>
            {managementItems.length} available
          </Text>
        </View>

        {managementItems.map((item) => (
          <TouchableOpacity
            key={item.title}
            style={styles.managementCard}
            onPress={() => router.push(item.route)}
            activeOpacity={0.75}
          >
            <View style={styles.cardIcon}>
              <Text style={styles.iconText}>{item.icon}</Text>
            </View>

            <View style={styles.cardContent}>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.cardDescription}>{item.description}</Text>
            </View>

            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>
        ))}

        {/* Upcoming Management */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Coming Soon</Text>
        </View>

        {upcomingItems.map((item) => (
          <View key={item.title} style={styles.upcomingCard}>
            <View style={styles.cardIcon}>
              <Text style={styles.iconText}>{item.icon}</Text>
            </View>

            <View style={styles.cardContent}>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.cardDescription}>{item.description}</Text>
              <Text style={styles.comingSoonLabel}>Coming soon</Text>
            </View>
          </View>
        ))}

        <Text style={styles.footer}>NATLENS Staff Portal</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.background,
  },
  loadingText: {
    marginTop: 12,
    color: COLORS.muted,
    fontSize: 14,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 24,
  },
  brand: {
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 2,
    color: COLORS.primary,
    marginBottom: 5,
  },
  headerTitle: {
    fontSize: 25,
    fontWeight: "900",
    color: COLORS.text,
  },
  headerSubtitle: {
    fontSize: 13,
    color: COLORS.muted,
    marginTop: 4,
  },
  logoutButton: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 12,
  },
  logoutText: {
    color: "#D9534F",
    fontWeight: "800",
    fontSize: 13,
  },
  welcomeCard: {
    backgroundColor: COLORS.primary,
    borderRadius: 18,
    padding: 22,
    marginBottom: 28,
  },
  welcomeLabel: {
    color: "#D7EFEB",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.5,
    marginBottom: 10,
  },
  welcomeTitle: {
    color: COLORS.white,
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 7,
  },
  welcomeDescription: {
    color: COLORS.white,
    fontSize: 13,
    opacity: 0.9,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 13,
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: COLORS.text,
  },
  sectionCount: {
    fontSize: 12,
    color: COLORS.muted,
    fontWeight: "700",
  },
  managementCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.white,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    marginBottom: 12,
  },
  upcomingCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F0F2F1",
    borderRadius: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    marginBottom: 12,
    opacity: 0.75,
  },
  cardIcon: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: COLORS.secondary,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 13,
  },
  iconText: {
    fontSize: 23,
  },
  cardContent: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: "900",
    color: COLORS.text,
    marginBottom: 5,
  },
  cardDescription: {
    fontSize: 12,
    color: COLORS.body,
    lineHeight: 17,
  },
  arrow: {
    fontSize: 28,
    color: COLORS.primary,
    marginLeft: 8,
  },
  comingSoonLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: COLORS.primary,
    marginTop: 7,
  },
  footer: {
    textAlign: "center",
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 20,
  },
});
