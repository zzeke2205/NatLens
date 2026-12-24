import { supabase } from "@/lib/supabase";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { setStatusBarStyle } from "expo-status-bar";
import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  KeyboardAvoidingView,
  Platform,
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
  green: "#66C07D",
  pale: "#E9F1F0",
  bg: "#F7F6F2",
  white: "#FFFFFF",
  text: "#1C2B23",
  muted: "#718078",
  border: "#DCE5E1",
  placeholder: "#A0ACA6",
  errorRed: "#E22B41",
  lock: "#D6B47C",
};

type FieldName = "displayName" | "username" | "current" | "new" | "confirm";
type FieldStatus = "default" | "valid" | "invalid" | "checking";
type UsernameResult = "available" | "taken" | "unknown";

// Fades its content in whenever it is mounted
function FadeIn({ children }: { children: ReactNode }) {
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [opacity]);

  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

// Input border, status icon, shake and message
function InputBox({
  focused,
  status,
  message,
  shake,
  children,
  trailing,
}: {
  focused: boolean;
  status: FieldStatus;
  message?: string;
  shake: Animated.Value;
  children: ReactNode;
  trailing?: ReactNode;
}) {
  const focus = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(focus, {
      toValue: focused ? 1 : 0,
      duration: 180,
      useNativeDriver: false,
    }).start();
  }, [focused, focus]);

  const invalid = status === "invalid";
  const restingColor = invalid
    ? C.errorRed
    : status === "valid"
      ? C.green
      : C.border;

  const borderColor = focus.interpolate({
    inputRange: [0, 1],
    outputRange: [restingColor, invalid ? C.errorRed : C.teal],
  });

  return (
    <View style={styles.inputGroup}>
      <Animated.View
        style={{ transform: [{ translateX: invalid ? shake : 0 }] }}
      >
        <Animated.View style={[styles.inputWrapper, { borderColor }]}>
          {children}

          {status === "checking" && (
            <ActivityIndicator size="small" color={C.teal} />
          )}
          {(status === "valid" || invalid) && (
            <Feather
              name={invalid ? "alert-circle" : "check-circle"}
              size={19}
              color={invalid ? C.errorRed : C.teal}
              style={styles.statusIcon}
            />
          )}

          {trailing}
        </Animated.View>

        {!!message && (
          <FadeIn key={message}>
            <Text
              style={[styles.message, invalid && styles.errorMessage]}
              accessibilityLiveRegion="polite"
            >
              {message}
            </Text>
          </FadeIn>
        )}
      </Animated.View>
    </View>
  );
}

function Requirement({ met, label }: { met: boolean; label: string }) {
  const color = met ? C.teal : C.muted;

  return (
    <FadeIn key={String(met)}>
      <View style={styles.requirement}>
        <Feather
          name={met ? "check-circle" : "circle"}
          size={15}
          color={color}
        />
        <Text style={[styles.requirementText, { color }]}>{label}</Text>
      </View>
    </FadeIn>
  );
}

function EyeToggle({
  visible,
  onPress,
  label,
}: {
  visible: boolean;
  onPress: () => void;
  label: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.eyeButton}
      accessibilityRole="button"
      accessibilityLabel={`${visible ? "Hide" : "Show"} ${label}`}
    >
      <Feather name={visible ? "eye-off" : "eye"} size={21} color={C.muted} />
    </Pressable>
  );
}

