import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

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

export default function ProfileScreen() {
  const [cosmetics, setCosmetics] = useState<Cosmetic[]>([]);
  const [ownedCosmeticIds, setOwnedCosmeticIds] = useState<string[]>([]);
  const [cosmeticProgress, setCosmeticProgress] = useState<
    Record<string, CosmeticProgress>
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

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      const loadProfile = async () => {
        try {
          setLoading(true);
          setError(null);

          const {
            data: { user },
            error: userError,
          } = await supabase.auth.getUser();

          if (userError) throw userError;
          if (!user) throw new Error("You are not logged in.");

          const { data: profileData, error: profileError } = await supabase
            .from("profiles")
            .select(
              "id, username, display_name, avatar_url, total_points, token_balance",
            )
            .eq("id", user.id)
            .single();

          if (profileError) throw profileError;

          const { data: collectionData, error: animalError } = await supabase
            .from("user_species_collection")
            .select("species_id")
            .eq("user_id", user.id);

          if (animalError) throw animalError;

          const animals = collectionData?.length ?? 0;

          const { count: missions, error: missionError } = await supabase
            .from("user_missions")
            .select("*", { count: "exact", head: true })
            .eq("user_id", user.id)
            .eq("is_completed", true);

          if (missionError) throw missionError;

          // Load completed mission IDs for badge progress.
          const { data: completedMissionData, error: completedMissionError } =
            await supabase
              .from("user_missions")
              .select("mission_id")
              .eq("user_id", user.id)
              .eq("is_completed", true);

          if (completedMissionError) throw completedMissionError;

          const { data: cosmeticData, error: cosmeticError } = await supabase
            .from("cosmetics")
            .select(
              "id, name, description, image_url, cosmetic_type, is_active, unlock_method, unlock_species_id, unlock_category_id, unlock_value",
            )
            .order("name");

          if (cosmeticError) throw cosmeticError;

          // Load the published animal and category data used by unlock progress.
          const { data: speciesData, error: speciesError } = await supabase
            .from("species")
            .select("id, common_name, category_id")
            .eq("is_published", true);

          if (speciesError) throw speciesError;

          const { data: categoryData, error: categoryError } = await supabase
            .from("species_categories")
            .select("id, name");

          if (categoryError) throw categoryError;

          const { data: rewardData, error: rewardError } = await supabase
            .from("rewards")
            .select("cosmetic_id, name, token_cost, is_active")
            .not("cosmetic_id", "is", null);

          if (rewardError) throw rewardError;

          const { data: ownershipData, error: ownershipError } = await supabase
            .from("user_cosmetics")
            .select("cosmetic_id")
            .eq("user_id", user.id);

          if (ownershipError) throw ownershipError;

          const { data: equipmentData, error: equipmentError } = await supabase
            .from("user_equipped_cosmetics")
            .select("equipped_avatar_id, equipped_frame_id")
            .eq("user_id", user.id)
            .maybeSingle();

          if (equipmentError) throw equipmentError;

          const { data: badgeData, error: badgeError } = await supabase
            .from("badges")
            .select(
              `
                id,
                name,
                description,
                image_url,
                requirement_description,
                criterion_type,
                criterion_value
              `,
            )
            .order("name");

          if (badgeError) throw badgeError;

          const { data: badgeOwnershipData, error: badgeOwnershipError } =
            await supabase
              .from("user_badges")
              .select("badge_id")
              .eq("user_id", user.id);

          if (badgeOwnershipError) throw badgeOwnershipError;

          const { data: showcasedData, error: showcasedError } = await supabase
            .from("user_showcased_badges")
            .select("badge_id, display_order")
            .eq("user_id", user.id)
            .order("display_order");

          if (showcasedError) throw showcasedError;

          if (isMounted) {
            const loadedCosmetics = (cosmeticData ?? []) as Cosmetic[];
            const ownedIds = (ownershipData ?? []).map(
              (item) => item.cosmetic_id,
            );
            const collectedSpeciesIds = new Set(
              (collectionData ?? []).map((item) => item.species_id),
            );
            const publishedSpecies = speciesData ?? [];
            const speciesById = new Map(
              publishedSpecies.map((species) => [species.id, species] as const),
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
                progressByBadge[badge.id] = {
                  current: 1,
                  total: 1,
                  ratio: 1,
                  label: "Unlocked",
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
              if (ownedIds.includes(cosmetic.id)) {
                progressByCosmetic[cosmetic.id] = {
                  label: "Unlocked",
                  current: 1,
                  total: 1,
                  showBar: false,
                  ratio: 1,
                };
                return;
              }

              if (!cosmetic.is_active) {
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
                const isCollected = collectedSpeciesIds.has(
                  cosmetic.unlock_species_id,
                );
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
                const current = categoryCollected.get(categoryId) ?? 0;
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
                const current = Math.min(uniqueSpeciesCount, total);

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
                const current = Math.min(uniqueMissionCount, total);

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

                if (!reward || !reward.is_active) {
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
                const current = Math.min(profileData.token_balance ?? 0, cost);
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

            setProfile(profileData);
            setCosmetics(loadedCosmetics);
            setOwnedCosmeticIds(ownedIds);
            setCosmeticProgress(progressByCosmetic);

            setEquippedAvatarId(equipmentData?.equipped_avatar_id ?? null);
            setEquippedFrameId(equipmentData?.equipped_frame_id ?? null);

            setBadges((badgeData ?? []) as Badge[]);
            setBadgeProgress(progressByBadge);
            setOwnedBadgeIds(
              (badgeOwnershipData ?? []).map((item) => item.badge_id),
            );
            setShowcasedBadges((showcasedData ?? []) as ShowcasedBadge[]);

            setCollectedCount(animals ?? 0);
            setCompletedCount(missions ?? 0);
          }
        } catch (err: any) {
          console.error("Profile loading error:", err);

          if (isMounted) {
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

  // Visitor Information
  const openVisitorInformation = () => {
    setSettingsMenuVisible(false);

    Alert.alert(
      "Visitor Information",
      "Visitor information is currently available from the Home screen.",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Open Home",
          onPress: () => router.replace("/(tabs)"),
        },
      ],
    );
  };

  // App Settings placeholder
  const openSettings = () => {
    setSettingsMenuVisible(false);

    Alert.alert(
      "App Settings",
      "App preferences and information will be available here in a future update.",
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

      setEquippedFrameId(null);
      Alert.alert("Frame Removed", "Your avatar frame has been removed.");
    } catch (err: any) {
      console.error("Frame removal error:", err);
      Alert.alert("Error", err.message ?? "Unable to remove frame.");
    } finally {
      setEquipping(false);
    }
  };

  // Add or remove a showcased badge
  const toggleShowcaseBadge = async (badge: Badge) => {
    if (!ownedBadgeIds.includes(badge.id)) {
      Alert.alert("Locked", "You haven't unlocked this badge yet.");
      return;
    }

    if (updatingBadge) return;

    const existingBadge = showcasedBadges.find(
      (item) => item.badge_id === badge.id,
    );

    try {
      setUpdatingBadge(true);

      if (existingBadge) {
        const { error: deleteError } = await supabase
          .from("user_showcased_badges")
          .delete()
          .eq("user_id", profile!.id)
          .eq("badge_id", badge.id);

        if (deleteError) throw deleteError;

        setShowcasedBadges((previous) =>
          previous.filter((item) => item.badge_id !== badge.id),
        );

        Alert.alert("Badge Removed", `${badge.name} is no longer showcased.`);
      } else {
        if (showcasedBadges.length >= 5) {
          Alert.alert(
            "Showcase Full",
            "You can showcase a maximum of five badges. Remove one before adding another.",
          );
          return;
        }

        const usedOrders = new Set(
          showcasedBadges.map((item) => item.display_order),
        );

        let nextOrder = 1;

        while (usedOrders.has(nextOrder) && nextOrder <= 5) {
          nextOrder++;
        }

        const { error: insertError } = await supabase
          .from("user_showcased_badges")
          .insert({
            user_id: profile!.id,
            badge_id: badge.id,
            display_order: nextOrder,
          });

        if (insertError) throw insertError;

        setShowcasedBadges((previous) => [
          ...previous,
          { badge_id: badge.id, display_order: nextOrder },
        ]);

        Alert.alert("Badge Showcased", `${badge.name} is now on your profile.`);
      }
    } catch (err: any) {
      console.error("Badge showcase error:", err);
      Alert.alert("Error", err.message ?? "Unable to update badge showcase.");
    } finally {
      setUpdatingBadge(false);
    }
  };

  // Collection content
  const renderCollectionContent = () => {
    if (activeTab === "Badges") {
      const sortedBadges = [...badges].sort((a, b) => {
        const aOwned = ownedBadgeIds.includes(a.id);
        const bOwned = ownedBadgeIds.includes(b.id);

        return Number(bOwned) - Number(aOwned);
      });

      if (sortedBadges.length === 0) {
        return (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>🏅</Text>
            <Text style={styles.emptyTitle}>No Badges Available</Text>
            <Text style={styles.emptyDescription}>
              Achievement badges will appear here when available.
            </Text>
          </View>
        );
      }

      return (
        <View>
          <Text style={styles.badgeCount}>
            Showcased: {showcasedBadges.length}/5
          </Text>

          <View style={styles.cosmeticGrid}>
            {sortedBadges.map((item) => {
              const isOwned = ownedBadgeIds.includes(item.id);
              const isShowcased = showcasedBadges.some(
                (badge) => badge.badge_id === item.id,
              );

              return (
                <View
                  key={item.id}
                  style={[
                    styles.cosmeticCard,
                    !isOwned && styles.lockedCosmeticCard,
                    isShowcased && styles.selectedCosmeticCard,
                  ]}
                >
                  <View style={styles.cosmeticImageContainer}>
                    {item.image_url ? (
                      <Image
                        source={{ uri: item.image_url }}
                        style={[
                          styles.cosmeticImage,
                          !isOwned && styles.lockedCosmeticImage,
                        ]}
                        resizeMode="contain"
                      />
                    ) : (
                      <View
                        style={[
                          styles.cosmeticImagePlaceholder,
                          !isOwned && styles.lockedCosmeticImage,
                        ]}
                      >
                        <Text style={{ fontSize: 32 }}>🏅</Text>
                      </View>
                    )}

                    {!isOwned && (
                      <View style={styles.lockOverlay}>
                        <Ionicons
                          name="lock-closed"
                          size={25}
                          color="#FFFFFF"
                        />
                      </View>
                    )}
                  </View>

                  <Text style={styles.cosmeticName}>{item.name}</Text>

                  <Text style={styles.cosmeticDescription}>
                    {item.description ||
                      item.requirement_description ||
                      "An achievement badge."}
                  </Text>

                  {badgeProgress[item.id] && (
                    <View style={styles.progressContainer}>
                      <Text style={styles.progressLabel}>
                        {badgeProgress[item.id].label === "Unlocked"
                          ? "Unlocked"
                          : badgeProgress[item.id].total > 0
                            ? `${badgeProgress[item.id].label} completed`
                            : badgeProgress[item.id].label}
                      </Text>

                      {badgeProgress[item.id].label !== "Unlocked" &&
                        badgeProgress[item.id].total > 0 && (
                          <View style={styles.progressTrack}>
                            <View
                              style={[
                                styles.progressFill,
                                {
                                  width: `${Math.round(
                                    badgeProgress[item.id].ratio * 100,
                                  )}%`,
                                },
                              ]}
                            />
                          </View>
                        )}
                    </View>
                  )}

                  <TouchableOpacity
                    style={[
                      styles.equipButton,
                      isShowcased && styles.equippedButton,
                      !isOwned && styles.lockedEquipButton,
                    ]}
                    disabled={!isOwned || updatingBadge}
                    onPress={() => toggleShowcaseBadge(item)}
                  >
                    <Text style={styles.equipButtonText}>
                      {!isOwned
                        ? "Locked"
                        : isShowcased
                          ? "Remove"
                          : "Showcase"}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        </View>
      );
    }

    const selectedType = activeTab === "Avatars" ? "avatar" : "frame";

    const filteredCosmetics = cosmetics
      .filter((item) => item.cosmetic_type === selectedType)
      .sort((a, b) => {
        const aOwned = ownedCosmeticIds.includes(a.id);
        const bOwned = ownedCosmeticIds.includes(b.id);

        return Number(bOwned) - Number(aOwned);
      });

    if (filteredCosmetics.length === 0) {
      return (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyIcon}>
            {activeTab === "Avatars" ? "🐼" : "🖼️"}
          </Text>

          <Text style={styles.emptyTitle}>
            {activeTab === "Avatars" ? "No Avatars Yet" : "No Frames Yet"}
          </Text>

          <Text style={styles.emptyDescription}>
            {activeTab === "Avatars"
              ? "Unlock animal avatars through missions, rewards or animal discoveries."
              : "Unlock avatar frames through missions and rewards."}
          </Text>
        </View>
      );
    }

    return (
      <View style={styles.cosmeticGrid}>
        {filteredCosmetics.map((item) => {
          const isOwned = ownedCosmeticIds.includes(item.id);

          const isEquipped =
            activeTab === "Avatars"
              ? equippedAvatarId === item.id
              : equippedFrameId === item.id;

          return (
            <View
              key={item.id}
              style={[
                styles.cosmeticCard,
                !isOwned && styles.lockedCosmeticCard,
                isEquipped && styles.selectedCosmeticCard,
              ]}
            >
              <View style={styles.cosmeticImageContainer}>
                {item.image_url ? (
                  <Image
                    source={{ uri: item.image_url }}
                    style={[
                      styles.cosmeticImage,
                      !isOwned && styles.lockedCosmeticImage,
                    ]}
                    resizeMode="contain"
                  />
                ) : (
                  <View
                    style={[
                      styles.cosmeticImagePlaceholder,
                      !isOwned && styles.lockedCosmeticImage,
                    ]}
                  >
                    <Text style={{ fontSize: 32 }}>🎁</Text>
                  </View>
                )}

                {!isOwned && (
                  <View style={styles.lockOverlay}>
                    <Ionicons name="lock-closed" size={25} color="#FFFFFF" />
                  </View>
                )}
              </View>

              <Text style={styles.cosmeticName}>{item.name}</Text>

              <Text style={styles.cosmeticDescription}>
                {item.description || "A NatLens collectible."}
              </Text>

              {cosmeticProgress[item.id] && (
                <View style={styles.progressContainer}>
                  <Text style={styles.progressLabel}>
                    {cosmeticProgress[item.id].label}
                  </Text>
                  {cosmeticProgress[item.id].showBar && (
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${Math.round(
                              cosmeticProgress[item.id].ratio * 100,
                            )}%`,
                          },
                        ]}
                      />
                    </View>
                  )}
                </View>
              )}

              <TouchableOpacity
                style={[
                  styles.equipButton,
                  isEquipped && styles.equippedButton,
                  !isOwned && styles.lockedEquipButton,
                ]}
                disabled={
                  !isOwned ||
                  equipping ||
                  (activeTab === "Avatars" && isEquipped)
                }
                onPress={() => {
                  if (activeTab === "Avatars") {
                    equipAvatar(item);
                  } else if (isEquipped) {
                    removeFrame();
                  } else {
                    equipFrame(item);
                  }
                }}
              >
                <Text style={styles.equipButtonText}>
                  {!isOwned
                    ? "Locked"
                    : activeTab === "Avatars"
                      ? isEquipped
                        ? "Equipped"
                        : "Equip"
                      : isEquipped
                        ? "Remove"
                        : "Equip"}
                </Text>
              </TouchableOpacity>
            </View>
          );
        })}
      </View>
    );
  };

  const equippedAvatar = cosmetics.find((item) => item.id === equippedAvatarId);
  const equippedFrame = cosmetics.find((item) => item.id === equippedFrameId);

  const displayedBadges = showcasedBadges
    .slice()
    .sort((a, b) => a.display_order - b.display_order)
    .map((showcased) => badges.find((badge) => badge.id === showcased.badge_id))
    .filter((badge): badge is Badge => badge !== undefined);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#2E8B57" />
        <Text style={styles.loadingText}>Loading profile...</Text>
      </SafeAreaView>
    );
  }

  if (error || !profile) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.errorText}>{error ?? "Profile not found."}</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Profile Heading and Settings Button */}
        <View style={styles.headingRow}>
          <Text style={styles.heading}>My Profile</Text>

          <TouchableOpacity
            style={styles.settingsButton}
            onPress={() => setSettingsMenuVisible(true)}
            accessibilityLabel="Open account and settings menu"
          >
            <Text style={styles.settingsIcon}>⚙️</Text>
          </TouchableOpacity>
        </View>

        {/* Profile Header */}
        <View style={styles.profileHeader}>
          <View style={styles.avatarDisplay}>
            <View style={styles.avatarFrame}>
              <View style={styles.avatarPlaceholder}>
                {equippedAvatar?.image_url ? (
                  <Image
                    source={{ uri: equippedAvatar.image_url }}
                    style={styles.profileAvatarImage}
                    resizeMode="contain"
                  />
                ) : (
                  <Text style={styles.avatarText}>🐼</Text>
                )}
              </View>
            </View>

            {equippedFrame?.image_url && (
              <Image
                source={{ uri: equippedFrame.image_url }}
                style={styles.profileFrameImage}
                resizeMode="contain"
              />
            )}
          </View>

          <Text style={styles.displayName}>
            {profile.display_name || profile.username || "Explorer"}
          </Text>

          <Text style={styles.username}>@{profile.username || "user"}</Text>
        </View>

        {/* Profile Statistics */}
        <View style={styles.statsContainer}>
          <View style={styles.statItem}>
            <Text style={styles.statNumber}>{profile.total_points}</Text>
            <Text style={styles.statLabel}>Points</Text>
          </View>

          <View style={styles.statItem}>
            <Text style={styles.statNumber}>{profile.token_balance}</Text>
            <Text style={styles.statLabel}>Tokens</Text>
          </View>

          <View style={styles.statItem}>
            <Text style={styles.statNumber}>{collectedCount}</Text>
            <Text style={styles.statLabel}>Animals</Text>
          </View>

          <View style={styles.statItem}>
            <Text style={styles.statNumber}>{completedCount}</Text>
            <Text style={styles.statLabel}>Missions</Text>
          </View>
        </View>

        {/* Showcased Badges */}
        {displayedBadges.length > 0 && (
          <View style={styles.showcasedSection}>
            <Text style={styles.sectionTitle}>Showcased Badges</Text>

            <View style={styles.showcasedBadgeList}>
              {displayedBadges.map((badge) => (
                <View key={badge.id} style={styles.showcasedBadgeItem}>
                  {badge.image_url ? (
                    <Image
                      source={{ uri: badge.image_url }}
                      style={styles.showcasedBadgeImage}
                      resizeMode="contain"
                    />
                  ) : (
                    <View style={styles.showcasedBadgePlaceholder}>
                      <Text style={{ fontSize: 28 }}>🏅</Text>
                    </View>
                  )}

                  <Text style={styles.showcasedBadgeName} numberOfLines={2}>
                    {badge.name}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Collection Section */}
        <View style={styles.collectionSection}>
          <Text style={styles.sectionTitle}>My Collection</Text>

          <View style={styles.tabContainer}>
            {(["Avatars", "Frames", "Badges"] as CollectionTab[]).map((tab) => (
              <TouchableOpacity
                key={tab}
                style={[styles.tab, activeTab === tab && styles.activeTab]}
                onPress={() => setActiveTab(tab)}
              >
                <Text
                  style={[
                    styles.tabText,
                    activeTab === tab && styles.activeTabText,
                  ]}
                >
                  {tab}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {renderCollectionContent()}
        </View>
      </ScrollView>

      {/* Account and Settings Menu */}
      <Modal
        visible={settingsMenuVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setSettingsMenuVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setSettingsMenuVisible(false)}
          />

          <View style={styles.menuContainer}>
            <View style={styles.menuHandle} />

            <View style={styles.menuHeadingRow}>
              <Text style={styles.menuTitle}>Account & Settings</Text>

              <TouchableOpacity
                onPress={() => setSettingsMenuVisible(false)}
                style={styles.closeButton}
              >
                <Text style={styles.closeButtonText}>✕</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.menuOption}
              onPress={openAccountSettings}
            >
              <Text style={styles.menuOptionIcon}>👤</Text>
              <View style={styles.menuOptionTextContainer}>
                <Text style={styles.menuOptionTitle}>Account Settings</Text>
                <Text style={styles.menuOptionDescription}>
                  Edit profile and change password
                </Text>
              </View>
              <Text style={styles.menuArrow}>›</Text>
            </TouchableOpacity>

            <View style={styles.menuDivider} />

            <TouchableOpacity
              style={styles.menuOption}
              onPress={openVisitorInformation}
            >
              <Text style={styles.menuOptionIcon}>ℹ️</Text>
              <View style={styles.menuOptionTextContainer}>
                <Text style={styles.menuOptionTitle}>Visitor Information</Text>
                <Text style={styles.menuOptionDescription}>
                  Zoo facilities and visitor guidelines
                </Text>
              </View>
              <Text style={styles.menuArrow}>›</Text>
            </TouchableOpacity>

            <View style={styles.menuDivider} />

            <TouchableOpacity style={styles.menuOption} onPress={openSettings}>
              <Text style={styles.menuOptionIcon}>⚙️</Text>
              <View style={styles.menuOptionTextContainer}>
                <Text style={styles.menuOptionTitle}>App Settings</Text>
                <Text style={styles.menuOptionDescription}>
                  App preferences and information
                </Text>
              </View>
              <Text style={styles.menuArrow}>›</Text>
            </TouchableOpacity>

            <View style={styles.menuDivider} />

            <TouchableOpacity
              style={styles.menuOption}
              onPress={handleLogout}
              disabled={loggingOut}
            >
              <Text style={styles.menuOptionIcon}>🚪</Text>
              <View style={styles.menuOptionTextContainer}>
                <Text style={styles.logoutTitle}>
                  {loggingOut ? "Logging Out..." : "Log Out"}
                </Text>
                <Text style={styles.menuOptionDescription}>
                  Sign out of your NatLens account
                </Text>
              </View>

              {loggingOut ? (
                <ActivityIndicator size="small" color="#C0392B" />
              ) : (
                <Text style={styles.menuArrow}>›</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F8F4",
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#F5F8F4",
    padding: 24,
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  headingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 24,
  },
  heading: {
    fontSize: 26,
    fontWeight: "bold",
    color: "#234B35",
  },
  settingsButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
  },
  settingsIcon: {
    fontSize: 22,
  },
  profileHeader: {
    alignItems: "center",
    marginBottom: 24,
  },
  avatarDisplay: {
    width: 132,
    height: 132,
    position: "relative",
    marginBottom: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarFrame: {
    width: 116,
    height: 116,
    borderRadius: 58,
    borderWidth: 4,
    borderColor: "#66A879",
    padding: 5,
    backgroundColor: "#FFFFFF",
  },
  avatarPlaceholder: {
    flex: 1,
    borderRadius: 50,
    backgroundColor: "#E3F0E5",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: {
    fontSize: 55,
  },
  profileAvatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 50,
  },
  profileFrameImage: {
    position: "absolute",
    width: "100%",
    height: "100%",
    zIndex: 2,
  },
  displayName: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#234B35",
  },
  username: {
    fontSize: 14,
    color: "#78877C",
    marginTop: 4,
  },
  statsContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    paddingVertical: 18,
    paddingHorizontal: 8,
    marginBottom: 28,
  },
  statItem: {
    flex: 1,
    alignItems: "center",
  },
  statNumber: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#2E8B57",
  },
  statLabel: {
    fontSize: 11,
    color: "#78877C",
    marginTop: 5,
  },
  showcasedSection: {
    marginBottom: 28,
  },
  showcasedBadgeList: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    gap: 14,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
  },
  showcasedBadgeItem: {
    width: 76,
    alignItems: "center",
  },
  showcasedBadgeImage: {
    width: 64,
    height: 64,
  },
  showcasedBadgePlaceholder: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#E3F0E5",
    justifyContent: "center",
    alignItems: "center",
  },
  showcasedBadgeName: {
    fontSize: 11,
    fontWeight: "600",
    color: "#234B35",
    textAlign: "center",
    marginTop: 6,
  },
  collectionSection: {
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#234B35",
    marginBottom: 14,
  },
  tabContainer: {
    flexDirection: "row",
    backgroundColor: "#E8EEE8",
    borderRadius: 12,
    padding: 4,
    marginBottom: 18,
  },
  tab: {
    flex: 1,
    paddingVertical: 11,
    alignItems: "center",
    borderRadius: 9,
  },
  activeTab: {
    backgroundColor: "#2E8B57",
  },
  tabText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#66756A",
  },
  activeTabText: {
    color: "#FFFFFF",
  },
  emptyContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 30,
    alignItems: "center",
    minHeight: 190,
    justifyContent: "center",
  },
  emptyIcon: {
    fontSize: 42,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "bold",
    color: "#234B35",
    marginBottom: 7,
  },
  emptyDescription: {
    fontSize: 13,
    color: "#78877C",
    textAlign: "center",
    lineHeight: 19,
  },
  loadingText: {
    marginTop: 12,
    color: "#78877C",
  },
  errorText: {
    color: "#C0392B",
    textAlign: "center",
  },
  cosmeticGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 12,
  },
  cosmeticCard: {
    width: "48%",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 14,
    alignItems: "center",
    borderWidth: 2,
    borderColor: "transparent",
  },
  cosmeticImageContainer: {
    width: 100,
    height: 100,
    marginBottom: 10,
    position: "relative",
    justifyContent: "center",
    alignItems: "center",
  },
  cosmeticImage: {
    width: 100,
    height: 100,
  },
  cosmeticImagePlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 14,
    backgroundColor: "#E3F0E5",
    justifyContent: "center",
    alignItems: "center",
  },
  cosmeticName: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#234B35",
    textAlign: "center",
  },
  cosmeticDescription: {
    fontSize: 11,
    color: "#78877C",
    textAlign: "center",
    marginTop: 5,
    lineHeight: 16,
  },
  progressContainer: {
    width: "100%",
    marginTop: 10,
  },
  progressLabel: {
    fontSize: 10,
    color: "#66756A",
    textAlign: "center",
    lineHeight: 15,
  },
  progressTrack: {
    width: "100%",
    height: 6,
    borderRadius: 4,
    backgroundColor: "#DDE5DE",
    overflow: "hidden",
    marginTop: 6,
  },
  progressFill: {
    height: "100%",
    borderRadius: 4,
    backgroundColor: "#34857B",
  },
  equipButton: {
    backgroundColor: "#2E8B57",
    paddingVertical: 9,
    paddingHorizontal: 22,
    borderRadius: 10,
    marginTop: 12,
  },
  equippedButton: {
    backgroundColor: "#8BA995",
  },
  equipButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "bold",
  },
  lockedCosmeticCard: {
    backgroundColor: "#E3E5E3",
    opacity: 0.65,
  },
  selectedCosmeticCard: {
    borderWidth: 2,
    borderColor: "#2E8B57",
  },
  lockedCosmeticImage: {
    opacity: 0.3,
  },
  lockOverlay: {
    position: "absolute",
    top: 5,
    right: 5,
    backgroundColor: "rgba(40, 40, 40, 0.75)",
    borderRadius: 20,
    padding: 7,
  },
  lockIcon: {
    fontSize: 16,
  },
  badgeCount: {
    fontSize: 13,
    fontWeight: "600",
    color: "#66756A",
    marginBottom: 12,
  },
  lockedEquipButton: {
    backgroundColor: "#9CA3A0",
  },

  // Account menu styles
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.35)",
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
  },
  menuContainer: {
    backgroundColor: "#F5F8F4",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 30,
  },
  menuHandle: {
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#C7D0C8",
    alignSelf: "center",
    marginBottom: 18,
  },
  menuHeadingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  menuTitle: {
    fontSize: 19,
    fontWeight: "bold",
    color: "#234B35",
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#E8EEE8",
    justifyContent: "center",
    alignItems: "center",
  },
  closeButtonText: {
    fontSize: 16,
    color: "#66756A",
  },
  menuOption: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
  },
  menuOptionIcon: {
    fontSize: 23,
    width: 44,
  },
  menuOptionTextContainer: {
    flex: 1,
  },
  menuOptionTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: "#234B35",
  },
  menuOptionDescription: {
    fontSize: 11,
    color: "#78877C",
    marginTop: 4,
  },
  menuArrow: {
    fontSize: 25,
    color: "#9AA69D",
    marginLeft: 8,
  },
  menuDivider: {
    height: 1,
    backgroundColor: "#E1E9E1",
  },
  logoutTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: "#C0392B",
  },
});
