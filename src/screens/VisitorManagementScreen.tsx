import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

const C = {
  teal: "#34857B",
  pale: "#E9F1F0",
  white: "#FFFFFF",
  bg: "#F5F7F8",
  text: "#1C2B23",
  textSoft: "#52645C",
  muted: "#6F7C76",
  border: "#E5EAE8",
  chip: "#F0F3F2",
  red: "#C0392B",
  redPale: "#FCEDEB",
  green: "#2F7D4F",
  greenPale: "#E3F3E8",
  amber: "#8A5A00",
  amberPale: "#FFF2D6",
  blue: "#2C5F94",
  bluePale: "#E4EFFA",
};

// Image links for a visitor's equipped avatar and frame
type Look = { avatar: string | null; frame: string | null };

type SortOption = "newest" | "points" | "tokens" | "name";
type DetailTab = "animals" | "missions" | "redemptions";

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "points", label: "Most points" },
  { value: "tokens", label: "Most tokens" },
  { value: "name", label: "Name A–Z" },
];

type Visitor = {
  id: string;
  username: string | null;
  display_name: string | null;
  total_points: number;
  token_balance: number;
  created_at: string;
};

type CollectionItem = {
  species_id: string;
  discovered_at: string;
  species: { common_name: string } | null;
};

type MissionProgress = {
  id: string;
  progress: number;
  is_completed: boolean;
  completed_at: string | null;
  missions: { title: string } | null;
};

type Redemption = {
  id: string;
  tokens_spent: number;
  status: string;
  redeemed_at: string;
  rewards: { name: string } | null;
};

