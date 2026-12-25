import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import * as MediaLibrary from "expo-media-library/legacy";
import { router, Stack, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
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
import QRCode from "react-native-qrcode-svg";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import ViewShot from "react-native-view-shot";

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

type PublishFilter = "All" | "Published" | "Unpublished";

const PUBLISH_FILTERS: PublishFilter[] = ["All", "Published", "Unpublished"];

type FormErrors = Partial<
  Record<"common_name" | "scientific_name" | "category_id", string>
>;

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

  const [search, setSearch] = useState("");
  // null until loaded, so animals are never wrongly marked as missing
  const [locatedIds, setLocatedIds] = useState<Set<string> | null>(null);
  const [onlyUnlocated, setOnlyUnlocated] = useState(false);
  const [publishFilter, setPublishFilter] = useState<PublishFilter>("All");
  const [refreshing, setRefreshing] = useState(false);
  const [menuAnimal, setMenuAnimal] = useState<Species | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const formSnapshot = useRef("");
  const formScroll = useRef<any>(null);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    checkStaffAccess();
  }, []);

  const loadLocations = useCallback(async () => {
    const { data, error } = await supabase
      .from("species_locations")
      .select("species_id");

    if (error) {
      console.warn("Animal locations could not be loaded:", error.message);
      return;
    }

    setLocatedIds(new Set((data ?? []).map((row) => row.species_id)));
  }, []);

  // Refresh when returning from the location picker
  useFocusEffect(
    useCallback(() => {
      loadLocations();
    }, [loadLocations]),
  );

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
    await loadLocations();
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
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  // Used to detect unsaved changes
  const takeSnapshot = (
    values: AnimalForm,
    tagIds: string[],
    image: string | null,
    removed: boolean,
  ) => JSON.stringify([values, [...tagIds].sort(), image, removed]);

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
    setErrors({});
    formSnapshot.current = takeSnapshot(emptyForm, [], null, false);
    setShowForm(true);
  };

  const startEditing = async (animal: Species) => {
    if (openingId) return;
    setOpeningId(animal.id);

    const { data, error } = await supabase
      .from("species_habitat_tags")
      .select("habitat_tag_id, habitat_tags(tag_type)")
      .eq("species_id", animal.id);

    setOpeningId(null);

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

    const values: AnimalForm = {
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
    };

    setForm(values);
    setErrors({});
    formSnapshot.current = takeSnapshot(
      values,
      [...geographicalIds, ...environmentIds],
      null,
      false,
    );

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

  const handleSavePress = () => {
    const nextErrors: FormErrors = {};

    if (!form.common_name.trim()) {
      nextErrors.common_name = "Enter the common name.";
    }
    if (!form.scientific_name.trim()) {
      nextErrors.scientific_name = "Enter the scientific name.";
    }
    if (!form.category_id) {
      nextErrors.category_id = "Choose a category.";
    }

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      formScroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }

    const wasPublished = editingId
      ? Boolean(animals.find((item) => item.id === editingId)?.is_published)
      : false;

    if (form.is_published === wasPublished) {
      saveAnimal();
      return;
    }

    confirmPublishChange(
      form.common_name.trim(),
      form.is_published,
      saveAnimal,
    );
  };

  const confirmPublishChange = (
    name: string,
    publish: boolean,
    onConfirm: () => void,
  ) => {
    Alert.alert(
      publish ? "Publish animal?" : "Unpublish animal?",
      publish
        ? `${name} will be visible to visitors.`
        : `${name} will be hidden from visitors.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: publish ? "Publish" : "Unpublish", onPress: onConfirm },
      ],
    );
  };

  const saveAnimal = async () => {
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
      <View style={s.tagSection}>
        <Text style={s.label}>{title}</Text>

        <View style={s.chipRow}>
          {tags.map((tag) => {
            const selected = selectedIds.includes(tag.id);

            return (
              <TouchableOpacity
                key={tag.id}
                style={[s.chip, selected && s.chipSelected]}
                accessibilityState={{ selected }}
                onPress={() => toggleTag(tag)}
              >
                <Text style={[s.chipText, selected && s.chipTextSelected]}>
                  {selected ? "✓ " : ""}
                  {tag.name}
                </Text>
              </TouchableOpacity>
            );
          })}

          {tags.length === 0 && (
            <Text style={s.muted}>No tags available yet.</Text>
          )}
        </View>

        <View style={s.createTagRow}>
          <TextInput
            style={[s.input, s.tagInput]}
            value={newTagValue}
            onChangeText={setNewTagValue}
            placeholder="Create a new tag..."
            placeholderTextColor={C.muted}
            returnKeyType="done"
            onSubmitEditing={() => {
              if (creatingTag === null) createTag(tagType);
            }}
          />

          <TouchableOpacity
            style={[
              s.addTagButton,
              creatingTag === tagType && s.disabledButton,
            ]}
            onPress={() => createTag(tagType)}
            disabled={creatingTag !== null}
          >
            <Text style={s.buttonText}>
              {creatingTag === tagType ? "..." : "Add"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setSelectedImage(null);
    setRemoveImage(false);
    setNewGeographicalTag("");
    setNewEnvironmentTag("");
    setErrors({});
  };

  const requestCloseForm = () => {
    if (saving) return;

    const changed =
      takeSnapshot(
        form,
        [...selectedGeographicalTags, ...selectedEnvironmentTags],
        selectedImage,
        removeImage,
      ) !== formSnapshot.current;

    if (!changed) {
      closeForm();
      return;
    }

    Alert.alert("Discard changes?", "Your changes have not been saved.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: closeForm },
    ]);
  };

  // Android back button closes the menu or form before leaving the screen
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (menuAnimal) {
          setMenuAnimal(null);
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

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([loadAnimals(), loadHabitatTags()]);
    setRefreshing(false);
  };

  const runMenuAction = (action: (animal: Species) => void) => {
    const animal = menuAnimal;
    setMenuAnimal(null);
    if (animal) action(animal);
  };

  const categoryName = (id: string | null) =>
    categories.find((category) => category.id === id)?.name ?? "No category";

  const publishedCount = animals.filter((item) => item.is_published).length;
  const filterCounts: Record<PublishFilter, number> = {
    All: animals.length,
    Published: publishedCount,
    Unpublished: animals.length - publishedCount,
  };

  const hasNoLocation = (animal: Species) =>
    locatedIds !== null && !locatedIds.has(animal.id);
  const unlocatedCount = animals.filter(hasNoLocation).length;

  const query = search.trim().toLowerCase();
  const visibleAnimals = animals.filter(
    (animal) =>
      (!onlyUnlocated || hasNoLocation(animal)) &&
      (publishFilter === "All" ||
        animal.is_published === (publishFilter === "Published")) &&
      (animal.common_name.toLowerCase().includes(query) ||
        (animal.scientific_name ?? "").toLowerCase().includes(query)),
  );

  const currentImage =
    selectedImage || (!removeImage ? form.cover_image_url : null);

  if (loading || !isStaff) {
    return (
      <SafeAreaView style={s.safe}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar style="dark" />
        <Header title="Animal Management" onBack={goBack} />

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
                You do not have permission to access animal management.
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
          <Header title="Animal Management" onBack={goBack}>
            <TouchableOpacity
              style={s.addButton}
              onPress={startNewAnimal}
              accessibilityRole="button"
              accessibilityLabel="Add new animal"
            >
              <Ionicons name="add" size={18} color={C.white} />
              <Text style={s.buttonText}>Add</Text>
            </TouchableOpacity>
          </Header>

          {/* Search and filter */}
          <View style={s.toolbar}>
            <View style={s.searchBox}>
              <Ionicons name="search-outline" size={19} color={C.muted} />
              <TextInput
                style={s.searchInput}
                value={search}
                onChangeText={setSearch}
                placeholder="Search common or scientific name"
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

            <View style={s.segmented}>
              {PUBLISH_FILTERS.map((filter) => {
                const active = publishFilter === filter;

                return (
                  <TouchableOpacity
                    key={filter}
                    style={[s.segment, active && s.segmentActive]}
                    onPress={() => setPublishFilter(filter)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[s.segmentText, active && s.segmentTextActive]}
                    >
                      {filter} ({filterCounts[filter]})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={[
                s.locationFilter,
                onlyUnlocated && s.locationFilterActive,
              ]}
              onPress={() => setOnlyUnlocated((previous) => !previous)}
              accessibilityRole="button"
              accessibilityState={{ selected: onlyUnlocated }}
            >
              <Ionicons
                name="location-outline"
                size={16}
                color={onlyUnlocated ? C.white : C.textSoft}
              />
              <Text
                style={[
                  s.segmentText,
                  onlyUnlocated && s.locationFilterTextActive,
                ]}
              >
                No location ({unlocatedCount})
              </Text>
            </TouchableOpacity>
          </View>

          <FlatList
            data={visibleAnimals}
            keyExtractor={(animal) => animal.id}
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
                <Ionicons name="paw-outline" size={40} color={C.muted} />
                <Text style={s.emptyTitle}>
                  {animals.length === 0 ? "No animals yet" : "No matches"}
                </Text>
                <Text style={s.muted}>
                  {animals.length === 0
                    ? "Tap Add to create the first record."
                    : "Try another name or filter."}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                style={s.animalCard}
                onPress={() => startEditing(item)}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${item.common_name}`}
              >
                {item.cover_image_url ? (
                  <Image
                    source={{ uri: item.cover_image_url }}
                    style={s.thumbnail}
                  />
                ) : (
                  <View style={[s.thumbnail, s.thumbnailEmpty]}>
                    <Ionicons name="image-outline" size={24} color={C.muted} />
                  </View>
                )}

                <View style={s.flex}>
                  <Text style={s.animalName} numberOfLines={1}>
                    {item.common_name}
                  </Text>
                  <Text style={s.scientificName} numberOfLines={1}>
                    {item.scientific_name}
                  </Text>

                  <View style={s.metaRow}>
                    <StatusBadge published={item.is_published} />
                    <Text style={s.category} numberOfLines={1}>
                      {categoryName(item.category_id)}
                    </Text>
                  </View>
                  {hasNoLocation(item) && (
                    <View style={s.noLocation}>
                      <Ionicons
                        name="location-outline"
                        size={13}
                        color={C.red}
                      />
                      <Text style={s.noLocationText}>No location set</Text>
                    </View>
                  )}
                </View>

                {openingId === item.id ? (
                  <ActivityIndicator color={C.teal} style={s.iconButton} />
                ) : (
                  <TouchableOpacity
                    style={s.iconButton}
                    onPress={() => setMenuAnimal(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`More actions for ${item.common_name}`}
                  >
                    <Ionicons
                      name="ellipsis-horizontal"
                      size={22}
                      color={C.textSoft}
                    />
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            )}
          />
        </View>
      </SafeAreaView>

      {/* Add / Edit form, full screen over the list */}
      {showForm && (
        <SafeAreaView style={s.formScreen} edges={["top", "left", "right"]}>
          <Header
            title={editingId ? "Edit Animal" : "Add Animal"}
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
                  label="Common Name *"
                  value={form.common_name}
                  onChange={(v) => updateField("common_name", v)}
                  error={errors.common_name}
                />
                <Field
                  label="Scientific Name *"
                  value={form.scientific_name}
                  onChange={(v) => updateField("scientific_name", v)}
                  error={errors.scientific_name}
                />

                <View style={s.field}>
                  <Text style={s.label}>Animal Category *</Text>
                  <ChipPicker
                    options={categories.map((category) => ({
                      value: category.id,
                      label: category.name,
                    }))}
                    selected={form.category_id}
                    onSelect={(id) => updateField("category_id", id)}
                  />
                  {errors.category_id && (
                    <Text style={s.errorText}>{errors.category_id}</Text>
                  )}
                </View>

                <Field
                  label="Description"
                  value={form.description ?? ""}
                  onChange={(v) => updateField("description", v)}
                  multiline
                />
              </Section>

              <Section title="Habitat">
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
              </Section>

              <Section title="Details">
                <View style={s.field}>
                  <Text style={s.label}>Diet</Text>
                  <ChipPicker
                    options={DIET_OPTIONS.map((diet) => ({
                      value: diet,
                      label: diet,
                    }))}
                    selected={form.diet}
                    onSelect={(diet) =>
                      updateField("diet", form.diet === diet ? "" : diet)
                    }
                  />
                </View>

                <View style={s.twoColumns}>
                  <View style={s.flex}>
                    <Field
                      label="Average Height"
                      value={form.average_height ?? ""}
                      onChange={(v) => updateField("average_height", v)}
                      placeholder="e.g. 1.2 m"
                    />
                  </View>
                  <View style={s.flex}>
                    <Field
                      label="Average Weight"
                      value={form.average_weight ?? ""}
                      onChange={(v) => updateField("average_weight", v)}
                      placeholder="e.g. 100 kg"
                    />
                  </View>
                </View>

                <Dropdown
                  label="Conservation Status"
                  value={form.conservation_status ?? ""}
                  options={CONSERVATION_OPTIONS}
                  onChange={(v) => updateField("conservation_status", v)}
                />
              </Section>

              <Section title="Image">
                {currentImage ? (
                  <Image
                    source={{ uri: currentImage }}
                    style={s.imagePreview}
                    resizeMode="cover"
                  />
                ) : null}

                <TouchableOpacity style={s.outlineButton} onPress={pickImage}>
                  <Ionicons name="image-outline" size={18} color={C.teal} />
                  <Text style={s.outlineButtonText}>
                    {currentImage ? "Change Image" : "Select Animal Image"}
                  </Text>
                </TouchableOpacity>

                {form.cover_image_url && !removeImage && (
                  <TouchableOpacity
                    style={s.removeImageButton}
                    onPress={() => {
                      setRemoveImage(true);
                      setSelectedImage(null);
                    }}
                  >
                    <Ionicons name="trash-outline" size={17} color={C.red} />
                    <Text style={s.removeImageText}>Remove Current Image</Text>
                  </TouchableOpacity>
                )}
              </Section>

              <Section title="Visibility">
                <View style={s.switchRow}>
                  <View style={s.flex}>
                    <Text style={s.label}>Publish Animal</Text>
                    <Text style={s.muted}>
                      Published animals are visible to visitors.
                    </Text>
                  </View>
                  <Switch
                    value={form.is_published}
                    onValueChange={(v) => updateField("is_published", v)}
                    trackColor={{ true: C.teal }}
                  />
                </View>
              </Section>
            </ScrollView>

            {/* Fixed save bar */}
            <View
              style={[s.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}
            >
              {Object.values(errors).some(Boolean) && (
                <Text style={s.footerError}>
                  Fill in the required fields under Basics.
                </Text>
              )}

              <View style={s.footerButtons}>
                <TouchableOpacity
                  style={[s.footerButton, s.cancelButton]}
                  onPress={requestCloseForm}
                  disabled={saving}
                >
                  <Text style={s.cancelText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    s.footerButton,
                    s.saveButton,
                    saving && s.disabledButton,
                  ]}
                  onPress={handleSavePress}
                  disabled={saving}
                >
                  <Text style={s.buttonText}>
                    {saving ? "Saving..." : "Save Animal"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      )}

      {/* Card actions. A plain overlay, so it never clashes with the QR modal */}
      {menuAnimal && (
        <View style={s.menuOverlay}>
          <Pressable
            style={s.flex}
            onPress={() => setMenuAnimal(null)}
            accessibilityLabel="Close menu"
          />
          <View
            style={[
              s.menuSheet,
              { paddingBottom: Math.max(insets.bottom, 16) },
            ]}
          >
            <Text style={s.menuTitle} numberOfLines={1}>
              {menuAnimal.common_name}
            </Text>

            <MenuItem
              icon="create-outline"
              label="Edit details"
              onPress={() => runMenuAction(startEditing)}
            />
            <MenuItem
              icon="qr-code-outline"
              label="Generate QR code"
              hint={menuAnimal.is_published ? undefined : "Publish first"}
              onPress={() => runMenuAction(generateAnimalQR)}
            />
            <MenuItem
              icon="location-outline"
              label="Set location"
              onPress={() =>
                runMenuAction((animal) =>
                  router.push({
                    pathname: "/staff/animal-location-picker",
                    params: { speciesId: animal.id },
                  }),
                )
              }
            />
            <MenuItem
              icon={menuAnimal.is_published ? "eye-off-outline" : "eye-outline"}
              label={menuAnimal.is_published ? "Unpublish" : "Publish"}
              destructive={menuAnimal.is_published}
              onPress={() =>
                runMenuAction((animal) =>
                  confirmPublishChange(
                    animal.common_name,
                    !animal.is_published,
                    () => togglePublished(animal),
                  ),
                )
              }
            />

            <TouchableOpacity
              style={[s.footerButton, s.cancelButton, s.menuClose]}
              onPress={() => setMenuAnimal(null)}
            >
              <Text style={s.cancelText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <Modal
        visible={qrAnimal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setQrAnimal(null)}
      >
        <View style={s.qrModalOverlay}>
          <View style={s.qrModalCard}>
            <Text style={s.menuTitle}>Animal QR Code</Text>

            <Text style={s.animalName}>{qrAnimal?.common_name}</Text>

            <Text style={s.muted}>
              Scan to discover this animal in NatLens.
            </Text>

            <ViewShot
              ref={qrViewShot}
              options={{
                format: "png",
                quality: 1,
              }}
            >
              <View style={s.qrDesign}>
                <Text style={s.qrBrand}>NATLENS</Text>

                {qrAnimal && (
                  <QRCode
                    value={`natlens://species/${qrAnimal.id}`}
                    size={220}
                    color={C.text}
                    backgroundColor={C.white}
                    ecl="H"
                    logo={
                      qrAnimal.cover_image_url
                        ? { uri: qrAnimal.cover_image_url }
                        : undefined
                    }
                    logoSize={58}
                    logoBackgroundColor={C.white}
                    logoMargin={4}
                    logoBorderRadius={30}
                  />
                )}

                <Text style={s.qrAnimalName}>{qrAnimal?.common_name}</Text>

                <Text style={s.qrFooter}>Scan to discover this animal</Text>
              </View>
            </ViewShot>

            <TouchableOpacity
              style={[s.qrSaveButton, savingQR && s.disabledButton]}
              onPress={saveQRCode}
              disabled={savingQR}
            >
              <Text style={s.buttonText}>
                {savingQR ? "Saving..." : "Save QR to Gallery"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={s.secondaryButton}
              onPress={copyAnimalLink}
            >
              <Text style={s.secondaryButtonText}>Copy Animal Link</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.cancelButton, s.qrCloseButton]}
              onPress={() => setQrAnimal(null)}
            >
              <Text style={s.cancelText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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

function StatusBadge({ published }: { published: boolean }) {
  return (
    <View style={[s.badge, published && s.badgePublished]}>
      <Text style={[s.badgeText, published && s.badgeTextPublished]}>
        {published ? "Published" : "Unpublished"}
      </Text>
    </View>
  );
}

function ChipPicker({
  options,
  selected,
  onSelect,
}: {
  options: { value: string; label: string }[];
  selected: string | null;
  onSelect: (value: string) => void;
}) {
  return (
    <View style={s.chipRow}>
      {options.map((option) => {
        const active = selected === option.value;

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
  hint,
  destructive = false,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  hint?: string;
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
      <Text style={[s.menuItemText, destructive && s.destructiveText]}>
        {label}
      </Text>
      {hint && <Text style={s.muted}>{hint}</Text>}
    </TouchableOpacity>
  );
}

function Field({
  label,
  value,
  onChange,
  multiline = false,
  placeholder,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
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
        textAlignVertical={multiline ? "top" : "center"}
        placeholder={
          placeholder ?? `Enter ${label.replace(" *", "").toLowerCase()}`
        }
        placeholderTextColor={C.muted}
      />
      {error && <Text style={s.errorText}>{error}</Text>}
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
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>

      <TouchableOpacity style={s.dropdown} onPress={() => setOpen(!open)}>
        <Text style={value ? s.dropdownText : s.dropdownPlaceholder}>
          {value || `Select ${label.toLowerCase()}`}
        </Text>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={18}
          color={C.teal}
        />
      </TouchableOpacity>

      {open && (
        <View style={s.dropdownOptions}>
          {options.map((option) => (
            <TouchableOpacity
              key={option}
              style={[
                s.dropdownOption,
                value === option && s.dropdownOptionSelected,
              ]}
              onPress={() => {
                onChange(option);
                setOpen(false);
              }}
            >
              <Text
                style={[
                  s.dropdownText,
                  value === option && s.dropdownOptionSelectedText,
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
  locationFilter: {
    alignSelf: "flex-start",
    height: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 17,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
  },
  locationFilterActive: { backgroundColor: C.teal, borderColor: C.teal },
  locationFilterTextActive: { color: C.white },
  noLocation: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 6,
  },
  noLocationText: { color: C.red, fontSize: 11, fontWeight: "700" },

  // ==========================================
  // ANIMAL LIST
  // ==========================================
  list: { padding: 16, paddingTop: 8 },
  animalCard: {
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
  animalName: { fontSize: 15, fontWeight: "800", color: C.text },
  scientificName: {
    fontSize: 12,
    fontStyle: "italic",
    color: C.muted,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 7,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: C.amberPale,
  },
  badgePublished: { backgroundColor: C.greenPale },
  badgeText: { fontSize: 10, fontWeight: "800", color: C.amber },
  badgeTextPublished: { color: C.green },
  category: { flexShrink: 1, fontSize: 11, color: C.textSoft },
  empty: { alignItems: "center", paddingTop: 60, gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: C.text },

  // ==========================================
  // ANIMAL FORM LAYOUT
  // ==========================================
  formScreen: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: C.white,
  },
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
  twoColumns: { flexDirection: "row", gap: 10 },

  // ==========================================
  // FORM FIELDS & VALIDATION
  // ==========================================
  label: {
    fontSize: 13,
    fontWeight: "700",
    color: C.text,
    marginBottom: 7,
  },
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
  disabledButton: { opacity: 0.5 },

  // ==========================================
  // TAGS & CATEGORY SELECTION
  // ==========================================
  tagSection: { marginBottom: 18 },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 4,
  },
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
  createTagRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
  },
  tagInput: { flex: 1 },
  addTagButton: {
    backgroundColor: C.teal,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 10,
  },

  // ==========================================
  // DROPDOWN
  // ==========================================
  dropdown: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    padding: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  dropdownText: { fontSize: 14, color: C.text },
  dropdownPlaceholder: { fontSize: 14, color: C.muted },
  dropdownOptions: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    overflow: "hidden",
  },
  dropdownOption: {
    padding: 13,
    borderBottomWidth: 1,
    borderBottomColor: C.chip,
  },
  dropdownOptionSelected: { backgroundColor: C.pale },
  dropdownOptionSelectedText: { color: C.teal, fontWeight: "800" },

  // ==========================================
  // IMAGE UPLOAD & PREVIEW
  // ==========================================
  imagePreview: {
    width: "100%",
    aspectRatio: 4 / 3,
    borderRadius: 10,
    marginBottom: 10,
    backgroundColor: C.chip,
  },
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
  removeImageButton: {
    height: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 8,
  },
  removeImageText: { color: C.red, fontWeight: "800" },

  // ==========================================
  // SWITCHES
  // ==========================================
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },

  // ==========================================
  // FORM FOOTER & ACTIONS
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
  footerButton: {
    height: 48,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  cancelButton: {
    backgroundColor: C.pale,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  cancelText: { color: C.teal, fontWeight: "800" },
  saveButton: { flex: 1, backgroundColor: C.teal },

  // ==========================================
  // ACTION MENU
  // ==========================================
  menuOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: C.overlay,
  },
  menuSheet: {
    backgroundColor: C.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 18,
  },
  menuTitle: {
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
  destructiveText: { color: C.red },
  menuClose: { marginTop: 14 },

  // ==========================================
  // QR CODE MODAL
  // ==========================================
  qrModalOverlay: {
    flex: 1,
    backgroundColor: C.overlay,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  qrModalCard: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: C.white,
    borderRadius: 16,
    padding: 22,
    alignItems: "center",
  },
  qrDesign: {
    backgroundColor: C.white,
    padding: 20,
    alignItems: "center",
    borderRadius: 16,
  },
  qrBrand: {
    fontSize: 18,
    fontWeight: "900",
    color: C.teal,
    letterSpacing: 3,
    marginBottom: 16,
  },
  qrAnimalName: {
    fontSize: 17,
    fontWeight: "900",
    color: C.text,
    marginTop: 16,
  },
  qrFooter: { fontSize: 11, color: C.muted, marginTop: 5 },
  qrSaveButton: {
    alignSelf: "stretch",
    height: 48,
    borderRadius: 10,
    backgroundColor: C.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButton: {
    alignSelf: "stretch",
    alignItems: "center",
    borderWidth: 1,
    borderColor: C.teal,
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 10,
  },
  secondaryButtonText: { color: C.teal, fontWeight: "800" },
  qrCloseButton: { alignSelf: "stretch", marginTop: 10 },
});
