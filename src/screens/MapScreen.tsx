import walkingPaths from "@/data/lokKawiWalkingPaths.json";
import { supabase } from "@/lib/supabase";
import { buildWalkingGraph, findShortestWalkingRoute } from "@/walkingRoutes";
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
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import type { Coordinate } from "@/walkingRoutes";

const C = {
  teal: "#34857B",
  background: "#F5F7F8",
  white: "#FFFFFF",
  text: "#1C2B23",
  muted: "#8E9A94",
};

const LOK_KAWI_COORDINATES: [number, number] = [116.06925, 5.84942];

const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

type MapLocation = {
  id: string;
  name: string;
  description: string | null;
  location_type: string;
  latitude: number | string;
  longitude: number | string;
  species_locations: {
    species: {
      id: string;
      common_name: string;
      is_published: boolean;
    } | null;
  }[];
};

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

  const cameraRef = useRef<CameraRef | null>(null);

  const [hasLocationPermission, setHasLocationPermission] = useState<
    boolean | null
  >(null);

  const [locationStatus, setLocationStatus] = useState("");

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
  is_published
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

  const getAnimalName = (location: MapLocation) => {
    if (location.location_type !== "animal_exhibit") {
      return location.name;
    }

    return (
      location.species_locations
        ?.map((item) => item.species?.common_name)
        .filter(Boolean)
        .join(", ") || location.name
    );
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

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Zoo Map</Text>
        <Text style={styles.subtitle}>Explore Lok Kawi Wildlife Park</Text>
      </View>

      <View style={styles.mapContainer}>
        <MapLibreMap
          style={styles.map}
          mapStyle={MAP_STYLE}
          onDidFailLoadingMap={() => {
            console.error("Map failed to load");
          }}
          onDidFinishLoadingMap={() => {
            console.log("Map style loaded successfully");
          }}
        >
          <Camera
            ref={cameraRef}
            initialViewState={{
              center: LOK_KAWI_COORDINATES,
              zoom: 15.5,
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

            const facilityIcon = location.name.toLowerCase().includes("toilet")
              ? "🚻"
              : location.name.toLowerCase().includes("parking")
                ? "🅿️"
                : location.name.toLowerCase().includes("shelter")
                  ? "🛖"
                  : "📍";

            return (
              <Marker
                key={location.id}
                id={location.id}
                lngLat={[Number(location.longitude), Number(location.latitude)]}
                onPress={() => {
                  // Only update the information card.
                  // Keep the active navigation destination unchanged.
                  setSelectedLocation(location);
                }}
              >
                <View
                  style={[styles.marker, !isAnimal && styles.facilityMarker]}
                >
                  <Text style={styles.markerIcon}>
                    {isAnimal ? "🐾" : facilityIcon}
                  </Text>
                </View>
              </Marker>
            );
          })}
        </MapLibreMap>

        <Pressable style={styles.gpsButton} onPress={recenterMap}>
          <Text style={styles.gpsButtonText}>◎</Text>
        </Pressable>

        {!!locationStatus && (
          <View style={styles.gpsStatusCard}>
            <Text style={styles.statusText}>{locationStatus}</Text>
          </View>
        )}

        {loading && (
          <View style={styles.statusCard}>
            <ActivityIndicator size="small" color={C.teal} />
            <Text style={styles.statusText}>Loading zoo locations...</Text>
          </View>
        )}

        {!!errorMessage && (
          <View style={styles.statusCard}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        )}

        {selectedLocation && (
          <View style={styles.infoCard}>
            <Pressable
              style={styles.closeButton}
              onPress={() => setSelectedLocation(null)}
            >
              <Text style={styles.closeText}>✕</Text>
            </Pressable>

            <Text style={styles.infoLabel}>
              {selectedLocation.location_type === "animal_exhibit"
                ? "ANIMAL EXHIBIT"
                : "ZOO FACILITY"}
            </Text>

            <Text style={styles.infoTitle}>
              {getAnimalName(selectedLocation)}
            </Text>

            <Text style={styles.infoDescription}>
              {selectedLocation.description || selectedLocation.name}
            </Text>

            <Pressable
              style={styles.directionsButton}
              onPress={handleGetDirections}
            >
              <Text style={styles.directionsButtonText}>
                Get Walking Directions
              </Text>
            </Pressable>

            {!!routeMessage && (
              <Text style={styles.routeMessage}>
                {isNavigating && navigationDestination
                  ? `Navigating to ${getAnimalName(navigationDestination)}\n${routeMessage}`
                  : routeMessage}
              </Text>
            )}
          </View>
        )}
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerTitle}>Explore the zoo</Text>

        <Text style={styles.footerText}>
          Tap an animal marker to view its exhibit information. Locations are
          approximate prototype data.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.background,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 15,
    paddingBottom: 14,
  },
  title: {
    fontSize: 25,
    fontWeight: "900",
    color: C.text,
  },
  subtitle: {
    fontSize: 13,
    color: C.muted,
    marginTop: 4,
  },
  mapContainer: {
    flex: 1,
    width: "100%",
    overflow: "hidden",
    backgroundColor: "#E9F1F0",
  },
  map: {
    flex: 1,
  },
  marker: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: C.teal,
    borderWidth: 3,
    borderColor: C.white,
    alignItems: "center",
    justifyContent: "center",
    elevation: 5,
  },
  markerIcon: {
    fontSize: 20,
  },
  facilityMarker: {
    backgroundColor: "#D98B42",
  },
  statusCard: {
    position: "absolute",
    top: 15,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: C.white,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    elevation: 4,
  },
  statusText: {
    fontSize: 12,
    color: C.text,
  },
  errorText: {
    fontSize: 12,
    color: "#C0392B",
  },
  infoCard: {
    position: "absolute",
    bottom: 16,
    left: 16,
    right: 16,
    backgroundColor: C.white,
    borderRadius: 16,
    padding: 18,
    paddingRight: 45,
    elevation: 6,
  },
  closeButton: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: C.background,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: {
    color: C.muted,
    fontSize: 15,
    fontWeight: "700",
  },
  infoLabel: {
    color: C.teal,
    fontSize: 10,
    fontWeight: "800",
    marginBottom: 6,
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
    marginTop: 6,
  },
  footer: {
    backgroundColor: C.white,
    paddingHorizontal: 20,
    paddingVertical: 15,
  },
  footerTitle: {
    color: C.text,
    fontSize: 14,
    fontWeight: "800",
    marginBottom: 4,
  },
  footerText: {
    color: C.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  gpsButton: {
    position: "absolute",
    right: 16,
    bottom: 20,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.white,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    borderWidth: 1,
    borderColor: "#E2E8E5",
  },
  gpsButtonText: {
    fontSize: 28,
    color: C.teal,
    fontWeight: "700",
  },
  gpsStatusCard: {
    position: "absolute",
    top: 15,
    alignSelf: "center",
    backgroundColor: C.white,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    elevation: 4,
  },
  directionsButton: {
    backgroundColor: C.teal,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 14,
  },
  directionsButtonText: {
    color: C.white,
    fontSize: 13,
    fontWeight: "800",
  },
  routeMessage: {
    color: C.muted,
    fontSize: 12,
    marginTop: 8,
    textAlign: "center",
  },
});
