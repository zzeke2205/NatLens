import { supabase } from "@/lib/supabase";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";

type Animal = {
  id: string;
  name: string;
  habitat: string | null;
};

const C = {
  teal: "#34857B",
  background: "#F5F7F8",
  white: "#FFFFFF",
  text: "#1C2B23",
  muted: "#8E9A94",
  border: "#E5EAE8",
};

export default function MapScreen() {
  const router = useRouter();

  const [animals, setAnimals] = useState<Animal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadAnimals() {
      setLoading(true);
      setError(null);

      const { data, error } = await supabase
        .from("species")
        .select("id, common_name, habitat")
        .eq("is_published", true)
        .order("common_name");

      if (error) {
        console.error("Failed to load map animals:", error.message);
        setError("Unable to load animal habitats.");
        setAnimals([]);
      } else {
        setAnimals(
          (data ?? []).map((animal) => ({
            id: animal.id,
            name: animal.common_name,
            habitat: animal.habitat,
          })),
        );
      }

      setLoading(false);
    }

    loadAnimals();
  }, []);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>Zoo Map</Text>
        <Text style={styles.subtitle}>
          Explore the zoo and find your next discovery.
        </Text>
      </View>

      <View style={styles.mapPlaceholder}>
        <Text style={styles.mapIcon}>🗺️</Text>
        <Text style={styles.cardTitle}>Your zoo map will appear here</Text>
        <Text style={styles.bodyCenter}>
          An interactive zoo map can be connected later.
        </Text>

        <Text style={[styles.pin, { top: 18, left: 20 }]}>🐅</Text>
        <Text style={[styles.pin, { bottom: 18, right: 28 }]}>🐘</Text>
        <Text style={[styles.pin, { top: 28, right: 40 }]}>🐢</Text>
      </View>

      <Text style={styles.sectionTitle}>Animal habitats</Text>

      {loading ? (
        <ActivityIndicator size="large" color={C.teal} style={styles.loading} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : animals.length > 0 ? (
        animals.map((animal, index) => (
          <TouchableOpacity
            key={animal.id}
            style={styles.locationRow}
            onPress={() =>
              router.push({
                pathname: "/animal/[id]",
                params: { id: animal.id },
              })
            }
          >
            <View style={styles.number}>
              <Text style={styles.numberText}>{index + 1}</Text>
            </View>

            <View style={styles.animalInfo}>
              <Text style={styles.cardTitle}>{animal.name}</Text>
              <Text style={styles.muted}>
                {animal.habitat ?? "Unknown habitat"} · Sample location
              </Text>
            </View>

            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>
        ))
      ) : (
        <Text style={styles.muted}>
          No published animals are available yet.
        </Text>
      )}

      <Text style={styles.note}>
        Map locations are placeholders, not verified zoo directions.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.background,
  },
  content: {
    padding: 22,
    paddingBottom: 35,
  },
  header: {
    marginBottom: 22,
  },
  title: {
    fontSize: 27,
    fontWeight: "900",
    color: C.text,
  },
  subtitle: {
    fontSize: 13,
    color: C.muted,
    marginTop: 5,
  },
  mapPlaceholder: {
    height: 230,
    backgroundColor: "#E9F1F0",
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 25,
    position: "relative",
    overflow: "hidden",
  },
  mapIcon: {
    fontSize: 38,
    marginBottom: 10,
  },
  cardTitle: {
    color: C.text,
    fontSize: 14,
    fontWeight: "800",
  },
  bodyCenter: {
    color: C.muted,
    fontSize: 12,
    textAlign: "center",
    marginTop: 8,
    paddingHorizontal: 25,
  },
  pin: {
    position: "absolute",
    fontSize: 25,
  },
  sectionTitle: {
    color: C.text,
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 14,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  number: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#E9F1F0",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  numberText: {
    color: C.teal,
    fontWeight: "900",
  },
  animalInfo: {
    flex: 1,
  },
  muted: {
    color: C.muted,
    fontSize: 12,
    marginTop: 4,
  },
  arrow: {
    color: C.teal,
    fontSize: 25,
    marginLeft: 8,
  },
  loading: {
    marginVertical: 25,
  },
  error: {
    color: "#FF6A48",
    marginVertical: 15,
  },
  note: {
    color: C.muted,
    fontSize: 11,
    textAlign: "center",
    marginTop: 15,
  },
});
