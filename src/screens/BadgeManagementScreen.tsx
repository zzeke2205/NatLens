import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

const C = {
  teal: "#34857B",
  pale: "#E9F1F0",
  white: "#FFFFFF",
  bg: "#F5F7F8",
  text: "#1C2B23",
  textSoft: "#52645C",
  muted: "#6F7C76",
  border: "#E5EAE8",
  chip: "#F0F3F2",
  red: "#C0392B",
  redPale: "#FCEDEB",
  green: "#2F7D4F",
  greenPale: "#E3F3E8",
  amber: "#8A5A00",
  amberPale: "#FFF2D6",
  overlay: "rgba(0,0,0,0.45)",
};

const BUCKET = "natlens-assets";
type CriterionType =
  | "species"
  | "species_count"
  | "category_count"
  | "mission"
  | "mission_count"
  | null;
type StatusFilter = "All" | "Active" | "Inactive";
type Badge = {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  requirement_description: string | null;
  is_active: boolean;
  criterion_type: CriterionType;
  criterion_species_id: string | null;
  criterion_category_id: string | null;
  criterion_mission_id: string | null;
  criterion_value: number | null;
  ownership_count: number;
};

type BadgeForm = {
  name: string;
  description: string;
  image_url: string;
  requirement_description: string;
  is_active: boolean;
  criterion_type: string; // "manual" is saved as null
  criterion_species_id: string;
  criterion_mission_id: string;
  criterion_value: string;
};

type Owner = {
  user_id: string;
  display_name: string | null;
  earned_at: string;
  source: string | null;
  awarded_by: string | null;
};
type SpeciesOption = { id: string; common_name: string; is_published: boolean };
type MissionOption = { id: string; title: string; is_active: boolean };
type Visitor = { user_id: string; username: string };
type PickedImage = { uri: string; mimeType?: string };
type FormErrors = Partial<
  Record<
    | "name"
    | "criterion_species_id"
    | "criterion_mission_id"
    | "criterion_value",
    string
  >
>;
type Sheet = { kind: "menu" | "grant" | "owners"; badge: Badge };

const emptyForm: BadgeForm = {
  name: "",
  description: "",
  image_url: "",
  requirement_description: "",
  is_active: true,
  criterion_type: "species_count",
  criterion_species_id: "",
  criterion_mission_id: "",
  criterion_value: "",
};

const CRITERIA = [
  { label: "Species", value: "species" },
  { label: "Species Count", value: "species_count" },
  { label: "Category Count", value: "category_count" },
  { label: "Mission", value: "mission" },
  { label: "Mission Count", value: "mission_count" },
  { label: "Manual", value: "manual" },
];
const FILTER_CHIPS = [{ label: "All types", value: "all" }, ...CRITERIA];
const COUNT_LABELS: Record<string, string> = {
  species_count: "Required Different Species *",
  category_count: "Required Different Categories *",
  mission_count: "Required Different Missions *",
};

const getStoragePath = (url: string) => {
  const marker = `/${BUCKET}/`;
  const index = url.indexOf(marker);
  if (index === -1) return null;
  return decodeURIComponent(url.substring(index + marker.length).split("?")[0]);
};

