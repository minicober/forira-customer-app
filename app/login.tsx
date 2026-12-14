import { useState } from "react";
import { SafeAreaView, ScrollView, View, Text, TextInput, Pressable, StyleSheet, Alert, ActivityIndicator } from "react-native";
import { router } from "expo-router";
import { supabase } from "../src/lib/supabase";

const NAVY = "#101C35";
const BLUE = "#315A91";
const GOLD = "#C9A96E";
const MUTED = "#778197";

type Mode = "login" | "signup";
type LoginMethod = "email" | "phone";

function cleanPhone(value: string) {
  return value
    .replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[\s().-]/g, "")
    .replace(/[^0-9+]/g, "");
}
function normalizeEgyptianPhone(value: string) {
  let digits = cleanPhone(value);
  if (digits.startsWith("0020")) digits = digits.slice(4);
  else if (digits.startsWith("+20")) digits = digits.slice(3);
  else if (digits.startsWith("20") && digits.length >= 12) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return "+20" + digits;
}
function isEgyptianPhone(value: string) {
  return /^\+201[0125]\d{8}$/.test(normalizeEgyptianPhone(value));
}
function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export default function LoginScreen() {
  const [mode, setMode] = useState<Mode>("login");
  const [identifier, setIdentifier] = useState("");
  const [loginMethod, setLoginMethod] = useState<LoginMethod>("email");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit() {
    const value = identifier.trim();
    const email = loginMethod === "email" && isEmail(value) ? value.toLowerCase() : null;
    const phone = loginMethod === "phone" && isEgyptianPhone(value) ? normalizeEgyptianPhone(value) : null;
    if (!email && !phone) {
      Alert.alert("راجع بيانات الدخول", loginMethod === "email" ? "اكتب بريدًا إلكترونيًا صحيحًا مثل name@example.com." : "اكتب رقم موبايل مصري يبدأ بـ 010 أو 011 أو 012 أو 015.");
      return;
    }
    if (mode === "signup" && fullName.trim().length < 2) {
      Alert.alert("الاسم مطلوب", "اكتب اسمك بالكامل للمتابعة.");
      return;
    }
    if (password.length < (phone ? 8 : 6)) {
      Alert.alert("كلمة المرور قصيرة", phone
        ? "للتسجيل برقم الهاتف، استخدم كلمة مرور من 8 أحرف أو أرقام على الأقل."
        : "اكتب كلمة مرور من 6 أحرف أو أرقام على الأقل.");
      return;
    }

    setLoading(true);
    try {
      if (phone) {
        const { data, error } = await supabase.functions.invoke("customer-phone-auth", {
          body: {
            action: mode,
            phone,
            password,
            ...(mode === "signup" ? { full_name: fullName.trim() } : {}),
          },
        });
        if (error) {
          const detail = typeof data?.error === "string" ? data.error : error.message;
          throw new Error(detail || "تعذر الاتصال بخدمة تسجيل الهاتف.");
        }
        if (typeof data?.access_token !== "string" || typeof data?.refresh_token !== "string") {
          throw new Error(typeof data?.error === "string" ? data.error : "لم يتم استلام جلسة دخول صحيحة.");
        }
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token,
        });
        if (sessionError) throw sessionError;
        Alert.alert(mode === "signup" ? "تم إنشاء الحساب" : "تم تسجيل الدخول", "أهلاً بيك في فوريرا.");
        router.replace("/");
        return;
      }

      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email!,
          password,
          options: { data: { full_name: fullName.trim(), role: "customer" } },
        });
        if (error) throw error;
        if (data.session) {
          Alert.alert("تم إنشاء الحساب", "حسابك اتعمل بنجاح.");
          router.replace("/");
        } else {
          Alert.alert("راجع بريدك الإلكتروني", "تم إرسال رسالة تأكيد. افتح الرسالة لتفعيل الحساب ثم ارجع وسجّل الدخول.");
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email: email!, password });
        if (error) throw error;
        if (!data.session || !data.user) {
          throw new Error("لم يتم إنشاء جلسة دخول. حاول مرة أخرى.");
        }
        router.replace("/");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "حصل خطأ غير متوقع. حاول مرة أخرى.";
      Alert.alert("تعذر إكمال العملية", message);
    } finally {
      setLoading(false);
    }
  }


  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>→ رجوع</Text></Pressable>
        <View style={styles.hero}>
          <View style={styles.brandMark}><Text style={styles.markText}>ف</Text></View>
          <Text style={styles.brand}>FORIRA</Text>
          <Text style={styles.heroTagline}>مشوارك أسهل.. من أول خطوة</Text>
        </View>
        <Text style={styles.title}>{mode === "login" ? "أهلاً بعودتك" : "ابدأ رحلتك مع فوريرا"}</Text>
        <Text style={styles.subtitle}>سجّل بالبريد الإلكتروني أو رقم الموبايل المصري</Text>

        <>
          <View style={styles.tabs}>
            <Pressable onPress={() => setMode("login")} style={[styles.tab, mode === "login" && styles.activeTab]}><Text style={[styles.tabText, mode === "login" && styles.activeTabText]}>تسجيل الدخول</Text></Pressable>
            <Pressable onPress={() => setMode("signup")} style={[styles.tab, mode === "signup" && styles.activeTab]}><Text style={[styles.tabText, mode === "signup" && styles.activeTabText]}>حساب جديد</Text></Pressable>
          </View>
          <View style={styles.form}>
            {mode === "signup" ? <>
              <Text style={styles.label}>الاسم بالكامل</Text>
              <TextInput value={fullName} onChangeText={setFullName} placeholder="اكتب اسمك" placeholderTextColor="#929BAD" style={styles.input} textAlign="right" />
            </> : null}
            <Text style={styles.methodHeading}>اختار طريقة {mode === "login" ? "الدخول" : "إنشاء الحساب"}</Text>
            <View style={styles.methodTabs}>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: loginMethod === "email" }} onPress={() => { setLoginMethod("email"); setIdentifier(""); }} style={[styles.methodTab, loginMethod === "email" && styles.methodTabActive]}>
                <Text style={[styles.methodIcon, loginMethod === "email" && styles.methodTabTextActive]}>✉</Text>
                <Text style={[styles.methodTabText, loginMethod === "email" && styles.methodTabTextActive]}>البريد الإلكتروني</Text>
                <Text style={[styles.methodSubText, loginMethod === "email" && styles.methodTabTextActive]}>Email</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: loginMethod === "phone" }} onPress={() => { setLoginMethod("phone"); setIdentifier(""); }} style={[styles.methodTab, loginMethod === "phone" && styles.methodTabActive]}>
                <Text style={[styles.methodIcon, loginMethod === "phone" && styles.methodTabTextActive]}>☎</Text>
                <Text style={[styles.methodTabText, loginMethod === "phone" && styles.methodTabTextActive]}>رقم الموبايل</Text>
                <Text style={[styles.methodSubText, loginMethod === "phone" && styles.methodTabTextActive]}>Mobile</Text>
              </Pressable>
            </View>
            <Text style={styles.label}>{loginMethod === "email" ? "البريد الإلكتروني" : "رقم الموبايل المصري"}</Text>
            <TextInput value={identifier} onChangeText={setIdentifier} placeholder={loginMethod === "email" ? "name@example.com" : "01012345678"} placeholderTextColor="#929BAD" style={styles.input} textAlign={loginMethod === "email" ? "left" : "right"} autoCapitalize="none" keyboardType={loginMethod === "email" ? "email-address" : "phone-pad"} />
            <Text style={styles.label}>كلمة المرور</Text>
            <TextInput value={password} onChangeText={setPassword} placeholder="الإيميل: 6 أحرف على الأقل، الهاتف: 8 أحرف" placeholderTextColor="#929BAD" style={styles.input} textAlign="right" secureTextEntry />
            <Pressable disabled={loading} onPress={submit} style={[styles.primary, loading && styles.disabled]}>
              {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>{mode === "login" ? "دخول" : "إنشاء الحساب"}</Text>}
            </Pressable>
            <Text style={styles.hint}>{loginMethod === "email" ? "يمكنك إنشاء حساب جديد أو الدخول بحسابك باستخدام البريد الإلكتروني وكلمة المرور." : "يمكنك إنشاء حساب جديد أو الدخول برقم الموبايل المصري وكلمة المرور دون رسائل SMS."}</Text>
          </View>
        </>
        <Text style={styles.footer}>FORIRA · مشوارك أسهل</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F5F7FB" },
  content: { padding: 18, paddingBottom: 42 },
  back: { alignSelf: "flex-start", paddingVertical: 8, paddingHorizontal: 5 },
  backText: { color: BLUE, fontWeight: "800", fontSize: 13 },
  hero: { backgroundColor: NAVY, borderRadius: 24, paddingVertical: 25, paddingHorizontal: 20, alignItems: "center", marginTop: 8, marginBottom: 24, elevation: 3 },
  brandMark: { width: 58, height: 58, borderRadius: 19, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  markText: { color: GOLD, fontSize: 30, fontWeight: "900" },
  brand: { color: "#FFFFFF", fontSize: 23, fontWeight: "900", letterSpacing: 2, textAlign: "center", marginTop: 10 },
  heroTagline: { color: "#D8E0EC", fontSize: 11, fontWeight: "700", marginTop: 6 },
  title: { color: NAVY, fontSize: 24, fontWeight: "900", textAlign: "right", marginTop: 2 },
  subtitle: { color: MUTED, textAlign: "right", marginTop: 6, marginBottom: 18, fontSize: 12 },
  tabs: { flexDirection: "row-reverse", backgroundColor: "#E8EDF5", borderRadius: 15, padding: 4, marginBottom: 16 },
  methodHeading: { color: NAVY, fontSize: 15, fontWeight: "900", textAlign: "right", marginTop: 2, marginBottom: 10 },
  methodTabs: { flexDirection: "row-reverse", backgroundColor: "#F1F4F8", borderRadius: 16, padding: 5, marginBottom: 12, gap: 8 },
  methodTab: { flex: 1, minHeight: 92, borderRadius: 13, paddingVertical: 12, paddingHorizontal: 5, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "#E2E7EF", backgroundColor: "#FFFFFF" },
  methodTabActive: { backgroundColor: NAVY, borderColor: GOLD, borderWidth: 2 },
  methodIcon: { color: BLUE, fontSize: 22, fontWeight: "900", marginBottom: 4 },
  methodTabText: { color: NAVY, fontSize: 13, fontWeight: "900" },
  methodSubText: { color: MUTED, fontSize: 10, fontWeight: "700", marginTop: 3 },
  methodTabTextActive: { color: "#FFFFFF" },
  tab: { flex: 1, borderRadius: 11, padding: 12, alignItems: "center" },
  activeTab: { backgroundColor: "#FFFFFF" },
  tabText: { color: MUTED, fontSize: 13, fontWeight: "700" },
  activeTabText: { color: NAVY },
  form: { backgroundColor: "#FFFFFF", borderRadius: 22, padding: 19, borderWidth: 1, borderColor: "#E5E9F0", elevation: 2 },
  label: { color: NAVY, fontSize: 13, fontWeight: "800", textAlign: "right", marginTop: 12, marginBottom: 7 },
  input: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: "#E3E8F0", backgroundColor: "#FAFBFD", paddingHorizontal: 13, color: NAVY, fontSize: 14 },
  primary: { backgroundColor: NAVY, borderRadius: 15, minHeight: 54, alignItems: "center", justifyContent: "center", marginTop: 22, elevation: 2 },
  primaryText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
  disabled: { opacity: 0.65 },
  hint: { color: MUTED, textAlign: "center", fontSize: 11, lineHeight: 18, marginTop: 13 },
  footer: { color: MUTED, textAlign: "center", fontSize: 11, marginTop: 24 }
});
