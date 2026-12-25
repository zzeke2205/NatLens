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
const FOLDERS = { avatar: "avatars", frame: "frames" } as const;

type CosmeticType = keyof typeof FOLDERS;
type UnlockMethod =
  | "species"
  | "category"
  | "species_count"
  | "mission_count"
  | "redemption"
  | "admin";
type StatusFilter = "All" | "Active" | "Inactive";
type TypeFilter = "All" | "Avatar" | "Frame";

type Cosmetic = {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  cosmetic_type: CosmeticType;
  is_active: boolean;
  created_at: string;
  unlock_species_id: string | null;
  unlock_method: UnlockMethod;
  unlock_category_id: string | null;
  unlock_value: number | null;
  ownership_count: number;
};

type CosmeticForm = {
  name: string;
  description: string;
  image_url: string;
  cosmetic_type: CosmeticType;
  is_active: boolean;
  unlock_method: UnlockMethod;
  unlock_species_id: string;
  unlock_category_id: string;
  unlock_value: string;
};

type Owner = {
  user_id: string;
  display_name: string | null;
  obtained_from: string;
  obtained_at: string;
};
type SpeciesOption = { id: string; common_name: string; is_published: boolean };
type CategoryOption = { id: string; name: string };
type Visitor = { user_id: string; username: string };
type PickedImage = { uri: string; mimeType?: string };
type FormErrors = Partial<
  Record<
    "name" | "unlock_species_id" | "unlock_category_id" | "unlock_value",
    string
  >
>;
type Sheet = { kind: "menu" | "grant" | "owners"; cosmetic: Cosmetic };

const emptyForm: CosmeticForm = {
  name: "",
  description: "",
  image_url: "",
  cosmetic_type: "avatar",
  is_active: true,
  unlock_method: "admin",
  unlock_species_id: "",
  unlock_category_id: "",
  unlock_value: "",
};

const UNLOCK_METHODS: { label: string; value: UnlockMethod }[] = [
  { label: "Species", value: "species" },
  { label: "Category", value: "category" },
  { label: "Species Count", value: "species_count" },
  { label: "Mission Count", value: "mission_count" },
  { label: "Redemption", value: "redemption" },
  { label: "Admin", value: "admin" },
];

const getStoragePath = (url: string) => {
  const marker = `/${BUCKET}/`;
  const index = url.indexOf(marker);
  if (index === -1) return null;
  return decodeURIComponent(url.substring(index + marker.length).split("?")[0]);
};

