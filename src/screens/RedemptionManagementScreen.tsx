import { supabase } from "@/lib/supabase";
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

export default function RedemptionManagementScreen() {
  const [loading, setLoading] = useState(true);
  const [isStaff, setIsStaff] = useState(false);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [selectedFilter, setSelectedFilter] = useState<FilterStatus>("all");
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
              const { error: updateError } = await supabase
                .from("redemptions")
                .update({ status: newStatus })
                .eq("id", redemption.id);

              error = updateError;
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

  const getStatusColor = (status: RedemptionStatus) => {
    switch (status) {
      case "pending":
        return "#D99025";
      case "approved":
        return "#34857B";
      case "fulfilled":
        return "#3975B7";
      case "rejected":
      case "cancelled":
        return "#C65B5B";
      default:
        return "#52635B";
    }
  };

  const filteredRedemptions =
    selectedFilter === "all"
      ? redemptions
      : redemptions.filter((item) => item.status === selectedFilter);

  const countByStatus = (status: FilterStatus) => {
    if (status === "all") return redemptions.length;

    return redemptions.filter((item) => item.status === status).length;
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#34857B" />
        <Text style={styles.muted}>Checking staff access...</Text>
      </View>
    );
  }

  if (!isStaff) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Access Denied</Text>
        <Text style={styles.muted}>
          You do not have permission to access redemption management.
        </Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Redemption Management</Text>

        <Text style={styles.muted}>
          Review and manage visitor reward redemption requests.
        </Text>

        <TouchableOpacity
          style={styles.primaryButton}
          onPress={loadRedemptions}
        >
          <Text style={styles.buttonText}>Refresh Redemptions</Text>
        </TouchableOpacity>

        <Text style={styles.sectionTitle}>
          Redemption Requests ({redemptions.length})
        </Text>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterContainer}
        >
          {filters.map((filter) => (
            <TouchableOpacity
              key={filter}
              style={[
                styles.filterButton,
                selectedFilter === filter && styles.selectedFilter,
              ]}
              onPress={() => setSelectedFilter(filter)}
            >
              <Text
                style={[
                  styles.filterText,
                  selectedFilter === filter && styles.selectedFilterText,
                ]}
              >
                {filter.charAt(0).toUpperCase() + filter.slice(1)} (
                {countByStatus(filter)})
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {filteredRedemptions.map((redemption) => (
          <View key={redemption.id} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.rewardName}>
                {redemption.rewards?.name || "Unknown Reward"}
              </Text>

              <Text
                style={[
                  styles.status,
                  { color: getStatusColor(redemption.status) },
                ]}
              >
                {redemption.status === "approved" &&
                redemption.rewards?.cosmetic_id
                  ? "APPROVED · UNLOCKED"
                  : redemption.status.toUpperCase()}
              </Text>
            </View>

            <Text style={styles.detail}>
              Visitor: {getVisitorName(redemption)}
            </Text>

            <Text style={styles.detail}>
              Tokens Spent: {redemption.tokens_spent}
            </Text>

            <Text style={styles.detail}>
              Redeemed: {new Date(redemption.redeemed_at).toLocaleString()}
            </Text>

            <Text style={styles.idText}>Redemption ID: {redemption.id}</Text>

            {updatingId === redemption.id ? (
              <ActivityIndicator color="#34857B" style={{ marginTop: 14 }} />
            ) : (
              <View style={styles.actions}>
                {redemption.status === "pending" && (
                  <>
                    <TouchableOpacity
                      style={styles.approveButton}
                      onPress={() => updateStatus(redemption, "approved")}
                    >
                      <Text style={styles.buttonText}>Approve</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.rejectButton}
                      onPress={() => updateStatus(redemption, "rejected")}
                    >
                      <Text style={styles.buttonText}>Reject</Text>
                    </TouchableOpacity>
                  </>
                )}

                {redemption.status === "approved" &&
                  !redemption.rewards?.cosmetic_id && (
                    <TouchableOpacity
                      style={styles.fulfillButton}
                      onPress={() => updateStatus(redemption, "fulfilled")}
                    >
                      <Text style={styles.buttonText}>Mark as Fulfilled</Text>
                    </TouchableOpacity>
                  )}
              </View>
            )}
          </View>
        ))}

        {filteredRedemptions.length === 0 && (
          <Text style={styles.emptyText}>
            No redemption requests found for this filter.
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F7F8",
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 25,
    backgroundColor: "#F5F7F8",
  },
  title: {
    fontSize: 26,
    fontWeight: "900",
    color: "#1C2B23",
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: "#1C2B23",
    marginTop: 24,
    marginBottom: 14,
  },
  muted: {
    color: "#8E9A94",
    fontSize: 13,
    lineHeight: 20,
  },
  primaryButton: {
    backgroundColor: "#34857B",
    padding: 15,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 20,
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  filterContainer: {
    gap: 8,
    paddingBottom: 16,
  },
  filterButton: {
    backgroundColor: "#E9F1F0",
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 20,
  },
  selectedFilter: {
    backgroundColor: "#34857B",
  },
  filterText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#52635B",
  },
  selectedFilterText: {
    color: "#FFFFFF",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E5EAE8",
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 10,
  },
  rewardName: {
    flex: 1,
    fontSize: 16,
    fontWeight: "800",
    color: "#1C2B23",
  },
  status: {
    fontSize: 11,
    fontWeight: "900",
  },
  detail: {
    fontSize: 13,
    color: "#52635B",
    marginTop: 6,
  },
  idText: {
    fontSize: 10,
    color: "#8E9A94",
    marginTop: 10,
  },
  actions: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
    marginTop: 14,
  },
  approveButton: {
    backgroundColor: "#34857B",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 9,
  },
  rejectButton: {
    backgroundColor: "#C65B5B",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 9,
  },
  fulfillButton: {
    backgroundColor: "#3975B7",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 9,
  },
  emptyText: {
    color: "#8E9A94",
    fontSize: 13,
    textAlign: "center",
    marginTop: 25,
  },
});
