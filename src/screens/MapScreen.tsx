import walkingPaths from "@/data/lokKawiWalkingPaths.json";
import { supabase } from "@/lib/supabase";
import { buildWalkingGraph, findShortestWalkingRoute } from "@/walkingRoutes";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import {
  Camera,
  GeoJSONSource,
  Layer,
  LocationManager,
  Map as MapLibreMap,
  Marker,
  UserLocation,
  useCurrentPosition,
  type CameraRef,
} from "@maplibre/maplibre-react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { setStatusBarStyle } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type { Coordinate } from "@/walkingRoutes";

const C = {
  teal: "#34857B",
  pale: "#E9F1F0",
  orange: "#FF6A48",
  background: "#F7F6F2",
  white: "#FFFFFF",
  text: "#1C2B23",
  muted: "#718078",
  border: "#E5EAE8",
};

const LOK_KAWI_COORDINATES: [number, number] = [116.06925, 5.84942];
const ZOO_ZOOM = 15.5;

const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

type MapSpecies = {
  id: string;
  common_name: string;
  is_published: boolean;
  cover_image_url: string | null;
};

type MapLocation = {
  id: string;
  name: string;
  description: string | null;
  location_type: string;
  latitude: number | string;
  longitude: number | string;
  species_locations: {
    species: MapSpecies | null;
  }[];
};

function getPublishedSpecies(location: MapLocation): MapSpecies[] {
  return (location.species_locations ?? []).flatMap((item) =>
    item.species?.is_published ? [item.species] : [],
  );
}

function getAnimalName(location: MapLocation) {
  if (location.location_type !== "animal_exhibit") return location.name;

  const species = getPublishedSpecies(location);
  return species.length === 1 ? species[0].common_name : location.name;
}

function getMarkerIcon(
  location: MapLocation,
): keyof typeof MaterialCommunityIcons.glyphMap {
  if (location.location_type === "animal_exhibit") return "paw";

  const name = location.name.toLowerCase();

  if (name.includes("toilet")) return "toilet";
  if (name.includes("parking")) return "parking";
  if (name.includes("shelter")) return "home-roof";

  return "map-marker";
}

