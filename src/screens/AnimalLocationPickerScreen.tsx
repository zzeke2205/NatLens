import { supabase } from "@/lib/supabase";
import {
    Camera,
    Map as MapLibreMap,
    Marker,
    type CameraRef,
} from "@maplibre/maplibre-react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Pressable,
    SafeAreaView,
    StyleSheet,
    Text,
    View,
} from "react-native";

const C = {
  teal: "#34857B",
  background: "#F5F7F8",
  white: "#FFFFFF",
  text: "#1C2B23",
  muted: "#8E9A94",
};

const LOK_KAWI_COORDINATES: [number, number] = [116.06925, 5.84942];
const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

type ExistingLocation = {
  id: string;
  name: string;
  description: string | null;
  latitude: number | string;
  longitude: number | string;
};

export default function AnimalLocationPickerScreen() {
  const { speciesId } = useLocalSearchParams<{ speciesId: string }>();

  const cameraRef = useRef<CameraRef | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [animalName, setAnimalName] = useState("");
  const [existingLocation, setExistingLocation] =
    useState<ExistingLocation | null>(null);
  const [selectedCoordinate, setSelectedCoordinate] = useState<
    [number, number] | null
  >(null);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let mounted = true;

    const loadPickerData = async () => {
      if (!speciesId) {
        setErrorMessage("Animal ID is missing.");
        setLoading(false);
        return;
      }

      const { data: staff, error: staffError } = await supabase.rpc("is_staff");

      if (!mounted) return;

      if (staffError || !staff) {
        setIsStaff(false);
        setLoading(false);
        return;
      }

      setIsStaff(true);

      const { data: animal, error: animalError } = await supabase
        .from("species")
        .select("id, common_name")
        .eq("id", speciesId)
        .single();

      if (!mounted) return;

      if (animalError || !animal) {
        setErrorMessage("Unable to load the selected animal.");
        setLoading(false);
        return;
      }

      setAnimalName(animal.common_name);

      const { data: links, error: linkError } = await supabase
        .from("species_locations")
        .select("location_id")
        .eq("species_id", speciesId)
        .limit(1);

      if (!mounted) return;

      if (linkError) {
        setErrorMessage("Unable to load the existing exhibit location.");
        setLoading(false);
        return;
      }

      if (links && links.length > 0) {
        const { data: location, error: locationError } = await supabase
          .from("zoo_locations")
          .select("id, name, description, latitude, longitude")
          .eq("id", links[0].location_id)
          .single();

        if (!mounted) return;

        if (locationError || !location) {
          setErrorMessage("Unable to load the saved coordinates.");
          setLoading(false);
          return;
        }

        const savedLocation = location as ExistingLocation;

        setExistingLocation(savedLocation);

        setSelectedCoordinate([
          Number(savedLocation.longitude),
          Number(savedLocation.latitude),
        ]);
      }

      setLoading(false);
    };

    loadPickerData();

    return () => {
      mounted = false;
    };
  }, [speciesId]);

  useEffect(() => {
    if (!existingLocation) return;

    cameraRef.current?.easeTo({
      center: [
        Number(existingLocation.longitude),
        Number(existingLocation.latitude),
      ],
      duration: 600,
    });
  }, [existingLocation]);

  const handleMapPress = (event: any) => {
    if (saving) return;

    const [longitude, latitude] = event.nativeEvent.lngLat;

    setSelectedCoordinate([
      Number(longitude.toFixed(7)),
      Number(latitude.toFixed(7)),
    ]);
  };

  const saveLocation = async () => {
    if (!speciesId || !selectedCoordinate) {
      Alert.alert(
        "Location required",
        "Please tap the map to select an exhibit position.",
      );
      return;
    }

    setSaving(true);
    setErrorMessage("");

    const [longitude, latitude] = selectedCoordinate;

    // Check whether this location is shared with another animal.
    let locationId = existingLocation?.id ?? null;

    if (existingLocation) {
      const { data: linkedSpecies, error: linkedSpeciesError } = await supabase
        .from("species_locations")
        .select("species_id")
        .eq("location_id", existingLocation.id);

      if (linkedSpeciesError) {
        setSaving(false);
        Alert.alert("Save failed", linkedSpeciesError.message);
        return;
      }

      const isShared = (linkedSpecies ?? []).some(
        (item) => item.species_id !== speciesId,
      );

      if (isShared) {
        locationId = null;
      }
    }

    // Update an existing location if it belongs only to this animal.
    if (locationId) {
      const { error } = await supabase
        .from("zoo_locations")
        .update({
          name: `${animalName} Exhibit`,
          latitude,
          longitude,
          location_type: "animal_exhibit",
          is_active: true,
        })
        .eq("id", locationId);

      if (error) {
        setSaving(false);
        Alert.alert("Save failed", error.message);
        return;
      }
    } else {
      // Otherwise create a separate location for this animal.
      const { data: newLocation, error } = await supabase
        .from("zoo_locations")
        .insert({
          name: `${animalName} Exhibit`,
          description: `Exhibit location for ${animalName}.`,
          location_type: "animal_exhibit",
          latitude,
          longitude,
          is_active: true,
        })
        .select("id")
        .single();

      if (error || !newLocation) {
        setSaving(false);
        Alert.alert(
          "Save failed",
          error?.message ?? "Unable to create the exhibit location.",
        );
        return;
      }

      locationId = newLocation.id;
    }

    // Check whether this animal already has a relationship to this location.
    const { data: existingLink, error: existingLinkError } = await supabase
      .from("species_locations")
      .select("id")
      .eq("species_id", speciesId)
      .eq("location_id", locationId)
      .maybeSingle();

    if (existingLinkError) {
      setSaving(false);
      Alert.alert("Save failed", existingLinkError.message);
      return;
    }

    if (!existingLink) {
      const { error } = await supabase.from("species_locations").insert({
        species_id: speciesId,
        location_id: locationId,
      });

      if (error) {
        // Remove the newly created location if linking failed.
        if (!existingLocation || locationId !== existingLocation.id) {
          await supabase.from("zoo_locations").delete().eq("id", locationId);
        }

        setSaving(false);
        Alert.alert("Save failed", error.message);
        return;
      }
    }

    // Remove any older links for this animal, keeping the selected location.
    const { error: cleanupError } = await supabase
      .from("species_locations")
      .delete()
      .eq("species_id", speciesId)
      .neq("location_id", locationId);

    setSaving(false);

    if (cleanupError) {
      Alert.alert(
        "Location saved with warning",
        "The new location was saved, but an older location link could not be removed: " +
          cleanupError.message,
      );
      return;
    }

    Alert.alert("Success", `${animalName}'s exhibit location has been saved.`, [
      {
        text: "OK",
        onPress: () => router.replace("/staff/animals"),
      },
    ]);
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={C.teal} />
        <Text style={styles.muted}>Loading animal location...</Text>
      </View>
    );
  }

  if (!isStaff) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Access Denied</Text>
        <Text style={styles.muted}>
          You do not have permission to manage exhibit locations.
        </Text>
        <Pressable
          style={styles.button}
          onPress={() => router.replace("/staff/animals")}
        >
          <Text style={styles.buttonText}>Back to Animal Management</Text>
        </Pressable>
      </View>
    );
  }

  if (errorMessage) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{errorMessage}</Text>
        <Pressable style={styles.button} onPress={() => router.back()}>
          <Text style={styles.buttonText}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Set Exhibit Location</Text>
        <Text style={styles.subtitle}>{animalName}</Text>
        <Text style={styles.instruction}>
          Tap the map to select the approximate exhibit position.
        </Text>
      </View>

      <View style={styles.mapContainer}>
        <MapLibreMap
          style={styles.map}
          mapStyle={MAP_STYLE}
          onPress={handleMapPress}
        >
          <Camera
            ref={cameraRef}
            initialViewState={{
              center: LOK_KAWI_COORDINATES,
              zoom: 15.5,
            }}
          />

          {selectedCoordinate && (
            <Marker id="selected-animal-location" lngLat={selectedCoordinate}>
              <View style={styles.marker}>
                <Text style={styles.markerText}>🐾</Text>
              </View>
            </Marker>
          )}
        </MapLibreMap>
      </View>

      <View style={styles.footer}>
        <Text style={styles.coordinateLabel}>
          {existingLocation ? "EXISTING LOCATION" : "NEW LOCATION"}
        </Text>

        {selectedCoordinate ? (
          <Text style={styles.coordinates}>
            Longitude: {selectedCoordinate[0]}
            {"\n"}
            Latitude: {selectedCoordinate[1]}
          </Text>
        ) : (
          <Text style={styles.muted}>
            No position selected. Tap the map to choose one.
          </Text>
        )}

        <Pressable
          style={[
            styles.button,
            (!selectedCoordinate || saving) && styles.disabledButton,
          ]}
          onPress={saveLocation}
          disabled={!selectedCoordinate || saving}
        >
          <Text style={styles.buttonText}>
            {saving ? "Saving Location..." : "Save Exhibit Location"}
          </Text>
        </Pressable>

        <Pressable
          style={styles.cancelButton}
          onPress={() => router.back()}
          disabled={saving}
        >
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.background,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    backgroundColor: C.background,
  },
  header: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: C.white,
  },
  title: {
    fontSize: 22,
    fontWeight: "900",
    color: C.text,
  },
  subtitle: {
    fontSize: 15,
    fontWeight: "800",
    color: C.teal,
    marginTop: 4,
  },
  instruction: {
    fontSize: 12,
    color: C.muted,
    marginTop: 7,
  },
  mapContainer: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: "#E9F1F0",
  },
  map: {
    flex: 1,
  },
  marker: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.teal,
    borderWidth: 3,
    borderColor: C.white,
    justifyContent: "center",
    alignItems: "center",
    elevation: 5,
  },
  markerText: {
    fontSize: 21,
  },
  footer: {
    backgroundColor: C.white,
    padding: 18,
  },
  coordinateLabel: {
    fontSize: 10,
    fontWeight: "900",
    color: C.teal,
    marginBottom: 6,
  },
  coordinates: {
    fontSize: 12,
    lineHeight: 20,
    color: C.text,
  },
  muted: {
    fontSize: 13,
    color: C.muted,
    textAlign: "center",
    marginTop: 8,
  },
  button: {
    backgroundColor: C.teal,
    padding: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 14,
  },
  disabledButton: {
    opacity: 0.5,
  },
  buttonText: {
    color: C.white,
    fontWeight: "800",
    fontSize: 13,
  },
  cancelButton: {
    padding: 12,
    alignItems: "center",
    marginTop: 4,
  },
  cancelText: {
    color: C.muted,
    fontWeight: "700",
  },
  errorText: {
    color: "#C0392B",
    textAlign: "center",
    fontSize: 13,
  },
});
