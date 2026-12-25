import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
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
  white: "#FFFFFF",
  bg: "#F7F6F2",
  text: "#1C2B23",
  muted: "#8E9A94",
  border: "#E5EAE8",
};

type AnimalStatus = "discovered" | "locked";
type CollectionFilter = "All" | "Discovered" | "Locked";
type AnimalCategory = "Mammal" | "Bird" | "Reptile";
type CategoryFilter = "All" | AnimalCategory;
type SortOption = "az" | "za" | "locked";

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

const LOCKED_COLORS = {
  background: "#ECEEEC",
  text: "#4F5A55",
  secondary: "#66716C",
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

// Shapes returned by the two joined Supabase queries
type Related<T> = T | T[] | null;

type SpeciesRow = {
  id: string;
  common_name: string;
  scientific_name: string | null;
  cover_image_url: string | null;
  category: Related<{ name: string | null }>;
};

type TagRow = {
  species_id: string;
  habitat_tags: Related<{ name: string }>;
};

function toArray<T>(relation: Related<T>): T[] {
  if (Array.isArray(relation)) return relation;
  return relation ? [relation] : [];
}

const FILTERS: CollectionFilter[] = ["All", "Discovered", "Locked"];

const CATEGORY_OPTIONS: { value: CategoryFilter; icon?: string }[] = [
  { value: "All" },
  { value: "Mammal", icon: "🐾" },
  { value: "Bird", icon: "🐦" },
  { value: "Reptile", icon: "🐢" },
];

const SORT_OPTIONS: {
  value: SortOption;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { value: "az", label: "A – Z", icon: "arrow-up" },
  { value: "za", label: "Z – A", icon: "arrow-down" },
  { value: "locked", label: "Locked First", icon: "lock-closed" },
];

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
// PROGRESS ANIMATIONS
// ==========================================

const DIGIT_HEIGHT = 40;
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const PROGRESS_TIMING = { duration: 850, easing: Easing.out(Easing.cubic) };

// Animates to the target, restarting from zero whenever playKey changes
function useReplayValue(target: number, playKey: number) {
  const value = useSharedValue(0);
  const lastKey = useRef<number | null>(null);

  useEffect(() => {
    if (lastKey.current !== playKey) {
      lastKey.current = playKey;
      value.set(0);
    }

    value.set(withTiming(target, PROGRESS_TIMING));
  }, [target, playKey, value]);

  return value;
}

function OdometerDigit({ digit, playKey }: { digit: number; playKey: number }) {
  const position = useReplayValue(digit, playKey);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -position.get() * DIGIT_HEIGHT }],
  }));

  return (
    <View style={s.digitWindow}>
      <Animated.View style={animatedStyle}>
        {DIGITS.map((number) => (
          <Text key={number} style={s.progressCount}>
            {number}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

function OdometerCount({
  value,
  total,
  playKey,
}: {
  value: number;
  total: number;
  playKey: number;
}) {
  const digits = String(value).split("").map(Number);

  return (
    <View
      style={s.countRow}
      accessible
      accessibilityLabel={`${value} of ${total} animals discovered`}
    >
      {digits.map((digit, index) => (
        // Keyed from the right, so the ones column stays the ones column
        <OdometerDigit
          key={digits.length - index}
          digit={digit}
          playKey={playKey}
        />
      ))}
      <Text style={s.progressCount}> / {total}</Text>
    </View>
  );
}

function ProgressBar({
  progress,
  playKey,
}: {
  progress: number; // from 0 to 1
  playKey: number;
}) {
  const fill = useReplayValue(progress, playKey);

  const animatedStyle = useAnimatedStyle(() => ({
    width: `${fill.get() * 100}%`,
  }));

  return (
    <View style={s.progressTrack}>
      <Animated.View style={[s.progressFill, animatedStyle]} />
    </View>
  );
}

export default function ZooDexScreen() {
  const { width: screenWidth } = useWindowDimensions();

  const numColumns = screenWidth >= 700 ? 3 : 2;
  const horizontalPadding = 44;
  const columnGap = 14;

  const cardWidth =
    (screenWidth - horizontalPadding - columnGap * (numColumns - 1)) /
    numColumns;
  const [activeFilter, setActiveFilter] = useState<CollectionFilter>("All");

  const [activeCategory, setActiveCategory] = useState<CategoryFilter>("All");

  const [searchQuery, setSearchQuery] = useState("");

  const [sortBy, setSortBy] = useState<SortOption>("az");

  // Choices made in the sheet only take effect after "Apply Filters"
  const [sheetVisible, setSheetVisible] = useState(false);
  const [draftFilter, setDraftFilter] = useState<CollectionFilter>("All");
  const [draftCategory, setDraftCategory] = useState<CategoryFilter>("All");
  const [draftSort, setDraftSort] = useState<SortOption>("az");
  const insets = useSafeAreaInsets();

  const [animals, setAnimals] = useState<Animal[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const hasLoaded = useRef(false);
  const scrollRef = useRef<any>(null);
  const [showTopButton, setShowTopButton] = useState(false);

  // Changes each time the tab is opened, which replays the progress animation
  const [playKey, setPlayKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      setPlayKey((previous) => previous + 1);
    }, []),
  );

  // Reload whenever the tab is opened, so new discoveries appear
  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      async function loadAnimals() {
        // Only show the spinner when there is nothing on screen yet
        if (!hasLoaded.current) {
          setLoading(true);
          setLoadError(null);
        }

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

          ((tagData ?? []) as unknown as TagRow[]).forEach((item) => {
            const existing =
              environmentTagsBySpecies.get(item.species_id) ?? [];

            toArray(item.habitat_tags).forEach((tag) => {
              existing.push(tag.name);
            });

            environmentTagsBySpecies.set(item.species_id, existing);
          });

          const mappedAnimals: Animal[] = (
            (speciesData ?? []) as unknown as SpeciesRow[]
          ).map((species) => {
            const categoryName = toArray(species.category)[0]?.name;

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
              scientific: species.scientific_name ?? "",
              image:
                species.cover_image_url ??
                "https://placehold.co/600x600?text=Animal",
              status: isDiscovered ? "discovered" : "locked",
              category: validCategory,
              environmentTags: isDiscovered
                ? (environmentTagsBySpecies.get(species.id) ?? [])
                : [],
            };
          });

          if (isMounted) {
            setAnimals(mappedAnimals);
            setLoadError(null);
            hasLoaded.current = true;
          }
        } catch (error) {
          console.error("Failed to load ZooDex:", error);

          // A failed background refresh keeps the animals already shown
          if (isMounted && !hasLoaded.current) {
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
    }, [reloadKey]),
  );

  const discoveredCount = animals.filter(
    (animal) => animal.status === "discovered",
  ).length;

  const hasProgress = !loading && !loadError;

  const filteredAnimals = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const matches = animals.filter((animal) => {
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

    // Animals already arrive from Supabase in A–Z order
    if (sortBy === "za") {
      return matches.sort((a, b) => b.name.localeCompare(a.name));
    }

    if (sortBy === "locked") {
      return matches.sort(
        (a, b) =>
          Number(a.status === "discovered") - Number(b.status === "discovered"),
      );
    }

    return matches;
  }, [animals, activeFilter, activeCategory, searchQuery, sortBy]);

  const appliedCount = [
    activeFilter !== "All",
    activeCategory !== "All",
    sortBy !== "az",
  ].filter(Boolean).length;

  const openSheet = () => {
    setDraftFilter(activeFilter);
    setDraftCategory(activeCategory);
    setDraftSort(sortBy);
    setSheetVisible(true);
  };

  const clearDraft = () => {
    setDraftFilter("All");
    setDraftCategory("All");
    setDraftSort("az");
  };

  const applyFilters = () => {
    setActiveFilter(draftFilter);
    setActiveCategory(draftCategory);
    setSortBy(draftSort);
    setSheetVisible(false);
  };

  const handleAnimalPress = (animal: Animal) => {
    if (animal.status === "locked") {
      Alert.alert("Animal Locked", "Scan its QR code to unlock it.", [
        { text: "Close", style: "cancel" },
        {
          text: "Locate Animal",
          onPress: () =>
            router.navigate({
              pathname: "/map",
              params: { locate: animal.id, request: String(Date.now()) },
            }),
        },
      ]);
      return;
    }

    router.push({
      pathname: "/animal/[id]",
      params: { id: animal.id },
    });
  };

  return (
    <SafeAreaView style={s.safe} edges={["top", "left", "right"]}>
      <StatusBar style="light" />
      <ScrollView
        style={s.container}
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ref={scrollRef}
        onScroll={(event) =>
          setShowTopButton(event.nativeEvent.contentOffset.y > 400)
        }
        scrollEventThrottle={16}
        bounces={true}
        alwaysBounceVertical={true}
        overScrollMode="always"
      >
        {/* Teal header */}
        <View style={s.hero}>
          <Ionicons name="leaf" size={170} style={s.leafLarge} />
          <Ionicons name="leaf" size={90} style={s.leafSmall} />

          <View style={s.header}>
            <View>
              <Text style={s.greeting}>YOUR COLLECTION</Text>
              <Text style={s.headerTitle}>My ZooDex</Text>
              <Text style={s.headerSubtitle}>
                Your wildlife discovery journey
              </Text>
            </View>

            <View style={s.headerIcon}>
              <Ionicons name="paw" size={27} color={C.teal} />
            </View>
          </View>
        </View>

        {/* Collection progress */}
        <View style={s.progressCard}>
          <View style={s.progressTop}>
            <View>
              <Text style={s.progressLabel}>Collection progress</Text>

              {hasProgress ? (
                <OdometerCount
                  value={discoveredCount}
                  total={animals.length}
                  playKey={playKey}
                />
              ) : (
                <View style={s.countRow}>
                  <Text style={s.progressCount}>— / —</Text>
                </View>
              )}

              <Text style={s.progressMessage}>
                {hasProgress
                  ? "Animal discovered!"
                  : loading
                    ? "Loading your collection..."
                    : "Progress unavailable"}
              </Text>
            </View>

            <PressableScale
              onPress={() => router.push("/scanner")}
              style={s.scanButton}
              pressedScale={0.9}
              accessibilityRole="button"
              accessibilityLabel="Scan a QR code"
            >
              <Ionicons name="camera" size={30} color={C.white} />
            </PressableScale>
          </View>

          <ProgressBar
            progress={animals.length > 0 ? discoveredCount / animals.length : 0}
            playKey={playKey}
          />
        </View>

        {/* Animal collection */}
        <View style={s.collectionContent}>
          {/* Search bar and filter button */}
          <View style={s.searchRow}>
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
                <Pressable
                  onPress={() => setSearchQuery("")}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                >
                  <Ionicons name="close-circle" size={20} color={C.muted} />
                </Pressable>
              )}
            </View>

            <PressableScale
              onPress={openSheet}
              style={s.filterToggle}
              accessibilityRole="button"
              accessibilityLabel={`Filters and sort, ${appliedCount} applied`}
            >
              <Ionicons name="options-outline" size={24} color={C.teal} />

              {appliedCount > 0 && (
                <View style={s.filterBadge}>
                  <Text style={s.filterBadgeText}>{appliedCount}</Text>
                </View>
              )}
            </PressableScale>
          </View>

          <View style={s.sectionHeader}>
            <Text style={s.sectionTitle}>Animal Collection</Text>
            <Text style={s.animalCount}>{filteredAnimals.length} animals</Text>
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

              <PressableScale
                onPress={() => setReloadKey((previous) => previous + 1)}
                style={s.retryButton}
              >
                <Text style={s.retryButtonText}>Try Again</Text>
              </PressableScale>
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
                    : LOCKED_COLORS;

                return (
                  <PressableScale
                    key={animal.id}
                    onPress={() => handleAnimalPress(animal)}
                    style={[
                      s.animalCard,
                      {
                        width: cardWidth,
                        backgroundColor: colors.background,
                        borderColor: colors.background,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={
                      isDiscovered
                        ? `${animal.name}, discovered`
                        : "Locked animal"
                    }
                  >
                    <View style={s.imageContainer}>
                      <Image
                        source={{ uri: animal.image }}
                        style={[s.animalImage, !isDiscovered && s.lockedImage]}
                        resizeMode="cover"
                      />

                      {!isDiscovered && (
                        <View style={s.lockBadge}>
                          <Ionicons
                            name="lock-closed"
                            size={16}
                            color={C.white}
                          />
                        </View>
                      )}

                      {isDiscovered && (
                        <View style={s.discoveredBadge}>
                          <Ionicons
                            name="checkmark"
                            size={14}
                            color={C.white}
                          />
                        </View>
                      )}
                    </View>

                    <View style={s.animalInfo}>
                      <Text
                        style={[s.animalName, { color: colors.text }]}
                        numberOfLines={2}
                      >
                        {isDiscovered ? animal.name : "Unknown Animal"}
                      </Text>

                      <Text
                        style={[
                          s.animalStatus,
                          { color: colors.secondary },
                          isDiscovered && s.scientificName,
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
                  </PressableScale>
                );
              })}
            </View>
          )}

          <View style={s.bottomSpacing} />
        </View>
      </ScrollView>

      {showTopButton && (
        <Animated.View
          entering={FadeIn}
          exiting={FadeOut}
          style={s.topButtonPosition}
        >
          <PressableScale
            style={s.topButton}
            pressedScale={0.9}
            onPress={() =>
              scrollRef.current?.scrollTo({ y: 0, animated: true })
            }
            accessibilityRole="button"
            accessibilityLabel="Go to top"
          >
            <Ionicons name="arrow-up" size={24} color={C.teal} />
          </PressableScale>
        </Animated.View>
      )}

      {/* Filters & Sort bottom sheet */}
      <Modal
        visible={sheetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setSheetVisible(false)}
      >
        <View style={s.sheetOverlay}>
          <Pressable
            style={s.sheetBackdrop}
            onPress={() => setSheetVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Close filters"
          />

          <View
            style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
          >
            <View style={s.sheetHandle} />

            <View style={s.sheetHeader}>
              <Ionicons name="options-outline" size={26} color={C.teal} />
              <Text style={s.sheetTitle}>Filters & Sort</Text>

              <PressableScale
                onPress={() => setSheetVisible(false)}
                style={s.closeButton}
                accessibilityRole="button"
                accessibilityLabel="Close filters"
              >
                <Ionicons name="close" size={22} color={C.text} />
              </PressableScale>
            </View>

            <ScrollView
              style={s.sheetBody}
              showsVerticalScrollIndicator={false}
            >
              <Text style={s.sheetLabel}>Discovery Status</Text>
              <View style={s.optionRow}>
                {FILTERS.map((filter) => {
                  const isActive = draftFilter === filter;

                  return (
                    <PressableScale
                      key={filter}
                      onPress={() => setDraftFilter(filter)}
                      style={[s.option, isActive && s.activeOption]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActive }}
                    >
                      <Text
                        style={[s.optionText, isActive && s.activeOptionText]}
                      >
                        {filter}
                      </Text>
                    </PressableScale>
                  );
                })}
              </View>

              <Text style={s.sheetLabel}>Animal Category</Text>
              <View style={s.optionRow}>
                {CATEGORY_OPTIONS.map(({ value, icon }) => {
                  const isActive = draftCategory === value;

                  return (
                    <PressableScale
                      key={value}
                      onPress={() => setDraftCategory(value)}
                      style={[s.option, isActive && s.activeOption]}
                      accessibilityRole="button"
                      accessibilityLabel={value}
                      accessibilityState={{ selected: isActive }}
                    >
                      {icon && <Text style={s.optionIcon}>{icon}</Text>}
                      <Text
                        style={[s.optionText, isActive && s.activeOptionText]}
                        numberOfLines={1}
                      >
                        {value}
                      </Text>
                    </PressableScale>
                  );
                })}
              </View>

              <View style={s.divider} />

              <Text style={s.sheetLabel}>Sort By</Text>
              <View style={s.optionRow}>
                {SORT_OPTIONS.map(({ value, label, icon }) => {
                  const isActive = draftSort === value;

                  return (
                    <PressableScale
                      key={value}
                      onPress={() => setDraftSort(value)}
                      style={[s.option, isActive && s.activeSortOption]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActive }}
                    >
                      <Ionicons
                        name={icon}
                        size={18}
                        color={isActive ? C.teal : "#52645C"}
                      />
                      <Text
                        style={[
                          s.optionText,
                          isActive && s.activeSortOptionText,
                        ]}
                        numberOfLines={2}
                      >
                        {label}
                      </Text>
                    </PressableScale>
                  );
                })}
              </View>
            </ScrollView>

            <View style={s.sheetActions}>
              <PressableScale
                onPress={clearDraft}
                style={[s.actionButton, s.clearButton]}
                accessibilityRole="button"
              >
                <Ionicons name="refresh" size={18} color="#52645C" />
                <Text style={s.clearButtonText}>Clear All</Text>
              </PressableScale>

              <PressableScale
                onPress={applyFilters}
                style={[s.actionButton, s.applyButton]}
                accessibilityRole="button"
              >
                <Text style={s.applyButtonText}>Apply Filters</Text>
              </PressableScale>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  // ==========================================
  // BASE LAYOUT
  // ==========================================
  container: {
    flex: 1,
    backgroundColor: C.bg,
  },
  safe: {
    flex: 1,
    backgroundColor: C.teal,
  },
  scrollContent: {
    paddingBottom: 20,
  },

  // ==========================================
  // HERO & HEADER
  // ==========================================
  hero: {
    backgroundColor: C.teal,
    paddingTop: 20,
    paddingHorizontal: 22,
    paddingBottom: 62,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    overflow: "hidden",
  },
  leafLarge: {
    position: "absolute",
    right: -30,
    bottom: -25,
    color: "rgba(0,50,40,0.22)",
  },
  leafSmall: {
    position: "absolute",
    right: 70,
    top: -15,
    color: "rgba(255,255,255,0.08)",
    transform: [{ rotate: "-35deg" }],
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
    fontSize: 30,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  headerSubtitle: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    fontWeight: "500",
    lineHeight: 19,
    marginTop: 6,
  },
  headerIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.pale,
    alignItems: "center",
    justifyContent: "center",
  },

  // ==========================================
  // DISCOVERY PROGRESS
  // ==========================================
  progressCard: {
    backgroundColor: C.white,
    borderRadius: 24,
    padding: 20,
    marginHorizontal: 18,
    marginTop: -62,
    borderWidth: 1,
    borderColor: C.border,
    shadowColor: "#1C2B23",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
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
  countRow: {
    flexDirection: "row",
    marginTop: 5,
  },
  digitWindow: {
    height: DIGIT_HEIGHT,
    overflow: "hidden",
  },
  progressCount: {
    height: DIGIT_HEIGHT,
    lineHeight: DIGIT_HEIGHT,
    color: C.text,
    fontSize: 30,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  progressMessage: {
    color: C.teal,
    fontSize: 12,
    fontWeight: "600",
    marginTop: 4,
  },
  scanButton: {
    width: 62,
    height: 62,
    borderRadius: 31,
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

  // ==========================================
  // COLLECTION SECTION
  // ==========================================
  collectionContent: {
    paddingHorizontal: 22,
    paddingTop: 20,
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

  // ==========================================
  // SEARCH AND FILTER BUTTON
  // ==========================================
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    marginBottom: 20,
  },
  searchContainer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 25,
    paddingHorizontal: 16,
    height: 50,
    gap: 11,
  },
  searchInput: {
    flex: 1,
    color: C.text,
    fontSize: 13,
    paddingVertical: 0,
  },
  filterToggle: {
    width: 50,
    height: 50,
    borderRadius: 18,
    backgroundColor: C.pale,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  filterBadge: {
    position: "absolute",
    top: -5,
    right: -5,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: C.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  filterBadgeText: {
    color: C.white,
    fontSize: 11,
    fontWeight: "800",
  },

  // ==========================================
  // BOTTOM SHEET
  // ==========================================
  sheetOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheetBackdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(28,43,35,0.25)",
  },
  sheet: {
    maxHeight: "85%",
    backgroundColor: C.white,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 48,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#C9CECC",
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 16,
  },
  sheetTitle: {
    flex: 1,
    color: C.text,
    fontSize: 19,
    fontWeight: "900",
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#F0F1F0",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetBody: {
    flexGrow: 0,
    flexShrink: 1,
  },
  sheetLabel: {
    color: C.text,
    fontSize: 15,
    fontWeight: "800",
    marginBottom: 10,
  },

  // ==========================================
  // SHEET OPTIONS (equal width and height)
  // ==========================================
  optionRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 18,
  },
  option: {
    flex: 1,
    height: 58,
    borderRadius: 18,
    backgroundColor: "#F7F8F7",
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    gap: 3,
  },
  activeOption: {
    backgroundColor: C.teal,
    borderColor: C.teal,
  },
  activeSortOption: {
    backgroundColor: C.pale,
    borderColor: C.teal,
  },
  optionIcon: {
    fontSize: 16,
  },
  optionText: {
    color: "#52645C",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  activeOptionText: {
    color: C.white,
  },
  activeSortOptionText: {
    color: C.teal,
  },
  divider: {
    height: 1,
    backgroundColor: C.border,
    marginBottom: 14,
  },
  sheetActions: {
    flexDirection: "row",
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: C.border,
    paddingTop: 14,
  },
  actionButton: {
    flex: 1,
    height: 50,
    borderRadius: 25,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  clearButton: {
    backgroundColor: C.white,
    borderColor: "#C9CECC",
  },
  clearButtonText: {
    color: "#52645C",
    fontSize: 14,
    fontWeight: "800",
  },
  applyButton: {
    backgroundColor: C.teal,
    borderColor: C.teal,
  },
  applyButtonText: {
    color: C.white,
    fontSize: 14,
    fontWeight: "800",
  },
  topButtonPosition: {
    position: "absolute",
    right: 18,
    bottom: 18,
  },
  topButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: C.text,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
  },

  // ==========================================
  // ANIMAL GRIDS AND CARDS
  // ==========================================
  animalGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    columnGap: 14,
    rowGap: 15,
  },
  animalCard: {
    borderRadius: 18,
    padding: 8,
    overflow: "hidden",
    borderWidth: 1.5,
  },

  // ==========================================
  // ANIMAL CARD IMAGES
  // ==========================================
  imageContainer: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: C.pale,
  },
  animalImage: {
    width: "100%",
    height: "100%",
  },
  lockedImage: {
    opacity: 0.6,
  },
  lockBadge: {
    position: "absolute",
    right: 8,
    bottom: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(28,43,35,0.75)",
    alignItems: "center",
    justifyContent: "center",
  },
  discoveredBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: C.white,
    backgroundColor: C.teal,
    alignItems: "center",
    justifyContent: "center",
  },

  // ==========================================
  // ANIMAL CARD INFORMATION
  // ==========================================
  animalInfo: {
    paddingHorizontal: 3,
    paddingTop: 11,
    paddingBottom: 5,
  },
  animalName: {
    fontSize: 14,
    fontWeight: "800",
  },
  animalStatus: {
    fontSize: 11,
    fontWeight: "700",
    marginTop: 5,
  },
  scientificName: {
    fontStyle: "italic",
  },
  habitatTags: {
    color: "#52645C",
    fontSize: 10,
    fontWeight: "600",
    marginTop: 6,
    lineHeight: 15,
  },

  // ==========================================
  // BUTTON AND SPACING
  // ==========================================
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
});
