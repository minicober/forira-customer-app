import { useEffect, useRef, useState } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { supabase } from "../src/lib/supabase";

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const segmentsRef = useRef(segments);
  const [checkingSession, setCheckingSession] = useState(true);

  // Keep the latest route available without rebuilding the auth subscription
  // every time Expo Router changes segments.
  segmentsRef.current = segments;

  useEffect(() => {
    let mounted = true;

    async function checkInitialSession() {
      const { data, error } = await supabase.auth.getSession();
      if (!mounted) return;
      if (error) console.warn("Session check failed:", error.message);

      const onLoginScreen = segmentsRef.current[0] === "login";
      if (!data.session && !onLoginScreen) router.replace("/login");
      else if (data.session && onLoginScreen) router.replace("/");
      setCheckingSession(false);
    }

    void checkInitialSession();

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      const onLoginScreen = segmentsRef.current[0] === "login";
      if (event === "SIGNED_OUT" && !onLoginScreen) router.replace("/login");
      if (event === "SIGNED_IN" && session && onLoginScreen) router.replace("/");
    });

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [router]);

  if (checkingSession) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F4F6FA" }}>
        <ActivityIndicator size="large" color="#315A91" />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#F4F6FA" } }} />
    </>
  );
}
