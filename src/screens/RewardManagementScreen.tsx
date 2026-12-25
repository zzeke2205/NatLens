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
const LOW_STOCK = 10;

type StatusFilter = "All" | "Active" | "Inactive";
type TypeFilter = "Any type" | "Cosmetic" | "Other";
type StockFilter = "Any stock" | "In stock" | "Low" | "Out";

type Reward = {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  token_cost: number;
  stock_quantity: number;
  is_active: boolean;
  cosmetic_id: string | null;
};

type Cosmetic = {
  id: string;
  name: string;
  image_url: string | null;
  cosmetic_type: "avatar" | "frame";
  unlock_method: string;
};

type RewardForm = {
  name: string;
  description: string;
  image_url: string; // own image, for rewards without a cosmetic
  token_cost: string;
  stock_quantity: string;
  is_active: boolean;
  cosmetic_id: string;
};

type PickedImage = { uri: string; mimeType?: string };
type FormErrors = Partial<Record<keyof RewardForm, string>>;

const emptyForm: RewardForm = {
  name: "",
  description: "",
  image_url: "",
  token_cost: "",
  stock_quantity: "",
  is_active: true,
  cosmetic_id: "",
};

const stockOf = (quantity: number): Exclude<StockFilter, "Any stock"> =>
  quantity === 0 ? "Out" : quantity <= LOW_STOCK ? "Low" : "In stock";

// Only files under rewards/ belong to this page. Cosmetic images are never deleted here.
const ownImagePath = (url: string) => {
  const marker = `/${BUCKET}/`;
  const index = url.indexOf(marker);
  if (index === -1) return null;
  const path = decodeURIComponent(
    url.substring(index + marker.length).split("?")[0],
  );
  return path.startsWith("rewards/") ? path : null;
};

