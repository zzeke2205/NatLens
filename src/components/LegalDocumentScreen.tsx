import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import {
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export type LegalSection = {
  heading: string;
  paragraphs: string[];
};

type Props = {
  title: string;
  subtitle: string;
  sections: LegalSection[];
};

const C = {
  teal: "#34857B",
  dark: "#1C2B23",
  secondary: "#718078",
  background: "#F1FAF4",
  white: "#FFFFFF",
  border: "#DCE5E1",
};

export default function LegalDocumentScreen({
  title,
  subtitle,
  sections,
}: Props) {
  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Feather name="arrow-left" size={23} color={C.dark} />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Legal Information</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>

        <View style={styles.metaCard}>
          <Text style={styles.metaText}>Application: NatLens</Text>
          <Text style={styles.metaText}>Last Updated: 25 December 2026</Text>
          <Text style={styles.metaText}>Effective Date: Upon publication</Text>
        </View>

        {sections.map((section, index) => (
          <View key={`${section.heading}-${index}`} style={styles.section}>
            <Text style={styles.sectionHeading}>{section.heading}</Text>

            {section.paragraphs.map((paragraph, paragraphIndex) => (
              <Text key={`${index}-${paragraphIndex}`} style={styles.paragraph}>
                {paragraph}
              </Text>
            ))}
          </View>
        ))}

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            NatLens — Independent FYP project by Zeke, UMS.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: C.background,
  },
  header: {
    height: 54,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: C.dark,
  },
  headerSpacer: {
    width: 40,
  },
  content: {
    padding: 22,
    paddingBottom: 45,
  },
  title: {
    fontSize: 27,
    fontWeight: "900",
    color: C.teal,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: C.secondary,
    lineHeight: 21,
    marginBottom: 18,
  },
  metaCard: {
    backgroundColor: C.white,
    borderRadius: 14,
    padding: 16,
    marginBottom: 24,
    gap: 7,
  },
  metaText: {
    fontSize: 12,
    color: C.secondary,
  },
  section: {
    marginBottom: 22,
  },
  sectionHeading: {
    fontSize: 17,
    fontWeight: "800",
    color: C.dark,
    marginBottom: 9,
  },
  paragraph: {
    fontSize: 14,
    lineHeight: 23,
    color: C.secondary,
    marginBottom: 9,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: C.border,
    paddingTop: 18,
    marginTop: 8,
  },
  footerText: {
    fontSize: 12,
    color: C.secondary,
    textAlign: "center",
  },
});