export default function VisitorManagementScreen() {
  const [loading, setLoading] = useState(true);
  const [isStaff, setIsStaff] = useState(false);
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [search, setSearch] = useState("");
  const [looks, setLooks] = useState<Record<string, Look>>({});

  const [selectedVisitor, setSelectedVisitor] = useState<Visitor | null>(null);

  const [loadingDetails, setLoadingDetails] = useState(false);
  const [collection, setCollection] = useState<CollectionItem[]>([]);
  const [missionProgress, setMissionProgress] = useState<MissionProgress[]>([]);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);

  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [activeTab, setActiveTab] = useState<DetailTab>("animals");
  const [refreshing, setRefreshing] = useState(false);
  const detailRequest = useRef("");
  const insets = useSafeAreaInsets();

  useEffect(() => {
    checkStaffAccess();
  }, []);

  const checkStaffAccess = async () => {
    setLoading(true);

    const { data: staff, error } = await supabase.rpc("is_staff");

    if (error || !staff) {
      setIsStaff(false);
      setLoading(false);
      return;
    }

    setIsStaff(true);
    await loadVisitors();
    setLoading(false);
  };

  const loadVisitors = async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select(
        "id, username, display_name, total_points, token_balance, created_at",
      )
      .order("created_at", { ascending: false });

    if (error) {
      Alert.alert("Error", error.message);
      return;
    }

    setVisitors((data ?? []) as Visitor[]);
    await loadLooks();
  };

  // Pictures are optional, so a failure here only falls back to initials
  const loadLooks = async () => {
    const [equippedResult, cosmeticResult] = await Promise.all([
      supabase
        .from("user_equipped_cosmetics")
        .select("user_id, equipped_avatar_id, equipped_frame_id"),
      supabase.from("cosmetics").select("id, image_url"),
    ]);

    const error = equippedResult.error ?? cosmeticResult.error;

    if (error) {
      console.warn("Visitor avatars could not be loaded:", error.message);
      return;
    }

    const images = new Map<string, string | null>(
      (cosmeticResult.data ?? []).map((item) => [item.id, item.image_url]),
    );

    setLooks(
      Object.fromEntries(
        (equippedResult.data ?? []).map((item) => [
          item.user_id,
          {
            avatar: images.get(item.equipped_avatar_id) ?? null,
            frame: images.get(item.equipped_frame_id) ?? null,
          },
        ]),
      ),
    );
  };

  const loadVisitorDetails = async (visitor: Visitor) => {
    detailRequest.current = visitor.id;
    setSelectedVisitor(visitor);
    setActiveTab("animals");
    setLoadingDetails(true);

    setCollection([]);
    setMissionProgress([]);
    setRedemptions([]);

    const [collectionResult, missionResult, redemptionResult] =
      await Promise.all([
        supabase
          .from("user_species_collection")
          .select(
            `
              species_id,
              discovered_at,
              species (
                common_name
              )
            `,
          )
          .eq("user_id", visitor.id)
          .order("discovered_at", { ascending: false }),

        supabase
          .from("user_missions")
          .select("id, progress, is_completed, completed_at, missions(title)")
          .eq("user_id", visitor.id)
          .order("created_at", { ascending: false }),

        supabase
          .from("redemptions")
          .select("id, tokens_spent, status, redeemed_at, rewards(name)")
          .eq("user_id", visitor.id)
          .order("redeemed_at", { ascending: false }),
      ]);

    // Ignore a slow response if staff have since opened another visitor
    if (detailRequest.current !== visitor.id) return;

    const errors = [
      collectionResult.error,
      missionResult.error,
      redemptionResult.error,
    ].filter(Boolean);

    if (errors.length > 0) {
      Alert.alert(
        "Some Details Could Not Be Loaded",
        errors.map((error) => error?.message).join("\n"),
      );
    }

    setCollection((collectionResult.data ?? []) as unknown as CollectionItem[]);

    setMissionProgress(
      (missionResult.data ?? []) as unknown as MissionProgress[],
    );

    setRedemptions((redemptionResult.data ?? []) as unknown as Redemption[]);

    setLoadingDetails(false);
  };

  const getVisitorName = (visitor: Visitor) =>
    visitor.display_name || visitor.username || "Unnamed Visitor";

  const filteredVisitors = useMemo(() => {
    const query = search.trim().toLowerCase();

    const matches = visitors.filter((visitor) => {
      const name = visitor.display_name?.toLowerCase() ?? "";
      const username = visitor.username?.toLowerCase() ?? "";

      return name.includes(query) || username.includes(query);
    });

    // Visitors already arrive newest first
    if (sortBy === "points") {
      matches.sort((a, b) => b.total_points - a.total_points);
    } else if (sortBy === "tokens") {
      matches.sort((a, b) => b.token_balance - a.token_balance);
    } else if (sortBy === "name") {
      matches.sort((a, b) =>
        getVisitorName(a).localeCompare(getVisitorName(b)),
      );
    }

    return matches;
  }, [visitors, search, sortBy]);

  const completedMissions = missionProgress.filter(
    (mission) => mission.is_completed,
  ).length;

  const closeDetails = () => {
    detailRequest.current = "";
    setSelectedVisitor(null);
  };

  // Android back button returns to the list before leaving the screen
  useEffect(() => {
    if (!selectedVisitor) return;

    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        closeDetails();
        return true;
      },
    );

    return () => subscription.remove();
  }, [selectedVisitor]);

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    await loadVisitors();
    setRefreshing(false);
  };

  const getStatusStyle = (status: string) => {
    switch (status.toLowerCase()) {
      case "approved":
        return { color: C.green, background: C.greenPale };
      case "fulfilled":
        return { color: C.blue, background: C.bluePale };
      case "pending":
        return { color: C.amber, background: C.amberPale };
      case "rejected":
      case "cancelled":
        return { color: C.red, background: C.redPale };
      default:
        return { color: C.textSoft, background: C.chip };
    }
  };

  const tabs: { value: DetailTab; label: string; count: number }[] = [
    { value: "animals", label: "Animals", count: collection.length },
    { value: "missions", label: "Missions", count: missionProgress.length },
    { value: "redemptions", label: "Redemptions", count: redemptions.length },
  ];

  const renderTabContent = () => {
    if (loadingDetails) {
      return (
        <View style={styles.empty}>
          <ActivityIndicator size="large" color={C.teal} />
          <Text style={styles.muted}>Loading visitor activity...</Text>
        </View>
      );
    }

    if (activeTab === "animals") {
      if (collection.length === 0) {
        return (
          <Empty
            icon="paw-outline"
            text="This visitor has not discovered any animals yet."
          />
        );
      }

      return collection.map((item) => (
        <View key={item.species_id} style={styles.card}>
          <Text style={styles.itemTitle}>
            {item.species?.common_name || "Unknown Animal"}
          </Text>
          <Detail
            icon="calendar-outline"
            text={`Discovered ${new Date(item.discovered_at).toLocaleDateString()}`}
          />
        </View>
      ));
    }

    if (activeTab === "missions") {
      if (missionProgress.length === 0) {
        return (
          <Empty
            icon="flag-outline"
            text="This visitor has no recorded mission progress."
          />
        );
      }

      return (
        <>
          <Text style={styles.summary}>
            {completedMissions} of {missionProgress.length} completed
          </Text>

          {missionProgress.map((mission) => (
            <View key={mission.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={[styles.itemTitle, styles.flex]}>
                  {mission.missions?.title || "Unknown Mission"}
                </Text>
                <Badge
                  label={mission.is_completed ? "Completed" : "In progress"}
                  {...getStatusStyle(
                    mission.is_completed ? "approved" : "pending",
                  )}
                />
              </View>
              <Detail
                icon="trending-up-outline"
                text={`Progress: ${mission.progress}`}
              />
              {mission.completed_at && (
                <Detail
                  icon="calendar-outline"
                  text={`Completed ${new Date(mission.completed_at).toLocaleDateString()}`}
                />
              )}
            </View>
          ))}
        </>
      );
    }

    if (redemptions.length === 0) {
      return (
        <Empty
          icon="gift-outline"
          text="This visitor has no redemption history."
        />
      );
    }

    return redemptions.map((redemption) => (
      <View key={redemption.id} style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={[styles.itemTitle, styles.flex]}>
            {redemption.rewards?.name || "Unknown Reward"}
          </Text>
          <Badge
            label={
              redemption.status.charAt(0).toUpperCase() +
              redemption.status.slice(1)
            }
            {...getStatusStyle(redemption.status)}
          />
        </View>
        <Detail
          icon="disc-outline"
          text={`${redemption.tokens_spent} tokens`}
        />
        <Detail
          icon="time-outline"
          text={new Date(redemption.redeemed_at).toLocaleString()}
        />
      </View>
    ));
  };

  if (loading || !isStaff) {
    return (
      <SafeAreaView style={styles.safe}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar style="dark" />
        <Header title="Visitor Management" onBack={goBack} />

        <View style={styles.center}>
          {loading ? (
            <>
              <ActivityIndicator size="large" color={C.teal} />
              <Text style={styles.muted}>Checking staff access...</Text>
            </>
          ) : (
            <>
              <Ionicons name="lock-closed-outline" size={40} color={C.muted} />
              <Text style={styles.emptyTitle}>Access Denied</Text>
              <Text style={styles.muted}>
                You do not have permission to access visitor management.
              </Text>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.flex}>
      <Stack.Screen
        options={{ headerShown: false, gestureEnabled: !selectedVisitor }}
      />
      <StatusBar style="dark" />

      {/* Visitor list. It stays mounted so the scroll position is kept */}
      <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
        <Header title="Visitor Management" onBack={goBack} />

        <View style={styles.screen}>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={19} color={C.muted} />
            <TextInput
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Search by name or username"
              placeholderTextColor={C.muted}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
            />
            {search.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearch("")}
                hitSlop={12}
                accessibilityLabel="Clear search"
              >
                <Ionicons name="close-circle" size={19} color={C.muted} />
              </TouchableOpacity>
            )}
          </View>

          <View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
              keyboardShouldPersistTaps="handled"
            >
              {SORT_OPTIONS.map(({ value, label }) => {
                const active = sortBy === value;

                return (
                  <TouchableOpacity
                    key={value}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setSortBy(value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <FlatList
            data={filteredVisitors}
            keyExtractor={(visitor) => visitor.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              styles.list,
              { paddingBottom: insets.bottom + 24 },
            ]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={refresh}
                tintColor={C.teal}
                colors={[C.teal]}
              />
            }
            ListHeaderComponent={
              <Text style={styles.summary}>
                {filteredVisitors.length} of {visitors.length} visitors
              </Text>
            }
            ListEmptyComponent={
              <Empty icon="people-outline" text="No visitors found." />
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.card, styles.visitorCard]}
                onPress={() => loadVisitorDetails(item)}
                accessibilityRole="button"
                accessibilityLabel={`View ${getVisitorName(item)}`}
              >
                <Avatar
                  name={getVisitorName(item)}
                  imageUrl={looks[item.id]?.avatar}
                />

                <View style={styles.flex}>
                  <Text style={styles.visitorName} numberOfLines={1}>
                    {getVisitorName(item)}
                  </Text>
                  <Text style={styles.muted} numberOfLines={1}>
                    @{item.username || "no-username"} · Joined{" "}
                    {new Date(item.created_at).toLocaleDateString()}
                  </Text>
                  <Text style={styles.stats}>
                    {item.total_points} points · {item.token_balance} tokens
                  </Text>
                </View>

                <Ionicons name="chevron-forward" size={20} color={C.muted} />
              </TouchableOpacity>
            )}
          />
        </View>
      </SafeAreaView>

      {/* Visitor details, shown over the list */}
      {selectedVisitor && (
        <SafeAreaView
          style={styles.detailScreen}
          edges={["top", "left", "right"]}
        >
          <Header title="Visitor Details" onBack={closeDetails} />

          <ScrollView
            key={selectedVisitor.id}
            style={styles.screen}
            contentContainerStyle={[
              styles.detailContent,
              { paddingBottom: insets.bottom + 24 },
            ]}
          >
            <View style={styles.card}>
              <View style={styles.profileRow}>
                <Avatar
                  name={getVisitorName(selectedVisitor)}
                  imageUrl={looks[selectedVisitor.id]?.avatar}
                  frameUrl={looks[selectedVisitor.id]?.frame}
                  large
                />
                <View style={styles.flex}>
                  <Text style={styles.visitorName}>
                    {getVisitorName(selectedVisitor)}
                  </Text>
                  <Text style={styles.muted}>
                    @{selectedVisitor.username || "no-username"}
                  </Text>
                </View>
              </View>

              <Detail
                icon="person-outline"
                text={`Display name: ${selectedVisitor.display_name || "Not set"}`}
              />
              <Detail
                icon="calendar-outline"
                text={`Registered ${new Date(selectedVisitor.created_at).toLocaleDateString()}`}
              />

              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>
                    {selectedVisitor.total_points}
                  </Text>
                  <Text style={styles.statLabel}>Total Points</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>
                    {selectedVisitor.token_balance}
                  </Text>
                  <Text style={styles.statLabel}>Tokens</Text>
                </View>
              </View>
            </View>

            <View style={styles.tabs}>
              {tabs.map(({ value, label, count }) => {
                const active = activeTab === value;

                return (
                  <TouchableOpacity
                    key={value}
                    style={[styles.tab, active && styles.tabActive]}
                    onPress={() => setActiveTab(value)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[styles.tabText, active && styles.tabTextActive]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {label}
                      {loadingDetails ? "" : ` (${count})`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {renderTabContent()}
          </ScrollView>
        </SafeAreaView>
      )}
    </View>
  );
}

function Header({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View style={styles.header}>
      <TouchableOpacity
        style={styles.backButton}
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Go back"
      >
        <Ionicons name="chevron-back" size={24} color={C.text} />
      </TouchableOpacity>
      <Text style={styles.headerTitle} numberOfLines={1}>
        {title}
      </Text>
    </View>
  );
}

function Avatar({
  name,
  imageUrl,
  frameUrl,
  large = false,
}: {
  name: string;
  imageUrl?: string | null;
  frameUrl?: string | null;
  large?: boolean;
}) {
  return (
    <View style={large ? styles.avatarLargeBox : undefined}>
      <View style={[styles.avatar, large && styles.avatarLarge]}>
        {imageUrl ? (
          <Image source={{ uri: imageUrl }} style={styles.avatarImage} />
        ) : (
          <Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text>
        )}
      </View>

      {frameUrl ? (
        <Image
          source={{ uri: frameUrl }}
          style={styles.avatarFrame}
          resizeMode="contain"
        />
      ) : null}
    </View>
  );
}

function Badge({
  label,
  color,
  background,
}: {
  label: string;
  color: string;
  background: string;
}) {
  return (
    <View style={[styles.badge, { backgroundColor: background }]}>
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

function Detail({
  icon,
  text,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: ReactNode;
}) {
  return (
    <View style={styles.detailRow}>
      <Ionicons name={icon} size={15} color={C.muted} />
      <Text style={styles.detail}>{text}</Text>
    </View>
  );
}

function Empty({
  icon,
  text,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
}) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={40} color={C.muted} />
      <Text style={styles.muted}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: C.white },
  screen: { flex: 1, backgroundColor: C.bg },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
    padding: 25,
    backgroundColor: C.bg,
  },
  muted: { color: C.muted, fontSize: 12, lineHeight: 18 },
  header: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    backgroundColor: C.white,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "800",
    color: C.text,
    marginLeft: 4,
  },
  searchBox: {
    height: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    margin: 16,
    marginBottom: 10,
    paddingHorizontal: 13,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
  },
  searchInput: { flex: 1, fontSize: 14, color: C.text, paddingVertical: 0 },
  chipRow: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  chip: {
    height: 36,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
  },
  chipActive: { backgroundColor: C.teal, borderColor: C.teal },
  chipText: { fontSize: 12, fontWeight: "700", color: C.textSoft },
  chipTextActive: { color: C.white },
  list: { padding: 16, paddingTop: 4 },
  summary: {
    color: C.textSoft,
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 10,
  },
  card: {
    backgroundColor: C.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    padding: 14,
    marginBottom: 10,
  },
  visitorCard: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.pale,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarLargeBox: {
    width: 84,
    height: 84,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarLarge: { width: 72, height: 72, borderRadius: 36 },
  avatarImage: { width: "100%", height: "100%", borderRadius: 36 },
  avatarFrame: {
    position: "absolute",
    top: 0,
    left: 0,
    width: 84,
    height: 84,
  },
  avatarText: { color: C.teal, fontSize: 18, fontWeight: "800" },
  visitorName: { fontSize: 15, fontWeight: "800", color: C.text },
  stats: {
    fontSize: 12,
    fontWeight: "700",
    color: C.textSoft,
    marginTop: 4,
  },
  detailScreen: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: C.white,
  },
  detailContent: { padding: 16 },
  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 6,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  detail: { flex: 1, fontSize: 13, color: C.textSoft },
  statsRow: { flexDirection: "row", gap: 10, marginTop: 14 },
  statBox: {
    flex: 1,
    backgroundColor: C.pale,
    borderRadius: 10,
    padding: 12,
    alignItems: "center",
  },
  statNumber: { fontSize: 20, fontWeight: "900", color: C.teal },
  statLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: C.textSoft,
    marginTop: 2,
  },
  tabs: {
    flexDirection: "row",
    padding: 3,
    borderRadius: 10,
    backgroundColor: C.border,
    marginTop: 4,
    marginBottom: 12,
  },
  tab: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  tabActive: { backgroundColor: C.white },
  tabText: { color: C.textSoft, fontSize: 12, fontWeight: "700" },
  tabTextActive: { color: C.teal, fontWeight: "800" },
  cardHeader: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  itemTitle: { fontSize: 14, fontWeight: "800", color: C.text },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: "800" },
  empty: { alignItems: "center", paddingTop: 40, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: C.text },
});
