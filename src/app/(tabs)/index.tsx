import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

const C = {
  teal: "#34857B",
  pale: "#E7EEEB",
  orange: "#FF8547",
  red: "#C0392B",
  white: "#FFFFFF",
  bg: "#F7F6F2",
  text: "#1C2B23",
  muted: "#718078",
  border: "#DCE5E1",
  gold: "#F5B301",
  blue: "#1E88E5",
  mint: "#E3F1EC",
  cream: "#FBF6E9",
  brown: "#8b6609fe",
};

type AnimalCategory = "Mammal" | "Bird" | "Reptile";

type Animal = {
  id: string;
  name: string;
  scientific: string;
  image: string;
  category: AnimalCategory | null;
  geographicalTags: string[];
  environmentTags: string[];
};

function normalizeCategory(name: string | null): AnimalCategory | null {
  switch (name?.trim().toLowerCase()) {
    case "mammals":
      return "Mammal";
    case "birds":
      return "Bird";
    case "reptiles":
      return "Reptile";
    default:
      return null;
  }
}

type ActiveMission = {
  id: string;
  title: string;
  description: string | null;
  points_reward: number;
  token_reward: number;
  target_value: number;
  progress: number;
};

export default function HomeScreen() {
  const router = useRouter();

  const [databaseAnimals, setDatabaseAnimals] = useState<Animal[]>([]);
  const [collectedSpeciesIds, setCollectedSpeciesIds] = useState<string[]>([]);
  const [animalsLoading, setAnimalsLoading] = useState(true);
  const [animalsError, setAnimalsError] = useState(false);
  const [activeMission, setActiveMission] = useState<ActiveMission | null>(
    null,
  );
  const [missionLoading, setMissionLoading] = useState(true);

  const [displayName, setDisplayName] = useState("Explorer");
  const [tokens, setTokens] = useState(0);
  const [collectedCount, setCollectedCount] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);

  // Profile customisation
  const [avatarImage, setAvatarImage] = useState<string | null>(null);
  const [frameImage, setFrameImage] = useState<string | null>(null);
  const [showcasedBadge, setShowcasedBadge] = useState<{
    name: string;
    image_url: string | null;
  } | null>(null);

  const [statsLoading, setStatsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const pageRef = useRef<any>(null);
  const carouselRef = useRef<any>(null);

  // Back to the starting position when you leave the home page
  useFocusEffect(
    useCallback(
      () => () => {
        pageRef.current?.scrollTo({ y: 0, animated: false });
        carouselRef.current?.scrollTo({ x: 0, animated: false });
      },
      [],
    ),
  );

  const recommendedAnimals = useMemo(() => {
    const collectedIds = new Set(collectedSpeciesIds);

    const undiscovered = databaseAnimals.filter(
      (animal) => !collectedIds.has(animal.id),
    );

    // No collection yet: balance recommendations across categories.
    if (collectedIds.size === 0) {
      const categories: AnimalCategory[] = ["Mammal", "Bird", "Reptile"];
      const balanced: Animal[] = [];

      categories.forEach((category) => {
        const animal = undiscovered.find(
          (item) =>
            item.category === category &&
            !balanced.some((selected) => selected.id === item.id),
        );

        if (animal) balanced.push(animal);
      });

      undiscovered.forEach((animal) => {
        if (
          balanced.length < 5 &&
          !balanced.some((selected) => selected.id === animal.id)
        ) {
          balanced.push(animal);
        }
      });

      return balanced.slice(0, 5);
    }

    const collectedAnimals = databaseAnimals.filter((animal) =>
      collectedIds.has(animal.id),
    );

    const tagSets = new Map(
      databaseAnimals.map((animal) => [
        animal.id,
        {
          environment: new Set(animal.environmentTags),
          geography: new Set(animal.geographicalTags),
        },
      ]),
    );

    const scoredAnimals = undiscovered.map((animal) => {
      let score = 0;

      const animalTags = tagSets.get(animal.id);

      collectedAnimals.forEach((collected) => {
        const collectedTags = tagSets.get(collected.id);

        if (!animalTags || !collectedTags) return;

        animal.environmentTags.forEach((tag) => {
          if (collectedTags.environment.has(tag)) score += 3;
        });

        animal.geographicalTags.forEach((tag) => {
          if (collectedTags.geography.has(tag)) score += 2;
        });

        if (animal.category && animal.category === collected.category) {
          score += 1;
        }
      });

      return { animal, score };
    });

    return scoredAnimals
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((item) => item.animal);
  }, [collectedSpeciesIds, databaseAnimals]);

  // Load homepage profile statistics and customisation.
  const loadHomepageData = useCallback(async () => {
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) return;

      const now = new Date().toISOString();

      const [
        profileResult,
        collectionResult,
        missionResult,
        activeMissionsResult,
        userMissionsResult,
        equippedResult,
        showcasedResult,
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("display_name, username, token_balance")
          .eq("id", user.id)
          .single(),

        supabase
          .from("user_species_collection")
          .select("species_id", { count: "exact", head: true })
          .eq("user_id", user.id),

        supabase
          .from("user_missions")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("is_completed", true),

        supabase
          .from("missions")
          .select(
            "id, title, description, points_reward, token_reward, target_value",
          )
          .eq("is_active", true)
          .or(`start_at.is.null,start_at.lte.${now}`)
          .or(`end_at.is.null,end_at.gte.${now}`)
          .order("created_at", { ascending: true }),

        supabase
          .from("user_missions")
          .select("mission_id, progress, is_completed")
          .eq("user_id", user.id),

        supabase
          .from("user_equipped_cosmetics")
          .select("equipped_avatar_id, equipped_frame_id")
          .eq("user_id", user.id)
          .maybeSingle(),

        supabase
          .from("user_showcased_badges")
          .select("badge_id")
          .eq("user_id", user.id)
          .order("display_order", { ascending: true })
          .limit(1)
          .maybeSingle(),
      ]);

      if (profileResult.error) throw profileResult.error;
      if (collectionResult.error) throw collectionResult.error;
      if (missionResult.error) throw missionResult.error;
      if (activeMissionsResult.error) throw activeMissionsResult.error;
      if (userMissionsResult.error) throw userMissionsResult.error;
      if (equippedResult.error) throw equippedResult.error;
      if (showcasedResult.error) throw showcasedResult.error;

      // Profile information
      setDisplayName(
        profileResult.data.display_name ||
          profileResult.data.username ||
          "Explorer",
      );
      setTokens(profileResult.data.token_balance ?? 0);
      setCollectedCount(collectionResult.count ?? 0);
      setCompletedCount(missionResult.count ?? 0);

      // Equipped avatar and frame
      const equippedAvatarId = equippedResult.data?.equipped_avatar_id;
      const equippedFrameId = equippedResult.data?.equipped_frame_id;

      const cosmeticIds = [equippedAvatarId, equippedFrameId].filter(
        (id): id is string => Boolean(id),
      );

      if (cosmeticIds.length > 0) {
        const { data: cosmetics, error: cosmeticsError } = await supabase
          .from("cosmetics")
          .select("id, image_url")
          .in("id", cosmeticIds);

        if (cosmeticsError) throw cosmeticsError;

        setAvatarImage(
          cosmetics?.find((item) => item.id === equippedAvatarId)?.image_url ??
            null,
        );

        setFrameImage(
          cosmetics?.find((item) => item.id === equippedFrameId)?.image_url ??
            null,
        );
      } else {
        setAvatarImage(null);
        setFrameImage(null);
      }

      // First showcased achievement badge
      if (showcasedResult.data?.badge_id) {
        const { data: badge, error: badgeError } = await supabase
          .from("badges")
          .select("name, image_url")
          .eq("id", showcasedResult.data.badge_id)
          .maybeSingle();

        if (badgeError) throw badgeError;

        setShowcasedBadge(badge ?? null);
      } else {
        setShowcasedBadge(null);
      }

      // Active mission selection
      const userMissionMap = new Map(
        (userMissionsResult.data ?? []).map((item) => [item.mission_id, item]),
      );

      const availableMissions = (activeMissionsResult.data ?? []).filter(
        (mission) => !userMissionMap.get(mission.id)?.is_completed,
      );

      availableMissions.sort((a, b) => {
        const progressA = userMissionMap.get(a.id)?.progress ?? 0;
        const progressB = userMissionMap.get(b.id)?.progress ?? 0;

        return Number(progressB > 0) - Number(progressA > 0);
      });

      const selectedMission = availableMissions[0];

      if (selectedMission) {
        setActiveMission({
          ...selectedMission,
          progress: userMissionMap.get(selectedMission.id)?.progress ?? 0,
        });
      } else {
        setActiveMission(null);
      }
    } catch (error) {
      console.error("Homepage data loading error:", error);
    } finally {
      setStatsLoading(false);
      setMissionLoading(false);
    }
  }, []);

  // Refresh homepage when the screen becomes active.
  useFocusEffect(
    useCallback(() => {
      loadHomepageData();
    }, [loadHomepageData]),
  );

  // Pull down to refresh homepage data.
  const handleRefresh = async () => {
    setRefreshing(true);

    try {
      await Promise.all([loadHomepageData(), loadAnimals()]);
    } finally {
      setRefreshing(false);
    }
  };

  // Load published animals and the current user's ZooDex collection.
  const loadAnimals = useCallback(async () => {
    try {
      setAnimalsError(false);
      setAnimalsLoading(true);

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;

      const { data, error } = await supabase
        .from("species")
        .select(
          `
        id,
        common_name,
        scientific_name,
        cover_image_url,
        category:species_categories(name)
      `,
        )
        .eq("is_published", true)
        .order("common_name");

      if (error) throw error;

      const publishedSpeciesIds = (data ?? []).map((item) => item.id);

      const { data: tagData, error: tagError } =
        publishedSpeciesIds.length > 0
          ? await supabase
              .from("species_habitat_tags")
              .select("species_id, habitat_tags(name, tag_type)")
              .in("species_id", publishedSpeciesIds)
          : { data: [], error: null };

      if (tagError) throw tagError;

      type HabitatTagRow = {
        species_id: string;
        habitat_tags:
          | { name: string; tag_type: string }
          | { name: string; tag_type: string }[]
          | null;
      };

      const tagRows = (tagData ?? []) as unknown as HabitatTagRow[];

      const tagsBySpecies = new Map<
        string,
        { geographical: string[]; environment: string[] }
      >();

      tagRows.forEach((row) => {
        const relation = row.habitat_tags;
        const tags = Array.isArray(relation)
          ? relation
          : relation
            ? [relation]
            : [];

        const existing = tagsBySpecies.get(row.species_id) ?? {
          geographical: [],
          environment: [],
        };

        tags.forEach((tag) => {
          if (tag.tag_type === "geographical_range") {
            existing.geographical.push(tag.name);
          } else if (tag.tag_type === "habitat_environment") {
            existing.environment.push(tag.name);
          }
        });

        tagsBySpecies.set(row.species_id, existing);
      });

      const formattedAnimals: Animal[] = (data ?? []).map((item) => {
        const categoryRelation = (
          item as unknown as {
            category:
              | { name: string | null }
              | { name: string | null }[]
              | null;
          }
        ).category;

        const categoryName = Array.isArray(categoryRelation)
          ? categoryRelation[0]?.name
          : categoryRelation?.name;

        const tags = tagsBySpecies.get(item.id);

        return {
          id: item.id,
          name: item.common_name,
          scientific: item.scientific_name ?? "",
          image: item.cover_image_url ?? "",
          category: normalizeCategory(categoryName ?? null),
          geographicalTags: tags?.geographical ?? [],
          environmentTags: tags?.environment ?? [],
        };
      });

      setDatabaseAnimals(formattedAnimals);

      if (user && formattedAnimals.length > 0) {
        try {
          const { data: collection, error: collectionError } = await supabase
            .from("user_species_collection")
            .select("species_id")
            .eq("user_id", user.id);

          if (collectionError) throw collectionError;

          setCollectedSpeciesIds(
            (collection ?? []).map((item) => item.species_id),
          );
        } catch (error) {
          setCollectedSpeciesIds([]);
          console.error("Collection loading error:", error);
        }
      } else {
        setCollectedSpeciesIds([]);
      }
    } catch (error) {
      setAnimalsError(true);
      setDatabaseAnimals([]);
      setCollectedSpeciesIds([]);
      console.error("Animal loading error:", error);
    } finally {
      setAnimalsLoading(false);
    }
  }, []);

  // Load animals when the homepage first mounts.
  useEffect(() => {
    loadAnimals();
  }, [loadAnimals]);

  return (
    <SafeAreaView style={s.safe} edges={["top"]}>
      <StatusBar style="light" />

      <ScrollView
        bounces={true}
        alwaysBounceVertical={true}
        overScrollMode="always"
        style={s.page}
        ref={pageRef}
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={C.teal}
          />
        }
      >
        <View style={s.topSection}>
          <View style={s.backdrop}>
            <View style={s.tealBackground} />

            {/* Wavy bottom edge with leaves */}
            <Svg
              style={s.wave}
              width="100%"
              height={36}
              viewBox="0 0 390 36"
              preserveAspectRatio="none"
            >
              <Path
                d="M0 0 H390 V22 C350 36 310 34 270 24 C230 14 190 14 150 24 C90 38 40 32 0 18 Z"
                fill={C.teal}
              />
              <Path
                d="M165 14 C170 2 185 0 196 2 C190 12 178 16 165 14 Z M290 24 C272 18 270 6 274 0 C286 4 292 14 290 24 Z M292 24 C292 10 300 2 312 0 C312 12 304 22 292 24 Z"
                fill={C.white}
                opacity={0.1}
              />
            </Svg>
          </View>

          {/* Logo */}
          <View style={s.hero}>
            <View style={s.header}>
              <Image
                source={require("../../../assets/branding/natlens-alternative.png")}
                style={s.logo}
                resizeMode="contain"
              />
            </View>
          </View>

          {/* Profile card */}
          <Pressable
            style={({ pressed }) => [s.profileCard, pressed && s.pressed]}
            onPress={() => router.push("/profile")}
          >
            <View style={s.homeAvatarWrapper}>
              <View style={s.homeAvatar}>
                {avatarImage ? (
                  <Image
                    source={{ uri: avatarImage }}
                    style={s.homeAvatarImage}
                    resizeMode="contain"
                  />
                ) : (
                  <Text style={{ fontSize: 30 }}>🐼</Text>
                )}
              </View>

              {frameImage && (
                <Image
                  source={{ uri: frameImage }}
                  style={s.homeAvatarFrame}
                  resizeMode="contain"
                />
              )}
            </View>

            <View style={s.profileText}>
              <Text style={s.greeting}>Welcome back,</Text>
              <Text style={s.name} numberOfLines={1} adjustsFontSizeToFit>
                {displayName}!
              </Text>

              <View style={s.badgeRow}>
                {showcasedBadge?.image_url ? (
                  <Image
                    source={{ uri: showcasedBadge.image_url }}
                    style={s.homeBadgeImage}
                    resizeMode="contain"
                  />
                ) : (
                  <Ionicons name="ribbon" size={15} color={C.gold} />
                )}

                <Text style={s.homeBadgeName} numberOfLines={1}>
                  {showcasedBadge ? showcasedBadge.name : "No badge selected"}
                </Text>
              </View>
            </View>

            <Stat
              label="Tokens"
              value={statsLoading ? "..." : `${tokens}`}
              icon="ellipse"
              color={C.orange}
            />

            <Stat
              label="Collected"
              value={statsLoading ? "..." : `${collectedCount}`}
              icon="paw"
              color={C.teal}
            />

            <Stat
              label="Missions"
              value={statsLoading ? "..." : `${completedCount}`}
              icon="compass"
              color={C.blue}
            />
          </Pressable>
        </View>

        <Pressable
          style={({ pressed }) => [s.scanCard, pressed && s.pressed]}
          onPress={() => router.push("/scanner")}
        >
          <Ionicons name="paw" size={66} color={C.white} style={s.scanPaw} />

          <View style={{ flex: 1 }}>
            <Text style={s.scanOverline}>DISCOVER ANIMALS</Text>
            <Text style={s.scanTitle}>SCAN ANIMAL</Text>
            <Text style={s.scanSub}>Scan QR codes to discover animals</Text>
          </View>

          <View style={s.cameraCircle}>
            <Ionicons name="camera" size={30} color={C.white} />
          </View>
        </Pressable>

        <Pressable
          style={({ pressed }) => [s.mapCard, pressed && s.pressed]}
          onPress={() => router.push("/map")}
        >
          <View style={s.mapIcon}>
            <Ionicons name="map" size={42} color={C.teal} />
            <Ionicons
              name="location"
              size={26}
              color="#E94B35"
              style={s.mapPin}
            />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>Explore the Zoo Map</Text>
            <Text style={s.muted}>Find animal habitats and facilities</Text>
          </View>

          <Ionicons name="chevron-forward" size={20} color={C.teal} />
        </Pressable>

        <Section
          title="Recommended for You"
          icon="paw"
          iconColor={C.teal}
          action="See all"
          onAction={() => router.push("/zoodex")}
        />

        {animalsLoading ? (
          <Empty text="Finding recommendations..." />
        ) : animalsError ? (
          <View style={s.emptySection}>
            <Empty text="Unable to load animals. Pull down to try again." />
          </View>
        ) : recommendedAnimals.length > 0 ? (
          <ScrollView
            bounces={true}
            alwaysBounceHorizontal={true}
            overScrollMode="always"
            ref={carouselRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.carousel}
          >
            {recommendedAnimals.map((a) => (
              <AnimalCard
                key={a.id}
                animal={a}
                onPress={() => {
                  Alert.alert(
                    "Animal Locked",
                    "Scan its QR code to unlock it.",
                    [
                      {
                        text: "Close",
                        style: "cancel",
                      },
                      {
                        text: "Locate Animal",
                        onPress: () => {
                          router.navigate({
                            pathname: "/map",
                            params: {
                              locate: a.id,
                              request: String(Date.now()),
                            },
                          });
                        },
                      },
                    ],
                  );
                }}
              />
            ))}
          </ScrollView>
        ) : (
          <View style={s.emptySection}>
            <Empty
              text={
                databaseAnimals.length === 0
                  ? "No published animals are available yet."
                  : "You've discovered every available animal. Great work!"
              }
            />
          </View>
        )}

        <Section
          title="Active Missions"
          icon="compass"
          iconColor={C.blue}
          action="View tasks"
          onAction={() => router.push("/missions")}
        />

        {missionLoading ? (
          <Empty text="Loading active mission..." />
        ) : activeMission ? (
          <Pressable
            style={({ pressed }) => [s.missionPreview, pressed && s.pressed]}
            onPress={() => router.push("/missions")}
          >
            <View style={s.missionIcon}>
              <Ionicons name="compass" size={32} color={C.teal} />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>{activeMission.title}</Text>

              <Text style={s.muted} numberOfLines={2}>
                {activeMission.description ||
                  "Complete this mission to earn rewards."}
              </Text>

              <View style={s.missionProgressTrack}>
                <View
                  style={[
                    s.missionProgressFill,
                    {
                      width: `${
                        activeMission.target_value > 0
                          ? Math.min(
                              100,
                              (activeMission.progress /
                                activeMission.target_value) *
                                100,
                            )
                          : 0
                      }%`,
                    },
                  ]}
                />
              </View>

              <Text style={s.missionProgressText}>
                {Math.min(activeMission.progress, activeMission.target_value)}{" "}
                of {activeMission.target_value} completed
              </Text>
            </View>

            <View style={s.rewardBox}>
              <View style={s.rewardRow}>
                <Ionicons name="ellipse" size={16} color={C.orange} />
                <Text style={s.reward}>+{activeMission.token_reward}</Text>
              </View>
              <View style={s.rewardRow}>
                <Ionicons name="star" size={16} color={C.gold} />
                <Text style={s.reward}>+{activeMission.points_reward}</Text>
              </View>
            </View>
          </Pressable>
        ) : (
          <View style={s.emptySection}>
            <Empty text="No active missions available right now. Check back later!" />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({
  title,
  icon,
  iconColor,
  action,
  onAction,
}: {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <View style={s.sectionHeader}>
      <View style={s.sectionTitleRow}>
        <Ionicons name={icon} size={22} color={iconColor} />
        <Text style={s.sectionTitle}>{title}</Text>
      </View>

      <TouchableOpacity style={s.linkRow} onPress={onAction}>
        <Text style={s.link}>{action}</Text>
        <Ionicons name="chevron-forward" size={15} color={C.teal} />
      </TouchableOpacity>
    </View>
  );
}

function Stat({
  label,
  value,
  icon,
  color,
}: {
  label: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}) {
  return (
    <View style={s.stat}>
      <Ionicons name={icon} size={18} color={color} />
      <Text style={s.statLabel} numberOfLines={1} adjustsFontSizeToFit>
        {label}
      </Text>
      <Text style={s.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

function AnimalCard({
  animal,
  onPress,
}: {
  animal: Animal;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [s.animalCard, pressed && s.pressed]}
      onPress={onPress}
    >
      <View style={s.animalImageContainer}>
        {animal.image ? (
          <Image
            source={{ uri: animal.image }}
            style={[s.animalImage, s.lockedAnimalImage]}
            resizeMode="cover"
          />
        ) : (
          <View
            style={[
              s.animalImage,
              s.lockedAnimalImage,
              { alignItems: "center", justifyContent: "center" },
            ]}
          >
            <Text style={{ fontSize: 35 }}>🐾</Text>
          </View>
        )}

        <View style={s.animalLockOverlay}>
          <Ionicons name="lock-closed" size={25} color={C.white} />
        </View>
      </View>

      <View style={s.animalInfo}>
        <Text style={s.animalName} numberOfLines={1}>
          Unknown Animal
        </Text>

        <Text style={[s.animalBadge, { color: C.muted }]} numberOfLines={1}>
          Scan to unlock
        </Text>
      </View>
    </Pressable>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <View style={s.empty}>
      <Text style={{ fontSize: 28 }}>🔎</Text>
      <Text style={s.bodyCenter}>{text}</Text>
    </View>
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
  page: {
    flex: 1,
    backgroundColor: C.bg,
  },
  content: {
    paddingBottom: 24,
  },

  // ==========================================
  // HERO & HEADER
  // ==========================================
  hero: {
    backgroundColor: "transparent",
    paddingTop: 0,
    paddingHorizontal: 20,
    zIndex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    width: 220,
    height: 130,
  },
  topSection: {
    paddingBottom: 28,
  },
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  tealBackground: {
    height: 100,
    backgroundColor: C.teal,
  },
  wave: {
    marginTop: -1,
  },

  // ==========================================
  // PROFILE CARD
  // ==========================================
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 14,
    marginTop: 32,
    paddingVertical: 12,
    paddingHorizontal: 10,
    backgroundColor: C.white,
    borderRadius: 18,
    elevation: 3,
    shadowColor: C.text,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  homeAvatarWrapper: {
    width: 64,
    height: 64,
    justifyContent: "center",
    alignItems: "center",
  },
  homeAvatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: C.mint,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  homeAvatarImage: {
    width: "100%",
    height: "100%",
  },
  homeAvatarFrame: {
    position: "absolute",
    width: 68,
    height: 68,
  },
  profileText: {
    flex: 1,
    marginHorizontal: 8,
  },
  greeting: {
    color: C.muted,
    fontSize: 10,
    fontWeight: "600",
  },
  name: {
    color: C.text,
    fontSize: 17,
    fontWeight: "800",
    marginVertical: 2,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  homeBadgeImage: {
    width: 24,
    height: 24,
  },
  homeBadgeName: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    color: C.muted,
  },

  // ==========================================
  // STATISTICS
  // ==========================================
  stat: {
    width: 54,
    alignItems: "center",
    gap: 3,
    borderLeftWidth: 1,
    borderLeftColor: C.border,
    paddingHorizontal: 2,
  },
  statLabel: {
    color: C.muted,
    fontSize: 10,
    fontWeight: "600",
  },
  statValue: {
    color: C.text,
    fontSize: 15,
    fontWeight: "800",
  },

  // ==========================================
  // SEARCH
  // ==========================================
  search: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.white,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: C.border,
  },
  floatingSearch: {
    marginHorizontal: 14,
    marginTop: 14,
    elevation: 2,
    borderRadius: 24,
    height: 46,
  },
  searchIcon: {
    marginRight: 12,
  },
  searchInput: {
    flex: 1,
    color: C.text,
    fontSize: 14,
  },
  clear: {
    color: C.muted,
    fontSize: 23,
    paddingHorizontal: 10,
  },

  // ==========================================
  // SCAN CARD
  // ==========================================
  scanCard: {
    backgroundColor: C.orange,
    borderRadius: 18,
    marginHorizontal: 14,
    marginTop: -14,
    marginBottom: 14,
    padding: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    overflow: "hidden",
  },
  scanPaw: {
    position: "absolute",
    right: 50,
    top: 40,
    opacity: 0.12,
  },
  scanOverline: {
    color: "rgba(255,255,255,0.95)",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  scanTitle: {
    color: C.white,
    fontSize: 26,
    fontWeight: "900",
    marginVertical: 4,
  },
  scanSub: {
    color: C.white,
    fontSize: 12,
    fontWeight: "600",
  },
  cameraCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "rgba(255,255,255,0.28)",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 10,
  },

  // ==========================================
  // MAP CARD
  // ==========================================
  mapCard: {
    backgroundColor: C.mint,
    borderRadius: 18,
    marginHorizontal: 14,
    marginBottom: 20,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderWidth: 1,
    borderColor: C.border,
  },
  mapIcon: {
    width: 56,
    height: 48,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  mapPin: {
    position: "absolute",
    top: -2,
    right: 4,
  },

  // ==========================================
  // SHARED TEXT & SECTION HEADERS
  // ==========================================
  cardTitle: {
    color: C.text,
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 4,
  },
  muted: {
    color: C.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sectionTitle: {
    color: C.text,
    fontSize: 18,
    fontWeight: "700",
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  link: {
    color: C.teal,
    fontSize: 13,
    fontWeight: "700",
  },

  // ==========================================
  // ANIMAL RECOMMENDATIONS
  // ==========================================
  carousel: {
    paddingHorizontal: 20,
    gap: 14,
    paddingBottom: 5,
  },
  animalCard: {
    width: 155,
    backgroundColor: C.white,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 5,
  },
  animalImageContainer: {
    width: "100%",
    height: 120,
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
    overflow: "hidden",
    backgroundColor: C.pale,
  },
  animalImage: {
    width: "100%",
    height: 120,
    backgroundColor: C.pale,
  },
  lockedAnimalImage: {
    opacity: 0.45,
  },
  animalLockOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(28,43,35,0.15)",
  },
  animalInfo: {
    padding: 12,
    alignItems: "center",
  },
  animalName: {
    color: C.text,
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 6,
  },
  animalBadge: {
    fontSize: 11,
    fontWeight: "700",
  },

  // ==========================================
  // MISSIONS
  // ==========================================
  missionPreview: {
    marginHorizontal: 14,
    marginBottom: 20,
    padding: 14,
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  missionIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: C.mint,
    alignItems: "center",
    justifyContent: "center",
  },
  rewardBox: {
    backgroundColor: C.cream,
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  rewardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  reward: {
    color: C.text,
    fontSize: 12,
    fontWeight: "800",
  },
  missionProgressTrack: {
    height: 7,
    backgroundColor: C.pale,
    borderRadius: 10,
    marginTop: 8,
    overflow: "hidden",
  },
  missionProgressFill: {
    height: "100%",
    backgroundColor: C.teal,
    borderRadius: 10,
  },
  missionProgressText: {
    color: C.muted,
    fontSize: 11,
    fontWeight: "600",
    marginTop: 5,
  },

  // ==========================================
  // EMPTY STATES
  // ==========================================
  empty: {
    alignItems: "center",
    gap: 10,
    backgroundColor: C.white,
    borderRadius: 18,
    padding: 22,
  },
  bodyCenter: {
    color: C.muted,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 8,
  },
  emptySection: {
    marginBottom: 20,
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
});
