import { useState } from "react";
import { SafeAreaView, ScrollView, View, Text, TextInput, Pressable, StyleSheet, Alert } from "react-native";
import { router } from "expo-router";

const NAVY = "#101C35";
const BLUE = "#315A91";
const GOLD = "#C9A96E";
const MUTED = "#778197";

type Mode = "login" | "signup";

function isEgyptianPhone(value: string) {
  const digits = value.replace(/[\s-]/g, "");
  return /^(?:\+20|0020|0)?1[0125]\d{8}$/.test(digits);
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export default function LoginScreen() {
  const [mode, setMode] = useState<Mode>("login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");

  function submit() {
    const value = identifier.trim();
    if (!isEmail(value) && !isEgyptianPhone(value)) {
      Alert.alert("راجع بيانات الدخول", "اكتب بريدًا إلكترونيًا صحيحًا أو رقم موبايل مصري يبدأ بـ 010 أو 011 أو 012 أو 015.");
      return;
    }
    if (mode === "signup" && fullName.trim().length < 2) {
      Alert.alert("الاسم مطلوب", "اكتب اسمك بالكامل للمتابعة.");
      return;
    }
    if (password.length < 6) {
      Alert.alert("كلمة المرور قصيرة", "اكتب كلمة مرور من 6 أحرف أو أرقام على الأقل.");
      return;
    }
    Alert.alert("الربط قيد التجهيز", "واجهة التسجيل والتحقق من البيانات جاهزة مبدئيًا. لم يتم ربط تسجيل الدخول بقاعدة البيانات بعد، لذلك لم يتم إنشاء حساب أو تسجيل دخول.");
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>→ رجوع</Text></Pressable>
        <View style={styles.brandMark}><Text style={styles.markText}>ف</Text></View>
        <Text style={styles.brand}>FORIRA</Text>
        <Text style={styles.title}>{mode === "login" ? "أهلاً بعودتك" : "أنشئ حسابك"}</Text>
        <Text style={styles.subtitle}>سجّل بالبريد الإلكتروني أو رقم الموبايل المصري</Text>

        <View style={styles.tabs}>
          <Pressable onPress={() => setMode("login")} style={[styles.tab, mode === "login" && styles.activeTab]}><Text style={[styles.tabText, mode === "login" && styles.activeTabText]}>تسجيل الدخول</Text></Pressable>
          <Pressable onPress={() => setMode("signup")} style={[styles.tab, mode === "signup" && styles.activeTab]}><Text style={[styles.tabText, mode === "signup" && styles.activeTabText]}>حساب جديد</Text></Pressable>
        </View>

        <View style={styles.form}>
          {mode === "signup" ? <>
            <Text style={styles.label}>الاسم بالكامل</Text>
            <TextInput value={fullName} onChangeText={setFullName} placeholder="اكتب اسمك" placeholderTextColor="#929BAD" style={styles.input} textAlign="right" />
          </> : null}
          <Text style={styles.label}>البريد الإلكتروني أو رقم الموبايل</Text>
          <TextInput value={identifier} onChangeText={setIdentifier} placeholder="example@mail.com أو 010..." placeholderTextColor="#929BAD" style={styles.input} textAlign="right" autoCapitalize="none" keyboardType="email-address" />
          <Text style={styles.label}>كلمة المرور</Text>
          <TextInput value={password} onChangeText={setPassword} placeholder="6 أحرف أو أرقام على الأقل" placeholderTextColor="#929BAD" style={styles.input} textAlign="right" secureTextEntry />
          <Pressable onPress={submit} style={styles.primary}><Text style={styles.primaryText}>{mode === "login" ? "دخول" : "إنشاء الحساب"}</Text></Pressable>
          <Text style={styles.hint}>سيتم تفعيل الحسابات فعليًا بعد توصيل شاشة الدخول بخدمة المصادقة الآمنة.</Text>
        </View>
        <Text style={styles.footer}>FORIRA · مشوارك أسهل</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F4F6FA" },
  content: { padding: 22, paddingBottom: 40 },
  back: { alignSelf: "flex-start", paddingVertical: 8 },
  backText: { color: BLUE, fontWeight: "700" },
  brandMark: { alignSelf: "center", marginTop: 22, width: 58, height: 58, borderRadius: 19, backgroundColor: NAVY, alignItems: "center", justifyContent: "center" },
  markText: { color: GOLD, fontSize: 30, fontWeight: "900" },
  brand: { color: NAVY, fontSize: 22, fontWeight: "900", letterSpacing: 2, textAlign: "center", marginTop: 10 },
  title: { color: NAVY, fontSize: 24, fontWeight: "900", textAlign: "right", marginTop: 28 },
  subtitle: { color: MUTED, textAlign: "right", marginTop: 6, marginBottom: 20, fontSize: 13 },
  tabs: { flexDirection: "row-reverse", backgroundColor: "#E9EDF3", borderRadius: 14, padding: 4, marginBottom: 16 },
  tab: { flex: 1, borderRadius: 11, padding: 12, alignItems: "center" },
  activeTab: { backgroundColor: "#FFFFFF" },
  tabText: { color: MUTED, fontSize: 13, fontWeight: "700" },
  activeTabText: { color: NAVY },
  form: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 18, borderWidth: 1, borderColor: "#E5E9F0" },
  label: { color: NAVY, fontSize: 13, fontWeight: "800", textAlign: "right", marginTop: 12, marginBottom: 7 },
  input: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: "#E3E8F0", backgroundColor: "#FAFBFD", paddingHorizontal: 13, color: NAVY, fontSize: 14 },
  primary: { backgroundColor: BLUE, borderRadius: 14, minHeight: 52, alignItems: "center", justifyContent: "center", marginTop: 22 },
  primaryText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
  hint: { color: MUTED, textAlign: "center", fontSize: 11, lineHeight: 18, marginTop: 13 },
  footer: { color: MUTED, textAlign: "center", fontSize: 11, marginTop: 24 }
});