export default function BadgeManagementScreen() {
  const [loading, setLoading] = useState(true);
  const [isStaff, setIsStaff] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [badges, setBadges] = useState<Badge[]>([]);

  const [species, setSpecies] = useState<SpeciesOption[]>([]);
  const [missions, setMissions] = useState<MissionOption[]>([]);
  const [picker, setPicker] = useState<"species" | "mission" | null>(null);
  const [pickerQuery, setPickerQuery] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [typeFilter, setTypeFilter] = useState("all");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<BadgeForm>(emptyForm);
  const [picked, setPicked] = useState<PickedImage | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const snapshot = useRef("");
  const formScroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [visitorQuery, setVisitorQuery] = useState("");
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [visitor, setVisitor] = useState<Visitor | null>(null);
  const [searching, setSearching] = useState(false);
  const [granting, setGranting] = useState(false);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [loadingOwners, setLoadingOwners] = useState(false);
  const ownersRequest = useRef(0);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc("is_staff");
      if (!error && data) {
        setIsStaff(true);
        await Promise.all([loadBadges(), loadOptions()]);
      }
      setLoading(false);
    })();
  }, []);

  // Search visitors by username, after the user pauses typing
  useEffect(() => {
    const query = visitorQuery.trim();
    setVisitors([]);
    if (query.length < 2 || visitor) {
      setSearching(false);
      return;
    }
    let stale = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.rpc("staff_search_visitors", {
        p_query: query,
      });
      if (stale) return;
      setSearching(false);
      if (error) Alert.alert("Search failed", error.message);
      else setVisitors((data ?? []) as Visitor[]);
    }, 350);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [visitorQuery, visitor]);

  const loadBadges = async () => {
    const { data, error } = await supabase.rpc("staff_list_badges");
    if (error) {
      Alert.alert("Error", error.message);
      return;
    }
    setBadges((data ?? []) as Badge[]);
  };

  const loadOptions = async () => {
    const [speciesResult, missionsResult] = await Promise.all([
      supabase
        .from("species")
        .select("id, common_name, is_published")
        .order("common_name"),
      supabase.from("missions").select("id, title, is_active").order("title"),
    ]);
    const error = speciesResult.error ?? missionsResult.error;
    if (error) {
      Alert.alert("Error", error.message);
      return;
    }
    setSpecies(speciesResult.data ?? []);
    setMissions(missionsResult.data ?? []);
  };

  const speciesName = (id: string | null) =>
    species.find((item) => item.id === id)?.common_name ?? "Unknown species";
  const missionName = (id: string | null) =>
    missions.find((item) => item.id === id)?.title ?? "Unknown mission";

  const requirementLabel = (b: Badge) => {
    switch (b.criterion_type) {
      case "species":
        return speciesName(b.criterion_species_id);
      case "species_count":
        return `${b.criterion_value} different species`;
      case "category_count":
        return `${b.criterion_value} different categories`;
      case "mission":
        return missionName(b.criterion_mission_id);
      case "mission_count":
        return `${b.criterion_value} different missions`;
      default:
        return "Awarded by staff";
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([loadBadges(), loadOptions()]);
    setRefreshing(false);
  };

  const updateField = (field: keyof BadgeForm, value: string | boolean) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  const takeSnapshot = (values: BadgeForm, image: PickedImage | null) =>
    JSON.stringify([values, image?.uri ?? null]);

  const openForm = (values: BadgeForm, id: string | null) => {
    setEditingId(id);
    setForm(values);
    setPicked(null);
    setErrors({});
    snapshot.current = takeSnapshot(values, null);
    setShowForm(true);
  };

  const startEditing = (c: Badge) =>
    openForm(
      {
        name: c.name,
        description: c.description ?? "",
        image_url: c.image_url ?? "",
        requirement_description: c.requirement_description ?? "",
        is_active: c.is_active,
        criterion_type: c.criterion_type ?? "manual",
        criterion_species_id: c.criterion_species_id ?? "",
        criterion_mission_id: c.criterion_mission_id ?? "",
        criterion_value:
          c.criterion_value !== null ? String(c.criterion_value) : "",
      },
      c.id,
    );

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setPicked(null);
    setErrors({});
  };

  const requestCloseForm = () => {
    if (saving) return;
    if (takeSnapshot(form, picked) === snapshot.current) {
      closeForm();
      return;
    }
    Alert.alert("Discard changes?", "Your changes have not been saved.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: closeForm },
    ]);
  };

  const closeSheet = () => {
    if (granting) return;
    ownersRequest.current += 1;
    setSheet(null);
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (picker) {
          setPicker(null);
          return true;
        }
        if (sheet) {
          closeSheet();
          return true;
        }
        if (showForm) {
          requestCloseForm();
          return true;
        }
        return false;
      },
    );
    return () => subscription.remove();
  });

  const pickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Permission Required",
        "Please allow gallery access to select an image.",
      );
      return;
    }
    // No crop editor, so transparency is not flattened
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 1,
    });
    if (!result.canceled && result.assets.length > 0) {
      const { uri, mimeType } = result.assets[0];
      setPicked({ uri, mimeType });
    }
  };

  const uploadImage = async (image: PickedImage, name: string) => {
    const response = await fetch(image.uri);
    const body = await response.arrayBuffer();
    const extension =
      image.uri.split(/[?#]/)[0].split(".").pop()?.toLowerCase() || "jpg";
    const slug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "badge";
    const path = `badges/${slug}-${Date.now()}.${extension}`;
    const contentType =
      image.mimeType ?? (extension === "png" ? "image/png" : "image/jpeg");

    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, body, { contentType, upsert: false });
    if (error) throw error;

    return {
      path,
      url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl,
    };
  };

  const handleSave = async () => {
    const name = form.name.trim();
    const type = form.criterion_type;
    const needsSpecies = type === "species";
    const needsMission = type === "mission";
    const needsValue = type in COUNT_LABELS;
    const criterionValue = needsValue ? Number(form.criterion_value) : null;

    const next: FormErrors = {};
    if (!name) next.name = "Enter the badge name.";
    if (needsSpecies && !form.criterion_species_id) {
      next.criterion_species_id = "Choose a species.";
    }
    if (needsMission && !form.criterion_mission_id) {
      next.criterion_mission_id = "Choose a mission.";
    }
    if (
      needsValue &&
      !(Number.isInteger(criterionValue) && Number(criterionValue) > 0)
    ) {
      next.criterion_value = "Enter a positive whole number.";
    }
    setErrors(next);

    if (next.name) {
      formScroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    if (Object.keys(next).length > 0) {
      formScroll.current?.scrollToEnd({ animated: true });
      return;
    }

    setSaving(true);
    const oldUrl = form.image_url || null;
    let uploadedPath: string | null = null;

    try {
      let imageUrl = oldUrl;
      if (picked) {
        const uploaded = await uploadImage(picked, name);
        uploadedPath = uploaded.path;
        imageUrl = uploaded.url;
      }

      const { error } = await supabase.rpc("staff_save_badge", {
        p_badge_id: editingId,
        p_name: name,
        p_description: form.description.trim() || null,
        p_image_url: imageUrl,
        p_requirement_description: form.requirement_description.trim() || null,
        p_is_active: form.is_active,
        p_criterion_type: type === "manual" ? null : type,
        p_criterion_species_id: needsSpecies ? form.criterion_species_id : null,
        p_criterion_category_id: null,
        p_criterion_mission_id: needsMission ? form.criterion_mission_id : null,
        p_criterion_value: criterionValue,
      });
      if (error) throw error;

      // Delete the replaced image, unless another badge still uses it
      const oldPath =
        oldUrl && oldUrl !== imageUrl ? getStoragePath(oldUrl) : null;
      const shared = badges.some(
        (c) => c.id !== editingId && c.image_url === oldUrl,
      );
      if (oldPath && !shared) {
        const { error: removeError } = await supabase.storage
          .from(BUCKET)
          .remove([oldPath]);
        if (removeError)
          console.warn("Old image not deleted:", removeError.message);
      }

      Alert.alert("Success", editingId ? "Badge updated." : "New badge added.");
      closeForm();
      await loadBadges();
    } catch (error: any) {
      if (uploadedPath) {
        await supabase.storage.from(BUCKET).remove([uploadedPath]);
      }
      Alert.alert("Save failed", error?.message ?? "Could not save the badge.");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (c: Badge) => {
    const { error } = await supabase.rpc("staff_save_badge", {
      p_badge_id: c.id,
      p_name: c.name,
      p_description: c.description,
      p_image_url: c.image_url,
      p_requirement_description: c.requirement_description,
      p_is_active: !c.is_active,
      p_criterion_type: c.criterion_type,
      p_criterion_species_id: c.criterion_species_id,
      p_criterion_category_id: c.criterion_category_id,
      p_criterion_mission_id: c.criterion_mission_id,
      p_criterion_value: c.criterion_value,
    });
    if (error) {
      Alert.alert("Update failed", error.message);
      return;
    }
    await loadBadges();
  };

  const confirmToggle = (c: Badge) => {
    const action = c.is_active ? "Deactivate" : "Activate";
    setSheet(null);
    Alert.alert(
      `${action} badge?`,
      `${c.name} will be ${c.is_active ? "inactive" : "active"}.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: action, onPress: () => toggleActive(c) },
      ],
    );
  };

  const openGrant = (badge: Badge) => {
    setVisitorQuery("");
    setVisitor(null);
    setSheet({ kind: "grant", badge });
  };

  const openOwners = async (badge: Badge) => {
    const request = ++ownersRequest.current;
    setOwners([]);
    setLoadingOwners(true);
    setSheet({ kind: "owners", badge });

    const { data, error } = await supabase.rpc("staff_list_badge_owners", {
      p_badge_id: badge.id,
    });
    if (request !== ownersRequest.current) return;
    setLoadingOwners(false);
    if (error) Alert.alert("Unable to load owners", error.message);
    else setOwners((data ?? []) as Owner[]);
  };

  const grant = async (c: Badge, target: Visitor) => {
    setGranting(true);
    const { data, error } = await supabase.rpc("staff_grant_badge", {
      p_user_id: target.user_id,
      p_badge_id: c.id,
    });
    setGranting(false);

    if (error) {
      Alert.alert("Grant failed", error.message);
      return;
    }
    if (data === false) {
      Alert.alert(
        "Already owned",
        `${target.username} already owns this badge.`,
      );
      return;
    }
    Alert.alert("Success", `${c.name} granted to ${target.username}.`);
    setSheet(null);
    await loadBadges();
  };

  const confirmGrant = (c: Badge) => {
    if (!visitor) return;
    Alert.alert("Grant badge?", `Give ${c.name} to ${visitor.username}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Grant", onPress: () => grant(c, visitor) },
    ]);
  };

  const openPicker = (kind: "species" | "mission") => {
    Keyboard.dismiss();
    setPickerQuery("");
    setPicker(kind);
  };

  const pickerField =
    picker === "mission" ? "criterion_mission_id" : "criterion_species_id";
  const pickerOptions = (
    picker === "mission"
      ? missions.map((m) => ({
          id: m.id,
          name: m.title,
          label: m.is_active ? m.title : `${m.title} (Inactive)`,
        }))
      : species.map((s) => ({
          id: s.id,
          name: s.common_name,
          label: s.is_published
            ? s.common_name
            : `${s.common_name} (Unpublished)`,
        }))
  ).filter((o) =>
    o.name.toLowerCase().includes(pickerQuery.trim().toLowerCase()),
  );

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  };

  const query = search.trim().toLowerCase();
  const visible = badges.filter(
    (c) =>
      (statusFilter === "All" || c.is_active === (statusFilter === "Active")) &&
      (typeFilter === "all" || (c.criterion_type ?? "manual") === typeFilter) &&
      c.name.toLowerCase().includes(query),
  );
  const currentImage = picked?.uri || form.image_url;

  if (loading || !isStaff) {
    return (
      <SafeAreaView style={s.safe}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar style="dark" />
        <Header title="Badge Management" onBack={goBack} />
        <View style={s.center}>
          {loading ? (
            <>
              <ActivityIndicator size="large" color={C.teal} />
              <Text style={s.muted}>Checking staff access...</Text>
            </>
          ) : (
            <>
              <Ionicons name="lock-closed-outline" size={40} color={C.muted} />
              <Text style={s.emptyTitle}>Access Denied</Text>
              <Text style={s.muted}>
                You do not have permission to access badge management.
              </Text>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={s.flex}>
      <SafeAreaView style={s.safe} edges={["top", "left", "right"]}>
        <Stack.Screen
          options={{ headerShown: false, gestureEnabled: !showForm }}
        />
        <StatusBar style="dark" />
        <View style={s.screen}>
          <Header title="Badge Management" onBack={goBack}>
            <TouchableOpacity
              style={s.addButton}
              onPress={() => openForm(emptyForm, null)}
              accessibilityRole="button"
              accessibilityLabel="Add new badge"
            >
              <Ionicons name="add" size={18} color={C.white} />
              <Text style={s.buttonText}>Add</Text>
            </TouchableOpacity>
          </Header>

          <View style={s.toolbar}>
            <View style={s.searchBox}>
              <Ionicons name="search-outline" size={19} color={C.muted} />
              <TextInput
                style={s.searchInput}
                value={search}
                onChangeText={setSearch}
                placeholder="Search badge name"
                placeholderTextColor={C.muted}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
              />
              {search.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSearch("")}
                  hitSlop={12}
                  accessibilityLabel="Clear search"
                >
                  <Ionicons name="close-circle" size={19} color={C.muted} />
                </TouchableOpacity>
              )}
            </View>
            <Segmented
              options={["All", "Active", "Inactive"] as StatusFilter[]}
              selected={statusFilter}
              onSelect={setStatusFilter}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Chips
                options={FILTER_CHIPS}
                selected={typeFilter}
                onSelect={setTypeFilter}
                wrap={false}
              />
            </ScrollView>
          </View>

          <FlatList
            data={visible}
            keyExtractor={(c) => c.id}
            contentContainerStyle={[
              s.list,
              { paddingBottom: insets.bottom + 24 },
            ]}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={refresh}
                tintColor={C.teal}
                colors={[C.teal]}
              />
            }
            ListEmptyComponent={
              <View style={s.empty}>
                <Ionicons name="ribbon-outline" size={40} color={C.muted} />
                <Text style={s.emptyTitle}>
                  {badges.length === 0 ? "No badges yet" : "No matches"}
                </Text>
                <Text style={s.muted}>
                  {badges.length === 0
                    ? "Tap Add to create the first record."
                    : "Try another name or filter."}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                style={s.card}
                onPress={() => startEditing(item)}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${item.name}`}
              >
                {item.image_url ? (
                  <Image
                    source={{ uri: item.image_url }}
                    style={s.thumbnail}
                    resizeMode="contain"
                  />
                ) : (
                  <View style={[s.thumbnail, s.thumbnailEmpty]}>
                    <Ionicons name="image-outline" size={24} color={C.muted} />
                  </View>
                )}
                <View style={s.flex}>
                  <Text style={s.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={s.subtitle} numberOfLines={1}>
                    {requirementLabel(item)}
                  </Text>
                  <View style={s.metaRow}>
                    <View style={[s.badge, item.is_active && s.badgeActive]}>
                      <Text
                        style={[
                          s.badgeText,
                          item.is_active && s.badgeTextActive,
                        ]}
                      >
                        {item.is_active ? "Active" : "Inactive"}
                      </Text>
                    </View>
                    <Text style={s.meta} numberOfLines={1}>
                      {
                        CRITERIA.find(
                          (o) => o.value === (item.criterion_type ?? "manual"),
                        )?.label
                      }
                      , {item.ownership_count} owner(s)
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={s.iconButton}
                  onPress={() => setSheet({ kind: "menu", badge: item })}
                  accessibilityRole="button"
                  accessibilityLabel={`More actions for ${item.name}`}
                >
                  <Ionicons
                    name="ellipsis-horizontal"
                    size={22}
                    color={C.textSoft}
                  />
                </TouchableOpacity>
              </TouchableOpacity>
            )}
          />
        </View>
      </SafeAreaView>

      {showForm && (
        <SafeAreaView style={s.overlayFill} edges={["top", "left", "right"]}>
          <Header
            title={editingId ? "Edit Badge" : "Add Badge"}
            onBack={requestCloseForm}
            icon="close"
          />
          <KeyboardAvoidingView
            style={s.screen}
            behavior={Platform.OS === "ios" ? "padding" : "height"}
          >
            <ScrollView
              ref={formScroll}
              contentContainerStyle={s.formContent}
              keyboardShouldPersistTaps="handled"
            >
              <Section title="Basics">
                <Field
                  label="Badge Name *"
                  value={form.name}
                  onChange={(v) => updateField("name", v)}
                  error={errors.name}
                />
                <Field
                  label="Description"
                  value={form.description}
                  onChange={(v) => updateField("description", v)}
                  multiline
                />
                <Field
                  label="Requirement Description"
                  value={form.requirement_description}
                  onChange={(v) => updateField("requirement_description", v)}
                  multiline
                />
              </Section>

              <Section title="Image">
                {currentImage ? (
                  <Image
                    source={{ uri: currentImage }}
                    style={s.preview}
                    resizeMode="contain"
                  />
                ) : null}
                <TouchableOpacity style={s.outlineButton} onPress={pickImage}>
                  <Ionicons name="image-outline" size={18} color={C.teal} />
                  <Text style={s.outlineButtonText}>
                    {currentImage ? "Change Image" : "Select Image"}
                  </Text>
                </TouchableOpacity>
                {currentImage ? (
                  <TouchableOpacity
                    style={s.removeButton}
                    onPress={() => {
                      setPicked(null);
                      updateField("image_url", "");
                    }}
                  >
                    <Ionicons name="trash-outline" size={17} color={C.red} />
                    <Text style={s.removeText}>Remove Image</Text>
                  </TouchableOpacity>
                ) : null}
              </Section>

              <Section title="Unlock Criterion">
                <Chips
                  options={CRITERIA}
                  selected={form.criterion_type}
                  onSelect={(type) => {
                    if (type === form.criterion_type) return;
                    setForm((previous) => ({
                      ...previous,
                      criterion_type: type,
                      criterion_species_id: "",
                      criterion_mission_id: "",
                      criterion_value: "",
                    }));
                    setErrors((previous) => ({ name: previous.name }));
                  }}
                />
                {form.criterion_type === "species" && (
                  <SelectField
                    label="Species *"
                    value={
                      form.criterion_species_id &&
                      speciesName(form.criterion_species_id)
                    }
                    onPress={() => openPicker("species")}
                    error={errors.criterion_species_id}
                  />
                )}
                {form.criterion_type === "mission" && (
                  <SelectField
                    label="Mission *"
                    value={
                      form.criterion_mission_id &&
                      missionName(form.criterion_mission_id)
                    }
                    onPress={() => openPicker("mission")}
                    error={errors.criterion_mission_id}
                  />
                )}
                {form.criterion_type in COUNT_LABELS && (
                  <Field
                    label={COUNT_LABELS[form.criterion_type]}
                    value={form.criterion_value}
                    onChange={(v) => updateField("criterion_value", v)}
                    error={errors.criterion_value}
                    numeric
                  />
                )}
                {form.criterion_type === "manual" && (
                  <Text style={s.muted}>
                    Not awarded automatically. Staff grant it manually.
                  </Text>
                )}
              </Section>

              <Section title="Visibility">
                <View style={s.row}>
                  <View style={s.flex}>
                    <Text style={s.label}>Active Badge</Text>
                    <Text style={s.muted}>
                      Turn off to mark this badge inactive.
                    </Text>
                  </View>
                  <Switch
                    value={form.is_active}
                    onValueChange={(v) => updateField("is_active", v)}
                    trackColor={{ true: C.teal }}
                  />
                </View>
              </Section>
            </ScrollView>

            <View
              style={[s.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}
            >
              {Object.values(errors).some(Boolean) && (
                <Text style={s.footerError}>Fix the highlighted fields.</Text>
              )}
              <View style={s.footerButtons}>
                <TouchableOpacity
                  style={s.secondary}
                  onPress={requestCloseForm}
                  disabled={saving}
                >
                  <Text style={s.secondaryText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.primary, s.flex, saving && s.disabled]}
                  onPress={handleSave}
                  disabled={saving}
                >
                  <Text style={s.buttonText}>
                    {saving ? "Saving..." : "Save Badge"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      )}

      {picker && (
        <KeyboardAvoidingView style={[s.overlayFill, s.dim]} behavior="padding">
          <Pressable
            style={s.flex}
            onPress={() => setPicker(null)}
            accessibilityLabel="Close"
          />
          <View
            style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
          >
            <Text style={s.sheetTitle}>Select {picker}</Text>
            <TextInput
              style={s.input}
              value={pickerQuery}
              onChangeText={setPickerQuery}
              placeholder={`Search ${picker}`}
              placeholderTextColor={C.muted}
              autoCorrect={false}
            />
            <FlatList
              style={s.results}
              data={pickerOptions}
              keyExtractor={(o) => o.id}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text style={s.muted}>No matches found.</Text>
              }
              renderItem={({ item }) => (
                <MenuItem
                  icon={
                    item.id === form[pickerField]
                      ? "checkmark-circle"
                      : "ellipse-outline"
                  }
                  label={item.label}
                  onPress={() => {
                    updateField(pickerField, item.id);
                    setPicker(null);
                  }}
                />
              )}
            />
            <TouchableOpacity
              style={[s.secondary, s.spaced]}
              onPress={() => setPicker(null)}
            >
              <Text style={s.secondaryText}>Close</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}

      {sheet && (
        <KeyboardAvoidingView style={[s.overlayFill, s.dim]} behavior="padding">
          <Pressable
            style={s.flex}
            onPress={closeSheet}
            accessibilityLabel="Close"
          />
          <View
            style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
          >
            <Text style={s.sheetTitle} numberOfLines={1}>
              {sheet.kind === "grant"
                ? "Grant "
                : sheet.kind === "owners"
                  ? "Owners of "
                  : ""}
              {sheet.badge.name}
            </Text>

            {sheet.kind === "menu" && (
              <>
                <MenuItem
                  icon="create-outline"
                  label="Edit details"
                  onPress={() => {
                    setSheet(null);
                    startEditing(sheet.badge);
                  }}
                />
                <MenuItem
                  icon="gift-outline"
                  label="Grant to visitor"
                  onPress={() => openGrant(sheet.badge)}
                />
                <MenuItem
                  icon="people-outline"
                  label="View owners"
                  onPress={() => openOwners(sheet.badge)}
                />
                <MenuItem
                  icon={
                    sheet.badge.is_active
                      ? "pause-circle-outline"
                      : "play-circle-outline"
                  }
                  label={sheet.badge.is_active ? "Deactivate" : "Activate"}
                  destructive={sheet.badge.is_active}
                  onPress={() => confirmToggle(sheet.badge)}
                />
              </>
            )}

            {sheet.kind === "grant" && (
              <>
                <TextInput
                  style={s.input}
                  value={visitor ? visitor.username : visitorQuery}
                  onChangeText={(v) => {
                    setVisitor(null);
                    setVisitorQuery(v);
                  }}
                  placeholder="Search by username"
                  placeholderTextColor={C.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {!visitor && (
                  <ScrollView
                    style={s.results}
                    keyboardShouldPersistTaps="handled"
                  >
                    {searching ? (
                      <ActivityIndicator color={C.teal} />
                    ) : visitors.length === 0 ? (
                      <Text style={s.muted}>
                        {visitorQuery.trim().length < 2
                          ? "Type at least 2 characters."
                          : "No visitors found."}
                      </Text>
                    ) : (
                      visitors.map((v) => (
                        <MenuItem
                          key={v.user_id}
                          icon="person-outline"
                          label={v.username}
                          onPress={() => setVisitor(v)}
                        />
                      ))
                    )}
                  </ScrollView>
                )}
                <TouchableOpacity
                  style={[
                    s.primary,
                    s.spaced,
                    (!visitor || granting) && s.disabled,
                  ]}
                  onPress={() => confirmGrant(sheet.badge)}
                  disabled={!visitor || granting}
                >
                  <Text style={s.buttonText}>
                    {granting ? "Granting..." : "Grant Badge"}
                  </Text>
                </TouchableOpacity>
              </>
            )}

            {sheet.kind === "owners" &&
              (loadingOwners ? (
                <ActivityIndicator color={C.teal} />
              ) : (
                <FlatList
                  style={s.results}
                  data={owners}
                  keyExtractor={(o) => o.user_id}
                  ListEmptyComponent={
                    <Text style={s.muted}>No visitors own this badge yet.</Text>
                  }
                  renderItem={({ item }) => (
                    <View style={s.owner}>
                      <Text style={s.name}>
                        {item.display_name || "Unnamed Visitor"}
                      </Text>
                      <Text style={s.muted}>
                        Source: {item.source || "Unknown"}
                        {"\n"}
                        Awarded by: {item.awarded_by || "Automatic"}
                        {"\n"}
                        Earned: {new Date(item.earned_at).toLocaleDateString()}
                      </Text>
                    </View>
                  )}
                />
              ))}

            <TouchableOpacity
              style={[s.secondary, s.spaced]}
              onPress={closeSheet}
            >
              <Text style={s.secondaryText}>Close</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

function Header({
  title,
  onBack,
  icon = "chevron-back",
  children,
}: {
  title: string;
  onBack: () => void;
  icon?: "chevron-back" | "close";
  children?: ReactNode;
}) {
  return (
    <View style={s.header}>
      <TouchableOpacity
        style={s.iconButton}
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel={icon === "close" ? "Close" : "Go back"}
      >
        <Ionicons name={icon} size={24} color={C.text} />
      </TouchableOpacity>
      <Text style={s.headerTitle} numberOfLines={1}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Segmented<T extends string>({
  options,
  selected,
  onSelect,
}: {
  options: T[];
  selected: T;
  onSelect: (value: T) => void;
}) {
  return (
    <View style={s.segmented}>
      {options.map((option) => {
        const active = option === selected;
        return (
          <TouchableOpacity
            key={option}
            style={[s.segment, active && s.segmentActive]}
            onPress={() => onSelect(option)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <Text style={[s.segmentText, active && s.segmentTextActive]}>
              {option}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function Chips({
  options,
  selected,
  onSelect,
  wrap = true,
}: {
  options: { label: string; value: string }[];
  selected: string;
  onSelect: (value: string) => void;
  wrap?: boolean;
}) {
  return (
    <View style={[s.chipRow, !wrap && { flexWrap: "nowrap", marginBottom: 0 }]}>
      {options.map((option) => {
        const active = option.value === selected;
        return (
          <TouchableOpacity
            key={option.value}
            style={[s.chip, active && s.chipSelected]}
            onPress={() => onSelect(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <Text style={[s.chipText, active && s.chipTextSelected]}>
              {option.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function SelectField({
  label,
  value,
  onPress,
  error,
}: {
  label: string;
  value: string;
  onPress: () => void;
  error?: string;
}) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TouchableOpacity
        style={[s.input, s.row, error ? s.inputError : null]}
        onPress={onPress}
        accessibilityRole="button"
      >
        <Text style={[s.flex, { color: value ? C.text : C.muted }]}>
          {value || "Select"}
        </Text>
        <Ionicons name="chevron-down" size={18} color={C.teal} />
      </TouchableOpacity>
      {error && <Text style={s.errorText}>{error}</Text>}
    </View>
  );
}

function MenuItem({
  icon,
  label,
  destructive = false,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  destructive?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={s.menuItem}
      onPress={onPress}
      accessibilityRole="button"
    >
      <Ionicons name={icon} size={22} color={destructive ? C.red : C.teal} />
      <Text style={[s.menuItemText, destructive && { color: C.red }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function Field({
  label,
  value,
  onChange,
  multiline = false,
  numeric = false,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  numeric?: boolean;
  error?: string;
}) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        style={[s.input, multiline && s.multiline, error ? s.inputError : null]}
        value={value}
        onChangeText={onChange}
        multiline={multiline}
        keyboardType={numeric ? "numeric" : "default"}
        textAlignVertical={multiline ? "top" : "center"}
        placeholder={`Enter ${label.replace(" *", "").toLowerCase()}`}
        placeholderTextColor={C.muted}
      />
      {error && <Text style={s.errorText}>{error}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  // ==========================================
  // BASE LAYOUT
  // ==========================================
  safe: { flex: 1, backgroundColor: C.white },
  screen: { flex: 1, backgroundColor: C.bg },
  flex: { flex: 1 },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
    padding: 25,
    backgroundColor: C.bg,
  },
  muted: { color: C.muted, fontSize: 12, lineHeight: 18 },

  // ==========================================
  // HEADER & NAVIGATION
  // ==========================================
  header: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    backgroundColor: C.white,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "800",
    color: C.text,
    marginLeft: 4,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  addButton: {
    height: 38,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    marginRight: 8,
    borderRadius: 9,
    backgroundColor: C.teal,
  },
  buttonText: { color: C.white, fontWeight: "800" },

  // ==========================================
  // SEARCH & FILTERS
  // ==========================================
  toolbar: { padding: 16, paddingBottom: 8, gap: 10 },
  searchBox: {
    height: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 13,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
  },
  searchInput: { flex: 1, fontSize: 14, color: C.text, paddingVertical: 0 },
  segmented: {
    flexDirection: "row",
    padding: 3,
    borderRadius: 10,
    backgroundColor: C.border,
  },
  segment: {
    flex: 1,
    height: 34,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentActive: { backgroundColor: C.white },
  segmentText: { color: C.textSoft, fontSize: 12, fontWeight: "700" },
  segmentTextActive: { color: C.teal, fontWeight: "800" },

  // ==========================================
  // ANIMAL LIST
  // ==========================================
  list: { padding: 16, paddingTop: 8 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    paddingRight: 4,
    marginBottom: 10,
    backgroundColor: C.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
  },
  thumbnail: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: C.chip,
  },
  thumbnailEmpty: { alignItems: "center", justifyContent: "center" },
  name: { fontSize: 15, fontWeight: "800", color: C.text },
  subtitle: { fontSize: 12, color: C.muted, marginTop: 2 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 7 },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: C.amberPale,
  },
  badgeActive: { backgroundColor: C.greenPale },
  badgeText: { fontSize: 10, fontWeight: "800", color: C.amber },
  badgeTextActive: { color: C.green },
  meta: { flexShrink: 1, fontSize: 11, color: C.textSoft },
  empty: { alignItems: "center", paddingTop: 60, gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: C.text },

  // ==========================================
  // FORM OVERLAY & LAYOUT
  // ==========================================
  overlayFill: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: C.white,
  },
  dim: { backgroundColor: C.overlay },
  formContent: { padding: 16, paddingBottom: 30 },
  section: {
    backgroundColor: C.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: C.text,
    marginBottom: 14,
  },
  field: { marginBottom: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  spaced: { marginTop: 14 },

  // ==========================================
  // FORM FIELDS & VALIDATION
  // ==========================================
  label: { fontSize: 13, fontWeight: "700", color: C.text, marginBottom: 7 },
  input: {
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.white,
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: C.text,
  },
  inputError: { borderColor: C.red, backgroundColor: C.redPale },
  errorText: { color: C.red, fontSize: 12, marginTop: 5 },
  multiline: { height: 110 },

  // ==========================================
  // TAGS & CATEGORY SELECTION
  // ==========================================
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  chip: {
    minHeight: 38,
    justifyContent: "center",
    paddingHorizontal: 13,
    borderRadius: 19,
    backgroundColor: C.chip,
    borderWidth: 1,
    borderColor: C.border,
  },
  chipSelected: { backgroundColor: C.teal, borderColor: C.teal },
  chipText: { color: C.textSoft, fontSize: 12, fontWeight: "700" },
  chipTextSelected: { color: C.white },

  // ==========================================
  // IMAGE PREVIEW
  // ==========================================
  preview: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 10,
    marginBottom: 10,
    backgroundColor: C.chip,
  },

  // ==========================================
  // FORM ACTIONS
  // ==========================================
  outlineButton: {
    height: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.teal,
  },
  outlineButtonText: { color: C.teal, fontWeight: "800" },
  removeButton: {
    height: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 8,
  },
  removeText: { color: C.red, fontWeight: "800" },

  // ==========================================
  // FOOTER & SUBMISSION BUTTONS
  // ==========================================
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  footerError: { color: C.red, fontSize: 12, marginBottom: 8 },
  footerButtons: { flexDirection: "row", gap: 10 },
  primary: {
    height: 48,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    backgroundColor: C.teal,
  },
  secondary: {
    height: 48,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    backgroundColor: C.pale,
  },
  secondaryText: { color: C.teal, fontWeight: "800" },
  disabled: { opacity: 0.5 },

  // ==========================================
  // BOTTOM SHEET & MENU
  // ==========================================
  sheet: {
    maxHeight: "80%",
    backgroundColor: C.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 18,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: C.text,
    marginBottom: 8,
  },
  menuItem: {
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  menuItemText: { flex: 1, fontSize: 14, fontWeight: "700", color: C.text },

  // ==========================================
  // SEARCH RESULTS & OWNER INFORMATION
  // ==========================================
  results: { flexGrow: 0, flexShrink: 1, maxHeight: 260, marginTop: 8 },
  owner: {
    padding: 12,
    backgroundColor: C.bg,
    borderRadius: 10,
    marginBottom: 10,
  },
});
