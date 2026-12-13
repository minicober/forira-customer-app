import { router } from "expo-router";
import { SafeAreaView, View, Text, Pressable, StyleSheet } from "react-native";

export default function HomeScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.content}>
        <View style={styles.logo}><Text style={styles.logoText}>ف</Text></View>
        <Text style={styles.brand}>FORIRA</Text>
        <Text style={styles.title}>اختبار تشغيل التطبيق</Text>
        <Text style={styles.body}>دي نسخة تشخيصية مؤقتة لعزل شاشة البداية عن مكتبة الخرائط. ظهور الشاشة معناه إن التطبيق اشتغل بدون تحميل الخرائط.</Text>
        <Pressable style={styles.button} onPress={() => router.push("/login")}>
          <Text style={styles.buttonText}>اختبار صفحة تسجيل الدخول</Text>
        </Pressable>
        <Text style={styles.note}>نسخة اختبار فقط — الخريطة والواجهة الرئيسية الأصلية لم يتم حذفهما من المشروع، وسيتم إرجاعهما بعد تحديد سبب المشكلة.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F4F6FA" },
  content: { flex: 1, justifyContent: "center", alignItems: "center", padding: 26 },
  logo: { width: 72, height: 72, borderRadius: 22, backgroundColor: "#101C35", alignItems: "center", justifyContent: "center" },
  logoText: { color: "#C9A96E", fontSize: 38, fontWeight: "900" },
  brand: { color: "#101C35", fontSize: 27, fontWeight: "900", letterSpacing: 2, marginTop: 12 },
  title: { color: "#101C35", fontSize: 22, fontWeight: "800", marginTop: 34, textAlign: "center" },
  body: { color: "#596579", fontSize: 16, lineHeight: 27, textAlign: "center", marginTop: 14 },
  button: { backgroundColor: "#315A91", borderRadius: 14, paddingVertical: 16, paddingHorizontal: 22, marginTop: 28, width: "100%" },
  buttonText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700", textAlign: "center" },
  note: { color: "#778197", fontSize: 12, lineHeight: 20, textAlign: "center", marginTop: 26 }
});