export default function MapScreen() {
  const [locations, setLocations] = useState<MapLocation[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<MapLocation | null>(
    null,
  );

  // Separate from the information card selection.
  const [navigationDestination, setNavigationDestination] =
    useState<MapLocation | null>(null);

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [walkingRoute, setWalkingRoute] = useState<{
    coordinates: Coordinate[];
    distanceMeters: number;
  } | null>(null);

  const [routeMessage, setRouteMessage] = useState("");
  const [isNavigating, setIsNavigating] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [discoveredIds, setDiscoveredIds] = useState<string[]>([]);

  const cameraRef = useRef<CameraRef | null>(null);

  const [hasLocationPermission, setHasLocationPermission] = useState<
    boolean | null
  >(null);

  const [locationStatus, setLocationStatus] = useState("");
  const { locate, request } = useLocalSearchParams<{
    locate?: string;
    request?: string;
  }>();
  const [mapReady, setMapReady] = useState(false);
  const handledRequest = useRef("");

  const currentPosition = useCurrentPosition({
    enabled: hasLocationPermission === true,
    minDisplacement: 5,
  });

  const walkingGraph = useMemo(() => {
    const normalizedWalkingPaths: Parameters<typeof buildWalkingGraph>[0] = {
      type: "FeatureCollection",
      features: walkingPaths.features.map((feature) => ({
        type: "Feature",
        properties: feature.properties,
        geometry: {
          type: "LineString",
          coordinates: feature.geometry.coordinates.map(
            (coordinate): Coordinate => [coordinate[0], coordinate[1]],
          ),
        },
      })),
    };

    return buildWalkingGraph(normalizedWalkingPaths);
  }, []);

  // Dark status bar icons, and reload discoveries each time the tab opens.
  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      setStatusBarStyle("dark");

      async function loadDiscoveries() {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        // Clear previous discovery data if nobody is signed in.
        if (!session) {
          if (isMounted) {
            setDiscoveredIds([]);
          }
          return;
        }

        const { data, error } = await supabase
          .from("user_species_collection")
          .select("species_id")
          .eq("user_id", session.user.id);

        if (error) {
          console.error("Failed to fetch discoveries:", error);
          return;
        }

        if (isMounted) {
          setDiscoveredIds((data ?? []).map((item) => item.species_id));
        }
      }

      loadDiscoveries();

      return () => {
        isMounted = false;
      };
    }, []),
  );

  useEffect(() => {
    let isMounted = true;

    const fetchLocations = async () => {
      setLoading(true);
      setErrorMessage("");

      const { data, error } = await (supabase as any)
        .from("zoo_locations")
        .select(
          `
          id,
          name,
          description,
          location_type,
          latitude,
          longitude,
          species_locations (
            species (
              id,
              common_name,
              is_published,
              cover_image_url
            )
          )
        `,
        )
        .eq("is_active", true);

      if (!isMounted) return;

      if (error) {
        console.error("Failed to fetch zoo locations:", error);
        setErrorMessage("Unable to load exhibit locations.");
        setLoading(false);
        return;
      }

      const visibleLocations = (data ?? []).filter((location: MapLocation) => {
        // Always keep active facilities.
        if (location.location_type !== "animal_exhibit") {
          return true;
        }

        // Only show animal exhibits linked to published species.
        return location.species_locations?.some(
          (item) => item.species?.is_published === true,
        );
      });

      setLocations(visibleLocations);
      setLoading(false);
    };

    fetchLocations();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    const requestLocationPermission = async () => {
      try {
        const granted = await LocationManager.requestPermissions();

        if (!isMounted) return;

        setHasLocationPermission(granted);

        if (!granted) {
          setLocationStatus(
            "Location permission denied. Enable it in your device settings to use GPS.",
          );
        } else {
          setLocationStatus("Finding your location...");
        }
      } catch (error) {
        console.error("Location permission error:", error);

        if (isMounted) {
          setHasLocationPermission(false);
          setLocationStatus("Unable to access your device location.");
        }
      }
    };

    requestLocationPermission();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (currentPosition && locationStatus === "Finding your location...") {
      setLocationStatus("");
    }
  }, [currentPosition, locationStatus]);

  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    if (!query) return [];

    return locations
      .filter((location) =>
        getPublishedSpecies(location).some((species) =>
          species.common_name.toLowerCase().includes(query),
        ),
      )
      .slice(0, 5);
  }, [locations, searchQuery]);

  const handleSearchSelect = (location: MapLocation) => {
    Keyboard.dismiss();
    setSearchQuery("");
    setSelectedLocation(location);

    cameraRef.current?.easeTo({
      center: [Number(location.longitude), Number(location.latitude)],
      zoom: 17,
      duration: 800,
    });
  };

  const recenterZoo = () => {
    cameraRef.current?.easeTo({
      center: LOK_KAWI_COORDINATES,
      zoom: ZOO_ZOOM,
      duration: 800,
    });
  };

  const recenterMap = () => {
    if (!currentPosition) {
      setLocationStatus("Waiting for your GPS location...");
      return;
    }

    const { longitude, latitude } = currentPosition.coords;

    cameraRef.current?.easeTo({
      center: [longitude, latitude],
      duration: 600,
    });

    setLocationStatus("");
  };

  // Start navigation to the currently selected information-card location.
  const handleGetDirections = () => {
    if (!selectedLocation) return;

    setNavigationDestination(selectedLocation);
    setIsNavigating(true);

    if (!currentPosition) {
      setWalkingRoute(null);
      setRouteMessage(
        hasLocationPermission === false
          ? "Enable location permission to calculate a route."
          : "Waiting for your GPS location...",
      );
    }
  };

  const stopNavigation = () => {
    setIsNavigating(false);
    setNavigationDestination(null);
    setWalkingRoute(null);
    setRouteMessage("");
  };

  // Recalculate only for the active navigation destination.
  // Changing the information card does not change this destination.
  useEffect(() => {
    if (!isNavigating || !navigationDestination) return;

    if (!currentPosition) {
      setWalkingRoute(null);
      setRouteMessage(
        hasLocationPermission === false
          ? "Enable location permission to calculate a route."
          : "Waiting for your GPS location...",
      );
      return;
    }

    const start: Coordinate = [
      currentPosition.coords.longitude,
      currentPosition.coords.latitude,
    ];

    const destination: Coordinate = [
      Number(navigationDestination.longitude),
      Number(navigationDestination.latitude),
    ];

    const route = findShortestWalkingRoute(walkingGraph, start, destination);

    if (!route) {
      setWalkingRoute(null);
      setRouteMessage(
        "No walking route found. Your location or destination may be too far from a mapped path.",
      );
      return;
    }

    setWalkingRoute(route);

    const distance =
      route.distanceMeters < 1000
        ? `${Math.round(route.distanceMeters)} m`
        : `${(route.distanceMeters / 1000).toFixed(2)} km`;

    setRouteMessage(`Walking distance: ${distance}`);
  }, [
    isNavigating,
    navigationDestination,
    currentPosition?.coords.latitude,
    currentPosition?.coords.longitude,
    walkingGraph,
    hasLocationPermission,
  ]);

  useEffect(() => {
    if (!locate || !request || !mapReady || loading || errorMessage) return;
    if (handledRequest.current === request) return;
    handledRequest.current = request;

    const target = locations.find((location) =>
      getPublishedSpecies(location).some((species) => species.id === locate),
    );

    if (!target) {
      Alert.alert("Not on the map yet", "This exhibit hasn't been added.");
      return;
    }

    setSearchQuery("");
    setSelectedLocation(target);
    setNavigationDestination({ ...target }); // new object recalculates the route
    setIsNavigating(true);

    cameraRef.current?.easeTo({
      center: [Number(target.longitude), Number(target.latitude)],
      zoom: 17,
      duration: 800,
    });
  }, [locate, request, mapReady, loading, errorMessage, locations]);

  const selectedSpecies = selectedLocation
    ? getPublishedSpecies(selectedLocation)
    : [];

  return (
    <View style={s.container}>
      <MapLibreMap
        style={s.map}
        mapStyle={MAP_STYLE}
        onDidFailLoadingMap={() => {
          console.error("Map failed to load");
        }}
        onDidFinishLoadingMap={() => {
          setMapReady(true);
          console.log("Map style loaded successfully");
        }}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{
            center: LOK_KAWI_COORDINATES,
            zoom: ZOO_ZOOM,
          }}
        />

        {walkingRoute && (
          <GeoJSONSource
            id="walking-route-source"
            data={{
              type: "Feature",
              properties: {},
              geometry: {
                type: "LineString",
                coordinates: walkingRoute.coordinates,
              },
            }}
          >
            <Layer
              id="walking-route-line"
              type="line"
              style={{
                lineColor: C.teal,
                lineWidth: 5,
                lineOpacity: 0.9,
                lineCap: "round",
                lineJoin: "round",
              }}
            />
          </GeoJSONSource>
        )}

        {hasLocationPermission && <UserLocation animated accuracy />}

        {locations.map((location) => {
          const isAnimal = location.location_type === "animal_exhibit";
          const isSelected = selectedLocation?.id === location.id;

          return (
            <Marker
              key={location.id}
              id={location.id}
              lngLat={[Number(location.longitude), Number(location.latitude)]}
              onPress={() => {
                // Only update the information card.
                // Keep the active navigation destination unchanged.
                Keyboard.dismiss();
                setSearchQuery("");
                setSelectedLocation(location);
              }}
            >
              <View
                style={[
                  s.marker,
                  !isAnimal && s.facilityMarker,
                  isSelected && s.selectedMarker,
                ]}
              >
                <MaterialCommunityIcons
                  name={getMarkerIcon(location)}
                  size={20}
                  color={C.white}
                />

                {isAnimal && getPublishedSpecies(location).length > 1 && (
                  <View style={s.countBadge}>
                    <Text style={s.countText}>
                      {getPublishedSpecies(location).length}
                    </Text>
                  </View>
                )}
              </View>
            </Marker>
          );
        })}
      </MapLibreMap>

      {/* Everything floating above the map */}
      <SafeAreaView
        style={s.overlay}
        edges={["top", "left", "right"]}
        pointerEvents="box-none"
      >
        <View style={s.topArea} pointerEvents="box-none">
          <View style={s.header}>
            <Image
              source={require("../../assets/branding/lokkawi-logo.jpeg")}
              style={s.logo}
              resizeMode="contain"
            />
            <View style={s.searchBar}>
              <Ionicons name="search" size={18} color={C.muted} />
              <TextInput
                style={s.searchInput}
                placeholder="Find an animal..."
                placeholderTextColor={C.muted}
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoCorrect={false}
                returnKeyType="search"
              />
              {!!searchQuery && (
                <Pressable
                  onPress={() => setSearchQuery("")}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                >
                  <Ionicons name="close-circle" size={18} color={C.muted} />
                </Pressable>
              )}
            </View>
          </View>

          {!!searchQuery.trim() && (
            <View style={s.results}>
              {searchResults.length === 0 ? (
                <Text style={s.noResult}>
                  {loading ? "Loading..." : "No animal found on the map."}
                </Text>
              ) : (
                searchResults.map((location) => (
                  <Pressable
                    key={location.id}
                    style={s.resultRow}
                    onPress={() => handleSearchSelect(location)}
                  >
                    <Ionicons name="paw" size={16} color={C.teal} />
                    <Text style={s.resultText} numberOfLines={1}>
                      {getPublishedSpecies(location).length > 1
                        ? `${
                            getPublishedSpecies(location).find((s) =>
                              s.common_name
                                .toLowerCase()
                                .includes(searchQuery.trim().toLowerCase()),
                            )?.common_name
                          } (${location.name})`
                        : getAnimalName(location)}
                    </Text>
                  </Pressable>
                ))
              )}
            </View>
          )}

          {loading ? (
            <View style={s.statusCard}>
              <ActivityIndicator size="small" color={C.teal} />
              <Text style={s.statusText}>Loading zoo locations...</Text>
            </View>
          ) : errorMessage ? (
            <View style={s.statusCard}>
              <Text style={s.errorText}>{errorMessage}</Text>
            </View>
          ) : locationStatus ? (
            <View style={s.statusCard}>
              <Text style={s.statusText}>{locationStatus}</Text>
            </View>
          ) : null}
        </View>

        <View style={s.bottomArea} pointerEvents="box-none">
          <Pressable
            style={s.roundButton}
            onPress={recenterZoo}
            accessibilityRole="button"
            accessibilityLabel="Recenter on Lok Kawi Wildlife Park"
          >
            <MaterialCommunityIcons name="pine-tree" size={24} color={C.teal} />
          </Pressable>

          <Pressable
            style={s.roundButton}
            onPress={recenterMap}
            accessibilityRole="button"
            accessibilityLabel="Go to my location"
          >
            <Ionicons name="locate" size={24} color={C.teal} />
          </Pressable>

          {isNavigating && navigationDestination && (
            <View style={s.navBar}>
              <View style={{ flex: 1 }}>
                <Text style={s.navTitle} numberOfLines={1}>
                  Navigating to {getAnimalName(navigationDestination)}
                </Text>
                <Text style={s.navMessage}>{routeMessage}</Text>
              </View>

              <Pressable
                style={s.exitButton}
                onPress={stopNavigation}
                accessibilityRole="button"
                accessibilityLabel="Exit navigation"
              >
                <Ionicons name="close" size={16} color={C.white} />
                <Text style={s.exitText}>Exit</Text>
              </Pressable>
            </View>
          )}

          {selectedLocation && (
            <View style={s.infoCard}>
              <View style={s.infoHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={s.infoLabel}>
                    {selectedLocation.location_type === "animal_exhibit"
                      ? "ANIMAL EXHIBIT"
                      : "ZOO FACILITY"}
                  </Text>
                  <Text style={s.infoTitle}>
                    {getAnimalName(selectedLocation)}
                  </Text>
                </View>

                <Pressable
                  style={s.closeButton}
                  onPress={() => setSelectedLocation(null)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                >
                  <Ionicons name="close" size={18} color={C.muted} />
                </Pressable>
              </View>

              <Text style={s.infoDescription} numberOfLines={3}>
                {selectedLocation.description || selectedLocation.name}
              </Text>

              {selectedSpecies.length > 0 && (
                <ScrollView style={s.speciesList} nestedScrollEnabled>
                  {selectedSpecies.map((species) => {
                    const discovered = discoveredIds.includes(species.id);

                    return (
                      <View key={species.id} style={s.speciesRow}>
                        <View style={s.speciesImageBox}>
                          {species.cover_image_url ? (
                            <Image
                              source={{ uri: species.cover_image_url }}
                              style={[
                                s.speciesImage,
                                !discovered && s.lockedImage,
                              ]}
                              resizeMode="cover"
                            />
                          ) : (
                            <Ionicons name="paw" size={24} color={C.teal} />
                          )}
                        </View>

                        <Text style={s.speciesName} numberOfLines={2}>
                          {species.common_name}
                        </Text>

                        <Pressable
                          style={[
                            s.infoButton,
                            !discovered && s.disabledButton,
                          ]}
                          disabled={!discovered}
                          onPress={() =>
                            router.push({
                              pathname: "/animal/[id]",
                              params: { id: species.id },
                            })
                          }
                          accessibilityRole="button"
                          accessibilityState={{ disabled: !discovered }}
                        >
                          {!discovered && (
                            <Ionicons
                              name="lock-closed"
                              size={12}
                              color={C.muted}
                            />
                          )}
                          <Text
                            style={[
                              s.infoButtonText,
                              !discovered && s.disabledText,
                            ]}
                          >
                            {discovered ? "View info" : "Scan to unlock"}
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </ScrollView>
              )}

              <Pressable
                style={s.directionsButton}
                onPress={handleGetDirections}
              >
                <Ionicons name="walk" size={17} color={C.white} />
                <Text style={s.directionsButtonText}>
                  Get Walking Directions
                </Text>
              </Pressable>

              <Text style={s.approximate}>Location is approximate.</Text>
            </View>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  // ==========================================
  // BASE LAYOUT
  // ==========================================
  container: {
    flex: 1,
    backgroundColor: C.pale,
  },
  map: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: "space-between",
  },

  // ==========================================
  // TOP AREA & HEADER
  // ==========================================
  topArea: {
    paddingHorizontal: 14,
    paddingTop: 8,
    gap: 8,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 22,
    backgroundColor: C.teal,
    elevation: 6,
  },
  logo: {
    width: 90,
    height: 50,
  },

  // ==========================================
  // SEARCH BAR & RESULTS
  // ==========================================
  searchBar: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: C.white,
  },
  searchInput: {
    flex: 1,
    color: C.text,
    fontSize: 13,
    paddingVertical: 0,
  },
  results: {
    backgroundColor: C.white,
    borderRadius: 16,
    paddingHorizontal: 14,
    elevation: 6,
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 46,
  },
  resultText: {
    flex: 1,
    color: C.text,
    fontSize: 13,
    fontWeight: "700",
  },
  noResult: {
    color: C.muted,
    fontSize: 13,
    paddingVertical: 14,
  },

  // ==========================================
  // STATUS & ERROR MESSAGES
  // ==========================================
  statusCard: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: C.white,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    elevation: 4,
  },
  statusText: {
    flexShrink: 1,
    fontSize: 12,
    color: C.text,
  },
  errorText: {
    fontSize: 12,
    color: "#C0392B",
  },

  // ==========================================
  // BOTTOM AREA & MAP CONTROLS
  // ==========================================
  bottomArea: {
    paddingHorizontal: 14,
    paddingBottom: 12,
    gap: 10,
  },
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
    backgroundColor: C.teal,
    borderWidth: 3,
    borderColor: C.white,
    alignItems: "center",
    justifyContent: "center",
    elevation: 5,
  },
  facilityMarker: {
    backgroundColor: "#D98B42",
  },
  selectedMarker: {
    backgroundColor: C.orange,
  },

  // ==========================================
  // INFORMATION CARD
  // ==========================================
  infoCard: {
    backgroundColor: C.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    elevation: 6,
  },
  infoHeader: {
    flexDirection: "row",
    gap: 10,
  },
  closeButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: C.background,
    alignItems: "center",
    justifyContent: "center",
  },
  infoLabel: {
    color: C.teal,
    fontSize: 10,
    fontWeight: "800",
    marginBottom: 4,
  },
  infoTitle: {
    color: C.text,
    fontSize: 18,
    fontWeight: "900",
  },
  infoDescription: {
    color: C.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },

  // ==========================================
  // SPECIES LIST & IMAGES
  // ==========================================
  speciesList: {
    maxHeight: 150,
    flexGrow: 0,
    marginTop: 10,
  },
  speciesRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 4,
  },
  speciesImageBox: {
    width: 62,
    height: 62,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: C.pale,
    alignItems: "center",
    justifyContent: "center",
  },
  speciesImage: {
    width: "100%",
    height: "100%",
  },
  lockedImage: {
    opacity: 0.45,
  },
  speciesName: {
    flex: 1,
    color: C.text,
    fontSize: 13,
    fontWeight: "800",
  },

  // ==========================================
  // INFORMATION & ACTION BUTTONS
  // ==========================================
  infoButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: C.pale,
  },
  infoButtonText: {
    color: C.teal,
    fontSize: 12,
    fontWeight: "800",
  },
  disabledButton: {
    backgroundColor: "#EDEFEE",
  },
  disabledText: {
    color: C.muted,
  },
  directionsButton: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    backgroundColor: C.teal,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 12,
  },
  directionsButtonText: {
    color: C.white,
    fontSize: 13,
    fontWeight: "800",
  },

  // ==========================================
  // ROUTE INFORMATION & DISCLAIMERS
  // ==========================================
  routeMessage: {
    color: C.muted,
    fontSize: 12,
    marginTop: 8,
    textAlign: "center",
  },
  approximate: {
    color: C.muted,
    fontSize: 10,
    marginTop: 8,
    textAlign: "center",
  },

  // ==========================================
  // COUNT BADGE
  // ==========================================
  countBadge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: C.text,
    alignItems: "center",
    justifyContent: "center",
  },
  countText: { color: C.white, fontSize: 10, fontWeight: "800" },

  // ==========================================
  // NAVIGATION BAR & ACTIVE ROUTE
  // ==========================================
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 18,
    backgroundColor: C.white,
    elevation: 6,
  },
  navTitle: {
    color: C.text,
    fontSize: 13,
    fontWeight: "800",
  },
  navMessage: {
    color: C.muted,
    fontSize: 12,
    marginTop: 2,
  },
  exitButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: C.orange,
  },
  exitText: {
    color: C.white,
    fontSize: 13,
    fontWeight: "800",
  },
});
