import { supabase } from "@/lib/supabase";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map as MapLibreMap,
  Marker,
  type CameraRef,
} from "@maplibre/maplibre-react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const C = {
  teal: "#34857B",
  pale: "#E9F1F0",
  orange: "#FF6A48",
  background: "#F7F6F2",
  white: "#FFFFFF",
  text: "#1C2B23",
  muted: "#718078",
  border: "#E5EAE8",
  red: "#C0392B",
  overlay: "rgba(28,43,35,0.4)",
};

const LOK_KAWI_COORDINATES: [number, number] = [116.06925, 5.84942];
const ZOO_ZOOM = 15.5;
const MAP_STYLE = "https://tiles.openfreemap.org/s/liberty";

type Coordinate = [number, number];
type Animal = { id: string; name: string };
type Exhibit = {
  id: string;
  coordinate: Coordinate;
  name: string;
  description: string | null;
  animals: Animal[];
};
// A move in progress: which animals, from where, and to where
type Move = {
  source: Exhibit;
  ids: string[];
  coordinate: Coordinate | null;
  into: Exhibit | null; // set when moving into another exhibit
};

// Generated single-animal pins have both an auto name and auto description.
// Renaming clears the description, so "Reptile Exhibit" stays a real name.
const isAutoDescription = (text: string | null) =>
  !text || text.startsWith("Exhibit location for ");
const isAutoName = (exhibit: Exhibit) =>
  exhibit.name.endsWith(" Exhibit") &&
  Boolean(exhibit.description?.startsWith("Exhibit location for "));
const customName = (exhibit: Exhibit | null) =>
  exhibit && !isAutoName(exhibit) ? exhibit.name : "";
const listNames = (animals: Animal[]) =>
  animals.map((animal) => animal.name).join(", ");

