import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { supabase } from "@/lib/supabase";

type Animal = {
  id: string;
  common_name: string;
  scientific_name: string;
  description: string | null;
  diet: string | null;
  average_height: string | null;
  average_weight: string | null;
  conservation_status: string | null;
  cover_image_url: string | null;
};

type AnimalTag = {
  name: string;
  tag_type: "geographical_range" | "habitat_environment";
};

type IconName = keyof typeof Ionicons.glyphMap;

const C = {
  teal: "#34857B",
  pale: "#E9F1F0",
  white: "#FFFFFF",
  bg: "#F7F6F2",
  text: "#1C2B23",
  muted: "#718078",
  border: "#E5EAE8",
  orange: "#FF6A48",
  lorange: "#ffac39",
};

const TABS = ["Overview", "Habitat & Diet", "Biology", "Conservation"];

// Chip colours by IUCN status. Unknown values stay teal.
function getStatusColors(status: string) {
  const value = status.trim().toLowerCase();

  if (value.includes("extinct") || value === "ex" || value === "ew") {
    return { background: "#E4E4E7", text: "#3F3F46" };
  }
  if (value.includes("critically") || value === "cr") {
    return { background: "#FBE0E0", text: "#A4161A" };
  }
  if (value.includes("endangered") || value === "en") {
    return { background: "#FDE6D8", text: "#A8430B" };
  }
  if (value.includes("vulnerable") || value === "vu") {
    return { background: "#FCF0CC", text: "#7A5600" };
  }
  if (value.includes("near threatened") || value === "nt") {
    return { background: "#EEF2D5", text: "#55641A" };
  }
  if (value.includes("least concern") || value === "lc") {
    return { background: "#DFF0E2", text: "#23663A" };
  }

  return { background: C.pale, text: C.teal };
}

