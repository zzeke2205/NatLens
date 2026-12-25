import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "@/lib/supabase";

const C = {
  teal: "#34857B",
  bg: "#F7F6F2",
  text: "#1C2B23",
  muted: "#8E9A94",
  border: "#E5EAE8",
  white: "#FFFFFF",
  lightRed: "#FDECEC",
  red: "#D9534F",
  pale: "#E9F1F0",
};

const managementItems = [
  {
    title: "Animal Management",
    description: "Add, edit and manage animal information.",
    icon: "paw-outline",
    route: "/staff/animals" as const,
  },
  {
    title: "Redemption Management",
    description: "Review and process visitor reward redemptions.",
    icon: "ticket-outline",
    route: "/staff/redemptions" as const,
  },
  {
    title: "Cosmetic Management",
    description: "Manage avatars, frames and cosmetic unlock requirements.",
    icon: "color-palette-outline",
    route: "/staff/cosmetics" as const,
  },
  {
    title: "Badge Management",
    description:
      "Manage achievement badges, unlock criteria and visitor awards.",
    icon: "ribbon-outline",
    route: "/staff/badges" as const,
  },
  {
    title: "Mission Management",
    description: "Create and manage visitor missions.",
    icon: "flag-outline",
    route: "/staff/missions" as const,
  },
  {
    title: "Reward Management",
    description: "Manage available rewards, tokens and stock.",
    icon: "gift-outline",
    route: "/staff/rewards" as const,
  },
  {
    title: "Visitor Management",
    description: "View visitor profiles, collections and activity.",
    icon: "people-outline",
    route: "/staff/visitors" as const,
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
        <ActivityIndicator size="large" color={C.teal} />
        <Text style={styles.loadingText}>Checking staff access...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar style="dark" />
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
            activeOpacity={0.75}
          >
            <Ionicons name="log-out-outline" size={17} color={C.red} />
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
              <Ionicons
                name={
                  item.icon as React.ComponentProps<typeof Ionicons>["name"]
                }
                size={25}
                color={C.teal}
              />
            </View>

            <View style={styles.cardContent}>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.cardDescription}>{item.description}</Text>
            </View>

            <Ionicons name="chevron-forward" size={20} color={C.teal} />
          </TouchableOpacity>
        ))}
        <Text style={styles.footer}>NATLENS Staff Portal</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // ==========================================
  // LAYOUT
  // ==========================================
  page: {
    flex: 1,
    backgroundColor: C.bg,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: C.bg,
  },
  loadingText: {
    marginTop: 12,
    color: C.muted,
    fontSize: 14,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },

  // ==========================================
  // HEADER
  // ==========================================
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 24,
  },
  brand: {
    color: C.teal,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 2,
    marginBottom: 5,
  },
  headerTitle: {
    color: C.text,
    fontSize: 25,
    fontWeight: "900",
  },
  headerSubtitle: {
    color: C.muted,
    fontSize: 13,
    marginTop: 4,
  },

  // ==========================================
  // LOGOUT
  // ==========================================
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: C.lightRed,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.red,
  },
  logoutText: {
    color: C.red,
    fontSize: 13,
    fontWeight: "800",
  },

  // ==========================================
  // WELCOME CARD
  // ==========================================
  welcomeCard: {
    backgroundColor: C.teal,
    borderRadius: 18,
    padding: 22,
    marginBottom: 28,
  },
  welcomeLabel: {
    color: C.pale,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.5,
    marginBottom: 10,
  },
  welcomeTitle: {
    color: C.white,
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 7,
  },
  welcomeDescription: {
    color: C.white,
    fontSize: 13,
    opacity: 0.9,
  },

  // ==========================================
  // MANAGEMENT SECTION
  // ==========================================
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
    marginBottom: 13,
  },
  sectionTitle: {
    color: C.text,
    fontSize: 18,
    fontWeight: "900",
  },
  sectionCount: {
    color: C.muted,
    fontSize: 12,
    fontWeight: "700",
  },

  // ==========================================
  // MANAGEMENT CARD
  // ==========================================
  managementCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 15,
    padding: 15,
    marginBottom: 12,
  },
  cardIcon: {
    width: 46,
    height: 46,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: C.bg,
    borderRadius: 13,
    marginRight: 13,
  },
  cardContent: {
    flex: 1,
  },
  cardTitle: {
    color: C.text,
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 5,
  },
  cardDescription: {
    color: C.muted,
    fontSize: 12,
    lineHeight: 17,
  },

  // ==========================================
  // FOOTER
  // ==========================================
  footer: {
    color: C.muted,
    fontSize: 11,
    textAlign: "center",
    marginTop: 20,
  },
});
