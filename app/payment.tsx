import { useState } from "react";
import { Image } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { SafeAreaView, ScrollView, View, Text, Pressable, StyleSheet, Alert } from "react-native";
import { useLocalSearchParams, router } from "expo-router";

const NAVY = "#101C35";
const BLUE = "#315A91";
const GOLD = "#C9A96E";
const MUTED = "#778197";

type Method = "cash" | "instapay";

export default function PaymentScreen() {
  const params = useLocalSearchParams<{ amount?: string }>();
  const amount = Number(params.amount ?? 20);
  const safeAmount = Number.isFinite(amount) && amount >= 0 ? amount : 20;
  const [method, setMethod] = useState<Method>("cash");
  const [receiptUri, setReceiptUri] = useState<string | null>(null);

  async function chooseReceipt() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("محتاجين إذن الصور", "اسمح للتطبيق بالوصول للصور علشان تختار إيصال التحويل.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      setReceiptUri(result.assets[0].uri);
    }
  }

  function continuePayment() {
    if (method === "instapay" && !receiptUri) {
      Alert.alert("أرفق إيصال التحويل", "اختار صورة إيصال InstaPay قبل المتابعة.");
      return;
    }
    Alert.alert(
      "تم اختيار طريقة الدفع",
      method === "cash"
        ? "تم اختيار الدفع النقدي. ربط تأكيد الطلب بالخادم سيضاف في مرحلة ربط قاعدة البيانات."
        : "تم إرفاق صورة الإيصال محليًا. رفع الإيصال والتحقق منه يحتاج ربط قاعدة البيانات."
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>→ رجوع</Text></Pressable>
        <Text style={styles.brand}>FORIRA</Text>
        <Text style={styles.title}>اختار طريقة الدفع</Text>
        <Text style={styles.subtitle}>طريقة آمنة وواضحة لإتمام طلبك</Text>

        <View style={styles.amountCard}>
          <Text style={styles.amountLabel}>المبلغ المطلوب</Text>
          <Text style={styles.amount}>{safeAmount.toFixed(2)} جنيه</Text>
        </View>

        <Pressable onPress={() => setMethod("cash")} style={[styles.method, method === "cash" && styles.selected]}>
          <View style={styles.methodTop}>
            <Text style={styles.methodIcon}>ج</Text>
            <View style={styles.radio}>{method === "cash" ? <View style={styles.radioDot} /> : null}</View>
          </View>
          <Text style={styles.methodTitle}>كاش</Text>
          <Text style={styles.methodDesc}>ادفع نقدًا للكابتن عند إتمام الطلب.</Text>
        </Pressable>

        <Pressable onPress={() => setMethod("instapay")} style={[styles.method, method === "instapay" && styles.selected]}>
          <View style={styles.methodTop}>
            <Text style={styles.instaLogo}>InstaPay</Text>
            <View style={styles.radio}>{method === "instapay" ? <View style={styles.radioDot} /> : null}</View>
          </View>
          <Text style={styles.methodTitle}>تحويل InstaPay</Text>
          <Text style={styles.methodDesc}>حوّل قيمة الطلب وارفق صورة الإيصال لمراجعتها.</Text>
        </Pressable>

        {method === "instapay" ? (
          <View style={styles.receiptCard}>
            <Text style={styles.receiptTitle}>إيصال التحويل</Text>
            <Text style={styles.receiptNote}>بيانات حساب InstaPay المعتمد ستظهر هنا بعد إضافتها من لوحة الإدارة.</Text>
            <Pressable onPress={chooseReceipt} style={styles.uploadButton}>
              <Text style={styles.uploadText}>{receiptUri ? "تغيير صورة الإيصال" : "اختيار صورة الإيصال"}</Text>
            </Pressable>
            {receiptUri ? <Image source={{ uri: receiptUri }} style={styles.preview} resizeMode="contain" /> : null}
          </View>
        ) : null}

        <Pressable onPress={continuePayment} style={styles.confirm}>
          <Text style={styles.confirmText}>متابعة</Text>
        </Pressable>
        <Text style={styles.footnote}>لن يتم اعتبار تحويل InstaPay مدفوعًا إلا بعد مراجعة الإيصال وتأكيده من النظام.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F4F6FA" },
  content: { padding: 20, paddingBottom: 40 },
  back: { alignSelf: "flex-start", paddingVertical: 8 },
  backText: { color: BLUE, fontWeight: "700" },
  brand: { color: NAVY, fontSize: 22, fontWeight: "900", letterSpacing: 2, textAlign: "right", marginTop: 10 },
  title: { color: NAVY, fontSize: 23, fontWeight: "900", textAlign: "right", marginTop: 24 },
  subtitle: { color: MUTED, textAlign: "right", marginTop: 6, marginBottom: 20 },
  amountCard: { backgroundColor: NAVY, borderRadius: 20, padding: 20, marginBottom: 18 },
  amountLabel: { color: "#D5DCE8", textAlign: "right", fontSize: 13 },
  amount: { color: "#FFFFFF", textAlign: "right", fontSize: 28, fontWeight: "900", marginTop: 7 },
  method: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 17, borderWidth: 1, borderColor: "#E5E9F0", marginBottom: 12 },
  selected: { borderColor: BLUE, borderWidth: 2 },
  methodTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  methodIcon: { color: GOLD, fontWeight: "900", fontSize: 24 },
  instaLogo: { color: BLUE, fontWeight: "900", fontSize: 19 },
  radio: { width: 21, height: 21, borderRadius: 11, borderWidth: 2, borderColor: BLUE, alignItems: "center", justifyContent: "center" },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: BLUE },
  methodTitle: { color: NAVY, textAlign: "right", fontSize: 16, fontWeight: "800", marginTop: 10 },
  methodDesc: { color: MUTED, textAlign: "right", fontSize: 12, marginTop: 5 },
  receiptCard: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 17, marginTop: 5, borderWidth: 1, borderColor: "#E5E9F0" },
  receiptTitle: { color: NAVY, fontSize: 15, fontWeight: "800", textAlign: "right" },
  receiptNote: { color: MUTED, fontSize: 12, lineHeight: 19, textAlign: "right", marginTop: 8 },
  uploadButton: { backgroundColor: "#EEF2F8", borderRadius: 12, padding: 14, marginTop: 14 },
  uploadText: { color: BLUE, fontWeight: "800", textAlign: "center" },
  preview: { width: "100%", height: 190, marginTop: 12, borderRadius: 10 },
  confirm: { backgroundColor: BLUE, borderRadius: 15, padding: 16, alignItems: "center", marginTop: 18 },
  confirmText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
  footnote: { color: MUTED, fontSize: 11, lineHeight: 17, textAlign: "center", marginTop: 12 }
});
