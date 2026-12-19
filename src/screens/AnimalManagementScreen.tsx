import { supabase } from "@/lib/supabase";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import * as MediaLibrary from "expo-media-library/legacy";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import ViewShot from "react-native-view-shot";

type Species = {
  id: string;
  category_id: string | null;
  common_name: string;
  scientific_name: string;
  description: string | null;
  diet: string | null;
  average_height: string | null;
  average_weight: string | null;
  conservation_status: string | null;
  cover_image_url: string | null;
  is_published: boolean;
};

type AnimalForm = Omit<Species, "id">;

type TagType = "geographical_range" | "habitat_environment";

type HabitatTag = {
  id: string;
  name: string;
  tag_type: TagType;
};

const emptyForm: AnimalForm = {
  category_id: null,
  common_name: "",
  scientific_name: "",
  description: "",
  diet: "",
  average_height: "",
  average_weight: "",
  conservation_status: "",
  cover_image_url: "",
  is_published: false,
};

const DIET_OPTIONS = [
  "Herbivore",
  "Carnivore",
  "Omnivore",
  "Insectivore",
  "Piscivore",
];

const CONSERVATION_OPTIONS = [
  "Least Concern (LC)",
  "Near Threatened (NT)",
  "Vulnerable (VU)",
  "Endangered (EN)",
  "Critically Endangered (CR)",
  "Extinct in the Wild (EW)",
  "Extinct (EX)",
  "Data Deficient (DD)",
  "Not Evaluated (NE)",
];

