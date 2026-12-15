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
  const [placeSuggestions, setPlaceSuggestions] = useState<Array<{label:string;lat:number;lng:number}>>([]);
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
        const { data, error } = await supabase.functions.invoke("address-suggest", { body: { query } });
        if (error) throw error;
        const results = Array.isArray(data?.suggestions) ? data.suggestions : [];
        if (active) setPlaceSuggestions(results);
      } catch {
        if (active) setPlaceSuggestions([]);
      } finally { if (active) setSearchingPlaces(false); }
    }, 800);
    return () => { active = false; clearTimeout(timer); };
  }, [placeQuery]);

  function choosePlace(item: {label:string;lat:number;lng:number}) {
    const point = { latitude: Number(item.lat), longitude: Number(item.lng) };
    if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) return;
    if (selecting === "pickup") { setPickupPoint(point); setPickup(item.label); }
    else { setDestinationPoint(point); setDestination(item.label); }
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
      <View style={styles.screen}>
        <View style={styles.mapCanvas}>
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
              } catch {
                Alert.alert("مشكلة في الخريطة", "تعذر قراءة الموقع المحدد. حاول مرة أخرى.");
              }
            }}
            onError={() => Alert.alert("تعذر تحميل الخريطة", "تأكد من اتصال الإنترنت وحاول مرة أخرى.")}
            style={styles.webMap}
          />
        </View>

        <View style={styles.topBar}>
          <Pressable onPress={() => router.push("/profile")} style={styles.profileButton}>
            {avatarUrl ? <Image source={{ uri: avatarUrl }} style={styles.profileImage} /> : <Text style={styles.profileInitial}>ف</Text>}
          </Pressable>
          <View style={styles.brandPill}><Text style={styles.brandText}>FORIRA</Text></View>
          <Pressable onPress={() => router.push("/orders")} style={styles.topIconButton}>
            <Text style={styles.topIconText}>☰</Text>
          </Pressable>
        </View>

        <Pressable style={styles.locateButton} onPress={useMyLocation} disabled={locating}>
          {locating ? <ActivityIndicator color="#111111" /> : <Text style={styles.locateIcon}>◎</Text>}
        </Pressable>

        <View style={styles.bottomSheet}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeading}>
            <View style={styles.headingCopy}>
              <Text style={styles.sheetTitle}>رايح فين؟</Text>
              <Text style={styles.sheetSubtitle}>اختار وجهتك وهنوصلك بأمان</Text>
            </View>
            <View style={styles.liveDot} />
          </View>

          <View style={styles.serviceRow}>
            <Pressable onPress={() => setOrderType("ride")} style={[styles.serviceCard, orderType === "ride" && styles.serviceCardActive]}>
              <Text style={[styles.serviceIcon, orderType === "ride" && styles.serviceTextActive]}>●</Text>
              <View style={styles.serviceCopy}>
                <Text style={[styles.serviceTitle, orderType === "ride" && styles.serviceTextActive]}>توصيلة أفراد</Text>
                <Text style={[styles.serviceHint, orderType === "ride" && styles.serviceHintActive]}>مشوار سريع ومريح</Text>
              </View>
            </Pressable>
            <Pressable onPress={() => setOrderType("delivery")} style={[styles.serviceCard, orderType === "delivery" && styles.serviceCardActive]}>
              <Text style={[styles.serviceIcon, orderType === "delivery" && styles.serviceTextActive]}>▣</Text>
              <View style={styles.serviceCopy}>
                <Text style={[styles.serviceTitle, orderType === "delivery" && styles.serviceTextActive]}>توصيل طرد</Text>
                <Text style={[styles.serviceHint, orderType === "delivery" && styles.serviceHintActive]}>ابعت حاجتك بسهولة</Text>
              </View>
            </Pressable>
          </View>

          <View style={styles.locationCard}>
            <View style={styles.routeRail}>
              <View style={styles.pickupDot} />
              <View style={styles.routeDash} />
              <View style={styles.dropDot} />
            </View>
            <View style={styles.locationFields}>
              <Pressable onPress={() => setSelecting("pickup")} style={[styles.locationField, selecting === "pickup" && styles.locationFieldFocused]}>
                <Text style={styles.fieldLabel}>من</Text>
                <TextInput value={pickup} onFocus={() => setSelecting("pickup")} onChangeText={(value) => { setPickup(value); setPickupPoint(null); }} placeholder="حدد مكان الاستلام" placeholderTextColor="#8A8A8A" style={styles.fieldInput} textAlign="right" />
                <Text style={styles.fieldAction}>⌖</Text>
              </Pressable>
              <View style={styles.fieldSeparator} />
              <Pressable onPress={() => setSelecting("destination")} style={[styles.locationField, selecting === "destination" && styles.locationFieldFocused]}>
                <Text style={styles.fieldLabel}>إلى</Text>
                <TextInput value={destination} onFocus={() => setSelecting("destination")} onChangeText={(value) => { setDestination(value); setDestinationPoint(null); }} placeholder="إلى أين تريد الذهاب؟" placeholderTextColor="#8A8A8A" style={styles.fieldInput} textAlign="right" />
                <Text style={styles.fieldAction}>＋</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.searchWrap}>
            <TextInput value={placeQuery} onChangeText={setPlaceQuery} placeholder={selecting === "pickup" ? "ابحث عن مكان الاستلام أو الشارع" : "ابحث عن وجهتك"} placeholderTextColor="#8A8A8A" style={styles.searchInput} textAlign="right" />
            {searchingPlaces ? <ActivityIndicator size="small" color="#111111" style={styles.searchSpinner} /> : null}
            {placeSuggestions.length > 0 ? (
              <View style={styles.suggestionsBox}>
                {placeSuggestions.map((item, index) => (
                  <Pressable key={`${item.lat}-${item.lng}-${index}`} style={styles.suggestionRow} onPress={() => choosePlace(item)}>
                    <Text style={styles.suggestionPin}>⌖</Text>
                    <Text style={styles.suggestionText}>{item.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>

          <View style={styles.sheetFooter}>
            <View style={styles.fareInfo}>
              <Text style={styles.fareInfoTitle}>تعريفة فوريرا</Text>
              <Text style={styles.fareInfoValue}>١٥ جنيه فتح + ٥ جنيه / كم</Text>
              <Text style={styles.fareInfoNote}>حد أدنى ٢٠ جنيه · نفس السعر للأفراد والطرود</Text>
            </View>
            <Pressable onPress={async () => {
              if (!pickup.trim() || !destination.trim() || !pickupPoint || !destinationPoint) {
                Alert.alert("حدد نقطتي الرحلة", "اختار مكان الاستلام والوجهة من الخريطة أو من اقتراحات البحث.");
                return;
              }
              setQuoteLoading(true);
              try {
                const { data: sessionData } = await supabase.auth.getSession();
                if (!sessionData.session) {
                  Alert.alert("سجل دخولك أولاً", "سجل دخولك قبل حساب سعر الرحلة.");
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
                    ? "خدمة حساب الطريق لا تستجيب حاليًا. حاول مرة أخرى لاحقًا."
                    : reason === "ROUTE_NOT_FOUND"
                      ? "لم نتمكن من إيجاد طريق بين النقطتين. حرّك العلامات إلى أماكن أقرب للطريق."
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
            }} disabled={quoteLoading} style={[styles.primaryButton, quoteLoading && styles.buttonDisabled]}>
              {quoteLoading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>اعرض السعر</Text>}
              {!quoteLoading ? <Text style={styles.buttonArrow}>←</Text> : null}
            </Pressable>
          </View>
          <Text style={styles.locationStatus}>{resolvingAddress ? "جاري تحديد اسم المكان..." : locationMessage}</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#FFFFFF" },
  screen: { flex: 1, backgroundColor: "#E9ECEF" },
  mapCanvas: { ...StyleSheet.absoluteFillObject, overflow: "hidden" },
  webMap: { flex: 1, backgroundColor: "#E9ECEF" },
  topBar: { position: "absolute", top: 10, left: 16, right: 16, flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  profileButton: { width: 46, height: 46, borderRadius: 23, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", elevation: 5, shadowColor: "#000000", shadowOpacity: 0.14, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  profileImage: { width: 42, height: 42, borderRadius: 21 },
  profileInitial: { color: "#111111", fontSize: 19, fontWeight: "900" },
  brandPill: { backgroundColor: "#FFFFFF", paddingHorizontal: 18, paddingVertical: 11, borderRadius: 22, elevation: 5 },
  brandText: { color: "#111111", fontSize: 15, fontWeight: "900", letterSpacing: 2 },
  topIconButton: { width: 46, height: 46, borderRadius: 23, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", elevation: 5 },
  topIconText: { color: "#111111", fontSize: 20, fontWeight: "800" },
  locateButton: { position: "absolute", right: 18, bottom: 390, width: 48, height: 48, borderRadius: 24, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", elevation: 6, shadowColor: "#000000", shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  locateIcon: { color: "#111111", fontSize: 28, fontWeight: "700" },
  bottomSheet: { position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "72%", backgroundColor: "#FFFFFF", borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 9, paddingBottom: 12, elevation: 18, shadowColor: "#000000", shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: -5 } },
  sheetHandle: { width: 38, height: 4, borderRadius: 3, backgroundColor: "#D6D6D6", alignSelf: "center", marginBottom: 14 },
  sheetHeading: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 15 },
  headingCopy: { alignItems: "flex-end" },
  sheetTitle: { color: "#111111", fontSize: 25, fontWeight: "900", textAlign: "right" },
  sheetSubtitle: { color: "#6B6B6B", fontSize: 12, marginTop: 4, textAlign: "right" },
  liveDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#16A36A" },
  serviceRow: { flexDirection: "row-reverse", gap: 10, marginBottom: 12 },
  serviceCard: { flex: 1, minHeight: 66, borderRadius: 13, borderWidth: 1, borderColor: "#E3E3E3", paddingHorizontal: 11, paddingVertical: 9, flexDirection: "row-reverse", alignItems: "center", gap: 9, backgroundColor: "#FFFFFF" },
  serviceCardActive: { borderColor: "#111111", backgroundColor: "#111111" },
  serviceIcon: { color: "#111111", fontSize: 21, fontWeight: "900" },
  serviceCopy: { flex: 1, alignItems: "flex-end" },
  serviceTitle: { color: "#111111", fontSize: 13, fontWeight: "900", textAlign: "right" },
  serviceTextActive: { color: "#FFFFFF" },
  serviceHint: { color: "#777777", fontSize: 10, marginTop: 3, textAlign: "right" },
  serviceHintActive: { color: "#DDDDDD" },
  locationCard: { borderWidth: 1, borderColor: "#E4E4E4", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, flexDirection: "row-reverse", backgroundColor: "#FAFAFA" },
  routeRail: { width: 25, alignItems: "center", justifyContent: "center" },
  pickupDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: "#111111", backgroundColor: "#FFFFFF" },
  routeDash: { height: 23, borderLeftWidth: 1, borderStyle: "dashed", borderColor: "#777777", marginVertical: 2 },
  dropDot: { width: 9, height: 9, backgroundColor: "#111111" },
  locationFields: { flex: 1 },
  locationField: { minHeight: 48, flexDirection: "row-reverse", alignItems: "center", paddingHorizontal: 7, borderRadius: 9 },
  locationFieldFocused: { backgroundColor: "#F0F0F0" },
  fieldLabel: { color: "#6A6A6A", fontSize: 11, width: 28, textAlign: "right" },
  fieldInput: { flex: 1, color: "#111111", fontSize: 13, paddingVertical: 8, textAlign: "right" },
  fieldAction: { color: "#111111", fontSize: 21, width: 24, textAlign: "center" },
  fieldSeparator: { height: 1, backgroundColor: "#E8E8E8", marginHorizontal: 5 },
  searchWrap: { marginTop: 10, position: "relative", zIndex: 20 },
  searchInput: { backgroundColor: "#F3F3F3", borderRadius: 11, paddingHorizontal: 14, paddingVertical: 11, color: "#111111", fontSize: 12, textAlign: "right" },
  searchSpinner: { position: "absolute", left: 12, top: 12 },
  suggestionsBox: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E3E3E3", borderRadius: 10, marginTop: 4, overflow: "hidden", elevation: 8 },
  suggestionRow: { flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#EEEEEE" },
  suggestionPin: { color: "#555555", fontSize: 17 },
  suggestionText: { flex: 1, color: "#222222", fontSize: 11, textAlign: "right" },
  sheetFooter: { flexDirection: "row-reverse", alignItems: "center", gap: 12, marginTop: 12 },
  fareInfo: { flex: 1, alignItems: "flex-end" },
  fareInfoTitle: { color: "#777777", fontSize: 10, fontWeight: "700" },
  fareInfoValue: { color: "#111111", fontSize: 13, fontWeight: "900", marginTop: 4 },
  fareInfoNote: { color: "#777777", fontSize: 9, marginTop: 3, textAlign: "right" },
  primaryButton: { minWidth: 118, minHeight: 48, paddingHorizontal: 16, borderRadius: 10, backgroundColor: "#111111", flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 7 },
  buttonDisabled: { opacity: 0.65 },
  primaryButtonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" },
  buttonArrow: { color: "#FFFFFF", fontSize: 17 },
  locationStatus: { color: "#777777", fontSize: 9, textAlign: "right", marginTop: 8 }
});
