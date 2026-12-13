import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View, Alert } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { supabase } from "../../src/lib/supabase";

type Message = { id: string; order_id: string; sender_id: string; body: string; created_at: string };

const NAVY = "#101C35";
const BLUE = "#315A91";
const MUTED = "#778197";

export default function OrderChatScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [userId, setUserId] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList<Message>>(null);

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { router.replace("/login"); return; }
    setUserId(auth.user.id);
    const { data, error } = await supabase.from("order_messages")
      .select("id,order_id,sender_id,body,created_at")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true })
      .limit(200);
    if (error) Alert.alert("تعذر تحميل المحادثة", error.message);
    else setMessages((data ?? []) as Message[]);
    setLoading(false);
  }, [orderId]);

  useEffect(() => {
    void load();
    const channel = supabase.channel("order-chat-" + orderId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "order_messages", filter: "order_id=eq." + orderId }, payload => {
        const incoming = payload.new as Message;
        setMessages(current => current.some(m => m.id === incoming.id) ? current : [...current, incoming]);
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load, orderId]);

  async function send() {
    const body = draft.trim();
    if (!body || sending || !userId) return;
    setSending(true);
    const { error } = await supabase.from("order_messages").insert({ order_id: orderId, sender_id: userId, body });
    setSending(false);
    if (error) Alert.alert("تعذر إرسال الرسالة", error.message);
    else setDraft("");
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={8}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()}><Text style={styles.back}>رجوع</Text></Pressable>
          <View><Text style={styles.title}>محادثة الطلب</Text><Text style={styles.subtitle}>الرسائل بينك وبين الكابتن</Text></View>
        </View>
        {loading ? <ActivityIndicator color={BLUE} style={{ marginTop: 35 }} /> : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.list}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
            ListEmptyComponent={<Text style={styles.empty}>ابدأ المحادثة برسالة للكابتن بعد قبوله الطلب.</Text>}
            renderItem={({ item }) => {
              const mine = item.sender_id === userId;
              return <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                <Text style={[styles.message, mine && styles.mineText]}>{item.body}</Text>
                <Text style={[styles.time, mine && styles.mineTime]}>{new Date(item.created_at).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</Text>
              </View>;
            }}
          />
        )}
        <View style={styles.composer}>
          <Pressable disabled={!draft.trim() || sending} onPress={send} style={[styles.send, (!draft.trim() || sending) && styles.disabled]}>
            <Text style={styles.sendText}>{sending ? "..." : "إرسال"}</Text>
          </Pressable>
          <TextInput value={draft} onChangeText={setDraft} placeholder="اكتب رسالتك..." placeholderTextColor="#929BAD" multiline maxLength={2000} textAlign="right" style={styles.input} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F4F6FA" },
  flex: { flex: 1 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 18, backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderColor: "#E5E9F0" },
  back: { color: BLUE, fontWeight: "800" },
  title: { color: NAVY, textAlign: "right", fontSize: 19, fontWeight: "900" },
  subtitle: { color: MUTED, textAlign: "right", fontSize: 11, marginTop: 3 },
  list: { padding: 15, paddingBottom: 20, flexGrow: 1, justifyContent: "flex-end" },
  empty: { color: MUTED, textAlign: "center", marginTop: 40, lineHeight: 22 },
  bubble: { maxWidth: "82%", borderRadius: 15, padding: 11, marginBottom: 9 },
  mine: { alignSelf: "flex-end", backgroundColor: BLUE, borderBottomRightRadius: 4 },
  theirs: { alignSelf: "flex-start", backgroundColor: "#FFFFFF", borderBottomLeftRadius: 4, borderWidth: 1, borderColor: "#E5E9F0" },
  message: { color: NAVY, fontSize: 14, lineHeight: 21, textAlign: "right" },
  mineText: { color: "#FFFFFF" },
  time: { color: MUTED, fontSize: 9, marginTop: 5, textAlign: "left" },
  mineTime: { color: "#D5DCE8" },
  composer: { flexDirection: "row", alignItems: "flex-end", padding: 12, gap: 9, backgroundColor: "#FFFFFF", borderTopWidth: 1, borderColor: "#E5E9F0" },
  input: { flex: 1, maxHeight: 110, minHeight: 43, backgroundColor: "#F4F6FA", borderRadius: 13, paddingHorizontal: 12, paddingVertical: 10, color: NAVY },
  send: { backgroundColor: BLUE, borderRadius: 12, paddingHorizontal: 17, paddingVertical: 13 },
  sendText: { color: "#FFFFFF", fontWeight: "900" },
  disabled: { opacity: 0.45 }
});
