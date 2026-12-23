import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const C = {
  teal: "#34857B",
  pale: "#E9F1F0",
  orange: "#FF6A48",
  white: "#FFFFFF",
  bg: "#F5F7F8",
  text: "#1C2B23",
  muted: "#8E9A94",
  border: "#E5EAE8",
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

  const [query, setQuery] = useState("");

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

  const filtered = useMemo(
    () =>
      databaseAnimals.filter((a) =>
        `${a.name} ${a.scientific}`
          .toLowerCase()
          .includes(query.toLowerCase().trim()),
      ),
    [databaseAnimals, query],
  );

  const recommendedAnimals = useMemo(() => {
    const collectedIds = new Set(collectedSpeciesIds);

    const undiscovered = filtered.filter(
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
  }, [filtered, collectedSpeciesIds, databaseAnimals]);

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
        style={s.page}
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
        <View style={s.hero}>
          <View style={s.header}>
            <View style={s.headerWelcome}>
              <Text style={s.greeting}>Welcome back,</Text>
              <Text style={s.name} numberOfLines={1}>
                {displayName}!{" "}
              </Text>
            </View>

            <Image
              source={require("../../../assets/branding/natlens-alternative.png")}
              style={s.logo}
              resizeMode="contain"
            />
          </View>

          {/* Profile customisation preview */}
          <TouchableOpacity
            style={s.homeProfileRow}
            onPress={() => router.push("/profile")}
            activeOpacity={0.8}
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

            <View style={s.homeBadgeWrapper}>
              {showcasedBadge ? (
                <>
                  {showcasedBadge.image_url ? (
                    <Image
                      source={{ uri: showcasedBadge.image_url }}
                      style={s.homeBadgeImage}
                      resizeMode="contain"
                    />
                  ) : (
                    <Ionicons
                      name="ribbon-outline"
                      size={32}
                      color="rgba(255,255,255,0.7)"
                    />
                  )}

                  <View style={s.homeProfileText}>
                    <Text style={s.homeProfileLabel}>SHOWCASED BADGE</Text>
                    <Text style={s.homeBadgeName} numberOfLines={1}>
                      {showcasedBadge.name}
                    </Text>
                  </View>
                </>
              ) : (
                <>
                  <Ionicons
                    name="ribbon-outline"
                    size={32}
                    color="rgba(255,255,255,0.7)"
                  />

                  <View style={s.homeProfileText}>
                    <Text style={s.homeProfileLabel}>BADGES</Text>
                    <Text style={s.homeBadgeName}>No badge selected</Text>
                  </View>
                </>
              )}
            </View>
          </TouchableOpacity>

          <View style={s.stats}>
            <Stat
              label="Tokens"
              value={statsLoading ? "..." : `${tokens}`}
              coin
            />
            <Stat
              label="Collected"
              value={statsLoading ? "..." : `${collectedCount}`}
            />
            <Stat
              label="Missions"
              value={statsLoading ? "..." : `${completedCount} done`}
            />
          </View>
        </View>

        <Search
          value={query}
          onChange={setQuery}
          placeholder="Search animals..."
          floating
        />

        <TouchableOpacity
          style={s.scanCard}
          onPress={() => router.push("/scanner")}
          activeOpacity={0.85}
        >
          <View style={{ flex: 1 }}>
            <Text style={s.scanOverline}>DISCOVER ANIMALS</Text>
            <Text style={s.scanTitle}>SCAN ANIMAL</Text>
            <Text style={s.scanSub}>QR Code or AI Recognition</Text>
          </View>

          <View style={s.cameraCircle}>
            <Text style={{ fontSize: 25 }}>📷</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity style={s.mapCard} onPress={() => router.push("/map")}>
          <View style={s.mapIcon}>
            <Text style={{ fontSize: 22 }}>🗺️</Text>
          </View>

          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>Explore the Zoo Map</Text>
            <Text style={s.muted}>Find animal habitats and facilities</Text>
          </View>

          <Text style={s.arrow}>›</Text>
        </TouchableOpacity>

        <Section
          title="Recommended for You"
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
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.carousel}
          >
            {recommendedAnimals.map((a) => (
              <AnimalCard
                key={a.id}
                animal={a}
                onPress={() =>
                  Alert.alert(
                    "Animal Locked",
                    "Discover this animal at the zoo to unlock its information.",
                  )
                }
              />
            ))}
          </ScrollView>
        ) : (
          <View style={s.emptySection}>
            <Empty
              text={
                databaseAnimals.length === 0
                  ? "No published animals are available yet."
                  : filtered.length === 0
                    ? "No animals match your search. Try another name."
                    : "You've discovered every available animal. Great work!"
              }
            />
          </View>
        )}

        <Section
          title="Active Missions"
          action="View tasks"
          onAction={() => router.push("/missions")}
        />

        {missionLoading ? (
          <Empty text="Loading active mission..." />
        ) : activeMission ? (
          <TouchableOpacity
            style={s.missionPreview}
            onPress={() => router.push("/missions")}
            activeOpacity={0.85}
          >
            <View style={s.missionIcon}>
              <Text style={{ fontSize: 25 }}>🧭</Text>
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
                {Math.min(activeMission.progress, activeMission.target_value)} /{" "}
                {activeMission.target_value} completed
              </Text>

              <Text style={s.reward}>
                +{activeMission.token_reward} tokens
                {" · "}+{activeMission.points_reward} points
              </Text>
            </View>
          </TouchableOpacity>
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
  action,
  onAction,
}: {
  title: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <View style={s.sectionHeader}>
      <Text style={s.sectionTitle}>{title}</Text>
      <TouchableOpacity onPress={onAction}>
        <Text style={s.link}>{action}</Text>
      </TouchableOpacity>
    </View>
  );
}

