import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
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

type RedemptionStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "fulfilled"
  | "cancelled";

type Redemption = {
  id: string;
  user_id: string;
  reward_id: string;
  tokens_spent: number;
  status: RedemptionStatus;
  redeemed_at: string;
  profiles: {
    username: string | null;
    display_name: string | null;
  } | null;
  rewards: {
    name: string;
    cosmetic_id: string | null;
  } | null;
};

type FilterStatus = "all" | RedemptionStatus;

const filters: FilterStatus[] = [
  "all",
  "pending",
  "approved",
  "rejected",
  "fulfilled",
];

const STATUS_s: Record<
  RedemptionStatus,
  { color: string; background: string }
> = {
  pending: { color: C.amber, background: C.amberPale },
  approved: { color: C.green, background: C.greenPale },
  fulfilled: { color: C.blue, background: C.bluePale },
  rejected: { color: C.red, background: C.redPale },
  cancelled: { color: C.textSoft, background: C.chip },
};

const capitalize = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1);

export default function RedemptionManagementScreen() {
  const [loading, setLoading] = useState(true);
  const [isStaff, setIsStaff] = useState(false);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [selectedFilter, setSelectedFilter] = useState<FilterStatus>("pending");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const insets = useSafeAreaInsets();
  const [updatingId, setUpdatingId] = useState<string | null>(null);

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
    await loadRedemptions();
    setLoading(false);
  };

  const loadRedemptions = async () => {
    const { data, error } = await supabase
      .from("redemptions")
      .select(
        `
        id,
        user_id,
        reward_id,
        tokens_spent,
        status,
        redeemed_at,
        profiles (
          username,
          display_name
        ),
        rewards (
  name,
  cosmetic_id
)
      `,
      )
      .order("redeemed_at", { ascending: false });

    if (error) {
      Alert.alert("Error", error.message);
      return;
    }

    setRedemptions((data ?? []) as unknown as Redemption[]);
  };

  const updateStatus = (
    redemption: Redemption,
    newStatus: RedemptionStatus,
  ) => {
    const actionLabel =
      newStatus === "approved"
        ? "approve"
        : newStatus === "rejected"
          ? "reject"
          : "mark as fulfilled";

    Alert.alert(
      "Confirm Action",
      `Are you sure you want to ${actionLabel} this redemption?`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Confirm",
          onPress: async () => {
            setUpdatingId(redemption.id);

            let error = null;

            if (newStatus === "rejected") {
              const { error: rpcError } = await supabase.rpc(
                "reject_redemption",
                {
                  p_redemption_id: redemption.id,
                },
              );

              error = rpcError;
            } else if (newStatus === "approved") {
              const { error: rpcError } = await supabase.rpc(
                "approve_redemption",
                {
                  p_redemption_id: redemption.id,
                },
              );

              error = rpcError;
            } else {
              const { error: rpcError } = await supabase.rpc(
                "fulfill_redemption",
                {
                  p_redemption_id: redemption.id,
                },
              );

              error = rpcError;
            }

            setUpdatingId(null);

            if (error) {
              Alert.alert("Update Failed", error.message);
              return;
            }

            Alert.alert("Success", `Redemption ${newStatus} successfully.`);

            await loadRedemptions();
          },
        },
      ],
    );
  };

  const getVisitorName = (redemption: Redemption) => {
    return (
      redemption.profiles?.display_name ||
      redemption.profiles?.username ||
      "Unknown Visitor"
    );
  };

  const countByStatus = (status: FilterStatus) => {
    if (status === "all") return redemptions.length;

    return redemptions.filter((item) => item.status === status).length;
  };

  const query = search.trim().toLowerCase();
  const visibleRedemptions = redemptions.filter(
    (item) =>
      (selectedFilter === "all" || item.status === selectedFilter) &&
      [
        item.profiles?.display_name,
        item.profiles?.username,
        item.rewards?.name,
        item.id,
      ].some((value) => (value ?? "").toLowerCase().includes(query)),
  );

  const refresh = async () => {
    setRefreshing(true);
    await loadRedemptions();
    setRefreshing(false);
  };

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  };

  const renderRedemption = ({ item }: { item: Redemption }) => {
    const statusStyle = STATUS_s[item.status];
    const isCosmetic = Boolean(item.rewards?.cosmetic_id);
    const canFulfill = item.status === "approved" && !isCosmetic;

    return (
      <View style={s.card}>
        <View style={s.cardHeader}>
          <Text style={s.rewardName}>
            {item.rewards?.name || "Unknown Reward"}
          </Text>

          <View style={[s.badge, { backgroundColor: statusStyle.background }]}>
            <Text style={[s.badgeText, { color: statusStyle.color }]}>
              {item.status === "approved" && isCosmetic
                ? "Approved · Unlocked"
                : capitalize(item.status)}
            </Text>
          </View>
        </View>

        <Detail icon="person-outline" text={getVisitorName(item)} />
        <Detail icon="disc-outline" text={`${item.tokens_spent} tokens`} />
        <Detail
          icon="time-outline"
          text={new Date(item.redeemed_at).toLocaleString()}
        />

        <Text style={s.idText} selectable>
          ID: {item.id}
        </Text>

        {updatingId === item.id ? (
          <ActivityIndicator color={C.teal} style={s.spinner} />
        ) : item.status === "pending" ? (
          <View style={s.actions}>
            <TouchableOpacity
              style={[
                s.actionButton,
                s.rejectButton,
                updatingId !== null && s.disabledButton,
              ]}
              onPress={() => updateStatus(item, "rejected")}
              disabled={updatingId !== null}
              accessibilityRole="button"
            >
              <Ionicons name="close" size={18} color={C.red} />
              <Text style={s.rejectText}>Reject</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                s.actionButton,
                s.primaryButton,
                updatingId !== null && s.disabledButton,
              ]}
              onPress={() => updateStatus(item, "approved")}
              disabled={updatingId !== null}
              accessibilityRole="button"
            >
              <Ionicons name="checkmark" size={18} color={C.white} />
              <Text style={s.primaryText}>Approve</Text>
            </TouchableOpacity>
          </View>
        ) : canFulfill ? (
          <View style={s.actions}>
            <TouchableOpacity
              style={[
                s.actionButton,
                s.primaryButton,
                updatingId !== null && s.disabledButton,
              ]}
              onPress={() => updateStatus(item, "fulfilled")}
              disabled={updatingId !== null}
              accessibilityRole="button"
            >
              <Ionicons name="gift-outline" size={18} color={C.white} />
              <Text style={s.primaryText}>Mark as Fulfilled</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <SafeAreaView style={s.safe} edges={["top", "left", "right"]}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="dark" />

      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity
          style={s.backButton}
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={24} color={C.text} />
        </TouchableOpacity>
        <Text style={s.headerTitle} numberOfLines={1}>
          Redemption Management
        </Text>
      </View>

      {loading || !isStaff ? (
        <View style={s.center}>
          {loading ? (
            <>
              <ActivityIndicator size="large" color={C.teal} />
              <Text style={s.muted}>Checking staff access...</Text>
            </>
          ) : (
            <>
              <Ionicons name="lock-closed-outline" size={40} color={C.muted} />
              <Text style={s.emptyTitle}>Access Denied</Text>
              <Text style={s.muted}>
                You do not have permission to access redemption management.
              </Text>
            </>
          )}
        </View>
      ) : (
        <View style={s.screen}>
          {/* Search and filters */}
          <View style={s.searchBox}>
            <Ionicons name="search-outline" size={19} color={C.muted} />
            <TextInput
              style={s.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Search visitor, reward or ID"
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
              contentContainerStyle={s.filterRow}
              keyboardShouldPersistTaps="handled"
            >
              {filters.map((filter) => {
                const active = selectedFilter === filter;

                return (
                  <TouchableOpacity
                    key={filter}
                    style={[s.filter, active && s.filterActive]}
                    onPress={() => setSelectedFilter(filter)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[s.filterText, active && s.filterTextActive]}>
                      {capitalize(filter)} ({countByStatus(filter)})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <FlatList
            data={visibleRedemptions}
            keyExtractor={(item) => item.id}
            renderItem={renderRedemption}
            extraData={updatingId}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              s.list,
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
            ListEmptyComponent={
              <View style={s.empty}>
                <Ionicons name="gift-outline" size={40} color={C.muted} />
                <Text style={s.emptyTitle}>
                  {query ? "No matches" : "Nothing here"}
                </Text>
                <Text style={s.muted}>
                  {query
                    ? "Try another search or filter."
                    : "No redemption requests found for this filter."}
                </Text>
              </View>
            }
          />
        </View>
      )}
    </SafeAreaView>
  );
}

function Detail({
  icon,
  text,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
}) {
  return (
    <View style={s.detailRow}>
      <Ionicons name={icon} size={15} color={C.muted} />
      <Text style={s.detail}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  // ==========================================
  // BASE LAYOUT
  // ==========================================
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

  // ==========================================
  // HEADER & NAVIGATION
  // ==========================================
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

  // ==========================================
  // SEARCH & FILTERS
  // ==========================================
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
  filterRow: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  filter: {
    height: 36,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
  },
  filterActive: { backgroundColor: C.teal, borderColor: C.teal },
  filterText: { fontSize: 12, fontWeight: "700", color: C.textSoft },
  filterTextActive: { color: C.white },

  // ==========================================
  // REWARD LIST & CARDS
  // ==========================================
  list: { padding: 16, paddingTop: 8 },
  card: {
    backgroundColor: C.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    padding: 14,
    marginBottom: 10,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 4,
  },
  rewardName: { flex: 1, fontSize: 15, fontWeight: "800", color: C.text },

  // ==========================================
  // STATUS BADGES
  // ==========================================
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: "800" },

  // ==========================================
  // REWARD DETAILS
  // ==========================================
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  detail: { flex: 1, fontSize: 13, color: C.textSoft },
  idText: { fontSize: 10, color: C.muted, marginTop: 10 },

  // ==========================================
  // ACTION BUTTONS
  // ==========================================
  actions: { flexDirection: "row", gap: 10, marginTop: 12 },
  actionButton: {
    flex: 1,
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  primaryButton: { backgroundColor: C.teal, borderColor: C.teal },
  primaryText: { color: C.white, fontWeight: "800" },
  rejectButton: { backgroundColor: C.white, borderColor: C.red },
  rejectText: { color: C.red, fontWeight: "800" },
  disabledButton: { opacity: 0.5 },

  // ==========================================
  // LOADING & EMPTY STATES
  // ==========================================
  spinner: { height: 44, marginTop: 12 },
  empty: { alignItems: "center", paddingTop: 60, gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: C.text },
  muted: { color: C.muted, fontSize: 12, lineHeight: 18 },
});
