import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { router, Stack, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  useCallback,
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

// Must match the types handled by the complete_mission database function
const TYPE = {
  count: "collect_species_count",
  species: "collect_species",
  category: "collect_category_count",
};
const MISSION_TYPES = [
  { label: "Species Count", value: TYPE.count },
  { label: "Specific Species", value: TYPE.species },
  { label: "Category", value: TYPE.category },
];

type StatusFilter = "All" | "Active" | "Inactive";
type ScheduleFilter = "All" | "Upcoming" | "Ongoing" | "Ended";

type Mission = {
  id: string;
  title: string;
  description: string | null;
  mission_type: string;
  target_value: number;
  target_species_id: string | null;
  target_category_id: string | null;
  points_reward: number;
  token_reward: number;
  is_active: boolean;
  start_at: string | null;
  end_at: string | null;
};

type MissionForm = {
  title: string;
  description: string;
  mission_type: string;
  target_value: string;
  target_species_id: string;
  target_category_id: string;
  points_reward: string;
  token_reward: string;
  is_active: boolean;
  start_at: string; // full ISO string, or empty
  end_at: string;
};

type DateField = "start_at" | "end_at";
type FormErrors = Partial<Record<keyof MissionForm, string>>;
type SpeciesOption = { id: string; common_name: string; is_published: boolean };
type CategoryOption = { id: string; name: string };

const emptyForm: MissionForm = {
  title: "",
  description: "",
  mission_type: TYPE.count,
  target_value: "1",
  target_species_id: "",
  target_category_id: "",
  points_reward: "0",
  token_reward: "0",
  is_active: true,
  start_at: "",
  end_at: "",
};

const scheduleOf = (m: Mission): Exclude<ScheduleFilter, "All"> => {
  const now = Date.now();
  if (m.end_at && new Date(m.end_at).getTime() < now) return "Ended";
  if (m.start_at && new Date(m.start_at).getTime() > now) return "Upcoming";
  return "Ongoing";
};

const scheduleLabel = (m: Mission) => {
  const day = (value: string) => new Date(value).toLocaleDateString();
  if (m.start_at && m.end_at) return `${day(m.start_at)} to ${day(m.end_at)}`;
  if (m.start_at) return `Starts ${day(m.start_at)}`;
  if (m.end_at) return `Ends ${day(m.end_at)}`;
  return "No date limits";
};

export default function MissionManagementScreen() {
  const [loading, setLoading] = useState(true);
  const [isStaff, setIsStaff] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [species, setSpecies] = useState<SpeciesOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>("All");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<MissionForm>(emptyForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const snapshot = useRef("");
  const formScroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const [menu, setMenu] = useState<Mission | null>(null);
  const [pickingSpecies, setPickingSpecies] = useState(false);
  const [speciesQuery, setSpeciesQuery] = useState("");
  const [iosDate, setIosDate] = useState<DateField | null>(null);
  const insets = useSafeAreaInsets();

  const loadData = useCallback(async () => {
    try {
      const { data: staff, error: staffError } = await supabase.rpc("is_staff");
      if (staffError) throw staffError;
      setIsStaff(Boolean(staff));
      if (!staff) return;

      const [m, s, c] = await Promise.all([
        supabase
          .from("missions")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("species")
          .select("id, common_name, is_published")
          .order("common_name"),
        supabase.from("species_categories").select("id, name").order("name"),
      ]);
      const error = m.error ?? s.error ?? c.error;
      if (error) throw error;

      setMissions((m.data ?? []) as Mission[]);
      setSpecies(s.data ?? []);
      setCategories(c.data ?? []);
    } catch (error: any) {
      Alert.alert(
        "Unable to load missions",
        error?.message ?? "Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const speciesName = (id: string | null) =>
    species.find((item) => item.id === id)?.common_name ?? "Unknown species";

  const targetLabel = (m: Mission) => {
    if (m.mission_type === TYPE.species)
      return speciesName(m.target_species_id);
    if (m.mission_type === TYPE.category) {
      const name = categories.find((c) => c.id === m.target_category_id)?.name;
      return `${m.target_value} from ${name ?? "unknown category"}`;
    }
    if (m.mission_type === TYPE.count)
      return `Collect ${m.target_value} species`;
    return `${m.mission_type}: ${m.target_value}`;
  };

  const updateField = (field: keyof MissionForm, value: string | boolean) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  const openForm = (values: MissionForm, id: string | null) => {
    setEditingId(id);
    setForm(values);
    setErrors({});
    setIosDate(null);
    snapshot.current = JSON.stringify(values);
    setShowForm(true);
  };

  const startEditing = (m: Mission) =>
    openForm(
      {
        title: m.title,
        description: m.description ?? "",
        mission_type: m.mission_type,
        target_value: String(m.target_value),
        target_species_id: m.target_species_id ?? "",
        target_category_id: m.target_category_id ?? "",
        points_reward: String(m.points_reward),
        token_reward: String(m.token_reward),
        is_active: m.is_active,
        start_at: m.start_at ?? "",
        end_at: m.end_at ?? "",
      },
      m.id,
    );

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setErrors({});
    setIosDate(null);
  };

  const requestCloseForm = () => {
    if (saving) return;
    if (JSON.stringify(form) === snapshot.current) {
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
        if (pickingSpecies) setPickingSpecies(false);
        else if (menu) setMenu(null);
        else if (showForm) requestCloseForm();
        else return false;
        return true;
      },
    );
    return () => subscription.remove();
  });

  const pickDate = (field: DateField) => {
    Keyboard.dismiss();
    const current = form[field] ? new Date(form[field]) : new Date();

    if (Platform.OS === "ios") {
      if (!form[field]) updateField(field, current.toISOString());
      setIosDate(iosDate === field ? null : field);
      return;
    }

    // Android has no combined picker: choose the date, then the time
    DateTimePickerAndroid.open({
      value: current,
      mode: "date",
      onChange: (event, date) => {
        if (event.type !== "set" || !date) return;
        DateTimePickerAndroid.open({
          value: date,
          mode: "time",
          is24Hour: true,
          onChange: (timeEvent, time) => {
            if (timeEvent.type === "set" && time)
              updateField(field, time.toISOString());
          },
        });
      },
    });
  };

  const handleSave = async () => {
    const type = form.mission_type;
    const isSpecies = type === TYPE.species;
    const isCategory = type === TYPE.category;
    const target = isSpecies ? 1 : Number(form.target_value);
    const points = Number(form.points_reward);
    const tokens = Number(form.token_reward);

    const next: FormErrors = {};
    if (!form.title.trim()) next.title = "Enter the mission title.";
    if (!Number.isInteger(target) || target < 1)
      next.target_value = "Enter at least 1.";
    if (isSpecies && !form.target_species_id)
      next.target_species_id = "Choose a species.";
    if (isCategory && !form.target_category_id)
      next.target_category_id = "Choose a category.";
    if (!Number.isInteger(points) || points < 0)
      next.points_reward = "Enter 0 or more.";
    if (!Number.isInteger(tokens) || tokens < 0)
      next.token_reward = "Enter 0 or more.";
    if (
      form.start_at &&
      form.end_at &&
      new Date(form.end_at) < new Date(form.start_at)
    ) {
      next.end_at = "The end date cannot be earlier than the start date.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) {
      if (next.title) formScroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }

    setSaving(true);
    const payload = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      mission_type: type,
      target_value: target,
      target_species_id: isSpecies ? form.target_species_id : null,
      target_category_id: isCategory ? form.target_category_id : null,
      points_reward: points,
      token_reward: tokens,
      is_active: form.is_active,
      start_at: form.start_at || null,
      end_at: form.end_at || null,
    };
    const { error } = editingId
      ? await supabase.from("missions").update(payload).eq("id", editingId)
      : await supabase.from("missions").insert(payload);
    setSaving(false);

    if (error) {
      Alert.alert("Save failed", error.message);
      return;
    }
    Alert.alert("Success", editingId ? "Mission updated." : "Mission created.");
    closeForm();
    await loadData();
  };

  const confirmToggle = (m: Mission) => {
    const action = m.is_active ? "Deactivate" : "Activate";
    setMenu(null);
    Alert.alert(
      `${action} mission?`,
      m.is_active
        ? "This mission will no longer be available to visitors. Existing progress will be preserved."
        : "Visitors will be able to access this mission within its scheduled dates.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: action,
          onPress: async () => {
            const { error } = await supabase
              .from("missions")
              .update({ is_active: !m.is_active })
              .eq("id", m.id);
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
  const visible = missions.filter(
    (m) =>
      (statusFilter === "All" || m.is_active === (statusFilter === "Active")) &&
      (scheduleFilter === "All" || scheduleOf(m) === scheduleFilter) &&
      m.title.toLowerCase().includes(query),
  );

  const dateField = (field: DateField, label: string) => (
    <View>
      <SelectField
        label={label}
        value={form[field] ? new Date(form[field]).toLocaleString() : ""}
        onPress={() => pickDate(field)}
        error={errors[field]}
      />
      {Platform.OS === "ios" && iosDate === field && form[field] ? (
        <DateTimePicker
          value={new Date(form[field])}
          mode="datetime"
          display="inline"
          themeVariant="light"
          accentColor={C.teal}
          onChange={(_, date) => date && updateField(field, date.toISOString())}
        />
      ) : null}
      {form[field] ? (
        <TouchableOpacity
          style={s.removeButton}
          onPress={() => {
            updateField(field, "");
            setIosDate(null);
          }}
        >
          <Text style={s.removeText}>Clear {label.toLowerCase()}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );

  if (loading || !isStaff) {
    return (
      <SafeAreaView style={s.safe}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar style="dark" />
        <Header title="Mission Management" onBack={goBack} />
        <View style={s.center}>
          {loading ? (
            <ActivityIndicator size="large" color={C.teal} />
          ) : (
            <>
              <Ionicons name="lock-closed-outline" size={40} color={C.muted} />
              <Text style={s.emptyTitle}>Access Denied</Text>
              <Text style={s.muted}>
                You do not have permission to manage missions.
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
          <Header title="Mission Management" onBack={goBack}>
            <TouchableOpacity
              style={s.addButton}
              onPress={() => openForm(emptyForm, null)}
              accessibilityRole="button"
              accessibilityLabel="Add new mission"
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
                placeholder="Search mission title"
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
              options={
                ["All", "Upcoming", "Ongoing", "Ended"] as ScheduleFilter[]
              }
              selected={scheduleFilter}
              onSelect={setScheduleFilter}
            />
          </View>

          <FlatList
            data={visible}
            keyExtractor={(m) => m.id}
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
                <Ionicons name="flag-outline" size={40} color={C.muted} />
                <Text style={s.emptyTitle}>
                  {missions.length === 0 ? "No missions yet" : "No matches"}
                </Text>
                <Text style={s.muted}>
                  {missions.length === 0
                    ? "Tap Add to create the first mission."
                    : "Try another title or filter."}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                style={s.card}
                onPress={() => startEditing(item)}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${item.title}`}
              >
                <View style={[s.thumbnail, s.thumbnailEmpty]}>
                  <Ionicons name="flag-outline" size={24} color={C.teal} />
                </View>
                <View style={s.flex}>
                  <Text style={s.name} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={s.subtitle} numberOfLines={1}>
                    {targetLabel(item)}
                  </Text>
                  <Text style={s.subtitle}>
                    {item.points_reward} points, {item.token_reward} tokens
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
                      {scheduleLabel(item)}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={s.iconButton}
                  onPress={() => setMenu(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`More actions for ${item.title}`}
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
            title={editingId ? "Edit Mission" : "Add Mission"}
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
                  label="Mission Title *"
                  value={form.title}
                  onChange={(v) => updateField("title", v)}
                  error={errors.title}
                />
                <Field
                  label="Description"
                  value={form.description}
                  onChange={(v) => updateField("description", v)}
                  multiline
                />
              </Section>

              <Section title="Target">
                <Chips
                  options={MISSION_TYPES}
                  selected={form.mission_type}
                  onSelect={(type) => {
                    if (type === form.mission_type) return;
                    setForm((previous) => ({
                      ...previous,
                      mission_type: type,
                      target_value: "1",
                      target_species_id: "",
                      target_category_id: "",
                    }));
                    setErrors((previous) => ({ title: previous.title }));
                  }}
                />
                {form.mission_type === TYPE.species && (
                  <SelectField
                    label="Species *"
                    value={
                      form.target_species_id
                        ? speciesName(form.target_species_id)
                        : ""
                    }
                    onPress={() => {
                      Keyboard.dismiss();
                      setSpeciesQuery("");
                      setPickingSpecies(true);
                    }}
                    error={errors.target_species_id}
                  />
                )}
                {form.mission_type === TYPE.category && (
                  <View style={s.field}>
                    <Text style={s.label}>Category *</Text>
                    <Chips
                      options={categories.map((c) => ({
                        value: c.id,
                        label: c.name,
                      }))}
                      selected={form.target_category_id}
                      onSelect={(id) => updateField("target_category_id", id)}
                    />
                    {errors.target_category_id && (
                      <Text style={s.errorText}>
                        {errors.target_category_id}
                      </Text>
                    )}
                  </View>
                )}
                {form.mission_type !== TYPE.species && (
                  <Field
                    label="Species to Collect *"
                    value={form.target_value}
                    onChange={(v) =>
                      updateField("target_value", v.replace(/[^0-9]/g, ""))
                    }
                    error={errors.target_value}
                    numeric
                  />
                )}
              </Section>

              <Section title="Rewards">
                <Field
                  label="Points Reward"
                  value={form.points_reward}
                  onChange={(v) =>
                    updateField("points_reward", v.replace(/[^0-9]/g, ""))
                  }
                  error={errors.points_reward}
                  numeric
                />
                <Field
                  label="Token Reward"
                  value={form.token_reward}
                  onChange={(v) =>
                    updateField("token_reward", v.replace(/[^0-9]/g, ""))
                  }
                  error={errors.token_reward}
                  numeric
                />
              </Section>

              <Section title="Schedule">
                <Text style={[s.muted, s.field]}>
                  Optional. Times use this device's time zone.
                </Text>
                {dateField("start_at", "Start Date")}
                {dateField("end_at", "End Date")}
              </Section>

              <Section title="Visibility">
                <View style={s.row}>
                  <View style={s.flex}>
                    <Text style={s.label}>Active Mission</Text>
                    <Text style={s.muted}>
                      Visitors can access it within its scheduled dates.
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
                    {saving ? "Saving..." : "Save Mission"}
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
              data={species.filter((s) =>
                s.common_name
                  .toLowerCase()
                  .includes(speciesQuery.trim().toLowerCase()),
              )}
              keyExtractor={(s) => s.id}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text style={s.muted}>No species found.</Text>
              }
              renderItem={({ item }) => (
                <MenuItem
                  icon={
                    item.id === form.target_species_id
                      ? "checkmark-circle"
                      : "paw-outline"
                  }
                  label={
                    item.is_published
                      ? item.common_name
                      : `${item.common_name} (Unpublished)`
                  }
                  onPress={() => {
                    updateField("target_species_id", item.id);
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
              {menu.title}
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
