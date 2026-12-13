import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { createAudioPlayer, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { supabase } from "../../src/lib/supabase";

type Message = { id: string; order_id: string; sender_id: string; body: string | null; message_type: "text" | "voice"; audio_path: string | null; created_at: string };

const NAVY = "#101C35";
const BLUE = "#315A91";
const MUTED = "#778197";
const VOICE_BUCKET = "forira-chat-voice";

export default function OrderChatScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [userId, setUserId] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const listRef = useRef<FlatList<Message>>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);
  const playerRef = useRef<ReturnType<typeof createAudioPlayer> | null>(null);

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { router.replace("/login"); return; }
    setUserId(auth.user.id);
    const { data, error } = await supabase.from("order_messages")
      .select("id,order_id,sender_id,body,message_type,audio_path,created_at")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true })
      .limit(200);
    if (error) Alert.alert("تعذر تحميل المحادثة", error.message);
    else setMessages((data ?? []) as Message[]);
    setLoading(false);
  }, [orderId]);

  useEffect(() => {
    void load();
    void setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    const channel = supabase.channel("order-chat-" + orderId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "order_messages", filter: "order_id=eq." + orderId }, payload => {
        const incoming = payload.new as Message;
        setMessages(current => current.some(m => m.id === incoming.id) ? current : [...current, incoming]);
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
      playerRef.current?.remove();
      playerRef.current = null;
    };
  }, [load, orderId]);

  async function send() {
    const body = draft.trim();
    if (!body || sending || !userId) return;
    setSending(true);
    const { error } = await supabase.from("order_messages").insert({ order_id: orderId, sender_id: userId, body, message_type: "text" });
    setSending(false);
    if (error) Alert.alert("تعذر إرسال الرسالة", error.message);
    else setDraft("");
  }

  async function startVoiceRecording() {
    if (recordingBusy) return;
    setRecordingBusy(true);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("إذن الميكروفون", "اسمح لفوريرا باستخدام الميكروفون لإرسال رسالة صوتية.");
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record({ forDuration: 90 });
    } catch (error) {
      Alert.alert("تعذر بدء التسجيل", error instanceof Error ? error.message : "حاول مرة أخرى.");
    } finally {
      setRecordingBusy(false);
    }
  }

  async function stopAndSendVoice() {
    if (sending || !userId) return;
    setSending(true);
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) throw new Error("لم يتم حفظ التسجيل. حاول مرة أخرى.");
      const path = `${orderId}/${userId}/${Date.now()}.m4a`;
      const response = await fetch(uri);
      const blob = await response.blob();
      const { error: uploadError } = await supabase.storage.from(VOICE_BUCKET).upload(path, blob, {
        contentType: "audio/mp4",
        upsert: false,
      });
      if (uploadError) throw uploadError;
      const { error: messageError } = await supabase.from("order_messages").insert({
        order_id: orderId, sender_id: userId, body: null, message_type: "voice", audio_path: path,
      });
      if (messageError) {
        await supabase.storage.from(VOICE_BUCKET).remove([path]);
        throw messageError;
      }
    } catch (error) {
      Alert.alert("تعذر إرسال الرسالة الصوتية", error instanceof Error ? error.message : "حاول مرة أخرى.");
    } finally {
      setSending(false);
    }
  }

  async function playVoice(message: Message) {
    if (!message.audio_path) return;
    try {
      if (playingId === message.id && playerRef.current?.playing) {
        playerRef.current.pause();
        setPlayingId(null);
        return;
      }
      const { data, error } = await supabase.storage.from(VOICE_BUCKET).createSignedUrl(message.audio_path, 3600);
      if (error || !data?.signedUrl) throw error ?? new Error("تعذر فتح التسجيل.");
      playerRef.current?.remove();
      const player = createAudioPlayer(data.signedUrl);
      playerRef.current = player;
      setPlayingId(message.id);
      player.play();
    } catch (error) {
      Alert.alert("تعذر تشغيل التسجيل", error instanceof Error ? error.message : "حاول مرة أخرى.");
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={8}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()}><Text style={styles.back}>رجوع</Text></Pressable>
          <View><Text style={styles.title}>محادثة الطلب</Text><Text style={styles.subtitle}>رسائل نصية وصوتية بينك وبين الكابتن</Text></View>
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
                {item.message_type === "voice" ? (
                  <Pressable onPress={() => void playVoice(item)} style={styles.voiceButton}>
                    <Text style={[styles.voiceText, mine && styles.mineText]}>{playingId === item.id ? "إيقاف الصوت" : "▶ تشغيل الرسالة الصوتية"}</Text>
                  </Pressable>
                ) : <Text style={[styles.message, mine && styles.mineText]}>{item.body}</Text>}
                <Text style={[styles.time, mine && styles.mineTime]}>{new Date(item.created_at).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</Text>
              </View>;
            }}
          />
        )}
        {recorderState.isRecording && <Text style={styles.recording}>● جاري التسجيل — اضغط «إنهاء وإرسال» عند الانتهاء (حد أقصى 90 ثانية)</Text>}
        <View style={styles.composer}>
          <Pressable disabled={sending || recordingBusy || !recorderState.isRecording} onPress={() => void stopAndSendVoice()} style={[styles.voiceSend, (!recorderState.isRecording || sending) && styles.disabled]}>
            <Text style={styles.sendText}>إنهاء وإرسال</Text>
          </Pressable>
          <Pressable disabled={sending || recordingBusy || recorderState.isRecording} onPress={() => void startVoiceRecording()} style={[styles.mic, (sending || recorderState.isRecording) && styles.disabled]}>
            <Text style={styles.sendText}>🎙 صوت</Text>
          </Pressable>
          <Pressable disabled={!draft.trim() || sending || recorderState.isRecording} onPress={send} style={[styles.send, (!draft.trim() || sending || recorderState.isRecording) && styles.disabled]}>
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
  voiceButton: { paddingVertical: 5, paddingHorizontal: 8 },
  voiceText: { color: NAVY, fontSize: 14, fontWeight: "800" },
  time: { color: MUTED, fontSize: 9, marginTop: 5, textAlign: "left" },
  mineTime: { color: "#D5DCE8" },
  composer: { flexDirection: "row", alignItems: "flex-end", padding: 10, gap: 6, backgroundColor: "#FFFFFF", borderTopWidth: 1, borderColor: "#E5E9F0" },
  input: { flex: 1, maxHeight: 100, minHeight: 43, backgroundColor: "#F4F6FA", borderRadius: 13, paddingHorizontal: 10, paddingVertical: 10, color: NAVY },
  send: { backgroundColor: BLUE, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 13 },
  mic: { backgroundColor: NAVY, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 13 },
  voiceSend: { backgroundColor: "#526783", borderRadius: 11, paddingHorizontal: 9, paddingVertical: 13 },
  sendText: { color: "#FFFFFF", fontWeight: "900", fontSize: 11 },
  recording: { color: "#B45309", textAlign: "center", padding: 8, fontWeight: "700" },
  disabled: { opacity: 0.4 }
});
