import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { Href, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ReactNode, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  ViewStyle,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { G, Path } from "react-native-svg";

import { supabase } from "@/lib/supabase";

const COLORS = {
  primaryTeal: "#34857B",
  primaryGreen: "#66C07D",
  textDark: "#1C2B23",
  textSecondary: "#718078",
  accentRed: "#F04D2D",
  errorRed: "#E22B41",
  background: "#F1FAF4",
  white: "#FFFFFF",
  border: "#DCE5E1",
  placeholder: "#A0ACA6",
  leaf: "#8FD0AC",
  lock: "#D6B47C",
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type FieldName = "username" | "email" | "password" | "confirm";
type FieldStatus = "default" | "valid" | "invalid" | "checking";
type UsernameResult = "available" | "taken" | "unknown";

function LeafFan({
  angles,
  style,
}: {
  angles: number[];
  style: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[s.leafFan, style]}>
      <Svg width={220} height={220} viewBox="-110 -110 220 220">
        {angles.map((angle) => (
          <G key={angle} rotation={angle}>
            <Path
              d="M8 0 C32 -20 76 -17 108 0 C76 17 32 20 8 0 Z"
              fill={COLORS.leaf}
              opacity={0.5}
            />
            <Path d="M10 0 L100 0" stroke={COLORS.background} strokeWidth={1} />
          </G>
        ))}
      </Svg>
    </View>
  );
}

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
    ? COLORS.errorRed
    : status === "valid"
      ? COLORS.primaryGreen
      : COLORS.border;

  const borderColor = focus.interpolate({
    inputRange: [0, 1],
    outputRange: [restingColor, invalid ? COLORS.errorRed : COLORS.primaryTeal],
  });

  return (
    <Animated.View style={{ transform: [{ translateX: invalid ? shake : 0 }] }}>
      <Animated.View style={[s.inputWrapper, { borderColor }]}>
        {children}

        {status === "checking" && (
          <ActivityIndicator size="small" color={COLORS.primaryTeal} />
        )}
        {(status === "valid" || invalid) && (
          <Feather
            name={invalid ? "alert-circle" : "check-circle"}
            size={19}
            color={invalid ? COLORS.errorRed : COLORS.primaryTeal}
            style={s.statusIcon}
          />
        )}

        {trailing}
      </Animated.View>

      {!!message && (
        <FadeIn key={message}>
          <Text
            style={[s.message, invalid && s.errorMessage]}
            accessibilityLiveRegion="polite"
          >
            {message}
          </Text>
        </FadeIn>
      )}
    </Animated.View>
  );
}

function Requirement({ met, label }: { met: boolean; label: string }) {
  const color = met ? COLORS.primaryTeal : COLORS.textSecondary;

  return (
    <FadeIn key={String(met)}>
      <View style={s.requirement}>
        <Feather
          name={met ? "check-circle" : "circle"}
          size={15}
          color={color}
        />
        <Text style={[s.requirementText, { color }]}>{label}</Text>
      </View>
    </FadeIn>
  );
}