export default function EditProfileScreen() {
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [originalUsername, setOriginalUsername] = useState("");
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

  const [focused, setFocused] = useState<FieldName | null>(null);
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>(
    {},
  );
  const [profileSubmitted, setProfileSubmitted] = useState(false);
  const [passwordSubmitted, setPasswordSubmitted] = useState(false);
  const [usernameCheck, setUsernameCheck] = useState<{
    name: string;
    result: UsernameResult;
  } | null>(null);
  const [recheck, setRecheck] = useState(0);
  const submitting = useRef(false);
  const profileShake = useRef(new Animated.Value(0)).current;
  const passwordShake = useRef(new Animated.Value(0)).current;

  const cleanUsername = username.trim().toLowerCase();
  const usernameChanged = cleanUsername !== originalUsername;
  const usernameLengthValid =
    cleanUsername.length >= 3 && cleanUsername.length <= 30;

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("light");
    }, []),
  );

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
        setOriginalUsername((data.username ?? "").trim().toLowerCase());
      } catch (err: any) {
        console.error("Account settings loading error:", err);
        Alert.alert("Error", err.message ?? "Unable to load your profile.");
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, []);

  // Debounced availability check, only for a new username
  useEffect(() => {
    if (!usernameChanged || !usernameLengthValid) return;

    let cancelled = false;

    const timer = setTimeout(async () => {
      let result: UsernameResult = "unknown";

      try {
        const { data, error } = await supabase.rpc("is_username_available", {
          p_username: cleanUsername,
        });

        if (error) throw error;

        result = data ? "available" : "taken";
      } catch (error) {
        console.log("Username check failed:", error);
      }

      if (!cancelled) {
        setUsernameCheck({ name: cleanUsername, result });
      }
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cleanUsername, usernameChanged, usernameLengthValid, recheck]);

  // ---------- Profile validation ----------
  const showProfile = (field: FieldName) =>
    profileSubmitted || !!touched[field];

  const usernameState =
    !usernameChanged || !usernameLengthValid
      ? "idle"
      : usernameCheck?.name === cleanUsername
        ? usernameCheck.result
        : "checking";

  const displayNameError =
    !displayName.trim() && showProfile("displayName")
      ? "Please enter a display name."
      : "";

  const usernameError =
    !cleanUsername && showProfile("username")
      ? "Please enter a username."
      : cleanUsername && !usernameLengthValid && showProfile("username")
        ? "Username must contain between 3 and 30 characters."
        : usernameState === "taken"
          ? "That username is already taken."
          : usernameState === "unknown"
            ? "Couldn't verify username availability. Please try again."
            : "";

  const usernameStatus: FieldStatus = usernameError
    ? "invalid"
    : usernameState === "checking"
      ? "checking"
      : usernameState === "available"
        ? "valid"
        : "default";

  const usernameMessage =
    usernameError ||
    (usernameState === "checking"
      ? "Checking availability..."
      : usernameState === "available"
        ? "Username is available."
        : "Your username must be unique.");

  const canSaveProfile =
    !!displayName.trim() &&
    usernameLengthValid &&
    (!usernameChanged || usernameState === "available");

  // ---------- Password validation ----------
  const showPassword = (field: FieldName) =>
    passwordSubmitted || !!touched[field];

  const hasLength = newPassword.length >= 8;
  const hasNumber = /\d/.test(newPassword);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(newPassword);
  const passwordValid = hasLength && hasNumber && hasSpecial;
  const samePassword = !!newPassword && currentPassword === newPassword;
  const passwordsMatch = !!confirmPassword && newPassword === confirmPassword;

  const canChangePassword =
    !!currentPassword && passwordValid && !samePassword && passwordsMatch;

  const currentError =
    !currentPassword && passwordSubmitted
      ? "Please enter your current password."
      : "";

  const newError = samePassword
    ? "Your new password must be different from your current password."
    : !passwordValid && showPassword("new")
      ? "Please meet all the requirements below."
      : "";

  const mismatchVisible =
    !passwordsMatch &&
    (showPassword("confirm") ||
      (!!confirmPassword && !newPassword.startsWith(confirmPassword)));
  const confirmError = mismatchVisible
    ? confirmPassword
      ? "Passwords do not match."
      : "Please re-type your password."
    : "";

  function handleBlur(field: FieldName) {
    setFocused(null);
    setTouched((previous) => ({ ...previous, [field]: true }));
  }

  function shakeInvalidFields(shake: Animated.Value) {
    shake.setValue(0);
    Animated.sequence(
      [6, -6, 4, -4, 0].map((toValue) =>
        Animated.timing(shake, {
          toValue,
          duration: 50,
          useNativeDriver: true,
        }),
      ),
    ).start();
  }

  const handleSaveProfile = async () => {
    if (!userId || submitting.current) return;

    if (!canSaveProfile) {
      setProfileSubmitted(true);
      shakeInvalidFields(profileShake);
      return;
    }

    const cleanDisplayName = displayName.trim();

    try {
      submitting.current = true;
      setSavingProfile(true);

      // Your own current username does not need checking
      if (usernameChanged) {
        const { data: usernameAvailable, error: checkError } =
          await supabase.rpc("is_username_available", {
            p_username: cleanUsername,
          });

        if (checkError) throw checkError;

        if (!usernameAvailable) {
          setUsernameCheck({ name: cleanUsername, result: "taken" });
          shakeInvalidFields(profileShake);
          return;
        }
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

      setDisplayName(cleanDisplayName);
      setUsername(cleanUsername);
      setOriginalUsername(cleanUsername);
      setUsernameCheck(null);
      setProfileSubmitted(false);

      Alert.alert("Profile Updated", "Your profile has been saved.");
    } catch (err: any) {
      console.error("Profile update error:", err);

      if (err.code === "23505") {
        setUsernameCheck(null);
        setRecheck((previous) => previous + 1);
        Alert.alert("Username Taken", "Please choose another username.");
      } else {
        Alert.alert(
          "Update Failed",
          err.message ?? "Unable to update your profile.",
        );
      }
    } finally {
      submitting.current = false;
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (submitting.current) return;

    if (!userEmail) {
      Alert.alert("Error", "Unable to retrieve your account email.");
      return;
    }

    if (!canChangePassword) {
      setPasswordSubmitted(true);
      shakeInvalidFields(passwordShake);
      return;
    }

    try {
      submitting.current = true;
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

      setPasswordSubmitted(false);
      setTouched((previous) => ({
        ...previous,
        current: false,
        new: false,
        confirm: false,
      }));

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
      submitting.current = false;
      setSavingPassword(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={C.teal} />
          <Text style={styles.loadingText}>Loading account settings...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const busy = savingProfile || savingPassword;
  const lockIcon = (
    <MaterialCommunityIcons
      name="lock-outline"
      size={23}
      color={C.lock}
      style={styles.inputIcon}
    />
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <View style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.pressedButton,
            ]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Back to Profile"
          >
            <Feather name="chevron-left" size={18} color={C.teal} />
            <Text style={styles.backButtonText}>Back to Profile</Text>
          </Pressable>

          <Text style={styles.heading}>Account Settings</Text>
          <Text style={styles.subtitle}>
            Manage your profile information and account password.
          </Text>
        </View>

        <KeyboardAvoidingView
          style={styles.keyboardArea}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Profile Information */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Profile Information</Text>
              <Text style={styles.sectionDescription}>
                Update your display name and username.
              </Text>

              <Text style={styles.label}>Display Name</Text>
              <InputBox
                focused={focused === "displayName"}
                status={displayNameError ? "invalid" : "default"}
                message={displayNameError}
                shake={profileShake}
              >
                <Feather
                  name="user"
                  size={22}
                  color={C.placeholder}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  value={displayName}
                  onChangeText={setDisplayName}
                  onFocus={() => setFocused("displayName")}
                  onBlur={() => handleBlur("displayName")}
                  placeholder="Enter your display name"
                  placeholderTextColor={C.placeholder}
                  maxLength={40}
                  autoCapitalize="words"
                  editable={!busy}
                />
              </InputBox>

              <Text style={styles.label}>Username</Text>
              <InputBox
                focused={focused === "username"}
                status={usernameStatus}
                message={usernameMessage}
                shake={profileShake}
              >
                <Feather
                  name="at-sign"
                  size={22}
                  color={C.placeholder}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  value={username}
                  onChangeText={setUsername}
                  onFocus={() => setFocused("username")}
                  onBlur={() => handleBlur("username")}
                  placeholder="Enter your username"
                  placeholderTextColor={C.placeholder}
                  maxLength={30}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!busy}
                />
              </InputBox>

              <Pressable
                style={({ pressed }) => [
                  styles.saveButton,
                  (busy || !canSaveProfile) && styles.disabledButton,
                  pressed && styles.pressedButton,
                ]}
                onPress={handleSaveProfile}
                disabled={busy || !canSaveProfile}
                accessibilityRole="button"
              >
                {savingProfile ? (
                  <ActivityIndicator color={C.white} />
                ) : (
                  <Text style={styles.saveButtonText}>
                    Save Profile Changes
                  </Text>
                )}
              </Pressable>
            </View>

            {/* Change Password */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Change Password</Text>
              <Text style={styles.sectionDescription}>
                Verify your current password before choosing a new one.
              </Text>

              <Text style={styles.label}>Current Password</Text>
              <InputBox
                focused={focused === "current"}
                status={currentError ? "invalid" : "default"}
                message={currentError}
                shake={passwordShake}
                trailing={
                  <EyeToggle
                    label="current password"
                    visible={showCurrentPassword}
                    onPress={() => setShowCurrentPassword(!showCurrentPassword)}
                  />
                }
              >
                {lockIcon}
                <TextInput
                  style={styles.input}
                  value={currentPassword}
                  onChangeText={setCurrentPassword}
                  onFocus={() => setFocused("current")}
                  onBlur={() => handleBlur("current")}
                  placeholder="Current password"
                  placeholderTextColor={C.placeholder}
                  secureTextEntry={!showCurrentPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="current-password"
                  editable={!busy}
                />
              </InputBox>

              <Text style={styles.label}>New Password</Text>
              <InputBox
                focused={focused === "new"}
                status={
                  newError ? "invalid" : passwordValid ? "valid" : "default"
                }
                message={newError}
                shake={passwordShake}
                trailing={
                  <EyeToggle
                    label="new password"
                    visible={showNewPassword}
                    onPress={() => setShowNewPassword(!showNewPassword)}
                  />
                }
              >
                {lockIcon}
                <TextInput
                  style={styles.input}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  onFocus={() => setFocused("new")}
                  onBlur={() => handleBlur("new")}
                  placeholder="New password"
                  placeholderTextColor={C.placeholder}
                  secureTextEntry={!showNewPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  editable={!busy}
                />
              </InputBox>

              <View style={styles.checklist}>
                <Requirement met={hasLength} label="At least 8 characters" />
                <Requirement met={hasNumber} label="At least 1 number" />
                <Requirement
                  met={hasSpecial}
                  label="At least 1 special character"
                />
              </View>

              <Text style={styles.label}>Confirm New Password</Text>
              <InputBox
                focused={focused === "confirm"}
                status={
                  confirmError
                    ? "invalid"
                    : passwordsMatch
                      ? "valid"
                      : "default"
                }
                message={confirmError}
                shake={passwordShake}
                trailing={
                  <EyeToggle
                    label="confirmation password"
                    visible={showConfirmPassword}
                    onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                  />
                }
              >
                {lockIcon}
                <TextInput
                  style={styles.input}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  onFocus={() => setFocused("confirm")}
                  onBlur={() => handleBlur("confirm")}
                  placeholder="Confirm new password"
                  placeholderTextColor={C.placeholder}
                  secureTextEntry={!showConfirmPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  editable={!busy}
                  returnKeyType="go"
                  onSubmitEditing={handleChangePassword}
                />
              </InputBox>

              <Pressable
                style={({ pressed }) => [
                  styles.saveButton,
                  (busy || !canChangePassword) && styles.disabledButton,
                  pressed && styles.pressedButton,
                ]}
                onPress={handleChangePassword}
                disabled={busy || !canChangePassword}
                accessibilityRole="button"
              >
                {savingPassword ? (
                  <ActivityIndicator color={C.white} />
                ) : (
                  <Text style={styles.saveButtonText}>Update Password</Text>
                )}
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // ==========================================
  // LAYOUT
  // ==========================================
  safe: {
    flex: 1,
    backgroundColor: C.teal,
  },
  page: {
    flex: 1,
    backgroundColor: C.bg,
  },
  keyboardArea: {
    flex: 1,
    backgroundColor: C.bg,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: C.bg,
  },
  content: {
    padding: 20,
    paddingBottom: 40,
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
  backButton: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 18,
    paddingVertical: 6,
    paddingLeft: 10,
    paddingRight: 16,
    borderRadius: 20,
    backgroundColor: C.pale,
  },
  backButtonText: {
    color: C.teal,
    fontSize: 14,
    fontWeight: "700",
  },
  heading: {
    color: C.white,
    fontSize: 27,
    fontWeight: "900",
  },
  subtitle: {
    color: C.white,
    fontSize: 13,
    opacity: 0.85,
    marginTop: 6,
    lineHeight: 19,
  },

  // ==========================================
  // FORM SECTIONS
  // ==========================================
  section: {
    backgroundColor: C.white,
    borderRadius: 18,
    padding: 20,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: C.border,
  },
  sectionTitle: {
    color: C.text,
    fontSize: 19,
    fontWeight: "800",
    marginBottom: 6,
  },
  sectionDescription: {
    color: C.muted,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 22,
  },

  // ==========================================
  // INPUT FIELDS
  // ==========================================
  label: {
    color: C.text,
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 8,
  },
  inputGroup: {
    marginBottom: 20,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    height: 54,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    backgroundColor: C.bg,
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    height: "100%",
    fontSize: 15,
    fontWeight: "500",
    color: C.text,
  },
  statusIcon: {
    marginHorizontal: 6,
  },
  eyeButton: {
    padding: 4,
  },
  message: {
    marginTop: 6,
    fontSize: 13,
    color: C.muted,
  },
  errorMessage: {
    color: C.errorRed,
  },
  checklist: {
    marginTop: -10,
    marginBottom: 20,
    gap: 6,
  },
  requirement: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  requirementText: {
    fontSize: 13,
    fontWeight: "500",
  },

  // ==========================================
  // BUTTONS
  // ==========================================
  saveButton: {
    height: 54,
    borderRadius: 16,
    backgroundColor: C.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  disabledButton: {
    opacity: 0.5,
  },
  pressedButton: {
    transform: [{ scale: 0.98 }],
  },
  saveButtonText: {
    color: C.white,
    fontSize: 15,
    fontWeight: "800",
  },

  // ==========================================
  // LOADING
  // ==========================================
  loadingText: {
    color: C.muted,
    fontSize: 14,
    marginTop: 12,
  },
});
