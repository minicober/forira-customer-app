import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { ActivityIndicator, Pressable, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, View, Alert } from "react-native";
import { supabase } from "../src/lib/supabase";

const NAVY = "#101C35";
const BLUE = "#315A91";
const MUTED = "#778197";

type Order = {
  id: string;
  order_type: "parcel" | "person";
  pickup_address: string;
  dropoff_address: string;
  route_distance_km: number;
  fare_egp: number;
  payment_method: "cash" | "instapay";
  payment_status: string;
  status: string;
  created_at: string;
};

const statusLabels: Record<string, string> = {
  pending: "في انتظار كابتن",
  accepted: "تم قبول الطلب",
  arrived: "الكابتن وصل للاستلام",
  picked_up: "الرحلة بدأت",
  in_progress: "الرحلة جارية",
  completed: "مكتمل",
  cancelled: "ملغي",
  expired: "انتهت المهلة"
};

export default function OrdersScreen() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadOrders = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true); else setLoading(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) { router.replace("/login"); return; }
      const { data, error } = await supabase.from("delivery_orders")
        .select("id,order_type,pickup_address,dropoff_address,route_distance_km,fare_egp,payment_method,payment_status,status,created_at")
        .eq("customer_id", auth.user.id)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      setOrders((data ?? []) as Order[]);
    } catch (e: any) {
      Alert.alert("تعذر تحميل الطلبات", e?.message ?? "حاول مرة أخرى.");
    } finally { setLoading(false); setRefreshing(false); }
  }, []);

  useFocusEffect(useCallback(() => { void loadOrders(); }, [loadOrders]));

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
              <Text style={styles.kind}>{order.order_type === "parcel" ? "توصيل طرد" : "توصيلة أفراد"}</Text>
            </View>
            <View style={styles.statusRow}>
              <Text style={styles.status}>{statusLabels[order.status] ?? order.status}</Text>
              <Text style={styles.date}>{new Date(order.created_at).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" })}</Text>
            </View>
            <Text style={styles.address}>● الاستلام: {order.pickup_address}</Text>
            <Text style={styles.address}>● الوجهة: {order.dropoff_address}</Text>
            <View style={styles.bottomRow}>
              <Text style={styles.meta}>{Number(order.route_distance_km).toFixed(2)} كم</Text>
              <Text style={styles.meta}>{order.payment_method === "instapay" ? "InstaPay" : "كاش"} · {order.payment_status === "paid" ? "تم الدفع" : "لم يُسدد بعد"}</Text>
            </View>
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
  bottomRow: { flexDirection: "row-reverse", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "#EDF0F4", marginTop: 10, paddingTop: 10 },
  meta: { color: MUTED, fontSize: 11 },
  empty: { alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: 20, padding: 24, marginTop: 28 },
  emptyIcon: { color: BLUE, fontSize: 42 },
  emptyTitle: { color: NAVY, fontSize: 18, fontWeight: "900", marginTop: 10 },
  emptyText: { color: MUTED, fontSize: 12, textAlign: "center", lineHeight: 20, marginTop: 7 },
  primary: { backgroundColor: BLUE, borderRadius: 13, paddingHorizontal: 24, paddingVertical: 13, marginTop: 18 },
  primaryText: { color: "#FFFFFF", fontWeight: "800" }
});
