import { useCallback, useEffect, useState } from "react";
import { Linking, Image } from "react-native";
import { WebView } from "react-native-webview";
import { decodePolyline } from "../src/lib/polyline";
import { router, useFocusEffect } from "expo-router";
import { ActivityIndicator, Pressable, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, View, Alert } from "react-native";
import { supabase } from "../src/lib/supabase";

const NAVY = "#101C35";
const BLUE = "#315A91";
const MUTED = "#778197";

type Order = {
  id: string;
  driver_id: string | null;
  order_type: "package" | "passenger";
  pickup_address: string;
  dropoff_address: string;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_lat: number;
  dropoff_lng: number;
  route_distance_km: number;
  fare_egp: number;
  payment_method: "cash" | "instapay";
  payment_status: string;
  package_photo_path: string | null;
  status: string;
  created_at: string;
};
type CaptainInfo = { full_name: string | null; phone: string | null; avatar_url: string | null; rating: number | null; trips_count: number | null; instapay_handle: string | null };
type CaptainDetails = { available: boolean; captain?: CaptainInfo; location?: { latitude: number; longitude: number; heading: number | null; updated_at: string } | null; route_polyline?: string | null };

const statusLabels: Record<string, string> = {
  pending: "في انتظار كابتن",
  accepted: "تم قبول الطلب",
  arrived_pickup: "الكابتن وصل للاستلام",
  picked_up: "الرحلة بدأت",
  arrived_dropoff: "الكابتن وصل للوجهة",
  in_progress: "الرحلة جارية",
  delivered: "تم التسليم",
  completed: "مكتمل",
  cancelled: "ملغي",
  expired: "انتهت المهلة"
};

function buildTrackingMapHtml(order: Order, details: CaptainDetails): string {
  const location = details.location;
  if (!location) return "<html><body></body></html>";
  const mapData = JSON.stringify({
    pickup: [Number(order.pickup_lat), Number(order.pickup_lng)],
    dropoff: [Number(order.dropoff_lat), Number(order.dropoff_lng)],
    captain: [Number(location.latitude), Number(location.longitude)],
    route: decodePolyline(details.route_polyline ?? "")
  });
  return `<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css">
<style>html,body,#map{height:100%;width:100%;margin:0}</style></head>
<body><div id="map"></div>
<script src="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
const data = ${mapData};
const map = L.map("map");
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(map);
const routePoints = (data.route || []).map(p => [p.latitude,p.longitude]);
if (routePoints.length > 1) L.polyline(routePoints,{color:"#315A91",weight:5,opacity:0.9}).addTo(map);
L.marker(data.pickup).addTo(map).bindPopup("مكان الاستلام");
L.marker(data.dropoff).addTo(map).bindPopup("الوجهة");
L.marker(data.captain).addTo(map).bindPopup("موقع الكابتن");
const bounds = [data.pickup,data.dropoff,data.captain,...routePoints];
map.fitBounds(L.latLngBounds(bounds),{padding:[24,24],maxZoom:16});
</script></body></html>`;
}

