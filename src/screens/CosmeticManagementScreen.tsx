import { supabase } from "@/lib/supabase";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    SafeAreaView,
    ScrollView,
    StyleSheet,
    Switch,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";

type CosmeticType = "avatar" | "frame";

type UnlockMethod =
  | "species"
  | "category"
  | "species_count"
  | "mission_count"
  | "redemption"
  | "admin";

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

type CosmeticOwner = {
  user_id: string;
  display_name: string | null;
  obtained_from: string;
  source_id: string | null;
  obtained_at: string;
};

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

const unlockMethods: { label: string; value: UnlockMethod }[] = [
  { label: "Species", value: "species" },
  { label: "Category", value: "category" },
  { label: "Species Count", value: "species_count" },
  { label: "Mission Count", value: "mission_count" },
  { label: "Redemption", value: "redemption" },
  { label: "Admin", value: "admin" },
];

export default function CosmeticManagementScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isStaff, setIsStaff] = useState(false);

  const [cosmetics, setCosmetics] = useState<Cosmetic[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<CosmeticForm>(emptyForm);

  const [grantCosmetic, setGrantCosmetic] = useState<Cosmetic | null>(null);
  const [visitorId, setVisitorId] = useState("");
  const [granting, setGranting] = useState(false);

  const [selectedOwners, setSelectedOwners] = useState<Cosmetic | null>(null);
  const [owners, setOwners] = useState<CosmeticOwner[]>([]);
  const [loadingOwners, setLoadingOwners] = useState(false);

  useEffect(() => {
    checkStaffAccess();
  }, []);

  const checkStaffAccess = async () => {
    setLoading(true);

    const { data: staff, error } = await supabase.rpc("is_staff");

    if (error || !staff) {
      setIsStaff(false);
      setLoading(false);
      return;
    }

    setIsStaff(true);
    await loadCosmetics();
    setLoading(false);
  };

  const loadCosmetics = async () => {
    const { data, error } = await supabase.rpc("staff_list_cosmetics");

    if (error) {
      Alert.alert("Error", error.message);
      return;
    }

    setCosmetics((data ?? []) as Cosmetic[]);
  };

  const updateField = (field: keyof CosmeticForm, value: string | boolean) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const startNewCosmetic = () => {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
  };

  const startEditing = (cosmetic: Cosmetic) => {
    setEditingId(cosmetic.id);

    setForm({
      name: cosmetic.name,
      description: cosmetic.description ?? "",
      image_url: cosmetic.image_url ?? "",
      cosmetic_type: cosmetic.cosmetic_type,
      is_active: cosmetic.is_active,
      unlock_method: cosmetic.unlock_method,
      unlock_species_id: cosmetic.unlock_species_id ?? "",
      unlock_category_id: cosmetic.unlock_category_id ?? "",
      unlock_value:
        cosmetic.unlock_value !== null ? String(cosmetic.unlock_value) : "",
    });

    setShowForm(true);
  };

  const saveCosmetic = async () => {
    const name = form.name.trim();

    if (!name) {
      Alert.alert("Missing information", "Cosmetic name is required.");
      return;
    }

    const needsSpecies = form.unlock_method === "species";
    const needsCategory = form.unlock_method === "category";
    const needsValue =
      form.unlock_method === "species_count" ||
      form.unlock_method === "mission_count";

    if (needsSpecies && !form.unlock_species_id.trim()) {
      Alert.alert(
        "Missing species ID",
        "Enter the species ID for this unlock requirement.",
      );
      return;
    }

    if (needsCategory && !form.unlock_category_id.trim()) {
      Alert.alert(
        "Missing category ID",
        "Enter the category ID for this unlock requirement.",
      );
      return;
    }

    const unlockValue = needsValue ? Number(form.unlock_value) : null;

    if (
      needsValue &&
      (form.unlock_value.trim() === "" ||
        !Number.isInteger(unlockValue) ||
        unlockValue === null ||
        unlockValue <= 0)
    ) {
      Alert.alert(
        "Invalid requirement",
        "Enter a positive whole number for the unlock requirement.",
      );
      return;
    }

    setSaving(true);

    const { data, error } = await supabase.rpc("staff_save_cosmetic", {
      p_cosmetic_id: editingId,
      p_name: name,
      p_description: form.description.trim() || null,
      p_image_url: form.image_url.trim() || null,
      p_cosmetic_type: form.cosmetic_type,
      p_is_active: form.is_active,
      p_unlock_method: form.unlock_method,
      p_unlock_species_id: needsSpecies ? form.unlock_species_id.trim() : null,
      p_unlock_category_id: needsCategory
        ? form.unlock_category_id.trim()
        : null,
      p_unlock_value: unlockValue,
    });

    setSaving(false);

    if (error) {
      Alert.alert("Save failed", error.message);
      return;
    }

    Alert.alert(
      "Success",
      editingId ? "Cosmetic information updated." : "New cosmetic added.",
    );

    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);

    await loadCosmetics();
  };

  const toggleActive = async (cosmetic: Cosmetic) => {
    const { error } = await supabase.rpc("staff_save_cosmetic", {
      p_cosmetic_id: cosmetic.id,
      p_name: cosmetic.name,
      p_description: cosmetic.description,
      p_image_url: cosmetic.image_url,
      p_cosmetic_type: cosmetic.cosmetic_type,
      p_is_active: !cosmetic.is_active,
      p_unlock_method: cosmetic.unlock_method,
      p_unlock_species_id: cosmetic.unlock_species_id,
      p_unlock_category_id: cosmetic.unlock_category_id,
      p_unlock_value: cosmetic.unlock_value,
    });

    if (error) {
      Alert.alert("Update failed", error.message);
      return;
    }

    await loadCosmetics();
  };

  const openGrantForm = (cosmetic: Cosmetic) => {
    setGrantCosmetic(cosmetic);
    setVisitorId("");
  };

  const submitGrant = async () => {
    if (!grantCosmetic) return;

    const userId = visitorId.trim();

    if (!userId) {
      Alert.alert("Missing information", "Enter the visitor's user ID.");
      return;
    }

    setGranting(true);

    const { data, error } = await supabase.rpc("staff_grant_cosmetic", {
      p_user_id: userId,
      p_cosmetic_id: grantCosmetic.id,
    });

    setGranting(false);

    if (error) {
      Alert.alert("Grant failed", error.message);
      return;
    }

    if (data === false) {
      Alert.alert("Already owned", "This visitor already owns this cosmetic.");
      return;
    }

    Alert.alert("Success", "Cosmetic granted to visitor.");
    setGrantCosmetic(null);
    setVisitorId("");
    await loadCosmetics();
  };

  const openOwners = async (cosmetic: Cosmetic) => {
    setSelectedOwners(cosmetic);
    setOwners([]);
    setLoadingOwners(true);

    const { data, error } = await supabase.rpc("staff_list_cosmetic_owners", {
      p_cosmetic_id: cosmetic.id,
    });

    setLoadingOwners(false);

    if (error) {
      Alert.alert("Unable to load owners", error.message);
      return;
    }

    setOwners((data ?? []) as CosmeticOwner[]);
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#34857B" />
        <Text style={styles.muted}>Checking staff access...</Text>
      </View>
    );
  }

  if (!isStaff) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Access Denied</Text>
        <Text style={styles.muted}>
          You do not have permission to access cosmetic management.
        </Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Cosmetic Management</Text>
        <Text style={styles.muted}>
          Manage visitor avatars, frames, unlock requirements and ownership.
        </Text>

        <TouchableOpacity
          style={styles.primaryButton}
          onPress={startNewCosmetic}
        >
          <Text style={styles.buttonText}>+ Add New Cosmetic</Text>
        </TouchableOpacity>

        {showForm && (
          <View style={styles.formCard}>
            <Text style={styles.sectionTitle}>
              {editingId ? "Edit Cosmetic" : "Add Cosmetic"}
            </Text>

            <Field
              label="Cosmetic Name *"
              value={form.name}
              onChange={(v) => updateField("name", v)}
            />

            <Field
              label="Description"
              value={form.description}
              onChange={(v) => updateField("description", v)}
              multiline
            />

            <Field
              label="Image URL"
              value={form.image_url}
              onChange={(v) => updateField("image_url", v)}
            />

            <Text style={styles.label}>Cosmetic Type *</Text>
            <View style={styles.optionRow}>
              {(["avatar", "frame"] as CosmeticType[]).map((type) => (
                <OptionButton
                  key={type}
                  label={type === "avatar" ? "Avatar" : "Frame"}
                  selected={form.cosmetic_type === type}
                  onPress={() => updateField("cosmetic_type", type)}
                />
              ))}
            </View>

            <Text style={styles.label}>Unlock Method *</Text>
            <View style={styles.optionGrid}>
              {unlockMethods.map((method) => (
                <OptionButton
                  key={method.value}
                  label={method.label}
                  selected={form.unlock_method === method.value}
                  onPress={() => {
                    updateField("unlock_method", method.value);
                    updateField("unlock_species_id", "");
                    updateField("unlock_category_id", "");
                    updateField("unlock_value", "");
                  }}
                />
              ))}
            </View>

            {form.unlock_method === "species" && (
              <Field
                label="Species ID *"
                value={form.unlock_species_id}
                onChange={(v) => updateField("unlock_species_id", v)}
              />
            )}

            {form.unlock_method === "category" && (
              <Field
                label="Category ID *"
                value={form.unlock_category_id}
                onChange={(v) => updateField("unlock_category_id", v)}
              />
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
                keyboardType="numeric"
              />
            )}

            {(form.unlock_method === "redemption" ||
              form.unlock_method === "admin") && (
              <Text style={styles.helper}>
                {form.unlock_method === "redemption"
                  ? "This cosmetic is intended to be obtained through redemption."
                  : "This cosmetic is intended for manual staff grants."}
              </Text>
            )}

            <View style={styles.switchRow}>
              <Text style={styles.label}>Active Cosmetic</Text>
              <Switch
                value={form.is_active}
                onValueChange={(v) => updateField("is_active", v)}
                trackColor={{ true: "#34857B" }}
              />
            </View>

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={saveCosmetic}
              disabled={saving}
            >
              <Text style={styles.buttonText}>
                {saving ? "Saving..." : "Save Cosmetic"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => {
                setShowForm(false);
                setEditingId(null);
                setForm(emptyForm);
              }}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}

        {grantCosmetic && (
          <View style={styles.formCard}>
            <Text style={styles.sectionTitle}>Grant Cosmetic</Text>
            <Text style={styles.muted}>Granting: {grantCosmetic.name}</Text>

            <Field
              label="Visitor User ID *"
              value={visitorId}
              onChange={setVisitorId}
            />

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={submitGrant}
              disabled={granting}
            >
              <Text style={styles.buttonText}>
                {granting ? "Granting..." : "Confirm Grant"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => {
                setGrantCosmetic(null);
                setVisitorId("");
              }}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}

        {selectedOwners && (
          <View style={styles.formCard}>
            <Text style={styles.sectionTitle}>
              Owners: {selectedOwners.name}
            </Text>

            {loadingOwners ? (
              <ActivityIndicator color="#34857B" />
            ) : owners.length === 0 ? (
              <Text style={styles.muted}>
                No visitors own this cosmetic yet.
              </Text>
            ) : (
              owners.map((owner) => (
                <View key={owner.user_id} style={styles.ownerCard}>
                  <Text style={styles.rewardName}>
                    {owner.display_name || "Unnamed Visitor"}
                  </Text>
                  <Text style={styles.detail}>User ID: {owner.user_id}</Text>
                  <Text style={styles.detail}>
                    Obtained from: {owner.obtained_from}
                  </Text>
                  <Text style={styles.detail}>
                    Obtained: {new Date(owner.obtained_at).toLocaleDateString()}
                  </Text>
                </View>
              ))
            )}

            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => {
                setSelectedOwners(null);
                setOwners([]);
              }}
            >
              <Text style={styles.cancelText}>Close</Text>
            </TouchableOpacity>
          </View>
        )}

        <Text style={styles.sectionTitle}>
          Cosmetic Records ({cosmetics.length})
        </Text>

        {cosmetics.map((cosmetic) => (
          <View key={cosmetic.id} style={styles.cosmeticCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rewardName}>{cosmetic.name}</Text>

              <Text style={styles.muted}>
                {cosmetic.description || "No description"}
              </Text>

              <Text style={styles.detail}>Type: {cosmetic.cosmetic_type}</Text>

              <Text style={styles.detail}>
                Unlock: {cosmetic.unlock_method.replace("_", " ")}
              </Text>

              {cosmetic.unlock_value !== null && (
                <Text style={styles.detail}>
                  Requirement: {cosmetic.unlock_value}
                </Text>
              )}

              <Text style={styles.detail}>
                Owned by: {cosmetic.ownership_count} visitor(s)
              </Text>

              <Text
                style={[
                  styles.status,
                  !cosmetic.is_active && styles.inactiveStatus,
                ]}
              >
                {cosmetic.is_active ? "Active" : "Inactive"}
              </Text>
            </View>

            <View style={styles.actions}>
              <TouchableOpacity
                style={styles.editButton}
                onPress={() => startEditing(cosmetic)}
              >
                <Text style={styles.buttonText}>Edit</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => toggleActive(cosmetic)}
              >
                <Text style={styles.cancelText}>
                  {cosmetic.is_active ? "Deactivate" : "Activate"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.editButton}
                onPress={() => openGrantForm(cosmetic)}
              >
                <Text style={styles.buttonText}>Grant</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => openOwners(cosmetic)}
              >
                <Text style={styles.cancelText}>Owners</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {cosmetics.length === 0 && (
          <Text style={styles.muted}>No cosmetic records found.</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Field({
  label,
  value,
  onChange,
  multiline = false,
  keyboardType = "default",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  keyboardType?: "default" | "numeric";
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.multiline]}
        value={value}
        onChangeText={onChange}
        multiline={multiline}
        keyboardType={keyboardType}
        textAlignVertical={multiline ? "top" : "center"}
        placeholder={`Enter ${label.replace(" *", "").toLowerCase()}`}
        autoCapitalize="none"
      />
    </View>
  );
}

function OptionButton({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.optionButton, selected && styles.selectedOption]}
      onPress={onPress}
    >
      <Text style={[styles.optionText, selected && styles.selectedOptionText]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F7F8",
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 25,
    backgroundColor: "#F5F7F8",
  },
  title: {
    fontSize: 26,
    fontWeight: "900",
    color: "#1C2B23",
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: "#1C2B23",
    marginTop: 24,
    marginBottom: 14,
  },
  muted: {
    color: "#8E9A94",
    fontSize: 13,
    lineHeight: 20,
  },
  primaryButton: {
    backgroundColor: "#34857B",
    padding: 15,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 20,
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  formCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    marginTop: 20,
  },
  field: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1C2B23",
    marginBottom: 7,
  },
  input: {
    borderWidth: 1,
    borderColor: "#E5EAE8",
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: "#1C2B23",
  },
  multiline: {
    height: 90,
  },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginVertical: 12,
  },
  cosmeticCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E5EAE8",
    gap: 12,
  },
  rewardName: {
    fontSize: 16,
    fontWeight: "800",
    color: "#1C2B23",
    marginBottom: 5,
  },
  detail: {
    fontSize: 13,
    color: "#52635B",
    marginTop: 5,
  },
  status: {
    fontSize: 12,
    color: "#34857B",
    fontWeight: "700",
    marginTop: 7,
  },
  inactiveStatus: {
    color: "#B7791F",
  },
  actions: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  editButton: {
    backgroundColor: "#34857B",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 9,
  },
  cancelButton: {
    backgroundColor: "#E9F1F0",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: "center",
  },
  cancelText: {
    color: "#34857B",
    fontWeight: "800",
  },
  optionRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 16,
  },
  optionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 16,
  },
  optionButton: {
    borderWidth: 1,
    borderColor: "#DCE5E1",
    backgroundColor: "#FFFFFF",
    borderRadius: 9,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  selectedOption: {
    backgroundColor: "#34857B",
    borderColor: "#34857B",
  },
  optionText: {
    color: "#52635B",
    fontSize: 12,
    fontWeight: "700",
  },
  selectedOptionText: {
    color: "#FFFFFF",
  },
  helper: {
    color: "#8E9A94",
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  ownerCard: {
    padding: 12,
    backgroundColor: "#F5F7F8",
    borderRadius: 10,
    marginBottom: 10,
  },
});
