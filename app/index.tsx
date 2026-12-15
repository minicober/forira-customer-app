import { useCallback, useEffect, useRef, useState } from "react";
import { WebView } from "react-native-webview";
import { router, useFocusEffect } from "expo-router";
import * as Location from "expo-location";
import { supabase } from "../src/lib/supabase";
import {
  Alert,
  SafeAreaView,
  ScrollView,
  View,
  Text,
  Pressable,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  Image,
} from "react-native";

const NAVY = "#12343B";
const BLUE = "#087F8C";
const GOLD = "#F4B740";
const MUTED = "#778197";
const MAP_HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"><style>html,body,#map{height:100%;width:100%;margin:0;padding:0;background:#e8edf5}.leaflet-control-attribution{font-size:8px}#status{position:absolute;z-index:1000;top:45%;left:8px;right:8px;text-align:center;background:#fff;color:#101c35;padding:12px;border-radius:10px;font:14px sans-serif;box-shadow:0 2px 8px #0002}</style></head><body><div id="map"></div><div id="status">جاري تحميل الخريطة...</div><script>
function send(type,extra){try{window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({type},extra||{})));}catch(_){ }}
function loadLeaflet(url,done){const s=document.createElement('script');s.src=url;s.onload=done;s.onerror=()=>{if(url.indexOf('unpkg')>=0)loadLeaflet('https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',done);else{document.getElementById('status').textContent='تعذر تحميل الخريطة. تحقق من الإنترنت.';send('map_error',{reason:'leaflet'});}};document.head.appendChild(s);}
loadLeaflet('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',function(){
const map=L.map('map',{zoomControl:true}).setView([31.2001,29.9187],13);
const status=document.getElementById('status');
const osm=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'});
let loaded=false;
osm.on('tileload',()=>{if(!loaded){loaded=true;status.style.display='none';send('map_ready');}});
osm.on('tileerror',()=>{status.textContent='الخريطة لم تستجب. افحص اتصال الإنترنت وحاول مرة أخرى.';send('map_error',{reason:'tiles'});});
osm.addTo(map);
const pins={pickup:null,destination:null,current:null};
function putPin(type,lat,lng){if(pins[type])map.removeLayer(pins[type]);const color=type==='pickup'?'#315A91':type==='destination'?'#C9A96E':'#1B9B72';pins[type]=L.circleMarker([lat,lng],{radius:type==='current'?8:9,color:'#fff',weight:3,fillColor:color,fillOpacity:1}).addTo(map).bindPopup(type==='pickup'?'مكان الاستلام':type==='destination'?'الوجهة':'موقعك الحالي');}
map.on('click',e=>{const kind=window.__selecting||'pickup';putPin(kind,e.latlng.lat,e.latlng.lng);send('point',{latitude:e.latlng.lat,longitude:e.latlng.lng,kind});});
function receive(e){try{const d=JSON.parse(e.data);if(d.type==='mode')window.__selecting=d.kind;if(d.type==='pin')putPin(d.kind,d.latitude,d.longitude);if(d.type==='center'){map.setView([d.latitude,d.longitude],16);putPin(d.kind,d.latitude,d.longitude);}}catch(_){ }}
document.addEventListener('message',receive);window.addEventListener('message',receive);
setTimeout(()=>map.invalidateSize(true),500);
});</script></body></html>`;

type Point = { latitude: number; longitude: number };

function addressFromParts(parts: Location.LocationGeocodedAddress[]) {
  const p = parts[0];
  if (!p) return "";
  return [p.name, p.street, p.district, p.city].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join("، ");
}

export default function HomeScreen() {
  const [orderType, setOrderType] = useState<"ride" | "delivery">("ride");
  const [pickup, setPickup] = useState("");
  const [placeQuery, setPlaceQuery] = useState("");
  const [placeSuggestions, setPlaceSuggestions] = useState<Array<{display_name:string;lat:string;lon:string}>>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [destination, setDestination] = useState("");
  const [pickupPoint, setPickupPoint] = useState<Point | null>(null);
  const [destinationPoint, setDestinationPoint] = useState<Point | null>(null);
  const [selecting, setSelecting] = useState<"pickup" | "destination">("pickup");
  const [locating, setLocating] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [locationMessage, setLocationMessage] = useState("جاري تحديد موقعك تلقائيًا...");
  const [currentPoint, setCurrentPoint] = useState<Point | null>(null);
  const mapRef = useRef<WebView>(null);
  const addressRequestRef = useRef(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    async function loadAvatar() {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { if (active) setAvatarUrl(null); return; }
      const { data } = await supabase.from("profiles").select("avatar_path").eq("id", auth.user.id).maybeSingle();
      if (!active) return;
      if (data?.avatar_path) {
        const { data: signed } = await supabase.storage.from("forira-avatars").createSignedUrl(data.avatar_path, 60 * 60);
        setAvatarUrl(signed?.signedUrl ?? null);
      } else setAvatarUrl(null);
    }
    void loadAvatar();
    return () => { active = false; };
  }, []));

  useEffect(() => {
    let active = true;
    async function locateOnStart() {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!active) return;
        if (permission.status !== "granted") {
          setLocationMessage("اسمح لفوريرا بالوصول للموقع لتحديد مكانك تلقائيًا.");
          return;
        }
        let current: Location.LocationObject | null = null;
        try {
          current = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.BestForNavigation,
            mayShowUserSettingsDialog: true
          });
        } catch {
          current = null;
        }
        if (!active) return;
        // Never use a stale cached coordinate as the pickup point.
        // A fresh GPS fix is required so an old location cannot appear as the user's current address.
        const coords = current?.coords;
        if (!coords || !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
          setLocationMessage("لم نتمكن من قراءة موقع GPS الحالي. شغّل الموقع واضغط زر تحديد موقعي للمحاولة مرة أخرى.");
          return;
        }
        const point = { latitude: coords.latitude, longitude: coords.longitude };
        setCurrentPoint(point);
        if (!pickupPoint && !pickup.trim()) {
          setPickupPoint(point);
          try {
            const parts = await Location.reverseGeocodeAsync(point);
            if (active) setPickup(addressFromParts(parts) || `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`);
          } catch {
            if (active) setPickup(`${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`);
          }
        }
        if (active) setLocationMessage("تم تحديد موقعك الحالي تلقائيًا.");
        mapRef.current?.postMessage(JSON.stringify({ type: "center", kind: "current", ...point }));
      } catch {
        if (active) setLocationMessage("تعذر تحديد الموقع تلقائيًا. تأكد من تشغيل GPS واضغط زر الموقع.");
      }
    }
    void locateOnStart();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    mapRef.current?.postMessage(JSON.stringify({ type: "mode", kind: selecting }));
  }, [selecting]);

  useEffect(() => {
    const query = placeQuery.trim();
    if (query.length < 3) { setPlaceSuggestions([]); return; }
    let active = true;
    const timer = setTimeout(async () => {
      setSearchingPlaces(true);
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&countrycodes=eg&q=${encodeURIComponent(query)}`;
        const response = await fetch(url, { headers: { "Accept-Language": "ar,en" } });
        if (!response.ok) throw new Error("PLACE_SEARCH_FAILED");
        const results = await response.json();
        if (active) setPlaceSuggestions(Array.isArray(results) ? results : []);
      } catch {
        if (active) setPlaceSuggestions([]);
      } finally { if (active) setSearchingPlaces(false); }
    }, 800);
    return () => { active = false; clearTimeout(timer); };
  }, [placeQuery]);

  function choosePlace(item: {display_name:string;lat:string;lon:string}) {
    const point = { latitude: Number(item.lat), longitude: Number(item.lon) };
    if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) return;
    if (selecting === "pickup") { setPickupPoint(point); setPickup(item.display_name); }
    else { setDestinationPoint(point); setDestination(item.display_name); }
    mapRef.current?.postMessage(JSON.stringify({ type: "center", kind: selecting, ...point }));
    setPlaceQuery(""); setPlaceSuggestions([]);
  }

  useEffect(() => {
    if (pickupPoint) mapRef.current?.postMessage(JSON.stringify({ type: "pin", kind: "pickup", ...pickupPoint }));
  }, [pickupPoint]);
  useEffect(() => {
    if (destinationPoint) mapRef.current?.postMessage(JSON.stringify({ type: "pin", kind: "destination", ...destinationPoint }));
  }, [destinationPoint]);

  async function setPointFromMap(point: Point, kind: "pickup" | "destination" = selecting) {
    const requestId = ++addressRequestRef.current;
    if (kind === "pickup") setPickupPoint(point);
    else setDestinationPoint(point);
    setResolvingAddress(true);
    const fallback = `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`;
    try {
      const parts = await Location.reverseGeocodeAsync(point);
      const address = addressFromParts(parts) || fallback;
      if (requestId !== addressRequestRef.current) return;
      if (kind === "pickup") setPickup(address);
      else setDestination(address);
    } catch {
      if (requestId !== addressRequestRef.current) return;
      if (kind === "pickup") setPickup(fallback);
      else setDestination(fallback);
    } finally {
      if (requestId === addressRequestRef.current) setResolvingAddress(false);
    }
  }

  async function useMyLocation() {
    setLocating(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        Alert.alert("إذن الموقع مطلوب", "اسمح لفوريرا بالوصول إلى موقعك أثناء استخدام التطبيق.");
        return;
      }
      const kind = selecting;
      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: true });
      const point = { latitude: current.coords.latitude, longitude: current.coords.longitude };
      setCurrentPoint(point);
      mapRef.current?.postMessage(JSON.stringify({ type: "center", kind, ...point }));
      await setPointFromMap(point, kind);
    } catch {
      Alert.alert("تعذر تحديد الموقع", "تأكد من تشغيل GPS ثم حاول مرة أخرى.");
    } finally {
      setLocating(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.brandSide}>
            <Text style={styles.eyebrow}>مشوارك أسهل وأسرع</Text>
            <Text style={styles.brand}>FORIRA</Text>
          </View>
          <Pressable onPress={() => router.push("/profile")} style={styles.avatar}>
            {avatarUrl ? <Image source={{ uri: avatarUrl }} style={styles.avatarImage} /> : <Text style={styles.avatarText}>ف</Text>}
          </Pressable>
        </View>

        <View style={styles.welcomeBanner}>
          <View style={styles.welcomeCopy}>
            <Text style={styles.welcomeTitle}>رايح فين النهارده؟</Text>
            <Text style={styles.welcomeSub}>اختار مكانك ووجهتك، وسيب الباقي علينا.</Text>
          </View>
          <View style={styles.welcomeIcon}><Text style={styles.welcomeIconText}>➤</Text></View>
        </View>

        <View style={styles.mapHeading}>
          <Text style={styles.mapHeadingTitle}>حدد موقعك على الخريطة</Text>
          <Text style={styles.mapHeadingHint}>اضغط على الخريطة لاختيار نقطة الاستلام أو الوصول</Text>
        </View>
        <View style={styles.searchWrap}>
          <TextInput value={placeQuery} onChangeText={setPlaceQuery} placeholder={selecting === "pickup" ? "ابحث عن مكان الاستلام أو اسم الشارع" : "ابحث عن الوجهة أو اسم المكان"} placeholderTextColor="#929BAD" style={styles.searchInput} textAlign="right" />
          {searchingPlaces ? <ActivityIndicator size="small" color={BLUE} style={styles.searchSpinner} /> : null}
          {placeSuggestions.length > 0 ? <View style={styles.suggestionsBox}>{placeSuggestions.map((item, index) => <Pressable key={`${item.lat}-${item.lon}-${index}`} style={styles.suggestionRow} onPress={() => choosePlace(item)}><Text style={styles.suggestionText}>{item.display_name}</Text></Pressable>)}</View> : null}
        </View>
        <View style={styles.mapPanel}>
          <WebView
            ref={mapRef}
            source={{ html: MAP_HTML, baseUrl: "https://forira.app" }}
            originWhitelist={["https://*", "http://*", "about:"]}
            javaScriptEnabled
            domStorageEnabled
            mixedContentMode="always"
            onMessage={(event) => {
              try {
                const message = JSON.parse(event.nativeEvent.data);
                if (message.type === "map_ready") {
                  if (pickupPoint) mapRef.current?.postMessage(JSON.stringify({ type: "pin", kind: "pickup", ...pickupPoint }));
                  if (destinationPoint) mapRef.current?.postMessage(JSON.stringify({ type: "pin", kind: "destination", ...destinationPoint }));
                  if (currentPoint) mapRef.current?.postMessage(JSON.stringify({ type: "center", kind: "current", ...currentPoint }));
                }
                if (message.type === "map_error") setLocationMessage("الخريطة لم تفتح. تحقق من الإنترنت.");
                if (message.type === "point" && Number.isFinite(message.latitude) && Number.isFinite(message.longitude)) {
                  void setPointFromMap({ latitude: message.latitude, longitude: message.longitude }, selecting);
                }
              } catch { Alert.alert("مشكلة في الخريطة", "تعذر قراءة الموقع المحدد. حاول مرة أخرى."); }
            }}
            onError={() => Alert.alert("تعذر تحميل الخريطة", "تأكد من اتصال الإنترنت وحاول مرة أخرى.")}
            style={{ flex: 1, backgroundColor: "#E8EDF5" }}
          />
          <View style={styles.mapHint}><Text style={styles.mapHintText}>● {selecting === "pickup" ? "اختار مكان الاستلام" : "اختار وجهتك"}</Text></View>
          <Pressable style={styles.locateButton} onPress={useMyLocation} disabled={locating}>
            {locating ? <ActivityIndicator color={NAVY} /> : <Text style={styles.locateIcon}>◎</Text>}
          </Pressable>
        </View>
        <Text style={styles.locationStatus}>{locationMessage}</Text>

        <Text style={styles.sectionTitle}>اختار الخدمة</Text>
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
          <View style={styles.pickButtons}>
            <Pressable onPress={() => setSelecting("pickup")} style={[styles.pickButton, selecting === "pickup" && styles.pickButtonActive]}>
              <Text style={[styles.pickButtonText, selecting === "pickup" && styles.pickButtonTextActive]}>تحديد الاستلام</Text>
            </Pressable>
            <Pressable onPress={() => setSelecting("destination")} style={[styles.pickButton, selecting === "destination" && styles.pickButtonActive]}>
              <Text style={[styles.pickButtonText, selecting === "destination" && styles.pickButtonTextActive]}>تحديد الوجهة</Text>
            </Pressable>
          </View>
          <View style={styles.fieldRow}>
            <Text style={styles.fieldDot}>●</Text>
            <TextInput value={pickup} onChangeText={(value) => { setPickup(value); setPickupPoint(null); }} placeholder="مكان الاستلام (اختاره من الخريطة)" placeholderTextColor="#929BAD" style={styles.field} textAlign="right" />
          </View>
          <View style={styles.fieldDivider} />
          <View style={styles.fieldRow}>
            <Text style={styles.fieldDestination}>●</Text>
            <TextInput value={destination} onChangeText={(value) => { setDestination(value); setDestinationPoint(null); }} placeholder="الوجهة (اختارها من الخريطة)" placeholderTextColor="#929BAD" style={styles.field} textAlign="right" />
          </View>
          {resolvingAddress ? <Text style={styles.resolving}>جاري تحديد اسم المكان...</Text> : null}
          <View style={styles.farePreview}>
            <View style={styles.fareIcon}><Text style={styles.fareIconText}>ج</Text></View>
            <View style={styles.fareCopy}>
              <Text style={styles.fareLabel}>تعريفة فوريرا الموحدة</Text>
              <Text style={styles.fareValue}>١٥ جنيه فتح + ٥ جنيه / كم</Text>
            </View>
          </View>
          <View style={styles.routeNotice}>
            <Text style={styles.routeNoticeText}>السعر النهائي والمسافة سيظهران بعد ربط حساب المسار الآمن على الخادم. لن نطلب منك إدخال المسافة يدويًا.</Text>
          </View>
          <Pressable onPress={async () => {
            if (!pickup.trim() || !destination.trim() || !pickupPoint || !destinationPoint) {
              Alert.alert("حدد النقطتين أولاً", "اختار مكان الاستلام والوجهة من الخريطة أولاً.");
              return;
            }
            setQuoteLoading(true);
            try {
              const { data: sessionData } = await supabase.auth.getSession();
              if (!sessionData.session) {
                Alert.alert("سجل دخولك أولاً", "لازم تسجل دخولك قبل حساب سعر الرحلة.");
                router.push("/login");
                return;
              }
              const { data, error } = await supabase.functions.invoke("create-fare-quote", {
                body: {
                  pickup_address: pickup.trim(),
                  pickup_lat: pickupPoint.latitude,
                  pickup_lng: pickupPoint.longitude,
                  dropoff_address: destination.trim(),
                  dropoff_lat: destinationPoint.latitude,
                  dropoff_lng: destinationPoint.longitude
                }
              });
              if (error || !data?.quote) {
                const reason = data?.error || error?.message || "QUOTE_FAILED";
                const message = reason === "ROUTE_SERVICE_UNAVAILABLE"
                  ? "خدمة حساب الطريق لم تستجب حاليًا. لم يتم إنشاء سعر أو طلب. حاول مرة أخرى لاحقًا."
                  : reason === "ROUTE_NOT_FOUND"
                    ? "لم نتمكن من إيجاد طريق بين النقطتين. حرّك العلامات إلى أماكن أقرب للطريق وحاول مجددًا."
                    : "تعذر حساب السعر من الخادم. لم يتم إنشاء طلب أو خصم أي مبلغ.";
                Alert.alert("تعذر حساب الرحلة", message);
                return;
              }
              router.push({
                pathname: "/payment",
                params: {
                  quoteId: data.quote.id,
                  amount: String(data.quote.total_fare_egp),
                  distanceKm: String(data.quote.route_distance_km),
                  routePolyline: data.quote.route_polyline,
                  pickup: pickup.trim(),
                  destination: destination.trim(),
                  orderType
                }
              });
            } catch {
              Alert.alert("مشكلة اتصال", "تعذر الاتصال بخدمة حساب الرحلة. حاول مرة أخرى.");
            } finally {
              setQuoteLoading(false);
            }
          }} disabled={quoteLoading} style={[styles.primaryButton, quoteLoading && { opacity: 0.7 }]}>
            {quoteLoading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>احسب السعر من الطريق</Text>}
            {!quoteLoading ? <Text style={styles.buttonArrow}>←</Text> : null}
          </Pressable>
          <Text style={styles.priceNote}>نفس التعريفة للمشاوير والطرود: ١٥ جنيه فتح العداد + ٥ جنيه لكل كم · حد أدنى ٢٠ جنيه.</Text>
        </View>

        <View style={styles.bottomLinks}>
          <Pressable onPress={() => router.push("/orders")}><Text style={styles.bottomLink}>طلباتي</Text></Pressable>
          <Pressable onPress={() => router.push("/profile")}><Text style={styles.bottomLink}>حسابي</Text></Pressable>
          <Text style={styles.bottomLink}>المساعدة</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F5F7FB" },
  content: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 42 },
  header: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  brandSide: { alignItems: "flex-end" },
  eyebrow: { color: MUTED, fontSize: 11, textAlign: "right", fontWeight: "700" },
  brand: { color: NAVY, fontSize: 28, fontWeight: "900", letterSpacing: 2, textAlign: "right" },
  welcomeBanner: { backgroundColor: NAVY, borderRadius: 22, padding: 18, flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 20, overflow: "hidden" },
  welcomeCopy: { flex: 1, alignItems: "flex-end" },
  welcomeTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "900", textAlign: "right" },
  welcomeSub: { color: "#D4DCE9", fontSize: 11, marginTop: 6, textAlign: "right" },
  welcomeIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: GOLD, alignItems: "center", justifyContent: "center", marginLeft: 12 },
  welcomeIconText: { color: NAVY, fontSize: 23, fontWeight: "900" },
  mapHeading: { alignItems: "flex-end", marginBottom: 10 },
  mapHeadingTitle: { color: NAVY, fontSize: 16, fontWeight: "900" },
  mapHeadingHint: { color: MUTED, fontSize: 10, marginTop: 4, textAlign: "right" },
  avatar: { width: 46, height: 46, borderRadius: 16, backgroundColor: NAVY, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  avatarImage: { width: 46, height: 46, borderRadius: 16 },
  searchWrap: { position: "relative", zIndex: 20, marginBottom: 10 },
  searchInput: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DDE4EF", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 13, color: NAVY, fontSize: 13 },
  searchSpinner: { position: "absolute", left: 12, top: 14 },
  suggestionsBox: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2E7EF", borderRadius: 12, marginTop: 4, overflow: "hidden", elevation: 5 },
  suggestionRow: { paddingHorizontal: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: "#EDF0F4" },
  suggestionText: { color: NAVY, fontSize: 12, textAlign: "right", lineHeight: 18 },
  mapPanel: { height: 340, backgroundColor: "#E5EAF1", borderRadius: 23, overflow: "hidden", marginBottom: 8, borderWidth: 1, borderColor: "#E0E6EF", elevation: 3 },
  mapAttribution: { position: "absolute", bottom: 5, left: 8, backgroundColor: "rgba(255,255,255,0.88)", paddingHorizontal: 6, paddingVertical: 3, borderRadius: 5 },
  mapAttributionText: { color: "#344054", fontSize: 8, fontWeight: "600" },
  mapHint: { position: "absolute", top: 12, left: 12, right: 58, backgroundColor: "#FFFFFF", borderRadius: 12, paddingVertical: 11, paddingHorizontal: 12, elevation: 3 },
  mapHintText: { color: NAVY, fontSize: 11, fontWeight: "900", textAlign: "center" },
  locateButton: { position: "absolute", right: 12, bottom: 14, width: 48, height: 48, borderRadius: 16, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", elevation: 5, borderWidth: 1, borderColor: "#E7EBF2" },
  locateIcon: { color: BLUE, fontSize: 29, fontWeight: "900" },
  locationStatus: { color: BLUE, textAlign: "right", fontSize: 10, fontWeight: "700", marginBottom: 18, marginTop: 2 },
  sectionTitle: { color: NAVY, fontSize: 17, fontWeight: "900", textAlign: "right", marginBottom: 11 },
  typeRow: { flexDirection: "row-reverse", gap: 12, marginBottom: 20 },
  typeCard: { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 19, padding: 16, borderWidth: 1, borderColor: "#E5E9F0", minHeight: 106, elevation: 1 },
  typeSelected: { backgroundColor: NAVY, borderColor: NAVY, elevation: 3 },
  typeIcon: { color: GOLD, fontSize: 24, textAlign: "right", marginBottom: 8 },
  typeTitle: { color: NAVY, fontWeight: "800", fontSize: 14, textAlign: "right" },
  typeTitleSelected: { color: "#FFFFFF" },
  typeSub: { color: MUTED, fontSize: 11, textAlign: "right", marginTop: 5 },
  typeSubSelected: { color: "#D5DCE8" },
  bookingCard: { backgroundColor: "#FFFFFF", borderRadius: 23, padding: 18, borderWidth: 1, borderColor: "#E8EBF1", elevation: 2 },
  bookingHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 13 },
  bookingStep: { color: GOLD, fontSize: 12, fontWeight: "900", letterSpacing: 1 },
  bookingTitle: { color: NAVY, fontSize: 17, fontWeight: "900", textAlign: "right" },
  pickButtons: { flexDirection: "row-reverse", gap: 8, marginBottom: 9 },
  pickButton: { flex: 1, paddingVertical: 10, borderRadius: 11, backgroundColor: "#F1F3F7", alignItems: "center" },
  pickButtonActive: { backgroundColor: NAVY },
  pickButtonText: { color: MUTED, fontSize: 12, fontWeight: "800" },
  pickButtonTextActive: { color: "#FFFFFF" },
  fieldRow: { flexDirection: "row-reverse", alignItems: "center", minHeight: 48 },
  fieldDot: { color: BLUE, fontSize: 13, paddingHorizontal: 8 },
  fieldDestination: { color: GOLD, fontSize: 13, paddingHorizontal: 8 },
  field: { flex: 1, color: NAVY, fontSize: 14, paddingVertical: 10 },
  fieldDivider: { height: 1, backgroundColor: "#EDF0F4", marginLeft: 22 },
  resolving: { color: BLUE, textAlign: "right", fontSize: 11, marginTop: 5 },
  farePreview: { flexDirection: "row-reverse", alignItems: "center", backgroundColor: "#F5F7FB", borderRadius: 15, padding: 13, marginTop: 12, gap: 11 },
  fareIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: "#E9EEF6", alignItems: "center", justifyContent: "center" },
  fareIconText: { color: BLUE, fontSize: 17, fontWeight: "900" },
  fareCopy: { flex: 1, alignItems: "flex-end" },
  fareLabel: { color: MUTED, fontSize: 10, fontWeight: "700" },
  fareValue: { color: NAVY, fontSize: 14, fontWeight: "900", marginTop: 3 },
  routeNotice: { backgroundColor: "#F7F8FA", borderRadius: 12, padding: 11, marginTop: 10 },
  routeNoticeText: { color: MUTED, fontSize: 11, lineHeight: 18, textAlign: "right" },
  primaryButton: { backgroundColor: BLUE, minHeight: 50, borderRadius: 14, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 10, marginTop: 12 },
  primaryButtonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  buttonArrow: { color: "#FFFFFF", fontSize: 18 },
  priceNote: { color: MUTED, fontSize: 10, textAlign: "center", marginTop: 12 },
  bottomLinks: { flexDirection: "row-reverse", justifyContent: "space-around", paddingTop: 22 },
  bottomLink: { color: MUTED, fontSize: 12, fontWeight: "700" }
});