export default function CosmeticManagementScreen() {
  const [loading, setLoading] = useState(true);
  const [isStaff, setIsStaff] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [cosmetics, setCosmetics] = useState<Cosmetic[]>([]);

  const [species, setSpecies] = useState<SpeciesOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [pickingSpecies, setPickingSpecies] = useState(false);
  const [speciesQuery, setSpeciesQuery] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("All");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CosmeticForm>(emptyForm);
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
        await Promise.all([loadCosmetics(), loadOptions()]);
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

  const loadCosmetics = async () => {
    const { data, error } = await supabase.rpc("staff_list_cosmetics");
    if (error) {
      Alert.alert("Error", error.message);
      return;
    }
    setCosmetics((data ?? []) as Cosmetic[]);
  };

  const loadOptions = async () => {
    const [speciesResult, categoriesResult] = await Promise.all([
      supabase
        .from("species")
        .select("id, common_name, is_published")
        .order("common_name"),
      supabase.from("species_categories").select("id, name").order("name"),
    ]);
    const error = speciesResult.error ?? categoriesResult.error;
    if (error) {
      Alert.alert("Error", error.message);
      return;
    }
    setSpecies(speciesResult.data ?? []);
    setCategories(categoriesResult.data ?? []);
  };

  const speciesName = (id: string | null) =>
    species.find((item) => item.id === id)?.common_name ?? "Unknown species";

  const unlockLabel = (c: Cosmetic) => {
    const label = UNLOCK_METHODS.find(
      (m) => m.value === c.unlock_method,
    )?.label;
    if (c.unlock_method === "species")
      return `${label}: ${speciesName(c.unlock_species_id)}`;
    if (c.unlock_method === "category") {
      const category = categories.find(
        (item) => item.id === c.unlock_category_id,
      );
      return `${label}: ${category?.name ?? "Unknown category"}`;
    }
    return c.unlock_value !== null ? `${label}: ${c.unlock_value}` : label;
  };

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([loadCosmetics(), loadOptions()]);
    setRefreshing(false);
  };

  const updateField = (field: keyof CosmeticForm, value: string | boolean) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  const takeSnapshot = (values: CosmeticForm, image: PickedImage | null) =>
    JSON.stringify([values, image?.uri ?? null]);

  const openForm = (values: CosmeticForm, id: string | null) => {
    setEditingId(id);
    setForm(values);
    setPicked(null);
    setErrors({});
    snapshot.current = takeSnapshot(values, null);
    setShowForm(true);
  };

  const startEditing = (c: Cosmetic) =>
    openForm(
      {
        name: c.name,
        description: c.description ?? "",
        image_url: c.image_url ?? "",
        cosmetic_type: c.cosmetic_type,
        is_active: c.is_active,
        unlock_method: c.unlock_method,
        unlock_species_id: c.unlock_species_id ?? "",
        unlock_category_id: c.unlock_category_id ?? "",
        unlock_value: c.unlock_value !== null ? String(c.unlock_value) : "",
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
        if (pickingSpecies) {
          setPickingSpecies(false);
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
    // Frames skip the crop editor so transparency is not flattened
    const isFrame = form.cosmetic_type === "frame";
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: !isFrame,
      aspect: [1, 1],
      quality: isFrame ? 1 : 0.8,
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
        .replace(/^-|-$/g, "") || "cosmetic";
    const path = `${FOLDERS[form.cosmetic_type]}/${slug}-${Date.now()}.${extension}`;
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
    const needsSpecies = form.unlock_method === "species";
    const needsCategory = form.unlock_method === "category";
    const needsValue =
      form.unlock_method === "species_count" ||
      form.unlock_method === "mission_count";
    const unlockValue = needsValue ? Number(form.unlock_value) : null;

    const next: FormErrors = {};
    if (!name) next.name = "Enter the cosmetic name.";
    if (needsSpecies && !form.unlock_species_id.trim()) {
      next.unlock_species_id = "Choose a species.";
    }
    if (needsCategory && !form.unlock_category_id.trim()) {
      next.unlock_category_id = "Choose a category.";
    }
    if (
      needsValue &&
      !(Number.isInteger(unlockValue) && Number(unlockValue) > 0)
    ) {
      next.unlock_value = "Enter a positive whole number.";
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

      const { error } = await supabase.rpc("staff_save_cosmetic", {
        p_cosmetic_id: editingId,
        p_name: name,
        p_description: form.description.trim() || null,
        p_image_url: imageUrl,
        p_cosmetic_type: form.cosmetic_type,
        p_is_active: form.is_active,
        p_unlock_method: form.unlock_method,
        p_unlock_species_id: needsSpecies
          ? form.unlock_species_id.trim()
          : null,
        p_unlock_category_id: needsCategory
          ? form.unlock_category_id.trim()
          : null,
        p_unlock_value: unlockValue,
      });
      if (error) throw error;

      // Delete the replaced image, unless another cosmetic still uses it
      const oldPath =
        oldUrl && oldUrl !== imageUrl ? getStoragePath(oldUrl) : null;
      const shared = cosmetics.some(
        (c) => c.id !== editingId && c.image_url === oldUrl,
      );
      if (oldPath && !shared) {
        const { error: removeError } = await supabase.storage
          .from(BUCKET)
          .remove([oldPath]);
        if (removeError)
          console.warn("Old image not deleted:", removeError.message);
      }

      Alert.alert(
        "Success",
        editingId ? "Cosmetic updated." : "New cosmetic added.",
      );
      closeForm();
      await loadCosmetics();
    } catch (error: any) {
      if (uploadedPath) {
        await supabase.storage.from(BUCKET).remove([uploadedPath]);
      }
      Alert.alert(
        "Save failed",
        error?.message ?? "Could not save the cosmetic.",
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (c: Cosmetic) => {
    const { error } = await supabase.rpc("staff_save_cosmetic", {
      p_cosmetic_id: c.id,
      p_name: c.name,
      p_description: c.description,
      p_image_url: c.image_url,
      p_cosmetic_type: c.cosmetic_type,
      p_is_active: !c.is_active,
      p_unlock_method: c.unlock_method,
      p_unlock_species_id: c.unlock_species_id,
      p_unlock_category_id: c.unlock_category_id,
      p_unlock_value: c.unlock_value,
    });
    if (error) {
      Alert.alert("Update failed", error.message);
      return;
    }
    await loadCosmetics();
  };

  const confirmToggle = (c: Cosmetic) => {
    const action = c.is_active ? "Deactivate" : "Activate";
    setSheet(null);
    Alert.alert(
      `${action} cosmetic?`,
      `${c.name} will be ${c.is_active ? "inactive" : "active"}.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: action, onPress: () => toggleActive(c) },
      ],
    );
  };

  const openGrant = (cosmetic: Cosmetic) => {
    setVisitorQuery("");
    setVisitor(null);
    setSheet({ kind: "grant", cosmetic });
  };

  const openOwners = async (cosmetic: Cosmetic) => {
    const request = ++ownersRequest.current;
    setOwners([]);
    setLoadingOwners(true);
    setSheet({ kind: "owners", cosmetic });

    const { data, error } = await supabase.rpc("staff_list_cosmetic_owners", {
      p_cosmetic_id: cosmetic.id,
    });
    if (request !== ownersRequest.current) return;
    setLoadingOwners(false);
    if (error) Alert.alert("Unable to load owners", error.message);
    else setOwners((data ?? []) as Owner[]);
  };

  const grant = async (c: Cosmetic, target: Visitor) => {
    setGranting(true);
    const { data, error } = await supabase.rpc("staff_grant_cosmetic", {
      p_user_id: target.user_id,
      p_cosmetic_id: c.id,
    });
    setGranting(false);

    if (error) {
      Alert.alert("Grant failed", error.message);
      return;
    }
    if (data === false) {
      Alert.alert(
        "Already owned",
        `${target.username} already owns this cosmetic.`,
      );
      return;
    }
    Alert.alert("Success", `${c.name} granted to ${target.username}.`);
    setSheet(null);
    await loadCosmetics();
  };

  const confirmGrant = (c: Cosmetic) => {
    if (!visitor) return;
    Alert.alert("Grant cosmetic?", `Give ${c.name} to ${visitor.username}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Grant", onPress: () => grant(c, visitor) },
    ]);
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  };

  const query = search.trim().toLowerCase();
  const visible = cosmetics.filter(
    (c) =>
      (statusFilter === "All" || c.is_active === (statusFilter === "Active")) &&
      (typeFilter === "All" || c.cosmetic_type === typeFilter.toLowerCase()) &&
      c.name.toLowerCase().includes(query),
  );
  const currentImage = picked?.uri || form.image_url;

  if (loading || !isStaff) {
    return (
      <SafeAreaView style={s.safe}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar style="dark" />
        <Header title="Cosmetic Management" onBack={goBack} />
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
                You do not have permission to access cosmetic management.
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
          <Header title="Cosmetic Management" onBack={goBack}>
            <TouchableOpacity
              style={s.addButton}
              onPress={() => openForm(emptyForm, null)}
              accessibilityRole="button"
              accessibilityLabel="Add new cosmetic"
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
                placeholder="Search cosmetic name"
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
            <Segmented
              options={["All", "Avatar", "Frame"] as TypeFilter[]}
              selected={typeFilter}
              onSelect={setTypeFilter}
            />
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
                  {cosmetics.length === 0 ? "No cosmetics yet" : "No matches"}
                </Text>
                <Text style={s.muted}>
                  {cosmetics.length === 0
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
                    {item.cosmetic_type === "avatar" ? "Avatar" : "Frame"},{" "}
                    {item.ownership_count} owner(s)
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
                      {unlockLabel(item)}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={s.iconButton}
                  onPress={() => setSheet({ kind: "menu", cosmetic: item })}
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
            title={editingId ? "Edit Cosmetic" : "Add Cosmetic"}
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
                  label="Cosmetic Name *"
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
                <Text style={s.label}>Cosmetic Type *</Text>
                <Chips
                  options={[
                    { label: "Avatar", value: "avatar" },
                    { label: "Frame", value: "frame" },
                  ]}
                  selected={form.cosmetic_type}
                  onSelect={(type) => {
                    if (type === form.cosmetic_type) return;
                    updateField("cosmetic_type", type);
                    setPicked(null); // crop and folder depend on the type
                  }}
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

              <Section title="Unlock Requirement">
                <Chips
                  options={UNLOCK_METHODS}
                  selected={form.unlock_method}
                  onSelect={(method) => {
                    if (method === form.unlock_method) return;
                    setForm((previous) => ({
                      ...previous,
                      unlock_method: method as UnlockMethod,
                      unlock_species_id: "",
                      unlock_category_id: "",
                      unlock_value: "",
                    }));
                    setErrors((previous) => ({ name: previous.name }));
                  }}
                />
                {form.unlock_method === "species" && (
                  <View style={s.field}>
                    <Text style={s.label}>Species *</Text>
                    <TouchableOpacity
                      style={[
                        s.input,
                        s.row,
                        errors.unlock_species_id ? s.inputError : null,
                      ]}
                      onPress={() => {
                        Keyboard.dismiss();
                        setSpeciesQuery("");
                        setPickingSpecies(true);
                      }}
                      accessibilityRole="button"
                    >
                      <Text
                        style={[
                          s.flex,
                          { color: form.unlock_species_id ? C.text : C.muted },
                        ]}
                      >
                        {form.unlock_species_id
                          ? speciesName(form.unlock_species_id)
                          : "Select species"}
                      </Text>
                      <Ionicons name="chevron-down" size={18} color={C.teal} />
                    </TouchableOpacity>
                    {errors.unlock_species_id && (
                      <Text style={s.errorText}>
                        {errors.unlock_species_id}
                      </Text>
                    )}
                  </View>
                )}
                {form.unlock_method === "category" && (
                  <View style={s.field}>
                    <Text style={s.label}>Category *</Text>
                    <Chips
                      options={categories.map((item) => ({
                        value: item.id,
                        label: item.name,
                      }))}
                      selected={form.unlock_category_id}
                      onSelect={(id) => updateField("unlock_category_id", id)}
                    />
                    {errors.unlock_category_id && (
                      <Text style={s.errorText}>
                        {errors.unlock_category_id}
                      </Text>
                    )}
                  </View>
                )}
                {(form.unlock_method === "species_count" ||
                  form.unlock_method === "mission_count") && (
                  <Field
                    label={
                      form.unlock_method === "species_count"
                        ? "Required Species Count *"
                        : "Required Mission Count *"
                    }
                    value={form.unlock_value}
                    onChange={(v) => updateField("unlock_value", v)}
                    error={errors.unlock_value}
                    numeric
                  />
                )}
                {form.unlock_method === "redemption" && (
                  <Text style={s.muted}>
                    Visitors obtain this cosmetic through redemption.
                  </Text>
                )}
                {form.unlock_method === "admin" && (
                  <Text style={s.muted}>
                    Staff grant this cosmetic manually.
                  </Text>
                )}
              </Section>

              <Section title="Visibility">
                <View style={s.row}>
                  <View style={s.flex}>
                    <Text style={s.label}>Active Cosmetic</Text>
                    <Text style={s.muted}>
                      Turn off to mark this cosmetic inactive.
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
                    {saving ? "Saving..." : "Save Cosmetic"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      )}

      {pickingSpecies && (
        <KeyboardAvoidingView style={[s.overlayFill, s.dim]} behavior="padding">
          <Pressable
            style={s.flex}
            onPress={() => setPickingSpecies(false)}
            accessibilityLabel="Close"
          />
          <View
            style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
          >
            <Text style={s.sheetTitle}>Select species</Text>
            <TextInput
              style={s.input}
              value={speciesQuery}
              onChangeText={setSpeciesQuery}
              placeholder="Search by common name"
              placeholderTextColor={C.muted}
              autoCorrect={false}
            />
            <FlatList
              style={s.results}
              data={species.filter((item) =>
                item.common_name
                  .toLowerCase()
                  .includes(speciesQuery.trim().toLowerCase()),
              )}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text style={s.muted}>No species found.</Text>
              }
              renderItem={({ item }) => (
                <MenuItem
                  icon={
                    item.id === form.unlock_species_id
                      ? "checkmark-circle"
                      : "paw-outline"
                  }
                  label={
                    item.is_published
                      ? item.common_name
                      : `${item.common_name} (Unpublished)`
                  }
                  onPress={() => {
                    updateField("unlock_species_id", item.id);
                    setPickingSpecies(false);
                  }}
                />
              )}
            />
            <TouchableOpacity
              style={[s.secondary, s.spaced]}
              onPress={() => setPickingSpecies(false)}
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
              {sheet.cosmetic.name}
            </Text>

            {sheet.kind === "menu" && (
              <>
                <MenuItem
                  icon="create-outline"
                  label="Edit details"
                  onPress={() => {
                    setSheet(null);
                    startEditing(sheet.cosmetic);
                  }}
                />
                <MenuItem
                  icon="gift-outline"
                  label="Grant to visitor"
                  onPress={() => openGrant(sheet.cosmetic)}
                />
                <MenuItem
                  icon="people-outline"
                  label="View owners"
                  onPress={() => openOwners(sheet.cosmetic)}
                />
                <MenuItem
                  icon={
                    sheet.cosmetic.is_active
                      ? "pause-circle-outline"
                      : "play-circle-outline"
                  }
                  label={sheet.cosmetic.is_active ? "Deactivate" : "Activate"}
                  destructive={sheet.cosmetic.is_active}
                  onPress={() => confirmToggle(sheet.cosmetic)}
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
                  onPress={() => confirmGrant(sheet.cosmetic)}
                  disabled={!visitor || granting}
                >
                  <Text style={s.buttonText}>
                    {granting ? "Granting..." : "Grant Cosmetic"}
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
                    <Text style={s.muted}>
                      No visitors own this cosmetic yet.
                    </Text>
                  }
                  renderItem={({ item }) => (
                    <View style={s.owner}>
                      <Text style={s.name}>
                        {item.display_name || "Unnamed Visitor"}
                      </Text>
                      <Text style={s.muted}>
                        Obtained from {item.obtained_from} on{" "}
                        {new Date(item.obtained_at).toLocaleDateString()}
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
}: {
  options: { label: string; value: string }[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  return (
    <View style={s.chipRow}>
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