export default function LoginScreen() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acknowledgedPrivacy, setAcknowledgedPrivacy] = useState(false);
  const [confirmedAdult, setConfirmedAdult] = useState(false);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [sendingResetEmail, setSendingResetEmail] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [focused, setFocused] = useState<FieldName | null>(null);
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>(
    {},
  );
  const [submitted, setSubmitted] = useState(false);
  const [usernameCheck, setUsernameCheck] = useState<{
    name: string;
    result: UsernameResult;
  } | null>(null);
  const [recheck, setRecheck] = useState(0);
  const submitting = useRef(false);
  const shake = useRef(new Animated.Value(0)).current;
  const { width } = useWindowDimensions();

  const cleanUsername = username.trim().toLowerCase();
  const cleanEmail = email.trim().toLowerCase();

  // Debounced username availability check using the profiles table
  useEffect(() => {
    if (!isSignUp || cleanUsername.length < 3 || cleanUsername.length > 30) {
      return;
    }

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
        setUsernameCheck({
          name: cleanUsername,
          result,
        });
      }
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isSignUp, cleanUsername, recheck]);

  // Validation
  const usernameLengthValid =
    cleanUsername.length >= 3 && cleanUsername.length <= 30;

  const usernameState =
    !cleanUsername || !usernameLengthValid
      ? "idle"
      : usernameCheck?.name === cleanUsername
        ? usernameCheck.result
        : "checking";

  const emailValid = EMAIL_REGEX.test(cleanEmail);
  const hasLength = password.length >= 8;
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(password);
  const passwordValid = hasLength && hasNumber && hasSpecial;
  const passwordsMatch = !!confirmPassword && password === confirmPassword;

  const canRegister =
    usernameState === "available" &&
    emailValid &&
    passwordValid &&
    passwordsMatch &&
    acceptedTerms &&
    acknowledgedPrivacy &&
    confirmedAdult;

  // Errors appear only after a field was left or a submit was attempted
  const show = (field: FieldName) => submitted || !!touched[field];

  const usernameError =
    !cleanUsername && show("username")
      ? "Please enter a username."
      : cleanUsername.length > 0 && cleanUsername.length < 3 && show("username")
        ? "Username must be at least 3 characters."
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
        : "");

  const emailError =
    !emailValid && show("email")
      ? cleanEmail
        ? "Please enter a valid email address."
        : "Please enter your email."
      : "";

  const passwordError = isSignUp
    ? !passwordValid && show("password")
      ? "Please meet all the requirements below."
      : ""
    : !password && submitted
      ? "Please enter your password."
      : "";

  const mismatchVisible =
    !passwordsMatch &&
    (show("confirm") ||
      (!!confirmPassword && !password.startsWith(confirmPassword)));
  const confirmError = mismatchVisible
    ? confirmPassword
      ? "Passwords do not match."
      : "Please re-type your password."
    : "";

  function handleBlur(field: FieldName) {
    setFocused(null);
    setTouched((previous) => ({ ...previous, [field]: true }));
  }

  function shakeInvalidFields() {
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

  async function handleAuth() {
    if (submitting.current) return;

    const formValid = isSignUp ? canRegister : emailValid && !!password;

    if (!formValid) {
      setSubmitted(true);
      shakeInvalidFields();
      return;
    }

    submitting.current = true;
    setLoading(true);

    try {
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              username: cleanUsername,
            },
          },
        });

        if (error) {
          throw error;
        }

        if (!data.session) {
          Alert.alert(
            "Check your email",
            "Your account was created. Confirm your email, then sign in.",
          );

          setIsSignUp(false);
          setPassword("");
          setConfirmPassword("");
          setTouched({});
          setSubmitted(false);
        } else {
          Alert.alert("Welcome to NatLens!", "Your account is ready.");

          router.replace("/(tabs)");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (error) {
          throw error;
        }

        // Check whether the logged-in account is staff
        const { data: isStaff, error: roleError } =
          await supabase.rpc("is_staff");

        if (roleError) {
          throw roleError;
        }

        // Redirect according to account role
        if (isStaff) {
          router.replace("/staff" as Href);
        } else {
          router.replace("/(tabs)");
        }
      }
    } catch (error) {
      let message =
        error instanceof Error ? error.message : "Something went wrong.";

      if (isSignUp) {
        const lowerMessage = message.toLowerCase();

        if (
          lowerMessage.includes("already registered") ||
          lowerMessage.includes("user already exists") ||
          lowerMessage.includes("email_exists")
        ) {
          message = "This email is already registered. Please sign in instead.";
        } else if (message.includes("Database error saving new user")) {
          message =
            "Your account couldn't be saved. The username may have just been taken.";
          setUsernameCheck(null);
          setRecheck((previous) => previous + 1);
        }
      }

      Alert.alert(isSignUp ? "Sign Up Failed" : "Login Failed", message);
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail) {
      Alert.alert(
        "Email required",
        "Please enter your registered email address first.",
      );
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(cleanEmail)) {
      Alert.alert("Invalid email", "Please enter a valid email address.");
      return;
    }

    Alert.alert(
      "Reset your password?",
      `Send a password reset link to ${cleanEmail}?`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Send Reset Link",
          onPress: async () => {
            setSendingResetEmail(true);

            try {
              const { error } = await supabase.auth.resetPasswordForEmail(
                cleanEmail,
                {
                  redirectTo: "natlens://reset-password",
                },
              );

              if (error) throw error;

              Alert.alert(
                "Check your email",
                "If an account exists for this email, you should receive a password reset link shortly.",
              );
            } catch (error) {
              const message =
                error instanceof Error
                  ? error.message
                  : "Something went wrong.";

              Alert.alert("Password Reset Failed", message);
            } finally {
              setSendingResetEmail(false);
            }
          },
        },
      ],
    );
  }

  return (
    <SafeAreaView
      style={s.safeArea}
      edges={isSignUp ? ["top", "bottom"] : ["bottom"]}
    >
      <StatusBar style={isSignUp ? "dark" : "light"} />

      <KeyboardAvoidingView
        style={s.container}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={s.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={s.content}>
            {/* Background Decorations */}
            <View style={s.decorContainer} pointerEvents="none">
              <View style={[s.decorTop, { top: isSignUp ? 0 : width * 0.625 }]}>
                <LeafFan angles={[5, 40, 75]} style={s.leavesTopLeft} />
                <LeafFan angles={[105, 140, 175]} style={s.leavesTopRight} />
              </View>
              <View style={s.decorBottom} />
              <LeafFan angles={[-15, -55, -95]} style={s.leavesBottomLeft} />
              <LeafFan angles={[-90, -125, -160]} style={s.leavesBottomRight} />
            </View>
            {/* Login: Wildlife Header */}
            {!isSignUp && (
              <View style={[s.jaguarHeader, { height: width * 0.625 }]}>
                <Image
                  source={require("../../assets/branding/auth-jaguar-header.png")}
                  style={s.jaguarImage}
                  resizeMode="cover"
                />
                <Svg
                  style={s.wave}
                  width={width}
                  height={46}
                  viewBox="0 0 448 46"
                  preserveAspectRatio="none"
                >
                  <Path
                    d="M0 4 C25 25 60 35 105 35 C150 35 170 30 220 34 C260 37 280 45 315 44 C370 42 415 25 448 3 L448 46 L0 46 Z"
                    fill={COLORS.background}
                  />
                </Svg>
              </View>
            )}

            {/* Brand and Welcome */}
            <View style={s.headerContainer}>
              <Image
                source={require("../../assets/branding/natlens-alternative.png")}
                style={s.brandLogo}
                resizeMode="contain"
              />

              <Text style={s.welcomeTitle}>
                {isSignUp ? "Join NatLens!" : "Welcome back!"}
              </Text>

              <Text style={s.welcomeSubtitle}>
                {isSignUp
                  ? "Start your zoo adventure today."
                  : "Sign in to continue your zoo adventure."}
              </Text>
            </View>

            {/* Input Form */}
            <View style={s.formContainer}>
              {isSignUp && (
                <View style={s.inputGroup}>
                  <Text style={s.inputLabel}>Username</Text>

                  <InputBox
                    focused={focused === "username"}
                    status={usernameStatus}
                    message={usernameMessage}
                    shake={shake}
                  >
                    <Feather
                      name="user"
                      size={22}
                      color={COLORS.placeholder}
                      style={s.inputIcon}
                    />

                    <TextInput
                      style={s.input}
                      placeholder="explorer123"
                      placeholderTextColor="#A0C1C0"
                      value={username}
                      onChangeText={setUsername}
                      onFocus={() => setFocused("username")}
                      onBlur={() => handleBlur("username")}
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={30}
                      editable={!loading}
                      returnKeyType="next"
                    />
                  </InputBox>
                </View>
              )}

              <View style={s.inputGroup}>
                <Text style={s.inputLabel}>Email</Text>

                <InputBox
                  focused={focused === "email"}
                  status={emailError ? "invalid" : "default"}
                  message={emailError || ""}
                  shake={shake}
                >
                  <Feather
                    name="mail"
                    size={22}
                    color={COLORS.placeholder}
                    style={s.inputIcon}
                  />

                  <TextInput
                    style={s.input}
                    placeholder="user@email.com"
                    placeholderTextColor="#A0C1C0"
                    value={email}
                    onChangeText={setEmail}
                    onFocus={() => setFocused("email")}
                    onBlur={() => handleBlur("email")}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    autoComplete="email"
                    editable={!loading}
                    returnKeyType="next"
                  />
                </InputBox>
              </View>

              <View style={s.inputGroup}>
                <Text style={s.inputLabel}>Password</Text>

                <InputBox
                  focused={focused === "password"}
                  status={
                    passwordError
                      ? "invalid"
                      : isSignUp && passwordValid
                        ? "valid"
                        : "default"
                  }
                  message={passwordError}
                  shake={shake}
                  trailing={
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
                        color={COLORS.textSecondary}
                      />
                    </Pressable>
                  }
                >
                  <MaterialCommunityIcons
                    name="lock-outline"
                    size={23}
                    color={COLORS.lock}
                    style={s.inputIcon}
                  />

                  <TextInput
                    style={s.input}
                    placeholder="••••••••"
                    placeholderTextColor="#A0C1C0"
                    value={password}
                    onChangeText={setPassword}
                    onFocus={() => setFocused("password")}
                    onBlur={() => handleBlur("password")}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete={
                      isSignUp ? "new-password" : "current-password"
                    }
                    editable={!loading}
                    returnKeyType={isSignUp ? "next" : "go"}
                    onSubmitEditing={() => {
                      if (!isSignUp) {
                        handleAuth();
                      }
                    }}
                  />
                </InputBox>

                {isSignUp && (
                  <View style={s.checklist}>
                    <Requirement
                      met={hasLength}
                      label="At least 8 characters"
                    />
                    <Requirement met={hasNumber} label="At least 1 number" />
                    <Requirement
                      met={hasSpecial}
                      label="At least 1 special character"
                    />
                  </View>
                )}
              </View>

              {isSignUp && (
                <View style={s.inputGroup}>
                  <Text style={s.inputLabel}>Re-type Password</Text>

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
                    shake={shake}
                    trailing={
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
                          color={COLORS.textSecondary}
                        />
                      </Pressable>
                    }
                  >
                    <MaterialCommunityIcons
                      name="lock-outline"
                      size={23}
                      color={COLORS.lock}
                      style={s.inputIcon}
                    />

                    <TextInput
                      style={s.input}
                      placeholder="••••••••"
                      placeholderTextColor="#A0C1C0"
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      onFocus={() => setFocused("confirm")}
                      onBlur={() => handleBlur("confirm")}
                      secureTextEntry={!showConfirmPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="new-password"
                      editable={!loading}
                      returnKeyType="go"
                      onSubmitEditing={handleAuth}
                    />
                  </InputBox>
                </View>
              )}

              {/* Forgot Password Link */}
              {!isSignUp && (
                <Pressable
                  style={s.forgotPasswordContainer}
                  onPress={handleForgotPassword}
                  disabled={sendingResetEmail || loading}
                  accessibilityRole="button"
                >
                  <Text style={s.forgotPasswordText}>
                    {sendingResetEmail
                      ? "Sending reset link..."
                      : "Forgot password?"}
                  </Text>
                </Pressable>
              )}

              {isSignUp && (
                <View style={s.declarationsContainer}>
                  <Pressable
                    style={s.declarationRow}
                    onPress={() => setAcceptedTerms((value) => !value)}
                    disabled={loading}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: acceptedTerms }}
                  >
                    <Feather
                      name={acceptedTerms ? "check-square" : "square"}
                      size={21}
                      color={
                        acceptedTerms
                          ? COLORS.primaryTeal
                          : COLORS.textSecondary
                      }
                    />
                    <Text style={s.declarationText}>
                      I agree to the{" "}
                      <Text
                        style={s.declarationLink}
                        onPress={() => router.push("/legal/terms" as Href)}
                      >
                        Terms & Conditions
                      </Text>
                      .
                    </Text>
                  </Pressable>

                  <Pressable
                    style={s.declarationRow}
                    onPress={() => setAcknowledgedPrivacy((value) => !value)}
                    disabled={loading}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: acknowledgedPrivacy }}
                  >
                    <Feather
                      name={acknowledgedPrivacy ? "check-square" : "square"}
                      size={21}
                      color={
                        acknowledgedPrivacy
                          ? COLORS.primaryTeal
                          : COLORS.textSecondary
                      }
                    />
                    <Text style={s.declarationText}>
                      I acknowledge that I have read the{" "}
                      <Text
                        style={s.declarationLink}
                        onPress={() => router.push("/legal/terms" as Href)}
                      >
                        Privacy Notice
                      </Text>
                      .
                    </Text>
                  </Pressable>

                  <Pressable
                    style={s.declarationRow}
                    onPress={() => setConfirmedAdult((value) => !value)}
                    disabled={loading}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: confirmedAdult }}
                  >
                    <Feather
                      name={confirmedAdult ? "check-square" : "square"}
                      size={21}
                      color={
                        confirmedAdult
                          ? COLORS.primaryTeal
                          : COLORS.textSecondary
                      }
                    />
                    <Text style={s.declarationText}>
                      I confirm that I am at least 18 years old.
                    </Text>
                  </Pressable>

                  <Text style={s.declarationNote}>
                    Registration is currently limited to adults aged 18 and
                    above.
                  </Text>
                </View>
              )}

              {/* Submit Button */}
              <Pressable
                style={({ pressed }) => [
                  s.mainButton,
                  isSignUp && s.signUpButton,
                  (loading || (isSignUp && !canRegister)) && s.disabledButton,
                  pressed && s.pressedButton,
                ]}
                onPress={handleAuth}
                disabled={loading || (isSignUp && !canRegister)}
                accessibilityRole="button"
              >
                {loading ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <View style={s.buttonContent}>
                    {!isSignUp && (
                      <Feather
                        name="arrow-right"
                        size={22}
                        color={COLORS.white}
                        style={s.buttonArrow}
                      />
                    )}

                    <Text style={s.buttonText}>
                      {isSignUp ? "REGISTER" : "LOGIN"}
                    </Text>
                  </View>
                )}
              </Pressable>

              {/* Switch Between Login and Registration */}
              <View style={s.switchContainer}>
                <Text style={s.switchBaseText}>
                  {isSignUp ? "Already exploring? " : "New explorer? "}
                </Text>

                <Pressable
                  onPress={() => {
                    setIsSignUp((previous) => !previous);
                    setPassword("");
                    setConfirmPassword("");
                    setShowPassword(false);
                    setShowConfirmPassword(false);
                    setFocused(null);
                    setTouched({});
                    setSubmitted(false);
                    setUsernameCheck(null);
                    setAcceptedTerms(false);
                    setAcknowledgedPrivacy(false);
                    setConfirmedAdult(false);
                  }}
                  disabled={loading}
                  accessibilityRole="button"
                >
                  <Text style={s.switchActionText}>
                    {isSignUp ? "Login" : "Register"}
                  </Text>
                </Pressable>
              </View>
            </View>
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
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 10,
    paddingBottom: 28,
  },
  scrollContent: {
    flexGrow: 1,
  },
  formContainer: {
    width: "100%",
  },

  // ==========================================
  // HEADER & WELCOME
  // ==========================================
  headerContainer: {
    alignItems: "center",
    marginTop: 8,
    marginBottom: 22,
  },
  welcomeTitle: {
    fontSize: 36,
    fontWeight: "900",
    color: COLORS.primaryTeal,
    marginBottom: 8,
    textAlign: "center",
  },
  welcomeSubtitle: {
    fontSize: 16,
    fontWeight: "500",
    color: COLORS.textSecondary,
    textAlign: "center",
  },

  // ==========================================
  // BRANDING & LOGOS
  // ==========================================
  logo: {
    width: 220,
    height: 100,
    marginBottom: 20,
  },
  brandLogo: {
    width: 190,
    height: 50,
    marginBottom: 14,
  },

  // ==========================================
  // DECORATIVE ELEMENTS
  // ==========================================
  decorContainer: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: -10,
    right: -10,
    overflow: "hidden",
  },
  decorTop: {
    position: "absolute",
    left: 0,
    right: 0,
  },
  leafFan: {
    position: "absolute",
    width: 220,
    height: 220,
  },
  leavesTopLeft: {
    top: -100,
    left: -122,
  },
  leavesTopRight: {
    top: -122,
    right: -112,
  },
  leavesBottomLeft: {
    bottom: -125,
    left: -115,
  },
  leavesBottomRight: {
    bottom: -105,
    right: -112,
  },
  decorBottom: {
    position: "absolute",
    width: 280,
    height: 180,
    borderRadius: 100,
    backgroundColor: "#DDF1E5",
    opacity: 0.7,
    bottom: -105,
    left: -120,
    transform: [{ rotate: "25deg" }],
  },
  jaguarHeader: {
    marginHorizontal: -10,
    overflow: "hidden",
    backgroundColor: COLORS.primaryTeal,
  },
  jaguarImage: {
    width: "100%",
    height: "100%",
  },
  wave: {
    position: "absolute",
    left: 0,
    bottom: -1,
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
    color: COLORS.textDark,
    marginBottom: 10,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    height: 54,
    paddingHorizontal: 16,
    backgroundColor: COLORS.white,
  },
  inputIcon: {
    marginRight: 14,
  },
  input: {
    flex: 1,
    fontSize: 16,
    fontWeight: "500",
    color: COLORS.textDark,
    height: "100%",
  },

  // ==========================================
  // PASSWORD & INPUT STATUS
  // ==========================================
  statusIcon: {
    marginHorizontal: 6,
  },
  eyeIconContainer: {
    padding: 4,
  },
  checklist: {
    marginTop: 10,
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
  // MESSAGES & VALIDATION
  // ==========================================
  message: {
    marginTop: 6,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  errorMessage: {
    color: COLORS.errorRed,
  },

  // ==========================================
  // PASSWORD RECOVERY
  // ==========================================
  forgotPasswordContainer: {
    alignSelf: "flex-end",
    marginBottom: 24,
    marginTop: -4,
  },
  forgotPasswordText: {
    color: COLORS.accentRed,
    fontWeight: "700",
    fontSize: 15,
  },

  // ==========================================
  // BUTTONS
  // ==========================================
  mainButton: {
    backgroundColor: COLORS.primaryTeal,
    borderRadius: 16,
    height: 54,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 22,
  },
  signUpButton: {
    marginTop: 12,
  },
  buttonContent: {
    flexDirection: "row",
    alignItems: "center",
  },
  buttonArrow: {
    marginRight: 10,
  },
  buttonText: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  disabledButton: {
    opacity: 0.5,
  },
  pressedButton: {
    transform: [{ scale: 0.98 }],
  },

  // ==========================================
  // ACCOUNT SWITCH
  // ==========================================
  switchContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
  switchBaseText: {
    color: COLORS.textSecondary,
    fontWeight: "500",
    fontSize: 16,
  },
  switchActionText: {
    color: COLORS.accentRed,
    fontWeight: "800",
    fontSize: 16,
  },

  // ==========================================
  // LEGAL DECLARATIONS
  // ==========================================
  declarationsContainer: {
    gap: 14,
    marginTop: 2,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  declarationRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  declarationText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.textDark,
  },
  declarationLink: {
    color: COLORS.primaryTeal,
    fontWeight: "800",
    textDecorationLine: "underline",
  },
  declarationNote: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary,
    marginLeft: 31,
  },
});