function Search({
  value,
  onChange,
  placeholder,
  floating = false,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  floating?: boolean;
}) {
  return (
    <View style={[s.search, floating && s.floatingSearch]}>
      <Text style={s.searchIcon}>⌕</Text>

      <TextInput
        style={s.searchInput}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#A0AAB2"
        returnKeyType="search"
      />

      {!!value && (
        <TouchableOpacity onPress={() => onChange("")}>
          <Text style={s.clear}>×</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function Stat({
  label,
  value,
  coin = false,
}: {
  label: string;
  value: string;
  coin?: boolean;
}) {
  return (
    <View style={s.stat}>
      <Text style={s.statLabel}>{label}</Text>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        {coin && <Text style={{ color: C.orange }}>●</Text>}
        <Text style={s.statValue}>{value}</Text>
      </View>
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
    <TouchableOpacity
      style={s.animalCard}
      onPress={onPress}
      activeOpacity={0.82}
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
    </TouchableOpacity>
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
  safe: {
    flex: 1,
    backgroundColor: C.teal,
  },
  page: { flex: 1, backgroundColor: C.bg },
  content: { paddingBottom: 22 },

  hero: {
    backgroundColor: C.teal,
    paddingTop: 20,
    paddingHorizontal: 24,
    paddingBottom: 44,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  greeting: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 13,
  },
  name: {
    color: C.white,
    fontSize: 26,
    fontWeight: "900",
    marginTop: 3,
  },
  stats: { flexDirection: "row", gap: 9 },
  stat: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.15)",
    borderRadius: 15,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  statLabel: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 5,
  },
  statValue: { color: C.white, fontSize: 18, fontWeight: "900" },
  search: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.white,
    borderRadius: 16,
    height: 52,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 22,
  },
  floatingSearch: {
    marginHorizontal: 24,
    marginTop: -26,
    marginBottom: 0,
    zIndex: 2,
    elevation: 4,
    borderRadius: 19,
    height: 54,
  },
  searchIcon: { color: "#A0AAB2", fontSize: 25, marginRight: 10 },
  searchInput: { flex: 1, color: C.text, fontSize: 14 },
  clear: { color: C.muted, fontSize: 23, paddingHorizontal: 4 },
  scanCard: {
    backgroundColor: C.orange,
    borderRadius: 25,
    marginHorizontal: 24,
    marginTop: 22,
    marginBottom: 15,
    padding: 21,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  scanOverline: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
  },
  scanTitle: {
    color: C.white,
    fontSize: 26,
    fontWeight: "900",
    marginVertical: 5,
  },
  scanSub: { color: C.white, fontSize: 12, fontWeight: "600" },
  cameraCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(255,255,255,0.23)",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },
  mapCard: {
    backgroundColor: C.pale,
    borderRadius: 20,
    marginHorizontal: 24,
    marginBottom: 28,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: "#D5E5E3",
  },
  mapIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: C.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    color: C.text,
    fontSize: 14,
    fontWeight: "800",
    marginBottom: 4,
  },
  muted: { color: C.muted, fontSize: 12, lineHeight: 18 },
  arrow: { color: C.teal, fontSize: 28, fontWeight: "300" },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    marginBottom: 14,
  },
  sectionTitle: {
    color: C.text,
    fontSize: 19,
    fontWeight: "900",
    marginBottom: 13,
  },
  link: { color: C.teal, fontSize: 13, fontWeight: "800" },
  carousel: { paddingHorizontal: 24, gap: 14, paddingBottom: 5 },
  animalCard: {
    width: 155,
    backgroundColor: C.white,
    borderRadius: 20,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 5,
  },
  animalImage: {
    width: "100%",
    height: 120,
    backgroundColor: "#EAEAEA",
  },
  animalInfo: { padding: 11, alignItems: "center" },
  animalName: {
    color: C.text,
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 7,
  },
  animalBadge: { fontSize: 11, fontWeight: "800" },
  missionPreview: {
    marginHorizontal: 24,
    marginBottom: 20,
    padding: 14,
    backgroundColor: C.white,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: C.border,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  reward: {
    color: C.teal,
    fontSize: 12,
    fontWeight: "900",
    marginTop: 7,
  },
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
  animalImageContainer: {
    width: "100%",
    height: 120,
    borderTopLeftRadius: 19,
    borderTopRightRadius: 19,
    overflow: "hidden",
    backgroundColor: "#EAEAEA",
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
  missionIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: C.pale,
    alignItems: "center",
    justifyContent: "center",
  },
  missionProgressTrack: {
    height: 7,
    backgroundColor: "#E8EEEB",
    borderRadius: 10,
    marginTop: 12,
    overflow: "hidden",
  },
  missionProgressFill: {
    height: "100%",
    backgroundColor: C.teal,
    borderRadius: 10,
  },
  missionProgressText: {
    color: C.muted,
    fontSize: 10,
    fontWeight: "700",
    marginTop: 5,
  },
  emptySection: {
    marginBottom: 20,
  },
  homeProfileRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 0,
    gap: 14,
  },
  homeAvatarWrapper: {
    width: 64,
    height: 64,
    justifyContent: "center",
    alignItems: "center",
  },
  homeAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#FFFFFF",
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
  homeBadgeWrapper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  homeBadgeImage: {
    width: 42,
    height: 42,
  },
  homeProfileText: {
    flex: 1,
  },
  homeProfileLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "rgba(255,255,255,0.7)",
    letterSpacing: 1,
  },
  homeBadgeName: {
    fontSize: 14,
    fontWeight: "700",
    color: C.white,
    marginTop: 3,
  },
  logo: {
    width: 145,
    height: 72,
  },
  headerWelcome: {
    flex: 1,
    alignItems: "flex-start",
    marginRight: 16,
  },
});
