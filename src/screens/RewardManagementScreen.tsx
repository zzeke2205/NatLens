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

type Reward = {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  token_cost: number;
  stock_quantity: number;
  is_active: boolean;
  created_at: string;
  cosmetic_id: string | null;
};

type Cosmetic = {
  id: string;
  name: string;
  cosmetic_type: "avatar" | "frame";
  unlock_method: string;
};

type RewardForm = {
  name: string;
  description: string;
  image_url: string;
  token_cost: string;
  stock_quantity: string;
  is_active: boolean;
  cosmetic_id: string | null;
};

const emptyForm: RewardForm = {
  name: "",
  description: "",
  image_url: "",
  token_cost: "",
  stock_quantity: "",
  is_active: true,
  cosmetic_id: null,
};

export default function RewardManagementScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [cosmetics, setCosmetics] = useState<Cosmetic[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<RewardForm>(emptyForm);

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
    await loadRewards();
    await loadCosmetics();
    setLoading(false);
  };

  const loadRewards = async () => {
    const { data, error } = await supabase
      .from("rewards")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      Alert.alert("Error", error.message);
      return;
    }

    setRewards(data ?? []);
  };

  const loadCosmetics = async () => {
    const { data, error } = await supabase
      .from("cosmetics")
      .select("id, name, cosmetic_type, unlock_method")
      .eq("unlock_method", "redemption")
      .order("name");

    if (error) {
      Alert.alert("Error", error.message);
      return;
    }

    setCosmetics(data ?? []);
  };

  const updateField = (field: keyof RewardForm, value: string | boolean) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const startNewReward = () => {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
  };

  const startEditing = (reward: Reward) => {
    setEditingId(reward.id);

    setForm({
      name: reward.name,
      description: reward.description ?? "",
      image_url: reward.image_url ?? "",
      token_cost: String(reward.token_cost),
      stock_quantity: String(reward.stock_quantity),
      is_active: reward.is_active,
      cosmetic_id: reward.cosmetic_id ?? null,
    });

    setShowForm(true);
  };

  const saveReward = async () => {
    const name = form.name.trim();
    const tokenCost = Number(form.token_cost);
    const stockQuantity = Number(form.stock_quantity);

    if (!name) {
      Alert.alert("Missing information", "Reward name is required.");
      return;
    }

    if (
      form.token_cost.trim() === "" ||
      !Number.isInteger(tokenCost) ||
      tokenCost < 0
    ) {
      Alert.alert(
        "Invalid token cost",
        "Enter a valid non-negative whole number.",
      );
      return;
    }

    if (
      form.stock_quantity.trim() === "" ||
      !Number.isInteger(stockQuantity) ||
      stockQuantity < 0
    ) {
      Alert.alert(
        "Invalid stock quantity",
        "Enter a valid non-negative whole number.",
      );
      return;
    }

    if (form.cosmetic_id) {
      const { data: existingReward, error: duplicateError } = await supabase
        .from("rewards")
        .select("id")
        .eq("cosmetic_id", form.cosmetic_id)
        .maybeSingle();

      if (duplicateError) {
        Alert.alert("Error", duplicateError.message);
        return;
      }

      if (existingReward && existingReward.id !== editingId) {
        Alert.alert(
          "Duplicate Cosmetic",
          "This cosmetic already has a redemption reward.",
        );
        return;
      }
    }

    setSaving(true);

    const payload = {
      name,
      description: form.description.trim() || null,
      image_url: form.image_url.trim() || null,
      token_cost: tokenCost,
      stock_quantity: stockQuantity,
      is_active: form.is_active,
      cosmetic_id: form.cosmetic_id || null,
    };

    const result = editingId
      ? await supabase.from("rewards").update(payload).eq("id", editingId)
      : await supabase.from("rewards").insert(payload);

    setSaving(false);

    if (result.error) {
      Alert.alert("Save failed", result.error.message);
      return;
    }

    Alert.alert(
      "Success",
      editingId ? "Reward information updated." : "New reward added.",
    );

    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);

    await loadRewards();
  };

  const toggleActive = async (reward: Reward) => {
    const { error } = await supabase
      .from("rewards")
      .update({
        is_active: !reward.is_active,
      })
      .eq("id", reward.id);

    if (error) {
      Alert.alert("Update failed", error.message);
      return;
    }

    await loadRewards();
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
          You do not have permission to access reward management.
        </Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Reward Management</Text>
        <Text style={styles.muted}>
          Manage rewards available to NatLens visitors.
        </Text>

        <TouchableOpacity style={styles.primaryButton} onPress={startNewReward}>
          <Text style={styles.buttonText}>+ Add New Reward</Text>
        </TouchableOpacity>

        {showForm && (
          <View style={styles.formCard}>
            <Text style={styles.sectionTitle}>
              {editingId ? "Edit Reward" : "Add Reward"}
            </Text>

            <Field
              label="Reward Name *"
              value={form.name}
              onChange={(v) => updateField("name", v)}
            />

            {cosmetics.length > 0 && (
              <View style={styles.field}>
                <Text style={styles.label}>Linked Cosmetic (Optional)</Text>

                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => updateField("cosmetic_id", "")}
                >
                  <Text style={styles.cancelText}>No Cosmetic</Text>
                </TouchableOpacity>

                {cosmetics.map((cosmetic) => (
                  <TouchableOpacity
                    key={cosmetic.id}
                    style={[
                      styles.cancelButton,
                      form.cosmetic_id === cosmetic.id && {
                        backgroundColor: "#34857B",
                      },
                    ]}
                    onPress={() => {
                      setForm((prev) => ({
                        ...prev,
                        cosmetic_id: cosmetic.id,
                        name: cosmetic.name,
                      }));
                    }}
                  >
                    <Text
                      style={{
                        color:
                          form.cosmetic_id === cosmetic.id
                            ? "#FFFFFF"
                            : "#34857B",
                        fontWeight: "800",
                      }}
                    >
                      {cosmetic.name} ({cosmetic.cosmetic_type})
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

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
              label="Token Cost *"
              value={form.token_cost}
              onChange={(v) => updateField("token_cost", v)}
              keyboardType="numeric"
            />

            <Field
              label="Stock Quantity *"
              value={form.stock_quantity}
              onChange={(v) => updateField("stock_quantity", v)}
              keyboardType="numeric"
            />

            <View style={styles.switchRow}>
              <Text style={styles.label}>Active Reward</Text>
              <Switch
                value={form.is_active}
                onValueChange={(v) => updateField("is_active", v)}
                trackColor={{ true: "#34857B" }}
              />
            </View>

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={saveReward}
              disabled={saving}
            >
              <Text style={styles.buttonText}>
                {saving ? "Saving..." : "Save Reward"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => {
                setShowForm(false);
                setEditingId(null);
              }}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}

        <Text style={styles.sectionTitle}>
          Reward Records ({rewards.length})
        </Text>

        {rewards.map((reward) => (
          <View key={reward.id} style={styles.rewardCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rewardName}>{reward.name}</Text>

              <Text style={styles.muted}>
                {reward.description || "No description"}
              </Text>

              <Text style={styles.detail}>Token Cost: {reward.token_cost}</Text>

              <Text style={styles.detail}>Stock: {reward.stock_quantity}</Text>

              <Text style={styles.status}>
                {reward.is_active ? "Active" : "Inactive"}
              </Text>
            </View>

            <View style={styles.actions}>
              <TouchableOpacity
                style={styles.editButton}
                onPress={() => startEditing(reward)}
              >
                <Text style={styles.buttonText}>Edit</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => toggleActive(reward)}
              >
                <Text style={styles.cancelText}>
                  {reward.is_active ? "Deactivate" : "Activate"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {rewards.length === 0 && (
          <Text style={styles.muted}>No reward records found.</Text>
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
      />
    </View>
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
  rewardCard: {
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
});