export default function AnimalInfoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const pagerRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const [animal, setAnimal] = useState<Animal | null>(null);
  const [animalTags, setAnimalTags] = useState<AnimalTag[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadAnimal() {
      if (!id) {
        setError("No animal ID was provided.");
        setLoading(false);
        return;
      }

      setLoading(true);
      setError("");
      setAnimalTags([]);

      // Fetch the animal and its tags at the same time
      const [
        { data, error: queryError },
        { data: tagData, error: tagQueryError },
      ] = await Promise.all([
        supabase
          .from("species")
          .select(
            `
              id,
              common_name,
              scientific_name,
              description,
              diet,
              average_height,
              average_weight,
              conservation_status,
              cover_image_url
            `,
          )
          .eq("id", id)
          .eq("is_published", true)
          .maybeSingle(),

        supabase
          .from("species_habitat_tags")
          .select("habitat_tags(name, tag_type)")
          .eq("species_id", id),
      ]);

      if (!active) return;

      if (queryError) {
        console.error("Error loading animal:", queryError.message);
        setError("Unable to load animal information. Please try again.");
        setAnimal(null);
        setLoading(false);
        return;
      }

      if (!data) {
        setError("This animal was not found or has not been published yet.");
        setAnimal(null);
        setLoading(false);
        return;
      }

      setAnimal(data as Animal);
      setActiveTab(0);

      if (tagQueryError) {
        console.error("Error loading animal tags:", tagQueryError.message);
      } else {
        const assignments = (tagData ?? []) as unknown as {
          habitat_tags: AnimalTag | AnimalTag[] | null;
        }[];

        const tags = assignments.flatMap((item) => {
          if (!item.habitat_tags) return [];

          return Array.isArray(item.habitat_tags)
            ? item.habitat_tags
            : [item.habitat_tags];
        });

        setAnimalTags(tags);
      }

      setLoading(false);
    }

    loadAnimal();

    return () => {
      active = false;
    };
  }, [id]);

  const geographicalTags = animalTags.filter(
    (tag) => tag.tag_type === "geographical_range",
  );

  const environmentTags = animalTags.filter(
    (tag) => tag.tag_type === "habitat_environment",
  );

  const imageHeight = Math.round(height * 0.32);
  const statusColors = getStatusColors(animal?.conservation_status ?? "");
  const pagePadding = [s.pageContent, { paddingBottom: 28 + insets.bottom }];

  function selectTab(index: number) {
    setActiveTab(index);
    pagerRef.current?.scrollTo({
      x: index * width,
      animated: true,
    });
  }

  function handlePageChange(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const page = Math.round(event.nativeEvent.contentOffset.x / width);

    setActiveTab(Math.max(0, Math.min(page, TABS.length - 1)));
  }

  return (
    <SafeAreaView style={s.safe} edges={["top", "left", "right", "bottom"]}>
      <View style={s.page}>
        <StatusBar style="light" />
        <TouchableOpacity
          style={s.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={18} color={C.teal} />
          <Text style={s.backText}>Back</Text>
        </TouchableOpacity>

        {loading ? (
          <View style={s.center}>
            <ActivityIndicator size="large" color={C.teal} />
            <Text style={s.message}>Loading animal information...</Text>
          </View>
        ) : error ? (
          <View style={s.center}>
            <Text style={s.errorTitle}>Animal unavailable</Text>
            <Text style={s.message}>{error}</Text>

            <TouchableOpacity
              style={s.retryButton}
              onPress={() => router.replace("/(tabs)")}
            >
              <Text style={s.retryText}>Back to Home</Text>
            </TouchableOpacity>
          </View>
        ) : animal ? (
          <>
            <View style={[s.imageContainer, { height: imageHeight }]}>
              {animal.cover_image_url ? (
                <Image
                  source={{ uri: animal.cover_image_url }}
                  style={s.image}
                  resizeMode="cover"
                />
              ) : (
                <View style={[s.image, s.imagePlaceholder]}>
                  <Text style={s.placeholderText}>No image available</Text>
                </View>
              )}
            </View>

            <View style={s.heroDetails}>
              <TouchableOpacity
                style={s.heroLabelButton}
                onPress={() =>
                  router.dismissTo({
                    pathname: "/map",
                    params: {
                      locate: animal.id,
                      request: String(Date.now()),
                    },
                  })
                }
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Meet the wildlife and locate animal on map"
              >
                <Text style={s.eyebrow}>MEET THE WILDLIFE</Text>
                <Ionicons name="navigate" size={15} color={C.white} />
              </TouchableOpacity>

              <Text style={s.title}>{animal.common_name}</Text>

              <Text style={s.scientific}>{animal.scientific_name}</Text>

              {animal.conservation_status ? (
                <View
                  style={[
                    s.statusChip,
                    { backgroundColor: statusColors.background },
                  ]}
                >
                  <Ionicons name="leaf" size={15} color={statusColors.text} />
                  <Text style={[s.statusText, { color: statusColors.text }]}>
                    Conservation status: {animal.conservation_status}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={s.tabBar}>
              {TABS.map((tab, index) => {
                const selected = activeTab === index;

                return (
                  <TouchableOpacity
                    key={tab}
                    style={s.tab}
                    onPress={() => selectTab(index)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                  >
                    <Text
                      style={[s.tabText, selected && s.activeTabText]}
                      numberOfLines={1}
                    >
                      {tab}
                    </Text>

                    {selected ? <View style={s.tabIndicator} /> : null}
                  </TouchableOpacity>
                );
              })}
            </View>

            <ScrollView
              ref={pagerRef}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={handlePageChange}
              style={s.pager}
              contentContainerStyle={s.pagerContent}
              nestedScrollEnabled
            >
              {/* TAB 1: OVERVIEW */}
              <ScrollView
                key={`${animal.id}-overview`}
                style={{ width }}
                contentContainerStyle={pagePadding}
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled
              >
                <Text style={s.pageTitle}>About this animal</Text>

                <InfoSection
                  title="Introduction"
                  icon="information-circle"
                  value={animal.description}
                />

                {!animal.description?.trim() ? (
                  <EmptyMessage message="An introduction for this animal has not been added yet." />
                ) : null}

                <View style={s.divider}>
                  <View style={s.dividerLine} />
                  <Ionicons name="leaf" size={20} color={C.teal} />
                  <View style={s.dividerLine} />
                </View>

                <Text style={s.footer}>
                  Discover wildlife and learn about biodiversity.
                </Text>
              </ScrollView>

              {/* TAB 2: HABITAT & DIET */}
              <ScrollView
                key={`${animal.id}-habitat`}
                style={{ width }}
                contentContainerStyle={pagePadding}
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled
              >
                <Text style={s.pageTitle}>Habitat & Diet</Text>

                <TagSection
                  title="Geographical Range"
                  icon="earth"
                  tags={geographicalTags}
                  emptyMessage="Geographical range information has not been added yet."
                />

                <TagSection
                  title="Habitat Environment"
                  icon="trail-sign"
                  tags={environmentTags}
                  emptyMessage="Habitat environment information has not been added yet."
                />

                <InfoSection
                  title="Diet"
                  icon="restaurant"
                  value={animal.diet}
                />

                {!animal.diet?.trim() ? (
                  <EmptyMessage message="Diet information has not been added yet." />
                ) : null}
              </ScrollView>

              {/* TAB 3: BIOLOGY */}
              <ScrollView
                key={`${animal.id}-biology`}
                style={{ width }}
                contentContainerStyle={pagePadding}
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled
              >
                <Text style={s.pageTitle}>Physical characteristics</Text>

                {!animal.average_height?.trim() &&
                !animal.average_weight?.trim() ? (
                  <EmptyMessage message="Physical measurements have not been added yet." />
                ) : (
                  <>
                    <InfoSection
                      title="Average height"
                      icon="resize"
                      value={animal.average_height}
                    />

                    <InfoSection
                      title="Average weight"
                      icon="barbell"
                      value={animal.average_weight}
                    />
                  </>
                )}
              </ScrollView>

              {/* TAB 4: CONSERVATION */}
              <ScrollView
                key={`${animal.id}-conservation`}
                style={{ width }}
                contentContainerStyle={pagePadding}
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled
              >
                <Text style={s.pageTitle}>Conservation</Text>

                {animal.conservation_status?.trim() ? (
                  <InfoSection
                    title="Conservation status"
                    icon="shield-checkmark"
                    value={animal.conservation_status}
                  />
                ) : (
                  <EmptyMessage message="The conservation status has not been added yet." />
                )}

                <Text style={s.conservationNote}>
                  Understanding the conservation status of wildlife helps us
                  learn about biodiversity and the importance of protecting
                  animal species.
                </Text>
              </ScrollView>
            </ScrollView>
          </>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function SectionHeading({ title, icon }: { title: string; icon: IconName }) {
  return (
    <View style={s.sectionHeading}>
      <Ionicons name={icon} size={24} color={C.teal} />
      <Text style={s.sectionTitle}>{title}</Text>
    </View>
  );
}

function TagSection({
  title,
  icon,
  tags,
  emptyMessage,
}: {
  title: string;
  icon: IconName;
  tags: AnimalTag[];
  emptyMessage: string;
}) {
  return (
    <View style={s.section}>
      <SectionHeading title={title} icon={icon} />

      {tags.length === 0 ? (
        <Text style={s.emptyInlineText}>{emptyMessage}</Text>
      ) : (
        <View style={s.tagContainer}>
          {tags.map((tag, index) => (
            <View key={`${tag.name}-${index}`} style={s.tagChip}>
              <Text style={s.tagText}>{tag.name}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function InfoSection({
  title,
  icon,
  value,
}: {
  title: string;
  icon: IconName;
  value: string | null;
}) {
  if (!value?.trim()) return null;

  return (
    <View style={s.section}>
      <SectionHeading title={title} icon={icon} />
      <Text style={s.sectionBody}>{value}</Text>
    </View>
  );
}

function EmptyMessage({ message }: { message: string }) {
  return (
    <View style={s.emptyBox}>
      <Text style={s.emptyText}>{message}</Text>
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
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
  },

  // ==========================================
  // BACK BUTTON
  // ==========================================
  backButton: {
    position: "absolute",
    top: 10,
    left: 5,
    zIndex: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingLeft: 10,
    paddingRight: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: C.pale,
  },
  backText: {
    color: C.teal,
    fontSize: 14,
    fontWeight: "800",
  },

  // ==========================================
  // HERO IMAGE
  // ==========================================
  imageContainer: {
    width: "100%",
    overflow: "hidden",
    backgroundColor: "#EAEAEA",
    borderTopWidth: 2,
    borderBottomWidth: 2,
    borderColor: C.text,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  imagePlaceholder: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.pale,
  },
  placeholderText: {
    color: C.muted,
    fontSize: 14,
  },

  // ==========================================
  // HERO DETAILS
  // ==========================================
  heroDetails: {
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: C.bg,
  },
  heroLabelButton: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: -16,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: C.orange,
    borderWidth: 1,
    borderColor: "#F45C3B",
    borderBottomWidth: 4,
    borderBottomColor: "#D94D30",
    shadowColor: "#D94D30",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 5,
  },
  eyebrow: {
    color: C.white,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  title: {
    color: C.text,
    fontSize: 30,
    fontWeight: "900",
  },
  scientific: {
    color: C.muted,
    fontSize: 16,
    fontFamily: "serif",
    fontStyle: "italic",
    marginTop: 2,
    marginBottom: 12,
  },
  statusChip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
  },
  statusText: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: "700",
  },

  // ==========================================
  // TAB NAVIGATION
  // ==========================================
  tabBar: {
    flexDirection: "row",
    paddingHorizontal: 6,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: C.text,
    backgroundColor: C.teal,
  },
  tab: {
    flexGrow: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  tabText: {
    color: C.white,
    fontSize: 12,
    fontWeight: "700",
  },
  activeTabText: {
    color: C.lorange,
    fontWeight: "900",
  },
  tabIndicator: {
    position: "absolute",
    bottom: 0,
    left: 6,
    right: 6,
    height: 3,
    backgroundColor: C.orange,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },

  // ==========================================
  // HORIZONTAL PAGER
  // ==========================================
  pager: {
    flex: 1,
  },
  pagerContent: {
    alignItems: "stretch",
  },
  pageContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  pageTitle: {
    color: C.text,
    fontSize: 22,
    fontWeight: "900",
    marginBottom: 14,
  },

  // ==========================================
  // INFORMATION SECTIONS
  // ==========================================
  section: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
  },
  sectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  sectionTitle: {
    color: C.text,
    fontSize: 16,
    fontWeight: "800",
  },
  sectionBody: {
    color: "#3C4A43",
    fontSize: 14,
    lineHeight: 22,
  },

  // ==========================================
  // HABITAT TAGS
  // ==========================================
  tagContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  tagChip: {
    backgroundColor: C.pale,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  tagText: {
    color: C.teal,
    fontSize: 12,
    fontWeight: "800",
  },

  // ==========================================
  // EMPTY STATES
  // ==========================================
  emptyInlineText: {
    color: C.muted,
    fontSize: 13,
    lineHeight: 21,
  },
  emptyBox: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    padding: 20,
    alignItems: "center",
  },
  emptyText: {
    color: C.muted,
    fontSize: 13,
    lineHeight: 21,
    textAlign: "center",
  },

  // ==========================================
  // CONSERVATION INFORMATION
  // ==========================================
  conservationNote: {
    color: "#536259",
    fontSize: 13,
    lineHeight: 21,
    marginTop: 5,
    marginHorizontal: 2,
  },

  // ==========================================
  // DIVIDER & FOOTER
  // ==========================================
  divider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 8,
    marginHorizontal: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#CFE0DC",
  },
  footer: {
    color: C.muted,
    fontSize: 12,
    fontStyle: "italic",
    lineHeight: 18,
    textAlign: "center",
    marginTop: 8,
  },

  // ==========================================
  // LOADING & ERROR STATES
  // ==========================================
  message: {
    color: C.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    marginTop: 12,
  },
  errorTitle: {
    color: C.text,
    fontSize: 21,
    fontWeight: "900",
  },
  retryButton: {
    backgroundColor: C.teal,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 20,
  },
  retryText: {
    color: C.white,
    fontWeight: "800",
  },
});
