import { useState } from "react";
import { router } from "expo-router";
import { calculateForiraFare } from "../src/lib/pricing";
import {
  Alert,
  SafeAreaView,
  ScrollView,
  View,
  Text,
  Pressable,
  TextInput,
  StyleSheet,
} from "react-native";

const NAVY = "#101C35";
const BLUE = "#315A91";
const GOLD = "#C9A96E";
const MUTED = "#778197";

export default function HomeScreen() {
  const [orderType, setOrderType] = useState<"ride" | "delivery">("ride");
  const [pickup, setPickup] = useState("");
  const [destination, setDestination] = useState("");
  const [distanceKm, setDistanceKm] = useState("");
  const parsedDistance = Number(distanceKm.replace(",", "."));
  const validDistance = distanceKm.trim().length > 0 && Number.isFinite(parsedDistance) && parsedDistance > 0;
  const estimatedFare = validDistance ? calculateForiraFare(parsedDistance) : 20;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>أهلاً بيك في</Text>
            <Text style={styles.brand}>FORIRA</Text>
          </View>
          <Pressable onPress={() => router.push("/profile")} style={styles.avatar}><Text style={styles.avatarText}>ف</Text></Pressable>
        </View>

        <View style={styles.mapPanel}>
          <View style={styles.mapGrid}>
            <View style={[styles.road, styles.roadOne]} />
            <View style={[styles.road, styles.roadTwo]} />
            <View style={[styles.road, styles.roadThree]} />
            <View style={styles.mapPin}><Text style={styles.pinText}>●</Text></View>
            <View style={styles.mapLabel}><Text style={styles.mapLabelText}>معاينة شكل الخريطة</Text></View>
          </View>
          <View style={styles.mapFooter}>
            <Text style={styles.mapFooterText}>الخريطة الحقيقية سيتم ربطها في المرحلة التالية</Text>
            <Text style={styles.mapFooterIcon}>⌖</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>هتحتاج إيه النهارده؟</Text>
        <View style={styles.typeRow}>
          <Pressable onPress={() => setOrderType("ride")} style={[styles.typeCard, orderType === "ride" && styles.typeSelected]}>
            <Text style={styles.typeIcon}>◉</Text>
            <Text style={[styles.typeTitle, orderType === "ride" && styles.typeTitleSelected]}>توصيلة أفراد</Text>
            <Text style={[styles.typeSub, orderType === "ride" && styles.typeSubSelected]}>اطلب مشوارك بسهولة</Text>
          </Pressable>
          <Pressable onPress={() => setOrderType("delivery")} style={[styles.typeCard, orderType === "delivery" && styles.typeSelected]}>
            <Text style={styles.typeIcon}>▣</Text>
            <Text style={[styles.typeTitle, orderType === "delivery" && styles.typeTitleSelected]}>توصيل طرد</Text>
            <Text style={[styles.typeSub, orderType === "delivery" && styles.typeSubSelected]}>ابعت واستلم بأمان</Text>
          </Pressable>
        </View>

        <View style={styles.bookingCard}>
          <Text style={styles.bookingTitle}>حدد تفاصيل طلبك</Text>
          <View style={styles.fieldRow}>
            <Text style={styles.fieldDot}>●</Text>
            <TextInput value={pickup} onChangeText={setPickup} placeholder="مكان الاستلام" placeholderTextColor="#929BAD" style={styles.field} textAlign="right" />
          </View>
          <View style={styles.fieldDivider} />
          <View style={styles.fieldRow}>
            <Text style={styles.fieldDestination}>●</Text>
            <TextInput value={destination} onChangeText={setDestination} placeholder="رايح فين؟" placeholderTextColor="#929BAD" style={styles.field} textAlign="right" />
          </View>
          <View style={styles.fieldDivider} />
          <View style={styles.fieldRow}>
            <Text style={styles.fieldDestination}>كم</Text>
            <TextInput value={distanceKm} onChangeText={setDistanceKm} placeholder="المسافة بالكيلومتر (تقديرية)" placeholderTextColor="#929BAD" style={styles.field} textAlign="right" keyboardType="decimal-pad" />
          </View>
          <View style={styles.farePreview}>
            <Text style={styles.fareLabel}>السعر التقديري</Text>
            <Text style={styles.fareValue}>{estimatedFare.toFixed(2)} جنيه</Text>
          </View>
          <Pressable onPress={() => {
            if (!pickup.trim() || !destination.trim()) { Alert.alert("بيانات الرحلة ناقصة", "اكتب مكان الاستلام والوجهة أولاً."); return; }
            if (!validDistance) { Alert.alert("المسافة مطلوبة", "اكتب المسافة التقديرية بالكيلومتر أولاً. سيتم استبدالها لاحقًا بالمسافة المحسوبة من الخريطة."); return; }
            router.push({ pathname: "/payment", params: { amount: String(estimatedFare), distanceKm: String(parsedDistance), pickup: pickup.trim(), destination: destination.trim(), orderType } });
          }} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>متابعة واختيار الدفع</Text>
            <Text style={styles.buttonArrow}>←</Text>
          </Pressable>
          <Text style={styles.priceNote}>نفس التعريفة للمشاوير والطرود: ١٥ جنيه فتح العداد + ٥ جنيه لكل كم · حد أدنى ٢٠ جنيه. المسافة حاليًا تقديرية لحين ربط الخريطة.</Text>
        </View>

        <View style={styles.bottomLinks}>
          <Pressable onPress={() => router.push("/login")}><Text style={styles.bottomLink}>طلباتي</Text></Pressable>
          <Pressable onPress={() => router.push("/profile")}><Text style={styles.bottomLink}>حسابي</Text></Pressable>
          <Text style={styles.bottomLink}>المساعدة</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F4F6FA" },
  content: { padding: 20, paddingBottom: 36 },
  header: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", marginBottom: 20 },
  eyebrow: { color: MUTED, fontSize: 13, textAlign: "right" },
  brand: { color: NAVY, fontSize: 27, fontWeight: "900", letterSpacing: 2, textAlign: "right" },
  avatar: { width: 46, height: 46, borderRadius: 16, backgroundColor: NAVY, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  mapPanel: { height: 230, backgroundColor: "#E5EAF1", borderRadius: 24, overflow: "hidden", marginBottom: 24 },
  mapGrid: { flex: 1, overflow: "hidden", backgroundColor: "#E8EDF3" },
  road: { position: "absolute", height: 13, backgroundColor: "#FFFFFF", borderRadius: 10, opacity: 0.95 },
  roadOne: { width: "130%", top: 55, left: -30, transform: [{ rotate: "-13deg" }] },
  roadTwo: { width: "120%", top: 130, left: -20, transform: [{ rotate: "17deg" }] },
  roadThree: { width: 250, top: 40, left: 105, transform: [{ rotate: "72deg" }] },
  mapPin: { position: "absolute", top: 76, left: "48%", width: 34, height: 34, borderRadius: 17, backgroundColor: BLUE, borderWidth: 5, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  pinText: { color: "#FFFFFF", fontSize: 8 },
  mapLabel: { position: "absolute", top: 116, left: "35%", backgroundColor: "#FFFFFF", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  mapLabelText: { color: NAVY, fontSize: 11, fontWeight: "700" },
  mapFooter: { height: 42, backgroundColor: "#FFFFFF", flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14 },
  mapFooterText: { color: NAVY, fontSize: 10, fontWeight: "600" },
  mapFooterIcon: { color: BLUE, fontSize: 23 },
  sectionTitle: { color: NAVY, fontSize: 18, fontWeight: "800", textAlign: "right", marginBottom: 12 },
  typeRow: { flexDirection: "row-reverse", gap: 12, marginBottom: 20 },
  typeCard: { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 18, padding: 15, borderWidth: 1, borderColor: "#E5E9F0" },
  typeSelected: { backgroundColor: NAVY, borderColor: NAVY },
  typeIcon: { color: GOLD, fontSize: 24, textAlign: "right", marginBottom: 8 },
  typeTitle: { color: NAVY, fontWeight: "800", fontSize: 14, textAlign: "right" },
  typeTitleSelected: { color: "#FFFFFF" },
  typeSub: { color: MUTED, fontSize: 11, textAlign: "right", marginTop: 5 },
  typeSubSelected: { color: "#D5DCE8" },
  bookingCard: { backgroundColor: "#FFFFFF", borderRadius: 22, padding: 17, borderWidth: 1, borderColor: "#E8EBF1" },
  bookingTitle: { color: NAVY, fontSize: 17, fontWeight: "800", textAlign: "right", marginBottom: 12 },
  fieldRow: { flexDirection: "row-reverse", alignItems: "center", minHeight: 48 },
  fieldDot: { color: BLUE, fontSize: 13, paddingHorizontal: 8 },
  fieldDestination: { color: GOLD, fontSize: 13, paddingHorizontal: 8 },
  field: { flex: 1, color: NAVY, fontSize: 14, paddingVertical: 10 },
  fieldDivider: { height: 1, backgroundColor: "#EDF0F4", marginLeft: 22 },
  primaryButton: { backgroundColor: BLUE, minHeight: 50, borderRadius: 14, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 10, marginTop: 12 },
  primaryButtonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  buttonArrow: { color: "#FFFFFF", fontSize: 18 },
  farePreview: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", backgroundColor: "#F4F6FA", borderRadius: 12, padding: 12, marginTop: 10 },
  fareLabel: { color: MUTED, fontSize: 12, fontWeight: "700" },
  fareValue: { color: NAVY, fontSize: 17, fontWeight: "900" },
  priceNote: { color: MUTED, fontSize: 10, textAlign: "center", marginTop: 12 },
  bottomLinks: { flexDirection: "row-reverse", justifyContent: "space-around", paddingTop: 22 },
  bottomLink: { color: MUTED, fontSize: 12, fontWeight: "700" }
});