export default function OrdersScreen() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [captainDetails, setCaptainDetails] = useState<Record<string, CaptainDetails>>({});
  const [packagePhotoUrls, setPackagePhotoUrls] = useState<Record<string, { url: string; role: "customer" | "captain"; createdAt: string }[]>>({});
  const [ratedOrderIds, setRatedOrderIds] = useState<string[]>([]);
  const [ratingBusy, setRatingBusy] = useState<string | null>(null);

  const loadOrders = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true); else setLoading(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) { router.replace("/login"); return; }
      const { data, error } = await supabase.from("delivery_orders")
        .select("id,driver_id,order_type,pickup_address,pickup_lat,pickup_lng,dropoff_address,dropoff_lat,dropoff_lng,route_distance_km,fare_egp,payment_method,payment_status,package_photo_path,status,created_at")
        .eq("customer_id", auth.user.id)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      const nextOrders = (data ?? []) as Order[];
      setOrders(nextOrders);
      const orderIds = nextOrders.map(order => order.id);
      const photoMap: Record<string, { url: string; role: "customer" | "captain"; createdAt: string }[]> = {};
      for (const order of nextOrders) {
        if (order.package_photo_path) {
          const { data: signed } = await supabase.storage.from("forira-parcel-photos")
            .createSignedUrl(order.package_photo_path, 60 * 60);
          if (signed?.signedUrl) {
            photoMap[order.id] = [{ url: signed.signedUrl, role: "customer", createdAt: order.created_at }];
          }
        }
      }
      if (orderIds.length) {
        const { data: storedPhotos, error: photosError } = await supabase
          .from("delivery_order_photos")
          .select("id,order_id,uploader_role,storage_path,created_at")
          .in("order_id", orderIds)
          .order("created_at", { ascending: true });
        if (photosError) throw photosError;
        for (const photo of storedPhotos ?? []) {
          const { data: signed } = await supabase.storage.from("forira-parcel-photos")
            .createSignedUrl(photo.storage_path, 60 * 60);
          if (signed?.signedUrl) {
            const orderPhotos = photoMap[photo.order_id] ?? [];
            orderPhotos.push({ url: signed.signedUrl, role: photo.uploader_role, createdAt: photo.created_at });
            photoMap[photo.order_id] = orderPhotos;
          }
        }
      }
      setPackagePhotoUrls(photoMap);
      const completedIds = nextOrders.filter(o => o.status === "delivered" || o.status === "completed").map(o => o.id);
      if (completedIds.length) {
        const { data: ratings } = await supabase.from("driver_ratings").select("order_id").in("order_id", completedIds);
        setRatedOrderIds((ratings ?? []).map((r: { order_id: string }) => r.order_id));
      } else setRatedOrderIds([]);
      const active = nextOrders.filter(o => ["accepted", "arrived_pickup", "picked_up", "in_progress", "arrived_dropoff"].includes(o.status));
      const details = await Promise.all(active.map(async order => {
        const { data: detail } = await supabase.rpc("get_customer_order_captain_details", { p_order_id: order.id });
        return [order.id, (detail ?? { available: false }) as CaptainDetails] as const;
      }));
      setCaptainDetails(Object.fromEntries(details));
    } catch (e: any) {
      Alert.alert("تعذر تحميل الطلبات", e?.message ?? "حاول مرة أخرى.");
    } finally { setLoading(false); setRefreshing(false); }
  }, []);

  useFocusEffect(useCallback(() => { void loadOrders(); }, [loadOrders]));
  useEffect(() => {
    const timer = setInterval(() => { void loadOrders(true); }, 15000);
    return () => clearInterval(timer);
  }, [loadOrders]);


  async function reportInstapaySent(orderId: string) {
    Alert.alert("تأكيد التحويل", "هل حولت المبلغ فعلًا إلى حساب الكابتن عبر InstaPay؟", [
      { text: "رجوع", style: "cancel" },
      { text: "نعم، تم التحويل", onPress: async () => {
        const { data, error } = await supabase.rpc("customer_report_instapay_sent", { p_order_id: orderId });
        if (error || !data) {
          Alert.alert("تعذر تسجيل التحويل", "تأكد أن الكابتن قبل الطلب وأن طريقة الدفع InstaPay، ثم حاول مرة أخرى.");
          return;
        }
        setOrders(current => current.map(order => order.id === orderId ? { ...order, payment_status: "customer_reported_sent" } : order));
        Alert.alert("تم إبلاغ الكابتن", "تم تسجيل بلاغ التحويل. يظل الدفع غير مؤكد حتى يؤكد الكابتن استلامه بنفسه.");
      }}
    ]);
  }

  async function submitCaptainRating(orderId: string, captainId: string, rating: number) {
    if (ratingBusy) return;
    setRatingBusy(orderId);
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from("driver_ratings").insert({
      order_id: orderId, driver_id: captainId, customer_id: auth.user?.id, rating
    });
    setRatingBusy(null);
    if (error) {
      Alert.alert("تعذر حفظ التقييم", error.code === "23505" ? "تم تقييم هذا الطلب من قبل." : "حاول مرة أخرى بعد قليل.");
      return;
    }
    setRatedOrderIds(current => [...current, orderId]);
    Alert.alert("شكرًا لتقييمك", "تم إرسال تقييمك للكابتن.");
  }

  function confirmCancel(orderId: string) {
    Alert.alert("إلغاء الطلب", "هل تريد إلغاء الطلب؟", [
      { text: "رجوع", style: "cancel" },
      { text: "إلغاء الطلب", style: "destructive", onPress: async () => {
        const { data, error } = await supabase.rpc("cancel_customer_pending_order", { p_order_id: orderId });
        if (error) {
          Alert.alert("تعذر الإلغاء", "قد يكون الكابتن قبل الطلب بالفعل. حدّث الحالة وحاول مرة أخرى.");
          return;
        }
        if (!data) {
          Alert.alert("لا يمكن الإلغاء", "الطلب لم يعد في حالة انتظار كابتن.");
          return;
        }
        await loadOrders(true);
      }}
    ]);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadOrders(true)} tintColor={BLUE} />}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()}><Text style={styles.back}>رجوع</Text></Pressable>
          <Text style={styles.title}>طلباتي</Text>
        </View>
        <Text style={styles.subtitle}>تابع حالة طلباتك السابقة والحالية</Text>
        {loading ? <ActivityIndicator color={BLUE} size="large" style={{ marginTop: 40 }} /> : orders.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyIcon}>◷</Text>
            <Text style={styles.emptyTitle}>لسه مفيش طلبات</Text>
            <Text style={styles.emptyText}>لما تطلب مشوار أو توصيل طرد، هتلاقي تفاصيله هنا.</Text>
            <Pressable style={styles.primary} onPress={() => router.replace("/")}><Text style={styles.primaryText}>اطلب مشوارك</Text></Pressable>
          </View>
        ) : orders.map(order => (
          <View key={order.id} style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.fare}>{Number(order.fare_egp).toFixed(2)} جنيه</Text>
              <Text style={styles.kind}>{order.order_type === "package" ? "توصيل طرد" : "توصيلة أفراد"}</Text>
            </View>
            <View style={styles.statusRow}>
              <Text style={styles.status}>{statusLabels[order.status] ?? order.status}</Text>
              <Text style={styles.date}>{new Date(order.created_at).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" })}</Text>
            </View>
            <Text style={styles.address}>● الاستلام: {order.pickup_address}</Text>
            <Text style={styles.address}>● الوجهة: {order.dropoff_address}</Text>
            {packagePhotoUrls[order.id]?.length ? (
              <View style={styles.photoAttachedBox}>
                <Text style={styles.photoAttached}>صور الطرد وتوثيق الاستلام</Text>
                <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                  {packagePhotoUrls[order.id].map((photo, index) => (
                    <View key={order.id + "-photo-" + index} style={{ alignItems: "flex-end" }}>
                      <Image source={{ uri: photo.url }} style={styles.packagePhotoPreview} resizeMode="cover" />
                      <Text style={styles.photoAttached}>{photo.role === "captain" ? "صورة الكابتن" : "صورة العميل"}</Text>
                      <Text style={styles.photoUnavailable}>{new Date(photo.createdAt).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" })}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
            <View style={styles.bottomRow}>
              <Text style={styles.meta}>{Number(order.route_distance_km).toFixed(2)} كم</Text>
              <Text style={styles.meta}>{order.payment_method === "instapay" ? "InstaPay" : "كاش"} · {order.payment_status === "paid" ? "تم تأكيد الدفع" : order.payment_status === "customer_reported_sent" ? "تم الإبلاغ عن التحويل" : order.payment_status === "rejected" ? "التحويل لم يتم تأكيده" : "لم يُسدد بعد"}</Text>
            </View>
            {order.status === "pending" ? (
              <Pressable style={styles.cancelButton} onPress={() => confirmCancel(order.id)}>
                <Text style={styles.cancelText}>إلغاء الطلب</Text>
              </Pressable>
            ) : null}
            {(order.status === "delivered" || order.status === "completed") && order.driver_id ? (
              <View style={styles.ratingBox}>
                {ratedOrderIds.includes(order.id) ? (
                  <Text style={styles.ratedText}>شكرًا، تم تسجيل تقييمك لهذا الكابتن</Text>
                ) : (
                  <>
                    <Text style={styles.ratingTitle}>قيّم تجربتك مع الكابتن</Text>
                    <View style={styles.ratingStars}>
                      {[1, 2, 3, 4, 5].map(star => (
                        <Pressable key={star} disabled={ratingBusy === order.id} onPress={() => submitCaptainRating(order.id, order.driver_id!, star)} style={styles.starButton}>
                          <Text style={styles.starText}>★ {star}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                )}
              </View>
            ) : null}
            {captainDetails[order.id]?.available && captainDetails[order.id]?.captain ? (
              <View style={styles.captainCard}>
                <Text style={styles.captainHeading}>بيانات الكابتن</Text>
                <View style={styles.captainIdentity}>
                  {captainDetails[order.id].captain?.avatar_url ? (
                    <Image source={{ uri: captainDetails[order.id].captain!.avatar_url! }} style={styles.captainAvatar} />
                  ) : <View style={styles.captainAvatarFallback}><Text style={styles.captainAvatarLetter}>ف</Text></View>}
                  <View style={styles.captainIdentityText}>
                    <Text style={styles.captainName}>{captainDetails[order.id].captain?.full_name || "كابتن فوريرا"}</Text>
                    <Text style={styles.captainMeta}>التقييم: {captainDetails[order.id].captain?.rating ? Number(captainDetails[order.id].captain?.rating).toFixed(1) : "جديد"} ★ · الرحلات: {captainDetails[order.id].captain?.trips_count ?? 0}</Text>
                  </View>
                </View>
                {captainDetails[order.id].captain?.phone ? (
                  <Pressable style={styles.callButton} onPress={() => Linking.openURL("tel:" + captainDetails[order.id].captain?.phone)}>
                    <Text style={styles.callText}>اتصال بالكابتن · {captainDetails[order.id].captain?.phone}</Text>
                  </Pressable>
                ) : null}
                <Pressable style={styles.chatButton} onPress={() => router.push(("/chat/" + order.id) as any)}>
                  <Text style={styles.chatButtonText}>مراسلة الكابتن</Text>
                </Pressable>
                {order.payment_method === "instapay" && captainDetails[order.id].captain?.instapay_handle ? (
                  <View style={styles.instaBox}>
                    <Text style={styles.instaTitle}>بيانات InstaPay للكابتن</Text>
                    <Text style={styles.instaHandle}>{captainDetails[order.id].captain?.instapay_handle}</Text>
                    {order.payment_status === "unpaid" ? (
                      <Pressable style={styles.reportTransfer} onPress={() => reportInstapaySent(order.id)}>
                        <Text style={styles.reportTransferText}>تم التحويل للكابتن</Text>
                      </Pressable>
                    ) : order.payment_status === "customer_reported_sent" ? (
                      <Text style={styles.pendingTransfer}>تم إبلاغ الكابتن — في انتظار تأكيد الاستلام</Text>
                    ) : order.payment_status === "confirmed" ? (
                      <Text style={styles.confirmedTransfer}>الكابتن أكد استلام المبلغ</Text>
                    ) : null}
                  </View>
                ) : null}
                {captainDetails[order.id].location ? (
                  <>
                    <View style={styles.trackingMap}>
                      <WebView
                        originWhitelist={["https://*", "http://*", "about:"]}
                        javaScriptEnabled
                        domStorageEnabled
                        source={{ html: buildTrackingMapHtml(order, captainDetails[order.id]) }}
                        style={StyleSheet.absoluteFill}
                      />            
                    </View>
                    <Text style={styles.locationText}>آخر تحديث لموقع الكابتن: {new Date(captainDetails[order.id].location!.updated_at).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</Text>
                  </>
                ) : null}
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F4F6FA" },
  content: { padding: 20, paddingBottom: 36 },
  header: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  title: { color: NAVY, fontSize: 24, fontWeight: "900" },
  back: { color: BLUE, fontSize: 14, fontWeight: "700" },
  subtitle: { color: MUTED, textAlign: "right", marginBottom: 18 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: "#E5E9F0" },
  cardTop: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  kind: { color: NAVY, fontSize: 14, fontWeight: "900" },
  fare: { color: BLUE, fontSize: 16, fontWeight: "900" },
  statusRow: { flexDirection: "row-reverse", justifyContent: "space-between", marginTop: 12, marginBottom: 8 },
  status: { color: BLUE, fontSize: 12, fontWeight: "800" },
  date: { color: MUTED, fontSize: 10 },
  address: { color: NAVY, textAlign: "right", fontSize: 12, lineHeight: 22 },
  photoAttached: { color: BLUE, textAlign: "right", fontSize: 11, fontWeight: "800", marginTop: 5 },
  photoAttachedBox: { alignItems: "flex-end", marginTop: 7 },
  packagePhotoPreview: { width: 142, height: 104, borderRadius: 11, marginTop: 7, backgroundColor: "#E5EAF1" },
  photoUnavailable: { color: MUTED, textAlign: "right", fontSize: 10, marginTop: 6 },
  bottomRow: { flexDirection: "row-reverse", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "#EDF0F4", marginTop: 10, paddingTop: 10 },
  meta: { color: MUTED, fontSize: 11 },
  cancelButton: { alignSelf: "flex-end", borderWidth: 1, borderColor: "#B44B52", borderRadius: 10, paddingHorizontal: 15, paddingVertical: 8, marginTop: 10 },
  cancelText: { color: "#A33F46", fontWeight: "800", fontSize: 11 },
  ratingBox: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 12, marginTop: 10, borderWidth: 1, borderColor: "#E5E9F0" },
  ratingTitle: { color: NAVY, textAlign: "right", fontWeight: "900", fontSize: 12 },
  ratingStars: { flexDirection: "row-reverse", justifyContent: "space-between", marginTop: 10 },
  starButton: { backgroundColor: "#F4F6FA", paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 },
  starText: { color: "#B58A3A", fontWeight: "900" },
  ratedText: { color: "#28734B", textAlign: "right", fontWeight: "800", fontSize: 12 },
  captainCard: { backgroundColor: "#F4F6FA", borderRadius: 13, padding: 12, marginTop: 12 },
  captainHeading: { color: NAVY, textAlign: "right", fontWeight: "900", fontSize: 12 },
  captainIdentity: { flexDirection: "row-reverse", alignItems: "center", gap: 10, marginTop: 9 },
  captainIdentityText: { flex: 1 },
  captainAvatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: "#E5E9F0" },
  captainAvatarFallback: { width: 54, height: 54, borderRadius: 27, backgroundColor: "#DCE4EF", alignItems: "center", justifyContent: "center" },
  captainAvatarLetter: { color: BLUE, fontSize: 22, fontWeight: "900" },
  captainName: { color: NAVY, textAlign: "right", fontWeight: "900", marginTop: 7 },
  captainMeta: { color: MUTED, textAlign: "right", fontSize: 11, marginTop: 4 },
  callButton: { backgroundColor: BLUE, borderRadius: 10, padding: 10, marginTop: 9 },
  callText: { color: "#FFFFFF", textAlign: "center", fontWeight: "800", fontSize: 12 },
  chatButton: { backgroundColor: "#FFFFFF", borderColor: BLUE, borderWidth: 1, borderRadius: 10, padding: 10, marginTop: 8 },
  chatButtonText: { color: BLUE, textAlign: "center", fontWeight: "900", fontSize: 12 },
  instaBox: { backgroundColor: "#FFFFFF", borderRadius: 10, padding: 10, marginTop: 9 },
  instaTitle: { color: MUTED, textAlign: "right", fontSize: 10 },
  instaHandle: { color: NAVY, textAlign: "right", fontSize: 13, fontWeight: "900", marginTop: 4 },
  reportTransfer: { backgroundColor: BLUE, borderRadius: 9, padding: 10, marginTop: 10 },
  reportTransferText: { color: "#FFFFFF", textAlign: "center", fontWeight: "900", fontSize: 12 },
  pendingTransfer: { color: "#9A6B20", textAlign: "right", fontSize: 11, fontWeight: "800", marginTop: 9 },
  confirmedTransfer: { color: "#28734B", textAlign: "right", fontSize: 11, fontWeight: "800", marginTop: 9 },
  trackingMap: { height: 165, borderRadius: 12, overflow: "hidden", marginTop: 10, backgroundColor: "#E5EAF1" },
  locationText: { color: BLUE, textAlign: "right", fontSize: 10, marginTop: 8 },
  empty: { alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: 20, padding: 24, marginTop: 28 },
  emptyIcon: { color: BLUE, fontSize: 42 },
  emptyTitle: { color: NAVY, fontSize: 18, fontWeight: "900", marginTop: 10 },
  emptyText: { color: MUTED, fontSize: 12, textAlign: "center", lineHeight: 20, marginTop: 7 },
  primary: { backgroundColor: BLUE, borderRadius: 13, paddingHorizontal: 24, paddingVertical: 13, marginTop: 18 },
  primaryText: { color: "#FFFFFF", fontWeight: "800" }
});
