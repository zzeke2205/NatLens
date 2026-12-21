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

type CriterionType =
  | "species"
  | "species_count"
  | "category_count"
  | "mission"
  | "mission_count"
  | null;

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
  criterion_type: CriterionType;
  criterion_species_id: string;
  criterion_mission_id: string;
  criterion_value: string;
};

type BadgeOwner = {
  user_id: string;
  display_name: string | null;
  earned_at: string;
  source: string | null;
  awarded_by: string | null;
};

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

const criterionOptions: {
  label: string;
  value: CriterionType;
}[] = [
  { label: "Species", value: "species" },
  { label: "Species Count", value: "species_count" },
  { label: "Category Count", value: "category_count" },
  { label: "Mission", value: "mission" },
  { label: "Mission Count", value: "mission_count" },
  { label: "Manual", value: null },
];

export default function BadgeManagementScreen() {
  const [loading, setLoading] = useState(true);
  const [isStaff, setIsStaff] = useState(false);
  const [saving, setSaving] = useState(false);

  const [badges, setBadges] = useState<Badge[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<BadgeForm>(emptyForm);

  const [grantBadge, setGrantBadge] = useState<Badge | null>(null);
  const [visitorId, setVisitorId] = useState("");
  const [granting, setGranting] = useState(false);

  const [selectedOwners, setSelectedOwners] = useState<Badge | null>(null);
  const [owners, setOwners] = useState<BadgeOwner[]>([]);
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
    await loadBadges();
    setLoading(false);
  };

  const loadBadges = async () => {
    const { data, error } = await supabase.rpc("staff_list_badges");

    if (error) {
      Alert.alert("Error", error.message);
      return;
    }

    setBadges((data ?? []) as Badge[]);
  };

  const updateField = (
    field: keyof BadgeForm,
    value: string | boolean | CriterionType,
  ) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const startNewBadge = () => {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
  };

  const startEditing = (badge: Badge) => {
    setEditingId(badge.id);

    setForm({
      name: badge.name,
      description: badge.description ?? "",
      image_url: badge.image_url ?? "",
      requirement_description: badge.requirement_description ?? "",
      is_active: badge.is_active,
      criterion_type: badge.criterion_type,
      criterion_species_id: badge.criterion_species_id ?? "",
      criterion_mission_id: badge.criterion_mission_id ?? "",
      criterion_value:
        badge.criterion_value !== null ? String(badge.criterion_value) : "",
    });

    setShowForm(true);
  };

  const saveBadge = async () => {
    const name = form.name.trim();

    if (!name) {
      Alert.alert("Missing information", "Badge name is required.");
      return;
    }

    const needsSpecies = form.criterion_type === "species";
    const needsMission = form.criterion_type === "mission";
    const needsValue =
      form.criterion_type === "species_count" ||
      form.criterion_type === "category_count" ||
      form.criterion_type === "mission_count";

    if (needsSpecies && !form.criterion_species_id.trim()) {
      Alert.alert("Missing species ID", "Enter the species ID.");
      return;
    }

    if (needsMission && !form.criterion_mission_id.trim()) {
      Alert.alert("Missing mission ID", "Enter the mission ID.");
      return;
    }

    const criterionValue = needsValue ? Number(form.criterion_value) : null;

    if (
      needsValue &&
      (form.criterion_value.trim() === "" ||
        !Number.isInteger(criterionValue) ||
        criterionValue === null ||
        criterionValue <= 0)
    ) {
      Alert.alert(
        "Invalid requirement",
        "Enter a positive whole number for the badge requirement.",
      );
      return;
    }

    setSaving(true);

    const { error } = await supabase.rpc("staff_save_badge", {
      p_badge_id: editingId,
      p_name: name,
      p_description: form.description.trim() || null,
      p_image_url: form.image_url.trim() || null,
      p_requirement_description: form.requirement_description.trim() || null,
      p_is_active: form.is_active,
      p_criterion_type: form.criterion_type,
      p_criterion_species_id: needsSpecies
        ? form.criterion_species_id.trim()
        : null,
      p_criterion_category_id: null,
      p_criterion_mission_id: needsMission
        ? form.criterion_mission_id.trim()
        : null,
      p_criterion_value: criterionValue,
    });

    setSaving(false);

    if (error) {
      Alert.alert("Save failed", error.message);
      return;
    }

    Alert.alert(
      "Success",
      editingId ? "Badge information updated." : "New badge added.",
    );

    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);

    await loadBadges();
  };

  const toggleActive = async (badge: Badge) => {
    const { error } = await supabase.rpc("staff_save_badge", {
      p_badge_id: badge.id,
      p_name: badge.name,
      p_description: badge.description,
      p_image_url: badge.image_url,
      p_requirement_description: badge.requirement_description,
      p_is_active: !badge.is_active,
      p_criterion_type: badge.criterion_type,
      p_criterion_species_id: badge.criterion_species_id,
      p_criterion_category_id: badge.criterion_category_id,
      p_criterion_mission_id: badge.criterion_mission_id,
      p_criterion_value: badge.criterion_value,
    });

    if (error) {
      Alert.alert("Update failed", error.message);
      return;
    }

    await loadBadges();
  };

  const openGrantForm = (badge: Badge) => {
    setGrantBadge(badge);
    setVisitorId("");
  };

  const submitGrant = async () => {
    if (!grantBadge) return;

    const userId = visitorId.trim();

    if (!userId) {
      Alert.alert("Missing information", "Enter the visitor's user ID.");
      return;
    }

    setGranting(true);

    const { data, error } = await supabase.rpc("staff_grant_badge", {
      p_user_id: userId,
      p_badge_id: grantBadge.id,
    });

    setGranting(false);

    if (error) {
      Alert.alert("Grant failed", error.message);
      return;
    }

    if (data === false) {
      Alert.alert("Already owned", "This visitor already owns this badge.");
      return;
    }

    Alert.alert("Success", "Badge granted to visitor.");
    setGrantBadge(null);
    setVisitorId("");

    await loadBadges();
  };

  const openOwners = async (badge: Badge) => {
    setSelectedOwners(badge);
    setOwners([]);
    setLoadingOwners(true);

    const { data, error } = await supabase.rpc("staff_list_badge_owners", {
      p_badge_id: badge.id,
    });

    setLoadingOwners(false);

    if (error) {
      Alert.alert("Unable to load owners", error.message);
      return;
    }

    setOwners((data ?? []) as BadgeOwner[]);
  };

  const getCriterionLabel = (badge: Badge) => {
    if (!badge.criterion_type) return "Manual";

    return badge.criterion_type.replace(/_/g, " ");
  };

  const getRequirementLabel = (badge: Badge) => {
    switch (badge.criterion_type) {
      case "species":
        return `Species ID: ${badge.criterion_species_id}`;

      case "species_count":
        return `${badge.criterion_value} different species`;

      case "category_count":
        return `${badge.criterion_value} different categories`;

      case "mission":
        return `Mission ID: ${badge.criterion_mission_id}`;

      case "mission_count":
        return `${badge.criterion_value} different missions`;

      default:
        return "Manually awarded by staff";
    }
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
          You do not have permission to access badge management.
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
        <Text style={styles.title}>Badge Management</Text>
        <Text style={styles.muted}>
          Create badges, configure achievement requirements and manage visitor
          awards.
        </Text>

        <TouchableOpacity style={styles.primaryButton} onPress={startNewBadge}>
          <Text style={styles.buttonText}>+ Add New Badge</Text>
        </TouchableOpacity>

        {showForm && (
          <View style={styles.formCard}>
            <Text style={styles.sectionTitle}>
              {editingId ? "Edit Badge" : "Add Badge"}
            </Text>

            <Field
              label="Badge Name *"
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

            <Field
              label="Requirement Description"
              value={form.requirement_description}
              onChange={(v) => updateField("requirement_description", v)}
              multiline
            />

            <Text style={styles.label}>Unlock Criterion *</Text>
            <View style={styles.optionGrid}>
              {criterionOptions.map((option) => (
                <OptionButton
                  key={option.label}
                  label={option.label}
                  selected={form.criterion_type === option.value}
                  onPress={() => {
                    updateField("criterion_type", option.value);
                    updateField("criterion_species_id", "");
                    updateField("criterion_mission_id", "");
                    updateField("criterion_value", "");
                  }}
                />
              ))}
            </View>

            {form.criterion_type === "species" && (
              <Field
                label="Species ID *"
                value={form.criterion_species_id}
                onChange={(v) => updateField("criterion_species_id", v)}
              />
            )}

            {form.criterion_type === "mission" && (
              <Field
                label="Mission ID *"
                value={form.criterion_mission_id}
                onChange={(v) => updateField("criterion_mission_id", v)}
              />
            )}

            {(form.criterion_type === "species_count" ||
              form.criterion_type === "category_count" ||
              form.criterion_type === "mission_count") && (
              <Field
                label={
                  form.criterion_type === "species_count"
                    ? "Required Different Species *"
                    : form.criterion_type === "category_count"
                      ? "Required Different Categories *"
                      : "Required Different Missions *"
                }
                value={form.criterion_value}
                onChange={(v) => updateField("criterion_value", v)}
                keyboardType="numeric"
              />
            )}

            {form.criterion_type === null && (
              <Text style={styles.helper}>
                This badge will not be awarded automatically. Staff must grant
                it manually to visitors.
              </Text>
            )}

            <View style={styles.switchRow}>
              <Text style={styles.label}>Active Badge</Text>
              <Switch
                value={form.is_active}
                onValueChange={(v) => updateField("is_active", v)}
                trackColor={{ true: "#34857B" }}
              />
            </View>

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={saveBadge}
              disabled={saving}
            >
              <Text style={styles.buttonText}>
                {saving ? "Saving..." : "Save Badge"}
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

        {grantBadge && (
          <View style={styles.formCard}>
            <Text style={styles.sectionTitle}>Grant Badge</Text>
            <Text style={styles.muted}>Granting: {grantBadge.name}</Text>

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
                setGrantBadge(null);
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
              <Text style={styles.muted}>No visitors own this badge yet.</Text>
            ) : (
              owners.map((owner) => (
                <View key={owner.user_id} style={styles.ownerCard}>
                  <Text style={styles.recordName}>
                    {owner.display_name || "Unnamed Visitor"}
                  </Text>
                  <Text style={styles.detail}>User ID: {owner.user_id}</Text>
                  <Text style={styles.detail}>
                    Source: {owner.source || "Unknown"}
                  </Text>
                  <Text style={styles.detail}>
                    Awarded by: {owner.awarded_by || "Automatic"}
                  </Text>
                  <Text style={styles.detail}>
                    Earned: {new Date(owner.earned_at).toLocaleDateString()}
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

        <Text style={styles.sectionTitle}>Badge Records ({badges.length})</Text>

        {badges.map((badge) => (
          <View key={badge.id} style={styles.badgeCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.recordName}>{badge.name}</Text>

              <Text style={styles.muted}>
                {badge.description || "No description"}
              </Text>

              <Text style={styles.detail}>
                Criterion: {getCriterionLabel(badge)}
              </Text>

              <Text style={styles.detail}>
                Requirement: {getRequirementLabel(badge)}
              </Text>

              <Text style={styles.detail}>
                Owned by: {badge.ownership_count} visitor(s)
              </Text>

              <Text
                style={[
                  styles.status,
                  !badge.is_active && styles.inactiveStatus,
                ]}
              >
                {badge.is_active ? "Active" : "Inactive"}
              </Text>
            </View>

            <View style={styles.actions}>
              <TouchableOpacity
                style={styles.editButton}
                onPress={() => startEditing(badge)}
              >
                <Text style={styles.buttonText}>Edit</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => toggleActive(badge)}
              >
                <Text style={styles.cancelText}>
                  {badge.is_active ? "Deactivate" : "Activate"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.editButton}
                onPress={() => openGrantForm(badge)}
              >
                <Text style={styles.buttonText}>Grant</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => openOwners(badge)}
              >
                <Text style={styles.cancelText}>Owners</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {badges.length === 0 && (
          <Text style={styles.muted}>No badge records found.</Text>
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
  badgeCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E5EAE8",
    gap: 12,
  },
  recordName: {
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
