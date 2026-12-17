import { supabase } from "@/lib/supabase";
import { router } from "expo-router";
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

type Species = {
  id: string;
  common_name: string;
  scientific_name: string;
  description: string | null;
  habitat: string | null;
  diet: string | null;
  average_height: string | null;
  average_weight: string | null;
  conservation_status: string | null;
  cover_image_url: string | null;
  is_published: boolean;
};

type AnimalForm = Omit<Species, "id">;

const emptyForm: AnimalForm = {
  common_name: "",
  scientific_name: "",
  description: "",
  habitat: "",
  diet: "",
  average_height: "",
  average_weight: "",
  conservation_status: "",
  cover_image_url: "",
  is_published: false,
};

export default function AnimalManagementScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [animals, setAnimals] = useState<Species[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<AnimalForm>(emptyForm);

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
    await loadAnimals();
    setLoading(false);
  };

  const loadAnimals = async () => {
    const { data, error } = await supabase
      .from("species")
      .select("*")
      .order("common_name");

    if (error) {
      Alert.alert("Error", error.message);
      return;
    }

    setAnimals(data ?? []);
  };

  const updateField = (field: keyof AnimalForm, value: string | boolean) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const startNewAnimal = () => {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
  };

  const startEditing = (animal: Species) => {
    setEditingId(animal.id);

    setForm({
      common_name: animal.common_name,
      scientific_name: animal.scientific_name,
      description: animal.description ?? "",
      habitat: animal.habitat ?? "",
      diet: animal.diet ?? "",
      average_height: animal.average_height ?? "",
      average_weight: animal.average_weight ?? "",
      conservation_status: animal.conservation_status ?? "",
      cover_image_url: animal.cover_image_url ?? "",
      is_published: animal.is_published,
    });

    setShowForm(true);
  };

  const saveAnimal = async () => {
    if (!form.common_name.trim() || !form.scientific_name.trim()) {
      Alert.alert(
        "Missing information",
        "Common name and scientific name are required.",
      );
      return;
    }

    setSaving(true);

    const payload = {
      ...form,
      common_name: form.common_name.trim(),
      scientific_name: form.scientific_name.trim(),
      description: form.description || null,
      habitat: form.habitat || null,
      diet: form.diet || null,
      average_height: form.average_height || null,
      average_weight: form.average_weight || null,
      conservation_status: form.conservation_status || null,
      cover_image_url: form.cover_image_url || null,
      updated_at: new Date().toISOString(),
    };

    const result = editingId
      ? await supabase.from("species").update(payload).eq("id", editingId)
      : await supabase.from("species").insert(payload);

    setSaving(false);

    if (result.error) {
      Alert.alert("Save failed", result.error.message);
      return;
    }

    Alert.alert(
      "Success",
      editingId ? "Animal information updated." : "New animal added.",
    );

    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
    await loadAnimals();
  };

  const togglePublished = async (animal: Species) => {
    const { error } = await supabase
      .from("species")
      .update({
        is_published: !animal.is_published,
        updated_at: new Date().toISOString(),
      })
      .eq("id", animal.id);

    if (error) {
      Alert.alert("Update failed", error.message);
      return;
    }

    await loadAnimals();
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
          You do not have permission to access animal management.
        </Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Animal Management</Text>
        <Text style={styles.muted}>
          Manage animal information displayed in NatLens.
        </Text>

        <TouchableOpacity style={styles.primaryButton} onPress={startNewAnimal}>
          <Text style={styles.buttonText}>+ Add New Animal</Text>
        </TouchableOpacity>

        {showForm && (
          <View style={styles.formCard}>
            <Text style={styles.sectionTitle}>
              {editingId ? "Edit Animal" : "Add Animal"}
            </Text>

            <Field
              label="Common Name *"
              value={form.common_name}
              onChange={(v) => updateField("common_name", v)}
            />

            <Field
              label="Scientific Name *"
              value={form.scientific_name}
              onChange={(v) => updateField("scientific_name", v)}
            />

            <Field
              label="Description"
              value={form.description ?? ""}
              onChange={(v) => updateField("description", v)}
              multiline
            />

            <Field
              label="Habitat"
              value={form.habitat ?? ""}
              onChange={(v) => updateField("habitat", v)}
            />

            <Field
              label="Diet"
              value={form.diet ?? ""}
              onChange={(v) => updateField("diet", v)}
            />

            <Field
              label="Average Height"
              value={form.average_height ?? ""}
              onChange={(v) => updateField("average_height", v)}
            />

            <Field
              label="Average Weight"
              value={form.average_weight ?? ""}
              onChange={(v) => updateField("average_weight", v)}
            />

            <Field
              label="Conservation Status"
              value={form.conservation_status ?? ""}
              onChange={(v) => updateField("conservation_status", v)}
            />

            <Field
              label="Cover Image URL"
              value={form.cover_image_url ?? ""}
              onChange={(v) => updateField("cover_image_url", v)}
            />

            <View style={styles.switchRow}>
              <Text style={styles.label}>Publish Animal</Text>
              <Switch
                value={form.is_published}
                onValueChange={(v) => updateField("is_published", v)}
                trackColor={{ true: "#34857B" }}
              />
            </View>

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={saveAnimal}
              disabled={saving}
            >
              <Text style={styles.buttonText}>
                {saving ? "Saving..." : "Save Animal"}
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
          Animal Records ({animals.length})
        </Text>

        {animals.map((animal) => (
          <View key={animal.id} style={styles.animalCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.animalName}>{animal.common_name}</Text>
              <Text style={styles.muted}>{animal.scientific_name}</Text>
              <Text style={styles.status}>
                {animal.is_published ? "Published" : "Unpublished"}
              </Text>
            </View>

            <View style={styles.actions}>
              <TouchableOpacity
                style={styles.editButton}
                onPress={() => startEditing(animal)}
              >
                <Text style={styles.buttonText}>Edit</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.locationButton}
                onPress={() =>
                  router.push({
                    pathname: "/staff/animal-location-picker",
                    params: { speciesId: animal.id },
                  })
                }
              >
                <Text style={styles.locationButtonText}>Set Location</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => togglePublished(animal)}
              >
                <Text style={styles.cancelText}>
                  {animal.is_published ? "Unpublish" : "Publish"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {animals.length === 0 && (
          <Text style={styles.muted}>No animal records found.</Text>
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
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.multiline]}
        value={value}
        onChangeText={onChange}
        multiline={multiline}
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
  animalCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E5EAE8",
    gap: 12,
  },
  animalName: {
    fontSize: 16,
    fontWeight: "800",
    color: "#1C2B23",
  },
  status: {
    fontSize: 12,
    color: "#34857B",
    fontWeight: "700",
    marginTop: 5,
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
  locationButton: {
    backgroundColor: "#E9F1F0",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#34857B",
  },
  locationButtonText: {
    color: "#34857B",
    fontWeight: "800",
  },
});