export default function AnimalLocationPickerScreen() {
  const { speciesId } = useLocalSearchParams<{ speciesId: string }>();
  const cameraRef = useRef<CameraRef | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [animalName, setAnimalName] = useState("");
  const [own, setOwn] = useState<Exhibit | null>(null);
  const [joining, setJoining] = useState<Exhibit | null>(null);
  const [exhibitName, setExhibitName] = useState("");
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState<Coordinate | null>(null);
  const [exhibits, setExhibits] = useState<Exhibit[]>([]);
  const [showExhibits, setShowExhibits] = useState(true);
  const [nearby, setNearby] = useState<Exhibit | null>(null);

  const [editing, setEditing] = useState<Exhibit | null>(null); // open sheet
  const [checked, setChecked] = useState<string[]>([]);
  const [sheetName, setSheetName] = useState("");
  const [move, setMove] = useState<Move | null>(null);
  const [moveName, setMoveName] = useState("");

  const savedId = own?.id ?? null;
  const savedCoordinate = own?.coordinate ?? null;
  const moved =
    !joining &&
    !move &&
    selected !== null &&
    selected.join() !== savedCoordinate?.join();
  const target = joining ?? own;
  const others = target?.animals.filter((a) => a.id !== speciesId) ?? [];
  const shared = others.length > 0;
  const needsJoinName = joining !== null && isAutoName(joining);
  const dirty = joining !== null || moved || Boolean(move?.coordinate);
  const pin = move ? move.coordinate : selected;
  // While moving another exhibit's animals, this animal's own is a target too
  const dots =
    move && own && own.id !== move.source.id ? [...exhibits, own] : exhibits;

  // A new or unnamed exhibit that will hold several animals needs a name
  const movingAll =
    move !== null && move.ids.length === move.source.animals.length;
  const needsMoveName =
    move?.coordinate != null &&
    (move.into ? isAutoName(move.into) : !movingAll && move.ids.length > 1);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      if (!speciesId) throw new Error("Animal ID is missing.");

      const { data: staff, error: staffError } = await supabase.rpc("is_staff");
      if (staffError || !staff)
        throw new Error(
          "You do not have permission to manage exhibit locations.",
        );

      const [animal, links, locations] = await Promise.all([
        supabase
          .from("species")
          .select("common_name")
          .eq("id", speciesId)
          .single(),
        supabase
          .from("species_locations")
          .select("location_id")
          .eq("species_id", speciesId)
          .limit(1),
        supabase
          .from("zoo_locations")
          .select(
            "id, name, description, latitude, longitude, location_type, is_active, species_locations(species_id, species(common_name))",
          ),
      ]);
      if (animal.error || links.error || locations.error) {
        throw new Error("Unable to load the exhibit location.");
      }
      if (!mounted) return;

      const rows = (locations.data ?? []) as any[];
      const ownId: string | null = links.data?.[0]?.location_id ?? null;
      const toExhibit = (row: any): Exhibit => ({
        id: row.id,
        coordinate: [Number(row.longitude), Number(row.latitude)],
        name: row.name ?? "",
        description: row.description,
        animals: (row.species_locations ?? []).map((link: any) => ({
          id: link.species_id,
          name: link.species?.common_name ?? "Unnamed animal",
        })),
      });
      const ownRow = rows.find((row) => row.id === ownId);
      if (ownId && !ownRow)
        throw new Error("Unable to load the saved coordinates.");

      const current = ownRow ? toExhibit(ownRow) : null;
      setAnimalName(animal.data.common_name);
      setOwn(current);
      setSelected(current?.coordinate ?? null);
      setJoining(null);
      setNearby(null);
      setExhibitName("");
      setEditing(null);
      setMove(null);
      setExhibits(
        rows
          .filter(
            (row) =>
              row.id !== ownId &&
              row.is_active &&
              row.location_type === "animal_exhibit",
          )
          .map(toExhibit)
          .filter((exhibit) => exhibit.animals.length > 0),
      );
    };

    load()
      .catch((error) => mounted && setErrorMessage(error.message))
      .finally(() => mounted && setLoading(false));

    return () => {
      mounted = false;
    };
  }, [speciesId, reload]);

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/staff/animals");
  };

  const requestLeave = () => {
    if (saving) return;
    if (editing) return setEditing(null);
    if (move) return cancelMove();
    if (!dirty) return leave();
    Alert.alert("Discard changes?", "Your changes have not been saved.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: leave },
    ]);
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        requestLeave();
        return true;
      },
    );
    return () => subscription.remove();
  });

  // Delete a location once no animal uses it
  const deleteIfUnused = async (locationId: string) => {
    const { data, error } = await supabase
      .from("species_locations")
      .select("species_id")
      .eq("location_id", locationId)
      .limit(1);
    if (error || data.length > 0) return;
    const { error: deleteError } = await supabase
      .from("zoo_locations")
      .delete()
      .eq("id", locationId);
    if (deleteError)
      console.warn("Unused location not deleted:", deleteError.message);
  };

  // Link animals to a location, then drop their older links
  const relink = async (ids: string[], locationId: string) => {
    const { data: existing, error: findError } = await supabase
      .from("species_locations")
      .select("species_id")
      .eq("location_id", locationId)
      .in("species_id", ids);
    if (findError) throw findError;

    const linked = new Set((existing ?? []).map((row) => row.species_id));
    const missing = ids.filter((id) => !linked.has(id));
    if (missing.length > 0) {
      const { error } = await supabase
        .from("species_locations")
        .insert(
          missing.map((id) => ({ species_id: id, location_id: locationId })),
        );
      if (error) throw error;
    }

    const { error: cleanupError } = await supabase
      .from("species_locations")
      .delete()
      .in("species_id", ids)
      .neq("location_id", locationId);
    return cleanupError;
  };

  const createLocation = async (
    [longitude, latitude]: Coordinate,
    name: string,
    description: string | null,
  ) => {
    const { data, error } = await supabase
      .from("zoo_locations")
      .insert({
        name,
        description,
        location_type: "animal_exhibit",
        latitude,
        longitude,
        is_active: true,
      })
      .select("id")
      .single();
    if (error) throw error;
    return data.id as string;
  };

  const updateLocation = async (
    locationId: string,
    changes: Record<string, unknown>,
  ) => {
    const { data, error } = await supabase
      .from("zoo_locations")
      .update(changes)
      .eq("id", locationId)
      .select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("You may not have permission.");
  };

  const renameChanges = (exhibit: Exhibit, name: string) => ({
    name,
    ...(isAutoDescription(exhibit.description) ? { description: null } : {}),
  });

  // Save this animal's own pin, or add it to another exhibit
  const saveLocation = async () => {
    if (!speciesId || !selected) return;
    const name = exhibitName.trim();
    if (needsJoinName && !name) {
      Alert.alert(
        "Name the exhibit",
        "Shared exhibits need a name, such as Reptile House.",
      );
      return;
    }

    setSaving(true);
    const [longitude, latitude] = selected;
    let createdId: string | null = null;

    try {
      let locationId = target?.id ?? null;

      if (!locationId) {
        locationId = createdId = await createLocation(
          selected,
          `${animalName} Exhibit`,
          `Exhibit location for ${animalName}.`,
        );
      } else if (joining && needsJoinName) {
        await updateLocation(locationId, renameChanges(joining, name));
      } else if (!joining && moved) {
        await updateLocation(locationId, { latitude, longitude });
      }

      const cleanupError = await relink([speciesId], locationId);
      createdId = null; // linked, so keep it
      if (!cleanupError && savedId && savedId !== locationId)
        await deleteIfUnused(savedId);

      Alert.alert(
        cleanupError ? "Saved with a warning" : "Success",
        cleanupError
          ? `An older location link could not be removed: ${cleanupError.message}`
          : `${animalName}'s exhibit location has been saved.`,
        [{ text: "OK", onPress: leave }],
        { cancelable: false },
      );
    } catch (error: any) {
      if (createdId)
        await supabase.from("zoo_locations").delete().eq("id", createdId);
      Alert.alert(
        "Save failed",
        error?.message ?? "Unable to save the location.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => {
    // Moving a shared pin: staff choose which animals go with it
    if (own && shared && moved) return openSheet(own, [speciesId]);
    saveLocation();
  };

  const joinExhibit = (exhibit: Exhibit) => {
    setJoining(exhibit);
    setSelected(exhibit.coordinate);
    setExhibitName("");
    setNearby(null);
  };

  const cancelJoin = () => {
    setJoining(null);
    setSelected(savedCoordinate);
    setExhibitName("");
  };

  const openSheet = (exhibit: Exhibit, preselected: string[] = []) => {
    setEditing(exhibit);
    setChecked(preselected);
    setSheetName(customName(exhibit));
    setNearby(null);
  };

  const toggleChecked = (id: string) =>
    setChecked((previous) =>
      previous.includes(id)
        ? previous.filter((item) => item !== id)
        : [...previous, id],
    );

  const startMove = () => {
    if (!editing || checked.length === 0) return;
    // Keep a spot already tapped for this animal's own exhibit
    const tapped = editing.id === savedId && moved ? selected : null;
    setMove({
      source: editing,
      ids: checked,
      coordinate: tapped,
      into: null,
    });
    setMoveName("");
    setEditing(null);
    setJoining(null);
    setSelected(savedCoordinate);
    cameraRef.current?.easeTo({
      center: tapped ?? editing.coordinate,
      zoom: 17,
      duration: 600,
    });
  };

  const cancelMove = () => {
    setMove(null);
    setSelected(savedCoordinate);
  };

  const confirmMove = async () => {
    if (!move?.coordinate) return;
    const { source, ids, coordinate, into } = move;
    const name = moveName.trim();
    if (needsMoveName && !name) {
      Alert.alert(
        "Name the exhibit",
        "Shared exhibits need a name, such as Reptile House.",
      );
      return;
    }

    setSaving(true);
    let createdId: string | null = null;

    try {
      let cleanupError = null;

      if (!into && movingAll) {
        // Everyone is moving, so the exhibit itself moves and keeps its name
        const [longitude, latitude] = coordinate;
        await updateLocation(source.id, { latitude, longitude });
      } else {
        let destination = into?.id ?? null;
        if (into && needsMoveName) {
          await updateLocation(into.id, renameChanges(into, name));
        }
        if (!destination) {
          const single = source.animals.find((a) => a.id === ids[0]);
          destination = createdId =
            ids.length > 1
              ? await createLocation(coordinate, name, null)
              : await createLocation(
                  coordinate,
                  `${single?.name} Exhibit`,
                  `Exhibit location for ${single?.name}.`,
                );
        }
        cleanupError = await relink(ids, destination);
        createdId = null;
        if (!cleanupError) await deleteIfUnused(source.id);
      }

      setMove(null);
      setReload((count) => count + 1);
      Alert.alert(
        cleanupError ? "Moved with a warning" : "Moved",
        cleanupError
          ? `An older location link could not be removed: ${cleanupError.message}`
          : `${ids.length} ${ids.length === 1 ? "animal" : "animals"} moved.`,
      );
    } catch (error: any) {
      if (createdId)
        await supabase.from("zoo_locations").delete().eq("id", createdId);
      Alert.alert("Move failed", error?.message ?? "Unable to move.");
    } finally {
      setSaving(false);
    }
  };

  const renameExhibit = async () => {
    const name = sheetName.trim();
    if (!editing || !name) return;
    setSaving(true);
    try {
      await updateLocation(editing.id, renameChanges(editing, name));
      setEditing(null);
      setReload((count) => count + 1);
      Alert.alert("Renamed", `The exhibit is now called ${name}.`);
    } catch (error: any) {
      Alert.alert("Rename failed", error?.message ?? "Unable to rename.");
    } finally {
      setSaving(false);
    }
  };

  const deleteExhibit = async (exhibit: Exhibit) => {
    setSaving(true);

    const { data, error } = await supabase
      .from("species_locations")
      .delete()
      .eq("location_id", exhibit.id)
      .select("species_id");

    if (error || !data?.length) {
      setSaving(false);
      Alert.alert(
        "Delete failed",
        error?.message ?? "You may not have permission to delete it.",
      );
      return;
    }

    await deleteIfUnused(exhibit.id);
    setEditing(null);
    setReload((count) => count + 1);
    setSaving(false);
    Alert.alert(
      "Exhibit deleted",
      "Its animals no longer have a location on the map.",
    );
  };

  const confirmDeleteExhibit = (exhibit: Exhibit) =>
    Alert.alert(
      "Delete this exhibit?",
      `These animals will be removed from the visitor map: ${listNames(exhibit.animals)}. Their animal records are kept.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => deleteExhibit(exhibit),
        },
      ],
    );

  const removeLocation = async () => {
    if (!speciesId || !savedId) return;
    setSaving(true);

    const { data, error } = await supabase
      .from("species_locations")
      .delete()
      .eq("species_id", speciesId)
      .select("location_id");

    if (error || !data?.length) {
      setSaving(false);
      Alert.alert(
        "Remove failed",
        error?.message ?? "You may not have permission to remove it.",
      );
      return;
    }

    await deleteIfUnused(savedId);
    setReload((count) => count + 1);
    setSaving(false);
    Alert.alert(
      "Removed",
      `${animalName} no longer has a location on the map.`,
    );
  };

  const confirmRemove = () =>
    Alert.alert(
      "Remove saved location?",
      `${animalName} will be removed from the visitor map.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: removeLocation },
      ],
    );

  if (loading || errorMessage) {
    return (
      <View style={s.center}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar style="dark" />
        {loading ? (
          <ActivityIndicator size="large" color={C.teal} />
        ) : (
          <>
            <Text style={s.error}>{errorMessage}</Text>
            <Pressable style={[s.primary, s.wide]} onPress={leave}>
              <Text style={s.primaryText}>Go Back</Text>
            </Pressable>
          </>
        )}
      </View>
    );
  }

  return (
    <View style={s.container}>
      <Stack.Screen
        options={{
          headerShown: false,
          gestureEnabled: !dirty && !saving && !editing && !move,
        }}
      />
      <StatusBar style="dark" />

      <MapLibreMap
        style={s.map}
        mapStyle={MAP_STYLE}
        onPress={(event: any) => {
          if (saving) return;
          const [longitude, latitude] = event.nativeEvent.lngLat;
          const point: Coordinate = [
            Number(longitude.toFixed(7)),
            Number(latitude.toFixed(7)),
          ];
          setNearby(null);
          if (move) {
            setMove({ ...move, coordinate: point, into: null });
            return;
          }
          if (joining) cancelJoin();
          setSelected(point);
        }}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{
            center: savedCoordinate ?? LOK_KAWI_COORDINATES,
            zoom: savedCoordinate ? 17 : ZOO_ZOOM,
          }}
        />

        {showExhibits && (
          <GeoJSONSource
            id="other-exhibits"
            data={{
              type: "FeatureCollection",
              features: dots
                .filter((e) => e.id !== (move ? move.into?.id : joining?.id))
                .map((exhibit) => ({
                  type: "Feature",
                  properties: { id: exhibit.id },
                  geometry: { type: "Point", coordinates: exhibit.coordinate },
                })),
            }}
            onPress={(event: any) => {
              event.stopPropagation(); // tapping a dot must not move the pin
              const id = event.nativeEvent.features?.[0]?.properties?.id;
              const exhibit = dots.find((item) => item.id === id) ?? null;
              if (!move) return setNearby(exhibit);
              if (exhibit && exhibit.id !== move.source.id) {
                setMove({
                  ...move,
                  coordinate: exhibit.coordinate,
                  into: exhibit,
                });
                setMoveName("");
              }
            }}
          >
            <Layer
              id="other-exhibit-dots"
              type="circle"
              style={{
                circleRadius: 7,
                circleColor: C.teal,
                circleOpacity: 0.55,
                circleStrokeWidth: 2,
                circleStrokeColor: C.white,
              }}
            />
          </GeoJSONSource>
        )}

        {pin && (
          <Marker id="selected-animal-location" lngLat={pin}>
            <View style={s.marker}>
              <MaterialCommunityIcons name="paw" size={20} color={C.white} />
            </View>
          </Marker>
        )}
      </MapLibreMap>

      <KeyboardAvoidingView
        style={s.overlay}
        behavior="padding"
        pointerEvents="box-none"
      >
        <SafeAreaView
          style={s.fill}
          edges={["top", "left", "right", "bottom"]}
          pointerEvents="box-none"
        >
          <View style={s.topArea}>
            <View style={s.header}>
              <Pressable
                style={s.back}
                onPress={requestLeave}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <Ionicons name="chevron-back" size={24} color={C.white} />
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text style={s.headerTitle}>Set Exhibit Location</Text>
                <Text style={s.headerSubtitle} numberOfLines={1}>
                  {animalName}
                </Text>
              </View>
            </View>
            {nearby && (
              <View style={s.nearby}>
                <View style={{ flex: 1 }}>
                  {!isAutoName(nearby) && (
                    <Text style={s.cardTitle}>{nearby.name}</Text>
                  )}
                  <Text style={s.nearbyText} numberOfLines={4}>
                    {listNames(nearby.animals)}
                  </Text>
                </View>
                <Pressable
                  style={s.edit}
                  onPress={() => openSheet(nearby)}
                  disabled={saving}
                  accessibilityRole="button"
                >
                  <Text style={s.editText}>Edit</Text>
                </Pressable>
                <Pressable
                  style={s.join}
                  onPress={() => joinExhibit(nearby)}
                  disabled={saving}
                  accessibilityRole="button"
                >
                  <Text style={s.primaryText}>Add here</Text>
                </Pressable>
                <Pressable
                  onPress={() => setNearby(null)}
                  hitSlop={12}
                  accessibilityLabel="Dismiss"
                >
                  <Ionicons name="close" size={18} color={C.muted} />
                </Pressable>
              </View>
            )}
          </View>

          <View style={s.bottomArea} pointerEvents="box-none">
            <Pressable
              style={s.roundButton}
              onPress={() => {
                setShowExhibits(!showExhibits);
                setNearby(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={
                showExhibits ? "Hide other exhibits" : "Show other exhibits"
              }
            >
              <Ionicons
                name={showExhibits ? "eye" : "eye-off"}
                size={24}
                color={C.teal}
              />
            </Pressable>
            <Pressable
              style={s.roundButton}
              onPress={() =>
                cameraRef.current?.easeTo({
                  center: LOK_KAWI_COORDINATES,
                  zoom: ZOO_ZOOM,
                  duration: 800,
                })
              }
              accessibilityRole="button"
              accessibilityLabel="Recenter on Lok Kawi Wildlife Park"
            >
              <MaterialCommunityIcons
                name="pine-tree"
                size={24}
                color={C.teal}
              />
            </Pressable>

            <View style={s.card}>
              {move ? (
                <>
                  <Text style={s.cardTitle}>
                    Moving {move.ids.length} of {move.source.animals.length}
                  </Text>
                  <Text style={s.cardText} numberOfLines={3}>
                    {listNames(
                      move.source.animals.filter((a) =>
                        move.ids.includes(a.id),
                      ),
                    )}
                  </Text>
                  <Text style={s.cardText}>
                    {move.into
                      ? `Into ${customName(move.into) || listNames(move.into.animals)}.`
                      : move.coordinate
                        ? "To the new pin. Tap the map to adjust it."
                        : "Tap the map for a new spot, or a dot to join that exhibit."}
                  </Text>
                  {needsMoveName && (
                    <TextInput
                      style={s.input}
                      value={moveName}
                      onChangeText={setMoveName}
                      placeholder="Exhibit name, e.g. Reptile House"
                      placeholderTextColor={C.muted}
                      maxLength={60}
                    />
                  )}
                  <Pressable
                    style={[
                      s.primary,
                      (!move.coordinate || saving) && s.disabled,
                    ]}
                    onPress={confirmMove}
                    disabled={!move.coordinate || saving}
                  >
                    <Text style={s.primaryText}>
                      {saving ? "Please wait..." : "Confirm Move"}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={s.remove}
                    onPress={cancelMove}
                    disabled={saving}
                  >
                    <Text style={s.cardText}>Cancel move</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Text style={s.cardTitle}>
                    {joining
                      ? "Joining shared exhibit"
                      : moved
                        ? "New position selected"
                        : savedCoordinate
                          ? customName(own) || "Saved location"
                          : "No location yet"}
                  </Text>
                  <Text style={s.cardText} numberOfLines={3}>
                    {shared
                      ? `Shared with ${listNames(others)}.`
                      : selected
                        ? `${selected[1].toFixed(5)}, ${selected[0].toFixed(5)}. Tap the map to move the pin.`
                        : "Tap the map to place the pin, or tap a dot to share an exhibit."}
                  </Text>
                  {needsJoinName && (
                    <TextInput
                      style={s.input}
                      value={exhibitName}
                      onChangeText={setExhibitName}
                      placeholder="Exhibit name, e.g. Reptile House"
                      placeholderTextColor={C.muted}
                      maxLength={60}
                    />
                  )}
                  <Pressable
                    style={[s.primary, (!dirty || saving) && s.disabled]}
                    onPress={handleSave}
                    disabled={!dirty || saving}
                  >
                    <Text style={s.primaryText}>
                      {saving
                        ? "Please wait..."
                        : moved && shared
                          ? "Choose Animals to Move"
                          : "Save Exhibit Location"}
                    </Text>
                  </Pressable>
                  {own && !joining && (shared || customName(own) !== "") && (
                    <Pressable
                      style={s.outline}
                      onPress={() => openSheet(own, moved ? [speciesId] : [])}
                      disabled={saving}
                    >
                      <Ionicons
                        name="create-outline"
                        size={16}
                        color={C.teal}
                      />
                      <Text style={s.editText}>Edit Exhibit</Text>
                    </Pressable>
                  )}
                  {joining && (
                    <Pressable
                      style={s.remove}
                      onPress={cancelJoin}
                      disabled={saving}
                    >
                      <Text style={s.cardText}>Cancel joining</Text>
                    </Pressable>
                  )}
                  {savedId && !joining && (
                    <Pressable
                      style={s.remove}
                      onPress={confirmRemove}
                      disabled={saving}
                    >
                      <Ionicons name="trash-outline" size={16} color={C.red} />
                      <Text style={s.removeText}>Remove {animalName} only</Text>
                    </Pressable>
                  )}
                </>
              )}
            </View>
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>

      {editing && (
        <KeyboardAvoidingView
          style={[s.overlay, s.sheetOverlay]}
          behavior="padding"
        >
          <Pressable
            style={s.backdrop}
            onPress={() => !saving && setEditing(null)}
            accessibilityLabel="Close"
          />
          <SafeAreaView style={s.sheet} edges={["bottom"]}>
            <View style={s.sheetHeader}>
              <Text style={[s.cardTitle, s.flex]}>Edit Exhibit</Text>
              <Pressable
                onPress={() => setEditing(null)}
                disabled={saving}
                hitSlop={12}
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={22} color={C.muted} />
              </Pressable>
            </View>

            <ScrollView style={s.sheetBody} keyboardShouldPersistTaps="handled">
              <Text style={s.label}>Name</Text>
              <View style={s.nameRow}>
                <TextInput
                  style={[s.input, s.nameInput]}
                  value={sheetName}
                  onChangeText={setSheetName}
                  placeholder="e.g. Reptile House"
                  placeholderTextColor={C.muted}
                  maxLength={60}
                />
                <Pressable
                  style={[
                    s.join,
                    (saving ||
                      !sheetName.trim() ||
                      sheetName.trim() === customName(editing)) &&
                      s.disabled,
                  ]}
                  onPress={renameExhibit}
                  disabled={
                    saving ||
                    !sheetName.trim() ||
                    sheetName.trim() === customName(editing)
                  }
                >
                  <Text style={s.primaryText}>Rename</Text>
                </Pressable>
              </View>

              <View style={s.listHeader}>
                <Text style={[s.label, s.flex]}>
                  Animals to move ({checked.length}/{editing.animals.length})
                </Text>
                <Pressable
                  hitSlop={10}
                  onPress={() =>
                    setChecked(
                      checked.length === editing.animals.length
                        ? []
                        : editing.animals.map((a) => a.id),
                    )
                  }
                >
                  <Text style={s.editText}>
                    {checked.length === editing.animals.length
                      ? "Clear"
                      : "Select all"}
                  </Text>
                </Pressable>
              </View>

              {editing.animals.map((animal) => {
                const isChecked = checked.includes(animal.id);
                return (
                  <Pressable
                    key={animal.id}
                    style={s.animalRow}
                    onPress={() => toggleChecked(animal.id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isChecked }}
                  >
                    <Ionicons
                      name={isChecked ? "checkbox" : "square-outline"}
                      size={22}
                      color={isChecked ? C.teal : C.muted}
                    />
                    <Text style={s.animalText}>{animal.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Pressable
              style={[
                s.primary,
                (checked.length === 0 || saving) && s.disabled,
              ]}
              onPress={startMove}
              disabled={checked.length === 0 || saving}
            >
              <Text style={s.primaryText}>
                Move Selected ({checked.length})
              </Text>
            </Pressable>
            <Pressable
              style={s.remove}
              onPress={() => confirmDeleteExhibit(editing)}
              disabled={saving}
            >
              <Ionicons name="trash-outline" size={16} color={C.red} />
              <Text style={s.removeText}>Delete exhibit</Text>
            </Pressable>
          </SafeAreaView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  // ==========================================
  // BASE LAYOUT
  // ==========================================
  container: { flex: 1, backgroundColor: C.pale },
  map: { flex: 1 },
  overlay: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  fill: { flex: 1, justifyContent: "space-between" },
  flex: { flex: 1 },
  wide: { alignSelf: "stretch" },

  // ==========================================
  // LOADING & ERROR STATES
  // ==========================================
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 14,
    backgroundColor: C.background,
  },
  error: { color: C.red, textAlign: "center", fontSize: 13 },

  // ==========================================
  // TOP AREA & HEADER
  // ==========================================
  topArea: { paddingHorizontal: 14, paddingTop: 8, gap: 8 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 10,
    borderRadius: 22,
    backgroundColor: C.teal,
    elevation: 6,
  },
  back: {
    width: 40,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { color: C.white, fontSize: 16, fontWeight: "900" },
  headerSubtitle: {
    color: C.white,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },

  // ==========================================
  // NEARBY LOCATION
  // ==========================================
  nearby: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: C.white,
    elevation: 4,
  },
  nearbyText: { flex: 1, color: C.text, fontSize: 12 },

  // ==========================================
  // BOTTOM AREA & MAP CONTROLS
  // ==========================================
  bottomArea: { paddingHorizontal: 14, paddingBottom: 12, gap: 10 },
  roundButton: {
    alignSelf: "flex-end",
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.white,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
  },

  // ==========================================
  // MAP MARKERS
  // ==========================================
  marker: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.orange,
    borderWidth: 3,
    borderColor: C.white,
    alignItems: "center",
    justifyContent: "center",
    elevation: 5,
  },

  // ==========================================
  // INFORMATION CARD
  // ==========================================
  card: {
    backgroundColor: C.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    elevation: 6,
  },
  cardTitle: { color: C.text, fontSize: 16, fontWeight: "900" },
  cardText: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },

  // ==========================================
  // PRIMARY & OUTLINE BUTTONS
  // ==========================================
  primary: {
    backgroundColor: C.teal,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 12,
  },
  primaryText: { color: C.white, fontSize: 13, fontWeight: "800" },
  disabled: { opacity: 0.5 },
  outline: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    paddingVertical: 12,
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.teal,
  },

  // ==========================================
  // EDIT & REMOVE ACTIONS
  // ==========================================
  edit: {
    borderWidth: 1,
    borderColor: C.teal,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  editText: { color: C.teal, fontSize: 13, fontWeight: "800" },
  remove: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    paddingTop: 14,
  },
  removeText: { color: C.red, fontSize: 13, fontWeight: "800" },

  // ==========================================
  // BOTTOM SHEET
  // ==========================================
  sheetOverlay: { justifyContent: "flex-end", backgroundColor: C.overlay },
  backdrop: { flex: 1, minHeight: 60 },
  sheet: {
    maxHeight: "85%",
    backgroundColor: C.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 14,
  },
  sheetHeader: { flexDirection: "row", alignItems: "center", marginBottom: 14 },
  sheetBody: { flexGrow: 0, flexShrink: 1 },

  // ==========================================
  // FORM FIELDS
  // ==========================================
  label: { color: C.text, fontSize: 13, fontWeight: "800" },
  input: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    padding: 12,
    fontSize: 13,
    color: C.text,
    marginTop: 10,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
    marginBottom: 18,
  },
  nameInput: { flex: 1, marginTop: 0 },

  // ==========================================
  // ANIMAL LIST
  // ==========================================
  listHeader: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
  animalRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 46,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  animalText: { flex: 1, color: C.text, fontSize: 14, fontWeight: "600" },

  // ==========================================
  // JOIN ACTION
  // ==========================================
  join: {
    backgroundColor: C.teal,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
});
