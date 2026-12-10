import { supabase } from "@/lib/supabase";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Platform,
    SafeAreaView,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";

export default function EditProfileScreen() {
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) throw userError;
        if (!user) throw new Error("You are not logged in.");

        if (!user.email) {
          throw new Error("Unable to retrieve your account email.");
        }

        const { data, error } = await supabase
          .from("profiles")
          .select("id, display_name, username")
          .eq("id", user.id)
          .single();

        if (error) throw error;

        setUserId(user.id);
        setUserEmail(user.email);
        setDisplayName(data.display_name ?? "");
        setUsername(data.username ?? "");
      } catch (err: any) {
        console.error("Account settings loading error:", err);
        Alert.alert("Error", err.message ?? "Unable to load your profile.");
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, []);

  const handleSaveProfile = async () => {
    if (!userId) return;

    const cleanDisplayName = displayName.trim();
    const cleanUsername = username.trim().toLowerCase();

    if (!cleanDisplayName || !cleanUsername) {
      Alert.alert("Missing Information", "Please fill in both fields.");
      return;
    }

    if (cleanUsername.length < 3) {
      Alert.alert(
        "Invalid Username",
        "Username must contain at least 3 characters.",
      );
      return;
    }

    try {
      setSavingProfile(true);

      const { data: existingUser, error: checkError } = await supabase
        .from("profiles")
        .select("id")
        .eq("username", cleanUsername)
        .neq("id", userId)
        .maybeSingle();

      if (checkError) throw checkError;

      if (existingUser) {
        Alert.alert("Username Taken", "Please choose another username.");
        return;
      }

      const { data: updatedProfile, error: updateError } = await supabase
        .from("profiles")
        .update({
          display_name: cleanDisplayName,
          username: cleanUsername,
          updated_at: new Date().toISOString(),
        })
        .eq("id", userId)
        .select("id, display_name, username")
        .single();

      if (updateError) throw updateError;

      if (!updatedProfile) {
        throw new Error("Unable to retrieve the updated profile.");
      }

      Alert.alert("Profile Updated", "Your profile has been saved.");
    } catch (err: any) {
      console.error("Profile update error:", err);

      if (err.code === "23505") {
        Alert.alert("Username Taken", "Please choose another username.");
      } else {
        Alert.alert(
          "Update Failed",
          err.message ?? "Unable to update your profile.",
        );
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (!userEmail) {
      Alert.alert("Error", "Unable to retrieve your account email.");
      return;
    }

    if (!currentPassword || !newPassword || !confirmPassword) {
      Alert.alert("Missing Information", "Please fill in all password fields.");
      return;
    }

    if (newPassword.length < 8) {
      Alert.alert(
        "Password Too Short",
        "Your new password must contain at least 8 characters.",
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      Alert.alert(
        "Passwords Do Not Match",
        "Please make sure both new passwords are identical.",
      );
      return;
    }

    if (currentPassword === newPassword) {
      Alert.alert(
        "Same Password",
        "Your new password must be different from your current password.",
      );
      return;
    }

    try {
      setSavingPassword(true);

      // Step 1: Verify the current password.
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: userEmail,
        password: currentPassword,
      });

      if (verifyError) {
        Alert.alert(
          "Incorrect Current Password",
          "The current password you entered is incorrect.",
        );
        return;
      }

      // Step 2: Update the password after verification succeeds.
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) throw updateError;

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");

      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);

      Alert.alert(
        "Password Updated",
        "Your password has been changed successfully.",
      );
    } catch (err: any) {
      console.error("Password update error:", err);

      Alert.alert(
        "Password Update Failed",
        err.message ?? "Unable to change your password.",
      );
    } finally {
      setSavingPassword(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#2E8B57" />
        <Text style={styles.loadingText}>Loading account settings...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
          >
            <Text style={styles.backButtonText}>← Back to Profile</Text>
          </TouchableOpacity>

          <Text style={styles.heading}>Account Settings</Text>
          <Text style={styles.subtitle}>
            Manage your profile information and account password.
          </Text>

          {/* Profile Information */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Profile Information</Text>
            <Text style={styles.sectionDescription}>
              Update your display name and username.
            </Text>

            <Text style={styles.label}>Display Name</Text>
            <TextInput
              style={styles.input}
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Enter your display name"
              placeholderTextColor="#9AA69D"
              maxLength={40}
              autoCapitalize="words"
            />

            <Text style={styles.label}>Username</Text>
            <TextInput
              style={styles.input}
              value={username}
              onChangeText={setUsername}
              placeholder="Enter your username"
              placeholderTextColor="#9AA69D"
              maxLength={30}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={styles.helperText}>Your username must be unique.</Text>

            <TouchableOpacity
              style={[
                styles.saveButton,
                savingProfile && styles.disabledButton,
              ]}
              onPress={handleSaveProfile}
              disabled={savingProfile || savingPassword}
            >
              {savingProfile ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.saveButtonText}>Save Profile Changes</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Change Password */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Change Password</Text>
            <Text style={styles.sectionDescription}>
              Verify your current password before choosing a new one.
            </Text>

            <Text style={styles.label}>Current Password</Text>
            <View style={styles.passwordContainer}>
              <TextInput
                style={styles.passwordInput}
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder="Enter your current password"
                placeholderTextColor="#9AA69D"
                secureTextEntry={!showCurrentPassword}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                onPress={() => setShowCurrentPassword(!showCurrentPassword)}
              >
                <Text style={styles.showPasswordText}>
                  {showCurrentPassword ? "Hide" : "Show"}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>New Password</Text>
            <View style={styles.passwordContainer}>
              <TextInput
                style={styles.passwordInput}
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Enter your new password"
                placeholderTextColor="#9AA69D"
                secureTextEntry={!showNewPassword}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                onPress={() => setShowNewPassword(!showNewPassword)}
              >
                <Text style={styles.showPasswordText}>
                  {showNewPassword ? "Hide" : "Show"}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.helperText}>Use at least 8 characters.</Text>

            <Text style={styles.label}>Confirm New Password</Text>
            <View style={styles.passwordContainer}>
              <TextInput
                style={styles.passwordInput}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Confirm your new password"
                placeholderTextColor="#9AA69D"
                secureTextEntry={!showConfirmPassword}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                onPress={() => setShowConfirmPassword(!showConfirmPassword)}
              >
                <Text style={styles.showPasswordText}>
                  {showConfirmPassword ? "Hide" : "Show"}
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[
                styles.saveButton,
                savingPassword && styles.disabledButton,
              ]}
              onPress={handleChangePassword}
              disabled={savingPassword || savingProfile}
            >
              {savingPassword ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.saveButtonText}>Update Password</Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F8F4",
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#F5F8F4",
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  backButton: {
    marginBottom: 24,
  },
  backButtonText: {
    color: "#2E8B57",
    fontSize: 15,
    fontWeight: "600",
  },
  heading: {
    fontSize: 26,
    fontWeight: "bold",
    color: "#234B35",
  },
  subtitle: {
    fontSize: 14,
    color: "#78877C",
    marginTop: 6,
    marginBottom: 24,
  },
  section: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: "bold",
    color: "#234B35",
    marginBottom: 6,
  },
  sectionDescription: {
    fontSize: 13,
    color: "#78877C",
    marginBottom: 22,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: "#234B35",
    marginBottom: 8,
  },
  input: {
    backgroundColor: "#F5F8F4",
    borderWidth: 1,
    borderColor: "#DCE5DC",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: "#234B35",
    marginBottom: 20,
  },
  passwordContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F5F8F4",
    borderWidth: 1,
    borderColor: "#DCE5DC",
    borderRadius: 10,
    paddingHorizontal: 14,
    marginBottom: 20,
  },
  passwordInput: {
    flex: 1,
    paddingVertical: 13,
    fontSize: 15,
    color: "#234B35",
  },
  showPasswordText: {
    color: "#2E8B57",
    fontSize: 13,
    fontWeight: "600",
    paddingLeft: 10,
  },
  helperText: {
    fontSize: 12,
    color: "#78877C",
    marginTop: -12,
    marginBottom: 24,
  },
  saveButton: {
    backgroundColor: "#2E8B57",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  disabledButton: {
    opacity: 0.6,
  },
  saveButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "bold",
  },
  loadingText: {
    marginTop: 12,
    color: "#78877C",
  },
});
