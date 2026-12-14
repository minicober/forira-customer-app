import { useEffect, useState } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { supabase } from "../src/lib/supabase";

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let mounted = true;
    const applyAuthRoute = (hasSession: boolean) => {
      if (!mounted) return;
      const onLoginScreen = segments[0] === "login";
      if (!hasSession && !onLoginScreen) router.replace("/login");
      else if (hasSession && onLoginScreen) router.replace("/");
      setCheckingSession(false);
    };

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) console.warn("Session check failed:", error.message);
      applyAuthRoute(!!data.session);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      applyAuthRoute(!!session);
    });

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [router, segments]);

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
