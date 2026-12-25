import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import { Href, router, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  useCallback,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

const C = {
  teal: "#34857B",
  tealDark: "#286C64",
  pale: "#E9F1F0",
  orange: "#FF6A48",
  yellow: "#F5B82E",
  red: "#C0392B",
  blue: "#1E88E5",
  white: "#FFFFFF",
  bg: "#F7F6F2",
  text: "#1C2B23",
  textSoft: "#52645C",
  muted: "#8E9A94",
  border: "#E5EAE8",
  disabled: "#9CA3A0",
  whiteSoft: "rgba(255,255,255,0.8)",
  whiteFaint: "rgba(255,255,255,0.14)",
  leafDark: "rgba(0,50,40,0.25)",
  leafLight: "rgba(255,255,255,0.1)",
  overlay: "rgba(28,43,35,0.4)",
  lockBadge: "rgba(28,43,35,0.7)",
};

// Soft backgrounds that rotate across the collection tiles
const TILE_COLORS = ["#CDEBDD", "#D8E7F6", "#FBE3CD"];

// Two rows of three before "Show more"
const PREVIEW_COUNT = 6;

const TABS: {
  name: CollectionTab;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { name: "Avatars", icon: "paw" },
  { name: "Frames", icon: "image" },
  { name: "Badges", icon: "ribbon" },
];

type UserProfile = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  total_points: number;
  token_balance: number;
};

type CollectionTab = "Avatars" | "Frames" | "Badges";

type Cosmetic = {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  cosmetic_type: "avatar" | "frame";
  is_active: boolean;
  unlock_method:
    | "species"
    | "category"
    | "species_count"
    | "mission_count"
    | "redemption"
    | "admin";
  unlock_species_id: string | null;
  unlock_category_id: string | null;
  unlock_value: number | null;
  unlock_description?: string | null; // optional custom text
};

type CosmeticProgress = {
  label: string;
  current: number;
  total: number;
  showBar: boolean;
  ratio: number;
};

type Badge = {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  requirement_description: string | null;
  criterion_type: string | null;
  criterion_value: number | null;
};

type ShowcasedBadge = {
  badge_id: string;
  display_order: number;
};

// ==========================================
// PRESSABLE SCALE ANIMATION
// ==========================================

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type PressableScaleProps = Omit<PressableProps, "style"> & {
  style?: StyleProp<ViewStyle>;
  pressedScale?: number;
};

function PressableScale({
  style,
  pressedScale = 0.96,
  onPressIn,
  onPressOut,
  ...props
}: PressableScaleProps) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  return (
    <AnimatedPressable
      {...props}
      onPressIn={(event) => {
        scale.set(withTiming(pressedScale, { duration: 90 }));
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        scale.set(withTiming(1, { duration: 150 }));
        onPressOut?.(event);
      }}
      style={[style, animatedStyle]}
    />
  );
}

// ==========================================
// ODOMETER NUMBER ANIMATION
// ==========================================

const DIGIT_HEIGHT = 24;
// 0-9 twice, so every digit does a full turn before stopping
const DIGIT_STRIP = Array.from({ length: 20 }, (_, index) => index % 10);

