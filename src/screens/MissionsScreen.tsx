import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type TextStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Mission = {
  id: string;
  title: string;
  description: string | null;
  mission_type: string;
  target_value: number | null;
  points_reward: number;
  token_reward: number;
  start_at: string | null;
  end_at: string | null;
};

type UserMission = {
  mission_id: string;
  progress: number;
  is_completed: boolean;
};

type Reward = {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  token_cost: number;
  stock_quantity: number | null;
  is_active: boolean;
  cosmetic_id: string | null;
};

type Redemption = {
  id: string;
  reward_id: string;
  tokens_spent: number;
  status: string;
  redeemed_at: string;
};

type Section = "Missions" | "Rewards";
type MissionFilter = "All" | "In progress" | "Completed";
type RewardFilter = "All" | "Items" | "Cosmetics";

const C = {
  teal: "#34857B",
  pale: "#E9F1F0",
  bg: "#F7F6F2",
  white: "#FFFFFF",
  text: "#1C2B23",
  muted: "#8E9A94",
  border: "#E5EAE8",
  green: "#52A66A",
  orange: "#FF6A48",
};

// Remembers what was last shown, so switching tabs doesn't replay animations
const lastShown = new Map<string, number>();

function ProgressBar({ id, percent }: { id: string; percent: number }) {
  const width = useRef(new Animated.Value(lastShown.get(id) ?? 0)).current;

  useEffect(() => {
    lastShown.set(id, percent);
    Animated.timing(width, {
      toValue: percent,
      duration: 600,
      useNativeDriver: false,
    }).start();
  }, [id, percent, width]);

  return (
    <View style={s.progressTrack}>
      <Animated.View
        style={[
          s.progressFill,
          {
            width: width.interpolate({
              inputRange: [0, 100],
              outputRange: ["0%", "100%"],
            }),
          },
        ]}
      />
    </View>
  );
}

type DigitProps = {
  from: number;
  to: number;
  height: number;
  style: StyleProp<TextStyle>;
};

