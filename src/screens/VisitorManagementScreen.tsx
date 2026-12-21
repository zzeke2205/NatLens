import { supabase } from "@/lib/supabase";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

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

  const [selectedVisitor, setSelectedVisitor] = useState<Visitor | null>(null);

  const [loadingDetails, setLoadingDetails] = useState(false);
  const [collection, setCollection] = useState<CollectionItem[]>([]);
  const [missionProgress, setMissionProgress] = useState<MissionProgress[]>([]);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);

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
  };

  const loadVisitorDetails = async (visitor: Visitor) => {
    setSelectedVisitor(visitor);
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

  const filteredVisitors = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return visitors;

    return visitors.filter((visitor) => {
      const name = visitor.display_name?.toLowerCase() ?? "";
      const username = visitor.username?.toLowerCase() ?? "";

      return name.includes(query) || username.includes(query);
    });
  }, [visitors, search]);

  const getVisitorName = (visitor: Visitor) =>
    visitor.display_name || visitor.username || "Unnamed Visitor";

  const completedMissions = missionProgress.filter(
    (mission) => mission.is_completed,
  ).length;

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case "approved":
      case "fulfilled":
        return "#34857B";
      case "pending":
        return "#D99025";
      case "rejected":
      case "cancelled":
        return "#C65B5B";
      default:
        return "#52635B";
    }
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
          You do not have permission to access visitor management.
        </Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {selectedVisitor ? (
          <>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => setSelectedVisitor(null)}
            >
              <Text style={styles.backButtonText}>← Back to Visitors</Text>
            </TouchableOpacity>

            <Text style={styles.title}>Visitor Details</Text>
            <Text style={styles.muted}>
              View this visitor's NatLens activity and progress.
            </Text>

            <View style={styles.card}>
              <Text style={styles.visitorName}>
                {getVisitorName(selectedVisitor)}
              </Text>

              <Text style={styles.detail}>
                Username: {selectedVisitor.username || "Not set"}
              </Text>

              <Text style={styles.detail}>
                Display Name: {selectedVisitor.display_name || "Not set"}
              </Text>

              <Text style={styles.detail}>
                Registered:{" "}
                {new Date(selectedVisitor.created_at).toLocaleDateString()}
              </Text>

              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>
                    {selectedVisitor.token_balance}
                  </Text>
                  <Text style={styles.statLabel}>Tokens</Text>
                </View>

                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>
                    {selectedVisitor.total_points}
                  </Text>
                  <Text style={styles.statLabel}>Total Points</Text>
                </View>
              </View>
            </View>

            {loadingDetails ? (
              <View style={styles.loadingDetails}>
                <ActivityIndicator size="large" color="#34857B" />
                <Text style={styles.muted}>Loading visitor activity...</Text>
              </View>
            ) : (
              <>
                <Text style={styles.sectionTitle}>ZooDex Collection</Text>

                <View style={styles.summaryCard}>
                  <Text style={styles.summaryNumber}>{collection.length}</Text>
                  <Text style={styles.summaryLabel}>Animals Discovered</Text>
                </View>

                {collection.map((item) => (
                  <View key={item.species_id} style={styles.listCard}>
                    <Text style={styles.itemTitle}>
                      {item.species?.common_name || "Unknown Animal"}
                    </Text>
                    <Text style={styles.detail}>
                      Discovered:{" "}
                      {new Date(item.discovered_at).toLocaleDateString()}
                    </Text>
                  </View>
                ))}

                {collection.length === 0 && (
                  <Text style={styles.emptyText}>
                    This visitor has not discovered any animals yet.
                  </Text>
                )}

                <Text style={styles.sectionTitle}>Mission Progress</Text>

                <View style={styles.statsRow}>
                  <View style={styles.statBox}>
                    <Text style={styles.statNumber}>
                      {missionProgress.length}
                    </Text>
                    <Text style={styles.statLabel}>Total Missions</Text>
                  </View>

                  <View style={styles.statBox}>
                    <Text style={styles.statNumber}>{completedMissions}</Text>
                    <Text style={styles.statLabel}>Completed</Text>
                  </View>
                </View>

                {missionProgress.map((mission) => (
                  <View key={mission.id} style={styles.listCard}>
                    <View style={styles.cardHeader}>
                      <Text style={styles.itemTitle}>
                        {mission.missions?.title || "Unknown Mission"}
                      </Text>

                      <Text
                        style={[
                          styles.status,
                          {
                            color: mission.is_completed ? "#34857B" : "#D99025",
                          },
                        ]}
                      >
                        {mission.is_completed ? "COMPLETED" : "IN PROGRESS"}
                      </Text>
                    </View>

                    <Text style={styles.detail}>
                      Progress: {mission.progress}
                    </Text>

                    {mission.completed_at && (
                      <Text style={styles.detail}>
                        Completed:{" "}
                        {new Date(mission.completed_at).toLocaleDateString()}
                      </Text>
                    )}
                  </View>
                ))}

                {missionProgress.length === 0 && (
                  <Text style={styles.emptyText}>
                    This visitor has no recorded mission progress.
                  </Text>
                )}

                <Text style={styles.sectionTitle}>Redemption History</Text>

                <View style={styles.summaryCard}>
                  <Text style={styles.summaryNumber}>{redemptions.length}</Text>
                  <Text style={styles.summaryLabel}>Total Redemptions</Text>
                </View>

                {redemptions.map((redemption) => (
                  <View key={redemption.id} style={styles.listCard}>
                    <View style={styles.cardHeader}>
                      <Text style={styles.itemTitle}>
                        {redemption.rewards?.name || "Unknown Reward"}
                      </Text>

                      <Text
                        style={[
                          styles.status,
                          {
                            color: getStatusColor(redemption.status),
                          },
                        ]}
                      >
                        {redemption.status.toUpperCase()}
                      </Text>
                    </View>

                    <Text style={styles.detail}>
                      Tokens Spent: {redemption.tokens_spent}
                    </Text>

                    <Text style={styles.detail}>
                      Redeemed:{" "}
                      {new Date(redemption.redeemed_at).toLocaleString()}
                    </Text>
                  </View>
                ))}

                {redemptions.length === 0 && (
                  <Text style={styles.emptyText}>
                    This visitor has no redemption history.
                  </Text>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <Text style={styles.title}>Visitor Management</Text>

            <Text style={styles.muted}>
              View registered visitors and their activity.
            </Text>

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={loadVisitors}
            >
              <Text style={styles.buttonText}>Refresh Visitors</Text>
            </TouchableOpacity>

            <Text style={styles.sectionTitle}>
              Registered Visitors ({visitors.length})
            </Text>

            <TextInput
              style={styles.searchInput}
              placeholder="Search by name or username..."
              placeholderTextColor="#8E9A94"
              value={search}
              onChangeText={setSearch}
              autoCapitalize="none"
            />

            {filteredVisitors.map((visitor) => (
              <TouchableOpacity
                key={visitor.id}
                style={styles.card}
                onPress={() => loadVisitorDetails(visitor)}
              >
                <View style={styles.cardHeader}>
                  <Text style={styles.visitorName}>
                    {getVisitorName(visitor)}
                  </Text>
                  <Text style={styles.viewLabel}>VIEW →</Text>
                </View>

                <Text style={styles.detail}>
                  @{visitor.username || "no-username"}
                </Text>

                <View style={styles.statsRow}>
                  <Text style={styles.smallStat}>
                    {visitor.total_points} points
                  </Text>

                  <Text style={styles.smallStat}>
                    {visitor.token_balance} tokens
                  </Text>
                </View>

                <Text style={styles.dateText}>
                  Joined: {new Date(visitor.created_at).toLocaleDateString()}
                </Text>
              </TouchableOpacity>
            ))}

            {filteredVisitors.length === 0 && (
              <Text style={styles.emptyText}>No visitors found.</Text>
            )}
          </>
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
  searchInput: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5EAE8",
    borderRadius: 12,
    padding: 14,
    fontSize: 14,
    color: "#1C2B23",
    marginBottom: 14,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E5EAE8",
  },
  listCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#E5EAE8",
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  visitorName: {
    flex: 1,
    fontSize: 17,
    fontWeight: "800",
    color: "#1C2B23",
  },
  itemTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: "800",
    color: "#1C2B23",
  },
  viewLabel: {
    fontSize: 11,
    fontWeight: "900",
    color: "#34857B",
  },
  detail: {
    fontSize: 13,
    color: "#52635B",
    marginTop: 6,
  },
  dateText: {
    fontSize: 11,
    color: "#8E9A94",
    marginTop: 10,
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  statBox: {
    flex: 1,
    backgroundColor: "#E9F1F0",
    borderRadius: 12,
    padding: 14,
    alignItems: "center",
  },
  statNumber: {
    fontSize: 22,
    fontWeight: "900",
    color: "#34857B",
  },
  statLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#52635B",
    marginTop: 4,
    textAlign: "center",
  },
  smallStat: {
    fontSize: 12,
    fontWeight: "700",
    color: "#52635B",
  },
  summaryCard: {
    backgroundColor: "#E9F1F0",
    borderRadius: 12,
    padding: 18,
    alignItems: "center",
    marginBottom: 12,
  },
  summaryNumber: {
    fontSize: 28,
    fontWeight: "900",
    color: "#34857B",
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#52635B",
    marginTop: 4,
  },
  status: {
    fontSize: 10,
    fontWeight: "900",
  },
  emptyText: {
    color: "#8E9A94",
    fontSize: 13,
    textAlign: "center",
    marginTop: 15,
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#E9F1F0",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    marginBottom: 18,
  },
  backButtonText: {
    color: "#34857B",
    fontWeight: "800",
    fontSize: 13,
  },
  loadingDetails: {
    alignItems: "center",
    padding: 30,
    gap: 10,
  },
});
