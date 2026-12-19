import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
};

type AnimalStatus = "discovered" | "locked";
type CollectionFilter = "All" | "Discovered" | "Locked";
type AnimalCategory = "Mammal" | "Bird" | "Reptile";
type CategoryFilter = "All" | AnimalCategory;

const CATEGORY_COLORS: Record<
  AnimalCategory,
  { background: string; text: string; secondary: string }
> = {
  Mammal: {
    background: "#FBE5D3",
    text: "#8A4D22",
    secondary: "#A3683D",
  },
  Bird: {
    background: "#DCEAF8",
    text: "#285681",
    secondary: "#426B91",
  },
  Reptile: {
    background: "#DCEBDD",
    text: "#285D3A",
    secondary: "#42694B",
  },
};

type Animal = {
  id: string;
  name: string;
  scientific: string;
  image: string;
  status: AnimalStatus;
  category: AnimalCategory | null;
  environmentTags: string[];
};

const FILTERS: CollectionFilter[] = ["All", "Discovered", "Locked"];

export default function ZooDexScreen() {
  const [activeFilter, setActiveFilter] = useState<CollectionFilter>("All");

  const [activeCategory, setActiveCategory] = useState<CategoryFilter>("All");

  const [searchQuery, setSearchQuery] = useState("");

  const [animals, setAnimals] = useState<Animal[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let isMounted = true;

    async function loadAnimals() {
      setLoading(true);
      setLoadError(null);

      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) {
          throw new Error("Unable to check your login session.");
        }

        let discoveredIds = new Set<string>();

        if (session) {
          const { data: collection, error: collectionError } = await supabase
            .from("user_species_collection")
            .select("species_id")
            .eq("user_id", session.user.id);

          if (collectionError) {
            throw new Error("Unable to load your animal collection.");
          }

          discoveredIds = new Set(
            (collection ?? []).map((item) => item.species_id),
          );
        }

        // Load published species and relevant habitat tags concurrently.
        const speciesPromise = supabase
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

        const tagsPromise =
          discoveredIds.size > 0
            ? supabase
                .from("species_habitat_tags")
                .select("species_id, habitat_tags!inner(name)")
                .in("species_id", Array.from(discoveredIds))
                .eq("habitat_tags.tag_type", "habitat_environment")
            : Promise.resolve({ data: [], error: null });

        const [
          { data: speciesData, error: speciesError },
          { data: tagData, error: tagError },
        ] = await Promise.all([speciesPromise, tagsPromise]);

        if (speciesError) {
          throw new Error("Unable to load animals. Please try again.");
        }

        if (tagError) {
          throw new Error("Unable to load animal habitat information.");
        }

        const environmentTagsBySpecies = new Map<string, string[]>();

        (tagData ?? []).forEach((item: any) => {
          const relatedTags = Array.isArray(item.habitat_tags)
            ? item.habitat_tags
            : item.habitat_tags
              ? [item.habitat_tags]
              : [];

          const existing = environmentTagsBySpecies.get(item.species_id) ?? [];

          relatedTags.forEach((tag: any) => {
            existing.push(tag.name);
          });

          environmentTagsBySpecies.set(item.species_id, existing);
        });

        const mappedAnimals: Animal[] = (speciesData ?? []).map(
          (species: any) => {
            const categoryName = Array.isArray(species.category)
              ? species.category[0]?.name
              : species.category?.name;

            const normalizedCategory = String(categoryName ?? "")
              .trim()
              .toLowerCase();

            const validCategory: AnimalCategory | null =
              normalizedCategory === "mammals"
                ? "Mammal"
                : normalizedCategory === "birds"
                  ? "Bird"
                  : normalizedCategory === "reptiles"
                    ? "Reptile"
                    : null;

            const isDiscovered = discoveredIds.has(species.id);

            return {
              id: species.id,
              name: species.common_name,
              scientific: species.scientific_name,
              image:
                species.cover_image_url ??
                "https://placehold.co/600x600?text=Animal",
              status: isDiscovered ? "discovered" : "locked",
              category: validCategory,
              environmentTags: isDiscovered
                ? (environmentTagsBySpecies.get(species.id) ?? [])
                : [],
            };
          },
        );

        if (isMounted) {
          setAnimals(mappedAnimals);
        }
      } catch (error) {
        console.error("Failed to load ZooDex:", error);

        if (isMounted) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Something went wrong. Please try again.",
          );
          setAnimals([]);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadAnimals();

    return () => {
      isMounted = false;
    };
  }, [reloadKey]);

  const discoveredCount = animals.filter(
    (animal) => animal.status === "discovered",
  ).length;

  const filteredAnimals = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return animals.filter((animal) => {
      const matchesStatus =
        activeFilter === "All" || animal.status === activeFilter.toLowerCase();

      const matchesCategory =
        activeCategory === "All" || animal.category === activeCategory;

      const matchesSearch =
        query.length === 0 ||
        animal.name.toLowerCase().includes(query) ||
        animal.scientific.toLowerCase().includes(query);

      return matchesStatus && matchesCategory && matchesSearch;
    });
  }, [animals, activeFilter, activeCategory, searchQuery]);

  const handleAnimalPress = (animal: Animal) => {
    if (animal.status === "locked") {
      Alert.alert(
        "Animal Locked",
        "Discover this animal by scanning its QR code or using the animal scanner.",
        [{ text: "Got it" }],
      );
      return;
    }

    router.push({
      pathname: "/animal/[id]",
      params: { id: animal.id },
    });
  };

  return (
    <ScrollView
      style={s.container}
      contentContainerStyle={s.scrollContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {/* Teal header */}
      <View style={s.hero}>
        <View style={s.header}>
          <View>
            <Text style={s.greeting}>YOUR COLLECTION</Text>
            <Text style={s.headerTitle}>My ZooDex</Text>
            <Text style={s.headerSubtitle}>
              Your wildlife discovery journey
            </Text>
          </View>

          <View style={s.headerIcon}>
            <Ionicons name="book-outline" size={27} color={C.teal} />
          </View>
        </View>

        {/* Collection progress */}
        <View style={s.progressCard}>
          <View style={s.progressTop}>
            <View>
              <Text style={s.progressLabel}>Collection progress</Text>

              <Text style={s.progressCount}>
                {discoveredCount} / {animals.length}
              </Text>

              <Text style={s.progressMessage}>Animals discovered!</Text>
            </View>

            <View style={s.progressIcon}>
              <Ionicons name="paw" size={32} color={C.teal} />
            </View>
          </View>

          <View style={s.progressTrack}>
            <View
              style={[
                s.progressFill,
                {
                  width: `${
                    animals.length > 0
                      ? (discoveredCount / animals.length) * 100
                      : 0
                  }%`,
                },
              ]}
            />
          </View>
        </View>
      </View>

      {/* Animal collection */}
      <View style={s.collectionContent}>
        {/* Search bar */}
        <View style={s.searchContainer}>
          <Ionicons name="search-outline" size={20} color={C.muted} />

          <TextInput
            style={s.searchInput}
            placeholder="Search animal or scientific name..."
            placeholderTextColor={C.muted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />

          {searchQuery.length > 0 && (
            <Pressable onPress={() => setSearchQuery("")}>
              <Ionicons name="close-circle" size={20} color={C.muted} />
            </Pressable>
          )}
        </View>

        <View style={s.sectionHeader}>
          <Text style={s.sectionTitle}>Animal Collection</Text>
          <Text style={s.animalCount}>{filteredAnimals.length} animals</Text>
        </View>

        {/* Collection filters */}
        <View style={s.filterContainer}>
          {FILTERS.map((filter) => {
            const isActive = activeFilter === filter;

            return (
              <Pressable
                key={filter}
                onPress={() => setActiveFilter(filter)}
                style={[s.filterButton, isActive && s.activeFilterButton]}
              >
                <Text style={[s.filterText, isActive && s.activeFilterText]}>
                  {filter}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Category filters */}
        <Text style={s.categoryLabel}>Category</Text>

        <View style={s.categoryFilterContainer}>
          {(["All", "Mammal", "Bird", "Reptile"] as CategoryFilter[]).map(
            (category) => {
              const isActive = activeCategory === category;

              return (
                <Pressable
                  key={category}
                  onPress={() => setActiveCategory(category)}
                  style={[
                    s.categoryFilterButton,
                    isActive && s.activeCategoryFilterButton,
                  ]}
                >
                  <Text
                    style={[
                      s.categoryFilterText,
                      isActive && s.activeCategoryFilterText,
                    ]}
                  >
                    {category === "All" ? "All Categories" : category}
                  </Text>
                </Pressable>
              );
            },
          )}
        </View>

        {/* Animal cards */}
        {loading ? (
          <ActivityIndicator
            size="large"
            color={C.teal}
            style={{ marginVertical: 30 }}
          />
        ) : loadError ? (
          <View style={{ alignItems: "center", marginVertical: 20 }}>
            <Text style={{ color: C.orange, marginBottom: 10 }}>
              {loadError}
            </Text>

            <Pressable
              onPress={() => setReloadKey((previous) => previous + 1)}
              style={s.retryButton}
            >
              <Text style={s.retryButtonText}>Try Again</Text>
            </Pressable>
          </View>
        ) : filteredAnimals.length === 0 ? (
          <Text style={{ color: C.muted, marginVertical: 20 }}>
            No animals found.
          </Text>
        ) : (
          <View style={s.animalGrid}>
            {filteredAnimals.map((animal) => {
              const isDiscovered = animal.status === "discovered";

              const colors =
                isDiscovered && animal.category
                  ? CATEGORY_COLORS[animal.category]
                  : {
                      background: "#E7E9EC",
                      text: "#5E646D",
                      secondary: "#737982",
                    };

              return (
                <Pressable
                  key={animal.id}
                  onPress={() => handleAnimalPress(animal)}
                  style={({ pressed }) => [
                    s.animalCard,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.background,
                    },
                    pressed && s.pressedCard,
                  ]}
                >
                  <View style={s.imageContainer}>
                    <Image
                      source={{ uri: animal.image }}
                      style={[s.animalImage, !isDiscovered && s.lockedImage]}
                      resizeMode="cover"
                    />

                    {!isDiscovered && (
                      <View style={s.lockOverlay}>
                        <Ionicons
                          name="lock-closed"
                          size={25}
                          color={C.white}
                        />
                      </View>
                    )}

                    {isDiscovered && (
                      <View style={s.discoveredBadge}>
                        <Ionicons name="checkmark" size={14} color={C.white} />
                      </View>
                    )}
                  </View>

                  <View style={s.animalInfo}>
                    <Text
                      style={[s.animalName, { color: colors.text }]}
                      numberOfLines={1}
                    >
                      {isDiscovered ? animal.name : "Unknown Animal"}
                    </Text>

                    <Text
                      style={[
                        s.animalStatus,
                        {
                          color: colors.secondary,
                          fontStyle: "italic",
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {isDiscovered ? animal.scientific : "Scan to unlock"}
                    </Text>

                    {isDiscovered && animal.environmentTags.length > 0 && (
                      <Text style={s.habitatTags} numberOfLines={2}>
                        {animal.environmentTags.join(" · ")}
                      </Text>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={s.bottomSpacing} />
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.bg,
  },
  hero: {
    backgroundColor: C.teal,
    paddingTop: 20,
    paddingHorizontal: 22,
    paddingBottom: 24,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 22,
  },
  greeting: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 4,
  },
  headerTitle: {
    color: C.white,
    fontSize: 28,
    fontWeight: "900",
  },
  headerSubtitle: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    marginTop: 5,
  },
  headerIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.pale,
    alignItems: "center",
    justifyContent: "center",
  },
  progressCard: {
    backgroundColor: C.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: C.border,
  },
  progressTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  progressLabel: {
    color: C.muted,
    fontSize: 13,
  },
  progressCount: {
    color: C.text,
    fontSize: 29,
    fontWeight: "900",
    marginTop: 5,
  },
  progressMessage: {
    color: C.teal,
    fontSize: 12,
    marginTop: 3,
  },
  progressIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: C.pale,
    alignItems: "center",
    justifyContent: "center",
  },
  progressTrack: {
    height: 8,
    backgroundColor: "#E8EFEC",
    borderRadius: 4,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: C.teal,
    borderRadius: 4,
  },
  collectionContent: {
    paddingHorizontal: 22,
    paddingTop: 24,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 15,
  },
  sectionTitle: {
    color: C.text,
    fontSize: 19,
    fontWeight: "900",
  },
  animalCount: {
    color: C.muted,
    fontSize: 12,
  },
  filterContainer: {
    flexDirection: "row",
    gap: 9,
    marginBottom: 20,
  },
  filterButton: {
    paddingHorizontal: 17,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
  },
  activeFilterButton: {
    backgroundColor: C.teal,
    borderColor: C.teal,
  },
  filterText: {
    color: "#52645C",
    fontSize: 12,
    fontWeight: "700",
  },
  activeFilterText: {
    color: C.white,
  },
  animalGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 15,
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
    gap: 10,
    marginBottom: 18,
  },
  searchInput: {
    flex: 1,
    color: C.text,
    fontSize: 13,
    paddingVertical: 0,
  },
  categoryLabel: {
    color: C.text,
    fontSize: 14,
    fontWeight: "800",
    marginBottom: 10,
  },
  categoryFilterContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 20,
  },
  categoryFilterButton: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
  },
  activeCategoryFilterButton: {
    backgroundColor: C.pale,
    borderColor: C.teal,
  },
  categoryFilterText: {
    color: "#52645C",
    fontSize: 12,
    fontWeight: "700",
  },
  activeCategoryFilterText: {
    color: C.teal,
  },
  animalCard: {
    width: "48%",
    borderRadius: 15,
    padding: 9,
    overflow: "hidden",
    borderWidth: 1.5,
  },
  pressedCard: {
    opacity: 0.8,
  },
  imageContainer: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: C.pale,
  },
  animalImage: {
    width: "100%",
    height: "100%",
  },
  lockedImage: {
    opacity: 0.45,
  },
  lockOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(28,43,35,0.15)",
  },
  discoveredBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 25,
    height: 25,
    borderRadius: 13,
    backgroundColor: C.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  animalInfo: {
    paddingHorizontal: 3,
    paddingTop: 11,
    paddingBottom: 5,
  },
  animalName: {
    fontSize: 13,
    fontWeight: "800",
  },
  animalStatus: {
    fontSize: 11,
    fontWeight: "700",
    marginTop: 5,
  },
  habitatTags: {
    color: "#52645C",
    fontSize: 10,
    fontWeight: "600",
    marginTop: 6,
    lineHeight: 15,
  },
  retryButton: {
    backgroundColor: C.teal,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
  },
  retryButtonText: {
    color: C.white,
    fontWeight: "700",
  },
  bottomSpacing: {
    height: 25,
  },
  scrollContent: {
    paddingBottom: 20,
  },
});
