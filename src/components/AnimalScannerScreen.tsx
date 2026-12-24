import { discoverSpeciesFromQR } from "@/lib/speciesDiscovery";
import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import AnimalScanner from "./AnimalScanner";

type AnimalScannerScreenProps = {
  onBack: () => void;
  onOpenZooDex: () => void;
};

const C = {
  bg: "#F7FAF8",
  white: "#FFFFFF",
  text: "#1C2B23",
  muted: "#8E9A94",
  border: "#E5EAE8",
  teal: "#34857B",
  pale: "#E9F1F0",
};

export default function AnimalScannerScreen({
  onBack,
  onOpenZooDex,
}: AnimalScannerScreenProps) {
  const [qrScannerActive, setQrScannerActive] = useState(false);
  const [discoveredSpecies, setDiscoveredSpecies] = useState<any>(null);
  const [isAlreadyDiscovered, setIsAlreadyDiscovered] = useState(false);
  const [unlockedCosmetics, setUnlockedCosmetics] = useState<any[]>([]);
  const [cosmeticError, setCosmeticError] = useState<string | null>(null);

  const handleQRCodeScanned = async (data: string) => {
    setQrScannerActive(false);

    try {
      const result = await discoverSpeciesFromQR(data);

      setDiscoveredSpecies(result.species);
      setIsAlreadyDiscovered(result.status === "already_discovered");
      setUnlockedCosmetics(result.unlockedCosmetics ?? []);
      setCosmeticError(result.cosmeticError ?? null);
    } catch (error: any) {
      console.error("Species discovery error:", error);

      const message =
        error?.message ||
        error?.details ||
        error?.hint ||
        JSON.stringify(error) ||
        "Unknown error occurred.";

      Alert.alert("Scan Failed", message, [
        {
          text: "Try Again",
          onPress: () => setQrScannerActive(true),
        },
        {
          text: "Cancel",
        },
      ]);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <View style={styles.page}>
        <StatusBar style="light" />
        <View style={styles.header}>
          <TouchableOpacity
            onPress={onBack}
            style={styles.backButton}
            accessibilityRole="button"
          >
            <Ionicons name="arrow-back" size={19} color={C.teal} />
            <Text style={styles.backButtonText}>Back</Text>
          </TouchableOpacity>

          <View style={styles.heading}>
            <Text style={styles.title}>Scan an Animal</Text>
            <Text style={styles.subtitle}>
              Choose how you want to discover wildlife.
            </Text>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
        >
          {discoveredSpecies ? (
            <View style={styles.discoveryCard}>
              <Ionicons
                name={isAlreadyDiscovered ? "book-outline" : "checkmark-circle"}
                size={42}
                color={C.teal}
              />

              <Text style={styles.discoveryTitle}>
                {isAlreadyDiscovered
                  ? "Already Discovered!"
                  : "Animal Discovered!"}
              </Text>

              {discoveredSpecies.cover_image_url ? (
                <Image
                  source={{ uri: discoveredSpecies.cover_image_url }}
                  style={styles.animalImage}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.imagePlaceholder}>
                  <Ionicons name="paw-outline" size={65} color={C.muted} />
                </View>
              )}

              <Text style={styles.animalName}>
                {discoveredSpecies.common_name}
              </Text>

              <Text style={styles.scientificName}>
                {discoveredSpecies.scientific_name}
              </Text>

              <Text style={styles.discoveryDescription}>
                {isAlreadyDiscovered
                  ? "This animal is already part of your ZooDex collection."
                  : "Congratulations! This animal has been added to your ZooDex collection."}
              </Text>

              {unlockedCosmetics.length > 0 && (
                <View style={styles.cosmeticUnlockCard}>
                  <Ionicons name="gift-outline" size={26} color={C.teal} />

                  <Text style={styles.cosmeticUnlockTitle}>
                    New Cosmetic Unlocked!
                  </Text>

                  {unlockedCosmetics.map((cosmetic) => (
                    <Text
                      key={cosmetic.cosmetic_id}
                      style={styles.cosmeticUnlockName}
                    >
                      {cosmetic.cosmetic_name}
                    </Text>
                  ))}

                  <Text style={styles.cosmeticUnlockDescription}>
                    Visit your Profile to equip your new cosmetic.
                  </Text>
                </View>
              )}

              {cosmeticError && (
                <Text style={styles.cosmeticError}>
                  Cosmetic unlock failed: {cosmeticError}
                </Text>
              )}

              {discoveredSpecies.description ? (
                <Text style={styles.animalDescription}>
                  {discoveredSpecies.description}
                </Text>
              ) : null}

              <TouchableOpacity
                style={styles.zooDexButton}
                onPress={onOpenZooDex}
              >
                <Ionicons name="book-outline" size={19} color={C.white} />
                <Text style={styles.zooDexButtonText}>View My ZooDex</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.scanAgainButton}
                onPress={() => {
                  setDiscoveredSpecies(null);
                  setUnlockedCosmetics([]);
                  setCosmeticError(null);
                  setIsAlreadyDiscovered(false);
                }}
              >
                <Text style={styles.scanAgainText}>
                  Discover Another Animal
                </Text>
              </TouchableOpacity>
            </View>
          ) : qrScannerActive ? (
            <AnimalScanner
              onCancel={() => setQrScannerActive(false)}
              onQRCodeScanned={handleQRCodeScanned}
            />
          ) : (
            <>
              <View style={styles.placeholder}>
                <Ionicons name="paw-outline" size={54} color={C.teal} />

                <Text style={styles.cardTitle}>
                  Ready for your next discovery?
                </Text>

                <Text style={styles.description}>
                  Scan an animal's QR code to add it to your ZooDex collection.
                </Text>
              </View>

              <TouchableOpacity
                style={styles.menuRow}
                onPress={() => setQrScannerActive(true)}
                activeOpacity={0.75}
              >
                <Ionicons name="qr-code-outline" size={30} color={C.teal} />

                <View style={styles.menuContent}>
                  <Text style={styles.cardTitle}>Scan QR Code</Text>
                  <Text style={styles.menuDescription}>
                    Scan an animal's exhibit code
                  </Text>
                </View>

                <Ionicons name="chevron-forward" size={21} color={C.teal} />
              </TouchableOpacity>

              {/* AI Recognition - Disabled */}
              <View style={[styles.menuRow, styles.disabledMenuRow]}>
                <Ionicons name="camera-outline" size={30} color={C.muted} />

                <View style={styles.menuContent}>
                  <Text style={styles.disabledCardTitle}>
                    Identify with Camera
                  </Text>
                  <Text style={styles.disabledMenuDescription}>
                    AI animal recognition is coming soon
                  </Text>
                </View>

                <View style={styles.comingSoonBadge}>
                  <Text style={styles.comingSoonText}>Soon</Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.zooDexButton}
                onPress={onOpenZooDex}
              >
                <Ionicons name="book-outline" size={19} color={C.white} />
                <Text style={styles.zooDexButtonText}>View My ZooDex</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // ==========================================
  // BASE LAYOUT
  // ==========================================
  safe: {
    flex: 1,
    backgroundColor: C.teal,
  },
  page: {
    flex: 1,
    backgroundColor: C.bg,
  },
  container: {
    padding: 20,
    paddingBottom: 40,
    gap: 16,
  },

  // ==========================================
  // BACK BUTTON
  // ==========================================
  backButton: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 20,
    paddingVertical: 6,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 20,
    backgroundColor: C.pale,
  },
  backButtonText: {
    color: C.teal,
    fontSize: 14,
    fontWeight: "700",
  },

  // ==========================================
  // HEADER
  // ==========================================
  header: {
    backgroundColor: C.teal,
    paddingHorizontal: 22,
    paddingTop: 8,
    paddingBottom: 28,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  heading: {
    gap: 6,
    marginTop: -15,
    marginBottom: 8,
  },
  title: {
    color: C.white,
    fontSize: 26,
    fontWeight: "800",
  },
  subtitle: {
    color: C.white,
    fontSize: 14,
  },

  // ==========================================
  // SCANNER PLACEHOLDER
  // ==========================================
  placeholder: {
    backgroundColor: C.white,
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: C.border,
  },
  cardTitle: {
    color: C.text,
    fontSize: 16,
    fontWeight: "800",
  },
  description: {
    color: C.muted,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 20,
  },

  // ==========================================
  // SCANNER MENU
  // ==========================================
  menuRow: {
    backgroundColor: C.white,
    borderRadius: 16,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderWidth: 1,
    borderColor: C.border,
  },
  menuContent: {
    flex: 1,
    gap: 5,
  },
  menuDescription: {
    color: C.muted,
    fontSize: 12,
  },

  // ==========================================
  // DISABLED CAMERA OPTION
  // ==========================================
  disabledMenuRow: {
    backgroundColor: C.bg,
    borderColor: C.border,
    opacity: 0.8,
  },
  disabledCardTitle: {
    color: C.muted,
    fontSize: 16,
    fontWeight: "800",
  },
  disabledMenuDescription: {
    color: C.muted,
    fontSize: 12,
  },
  comingSoonBadge: {
    backgroundColor: C.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  comingSoonText: {
    color: C.muted,
    fontSize: 10,
    fontWeight: "800",
  },

  // ==========================================
  // ZOODEX BUTTON
  // ==========================================
  zooDexButton: {
    backgroundColor: C.teal,
    padding: 16,
    borderRadius: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    marginTop: 4,
    width: "100%",
  },
  zooDexButtonText: {
    color: C.white,
    fontSize: 15,
    fontWeight: "800",
  },

  // ==========================================
  // DISCOVERY RESULT
  // ==========================================
  discoveryCard: {
    backgroundColor: C.white,
    borderRadius: 20,
    padding: 22,
    alignItems: "center",
    gap: 14,
    borderWidth: 1,
    borderColor: C.border,
  },
  discoveryTitle: {
    color: C.text,
    fontSize: 23,
    fontWeight: "800",
    textAlign: "center",
  },
  animalImage: {
    width: "100%",
    height: 220,
    borderRadius: 16,
    backgroundColor: C.border,
  },
  imagePlaceholder: {
    width: "100%",
    height: 180,
    borderRadius: 16,
    backgroundColor: C.border,
    justifyContent: "center",
    alignItems: "center",
  },
  animalName: {
    color: C.text,
    fontSize: 22,
    fontWeight: "800",
    textAlign: "center",
  },
  scientificName: {
    color: C.muted,
    fontSize: 14,
    fontStyle: "italic",
  },
  discoveryDescription: {
    color: C.muted,
    fontSize: 14,
    textAlign: "center",
    lineHeight: 21,
  },
  animalDescription: {
    color: C.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },

  // ==========================================
  // SCAN AGAIN
  // ==========================================
  scanAgainButton: {
    padding: 12,
  },
  scanAgainText: {
    color: C.teal,
    fontSize: 14,
    fontWeight: "700",
  },

  // ==========================================
  // COSMETIC UNLOCK
  // ==========================================
  cosmeticUnlockCard: {
    width: "100%",
    backgroundColor: C.bg,
    borderRadius: 14,
    padding: 16,
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: C.border,
  },
  cosmeticUnlockTitle: {
    color: C.teal,
    fontSize: 16,
    fontWeight: "800",
    textAlign: "center",
  },
  cosmeticUnlockName: {
    color: C.text,
    fontSize: 17,
    fontWeight: "800",
    textAlign: "center",
  },
  cosmeticUnlockDescription: {
    color: C.muted,
    fontSize: 12,
    textAlign: "center",
  },
  cosmeticError: {
    color: C.muted,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 20,
  },
});
