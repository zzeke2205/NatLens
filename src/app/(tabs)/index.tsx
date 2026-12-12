import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

const C = {
  teal: "#34857B",
  pale: "#E9F1F0",
  orange: "#FF6A48",
  white: "#FFFFFF",
  bg: "#F5F7F8",
  text: "#1C2B23",
  muted: "#8E9A94",
  border: "#E5EAE8",
  green: "#52A66A",
};

type Animal = {
  id: string;
  name: string;
  scientific: string;
  image: string;
  habitat: string;
  fact: string;
};

type ActiveMission = {
  id: string;
  title: string;
  description: string | null;
  points_reward: number;
  token_reward: number;
  mission_type: string;
  target_value: number;
  progress: number;
};

export default function HomeScreen() {
  const router = useRouter();

  const [query, setQuery] = useState("");

  const [databaseAnimals, setDatabaseAnimals] = useState<Animal[]>([]);
  const [collectedSpeciesIds, setCollectedSpeciesIds] = useState<string[]>([]);
  const [animalsLoading, setAnimalsLoading] = useState(true);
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

  const continueExploringAnimals = useMemo(() => {
    const lockedAnimals = filtered.filter(
      (animal) => !collectedSpeciesIds.includes(animal.id),
    );

    const discoveredAnimals = filtered.filter((animal) =>
      collectedSpeciesIds.includes(animal.id),
    );

    return [...lockedAnimals, ...discoveredAnimals].slice(0, 5);
  }, [filtered, collectedSpeciesIds]);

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
            "id, title, description, points_reward, token_reward, mission_type, target_value",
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
      const { data, error } = await supabase
        .from("species")
        .select(
          "id, common_name, scientific_name, cover_image_url, habitat, description",
        )
        .eq("is_published", true)
        .order("common_name");

      if (error) throw error;

      const formattedAnimals: Animal[] = (data ?? []).map((item) => ({
        id: item.id,
        name: item.common_name,
        scientific: item.scientific_name ?? "",
        image: item.cover_image_url ?? "",
        habitat: item.habitat ?? "Habitat information unavailable",
        fact: item.description ?? "No animal information available yet.",
      }));

      setDatabaseAnimals(formattedAnimals);

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;

      if (user) {
        const { data: collection, error: collectionError } = await supabase
          .from("user_species_collection")
          .select("species_id")
          .eq("user_id", user.id);

        if (collectionError) throw collectionError;

        setCollectedSpeciesIds(
          (collection ?? []).map((item) => item.species_id),
        );
      }
    } catch (error) {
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
    <SafeAreaView style={s.safe}>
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
            <View>
              <Text style={s.greeting}>Welcome back,</Text>
              <Text style={s.name}>{displayName}! 👋</Text>
            </View>

            <View style={s.headerBtns}>
              <TouchableOpacity
                style={s.iconBtn}
                onPress={() =>
                  Alert.alert("Notifications", "You are all caught up!")
                }
              >
                <Text style={{ fontSize: 21, color: C.white }}>♧</Text>
                <View style={s.badge}>
                  <Text style={s.badgeText}>3</Text>
                </View>
              </TouchableOpacity>
            </View>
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
          title="Continue Exploring"
          action="See all"
          onAction={() => router.push("/zoodex")}
        />

        {animalsLoading ? (
          <Empty text="Loading animals..." />
        ) : continueExploringAnimals.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.carousel}
          >
            {continueExploringAnimals.map((a) => (
              <AnimalCard
                key={a.id}
                animal={a}
                onPress={() => {
                  if (collectedSpeciesIds.includes(a.id)) {
                    router.push({
                      pathname: "/animal/[id]",
                      params: { id: a.id },
                    });
                  } else {
                    Alert.alert(
                      "Animal Locked",
                      "Discover this animal by scanning its QR code or using the animal scanner.",
                      [{ text: "Got it" }],
                    );
                  }
                }}
                collected={collectedSpeciesIds.includes(a.id)}
              />
            ))}
          </ScrollView>
        ) : (
          <View style={s.emptySection}>
            <Empty
              text={
                databaseAnimals.length === 0
                  ? "No published animals are available yet."
                  : "No animals match your search. Try another name."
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

function Heading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={{ marginBottom: 22 }}>
      <Text style={s.pageTitle}>{title}</Text>
      <Text style={s.pageSubtitle}>{subtitle}</Text>
    </View>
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
  collected,
}: {
  animal: Animal;
  onPress: () => void;
  collected: boolean;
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
            style={[s.animalImage, !collected && s.lockedAnimalImage]}
            resizeMode="cover"
          />
        ) : (
          <View
            style={[
              s.animalImage,
              !collected && s.lockedAnimalImage,
              { alignItems: "center", justifyContent: "center" },
            ]}
          >
            <Text style={{ fontSize: 35 }}>🐾</Text>
          </View>
        )}

        {!collected && (
          <View style={s.animalLockOverlay}>
            <Ionicons name="lock-closed" size={25} color={C.white} />
          </View>
        )}

        {collected && (
          <View style={s.animalCollectedBadge}>
            <Text style={{ color: C.white, fontSize: 12 }}>✓</Text>
          </View>
        )}
      </View>

      <View style={s.animalInfo}>
        <Text style={s.animalName} numberOfLines={1}>
          {collected ? animal.name : "Unknown Animal"}
        </Text>

        <Text
          style={[s.animalBadge, { color: collected ? C.green : C.muted }]}
          numberOfLines={1}
        >
          {collected ? "✓ In ZooDex" : "🔒 Scan to unlock"}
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