export default function RewardManagementScreen() {
  const [loading, setLoading] = useState(true);
  const [isStaff, setIsStaff] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [cosmetics, setCosmetics] = useState<Cosmetic[]>([]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("Any type");
  const [stockFilter, setStockFilter] = useState<StockFilter>("Any stock");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<RewardForm>(emptyForm);
  const [picked, setPicked] = useState<PickedImage | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const snapshot = useRef("");
  const formScroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const [menu, setMenu] = useState<Reward | null>(null);
  const [pickingCosmetic, setPickingCosmetic] = useState(false);
  const [cosmeticQuery, setCosmeticQuery] = useState("");
  const insets = useSafeAreaInsets();

  const loadData = async () => {
    const [r, c] = await Promise.all([
      supabase
        .from("rewards")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("cosmetics")
        .select("id, name, image_url, cosmetic_type, unlock_method")
        .order("name"),
    ]);
    const error = r.error ?? c.error;
    if (error) {
      Alert.alert("Error", error.message);
      return;
    }
    setRewards((r.data ?? []) as Reward[]);
    setCosmetics((c.data ?? []) as Cosmetic[]);
  };

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc("is_staff");
      if (!error && data) {
        setIsStaff(true);
        await loadData();
      }
      setLoading(false);
    })();
  }, []);

  const refresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const cosmeticOf = (id: string | null) => cosmetics.find((c) => c.id === id);
  const imageOf = (r: Reward) =>
    r.cosmetic_id
      ? (cosmeticOf(r.cosmetic_id)?.image_url ?? r.image_url)
      : r.image_url;

  const updateField = (field: keyof RewardForm, value: string | boolean) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  const takeSnapshot = (values: RewardForm, image: PickedImage | null) =>
    JSON.stringify([values, image?.uri ?? null]);

  const openForm = (values: RewardForm, id: string | null) => {
    setEditingId(id);
    setForm(values);
    setPicked(null);
    setErrors({});
    snapshot.current = takeSnapshot(values, null);
    setShowForm(true);
  };

  const startEditing = (r: Reward) =>
    openForm(
      {
        name: r.name,
        description: r.description ?? "",
        image_url: r.image_url ?? "",
        token_cost: String(r.token_cost),
        stock_quantity: String(r.stock_quantity),
        is_active: r.is_active,
        cosmetic_id: r.cosmetic_id ?? "",
      },
      r.id,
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

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (pickingCosmetic) setPickingCosmetic(false);
        else if (menu) setMenu(null);
        else if (showForm) requestCloseForm();
        else return false;
        return true;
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
    // Square crop, to match the image preview and list thumbnails
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      aspect: [1, 1],
      allowsEditing: true,
      quality: 0.8,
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
        .replace(/^-|-$/g, "") || "reward";
    const path = `rewards/${slug}-${Date.now()}.${extension}`;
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
    const cost = Number(form.token_cost);
    const stock = Number(form.stock_quantity);
    const isWhole = (text: string, value: number) =>
      text.trim() !== "" && Number.isInteger(value) && value >= 0;

    const next: FormErrors = {};
    if (!name) next.name = "Enter the reward name.";
    if (!isWhole(form.token_cost, cost))
      next.token_cost = "Enter a whole number of 0 or more.";
    if (!isWhole(form.stock_quantity, stock))
      next.stock_quantity = "Enter a whole number of 0 or more.";
    if (
      form.cosmetic_id &&
      rewards.some(
        (r) => r.cosmetic_id === form.cosmetic_id && r.id !== editingId,
      )
    ) {
      next.cosmetic_id = "This cosmetic already has a reward.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) {
      formScroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }

    setSaving(true);
    const oldUrl = rewards.find((r) => r.id === editingId)?.image_url ?? null;
    let uploadedPath: string | null = null;

    try {
      let imageUrl: string | null = form.image_url || null;
      if (form.cosmetic_id) {
        imageUrl = cosmeticOf(form.cosmetic_id)?.image_url ?? null;
      } else if (picked) {
        const uploaded = await uploadImage(picked, name);
        uploadedPath = uploaded.path;
        imageUrl = uploaded.url;
      }

      const payload = {
        name,
        description: form.description.trim() || null,
        image_url: imageUrl,
        token_cost: cost,
        stock_quantity: stock,
        is_active: form.is_active,
        cosmetic_id: form.cosmetic_id || null,
      };
      const { error } = editingId
        ? await supabase.from("rewards").update(payload).eq("id", editingId)
        : await supabase.from("rewards").insert(payload);
      if (error) throw error;

      const oldPath =
        oldUrl && oldUrl !== imageUrl ? ownImagePath(oldUrl) : null;
      if (
        oldPath &&
        !rewards.some((r) => r.id !== editingId && r.image_url === oldUrl)
      ) {
        const { error: removeError } = await supabase.storage
          .from(BUCKET)
          .remove([oldPath]);
        if (removeError)
          console.warn("Old image not deleted:", removeError.message);
      }

      Alert.alert(
        "Success",
        editingId ? "Reward updated." : "New reward added.",
      );
      closeForm();
      await loadData();
    } catch (error: any) {
      if (uploadedPath)
        await supabase.storage.from(BUCKET).remove([uploadedPath]);
      Alert.alert(
        "Save failed",
        error?.message ?? "Could not save the reward.",
      );
    } finally {
      setSaving(false);
    }
  };

  const confirmToggle = (r: Reward) => {
    const action = r.is_active ? "Deactivate" : "Activate";
    setMenu(null);
    Alert.alert(
      `${action} reward?`,
      `${r.name} will be ${r.is_active ? "inactive" : "active"}.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: action,
          onPress: async () => {
            const { error } = await supabase
              .from("rewards")
              .update({ is_active: !r.is_active })
              .eq("id", r.id);
            if (error) Alert.alert("Update failed", error.message);
            else await loadData();
          },
        },
      ],
    );
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  };

  const query = search.trim().toLowerCase();
  const visible = rewards.filter(
    (r) =>
      (statusFilter === "All" || r.is_active === (statusFilter === "Active")) &&
      (typeFilter === "Any type" ||
        Boolean(r.cosmetic_id) === (typeFilter === "Cosmetic")) &&
      (stockFilter === "Any stock" ||
        stockOf(r.stock_quantity) === stockFilter) &&
      r.name.toLowerCase().includes(query),
  );
  const linked = cosmeticOf(form.cosmetic_id);
  const currentImage = form.cosmetic_id
    ? linked?.image_url
    : picked?.uri || form.image_url;

  if (loading || !isStaff) {
    return (
      <SafeAreaView style={s.safe}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar style="dark" />
        <Header title="Reward Management" onBack={goBack} />
        <View style={s.center}>
          {loading ? (
            <ActivityIndicator size="large" color={C.teal} />
          ) : (
            <>
              <Ionicons name="lock-closed-outline" size={40} color={C.muted} />
              <Text style={s.emptyTitle}>Access Denied</Text>
              <Text style={s.muted}>
                You do not have permission to access reward management.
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
          <Header title="Reward Management" onBack={goBack}>
            <TouchableOpacity
              style={s.addButton}
              onPress={() => openForm(emptyForm, null)}
              accessibilityRole="button"
              accessibilityLabel="Add new reward"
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
                placeholder="Search reward name"
                placeholderTextColor={C.muted}
                autoCorrect={false}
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
              options={["Any type", "Cosmetic", "Other"] as TypeFilter[]}
              selected={typeFilter}
              onSelect={setTypeFilter}
            />
            <Segmented
              options={["Any stock", "In stock", "Low", "Out"] as StockFilter[]}
              selected={stockFilter}
              onSelect={setStockFilter}
            />
          </View>

          <FlatList
            data={visible}
            keyExtractor={(r) => r.id}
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
                <Ionicons name="gift-outline" size={40} color={C.muted} />
                <Text style={s.emptyTitle}>
                  {rewards.length === 0 ? "No rewards yet" : "No matches"}
                </Text>
                <Text style={s.muted}>
                  {rewards.length === 0
                    ? "Tap Add to create the first reward."
                    : "Try another name or filter."}
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const image = imageOf(item);
              const stock = stockOf(item.stock_quantity);
              return (
                <TouchableOpacity
                  style={s.card}
                  onPress={() => startEditing(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${item.name}`}
                >
                  {image ? (
                    <Image
                      source={{ uri: image }}
                      style={s.thumbnail}
                      resizeMode="contain"
                    />
                  ) : (
                    <View style={[s.thumbnail, s.thumbnailEmpty]}>
                      <Ionicons name="gift-outline" size={24} color={C.muted} />
                    </View>
                  )}
                  <View style={s.flex}>
                    <Text style={s.name} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={s.subtitle}>
                      {item.token_cost} tokens,{" "}
                      {item.cosmetic_id ? "Cosmetic" : "Other"}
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
                      <Text
                        style={[
                          s.meta,
                          stock !== "In stock" && {
                            color: stock === "Out" ? C.red : C.amber,
                            fontWeight: "800",
                          },
                        ]}
                      >
                        {stock === "Out"
                          ? "Out of stock"
                          : stock === "Low"
                            ? `Low stock: ${item.stock_quantity}`
                            : `Stock: ${item.stock_quantity}`}
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={s.iconButton}
                    onPress={() => setMenu(item)}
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
              );
            }}
          />
        </View>
      </SafeAreaView>

      {showForm && (
        <SafeAreaView style={s.overlayFill} edges={["top", "left", "right"]}>
          <Header
            title={editingId ? "Edit Reward" : "Add Reward"}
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
                <SelectField
                  label="Linked Cosmetic (Optional)"
                  value={
                    form.cosmetic_id ? (linked?.name ?? "Unknown cosmetic") : ""
                  }
                  onPress={() => {
                    Keyboard.dismiss();
                    setCosmeticQuery("");
                    setPickingCosmetic(true);
                  }}
                  error={errors.cosmetic_id}
                />
                <Field
                  label="Reward Name *"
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
              </Section>

              <Section title="Cost and Stock">
                <Field
                  label="Token Cost *"
                  value={form.token_cost}
                  onChange={(v) => updateField("token_cost", v)}
                  error={errors.token_cost}
                  numeric
                />
                <Field
                  label="Stock Quantity *"
                  value={form.stock_quantity}
                  onChange={(v) => updateField("stock_quantity", v)}
                  error={errors.stock_quantity}
                  numeric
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
                {form.cosmetic_id ? (
                  <Text style={s.muted}>
                    This image comes from the linked cosmetic. Change it in
                    Cosmetic Management.
                  </Text>
                ) : (
                  <>
                    <TouchableOpacity
                      style={s.outlineButton}
                      onPress={pickImage}
                    >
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
                        <Ionicons
                          name="trash-outline"
                          size={17}
                          color={C.red}
                        />
                        <Text style={s.removeText}>Remove Image</Text>
                      </TouchableOpacity>
                    ) : null}
                  </>
                )}
              </Section>

              <Section title="Visibility">
                <View style={s.row}>
                  <View style={s.flex}>
                    <Text style={s.label}>Active Reward</Text>
                    <Text style={s.muted}>
                      Turn off to mark this reward inactive.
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
                    {saving ? "Saving..." : "Save Reward"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      )}

      {pickingCosmetic && (
        <KeyboardAvoidingView style={[s.overlayFill, s.dim]} behavior="padding">
          <Pressable
            style={s.flex}
            onPress={() => setPickingCosmetic(false)}
            accessibilityLabel="Close"
          />
          <View
            style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
          >
            <Text style={s.sheetTitle}>Select cosmetic</Text>
            <TextInput
              style={s.input}
              value={cosmeticQuery}
              onChangeText={setCosmeticQuery}
              placeholder="Search cosmetic name"
              placeholderTextColor={C.muted}
              autoCorrect={false}
            />
            <MenuItem
              icon="close-circle-outline"
              label="No cosmetic (other reward)"
              onPress={() => {
                // Drop the old cosmetic image when unlinking
                if (form.cosmetic_id) updateField("image_url", "");
                updateField("cosmetic_id", "");
                setPickingCosmetic(false);
              }}
            />
            <FlatList
              style={s.results}
              data={cosmetics.filter(
                (c) =>
                  c.unlock_method === "redemption" &&
                  c.name
                    .toLowerCase()
                    .includes(cosmeticQuery.trim().toLowerCase()),
              )}
              keyExtractor={(c) => c.id}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text style={s.muted}>No redemption cosmetics found.</Text>
              }
              renderItem={({ item }) => {
                const taken = rewards.some(
                  (r) => r.cosmetic_id === item.id && r.id !== editingId,
                );
                return (
                  <MenuItem
                    icon={
                      item.id === form.cosmetic_id
                        ? "checkmark-circle"
                        : "ribbon-outline"
                    }
                    label={`${item.name} (${item.cosmetic_type})${taken ? ", already linked" : ""}`}
                    onPress={() => {
                      if (taken) {
                        Alert.alert(
                          "Already linked",
                          "This cosmetic already has a reward.",
                        );
                        return;
                      }
                      setPicked(null);
                      updateField("cosmetic_id", item.id);
                      updateField("name", item.name);
                      setPickingCosmetic(false);
                    }}
                  />
                );
              }}
            />
            <TouchableOpacity
              style={[s.secondary, s.spaced]}
              onPress={() => setPickingCosmetic(false)}
            >
              <Text style={s.secondaryText}>Close</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}

      {menu && (
        <View style={[s.overlayFill, s.dim]}>
          <Pressable
            style={s.flex}
            onPress={() => setMenu(null)}
            accessibilityLabel="Close menu"
          />
          <View
            style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
          >
            <Text style={s.sheetTitle} numberOfLines={1}>
              {menu.name}
            </Text>
            <MenuItem
              icon="create-outline"
              label="Edit details"
              onPress={() => {
                setMenu(null);
                startEditing(menu);
              }}
            />
            <MenuItem
              icon={
                menu.is_active ? "pause-circle-outline" : "play-circle-outline"
              }
              label={menu.is_active ? "Deactivate" : "Activate"}
              destructive={menu.is_active}
              onPress={() => confirmToggle(menu)}
            />
            <TouchableOpacity
              style={[s.secondary, s.spaced]}
              onPress={() => setMenu(null)}
            >
              <Text style={s.secondaryText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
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
  // TOOLBAR, SEARCH & FILTERS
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
  // ANIMAL LIST & CARDS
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
  spaced: { marginTop: 14 },

  // ==========================================
  // BOTTOM SHEET & ACTION MENU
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