function Digit({ from, to, height, style }: DigitProps) {
  const position = useRef(new Animated.Value(from)).current;

  useEffect(() => {
    Animated.timing(position, {
      toValue: to,
      duration: 800,
      useNativeDriver: true,
    }).start();
  }, [to, position]);

  const translateY = position.interpolate({
    inputRange: [0, 9],
    outputRange: [0, -9 * height],
  });

  return (
    <View style={{ height, overflow: "hidden" }}>
      <Animated.View style={{ transform: [{ translateY }] }}>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <Text
            key={n}
            allowFontScaling={false}
            style={[style, { marginTop: 0, height, lineHeight: height }]}
          >
            {n}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

function Odometer({
  id,
  value,
  height,
  style,
}: {
  id: string;
  value: number;
  height: number;
  style: StyleProp<TextStyle>;
}) {
  const [start] = useState(() => lastShown.get(id) ?? 0);

  useEffect(() => {
    lastShown.set(id, value);
  }, [id, value]);

  const digits = String(value).split("");

  return (
    <View
      style={{ flexDirection: "row" }}
      accessible
      accessibilityLabel={String(value)}
    >
      {digits.map((digit, index) => {
        const place = digits.length - 1 - index;
        return (
          <Digit
            key={place}
            from={Math.floor(start / 10 ** place) % 10}
            to={Number(digit)}
            height={height}
            style={style}
          />
        );
      })}
    </View>
  );
}

export default function MissionsScreen() {
  const [section, setSection] = useState<Section>("Missions");
  const [missionFilter, setMissionFilter] = useState<MissionFilter>("All");
  const [rewardFilter, setRewardFilter] = useState<RewardFilter>("All");

  const [missions, setMissions] = useState<Mission[]>([]);
  const [progress, setProgress] = useState<UserMission[]>([]);
  const [missionLoading, setMissionLoading] = useState(true);
  const [missionError, setMissionError] = useState<string | null>(null);

  const [rewards, setRewards] = useState<Reward[]>([]);
  const [rewardNameMap, setRewardNameMap] = useState<Record<string, string>>(
    {},
  );
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [showAllRedemptions, setShowAllRedemptions] = useState(false);
  const [refundMap, setRefundMap] = useState<Record<string, number>>({});
  const [tokenBalance, setTokenBalance] = useState(0);
  const [rewardLoading, setRewardLoading] = useState(true);
  const [rewardError, setRewardError] = useState<string | null>(null);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);

  const [refreshing, setRefreshing] = useState(false);

  const hasMissions = useRef(false);
  const hasRewards = useRef(false);
  const missionRequest = useRef(0); // only the newest load may update the screen
  const rewardRequest = useRef(0);
  const syncing = useRef(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const loadRewards = useCallback(async () => {
    const request = ++rewardRequest.current;

    try {
      // Reads the saved session, without another network request
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) throw sessionError;
      const user = session?.user;

      if (!user) {
        setRewardError("Please log in to view rewards.");
        setRewards([]);
        setRedemptions([]);
        setTokenBalance(0);
        return;
      }

      const [
        profileResult,
        rewardResult,
        redemptionResult,
        refundResult,
        ownedCosmeticsResult,
        cosmeticImageResult,
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("token_balance")
          .eq("id", user.id)
          .maybeSingle(),

        supabase
          .from("rewards")
          .select(
            "id, name, description, image_url, token_cost, stock_quantity, is_active, cosmetic_id",
          )
          .order("created_at", { ascending: false }),

        supabase
          .from("redemptions")
          .select("id, reward_id, tokens_spent, status, redeemed_at")
          .eq("user_id", user.id)
          .order("redeemed_at", { ascending: false }),

        supabase
          .from("token_transactions")
          .select("redemption_id, amount")
          .eq("user_id", user.id)
          .eq("transaction_type", "adjustment")
          .gt("amount", 0)
          .not("redemption_id", "is", null),

        supabase
          .from("user_cosmetics")
          .select("cosmetic_id")
          .eq("user_id", user.id),

        // Pictures for avatar and frame rewards without their own image
        supabase.from("cosmetics").select("id, image_url"),
      ]);

      if (profileResult.error) throw profileResult.error;
      if (rewardResult.error) throw rewardResult.error;
      if (redemptionResult.error) throw redemptionResult.error;
      if (refundResult.error) throw refundResult.error;
      if (ownedCosmeticsResult.error) throw ownedCosmeticsResult.error;

      if (request !== rewardRequest.current) return;

      setTokenBalance(profileResult.data?.token_balance ?? 0);

      // Only active rewards are displayed as available rewards.
      // All rewards are still retrieved so redemption history can
      // display the original reward name, even if it is now inactive.
      const allRewards = (rewardResult.data ?? []) as Reward[];

      setRewardNameMap(
        Object.fromEntries(
          allRewards.map((reward) => [reward.id, reward.name]),
        ),
      );

      const ownedCosmeticIds = new Set(
        (ownedCosmeticsResult.data ?? []).map((item) => item.cosmetic_id),
      );

      const unavailableCosmeticRewardIds = new Set(
        (redemptionResult.data ?? [])
          .filter((redemption) =>
            ["pending", "approved", "fulfilled"].includes(redemption.status),
          )
          .map((redemption) => redemption.reward_id),
      );

      const availableRewards = allRewards.filter((reward) => {
        if (!reward.is_active) return false;

        // Ordinary rewards remain available as usual.
        if (!reward.cosmetic_id) return true;

        // Hide cosmetics already owned by the visitor.
        if (ownedCosmeticIds.has(reward.cosmetic_id)) return false;

        // Hide cosmetics with an active or completed redemption.
        if (unavailableCosmeticRewardIds.has(reward.id)) return false;

        return true;
      });

      // A missing picture is not worth failing the whole screen over
      const cosmeticImages = new Map(
        (cosmeticImageResult.data ?? []).map(
          (item) => [item.id, item.image_url] as const,
        ),
      );

      setRewards(
        availableRewards.map((reward) => ({
          ...reward,
          image_url:
            reward.image_url || cosmeticImages.get(reward.cosmetic_id) || null,
        })),
      );
      setRedemptions((redemptionResult.data ?? []) as Redemption[]);
      const refunds = refundResult.data ?? [];

      setRefundMap(
        Object.fromEntries(
          refunds
            .filter((item) => item.redemption_id !== null)
            .map((item) => [item.redemption_id!, item.amount]),
        ),
      );
      setRewardError(null);
      hasRewards.current = true;
    } catch (err) {
      console.error("Failed to load rewards:", err);

      // A failed background refresh keeps what is already shown
      if (hasRewards.current || request !== rewardRequest.current) return;

      setRewardError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading rewards.",
      );
    } finally {
      setRewardLoading(false);
    }
  }, []);

  // Check unfinished missions against the visitor's discoveries
  const syncMissions = useCallback(
    async (userId: string, pending: string[], missionIds: string[]) => {
      if (syncing.current || pending.length === 0) return;
      syncing.current = true;

      try {
        // One at a time, so token awards can't collide with each other
        for (const missionId of pending) {
          const { error } = await supabase.rpc("complete_mission", {
            p_mission_id: missionId,
          });

          if (error) {
            console.warn(
              `Could not refresh mission ${missionId}:`,
              error.message,
            );
          }
        }

        const { data, error } = await supabase
          .from("user_missions")
          .select("mission_id, progress, is_completed")
          .eq("user_id", userId)
          .in("mission_id", missionIds);

        if (error) throw error;

        const updated = (data ?? []) as UserMission[];
        setProgress(updated);

        // A newly completed mission changes the token balance
        const newlyCompleted = updated.some(
          (item) => item.is_completed && pending.includes(item.mission_id),
        );
        if (newlyCompleted) await loadRewards();
      } catch (err) {
        console.warn("Could not sync mission progress:", err);
      } finally {
        syncing.current = false;
      }
    },
    [loadRewards],
  );

  const loadMissions = useCallback(async () => {
    const request = ++missionRequest.current;

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) throw sessionError;
      const user = session?.user;

      if (!user) {
        setMissionError("Please log in to view your missions.");
        setMissions([]);
        setProgress([]);
        return;
      }

      const [missionResult, progressResult] = await Promise.all([
        supabase
          .from("missions")
          .select(
            "id, title, description, mission_type, target_value, points_reward, token_reward, start_at, end_at",
          )
          .eq("is_active", true),

        supabase
          .from("user_missions")
          .select("mission_id, progress, is_completed")
          .eq("user_id", user.id),
      ]);

      if (missionResult.error) throw missionResult.error;
      if (progressResult.error) throw progressResult.error;
      if (request !== missionRequest.current) return;

      const now = new Date();

      const availableMissions = (missionResult.data ?? []).filter((mission) => {
        const hasStarted =
          !mission.start_at || new Date(mission.start_at) <= now;
        const hasNotEnded = !mission.end_at || new Date(mission.end_at) >= now;

        return hasStarted && hasNotEnded;
      }) as Mission[];

      const missionIds = availableMissions.map((mission) => mission.id);
      const userProgress = (
        (progressResult.data ?? []) as UserMission[]
      ).filter((item) => missionIds.includes(item.mission_id));

      setMissions(availableMissions);
      setProgress(userProgress);
      setMissionError(null);
      setMissionLoading(false); // show the list before syncing
      hasMissions.current = true;

      const completedIds = new Set(
        userProgress
          .filter((item) => item.is_completed)
          .map((item) => item.mission_id),
      );

      await syncMissions(
        user.id,
        missionIds.filter((id) => !completedIds.has(id)),
        missionIds,
      );
    } catch (err) {
      console.error("Failed to load missions:", err);

      if (hasMissions.current || request !== missionRequest.current) return;

      setMissionError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading missions.",
      );
    } finally {
      setMissionLoading(false);
    }
  }, [syncMissions]);

  useFocusEffect(
    useCallback(() => {
      setShowAllRedemptions(false);

      // Spinners only show on the first visit; later visits refresh quietly
      loadMissions();
      loadRewards();
      return () => scrollRef.current?.scrollTo({ y: 0, animated: false });
    }, [loadMissions, loadRewards]),
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadMissions(), loadRewards()]);
    setRefreshing(false);
  };

  const getProgress = (missionId: string) =>
    progress.find((item) => item.mission_id === missionId);

  const confirmRedeem = (reward: Reward) => {
    if (tokenBalance < reward.token_cost) {
      Alert.alert(
        "Not enough tokens",
        "Complete more missions to earn tokens before redeeming this reward.",
      );
      return;
    }

    if (reward.stock_quantity !== null && reward.stock_quantity <= 0) {
      Alert.alert("Out of stock", "This reward is currently unavailable.");
      return;
    }

    Alert.alert(
      "Confirm redemption",
      `Redeem "${reward.name}" for ${reward.token_cost} tokens?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Redeem",
          onPress: async () => {
            setRedeemingId(reward.id);

            try {
              const { error } = await supabase.rpc("redeem_reward", {
                p_reward_id: reward.id,
              });

              if (error) throw error;

              await loadRewards();

              Alert.alert(
                "Redemption successful",
                reward.cosmetic_id
                  ? `${reward.name} is now unlocked.`
                  : `${reward.name} is waiting for staff approval.`,
              );
            } catch (err) {
              console.error("Reward redemption failed:", err);

              Alert.alert(
                "Redemption failed",
                err instanceof Error
                  ? err.message
                  : "Unable to redeem this reward. Please try again.",
              );
            } finally {
              setRedeemingId(null);
            }
          },
        },
      ],
    );
  };

  const renderMissions = () => {
    if (missionLoading) {
      return (
        <View style={s.stateContainer}>
          <ActivityIndicator size="large" color={C.teal} />
          <Text style={s.stateText}>Loading missions...</Text>
        </View>
      );
    }

    if (missionError) {
      return (
        <View style={s.stateContainer}>
          <Text style={s.stateTitle}>Unable to load missions</Text>
          <Text style={s.stateText}>{missionError}</Text>
          <TouchableOpacity style={s.retryButton} onPress={loadMissions}>
            <Text style={s.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (missions.length === 0) {
      return (
        <View style={s.stateContainer}>
          <Text style={s.emptyIcon}>🧭</Text>
          <Text style={s.stateTitle}>No missions available yet</Text>
          <Text style={s.stateText}>
            New missions will appear here when they are published by the zoo.
          </Text>
        </View>
      );
    }

    const visibleMissions = missions.filter((mission) => {
      const done = getProgress(mission.id)?.is_completed ?? false;
      return (
        missionFilter === "All" || done === (missionFilter === "Completed")
      );
    });
    const completedCount = progress.filter((item) => item.is_completed).length;

    return (
      <View style={s.list}>
        <View style={s.summary}>
          <Text style={s.summaryLabel}>YOUR PROGRESS</Text>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginTop: 5,
              marginBottom: 10,
            }}
          >
            <Odometer
              id="completed"
              value={completedCount}
              height={26}
              style={s.summaryValue}
            />
            <Text style={[s.summaryValue, { marginTop: 0 }]}>
              {" "}
              / {missions.length} completed
            </Text>
          </View>
          <ProgressBar
            id="summary"
            percent={(completedCount / missions.length) * 100}
          />
        </View>

        <FilterRow
          options={["All", "In progress", "Completed"] as MissionFilter[]}
          selected={missionFilter}
          onSelect={setMissionFilter}
        />
        {visibleMissions.length === 0 && (
          <Text style={s.stateText}>No missions in this filter.</Text>
        )}

        {[...visibleMissions]
          .sort((a, b) => {
            const aCompleted = getProgress(a.id)?.is_completed ?? false;
            const bCompleted = getProgress(b.id)?.is_completed ?? false;

            return Number(aCompleted) - Number(bCompleted);
          })
          .map((mission) => {
            const userMission = getProgress(mission.id);
            const currentProgress = userMission?.progress ?? 0;
            const target = Math.max(mission.target_value ?? 1, 1);
            const completed = userMission?.is_completed ?? false;
            const percentage = Math.min((currentProgress / target) * 100, 100);

            return (
              <View
                key={mission.id}
                style={[s.card, completed && s.completedCard]}
              >
                <View style={s.cardTop}>
                  <View style={s.missionIcon}>
                    <Ionicons name="compass" size={32} color={C.teal} />
                  </View>

                  <View style={s.cardHeading}>
                    <Text style={s.missionTitle}>{mission.title}</Text>
                    <Text style={s.description}>
                      {mission.description || "Complete this mission."}
                    </Text>
                  </View>

                  {completed && <Text style={s.completedMark}>✓</Text>}
                </View>

                <View style={s.progressHeader}>
                  <Text style={s.progressLabel}>Progress</Text>
                  <Text style={s.progressValue}>
                    {completed ? "Completed" : `${currentProgress} / ${target}`}
                  </Text>
                </View>

                <ProgressBar id={mission.id} percent={percentage} />

                <View style={s.rewardRow}>
                  <Text style={s.rewardText}>
                    ⭐ {mission.points_reward} points
                  </Text>
                  <Text style={s.rewardText}>
                    🟠 {mission.token_reward} tokens
                  </Text>
                </View>

                {completed && (
                  <Text style={s.completedText}>Mission completed!</Text>
                )}
              </View>
            );
          })}
      </View>
    );
  };

  const renderRewards = () => {
    if (rewardLoading) {
      return (
        <View style={s.stateContainer}>
          <ActivityIndicator size="large" color={C.teal} />
          <Text style={s.stateText}>Loading rewards...</Text>
        </View>
      );
    }

    if (rewardError) {
      return (
        <View style={s.stateContainer}>
          <Text style={s.stateTitle}>Unable to load rewards</Text>
          <Text style={s.stateText}>{rewardError}</Text>
          <TouchableOpacity style={s.retryButton} onPress={loadRewards}>
            <Text style={s.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }

    const visibleRewards = rewards.filter(
      (reward) =>
        rewardFilter === "All" ||
        Boolean(reward.cosmetic_id) === (rewardFilter === "Cosmetics"),
    );

    return (
      <View style={s.list}>
        <View style={s.balanceCard}>
          <Text style={s.balanceLabel}>YOUR TOKEN BALANCE</Text>
          <View
            style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}
          >
            <Text style={[s.balanceValue, { marginTop: 0 }]}>🟠 </Text>
            <Odometer
              id="tokens"
              value={tokenBalance}
              height={38}
              style={s.balanceValue}
            />
          </View>
          <Text style={s.balanceHint}>
            Earn more tokens by completing missions.
          </Text>
        </View>

        <FilterRow
          options={["All", "Items", "Cosmetics"] as RewardFilter[]}
          selected={rewardFilter}
          onSelect={setRewardFilter}
        />

        <Text style={s.sectionTitle}>Available Rewards</Text>

        {visibleRewards.length === 0 ? (
          <View style={s.stateContainer}>
            <Text style={s.emptyIcon}>🎁</Text>
            <Text style={s.stateTitle}>No rewards available</Text>
            <Text style={s.stateText}>Check back later for new rewards.</Text>
          </View>
        ) : (
          visibleRewards.map((reward) => {
            const outOfStock =
              reward.stock_quantity !== null && reward.stock_quantity <= 0;

            const insufficientTokens = tokenBalance < reward.token_cost;
            const isRedeeming = redeemingId === reward.id;

            return (
              <View key={reward.id} style={s.card}>
                <View style={s.cardTop}>
                  <View style={s.rewardIcon}>
                    {reward.image_url ? (
                      <Image
                        source={{ uri: reward.image_url }}
                        style={s.rewardImage}
                        resizeMode="contain"
                        accessibilityLabel={reward.name}
                      />
                    ) : (
                      <Ionicons name="gift" size={32} color={C.orange} />
                    )}
                  </View>

                  <View style={s.cardHeading}>
                    <Text style={s.missionTitle}>{reward.name}</Text>
                    <Text style={s.description}>
                      {reward.description || "NatLens reward."}
                    </Text>
                  </View>
                </View>

                <View style={s.rewardDetails}>
                  <Text style={s.rewardCost}>
                    🟠 {reward.token_cost} tokens
                  </Text>

                  <Text style={s.stockText}>
                    {reward.stock_quantity === null
                      ? "Available"
                      : `${reward.stock_quantity} remaining`}
                  </Text>
                </View>

                <TouchableOpacity
                  style={[
                    s.redeemButton,
                    (outOfStock || insufficientTokens || isRedeeming) &&
                      s.disabledButton,
                  ]}
                  disabled={outOfStock || insufficientTokens || isRedeeming}
                  onPress={() => confirmRedeem(reward)}
                >
                  {isRedeeming ? (
                    <ActivityIndicator color={C.white} />
                  ) : (
                    <Text style={s.redeemButtonText}>
                      {outOfStock
                        ? "Out of stock"
                        : insufficientTokens
                          ? "Not enough tokens"
                          : "Redeem reward"}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            );
          })
        )}

        <Text style={s.sectionTitle}>Redemption History</Text>

        {redemptions.length === 0 ? (
          <View style={s.historyEmpty}>
            <Text style={s.stateText}>
              You haven't redeemed any rewards yet.
            </Text>
          </View>
        ) : (
          redemptions
            .slice(0, showAllRedemptions ? undefined : 1)
            .map((redemption) => (
              <View key={redemption.id} style={s.historyCard}>
                <View style={s.historyDetails}>
                  <Text style={s.historyTitle}>
                    {rewardNameMap[redemption.reward_id] ??
                      "Previously redeemed reward"}
                  </Text>
                  <Text style={s.historyDate}>
                    {new Date(redemption.redeemed_at).toLocaleDateString()}
                  </Text>
                </View>

                <View style={s.historyRight}>
                  <Text style={s.historyCost}>
                    -{redemption.tokens_spent} tokens
                  </Text>

                  <Text style={s.historyStatus}>{redemption.status}</Text>

                  {refundMap[redemption.id] !== undefined && (
                    <Text style={s.refundText}>
                      +{refundMap[redemption.id]} refunded
                    </Text>
                  )}
                </View>
              </View>
            ))
        )}
        {redemptions.length > 1 && (
          <TouchableOpacity
            style={s.seeAllButton}
            onPress={() => setShowAllRedemptions((prev) => !prev)}
          >
            <Text style={s.seeAllText}>
              {showAllRedemptions ? "Show less" : "See all redemptions"}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={s.safe} edges={["top", "left", "right"]}>
      <StatusBar style="light" />
      <ScrollView
        style={s.page}
        ref={scrollRef}
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical
        bounces
        overScrollMode="always"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={C.teal}
          />
        }
      >
        <View style={s.header}>
          <Ionicons name="leaf" size={170} style={s.leafLarge} />
          <Ionicons name="leaf" size={90} style={s.leafSmall} />
          <View style={s.headerText}>
            <Text style={s.eyebrow}>YOUR NATLENS JOURNEY</Text>
            <Text style={s.title}>Tasks</Text>
            <Text style={s.subtitle}>
              Complete missions, earn tokens, and redeem rewards.
            </Text>
          </View>
          <View style={s.headerIcon}>
            <Ionicons name="compass" size={27} color={C.teal} />
          </View>
        </View>

        <View style={s.tabs}>
          {(["Missions", "Rewards"] as Section[]).map((item) => (
            <TouchableOpacity
              key={item}
              style={[s.tab, section === item && s.activeTab]}
              onPress={() => {
                setShowAllRedemptions(false);
                setSection(item);
                scrollRef.current?.scrollTo({ y: 0, animated: false });
              }}
            >
              <Text style={[s.tabText, section === item && s.activeTabText]}>
                {item}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {section === "Missions" ? renderMissions() : renderRewards()}
      </ScrollView>
    </SafeAreaView>
  );
}

function FilterRow<T extends string>({
  options,
  selected,
  onSelect,
}: {
  options: T[];
  selected: T;
  onSelect: (value: T) => void;
}) {
  return (
    <View
      style={[s.tabs, { marginHorizontal: 0, marginTop: 0, marginBottom: 0 }]}
    >
      {options.map((option) => (
        <TouchableOpacity
          key={option}
          style={[
            s.tab,
            { paddingVertical: 8 },
            selected === option && s.activeTab,
          ]}
          onPress={() => onSelect(option)}
          accessibilityState={{ selected: selected === option }}
        >
          <Text
            style={[
              s.tabText,
              { fontSize: 12 },
              selected === option && s.activeTabText,
            ]}
          >
            {option}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  // ========================================
  // SCREEN LAYOUT
  // ========================================
  safe: {
    flex: 1,
    backgroundColor: C.teal,
  },
  page: {
    flex: 1,
    backgroundColor: C.bg,
  },
  scrollContent: {
    paddingBottom: 10,
  },
  list: {
    padding: 22,
    gap: 15,
  },

  // ========================================
  // HEADER
  // ========================================
  header: {
    backgroundColor: C.teal,
    paddingTop: 20,
    paddingHorizontal: 22,
    paddingBottom: 22,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  headerText: {
    flex: 1,
  },
  eyebrow: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },
  title: {
    color: C.white,
    fontSize: 30,
    fontWeight: "900",
    marginTop: 4,
  },
  subtitle: {
    color: C.white,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  leafLarge: {
    position: "absolute",
    right: -30,
    bottom: -67,
    color: "rgba(0,50,40,0.22)",
  },
  leafSmall: {
    position: "absolute",
    right: 70,
    top: -15,
    color: "rgba(255,255,255,0.08)",
    transform: [{ rotate: "-35deg" }],
  },
  headerIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.white,
    marginBottom: 20,
    alignItems: "center",
    justifyContent: "center",
  },

  // ========================================
  // SECTION TABS
  // ========================================
  tabs: {
    flexDirection: "row",
    backgroundColor: C.white,
    marginHorizontal: 22,
    marginTop: 20,
    marginBottom: 5,
    borderRadius: 13,
    padding: 5,
    borderWidth: 1,
    borderColor: C.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderRadius: 9,
    borderWidth: 0,
    borderColor: C.border,
  },
  activeTab: {
    backgroundColor: C.teal,
  },
  tabText: {
    color: C.muted,
    fontSize: 14,
    fontWeight: "700",
  },
  activeTabText: {
    color: C.white,
  },

  // ========================================
  // LOADING, ERROR & EMPTY STATES
  // ========================================
  stateContainer: {
    padding: 35,
    margin: 22,
    backgroundColor: C.white,
    borderRadius: 18,
    alignItems: "center",
    gap: 12,
  },
  stateTitle: {
    color: C.text,
    fontSize: 17,
    fontWeight: "800",
    textAlign: "center",
  },
  stateText: {
    color: C.muted,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 20,
  },
  emptyIcon: {
    fontSize: 38,
  },
  retryButton: {
    backgroundColor: C.teal,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 10,
    marginTop: 5,
  },
  retryText: {
    color: C.white,
    fontWeight: "700",
  },

  // ========================================
  // MISSION SUMMARY
  // ========================================
  summary: {
    backgroundColor: C.white,
    borderRadius: 15,
    padding: 18,
    borderWidth: 1,
    borderColor: C.border,
  },
  summaryLabel: {
    color: C.muted,
    fontSize: 11,
    fontWeight: "800",
  },
  summaryValue: {
    color: C.text,
    fontSize: 20,
    fontWeight: "900",
    marginTop: 5,
  },

  // ========================================
  // MISSION & REWARD CARDS
  // ========================================
  card: {
    backgroundColor: C.white,
    borderRadius: 17,
    padding: 17,
    borderWidth: 1,
    borderColor: C.border,
  },
  completedCard: {
    backgroundColor: "#F0F2F1",
    borderColor: "#DDE3E0",
    opacity: 0.65,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  cardHeading: {
    flex: 1,
  },
  missionTitle: {
    color: C.text,
    fontSize: 16,
    fontWeight: "800",
  },
  description: {
    color: C.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },

  // ========================================
  // MISSION ICONS & COMPLETION
  // ========================================
  missionIcon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: "#E9F1F0",
    alignItems: "center",
    justifyContent: "center",
  },
  missionIconText: {
    fontSize: 23,
  },
  completedMark: {
    color: C.green,
    fontSize: 21,
    fontWeight: "900",
  },
  completedText: {
    color: C.green,
    fontSize: 12,
    fontWeight: "800",
    marginTop: 12,
  },

  // ========================================
  // MISSION PROGRESS
  // ========================================
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 20,
    marginBottom: 8,
  },
  progressLabel: {
    color: C.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  progressValue: {
    color: C.text,
    fontSize: 12,
    fontWeight: "800",
  },
  progressTrack: {
    height: 8,
    backgroundColor: "#E9EFED",
    borderRadius: 5,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: C.teal,
    borderRadius: 5,
  },
  rewardRow: {
    flexDirection: "row",
    gap: 18,
    marginTop: 16,
  },
  rewardText: {
    color: C.teal,
    fontSize: 12,
    fontWeight: "800",
  },

  // ========================================
  // REWARDS BALANCE
  // ========================================
  balanceCard: {
    backgroundColor: C.teal,
    borderRadius: 17,
    padding: 20,
  },
  balanceLabel: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
  balanceValue: {
    color: C.white,
    fontSize: 30,
    fontWeight: "900",
    marginTop: 8,
  },
  balanceHint: {
    color: C.white,
    fontSize: 12,
    marginTop: 5,
  },
  sectionTitle: {
    color: C.text,
    fontSize: 18,
    fontWeight: "900",
    marginTop: 5,
  },

  // ========================================
  // REWARD DETAILS & REDEMPTION
  // ========================================
  rewardIcon: {
    width: 64,
    height: 64,
    overflow: "hidden",
    borderRadius: 13,
    backgroundColor: "#FFF1E9",
    alignItems: "center",
    justifyContent: "center",
  },
  rewardImage: {
    width: "100%",
    height: "100%",
  },
  rewardDetails: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 18,
  },
  rewardCost: {
    color: C.teal,
    fontSize: 14,
    fontWeight: "900",
  },
  stockText: {
    color: C.muted,
    fontSize: 12,
  },
  redeemButton: {
    backgroundColor: C.teal,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 15,
  },
  disabledButton: {
    backgroundColor: C.muted,
  },
  redeemButtonText: {
    color: C.white,
    fontSize: 13,
    fontWeight: "800",
  },

  // ========================================
  // REDEMPTION HISTORY
  // ========================================
  historyEmpty: {
    backgroundColor: C.white,
    borderRadius: 13,
    padding: 20,
    borderWidth: 1,
    borderColor: C.border,
  },
  seeAllButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 44,
    marginTop: 16,
    borderRadius: 22,
    backgroundColor: C.pale,
    paddingVertical: 12,
  },
  seeAllText: {
    color: C.teal,
    fontSize: 13,
    fontWeight: "800",
  },
  historyCard: {
    backgroundColor: C.white,
    borderRadius: 13,
    padding: 15,
    borderWidth: 1,
    borderColor: C.border,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  historyDetails: {
    flex: 1,
  },
  historyTitle: {
    color: C.text,
    fontSize: 13,
    fontWeight: "800",
  },
  historyDate: {
    color: C.muted,
    fontSize: 11,
    marginTop: 5,
  },
  historyRight: {
    alignItems: "flex-end",
  },
  historyCost: {
    color: C.orange,
    fontSize: 12,
    fontWeight: "800",
  },
  historyStatus: {
    color: C.muted,
    fontSize: 11,
    marginTop: 5,
    textTransform: "capitalize",
  },
  refundText: {
    color: C.green,
    fontSize: 11,
    fontWeight: "800",
    marginTop: 5,
  },
});