export default function AnimalManagementScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isStaff, setIsStaff] = useState(false);

  const [animals, setAnimals] = useState<Species[]>([]);
  const [qrAnimal, setQrAnimal] = useState<Species | null>(null);
  const qrViewShot = useRef<any>(null);
  const [savingQR, setSavingQR] = useState(false);
  const [habitatTags, setHabitatTags] = useState<HabitatTag[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<AnimalForm>(emptyForm);

  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [selectedGeographicalTags, setSelectedGeographicalTags] = useState<
    string[]
  >([]);
  const [selectedEnvironmentTags, setSelectedEnvironmentTags] = useState<
    string[]
  >([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>(
    [],
  );

  const [newGeographicalTag, setNewGeographicalTag] = useState("");
  const [newEnvironmentTag, setNewEnvironmentTag] = useState("");
  const [creatingTag, setCreatingTag] = useState<TagType | null>(null);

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

    await Promise.all([loadAnimals(), loadHabitatTags()]);

    setLoading(false);
  };

  const loadAnimals = async () => {
    const [animalsResult, categoriesResult] = await Promise.all([
      supabase.from("species").select("*").order("common_name"),

      supabase.from("species_categories").select("id, name").order("name"),
    ]);

    if (animalsResult.error) {
      Alert.alert("Error", animalsResult.error.message);
      return;
    }

    if (categoriesResult.error) {
      Alert.alert("Error", categoriesResult.error.message);
      return;
    }

    setAnimals(animalsResult.data ?? []);
    setCategories(categoriesResult.data ?? []);
  };

  const loadHabitatTags = async () => {
    const { data, error } = await supabase
      .from("habitat_tags")
      .select("id, name, tag_type")
      .order("name");

    if (error) {
      Alert.alert("Tag loading failed", error.message);
      return;
    }

    setHabitatTags((data ?? []) as HabitatTag[]);
  };

  const updateField = (
    field: keyof AnimalForm,
    value: string | boolean | null,
  ) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const pickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert(
        "Permission Required",
        "Please allow gallery access to select an animal image.",
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.8,
    });

    if (!result.canceled && result.assets.length > 0) {
      setSelectedImage(result.assets[0].uri);
      setRemoveImage(false);
    }
  };

  const startNewAnimal = () => {
    setEditingId(null);
    setSelectedImage(null);
    setRemoveImage(false);
    setForm(emptyForm);
    setSelectedGeographicalTags([]);
    setSelectedEnvironmentTags([]);
    setNewGeographicalTag("");
    setNewEnvironmentTag("");
    setShowForm(true);
  };

  const startEditing = async (animal: Species) => {
    const { data, error } = await supabase
      .from("species_habitat_tags")
      .select("habitat_tag_id, habitat_tags(tag_type)")
      .eq("species_id", animal.id);

    if (error) {
      Alert.alert("Error", "Could not load this animal's habitat tags.");
      return;
    }

    const geographicalIds: string[] = [];
    const environmentIds: string[] = [];

    (data ?? []).forEach((item: any) => {
      const tagType = item.habitat_tags?.tag_type;

      if (tagType === "geographical_range") {
        geographicalIds.push(item.habitat_tag_id);
      } else if (tagType === "habitat_environment") {
        environmentIds.push(item.habitat_tag_id);
      }
    });

    setEditingId(animal.id);

    setForm({
      category_id: animal.category_id ?? null,
      common_name: animal.common_name,
      scientific_name: animal.scientific_name,
      description: animal.description ?? "",
      diet: animal.diet ?? "",
      average_height: animal.average_height ?? "",
      average_weight: animal.average_weight ?? "",
      conservation_status: animal.conservation_status ?? "",
      cover_image_url: animal.cover_image_url ?? "",
      is_published: animal.is_published,
    });

    setSelectedGeographicalTags(geographicalIds);
    setSelectedEnvironmentTags(environmentIds);
    setNewGeographicalTag("");
    setNewEnvironmentTag("");
    setSelectedImage(null);
    setRemoveImage(false);
    setShowForm(true);
  };

  const toggleTag = (tag: HabitatTag) => {
    if (tag.tag_type === "geographical_range") {
      setSelectedGeographicalTags((previous) =>
        previous.includes(tag.id)
          ? previous.filter((id) => id !== tag.id)
          : [...previous, tag.id],
      );
    } else {
      setSelectedEnvironmentTags((previous) =>
        previous.includes(tag.id)
          ? previous.filter((id) => id !== tag.id)
          : [...previous, tag.id],
      );
    }
  };

  const createTag = async (tagType: TagType) => {
    const input =
      tagType === "geographical_range" ? newGeographicalTag : newEnvironmentTag;

    const name = input.trim();

    if (!name) {
      Alert.alert("Missing tag name", "Please enter a tag name.");
      return;
    }

    setCreatingTag(tagType);

    // Reuse an existing tag if the same name already exists.
    const { data: existingTag, error: searchError } = await supabase
      .from("habitat_tags")
      .select("id, name, tag_type")
      .eq("tag_type", tagType)
      .ilike("name", name)
      .maybeSingle();

    if (searchError) {
      setCreatingTag(null);
      Alert.alert("Error", searchError.message);
      return;
    }

    let tagId: string;

    if (existingTag) {
      tagId = existingTag.id;
    } else {
      const { data: newTag, error } = await supabase
        .from("habitat_tags")
        .insert({
          name,
          tag_type: tagType,
        })
        .select("id, name, tag_type")
        .single();

      if (error || !newTag) {
        setCreatingTag(null);
        Alert.alert(
          "Tag creation failed",
          error?.message ?? "Could not create the tag.",
        );
        return;
      }

      tagId = newTag.id;
    }

    await loadHabitatTags();

    if (tagType === "geographical_range") {
      setSelectedGeographicalTags((previous) =>
        previous.includes(tagId) ? previous : [...previous, tagId],
      );
      setNewGeographicalTag("");
    } else {
      setSelectedEnvironmentTags((previous) =>
        previous.includes(tagId) ? previous : [...previous, tagId],
      );
      setNewEnvironmentTag("");
    }

    setCreatingTag(null);
  };

  const saveAnimal = async () => {
    if (
      !form.common_name.trim() ||
      !form.scientific_name.trim() ||
      !form.category_id
    ) {
      Alert.alert(
        "Missing information",
        "Common name, scientific name, and animal category are required.",
      );
      return;
    }

    setSaving(true);

    const oldImageUrl = form.cover_image_url || null;
    const shouldRemoveImage = removeImage;
    let imageUrl = shouldRemoveImage ? null : oldImageUrl;
    let uploadedFilePath: string | null = null;

    // Extract the Storage file path from its public URL.
    const getStoragePath = (url: string | null) => {
      if (!url) return null;

      const marker = "/animal-images/";
      const index = url.indexOf(marker);

      if (index === -1) return null;

      return decodeURIComponent(url.substring(index + marker.length));
    };

    // Upload a newly selected image.
    if (selectedImage) {
      try {
        const response = await fetch(selectedImage);
        const arrayBuffer = await response.arrayBuffer();

        const cleanUri = selectedImage.split(/[?#]/)[0];
        const fileExtension = cleanUri.split(".").pop()?.toLowerCase() || "jpg";

        const slug = form.common_name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");

        const fileName = editingId
          ? `${slug}-${Date.now()}.${fileExtension}`
          : `${slug}.${fileExtension}`;

        uploadedFilePath = fileName;

        const mimeTypes: Record<string, string> = {
          jpg: "image/jpeg",
          jpeg: "image/jpeg",
          png: "image/png",
          webp: "image/webp",
          heic: "image/heic",
        };

        const { error: uploadError } = await supabase.storage
          .from("animal-images")
          .upload(fileName, arrayBuffer, {
            contentType: mimeTypes[fileExtension] || "image/jpeg",
            upsert: false,
          });

        if (uploadError) throw uploadError;

        const { data } = supabase.storage
          .from("animal-images")
          .getPublicUrl(fileName);

        imageUrl = data.publicUrl;
      } catch (error) {
        if (uploadedFilePath) {
          await supabase.storage
            .from("animal-images")
            .remove([uploadedFilePath]);
        }

        setSaving(false);

        Alert.alert(
          "Image upload failed",
          error instanceof Error ? error.message : "Could not upload image.",
        );

        return;
      }
    }

    const payload = {
      ...form,
      common_name: form.common_name.trim(),
      scientific_name: form.scientific_name.trim(),
      description: form.description || null,
      diet: form.diet || null,
      average_height: form.average_height || null,
      average_weight: form.average_weight || null,
      conservation_status: form.conservation_status || null,
      cover_image_url: imageUrl,
      updated_at: new Date().toISOString(),
    };

    let speciesId = editingId;

    if (editingId) {
      const { error } = await supabase
        .from("species")
        .update(payload)
        .eq("id", editingId);

      if (error) {
        if (uploadedFilePath) {
          await supabase.storage
            .from("animal-images")
            .remove([uploadedFilePath]);
        }

        setSaving(false);
        Alert.alert("Save failed", error.message);
        return;
      }
    } else {
      const { data, error } = await supabase
        .from("species")
        .insert(payload)
        .select("id")
        .single();

      if (error || !data) {
        if (uploadedFilePath) {
          await supabase.storage
            .from("animal-images")
            .remove([uploadedFilePath]);
        }

        setSaving(false);

        Alert.alert(
          "Save failed",
          error?.message ?? "Could not create the animal.",
        );

        return;
      }

      speciesId = data.id;
    }

    if (!speciesId) {
      setSaving(false);
      Alert.alert("Error", "Animal ID could not be determined.");
      return;
    }

    // Delete the previous image after the new URL is saved.
    if ((uploadedFilePath || shouldRemoveImage) && oldImageUrl) {
      const oldFilePath = getStoragePath(oldImageUrl);

      if (oldFilePath && oldFilePath !== uploadedFilePath) {
        const { error: removeError } = await supabase.storage
          .from("animal-images")
          .remove([oldFilePath]);

        if (removeError) {
          console.warn(
            "Old animal image could not be deleted:",
            removeError.message,
          );
        }
      }
    }

    // Replace the animal's previous tag assignments.
    const { error: deleteError } = await supabase
      .from("species_habitat_tags")
      .delete()
      .eq("species_id", speciesId);

    if (deleteError) {
      setSaving(false);

      Alert.alert(
        "Animal saved, but tags were not updated",
        deleteError.message,
      );

      await loadAnimals();
      return;
    }

    const selectedTagIds = [
      ...selectedGeographicalTags,
      ...selectedEnvironmentTags,
    ];

    if (selectedTagIds.length > 0) {
      const assignments = selectedTagIds.map((tagId) => ({
        species_id: speciesId,
        habitat_tag_id: tagId,
      }));

      const { error: insertError } = await supabase
        .from("species_habitat_tags")
        .insert(assignments);

      if (insertError) {
        setSaving(false);

        Alert.alert(
          "Animal saved, but tags were not updated",
          insertError.message,
        );

        await loadAnimals();
        return;
      }
    }

    setSaving(false);

    Alert.alert(
      "Success",
      editingId
        ? "Animal information and tags updated."
        : "New animal and tags added.",
    );

    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
    setSelectedImage(null);
    setRemoveImage(false);
    setSelectedGeographicalTags([]);
    setSelectedEnvironmentTags([]);

    await Promise.all([loadAnimals(), loadHabitatTags()]);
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

  const generateAnimalQR = (animal: Species) => {
    if (!animal.is_published) {
      Alert.alert(
        "Animal Not Published",
        "Publish this animal before generating its visitor QR code.",
      );
      return;
    }

    setQrAnimal(animal);
  };

  const saveQRCode = async () => {
    if (!qrViewShot.current || !qrAnimal) return;

    try {
      setSavingQR(true);

      const permission = await MediaLibrary.requestPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          "Permission Required",
          "Please allow photo library access to save the QR code.",
        );
        return;
      }

      const uri = await qrViewShot.current.capture();

      await MediaLibrary.saveToLibraryAsync(uri);

      Alert.alert(
        "Saved",
        `${qrAnimal.common_name} QR code saved to your gallery.`,
      );
    } catch (error) {
      Alert.alert(
        "Save Failed",
        error instanceof Error ? error.message : "Could not save the QR code.",
      );
    } finally {
      setSavingQR(false);
    }
  };

  const copyAnimalLink = async () => {
    if (!qrAnimal) return;

    try {
      const link = `natlens://species/${qrAnimal.id}`;

      await Clipboard.setStringAsync(link);

      Alert.alert(
        "Link Copied",
        `${qrAnimal.common_name} discovery link copied to clipboard.`,
      );
    } catch (error) {
      Alert.alert("Copy Failed", "Could not copy the animal discovery link.");
    }
  };

  const renderTagSelector = (
    title: string,
    tagType: TagType,
    selectedIds: string[],
    newTagValue: string,
    setNewTagValue: (value: string) => void,
  ) => {
    const tags = habitatTags.filter((tag) => tag.tag_type === tagType);

    return (
      <View style={styles.tagSection}>
        <Text style={styles.label}>{title}</Text>

        <View style={styles.tagContainer}>
          {tags.map((tag) => {
            const selected = selectedIds.includes(tag.id);

            return (
              <TouchableOpacity
                key={tag.id}
                style={[styles.tag, selected && styles.selectedTag]}
                onPress={() => toggleTag(tag)}
              >
                <Text
                  style={[styles.tagText, selected && styles.selectedTagText]}
                >
                  {selected ? "✓ " : ""}
                  {tag.name}
                </Text>
              </TouchableOpacity>
            );
          })}

          {tags.length === 0 && (
            <Text style={styles.muted}>No tags available yet.</Text>
          )}
        </View>

        <View style={styles.createTagRow}>
          <TextInput
            style={[styles.input, styles.tagInput]}
            value={newTagValue}
            onChangeText={setNewTagValue}
            placeholder="Create a new tag..."
          />

          <TouchableOpacity
            style={[
              styles.addTagButton,
              creatingTag === tagType && styles.disabledButton,
            ]}
            onPress={() => createTag(tagType)}
            disabled={creatingTag !== null}
          >
            <Text style={styles.buttonText}>
              {creatingTag === tagType ? "..." : "+ Add"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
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

            <Dropdown
              label="Animal Category *"
              value={
                categories.find((category) => category.id === form.category_id)
                  ?.name ?? ""
              }
              options={categories.map((category) => category.name)}
              onChange={(name) => {
                const selectedCategory = categories.find(
                  (category) => category.name === name,
                );

                updateField("category_id", selectedCategory?.id ?? null);
              }}
            />

            <Field
              label="Description"
              value={form.description ?? ""}
              onChange={(v) => updateField("description", v)}
              multiline
            />

            {renderTagSelector(
              "Geographical Range",
              "geographical_range",
              selectedGeographicalTags,
              newGeographicalTag,
              setNewGeographicalTag,
            )}

            {renderTagSelector(
              "Habitat Environment",
              "habitat_environment",
              selectedEnvironmentTags,
              newEnvironmentTag,
              setNewEnvironmentTag,
            )}

            <Dropdown
              label="Diet"
              value={form.diet ?? ""}
              options={DIET_OPTIONS}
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

            <Dropdown
              label="Conservation Status"
              value={form.conservation_status ?? ""}
              options={CONSERVATION_OPTIONS}
              onChange={(v) => updateField("conservation_status", v)}
            />

            <View style={styles.field}>
              <Text style={styles.label}>Animal Image</Text>

              {(selectedImage || (form.cover_image_url && !removeImage)) && (
                <Image
                  source={{ uri: selectedImage || form.cover_image_url || "" }}
                  style={styles.imagePreview}
                  resizeMode="cover"
                />
              )}

              <TouchableOpacity
                style={styles.imagePickerButton}
                onPress={pickImage}
              >
                <Text style={styles.imagePickerText}>
                  {selectedImage || (form.cover_image_url && !removeImage)
                    ? "Change Image"
                    : "Select Animal Image"}
                </Text>
              </TouchableOpacity>

              {form.cover_image_url && !removeImage && (
                <TouchableOpacity
                  style={styles.removeImageButton}
                  onPress={() => {
                    setRemoveImage(true);
                    setSelectedImage(null);
                  }}
                >
                  <Text style={styles.removeImageText}>
                    Remove Current Image
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.label}>Publish Animal</Text>
              <Switch
                value={form.is_published}
                onValueChange={(v) => updateField("is_published", v)}
                trackColor={{ true: "#34857B" }}
              />
            </View>

            <TouchableOpacity
              style={[styles.primaryButton, saving && styles.disabledButton]}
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
                setSelectedImage(null);
                setRemoveImage(false);
                setNewGeographicalTag("");
                setNewEnvironmentTag("");
              }}
              disabled={saving}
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
                style={styles.qrButton}
                onPress={() => generateAnimalQR(animal)}
              >
                <Text style={styles.qrButtonText}>Generate QR</Text>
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

      <Modal
        visible={qrAnimal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setQrAnimal(null)}
      >
        <View style={styles.qrModalOverlay}>
          <View style={styles.qrModalCard}>
            <Text style={styles.sectionTitle}>Animal QR Code</Text>

            <Text style={styles.animalName}>{qrAnimal?.common_name}</Text>

            <Text style={styles.muted}>
              Scan to discover this animal in NatLens.
            </Text>

            <ViewShot
              ref={qrViewShot}
              options={{
                format: "png",
                quality: 1,
              }}
            >
              <View style={styles.qrDesign}>
                <Text style={styles.qrBrand}>NATLENS</Text>

                {qrAnimal && (
                  <QRCode
                    value={`natlens://species/${qrAnimal.id}`}
                    size={220}
                    color="#1C2B23"
                    backgroundColor="#FFFFFF"
                    ecl="H"
                    logo={
                      qrAnimal.cover_image_url
                        ? { uri: qrAnimal.cover_image_url }
                        : undefined
                    }
                    logoSize={58}
                    logoBackgroundColor="#FFFFFF"
                    logoMargin={4}
                    logoBorderRadius={30}
                  />
                )}

                <Text style={styles.qrAnimalName}>{qrAnimal?.common_name}</Text>

                <Text style={styles.qrFooter}>
                  Scan to discover this animal
                </Text>
              </View>
            </ViewShot>

            <TouchableOpacity
              style={[styles.primaryButton, savingQR && styles.disabledButton]}
              onPress={saveQRCode}
              disabled={savingQR}
            >
              <Text style={styles.buttonText}>
                {savingQR ? "Saving..." : "Save QR to Gallery"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={copyAnimalLink}
            >
              <Text style={styles.secondaryButtonText}>Copy Animal Link</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => setQrAnimal(null)}
            >
              <Text style={styles.cancelText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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

function Dropdown({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>

      <TouchableOpacity style={styles.dropdown} onPress={() => setOpen(!open)}>
        <Text style={value ? styles.dropdownText : styles.dropdownPlaceholder}>
          {value || `Select ${label.toLowerCase()}`}
        </Text>
        <Text style={styles.dropdownArrow}>{open ? "▲" : "▼"}</Text>
      </TouchableOpacity>

      {open && (
        <View style={styles.dropdownOptions}>
          {options.map((option) => (
            <TouchableOpacity
              key={option}
              style={[
                styles.dropdownOption,
                value === option && styles.dropdownOptionSelected,
              ]}
              onPress={() => {
                onChange(option);
                setOpen(false);
              }}
            >
              <Text
                style={[
                  styles.dropdownText,
                  value === option && styles.dropdownOptionSelectedText,
                ]}
              >
                {option}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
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
  tagSection: {
    marginBottom: 18,
  },
  tagContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  tag: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: "#F0F3F2",
    borderWidth: 1,
    borderColor: "#E5EAE8",
  },
  selectedTag: {
    backgroundColor: "#34857B",
    borderColor: "#34857B",
  },
  tagText: {
    color: "#52645C",
    fontSize: 12,
    fontWeight: "700",
  },
  selectedTagText: {
    color: "#FFFFFF",
  },
  createTagRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  tagInput: {
    flex: 1,
  },
  addTagButton: {
    backgroundColor: "#34857B",
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 10,
  },
  disabledButton: {
    opacity: 0.5,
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
  dropdown: {
    borderWidth: 1,
    borderColor: "#E5EAE8",
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    padding: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  dropdownText: {
    fontSize: 14,
    color: "#1C2B23",
  },

  dropdownPlaceholder: {
    fontSize: 14,
    color: "#8E9A94",
  },

  dropdownArrow: {
    fontSize: 12,
    color: "#34857B",
  },

  dropdownOptions: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: "#E5EAE8",
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
  },

  dropdownOption: {
    padding: 13,
    borderBottomWidth: 1,
    borderBottomColor: "#F0F3F2",
  },

  dropdownOptionSelected: {
    backgroundColor: "#E9F1F0",
  },

  dropdownOptionSelectedText: {
    color: "#34857B",
    fontWeight: "800",
  },
  imagePreview: {
    width: "100%",
    height: 200,
    borderRadius: 12,
    marginBottom: 10,
    backgroundColor: "#F0F3F2",
  },

  imagePickerButton: {
    backgroundColor: "#E9F1F0",
    padding: 13,
    borderRadius: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#34857B",
  },

  imagePickerText: {
    color: "#34857B",
    fontWeight: "800",
  },
  qrModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  qrModalCard: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 22,
    alignItems: "center",
  },
  qrButton: {
    backgroundColor: "#1C2B23",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 9,
  },
  qrButtonText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  qrDesign: {
    backgroundColor: "#FFFFFF",
    padding: 20,
    alignItems: "center",
    borderRadius: 16,
  },
  qrBrand: {
    fontSize: 18,
    fontWeight: "900",
    color: "#34857B",
    letterSpacing: 3,
    marginBottom: 16,
  },
  qrAnimalName: {
    fontSize: 17,
    fontWeight: "900",
    color: "#1C2B23",
    marginTop: 16,
  },
  qrFooter: {
    fontSize: 11,
    color: "#8E9A94",
    marginTop: 5,
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: "#34857B",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 10,
  },
  secondaryButtonText: {
    color: "#34857B",
    fontWeight: "800",
  },
  removeImageButton: {
    borderWidth: 1,
    borderColor: "#D9534F",
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 9,
    alignItems: "center",
    marginTop: 10,
  },
  removeImageText: {
    color: "#D9534F",
    fontWeight: "800",
  },
});