function OdometerDigit({ digit, delay }: { digit: number; delay: number }) {
  const offset = useSharedValue(0);

  // Roll on every visit to the tab, and reset when leaving it
  useFocusEffect(
    useCallback(() => {
      offset.set(0);
      offset.set(
        withDelay(
          delay,
          withTiming(-(10 + digit) * DIGIT_HEIGHT, {
            duration: 1100,
            easing: Easing.out(Easing.cubic),
          }),
        ),
      );

      return () => offset.set(0);
    }, [digit, delay, offset]),
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.get() }],
  }));

  return (
    <View style={s.digitWindow}>
      <Animated.View style={animatedStyle}>
        {DIGIT_STRIP.map((number, index) => (
          <Text key={index} style={s.statNumber} allowFontScaling={false}>
            {number}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

function Odometer({ value, delay = 0 }: { value: number; delay?: number }) {
  const digits = String(Math.max(0, Math.trunc(value))).split("");

  return (
    <View style={s.odometer} accessible accessibilityLabel={String(value)}>
      {digits.map((digit, index) => (
        <OdometerDigit
          // Keyed from the right, so ones stay ones if the length changes
          key={digits.length - index}
          digit={Number(digit)}
          delay={delay + index * 80}
        />
      ))}
    </View>
  );
}

// How to unlock an avatar or frame, in plain words
function getRequirementText(
  cosmetic: Cosmetic,
  details: {
    speciesName?: string;
    categoryName?: string;
    reward?: { name: string; token_cost: number | null; is_active: boolean };
  },
) {
  // Custom text from the database wins
  if (cosmetic.unlock_description) return cosmetic.unlock_description;

  const { speciesName, categoryName, reward } = details;
  const value = cosmetic.unlock_value ?? 0;

  switch (cosmetic.unlock_method) {
    case "species":
      return speciesName
        ? `Discover the ${speciesName}.`
        : "Discover a specific animal (currently unavailable).";
    case "category":
      return categoryName
        ? `Discover all animals in the ${categoryName} category.`
        : "Discover all animals in a specific category.";
    case "species_count":
      return value > 0
        ? `Discover ${value} different ${value === 1 ? "animal" : "animals"}.`
        : "Discover more animals.";
    case "mission_count":
      return value > 0
        ? `Complete ${value} different ${value === 1 ? "mission" : "missions"}.`
        : "Complete more missions.";
    case "redemption":
      return reward?.is_active
        ? `Redeem "${reward.name}" for ${reward.token_cost ?? 0} tokens.`
        : "Redeem with tokens (currently unavailable).";
    default:
      return "Awarded by park staff.";
  }
}

export default function ProfileScreen() {
  const [cosmetics, setCosmetics] = useState<Cosmetic[]>([]);
  const [ownedCosmeticIds, setOwnedCosmeticIds] = useState<string[]>([]);
  const [cosmeticProgress, setCosmeticProgress] = useState<
    Record<string, CosmeticProgress>
  >({});
  const [cosmeticRequirements, setCosmeticRequirements] = useState<
    Record<string, string>
  >({});

  const [equippedAvatarId, setEquippedAvatarId] = useState<string | null>(null);
  const [equippedFrameId, setEquippedFrameId] = useState<string | null>(null);

  const [badges, setBadges] = useState<Badge[]>([]);
  const [ownedBadgeIds, setOwnedBadgeIds] = useState<string[]>([]);
  const [badgeProgress, setBadgeProgress] = useState<
    Record<
      string,
      { current: number; total: number; ratio: number; label: string }
    >
  >({});
  const [showcasedBadges, setShowcasedBadges] = useState<ShowcasedBadge[]>([]);

  const [equipping, setEquipping] = useState(false);
  const [updatingBadge, setUpdatingBadge] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [collectedCount, setCollectedCount] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<CollectionTab>("Avatars");

  // Account menu visibility
  const [settingsMenuVisible, setSettingsMenuVisible] = useState(false);

  // Collection display
  const [expanded, setExpanded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const collectionY = useRef(0);
  const hasLoaded = useRef(false);
  const editVersion = useRef(0); // bumped when the user equips or showcases

  const { width: screenWidth } = useWindowDimensions();
  const tileWidth = Math.floor((screenWidth - 36 - 20) / 3);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      const loadProfile = async () => {
        const versionAtStart = editVersion.current;

        try {
          // Only show the spinner when there is nothing on screen yet
          if (!hasLoaded.current) {
            setLoading(true);
            setError(null);
          }

          // Reads the saved session, without another network request
          const {
            data: { session },
            error: sessionError,
          } = await supabase.auth.getSession();

          if (sessionError) throw sessionError;
          const user = session?.user;
          if (!user) throw new Error("You are not logged in.");

          // Run every query at the same time
          const results = await Promise.all([
            supabase
              .from("profiles")
              .select(
                "id, username, display_name, avatar_url, total_points, token_balance",
              )
              .eq("id", user.id)
              .single(),
            supabase
              .from("user_species_collection")
              .select("species_id")
              .eq("user_id", user.id),
            supabase
              .from("user_missions")
              .select("mission_id", { count: "exact" })
              .eq("user_id", user.id)
              .eq("is_completed", true),
            // All columns, so unlock_description is included if it exists
            supabase.from("cosmetics").select("*").order("name"),
            // Published animals and categories used by unlock progress
            supabase
              .from("species")
              .select("id, common_name, category_id")
              .eq("is_published", true),
            supabase.from("species_categories").select("id, name"),
            supabase
              .from("rewards")
              .select("cosmetic_id, name, token_cost, is_active")
              .not("cosmetic_id", "is", null),
            supabase
              .from("user_cosmetics")
              .select("cosmetic_id")
              .eq("user_id", user.id),
            supabase
              .from("user_equipped_cosmetics")
              .select("equipped_avatar_id, equipped_frame_id")
              .eq("user_id", user.id)
              .maybeSingle(),
            supabase
              .from("badges")
              .select(
                "id, name, description, image_url, requirement_description, criterion_type, criterion_value",
              )
              .order("name"),
            supabase
              .from("user_badges")
              .select("badge_id")
              .eq("user_id", user.id),
            supabase
              .from("user_showcased_badges")
              .select("badge_id, display_order")
              .eq("user_id", user.id)
              .order("display_order"),
          ]);

          const failed = results.find((result) => result.error);
          if (failed?.error) throw failed.error;

          const [
            { data: profileData },
            { data: collectionData },
            { data: completedMissionData, count: missionCount },
            { data: cosmeticData },
            { data: speciesData },
            { data: categoryData },
            { data: rewardData },
            { data: ownershipData },
            { data: equipmentData },
            { data: badgeData },
            { data: badgeOwnershipData },
            { data: showcasedData },
          ] = results;

          // Exact total, even if the returned rows hit the response limit
          const missions = missionCount ?? 0;

          if (isMounted) {
            const loadedCosmetics = (cosmeticData ?? []) as Cosmetic[];
            const ownedIds = (ownershipData ?? []).map(
              (item) => item.cosmetic_id,
            );
            const publishedSpecies = speciesData ?? [];
            const speciesById = new Map(
              publishedSpecies.map((species) => [species.id, species] as const),
            );
            // Unpublished animals don't count towards stats or progress
            const collectedSpeciesIds = new Set(
              (collectionData ?? [])
                .map((item) => item.species_id)
                .filter((id) => speciesById.has(id)),
            );
            const categoryNames = new Map(
              (categoryData ?? []).map(
                (category) => [category.id, category.name] as const,
              ),
            );
            const collectedCategoryIds = new Set(
              publishedSpecies
                .filter((species) => collectedSpeciesIds.has(species.id))
                .map((species) => species.category_id)
                .filter((id): id is string => Boolean(id)),
            );

            const completedMissionIds = new Set(
              (completedMissionData ?? []).map((mission) => mission.mission_id),
            );

            const uniqueSpeciesCount = collectedSpeciesIds.size;
            const uniqueMissionCount = completedMissionIds.size;
            const uniqueCategoryCount = collectedCategoryIds.size;

            const progressByBadge: Record<
              string,
              { current: number; total: number; ratio: number; label: string }
            > = {};

            (badgeData ?? []).forEach((badge) => {
              const isOwned = (badgeOwnershipData ?? []).some(
                (owned) => owned.badge_id === badge.id,
              );

              if (isOwned) {
                const total = Math.max(badge.criterion_value ?? 1, 1);

                progressByBadge[badge.id] = {
                  current: total,
                  total,
                  ratio: 1,
                  label: `${total}/${total}`,
                };
                return;
              }

              let current = 0;
              let total = 0;

              switch (badge.criterion_type) {
                case "species_count":
                  current = uniqueSpeciesCount;
                  total = badge.criterion_value ?? 0;
                  break;

                case "mission_count":
                  current = uniqueMissionCount;
                  total = badge.criterion_value ?? 0;
                  break;

                case "category_count":
                  current = uniqueCategoryCount;
                  total = badge.criterion_value ?? 0;
                  break;

                default:
                  progressByBadge[badge.id] = {
                    current: 0,
                    total: 0,
                    ratio: 0,
                    label:
                      badge.requirement_description || "Special achievement",
                  };
                  return;
              }

              progressByBadge[badge.id] = {
                current: Math.min(current, total),
                total,
                ratio: total > 0 ? Math.min(current / total, 1) : 0,
                label: `${Math.min(current, total)}/${total}`,
              };
            });
            const rewardByCosmeticId = new Map(
              (rewardData ?? []).map(
                (reward) => [reward.cosmetic_id, reward] as const,
              ),
            );
            const categoryTotals = new Map<string, number>();
            const categoryCollected = new Map<string, number>();

            publishedSpecies.forEach((species) => {
              if (!species.category_id) return;

              categoryTotals.set(
                species.category_id,
                (categoryTotals.get(species.category_id) ?? 0) + 1,
              );

              if (collectedSpeciesIds.has(species.id)) {
                categoryCollected.set(
                  species.category_id,
                  (categoryCollected.get(species.category_id) ?? 0) + 1,
                );
              }
            });

            const progressByCosmetic: Record<string, CosmeticProgress> = {};

            loadedCosmetics.forEach((cosmetic) => {
              // Unlocked items keep the same label, with the bar full
              const isOwned = ownedIds.includes(cosmetic.id);

              if (!isOwned && !cosmetic.is_active) {
                progressByCosmetic[cosmetic.id] = {
                  label: "Currently unavailable",
                  current: 0,
                  total: 0,
                  showBar: false,
                  ratio: 0,
                };
                return;
              }

              if (
                cosmetic.unlock_method === "species" &&
                cosmetic.unlock_species_id
              ) {
                const requiredSpecies = speciesById.get(
                  cosmetic.unlock_species_id,
                );
                const isCollected =
                  isOwned ||
                  collectedSpeciesIds.has(cosmetic.unlock_species_id);
                progressByCosmetic[cosmetic.id] = {
                  label: requiredSpecies
                    ? `${requiredSpecies.common_name} · ${isCollected ? 1 : 0}/1`
                    : "Required animal unavailable",
                  current: isCollected ? 1 : 0,
                  total: 1,
                  showBar: Boolean(requiredSpecies),
                  ratio: isCollected ? 1 : 0,
                };
                return;
              }

              if (
                cosmetic.unlock_method === "category" &&
                cosmetic.unlock_category_id
              ) {
                const categoryId = cosmetic.unlock_category_id;
                const total = categoryTotals.get(categoryId) ?? 0;
                const current = isOwned
                  ? total
                  : (categoryCollected.get(categoryId) ?? 0);
                const categoryName =
                  categoryNames.get(categoryId) ?? "Animal category";

                progressByCosmetic[cosmetic.id] = {
                  label:
                    total > 0
                      ? `${categoryName} · ${current}/${total}`
                      : `${categoryName} · No published animals`,
                  current,
                  total,
                  showBar: total > 0,
                  ratio: total > 0 ? current / total : 0,
                };
                return;
              }

              if (cosmetic.unlock_method === "species_count") {
                const total = cosmetic.unlock_value ?? 0;
                const current = isOwned
                  ? total
                  : Math.min(uniqueSpeciesCount, total);

                progressByCosmetic[cosmetic.id] = {
                  label:
                    total > 0
                      ? `Collect ${total} different species · ${current}/${total}`
                      : "Collection requirement unavailable",
                  current,
                  total,
                  showBar: total > 0,
                  ratio: total > 0 ? current / total : 0,
                };
                return;
              }

              if (cosmetic.unlock_method === "mission_count") {
                const total = cosmetic.unlock_value ?? 0;
                const current = isOwned
                  ? total
                  : Math.min(uniqueMissionCount, total);

                progressByCosmetic[cosmetic.id] = {
                  label:
                    total > 0
                      ? `Complete ${total} different missions · ${current}/${total}`
                      : "Mission requirement unavailable",
                  current,
                  total,
                  showBar: total > 0,
                  ratio: total > 0 ? current / total : 0,
                };
                return;
              }

              if (cosmetic.unlock_method === "redemption") {
                const reward = rewardByCosmeticId.get(cosmetic.id);

                if (!reward || (!isOwned && !reward.is_active)) {
                  progressByCosmetic[cosmetic.id] = {
                    label: "Redemption currently unavailable",
                    current: 0,
                    total: 0,
                    showBar: false,
                    ratio: 0,
                  };
                  return;
                }

                const cost = Math.max(0, reward.token_cost ?? 0);
                // Tokens are already spent once owned, so don't use the balance
                const current = isOwned
                  ? cost
                  : Math.min(profileData!.token_balance ?? 0, cost);
                progressByCosmetic[cosmetic.id] = {
                  label:
                    cost > 0
                      ? `${reward.name} · ${current}/${cost} tokens`
                      : `${reward.name} · Available to redeem`,
                  current,
                  total: cost,
                  showBar: cost > 0,
                  ratio: cost > 0 ? current / cost : 1,
                };
                return;
              }

              progressByCosmetic[cosmetic.id] = {
                label: "Staff unlock",
                current: 0,
                total: 0,
                showBar: false,
                ratio: 0,
              };
            });

            // Every unlocked item shows a full bar, even without a number
            ownedIds.forEach((id) => {
              const progress = progressByCosmetic[id];
              if (!progress) return;

              progress.showBar = true;
              progress.ratio = 1;
              if (progress.total === 0) progress.label = "Unlocked";
            });

            const requirementByCosmetic: Record<string, string> = {};

            loadedCosmetics.forEach((cosmetic) => {
              requirementByCosmetic[cosmetic.id] = getRequirementText(
                cosmetic,
                {
                  speciesName: speciesById.get(cosmetic.unlock_species_id)
                    ?.common_name,
                  categoryName: categoryNames.get(cosmetic.unlock_category_id),
                  reward: rewardByCosmeticId.get(cosmetic.id),
                },
              );
            });

            setCosmeticRequirements(requirementByCosmetic);
            setProfile(profileData);
            setCosmetics(loadedCosmetics);
            setOwnedCosmeticIds(ownedIds);
            setCosmeticProgress(progressByCosmetic);

            // Don't overwrite a change made while this refresh was running
            const unchanged = editVersion.current === versionAtStart;

            if (unchanged) {
              setEquippedAvatarId(equipmentData?.equipped_avatar_id ?? null);
              setEquippedFrameId(equipmentData?.equipped_frame_id ?? null);
            }

            setBadges((badgeData ?? []) as Badge[]);
            setBadgeProgress(progressByBadge);
            setOwnedBadgeIds(
              (badgeOwnershipData ?? []).map((item) => item.badge_id),
            );
            if (unchanged) {
              setShowcasedBadges((showcasedData ?? []) as ShowcasedBadge[]);
            }

            setCollectedCount(collectedSpeciesIds.size);
            setCompletedCount(missions);
            setError(null);
            hasLoaded.current = true;
          }
        } catch (err: any) {
          console.error("Profile loading error:", err);

          // A failed background refresh keeps what is already shown
          if (isMounted && !hasLoaded.current) {
            setError(err.message ?? "Unable to load profile.");
          }
        } finally {
          if (isMounted) {
            setLoading(false);
          }
        }
      };

      loadProfile();

      return () => {
        isMounted = false;
      };
    }, []),
  );

  // Open Account Settings
  const openAccountSettings = () => {
    setSettingsMenuVisible(false);
    router.push("/edit-profile");
  };

  const openTerms = () => {
    setSettingsMenuVisible(false);
    router.push("/legal/terms" as Href);
  };

  const openPrivacy = () => {
    setSettingsMenuVisible(false);
    router.push("/legal/privacy" as Href);
  };

  // Log out
  const handleLogout = () => {
    setSettingsMenuVisible(false);

    Alert.alert(
      "Log Out",
      "Are you sure you want to log out of your NatLens account?",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Log Out",
          style: "destructive",
          onPress: async () => {
            try {
              setLoggingOut(true);

              const { error: logoutError } = await supabase.auth.signOut();

              if (logoutError) throw logoutError;

              router.replace("/login");
            } catch (err: any) {
              console.error("Logout error:", err);
              Alert.alert(
                "Logout Failed",
                err.message ?? "Unable to log out. Please try again.",
              );
            } finally {
              setLoggingOut(false);
            }
          },
        },
      ],
    );
  };

  // Equip avatar
  const equipAvatar = async (item: Cosmetic) => {
    if (!ownedCosmeticIds.includes(item.id)) {
      Alert.alert("Locked", "You haven't unlocked this avatar yet.");
      return;
    }

    try {
      setEquipping(true);

      const { error: equipError } = await supabase
        .from("user_equipped_cosmetics")
        .upsert(
          {
            user_id: profile!.id,
            equipped_avatar_id: item.id,
            equipped_frame_id: equippedFrameId,
          },
          { onConflict: "user_id" },
        );

      if (equipError) throw equipError;

      editVersion.current += 1;
      setEquippedAvatarId(item.id);
      Alert.alert("Avatar Equipped", `${item.name} is now your avatar.`);
    } catch (err: any) {
      console.error("Avatar equipment error:", err);
      Alert.alert("Error", err.message ?? "Unable to equip avatar.");
    } finally {
      setEquipping(false);
    }
  };

  // Equip frame
  const equipFrame = async (item: Cosmetic) => {
    if (!ownedCosmeticIds.includes(item.id)) {
      Alert.alert("Locked", "You haven't unlocked this frame yet.");
      return;
    }

    try {
      setEquipping(true);

      const { error: equipError } = await supabase
        .from("user_equipped_cosmetics")
        .upsert(
          {
            user_id: profile!.id,
            equipped_avatar_id: equippedAvatarId,
            equipped_frame_id: item.id,
          },
          { onConflict: "user_id" },
        );

      if (equipError) throw equipError;

      editVersion.current += 1;
      setEquippedFrameId(item.id);
      Alert.alert("Frame Equipped", `${item.name} is now your frame.`);
    } catch (err: any) {
      console.error("Frame equipment error:", err);
      Alert.alert("Error", err.message ?? "Unable to equip frame.");
    } finally {
      setEquipping(false);
    }
  };

  // Remove equipped frame
  const removeFrame = async () => {
    try {
      setEquipping(true);

      const { error: equipError } = await supabase
        .from("user_equipped_cosmetics")
        .upsert(
          {
            user_id: profile!.id,
            equipped_avatar_id: equippedAvatarId,
            equipped_frame_id: null,
          },
          { onConflict: "user_id" },
        );

      if (equipError) throw equipError;

      editVersion.current += 1;
      setEquippedFrameId(null);
      Alert.alert("Frame Removed", "Your avatar frame has been removed.");
    } catch (err: any) {
      console.error("Frame removal error:", err);
      Alert.alert("Error", err.message ?? "Unable to remove frame.");
    } finally {
      setEquipping(false);
    }
  };

  // Showcase one badge, or remove it
  const toggleShowcaseBadge = async (badge: Badge) => {
    if (!ownedBadgeIds.includes(badge.id)) {
      Alert.alert("Locked", "You haven't unlocked this badge yet.");
      return;
    }

    if (updatingBadge) return;

    const isShowcased = showcasedBadge?.id === badge.id;

    try {
      setUpdatingBadge(true);

      // Clear the current showcase first, including any older extra badges
      const { error: deleteError } = await supabase
        .from("user_showcased_badges")
        .delete()
        .eq("user_id", profile!.id);

      if (deleteError) throw deleteError;

      editVersion.current += 1;
      setShowcasedBadges([]);

      if (isShowcased) {
        Alert.alert("Badge Removed", `${badge.name} is no longer showcased.`);
        return;
      }

      const { error: insertError } = await supabase
        .from("user_showcased_badges")
        .insert({
          user_id: profile!.id,
          badge_id: badge.id,
          display_order: 1,
        });

      if (insertError) throw insertError;

      editVersion.current += 1;
      setShowcasedBadges([{ badge_id: badge.id, display_order: 1 }]);
      Alert.alert("Badge Showcased", `${badge.name} is now on your profile.`);
    } catch (err: any) {
      console.error("Badge showcase error:", err);
      Alert.alert("Error", err.message ?? "Unable to update badge showcase.");
    } finally {
      setUpdatingBadge(false);
    }
  };

  const equippedAvatar = cosmetics.find((item) => item.id === equippedAvatarId);
  const equippedFrame = cosmetics.find((item) => item.id === equippedFrameId);

  // Older accounts may have several rows; the first one is shown
  const showcasedId = showcasedBadges
    .slice()
    .sort((a, b) => a.display_order - b.display_order)[0]?.badge_id;
  const showcasedBadge = badges.find((badge) => badge.id === showcasedId);

  // Back to the top with "Show more" collapsed. The selected tab is kept.
  const resetView = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setExpanded(false);
  }, []);

  // Runs when you leave the profile page
  useFocusEffect(useCallback(() => resetView, [resetView]));

  const changeTab = (tab: CollectionTab) => {
    resetView();
    setActiveTab(tab);
  };

  const openBadges = () => {
    changeTab("Badges");
    scrollRef.current?.scrollTo({ y: collectionY.current, animated: true });
  };

  // Turn avatars, frames and badges into one shape for the tiles and sheet
  const getCollectionItems = () => {
    if (activeTab === "Badges") {
      return badges.map((badge) => {
        const isOwned = ownedBadgeIds.includes(badge.id);
        const isActive = showcasedBadge?.id === badge.id;
        const progress = badgeProgress[badge.id];
        const hasBar = !isOwned && (progress?.total ?? 0) > 0;

        return {
          id: badge.id,
          name: badge.name,
          description: badge.description || "An achievement badge.",
          requirementDescription:
            badge.requirement_description ||
            "No requirement description available.",
          imageUrl: badge.image_url,
          emoji: "🏅",
          isOwned,
          isActive,
          status: !isOwned ? "Locked" : isActive ? "Showcased" : "Owned",
          progressLabel: progress?.total
            ? `${progress.current}/${progress.total}`
            : (progress?.label ?? ""),
          showBar: (progress?.total ?? 0) > 0,
          ratio: progress?.ratio ?? 0,
          actionLabel: !isOwned
            ? "Locked"
            : isActive
              ? "Remove from profile"
              : "Showcase",
          disabled: !isOwned || updatingBadge,
          onAction: () => toggleShowcaseBadge(badge),
        };
      });
    }

    const isAvatarTab = activeTab === "Avatars";

    return cosmetics
      .filter(
        (item) => item.cosmetic_type === (isAvatarTab ? "avatar" : "frame"),
      )
      .map((item) => {
        const isOwned = ownedCosmeticIds.includes(item.id);
        const isActive = isAvatarTab
          ? equippedAvatarId === item.id
          : equippedFrameId === item.id;
        const progress = cosmeticProgress[item.id];

        return {
          id: item.id,
          name: item.name,
          description: item.description || "A NatLens collectible.",
          requirementDescription: cosmeticRequirements[item.id] ?? "",
          imageUrl: item.image_url,
          emoji: "🎁",
          isOwned,
          isActive,
          status: !isOwned ? "Locked" : isActive ? "Equipped" : "Owned",
          progressLabel: progress?.label ?? "",
          showBar: progress?.showBar ?? false,
          ratio: progress?.ratio ?? 0,
          actionLabel: !isOwned
            ? "Locked"
            : isActive
              ? isAvatarTab
                ? "Equipped"
                : "Remove"
              : "Equip",
          disabled: !isOwned || equipping || (isAvatarTab && isActive),
          onAction: () => {
            if (isAvatarTab) {
              equipAvatar(item);
            } else if (isActive) {
              removeFrame();
            } else {
              equipFrame(item);
            }
          },
        };
      });
  };

  // Equipped or showcased first, then owned, then locked
  const collectionItems = getCollectionItems().sort(
    (a, b) =>
      Number(b.isActive) - Number(a.isActive) ||
      Number(b.isOwned) - Number(a.isOwned),
  );
  const visibleItems = expanded
    ? collectionItems
    : collectionItems.slice(0, PREVIEW_COUNT);
  const selectedItem = collectionItems.find((item) => item.id === selectedId);

  if (loading) {
    return (
      <SafeAreaView style={s.center}>
        <ActivityIndicator size="large" color={C.teal} />
        <Text style={s.loadingText}>Loading profile...</Text>
      </SafeAreaView>
    );
  }

  if (error || !profile) {
    return (
      <SafeAreaView style={s.center}>
        <Text style={s.errorText}>{error ?? "Profile not found."}</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.safe} edges={["top", "left", "right"]}>
      <StatusBar style="light" />
      <ScrollView
        ref={scrollRef}
        style={s.container}
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        overScrollMode="always"
      >
        {/* Teal header */}
        <View style={s.hero}>
          <Ionicons name="leaf" size={150} style={s.leafLeft} />
          <Ionicons name="leaf" size={190} style={s.leafRight} />
          <Ionicons name="leaf" size={80} style={s.leafSmall} />

          <Text style={s.heading}>My Profile</Text>
          <Text style={s.subheading}>Explore. Collect. Earn.</Text>

          <PressableScale
            style={s.settingsButton}
            onPress={() => setSettingsMenuVisible(true)}
            pressedScale={0.9}
            accessibilityRole="button"
            accessibilityLabel="Open account settings menu"
          >
            <Ionicons name="settings-sharp" size={22} color={C.white} />
          </PressableScale>

          <View style={s.avatarDisplay}>
            <View style={s.avatarFrame}>
              <View style={s.avatarPlaceholder}>
                {equippedAvatar?.image_url ? (
                  <Image
                    source={{ uri: equippedAvatar.image_url }}
                    style={s.profileAvatarImage}
                    resizeMode="contain"
                  />
                ) : (
                  <Text style={s.avatarText}>🐼</Text>
                )}
              </View>
            </View>

            {equippedFrame?.image_url && (
              <Image
                source={{ uri: equippedFrame.image_url }}
                style={s.profileFrameImage}
                resizeMode="contain"
              />
            )}
          </View>

          <Text style={s.displayName}>
            {profile.display_name || profile.username || "Explorer"}
          </Text>
          <Text style={s.username}>@{profile.username || "user"}</Text>

          {/* The one showcased badge */}
          <PressableScale
            style={s.badgePill}
            onPress={openBadges}
            pressedScale={0.9}
            accessibilityRole="button"
            accessibilityLabel={
              showcasedBadge
                ? `Showcased badge: ${showcasedBadge.name}. Change badge`
                : "Choose a badge to showcase"
            }
          >
            {showcasedBadge?.image_url ? (
              <Image
                source={{ uri: showcasedBadge.image_url }}
                style={s.badgePillImage}
                resizeMode="contain"
              />
            ) : (
              <Ionicons name="ribbon" size={20} color={C.yellow} />
            )}
            <Text style={s.badgePillText} numberOfLines={1}>
              {showcasedBadge?.name ?? "Choose a badge"}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={C.whiteSoft} />
          </PressableScale>
        </View>

        {/* Profile statistics, overlapping the header */}
        <View style={s.statsCard}>
          {(
            [
              ["star", C.yellow, profile.total_points, "Points"],
              ["disc", C.orange, profile.token_balance, "Tokens"],
              ["paw", C.teal, collectedCount, "Animals"],
              ["compass", C.blue, completedCount, "Missions"],
            ] as const
          ).map(([icon, color, value, label], index) => (
            <View key={label} style={[s.statItem, index > 0 && s.statDivider]}>
              <Ionicons name={icon} size={26} color={color} />
              <Odometer value={value} delay={index * 100} />
              <Text style={s.statLabel}>{label}</Text>
            </View>
          ))}
        </View>

        {/* Collection */}
        <View
          style={s.collectionSection}
          onLayout={(event) => {
            collectionY.current = event.nativeEvent.layout.y;
          }}
        >
          <Text style={s.sectionTitle}>My Collection</Text>

          <View style={s.tabContainer}>
            {TABS.map(({ name, icon }) => {
              const isActive = activeTab === name;

              return (
                <PressableScale
                  key={name}
                  style={[s.tab, isActive && s.activeTab]}
                  onPress={() => changeTab(name)}
                  pressedScale={0.9}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                >
                  <Ionicons
                    name={icon}
                    size={17}
                    color={isActive ? C.white : C.muted}
                  />
                  <Text style={[s.tabText, isActive && s.activeTabText]}>
                    {name}
                  </Text>
                </PressableScale>
              );
            })}
          </View>

          {collectionItems.length === 0 ? (
            <View style={s.emptyContainer}>
              <Ionicons
                name={TABS.find((tab) => tab.name === activeTab)!.icon}
                size={42}
                color={C.teal}
              />
              <Text style={s.emptyTitle}>No {activeTab} Yet</Text>
              <Text style={s.emptyDescription}>
                {activeTab === "Badges"
                  ? "Achievement badges will appear here when available."
                  : activeTab === "Avatars"
                    ? "Unlock animal avatars through missions, rewards or animal discoveries."
                    : "Unlock avatar frames through missions and rewards."}
              </Text>
            </View>
          ) : (
            <View style={s.grid}>
              {visibleItems.map((item, index) => (
                <PressableScale
                  key={item.id}
                  style={{ width: tileWidth }}
                  onPress={() => setSelectedId(item.id)}
                  pressedScale={0.9}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name}, ${item.status}. View details`}
                >
                  <View
                    style={[
                      s.tile,
                      {
                        backgroundColor: item.isOwned
                          ? TILE_COLORS[index % TILE_COLORS.length]
                          : C.border,
                      },
                      item.isActive && s.activeTile,
                    ]}
                  >
                    {item.imageUrl ? (
                      <Image
                        source={{ uri: item.imageUrl }}
                        style={[s.tileImage, !item.isOwned && s.lockedImage]}
                        resizeMode="contain"
                      />
                    ) : (
                      <Text
                        style={[s.tileEmoji, !item.isOwned && s.lockedImage]}
                      >
                        {item.emoji}
                      </Text>
                    )}

                    {!item.isOwned && (
                      <View style={s.lockBadge}>
                        <Ionicons
                          name="lock-closed"
                          size={13}
                          color={C.white}
                        />
                      </View>
                    )}

                    <View
                      style={[
                        s.statusPill,
                        item.isActive && s.statusPillActive,
                        !item.isOwned && s.statusPillLocked,
                      ]}
                    >
                      <Text
                        style={[
                          s.statusText,
                          (item.isActive || !item.isOwned) && s.statusTextLight,
                        ]}
                        numberOfLines={1}
                      >
                        {item.status}
                        {item.isActive ? " ✓" : ""}
                      </Text>
                    </View>
                  </View>

                  <Text style={s.tileName} numberOfLines={2}>
                    {item.name}
                  </Text>
                </PressableScale>
              ))}
            </View>
          )}

          {collectionItems.length > PREVIEW_COUNT && (
            <TouchableOpacity
              style={s.showMoreButton}
              onPress={() => setExpanded((previous) => !previous)}
              accessibilityRole="button"
            >
              <Text style={s.showMoreText}>
                {expanded
                  ? "Show less"
                  : `Show more (${collectionItems.length - PREVIEW_COUNT})`}
              </Text>
              <Ionicons
                name={expanded ? "chevron-up" : "chevron-down"}
                size={17}
                color={C.teal}
              />
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* Item details */}
      <BottomSheet
        visible={Boolean(selectedItem)}
        onClose={() => setSelectedId(null)}
      >
        {selectedItem && (
          <View style={s.detail}>
            <View style={s.detailImageBox}>
              {selectedItem.imageUrl ? (
                <Image
                  source={{ uri: selectedItem.imageUrl }}
                  style={[s.tileImage, !selectedItem.isOwned && s.lockedImage]}
                  resizeMode="contain"
                />
              ) : (
                <Text style={s.detailEmoji}>{selectedItem.emoji}</Text>
              )}
            </View>

            <Text style={s.detailName}>{selectedItem.name}</Text>
            <Text style={s.detailDescription}>{selectedItem.description}</Text>

            {selectedItem.requirementDescription && (
              <View style={s.requirementContainer}>
                <Text style={s.requirementTitle}>Unlock Requirement</Text>
                <Text style={s.requirementDescription}>
                  {selectedItem.requirementDescription}
                </Text>
              </View>
            )}

            {selectedItem.progressLabel !== "" && (
              <Text style={s.progressLabel}>{selectedItem.progressLabel}</Text>
            )}

            {selectedItem.showBar && (
              <View style={s.progressTrack}>
                <View
                  style={[
                    s.progressFill,
                    { width: `${Math.round(selectedItem.ratio * 100)}%` },
                  ]}
                />
              </View>
            )}

            <PressableScale
              style={[
                s.actionButton,
                selectedItem.disabled && s.actionButtonDisabled,
              ]}
              disabled={selectedItem.disabled}
              onPress={selectedItem.onAction}
              pressedScale={0.9}
              accessibilityRole="button"
            >
              <Text style={s.actionButtonText}>{selectedItem.actionLabel}</Text>
            </PressableScale>
          </View>
        )}
      </BottomSheet>

      {/* Settings menu */}
      <BottomSheet
        visible={settingsMenuVisible}
        onClose={() => setSettingsMenuVisible(false)}
      >
        <Text style={s.menuTitle}>Settings</Text>

        <TouchableOpacity style={s.menuOption} onPress={openAccountSettings}>
          <View style={s.menuIcon}>
            <Ionicons name="person" size={22} color={C.teal} />
          </View>
          <View style={s.menuOptionTextContainer}>
            <Text style={s.menuOptionTitle}>Account Settings</Text>
            <Text style={s.menuOptionDescription}>
              Edit profile and change password
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={C.muted} />
        </TouchableOpacity>

        <View style={s.menuDivider} />

        <TouchableOpacity style={s.menuOption} onPress={openTerms}>
          <View style={s.menuIcon}>
            <Ionicons name="document-text-outline" size={22} color={C.teal} />
          </View>

          <View style={s.menuOptionTextContainer}>
            <Text style={s.menuOptionTitle}>Terms & Conditions</Text>
            <Text style={s.menuOptionDescription}>
              Read the terms of using NatLens
            </Text>
          </View>

          <Ionicons name="chevron-forward" size={20} color={C.muted} />
        </TouchableOpacity>

        <View style={s.menuDivider} />

        <TouchableOpacity style={s.menuOption} onPress={openPrivacy}>
          <View style={s.menuIcon}>
            <Ionicons
              name="shield-checkmark-outline"
              size={22}
              color={C.teal}
            />
          </View>

          <View style={s.menuOptionTextContainer}>
            <Text style={s.menuOptionTitle}>Privacy Notice</Text>
            <Text style={s.menuOptionDescription}>
              Learn how NatLens handles your information
            </Text>
          </View>

          <Ionicons name="chevron-forward" size={20} color={C.muted} />
        </TouchableOpacity>

        <View style={s.menuDivider} />

        <TouchableOpacity
          style={s.menuOption}
          onPress={handleLogout}
          disabled={loggingOut}
        >
          <View style={s.menuIcon}>
            <Ionicons name="log-out-outline" size={24} color={C.red} />
          </View>
          <View style={s.menuOptionTextContainer}>
            <Text style={[s.menuOptionTitle, s.logoutTitle]}>
              {loggingOut ? "Logging Out..." : "Log Out"}
            </Text>
            <Text style={s.menuOptionDescription}>
              Sign out of your NatLens account
            </Text>
          </View>
          {loggingOut ? (
            <ActivityIndicator size="small" color={C.red} />
          ) : (
            <Ionicons name="chevron-forward" size={20} color={C.muted} />
          )}
        </TouchableOpacity>
      </BottomSheet>
    </SafeAreaView>
  );
}

function BottomSheet({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={s.modalOverlay}>
        <Pressable
          style={s.modalBackdrop}
          onPress={onClose}
          accessibilityLabel="Close"
        />

        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          <View style={s.sheetHandle} />
          <TouchableOpacity
            style={s.closeButton}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Ionicons name="close" size={20} color={C.textSoft} />
          </TouchableOpacity>

          <ScrollView style={s.sheetBody} bounces={false}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  // ==========================================
  // BASE LAYOUT
  // ==========================================
  safe: {
    flex: 1,
    backgroundColor: C.teal,
  },
  container: {
    flex: 1,
    backgroundColor: C.bg,
  },
  content: {
    flexGrow: 1,
    paddingBottom: 30,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: C.bg,
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    color: C.muted,
  },
  errorText: {
    color: C.red,
    textAlign: "center",
  },

  // ==========================================
  // PROFILE HEADER
  // ==========================================
  hero: {
    backgroundColor: C.teal,
    alignItems: "center",
    paddingTop: 16,
    paddingHorizontal: 22,
    paddingBottom: 62,
    borderBottomLeftRadius: 34,
    borderBottomRightRadius: 34,
    overflow: "hidden",
  },
  leafLeft: {
    position: "absolute",
    left: -55,
    top: 40,
    color: C.leafDark,
  },
  leafRight: {
    position: "absolute",
    right: -50,
    bottom: 50,
    color: C.leafDark,
    transform: [{ rotate: "-60deg" }],
  },
  leafSmall: {
    position: "absolute",
    left: 25,
    bottom: 30,
    color: C.leafLight,
    transform: [{ rotate: "30deg" }],
  },
  heading: {
    color: C.white,
    fontSize: 30,
    fontWeight: "900",
  },
  subheading: {
    color: C.whiteSoft,
    fontSize: 13,
    fontWeight: "600",
    marginTop: 2,
    marginBottom: 14,
  },
  settingsButton: {
    position: "absolute",
    top: 18,
    right: 20,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.orange,
    borderWidth: 1,
    borderColor: "#F45C3B",
    borderBottomWidth: 4,
    borderBottomColor: "#D94D30",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#D94D30",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 5,
  },

  // ==========================================
  // AVATAR & PROFILE DETAILS
  // ==========================================
  avatarDisplay: {
    width: 132,
    height: 132,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 10,
  },
  avatarFrame: {
    width: 116,
    height: 116,
    borderRadius: 58,
    borderWidth: 4,
    borderColor: C.white,
    padding: 3,
    backgroundColor: C.pale,
  },
  avatarPlaceholder: {
    flex: 1,
    borderRadius: 52,
    backgroundColor: C.pale,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: {
    fontSize: 55,
  },
  profileAvatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 52,
  },
  profileFrameImage: {
    position: "absolute",
    width: "100%",
    height: "100%",
    zIndex: 2,
  },
  displayName: {
    color: C.white,
    fontSize: 23,
    fontWeight: "900",
    textAlign: "center",
  },
  username: {
    color: C.whiteSoft,
    fontSize: 14,
    marginTop: 2,
  },
  badgePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    maxWidth: "85%",
    height: 40,
    paddingHorizontal: 16,
    marginTop: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.leafLight,
    backgroundColor: C.whiteFaint,
  },
  badgePillImage: {
    width: 24,
    height: 24,
  },
  badgePillText: {
    flexShrink: 1,
    color: C.white,
    fontSize: 13,
    fontWeight: "800",
  },

  // ==========================================
  // STATISTICS
  // ==========================================
  statsCard: {
    flexDirection: "row",
    marginHorizontal: 18,
    marginTop: -36,
    paddingVertical: 14,
    backgroundColor: C.white,
    borderRadius: 22,
    shadowColor: C.text,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  statItem: {
    flex: 1,
    alignItems: "center",
  },
  statDivider: {
    borderLeftWidth: 1,
    borderLeftColor: C.border,
  },
  odometer: {
    flexDirection: "row",
    marginTop: 5,
  },
  digitWindow: {
    height: DIGIT_HEIGHT,
    overflow: "hidden",
  },
  statNumber: {
    color: C.text,
    fontSize: 19,
    fontWeight: "900",
    height: DIGIT_HEIGHT,
    lineHeight: DIGIT_HEIGHT,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  statLabel: {
    color: C.muted,
    fontSize: 11,
    fontWeight: "600",
  },

  // ==========================================
  // COLLECTION SECTION & TABS
  // ==========================================
  collectionSection: {
    paddingHorizontal: 18,
    paddingTop: 26,
  },
  sectionTitle: {
    color: C.text,
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 14,
  },
  tabContainer: {
    flexDirection: "row",
    backgroundColor: C.white,
    borderRadius: 26,
    padding: 5,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: C.border,
  },
  tab: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  activeTab: {
    backgroundColor: C.teal,
  },
  tabText: {
    color: C.muted,
    fontSize: 13,
    fontWeight: "700",
  },
  activeTabText: {
    color: C.white,
  },

  // ==========================================
  // COLLECTION GRID & TILES
  // ==========================================
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 10,
    rowGap: 14,
  },
  tile: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 18,
    borderWidth: 3,
    borderColor: C.white,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  activeTile: {
    borderColor: C.teal,
  },
  tileImage: {
    width: "100%",
    height: "100%",
  },
  tileEmoji: {
    fontSize: 40,
    marginBottom: 14,
  },
  lockedImage: {
    opacity: 0.35,
  },
  lockBadge: {
    position: "absolute",
    top: 5,
    right: 5,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.lockBadge,
    alignItems: "center",
    justifyContent: "center",
  },
  statusPill: {
    position: "absolute",
    bottom: 5,
    left: 8,
    right: 8,
    height: 22,
    borderRadius: 11,
    backgroundColor: C.white,
    alignItems: "center",
    justifyContent: "center",
  },
  statusPillActive: {
    backgroundColor: C.teal,
  },
  statusPillLocked: {
    backgroundColor: C.disabled,
  },
  statusText: {
    color: C.tealDark,
    fontSize: 11,
    fontWeight: "800",
  },
  statusTextLight: {
    color: C.white,
  },
  tileName: {
    color: C.text,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 6,
  },

  // ==========================================
  // SHOW MORE & EMPTY STATES
  // ==========================================
  showMoreButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 44,
    marginTop: 16,
    borderRadius: 22,
    backgroundColor: C.pale,
  },
  showMoreText: {
    color: C.teal,
    fontSize: 13,
    fontWeight: "800",
  },
  emptyContainer: {
    backgroundColor: C.white,
    borderRadius: 18,
    padding: 30,
    alignItems: "center",
    minHeight: 190,
    justifyContent: "center",
  },
  emptyTitle: {
    color: C.text,
    fontSize: 17,
    fontWeight: "800",
    marginTop: 12,
    marginBottom: 7,
  },
  emptyDescription: {
    color: C.muted,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },

  // ==========================================
  // MODAL & BOTTOM SHEETS
  // ==========================================
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: C.overlay,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
  },
  sheet: {
    maxHeight: "85%",
    backgroundColor: C.white,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 22,
    paddingTop: 10,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: C.border,
    marginBottom: 10,
  },
  closeButton: {
    alignSelf: "flex-end",
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: C.pale,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetBody: {
    flexGrow: 0,
    flexShrink: 1,
  },

  // ==========================================
  // COSMETIC DETAIL MODAL
  // ==========================================
  detail: {
    alignItems: "center",
  },
  detailImageBox: {
    width: 140,
    height: 140,
    borderRadius: 24,
    backgroundColor: C.pale,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  detailEmoji: {
    fontSize: 60,
  },
  detailName: {
    color: C.text,
    fontSize: 20,
    fontWeight: "900",
    textAlign: "center",
  },
  detailDescription: {
    color: C.textSoft,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 6,
    marginBottom: 14,
  },
  requirementContainer: {
    width: "100%",
    backgroundColor: C.pale,
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
  },
  requirementTitle: {
    color: C.tealDark,
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 5,
  },
  requirementDescription: {
    color: C.textSoft,
    fontSize: 12,
    lineHeight: 18,
  },

  // ==========================================
  // PROGRESS & ACTION BUTTONS
  // ==========================================
  progressLabel: {
    color: C.textSoft,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  progressTrack: {
    width: "100%",
    height: 8,
    borderRadius: 4,
    backgroundColor: C.border,
    overflow: "hidden",
    marginTop: 8,
  },
  progressFill: {
    height: "100%",
    borderRadius: 4,
    backgroundColor: C.teal,
  },
  actionButton: {
    width: "100%",
    height: 50,
    borderRadius: 25,
    backgroundColor: C.teal,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  actionButtonDisabled: {
    backgroundColor: C.disabled,
  },
  actionButtonText: {
    color: C.white,
    fontSize: 14,
    fontWeight: "800",
  },

  // ==========================================
  // SETTINGS MENU
  // ==========================================
  menuTitle: {
    color: C.text,
    fontSize: 19,
    fontWeight: "900",
    marginBottom: 8,
  },
  menuOption: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
  },
  menuIcon: {
    width: 44,
  },
  menuOptionTextContainer: {
    flex: 1,
  },
  menuOptionTitle: {
    color: C.text,
    fontSize: 14,
    fontWeight: "700",
  },
  logoutTitle: {
    color: C.red,
  },
  menuOptionDescription: {
    color: C.muted,
    fontSize: 11,
    marginTop: 4,
  },
  menuDivider: {
    height: 1,
    backgroundColor: C.border,
  },
});
