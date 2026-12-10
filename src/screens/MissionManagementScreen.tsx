import { supabase } from "@/lib/supabase";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Modal,
    Platform,
    SafeAreaView,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";

type Mission = {
  id: string;
  title: string;
  description: string | null;
  mission_type: string;
  target_value: number;
  points_reward: number;
  token_reward: number;
  is_active: boolean;
  start_at: string | null;
  end_at: string | null;
  created_at: string;
};

type MissionForm = {
  title: string;
  description: string;
  target_value: string;
  points_reward: string;
  token_reward: string;
  start_at: string;
  end_at: string;
};

const EMPTY_FORM: MissionForm = {
  title: "",
  description: "",
  target_value: "1",
  points_reward: "0",
  token_reward: "0",
  start_at: "",
  end_at: "",
};

const C = {
  teal: "#34857B",
  background: "#F5F7F8",
  white: "#FFFFFF",
  text: "#1C2B23",
  muted: "#8E9A94",
  border: "#E5EAE8",
  green: "#52A66A",
  orange: "#FF6A48",
  red: "#D9534F",
};

export default function MissionManagementScreen() {
  const [missions, setMissions] = useState<Mission[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [modalVisible, setModalVisible] = useState(false);
  const [editingMission, setEditingMission] = useState<Mission | null>(null);
  const [form, setForm] = useState<MissionForm>(EMPTY_FORM);

  const loadMissions = useCallback(async () => {
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;

      if (!user) {
        throw new Error("Please log in to manage missions.");
      }

      const { data: staffStatus, error: staffError } =
        await supabase.rpc("is_staff");

      if (staffError) throw staffError;

      if (!staffStatus) {
        throw new Error("You do not have permission to manage missions.");
      }

      const { data, error } = await supabase
        .from("missions")
        .select(
          "id, title, description, mission_type, target_value, points_reward, token_reward, is_active, start_at, end_at, created_at",
        )
        .order("created_at", { ascending: false });

      if (error) throw error;

      setMissions((data ?? []) as Mission[]);
    } catch (error) {
      console.error("Failed to load missions:", error);
      Alert.alert(
        "Unable to load missions",
        error instanceof Error ? error.message : "Please try again.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      loadMissions();
    }, [loadMissions]),
  );

  const openCreateModal = () => {
    setEditingMission(null);
    setForm(EMPTY_FORM);
    setModalVisible(true);
  };

  const openEditModal = (mission: Mission) => {
    setEditingMission(mission);
    setForm({
      title: mission.title,
      description: mission.description ?? "",
      target_value: String(mission.target_value),
      points_reward: String(mission.points_reward),
      token_reward: String(mission.token_reward),
      start_at: mission.start_at
        ? new Date(mission.start_at).toISOString().slice(0, 16)
        : "",
      end_at: mission.end_at
        ? new Date(mission.end_at).toISOString().slice(0, 16)
        : "",
    });
    setModalVisible(true);
  };

  const updateForm = (field: keyof MissionForm, value: string) => {
    setForm((previous) => ({ ...previous, [field]: value }));
  };

  const parseDate = (value: string, label: string) => {
    if (!value.trim()) return null;

    const parsed = new Date(value);

    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`${label} is not a valid date.`);
    }

    return parsed.toISOString();
  };

  const saveMission = async () => {
    if (!form.title.trim()) {
      Alert.alert("Missing title", "Please enter a mission title.");
      return;
    }

    const target = Number(form.target_value);
    const points = Number(form.points_reward);
    const tokens = Number(form.token_reward);

    if (!Number.isInteger(target) || target < 1) {
      Alert.alert(
        "Invalid target",
        "The collection target must be at least 1.",
      );
      return;
    }

    if (!Number.isInteger(points) || points < 0) {
      Alert.alert(
        "Invalid points",
        "Points must be a whole number of 0 or more.",
      );
      return;
    }

    if (!Number.isInteger(tokens) || tokens < 0) {
      Alert.alert(
        "Invalid tokens",
        "Tokens must be a whole number of 0 or more.",
      );
      return;
    }

    let startDate: string | null;
    let endDate: string | null;

    try {
      startDate = parseDate(form.start_at, "Start date");
      endDate = parseDate(form.end_at, "End date");

      if (
        startDate &&
        endDate &&
        new Date(endDate).getTime() < new Date(startDate).getTime()
      ) {
        throw new Error("The end date cannot be earlier than the start date.");
      }
    } catch (error) {
      Alert.alert(
        "Invalid date",
        error instanceof Error ? error.message : "Please check the dates.",
      );
      return;
    }

    setSaving(true);

    try {
      const missionData = {
        title: form.title.trim(),
        description: form.description.trim() || null,
        mission_type: "collect_species_count",
        target_value: target,
        points_reward: points,
        token_reward: tokens,
        start_at: startDate,
        end_at: endDate,
      };

      const result = editingMission
        ? await supabase
            .from("missions")
            .update(missionData)
            .eq("id", editingMission.id)
        : await supabase.from("missions").insert(missionData);

      if (result.error) throw result.error;

      setModalVisible(false);
      setEditingMission(null);
      setForm(EMPTY_FORM);

      await loadMissions();

      Alert.alert(
        "Success",
        editingMission
          ? "Mission updated successfully."
          : "Mission created successfully.",
      );
    } catch (error) {
      console.error("Failed to save mission:", error);
      Alert.alert(
        "Save failed",
        error instanceof Error ? error.message : "Unable to save this mission.",
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleMissionStatus = (mission: Mission) => {
    const nextStatus = !mission.is_active;

    Alert.alert(
      nextStatus ? "Activate mission?" : "Deactivate mission?",
      nextStatus
        ? "Visitors will be able to access this mission when it is within its scheduled dates."
        : "This mission will no longer be available to visitors. Existing progress will be preserved.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: nextStatus ? "Activate" : "Deactivate",
          onPress: async () => {
            setUpdatingId(mission.id);

            try {
              const { error } = await supabase
                .from("missions")
                .update({ is_active: nextStatus })
                .eq("id", mission.id);

              if (error) throw error;

              await loadMissions();
            } catch (error) {
              console.error("Failed to update mission status:", error);
              Alert.alert(
                "Update failed",
                error instanceof Error
                  ? error.message
                  : "Unable to update mission status.",
              );
            } finally {
              setUpdatingId(null);
            }
          },
        },
      ],
    );
  };

  const getScheduleLabel = (mission: Mission) => {
    if (mission.start_at && mission.end_at) {
      return `${new Date(mission.start_at).toLocaleDateString()} – ${new Date(mission.end_at).toLocaleDateString()}`;
    }

    if (mission.start_at) {
      return `Starts ${new Date(mission.start_at).toLocaleDateString()}`;
    }

    if (mission.end_at) {
      return `Ends ${new Date(mission.end_at).toLocaleDateString()}`;
    }

    return "No date restrictions";
  };

  const activeCount = missions.filter((mission) => mission.is_active).length;

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={C.teal} />
          <Text style={styles.mutedText}>Loading missions...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        style={styles.page}
        contentContainerStyle={styles.content}
        refreshControl={undefined}
      >
        <View style={styles.header}>
          <Text style={styles.eyebrow}>STAFF DASHBOARD</Text>
          <Text style={styles.title}>Mission Management</Text>
          <Text style={styles.subtitle}>
            Create missions and manage visitor challenges and rewards.
          </Text>
        </View>

        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>TOTAL MISSIONS</Text>
            <Text style={styles.summaryValue}>{missions.length}</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>ACTIVE MISSIONS</Text>
            <Text style={styles.summaryValue}>{activeCount}</Text>
          </View>
        </View>

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>All Missions</Text>
            <Text style={styles.sectionSubtitle}>
              Manage visitor collection challenges.
            </Text>
          </View>

          <TouchableOpacity style={styles.addButton} onPress={openCreateModal}>
            <Text style={styles.addButtonText}>+ Create</Text>
          </TouchableOpacity>
        </View>

        {missions.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyIcon}>🎯</Text>
            <Text style={styles.cardTitle}>No missions created</Text>
            <Text style={styles.mutedText}>
              Create your first mission for zoo visitors.
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {missions.map((mission) => (
              <View key={mission.id} style={styles.missionCard}>
                <View style={styles.cardTop}>
                  <View style={styles.missionIcon}>
                    <Text style={styles.missionIconText}>🎯</Text>
                  </View>

                  <View style={styles.cardHeading}>
                    <Text style={styles.cardTitle}>{mission.title}</Text>
                    <Text style={styles.description}>
                      {mission.description || "No description provided."}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.statusBadge,
                      mission.is_active
                        ? styles.activeBadge
                        : styles.inactiveBadge,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        mission.is_active
                          ? styles.activeText
                          : styles.inactiveText,
                      ]}
                    >
                      {mission.is_active ? "ACTIVE" : "INACTIVE"}
                    </Text>
                  </View>
                </View>

                <View style={styles.detailsBox}>
                  <Text style={styles.detailText}>
                    🎯 Collect {mission.target_value} species
                  </Text>
                  <Text style={styles.detailText}>
                    ⭐ {mission.points_reward} points
                  </Text>
                  <Text style={styles.detailText}>
                    🟠 {mission.token_reward} tokens
                  </Text>
                </View>

                <Text style={styles.scheduleText}>
                  {getScheduleLabel(mission)}
                </Text>

                <View style={styles.actions}>
                  <TouchableOpacity
                    style={styles.editButton}
                    onPress={() => openEditModal(mission)}
                  >
                    <Text style={styles.editButtonText}>Edit Mission</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.statusButton,
                      mission.is_active
                        ? styles.deactivateButton
                        : styles.activateButton,
                    ]}
                    disabled={updatingId === mission.id}
                    onPress={() => toggleMissionStatus(mission)}
                  >
                    {updatingId === mission.id ? (
                      <ActivityIndicator color={C.white} size="small" />
                    ) : (
                      <Text style={styles.statusButtonText}>
                        {mission.is_active ? "Deactivate" : "Activate"}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (!saving) {
            setModalVisible(false);
          }
        }}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>
                  {editingMission ? "Edit Mission" : "Create Mission"}
                </Text>
                <Text style={styles.modalSubtitle}>
                  Configure the visitor collection challenge.
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => !saving && setModalVisible(false)}
                disabled={saving}
              >
                <Text style={styles.closeButton}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.formContent}
            >
              <Text style={styles.inputLabel}>Mission Title *</Text>
              <TextInput
                style={styles.input}
                value={form.title}
                onChangeText={(value) => updateForm("title", value)}
                placeholder="e.g. Animal Explorer"
                placeholderTextColor={C.muted}
                maxLength={100}
              />

              <Text style={styles.inputLabel}>Description</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={form.description}
                onChangeText={(value) => updateForm("description", value)}
                placeholder="Describe what visitors need to do..."
                placeholderTextColor={C.muted}
                multiline
                textAlignVertical="top"
                maxLength={500}
              />

              <View style={styles.infoBox}>
                <Text style={styles.infoTitle}>Mission Type</Text>
                <Text style={styles.infoText}>
                  Collect Species Count — visitors complete this mission by
                  collecting the required number of different animal species.
                </Text>
              </View>

              <Text style={styles.inputLabel}>Species Collection Target *</Text>
              <TextInput
                style={styles.input}
                value={form.target_value}
                onChangeText={(value) =>
                  updateForm("target_value", value.replace(/[^0-9]/g, ""))
                }
                keyboardType="number-pad"
                placeholder="e.g. 5"
                placeholderTextColor={C.muted}
              />

              <View style={styles.twoColumns}>
                <View style={styles.column}>
                  <Text style={styles.inputLabel}>Points Reward</Text>
                  <TextInput
                    style={styles.input}
                    value={form.points_reward}
                    onChangeText={(value) =>
                      updateForm("points_reward", value.replace(/[^0-9]/g, ""))
                    }
                    keyboardType="number-pad"
                    placeholder="0"
                    placeholderTextColor={C.muted}
                  />
                </View>

                <View style={styles.column}>
                  <Text style={styles.inputLabel}>Token Reward</Text>
                  <TextInput
                    style={styles.input}
                    value={form.token_reward}
                    onChangeText={(value) =>
                      updateForm("token_reward", value.replace(/[^0-9]/g, ""))
                    }
                    keyboardType="number-pad"
                    placeholder="0"
                    placeholderTextColor={C.muted}
                  />
                </View>
              </View>

              <Text style={styles.inputLabel}>Start Date (Optional)</Text>
              <TextInput
                style={styles.input}
                value={form.start_at}
                onChangeText={(value) => updateForm("start_at", value)}
                placeholder="YYYY-MM-DDTHH:mm"
                placeholderTextColor={C.muted}
                autoCapitalize="none"
              />

              <Text style={styles.inputLabel}>End Date (Optional)</Text>
              <TextInput
                style={styles.input}
                value={form.end_at}
                onChangeText={(value) => updateForm("end_at", value)}
                placeholder="YYYY-MM-DDTHH:mm"
                placeholderTextColor={C.muted}
                autoCapitalize="none"
              />

              <Text style={styles.dateHint}>
                Use 24-hour format, for example 2026-12-31T23:59. Dates are
                interpreted using your device's local timezone.
              </Text>

              <TouchableOpacity
                style={[styles.saveButton, saving && styles.disabledButton]}
                disabled={saving}
                onPress={saveMission}
              >
                {saving ? (
                  <ActivityIndicator color={C.white} />
                ) : (
                  <Text style={styles.saveButtonText}>
                    {editingMission ? "Save Changes" : "Create Mission"}
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelButton}
                disabled={saving}
                onPress={() => setModalVisible(false)}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: C.background,
  },
  page: {
    flex: 1,
  },
  content: {
    paddingBottom: 35,
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  header: {
    backgroundColor: C.teal,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 30,
  },
  eyebrow: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },
  title: {
    color: C.white,
    fontSize: 27,
    fontWeight: "900",
    marginTop: 7,
  },
  subtitle: {
    color: C.white,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  summaryRow: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 20,
    marginTop: 18,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: C.white,
    borderRadius: 15,
    padding: 17,
    borderWidth: 1,
    borderColor: C.border,
  },
  summaryLabel: {
    color: C.muted,
    fontSize: 10,
    fontWeight: "800",
  },
  summaryValue: {
    color: C.text,
    fontSize: 25,
    fontWeight: "900",
    marginTop: 6,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    marginTop: 26,
    marginBottom: 15,
  },
  sectionTitle: {
    color: C.text,
    fontSize: 19,
    fontWeight: "900",
  },
  sectionSubtitle: {
    color: C.muted,
    fontSize: 12,
    marginTop: 4,
  },
  addButton: {
    backgroundColor: C.teal,
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 10,
  },
  addButtonText: {
    color: C.white,
    fontSize: 13,
    fontWeight: "800",
  },
  list: {
    paddingHorizontal: 20,
    gap: 14,
  },
  missionCard: {
    backgroundColor: C.white,
    borderRadius: 17,
    padding: 17,
    borderWidth: 1,
    borderColor: C.border,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
  },
  missionIcon: {
    width: 43,
    height: 43,
    borderRadius: 12,
    backgroundColor: "#E9F1F0",
    alignItems: "center",
    justifyContent: "center",
  },
  missionIconText: {
    fontSize: 22,
  },
  cardHeading: {
    flex: 1,
  },
  cardTitle: {
    color: C.text,
    fontSize: 15,
    fontWeight: "800",
  },
  description: {
    color: C.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
  statusBadge: {
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  activeBadge: {
    backgroundColor: "#E6F4EA",
  },
  inactiveBadge: {
    backgroundColor: "#F1F2F2",
  },
  statusText: {
    fontSize: 9,
    fontWeight: "900",
  },
  activeText: {
    color: C.green,
  },
  inactiveText: {
    color: C.muted,
  },
  detailsBox: {
    backgroundColor: "#F7F9F8",
    borderRadius: 11,
    padding: 12,
    marginTop: 16,
    gap: 8,
  },
  detailText: {
    color: C.text,
    fontSize: 12,
    fontWeight: "700",
  },
  scheduleText: {
    color: C.muted,
    fontSize: 11,
    marginTop: 12,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
  },
  editButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: C.teal,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  editButtonText: {
    color: C.teal,
    fontSize: 12,
    fontWeight: "800",
  },
  statusButton: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  activateButton: {
    backgroundColor: C.green,
  },
  deactivateButton: {
    backgroundColor: C.orange,
  },
  statusButtonText: {
    color: C.white,
    fontSize: 12,
    fontWeight: "800",
  },
  emptyCard: {
    backgroundColor: C.white,
    borderRadius: 17,
    padding: 30,
    marginHorizontal: 20,
    alignItems: "center",
    gap: 10,
  },
  emptyIcon: {
    fontSize: 38,
  },
  mutedText: {
    color: C.muted,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: C.background,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: "92%",
    paddingTop: 22,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingHorizontal: 22,
    paddingBottom: 18,
  },
  modalTitle: {
    color: C.text,
    fontSize: 21,
    fontWeight: "900",
  },
  modalSubtitle: {
    color: C.muted,
    fontSize: 12,
    marginTop: 5,
  },
  closeButton: {
    color: C.muted,
    fontSize: 22,
    fontWeight: "700",
    paddingHorizontal: 5,
  },
  formContent: {
    paddingHorizontal: 22,
    paddingBottom: 35,
  },
  inputLabel: {
    color: C.text,
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 7,
    marginTop: 14,
  },
  input: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 12,
    color: C.text,
    fontSize: 13,
  },
  textArea: {
    minHeight: 85,
  },
  infoBox: {
    backgroundColor: "#E9F1F0",
    borderRadius: 11,
    padding: 13,
    marginTop: 17,
  },
  infoTitle: {
    color: C.teal,
    fontSize: 12,
    fontWeight: "900",
  },
  infoText: {
    color: C.text,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
  twoColumns: {
    flexDirection: "row",
    gap: 12,
  },
  column: {
    flex: 1,
  },
  dateHint: {
    color: C.muted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 9,
  },
  saveButton: {
    backgroundColor: C.teal,
    borderRadius: 11,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 23,
  },
  saveButtonText: {
    color: C.white,
    fontSize: 14,
    fontWeight: "900",
  },
  disabledButton: {
    opacity: 0.6,
  },
  cancelButton: {
    alignItems: "center",
    paddingVertical: 14,
    marginTop: 5,
  },
  cancelButtonText: {
    color: C.muted,
    fontSize: 13,
    fontWeight: "700",
  },
});
