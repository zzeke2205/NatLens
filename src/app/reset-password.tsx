import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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

import { supabase } from "@/lib/supabase";

const C = {
  primaryTeal: "#34857B",
  textDark: "#1C2B23",
  textSecondary: "#718078",
  accentRed: "#F04D2D",
  background: "#F1FAF4",
  white: "#FFFFFF",
  border: "#DCE5E1",
  placeholder: "#A0ACA6",
  lock: "#D6B47C",
};

export default function ResetPasswordScreen() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [checkingLink, setCheckingLink] = useState(true);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [linkError, setLinkError] = useState("");

  const processedUrls = useRef(new Set<string>());
  const url = Linking.useLinkingURL();

  useEffect(() => {
    let mounted = true;

    async function handleRecoveryUrl(url: string) {
      if (processedUrls.current.has(url)) return;
      processedUrls.current.add(url);

      try {
        const parsedUrl = new URL(url);
        const query = parsedUrl.searchParams;
        const hash = new URLSearchParams(parsedUrl.hash.replace(/^#/, ""));

        const errorDescription =
          query.get("error_description") || hash.get("error_description");

        if (errorDescription) {
          throw new Error(
            decodeURIComponent(errorDescription.replace(/\+/g, " ")),
          );
        }

        const code = query.get("code");

        if (code) {
          const { data, error } =
            await supabase.auth.exchangeCodeForSession(code);

          if (error) {
            console.log("Password reset verification error:", error);
            throw error;
          }

          console.log("Password reset session:", !!data.session);
        } else {
          const accessToken = hash.get("access_token");
          const refreshToken = hash.get("refresh_token");

          if (!accessToken || !refreshToken) {
            throw new Error(
              "The recovery link is incomplete or invalid. Please request a new password reset email.",
            );
          }

          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          if (error) throw error;
        }

        if (mounted) {
          setRecoveryReady(true);
          setLinkError("");
        }
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Unable to verify the recovery link.";

        if (mounted) {
          setLinkError(message);
          setRecoveryReady(false);
        }
      } finally {
        if (mounted) setCheckingLink(false);
      }
    }

    if (url) handleRecoveryUrl(url);
  }, [url]);

  useEffect(() => {
    if (!checkingLink) return;

    const timer = setTimeout(() => {
      setLinkError("No recovery link received. Please request a new one.");
      setCheckingLink(false);
    }, 10000);

    return () => clearTimeout(timer);
  }, [checkingLink]);

  async function handleUpdatePassword() {
    if (!password || !confirmPassword) {
      Alert.alert("Missing information", "Please fill in both fields.");
      return;
    }

    if (password.length < 6) {
      Alert.alert(
        "Invalid password",
        "Your password must be at least 6 characters.",
      );
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert(
        "Passwords do not match",
        "Please make sure both passwords are identical.",
      );
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password,
      });

      if (error) throw error;

      await supabase.auth.signOut();

      Alert.alert(
        "Password updated!",
        "Your password has been changed successfully. Please sign in with your new password.",
        [
          {
            text: "Continue",
            onPress: () => router.replace("/login"),
          },
        ],
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Something went wrong.";

      Alert.alert("Password Update Failed", message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={s.safeArea}>
      <StatusBar style="dark" />

      <KeyboardAvoidingView
        style={s.container}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={s.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={s.content}>
            <View style={s.iconCircle}>
              <MaterialCommunityIcons
                name="lock-reset"
                size={42}
                color={C.primaryTeal}
              />
            </View>

            <Text style={s.title}>Reset Password</Text>

            <Text style={s.subtitle}>
              Create a new password for your NatLens account.
            </Text>

            {checkingLink ? (
              <View style={s.statusContainer}>
                <ActivityIndicator size="large" color={C.primaryTeal} />
                <Text style={s.statusText}>
                  Verifying your recovery link...
                </Text>
              </View>
            ) : !recoveryReady ? (
              <View style={s.errorContainer}>
                <Feather name="alert-circle" size={34} color={C.accentRed} />
                <Text style={s.errorTitle}>Unable to verify link</Text>
                <Text style={s.errorText}>{linkError}</Text>
              </View>
            ) : (
              <>
                <View style={s.inputGroup}>
                  <Text style={s.inputLabel}>New Password</Text>

                  <View style={s.inputWrapper}>
                    <MaterialCommunityIcons
                      name="lock-outline"
                      size={23}
                      color={C.lock}
                      style={s.inputIcon}
                    />

                    <TextInput
                      style={s.input}
                      placeholder="Enter new password"
                      placeholderTextColor={C.placeholder}
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!loading}
                    />

                    <Pressable
                      onPress={() => setShowPassword((previous) => !previous)}
                      style={s.eyeIconContainer}
                      accessibilityRole="button"
                      accessibilityLabel={
                        showPassword ? "Hide password" : "Show password"
                      }
                    >
                      <Feather
                        name={showPassword ? "eye-off" : "eye"}
                        size={21}
                        color={C.textSecondary}
                      />
                    </Pressable>
                  </View>
                </View>

                <View style={s.inputGroup}>
                  <Text style={s.inputLabel}>Confirm New Password</Text>

                  <View style={s.inputWrapper}>
                    <MaterialCommunityIcons
                      name="lock-outline"
                      size={23}
                      color={C.lock}
                      style={s.inputIcon}
                    />

                    <TextInput
                      style={s.input}
                      placeholder="Re-type new password"
                      placeholderTextColor={C.placeholder}
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      secureTextEntry={!showConfirmPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!loading}
                    />

                    <Pressable
                      onPress={() =>
                        setShowConfirmPassword((previous) => !previous)
                      }
                      style={s.eyeIconContainer}
                      accessibilityRole="button"
                      accessibilityLabel={
                        showConfirmPassword
                          ? "Hide confirmation password"
                          : "Show confirmation password"
                      }
                    >
                      <Feather
                        name={showConfirmPassword ? "eye-off" : "eye"}
                        size={21}
                        color={C.textSecondary}
                      />
                    </Pressable>
                  </View>
                </View>

                <Text style={s.helperText}>
                  Your password must contain at least 6 characters.
                </Text>

                <Pressable
                  style={[s.mainButton, loading && s.disabledButton]}
                  onPress={handleUpdatePassword}
                  disabled={loading}
                  accessibilityRole="button"
                >
                  {loading ? (
                    <ActivityIndicator color={C.white} />
                  ) : (
                    <Text style={s.buttonText}>UPDATE PASSWORD</Text>
                  )}
                </Pressable>
              </>
            )}

            <Pressable
              style={s.backButton}
              onPress={() => router.replace("/login")}
              disabled={loading}
            >
              <Feather name="arrow-left" size={17} color={C.primaryTeal} />
              <Text style={s.backButtonText}>Back to Login</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  // ==========================================
  // BASE LAYOUT
  // ==========================================
  safeArea: {
    flex: 1,
    backgroundColor: C.background,
  },
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
  },
  content: {
    paddingHorizontal: 24,
    paddingVertical: 36,
  },

  // ==========================================
  // HEADER & ICON
  // ==========================================
  iconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "#DDF1E5",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 24,
  },
  title: {
    fontSize: 32,
    fontWeight: "900",
    color: C.primaryTeal,
    textAlign: "center",
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: "500",
    color: C.textSecondary,
    textAlign: "center",
    lineHeight: 24,
    marginBottom: 36,
  },

  // ==========================================
  // FORM FIELDS & INPUTS
  // ==========================================
  inputGroup: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 16,
    fontWeight: "700",
    color: C.textDark,
    marginBottom: 10,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    height: 54,
    paddingHorizontal: 16,
    backgroundColor: C.white,
  },
  inputIcon: {
    marginRight: 14,
  },
  input: {
    flex: 1,
    fontSize: 16,
    fontWeight: "500",
    color: C.textDark,
    height: "100%",
  },
  eyeIconContainer: {
    padding: 4,
  },
  helperText: {
    fontSize: 13,
    color: C.textSecondary,
    marginTop: -8,
    marginBottom: 24,
  },

  // ==========================================
  // PRIMARY BUTTON
  // ==========================================
  mainButton: {
    backgroundColor: C.primaryTeal,
    borderRadius: 16,
    height: 54,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 8,
  },
  buttonText: {
    color: C.white,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  disabledButton: {
    opacity: 0.7,
  },

  // ==========================================
  // BACK BUTTON
  // ==========================================
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 28,
    gap: 8,
  },
  backButtonText: {
    color: C.primaryTeal,
    fontSize: 15,
    fontWeight: "700",
  },

  // ==========================================
  // LOADING & STATUS
  // ==========================================
  statusContainer: {
    alignItems: "center",
    paddingVertical: 40,
  },
  statusText: {
    marginTop: 16,
    fontSize: 15,
    color: C.textSecondary,
  },

  // ==========================================
  // ERROR STATE
  // ==========================================
  errorContainer: {
    alignItems: "center",
    paddingVertical: 20,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: C.textDark,
    marginTop: 16,
    marginBottom: 8,
  },
  errorText: {
    fontSize: 14,
    color: C.textSecondary,
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 20,
  },
});