function InfoRow({
  icon,
  title,
  value,
}: {
  icon: string;
  title: string;
  value: string;
}) {
  return (
    <View style={s.infoRow}>
      <View style={s.menuIcon}>
        <Text style={{ fontSize: 20 }}>{icon}</Text>
      </View>

      <View style={{ flex: 1 }}>
        <Text style={s.cardTitle}>{title}</Text>
        <Text style={s.muted}>{value}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  page: { flex: 1, backgroundColor: C.bg },
  content: { paddingBottom: 22 },
  pad: { paddingHorizontal: 22, paddingTop: 24, paddingBottom: 28 },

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
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 8,
  },
  greeting: { color: "rgba(255,255,255,0.8)", fontSize: 14 },
  name: { color: C.white, fontSize: 30, fontWeight: "900", marginTop: 3 },
  headerBtns: { flexDirection: "row", gap: 10 },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -2,
    right: -2,
    backgroundColor: C.orange,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: C.white, fontSize: 10, fontWeight: "900" },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#F5C988",
    alignItems: "center",
    justifyContent: "center",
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
  infoBanner: {
    marginHorizontal: 24,
    marginBottom: 20,
    padding: 14,
    backgroundColor: "#FFF0E8",
    borderRadius: 17,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  nav: {
    flexDirection: "row",
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: "#F0F0F0",
    paddingTop: 9,
    paddingBottom: 7,
    paddingHorizontal: 6,
    elevation: 10,
  },
  navItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 2,
  },
  navIcon: { color: "#A0AAB2", fontSize: 23 },
  navIconActive: { color: C.teal },
  navLabel: { color: "#A0AAB2", fontSize: 10, fontWeight: "600" },
  navLabelActive: { color: C.teal, fontWeight: "900" },

  pageTitle: {
    color: C.text,
    fontSize: 28,
    fontWeight: "900",
    marginBottom: 6,
  },
  pageSubtitle: { color: C.muted, fontSize: 13, lineHeight: 20 },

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

  mapPlaceholder: {
    height: 235,
    backgroundColor: "#E5F0E9",
    borderRadius: 22,
    marginBottom: 25,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 30,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#C9DED1",
  },
  pin: {
    position: "absolute",
    fontSize: 24,
    backgroundColor: C.white,
    borderRadius: 20,
    overflow: "hidden",
    padding: 5,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.white,
    borderRadius: 15,
    padding: 13,
    marginBottom: 10,
    gap: 11,
    borderWidth: 1,
    borderColor: C.border,
  },
  number: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: C.pale,
    alignItems: "center",
    justifyContent: "center",
  },

  smallBtn: {
    backgroundColor: C.teal,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 10,
    alignSelf: "flex-start",
    marginTop: 2,
  },
  smallBtnText: { color: C.white, fontSize: 11, fontWeight: "900" },
  disabled: { backgroundColor: "#E9EEEB" },
  disabledText: { color: "#718076" },

  note: {
    color: "#79663A",
    backgroundColor: "#FFF8E8",
    borderColor: "#F2E2B8",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 13,
    marginBottom: 8,
  },

  menuIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: C.pale,
    alignItems: "center",
    justifyContent: "center",
  },

  subHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: 20,
  },
  backCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: C.white,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: C.border,
  },
  backCircleText: { color: C.teal, fontSize: 32, lineHeight: 36 },
  eyebrow: {
    color: C.orange,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 4,
  },
  subTitle: { color: C.text, fontSize: 22, fontWeight: "900" },
  visitorHero: {
    backgroundColor: C.pale,
    padding: 20,
    borderRadius: 21,
    marginBottom: 24,
  },
  body: { color: "#536259", fontSize: 13, lineHeight: 21, marginTop: 5 },
  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: C.white,
    padding: 13,
    borderRadius: 15,
    marginBottom: 9,
    borderWidth: 1,
    borderColor: C.border,
  },
  tip: {
    backgroundColor: C.white,
    padding: 14,
    borderRadius: 15,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  detailImage: {
    width: "100%",
    height: 275,
    backgroundColor: "#EAEAEA",
  },
  detailTitle: {
    color: C.text,
    fontSize: 27,
    fontWeight: "900",
    marginBottom: 4,
  },
  scientific: { color: C.muted, fontSize: 14, fontStyle: "italic" },
  chip: {
    alignSelf: "flex-start",
    backgroundColor: C.pale,
    color: C.teal,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    marginTop: 15,
    overflow: "hidden",
  },
  primaryBtn: {
    backgroundColor: C.teal,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 24,
  },
  primaryBtnText: { color: C.white, fontSize: 14, fontWeight: "900" },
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
  animalCollectedBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.teal,
    alignItems: "center",
    justifyContent: "center",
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
});
