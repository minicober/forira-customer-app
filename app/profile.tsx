import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import {
  ActivityIndicator, Alert, Image, Pressable, SafeAreaView,
  ScrollView, StyleSheet, Text, TextInput, View
} from "react-native";
import { supabase } from "../src/lib/supabase";
import { decode } from "base64-arraybuffer";

const NAVY = "#111111";
const BLUE = "#B88900";
const MUTED = "#707070";

type ProfileData = { full_name: string | null; phone: string | null; email: string | null; avatar_path: string | null };

export default function ProfileScreen() {
  const [profile, setProfile] = useState<ProfileData>({ full_name: "", phone: null, email: null, avatar_path: null });
  const [name, setName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) { router.replace("/login"); return; }
      const { data, error } = await supabase.from("profiles")
        .select("full_name, phone, avatar_path")
        .eq("id", auth.user.id).maybeSingle();
      if (error) throw error;
      const next: ProfileData = {
        full_name: data?.full_name ?? auth.user.user_metadata?.full_name ?? "",
        phone: data?.phone ?? auth.user.phone ?? null,
        email: auth.user.email ?? null,
        avatar_path: data?.avatar_path ?? null
      };
      setProfile(next);
      setName(next.full_name ?? "");
      if (next.avatar_path) {
        const { data: signedData } = await supabase.storage.from("forira-avatars").createSignedUrl(next.avatar_path, 60 * 60);
        setAvatarUrl(signedData?.signedUrl ?? null);
      } else setAvatarUrl(null);
    } catch (e: any) {
      Alert.alert("تعذر تحميل الحساب", e.message ?? "حاول مرة أخرى");
    } finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { loadProfile(); }, [loadProfile]));

  const chooseAvatar = () => {
    Alert.alert("الصورة الشخصية", "اختار مصدر الصورة", [
      { text: "الكاميرا", onPress: () => { void uploadAvatar("camera"); } },
      { text: "معرض الصور", onPress: () => { void uploadAvatar("library"); } },
      { text: "إلغاء", style: "cancel" }
    ]);
  };

  const uploadAvatar = async (source: "camera" | "library") => {
    const permission = source === "camera"
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("الإذن مطلوب", source === "camera" ? "اسمح لفوريرا باستخدام الكاميرا." : "اسمح لفوريرا بالوصول إلى الصور.");
      return;
    }
    const result = source === "camera"
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.78, base64: true })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.78, base64: true });
    if (result.canceled || !result.assets[0]) return;
    setSaving(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error("سجل الدخول أولاً.");
      const asset = result.assets[0];
      const mime = asset.mimeType || "image/jpeg";
      if (!asset.base64 || !["image/jpeg", "image/png", "image/webp"].includes(mime)) {
        throw new Error("تعذر قراءة الصورة. استخدم JPG أو PNG أو WEBP.");
      }
      const extension = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      const path = auth.user.id + "/" + Date.now() + "." + extension;
      const { error: uploadError } = await supabase.storage.from("forira-avatars").upload(path, decode(asset.base64), {
        contentType: mime, upsert: false
      });
      if (uploadError) throw uploadError;
      const { data: signedData, error: signedError } = await supabase.storage.from("forira-avatars").createSignedUrl(path, 60 * 60);
      if (signedError || !signedData?.signedUrl) throw signedError ?? new Error("تعذر إنشاء رابط الصورة.");
      const { error: updateError } = await supabase.from("profiles").update({
        avatar_path: path, avatar_url: null
      }).eq("id", auth.user.id);
      if (updateError) throw updateError;
      setProfile(current => ({ ...current, avatar_path: path }));
      setAvatarUrl(signedData.signedUrl);
      Alert.alert("تم تحديث الصورة", "صورتك الشخصية اتحفظت بنجاح.");
    } catch (e: any) {
      Alert.alert("تعذر رفع الصورة", e.message ?? "حاول مرة أخرى");
    } finally { setSaving(false); }
  };

  const saveName = async () => {
    setSaving(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error("سجل الدخول أولاً.");
      const { error } = await supabase.from("profiles").update({
        full_name: name.trim()
      }).eq("id", auth.user.id);
      if (error) throw error;
      setProfile(current => ({ ...current, full_name: name.trim() }));
      Alert.alert("تم الحفظ", "تم تحديث بيانات حسابك.");
    } catch (e: any) { Alert.alert("تعذر الحفظ", e.message ?? "حاول مرة أخرى"); }
    finally { setSaving(false); }
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) { Alert.alert("تعذر تسجيل الخروج", error.message); return; }
    router.replace("/");
  };

  if (loading) return <SafeAreaView style={styles.safe}><ActivityIndicator color={BLUE} size="large" /></SafeAreaView>;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()}><Text style={styles.back}>رجوع</Text></Pressable>
          <Text style={styles.heading}>حسابي</Text>
        </View>
        <View style={styles.card}>
          <Pressable onPress={chooseAvatar} disabled={saving} style={styles.avatarWrap}>
            {avatarUrl ? <Image source={{ uri: avatarUrl }} style={styles.avatar} /> : <View style={styles.avatar}><Text style={styles.avatarLetter}>ف</Text></View>}
            <View style={styles.camera}><Text style={styles.cameraText}>＋</Text></View>
          </Pressable>
          <Text style={styles.hint}>اضغط على الصورة لتغييرها</Text>
          <Text style={styles.label}>الاسم بالكامل</Text>
          <TextInput value={name} onChangeText={setName} placeholder="اكتب اسمك" placeholderTextColor="#929BAD" style={styles.input} textAlign="right" />
          <Text style={styles.label}>رقم الموبايل</Text>
          <Text style={styles.readonly}>{profile.phone || "غير مضاف"}</Text>
          <Text style={styles.label}>البريد الإلكتروني</Text>
          <Text style={styles.readonly}>{profile.email || "غير مضاف"}</Text>
          <Pressable style={[styles.button, saving && styles.disabled]} onPress={saveName} disabled={saving}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>حفظ بيانات الحساب</Text>}
          </Pressable>
        </View>
        <Pressable style={styles.logout} onPress={signOut}><Text style={styles.logoutText}>تسجيل الخروج</Text></Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F4F6FA" },
  content: { padding: 20, paddingBottom: 36 },
  header: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 22 },
  heading: { color: NAVY, fontSize: 24, fontWeight: "900" },
  back: { color: BLUE, fontSize: 14, fontWeight: "700" },
  card: { backgroundColor: "#FFFFFF", borderRadius: 24, padding: 20, borderWidth: 1, borderColor: "#E8EBF1" },
  avatarWrap: { alignSelf: "center", marginTop: 8, marginBottom: 8 },
  avatar: { width: 112, height: 112, borderRadius: 56, backgroundColor: NAVY, alignItems: "center", justifyContent: "center" },
  avatarLetter: { color: "#FFFFFF", fontSize: 42, fontWeight: "900" },
  camera: { position: "absolute", bottom: 0, right: 0, width: 34, height: 34, borderRadius: 17, backgroundColor: BLUE, borderWidth: 3, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  cameraText: { color: "#111111", fontSize: 20, fontWeight: "800" },
  hint: { color: MUTED, fontSize: 12, textAlign: "center", marginBottom: 22 },
  label: { color: NAVY, fontSize: 13, fontWeight: "800", textAlign: "right", marginTop: 13, marginBottom: 7 },
  input: { minHeight: 48, borderWidth: 1, borderColor: "#E2E7EF", borderRadius: 13, paddingHorizontal: 14, color: NAVY, backgroundColor: "#FBFCFE" },
  readonly: { minHeight: 46, borderRadius: 13, backgroundColor: "#F4F6FA", color: MUTED, textAlign: "right", textAlignVertical: "center", paddingHorizontal: 14, paddingVertical: 13 },
  button: { backgroundColor: BLUE, borderRadius: 14, minHeight: 50, alignItems: "center", justifyContent: "center", marginTop: 22 },
  buttonText: { color: "#111111", fontSize: 14, fontWeight: "800" },
  disabled: { opacity: 0.65 },
  logout: { alignItems: "center", padding: 18, marginTop: 12 },
  logoutText: { color: "#9B3940", fontSize: 14, fontWeight: "800" }
});
