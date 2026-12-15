import { useState } from "react";
import { SafeAreaView, ScrollView, View, Text, Pressable, StyleSheet, Alert, TextInput, ActivityIndicator, Image } from "react-native";
import { useLocalSearchParams, router } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { WebView } from "react-native-webview";
import { decodePolyline } from "../src/lib/polyline";
import * as ImagePicker from "expo-image-picker";
import { decode } from "base64-arraybuffer";

const NAVY = "#101C35";
const BLUE = "#315A91";
const GOLD = "#C9A96E";
const MUTED = "#778197";

type Method = "cash" | "instapay";

export default function PaymentScreen() {
  const params = useLocalSearchParams<{ quoteId?: string; amount?: string; pickup?: string; destination?: string; distanceKm?: string; routePolyline?: string; orderType?: string }>();
  const amount = Number(params.amount ?? 20);
  const routePoints = params.routePolyline ? decodePolyline(params.routePolyline) : [];
  const safeAmount = Number.isFinite(amount) && amount >= 20 ? amount : 20;
  const [method, setMethod] = useState<Method>("cash");
  const [customerNotified, setCustomerNotified] = useState(false);
  const [packageDescription, setPackageDescription] = useState("");
  const [packagePhoto, setPackagePhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function choosePackagePhoto(source: "camera" | "library") {
    const permission = source === "camera"
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("الإذن مطلوب", source === "camera"
        ? "اسمح لفوريرا باستخدام الكاميرا لتصوير الطرد."
        : "اسمح لفوريرا بالوصول إلى الصور لاختيار صورة الطرد.");
      return;
    }
    const result = source === "camera"
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [4, 3], quality: 0.72, base64: true })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [4, 3], quality: 0.72, base64: true });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const mime = asset.mimeType || "image/jpeg";
    if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) {
      Alert.alert("صيغة غير مدعومة", "استخدم صورة JPG أو PNG أو WEBP.");
      return;
    }
    if (asset.fileSize && asset.fileSize > 5 * 1024 * 1024) {
      Alert.alert("الصورة كبيرة", "حجم الصورة يجب ألا يتجاوز 5 ميجابايت. جرّب صورة أصغر.");
      return;
    }
    if (!asset.base64) {
      Alert.alert("تعذر قراءة الصورة", "حاول تصوير الطرد أو اختياره مرة أخرى.");
      return;
    }
    setPackagePhoto(asset);
  }

  async function continuePayment() {
    if (!params.quoteId) {
      Alert.alert("عرض السعر غير صالح", "ارجع وحدد الرحلة واحسب السعر من جديد.");
      return;
    }
    if (params.orderType === "delivery" && !packageDescription.trim()) {
      Alert.alert("وصف الطرد مطلوب", "اكتب وصفًا مختصرًا للطرد قبل تأكيد الطلب.");
      return;
    }
    if (params.orderType === "delivery" && !packagePhoto) {
      Alert.alert("صورة الطرد مطلوبة", "صوّر الطرد أو اختر صورة واضحة له قبل إنشاء طلب التوصيل.");
      return;
    }
    setSubmitting(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        Alert.alert("انتهت جلسة الدخول", "سجل دخولك مرة أخرى لإكمال الطلب.");
        router.replace("/login");
        return;
      }
      let packagePhotoPath: string | null = null;
      if (params.orderType === "delivery" && packagePhoto) {
        const mime = packagePhoto.mimeType || "image/jpeg";
        const extension = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
        packagePhotoPath = `${params.quoteId}/${sessionData.session.user.id}/package.${extension}`;
        const { error: uploadError } = await supabase.storage
          .from("forira-parcel-photos")
          .upload(packagePhotoPath, decode(packagePhoto.base64!), {
            contentType: mime,
            cacheControl: "3600",
            upsert: false
          });
        if (uploadError) {
          packagePhotoPath = null;
          Alert.alert("تعذر رفع صورة الطرد", "لم يتم إنشاء الطلب. تأكد من اتصال الإنترنت وحاول مرة أخرى.");
          return;
        }
      }

      const { data, error } = await supabase.functions.invoke("create-order", {
        body: {
          quote_id: params.quoteId,
          order_type: params.orderType === "delivery" ? "parcel" : "person",
          payment_method: method,
          package_photo_path: packagePhotoPath,
          ...(params.orderType === "delivery" ? { package_description: packageDescription.trim() } : {})
        }
      });
      if (error || !data?.order?.id) {
        if (packagePhotoPath) {
          await supabase.storage.from("forira-parcel-photos").remove([packagePhotoPath]).catch(() => {});
        }
        const reason = data?.error || error?.message || "ORDER_CREATE_FAILED";
        Alert.alert("تعذر إنشاء الطلب", reason === "QUOTE_EXPIRED_OR_NOT_FOUND"
          ? "انتهت صلاحية السعر. ارجع واحسب السعر مرة أخرى."
          : "لم يتم إنشاء الطلب. لم يتم خصم أي مبلغ؛ حاول مرة أخرى.");
        return;
      }
      setCustomerNotified(true);
      Alert.alert(
        method === "instapay" ? "تم إرسال طلبك للكباتن" : "تم إنشاء الطلب",
        method === "instapay"
          ? "بعد قبول كابتن للطلب ستظهر بيانات InstaPay الخاصة به. حوّل له مباشرة ثم اضغط «تم التحويل»، والكابتن يؤكد الاستلام بنفسه."
          : "طلبك الآن في انتظار قبول كابتن. الدفع النقدي يتم مباشرة معه.",
        [{ text: "متابعة طلباتي", onPress: () => router.replace("/orders") }]
      );
    } catch {
      Alert.alert("مشكلة اتصال", "تعذر إنشاء الطلب الآن. حاول مرة أخرى.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>→ رجوع</Text></Pressable>
        <Text style={styles.brand}>FORIRA</Text>
        <Text style={styles.title}>اختار طريقة الدفع</Text>
        <Text style={styles.subtitle}>الدفع يتم مباشرة بين العميل والكابتن</Text>

        {routePoints.length > 1 ? (
          <View style={styles.routeMap}>
            <WebView originWhitelist={["https://*", "http://*", "about:"]} javaScriptEnabled domStorageEnabled
              source={{ html: "<!doctype html><html><head><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><link rel=\"stylesheet\" href=\"https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css\"><style>html,body,#map{height:100%;margin:0}</style></head><body><div id=\"map\"></div><script src=\"https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js\"></script><script>const pts=" + JSON.stringify(routePoints) + ";const map=L.map(\"map\").fitBounds(pts);L.tileLayer(\"https://tile.openstreetmap.org/{z}/{x}/{y}.png\",{attribution:\"© OpenStreetMap\"}).addTo(map);L.polyline(pts,{color:\"#315A91\",weight:5}).addTo(map);L.marker(pts[0]).addTo(map).bindPopup(\"مكان الاستلام\");L.marker(pts[pts.length-1]).addTo(map).bindPopup(\"الوجهة\");</script></body></html>" }}
              style={StyleSheet.absoluteFill} />
          </View>
        ) : null}
        <View style={styles.tripCard}>
          <Text style={styles.tripTitle}>ملخص الطلب</Text>
          <Text style={styles.tripLine}>نوع الطلب: {params.orderType === "delivery" ? "توصيل طرد" : "توصيلة أفراد"}</Text>
          <Text style={styles.tripLine}>الاستلام: {params.pickup || "غير محدد"}</Text>
          <Text style={styles.tripLine}>الوجهة: {params.destination || "غير محددة"}</Text>
          <Text style={styles.tripLine}>المسافة التقديرية: {params.distanceKm || "—"} كم</Text>
        </View>

        <View style={styles.amountCard}>
          <Text style={styles.amountLabel}>المبلغ المطلوب</Text>
          <Text style={styles.amount}>{safeAmount.toFixed(2)} جنيه</Text>
        </View>
        {params.orderType === "delivery" ? (
          <View style={styles.packageCard}>
            <Text style={styles.packageLabel}>وصف الطرد</Text>
            <TextInput value={packageDescription} onChangeText={setPackageDescription} placeholder="مثال: مستندات، ملابس، صندوق صغير..." placeholderTextColor="#929BAD" style={styles.packageInput} textAlign="right" multiline />
            <Text style={styles.photoHint}>صورة الطرد (مطلوبة قبل تأكيد الطلب)</Text>
            <View style={styles.photoActions}>
              <Pressable style={styles.photoButton} onPress={() => void choosePackagePhoto("camera")}>
                <Text style={styles.photoButtonText}>تصوير الطرد</Text>
              </Pressable>
              <Pressable style={styles.photoButtonSecondary} onPress={() => void choosePackagePhoto("library")}>
                <Text style={styles.photoButtonSecondaryText}>اختيار من الصور</Text>
              </Pressable>
            </View>
            {packagePhoto ? (
              <View style={styles.photoPreviewWrap}>
                <Image source={{ uri: packagePhoto.uri }} style={styles.photoPreview} />
                <Pressable onPress={() => setPackagePhoto(null)} style={styles.removePhoto}>
                  <Text style={styles.removePhotoText}>إزالة الصورة</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}

        <Pressable onPress={() => { setMethod("cash"); setCustomerNotified(false); }} style={[styles.method, method === "cash" && styles.selected]}>
          <View style={styles.methodTop}>
            <Text style={styles.methodIcon}>ج</Text>
            <View style={styles.radio}>{method === "cash" ? <View style={styles.radioDot} /> : null}</View>
          </View>
          <Text style={styles.methodTitle}>كاش</Text>
          <Text style={styles.methodDesc}>ادفع نقدًا للكابتن مباشرة.</Text>
        </Pressable>

        <Pressable onPress={() => { setMethod("instapay"); setCustomerNotified(false); }} style={[styles.method, method === "instapay" && styles.selected]}>
          <View style={styles.methodTop}>
            <Text style={styles.instaLogo}>InstaPay</Text>
            <View style={styles.radio}>{method === "instapay" ? <View style={styles.radioDot} /> : null}</View>
          </View>
          <Text style={styles.methodTitle}>تحويل InstaPay مباشر</Text>
          <Text style={styles.methodDesc}>حوّل المبلغ إلى حساب الكابتن بعد قبوله الطلب، من غير رفع إيصال أو انتظار موافقة الإدارة.</Text>
        </Pressable>

        {method === "instapay" ? (
          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>طريقة التحويل</Text>
            <Text style={styles.infoText}>١. بعد قبول الطلب، يظهر لك رقم الهاتف أو عنوان InstaPay الذي يحدده الكابتن.</Text>
            <Text style={styles.infoText}>٢. حوّل قيمة الطلب مباشرة من تطبيق InstaPay.</Text>
            <Text style={styles.infoText}>٣. اضغط «تم التحويل» لإبلاغ الكابتن.</Text>
            <Text style={styles.infoText}>٤. الكابتن يؤكد استلام المبلغ من داخل تطبيقه.</Text>
            <Text style={styles.notice}>بيانات حساب الكابتن ستظهر بعد ربطها بملفه في النظام.</Text>
          </View>
        ) : null}

        <Pressable onPress={continuePayment} disabled={submitting || customerNotified} style={[styles.confirm, (submitting || customerNotified) && { opacity: 0.65 }]}>
          {submitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.confirmText}>إنشاء الطلب</Text>}
        </Pressable>
        {customerNotified ? <Text style={styles.success}>تم إنشاء الطلب وإرساله للكباتن. يمكنك متابعة حالته من سجل الطلبات.</Text> : null}
        <Text style={styles.footnote}>فوريرا لا تخصم المبلغ ولا تؤكد التحويل تلقائيًا؛ تأكيد استلام InstaPay يتم يدويًا من الكابتن.</Text>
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
  routeMap: { height: 190, borderRadius: 18, overflow: "hidden", marginBottom: 14, backgroundColor: "#E5EAF1" },
  tripCard: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: "#E5E9F0" },
  tripTitle: { color: NAVY, textAlign: "right", fontSize: 15, fontWeight: "900", marginBottom: 8 },
  tripLine: { color: MUTED, textAlign: "right", fontSize: 12, lineHeight: 21 },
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
  methodDesc: { color: MUTED, textAlign: "right", fontSize: 12, lineHeight: 19, marginTop: 5 },
  packageCard: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 15, marginBottom: 14, borderWidth: 1, borderColor: "#E5E9F0" },
  packageLabel: { color: NAVY, textAlign: "right", fontSize: 13, fontWeight: "800" },
  packageInput: { color: NAVY, minHeight: 52, textAlignVertical: "top", paddingTop: 10 },
  photoHint: { color: NAVY, textAlign: "right", fontSize: 12, fontWeight: "800", marginTop: 10 },
  photoActions: { flexDirection: "row-reverse", gap: 8, marginTop: 9 },
  photoButton: { flex: 1, backgroundColor: BLUE, borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  photoButtonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  photoButtonSecondary: { flex: 1, backgroundColor: "#EEF1F6", borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  photoButtonSecondaryText: { color: NAVY, fontSize: 12, fontWeight: "800" },
  photoPreviewWrap: { alignItems: "flex-end", marginTop: 12 },
  photoPreview: { width: 150, height: 110, borderRadius: 12, backgroundColor: "#E5EAF1" },
  removePhoto: { paddingVertical: 7 },
  removePhotoText: { color: "#A33F46", fontWeight: "800", fontSize: 11 },
  infoCard: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 17, marginTop: 5, borderWidth: 1, borderColor: "#E5E9F0" },
  infoTitle: { color: NAVY, fontSize: 15, fontWeight: "800", textAlign: "right", marginBottom: 9 },
  infoText: { color: MUTED, fontSize: 12, lineHeight: 21, textAlign: "right", marginTop: 5 },
  notice: { color: BLUE, fontSize: 11, lineHeight: 18, textAlign: "right", marginTop: 12, fontWeight: "700" },
  confirm: { backgroundColor: BLUE, borderRadius: 15, padding: 16, alignItems: "center", marginTop: 18 },
  confirmText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
  success: { color: BLUE, textAlign: "center", fontWeight: "700", fontSize: 12, marginTop: 12 },
  footnote: { color: MUTED, fontSize: 11, lineHeight: 17, textAlign: "center", marginTop: 12 }
});
