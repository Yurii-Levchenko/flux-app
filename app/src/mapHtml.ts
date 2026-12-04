// HTML-сторінка з картою Leaflet (тайли Esri Light/Dark Gray Canvas на даних OpenStreetMap). Без API-ключів.
import { useMemo } from "react";
import type { StyleProp, ViewStyle } from "react-native";

import { t } from "./i18n";
import { isDark } from "./ui";

// На телефоні вантажиться у WebView, у вебверсії — в iframe. Події (тап по мітці, вибір точки) йдуть через postMessage.

export type MapPin = { id: number; lat: number; lng: number; color: string; title: string; subtitle?: string };

export type MapOptions = {
  pins: MapPin[];
  dark: boolean;
  /** Якщо мітки немає — показати цю точку. */
  center?: { lat: number; lng: number };
  zoom?: number;
  /** Режим вибору точки: тап по карті ставить мітку і повідомляє координати. */
  pick?: { lat: number; lng: number } | null;
  interactive?: boolean;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

export function mapHtml(o: MapOptions): string {
  const tiles = o.dark ? "Dark" : "Light";
  const bg = o.dark ? "#0C1424" : "#F3EEE2";
  const pins = o.pins.map((p) => ({ ...p, title: esc(p.title), subtitle: p.subtitle ? esc(p.subtitle) : "" }));
  const data = JSON.stringify({
    pins,
    center: o.center ?? null,
    zoom: o.zoom ?? 12,
    pickMode: o.pick !== undefined,
    pick: o.pick ?? null,
    interactive: o.interactive !== false,
    // Підказки кнопок масштабу (Leaflet показує їх англійською, якщо не передати свої).
    zoomInTitle: t("Zoom in"),
    zoomOutTitle: t("Zoom out"),
  });
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
html,body,#map{margin:0;height:100%;background:${bg};font-family:-apple-system,system-ui,sans-serif}
.pin{width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)}
.pin.sel{width:38px;height:38px;border-width:4px}
.cluster{min-width:30px;height:30px;padding:0 6px;border-radius:15px;background:#1B4284;color:#fff;font-weight:800;font-size:13px;display:flex;align-items:center;justify-content:center;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)}
.leaflet-control-attribution{font-size:9px}
</style></head><body><div id="map"></div><script>
var D=${data};
function send(m){var s=JSON.stringify(m);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(s);else window.parent.postMessage({mintbinderMap:s},"*");}
var map=L.map("map",{zoomControl:false,attributionControl:true,dragging:D.interactive,scrollWheelZoom:D.interactive,touchZoom:D.interactive,doubleClickZoom:D.interactive,maxBounds:[[-85,-1e4],[85,1e4]],maxBoundsViscosity:1});
var ESRI="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${tiles}_Gray_";
L.tileLayer(ESRI+"Base/MapServer/tile/{z}/{y}/{x}",{maxZoom:16,attribution:"Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors"}).addTo(map);
L.tileLayer(ESRI+"Reference/MapServer/tile/{z}/{y}/{x}",{maxZoom:16}).addTo(map);
if(D.interactive)L.control.zoom({position:"bottomright",zoomInTitle:D.zoomInTitle,zoomOutTitle:D.zoomOutTitle}).addTo(map);
var markers={},selected=null;
function icon(p,sel){return L.divIcon({className:"",html:'<div class="pin'+(sel?' sel':'')+'" style="background:'+p.color+'"></div>',iconSize:sel?[38,38]:[30,30],iconAnchor:sel?[19,38]:[15,30]});}
D.pins.forEach(function(p){
  var m=L.marker([p.lat,p.lng],{icon:icon(p,false),title:p.title}).addTo(map);
  m.on("click",function(){if(selected&&markers[selected])markers[selected].m.setIcon(icon(markers[selected].p,false));selected=p.id;m.setIcon(icon(p,true));send({type:"pin",id:p.id});});
  markers[p.id]={m:m,p:p};
});
map.on("click",function(e){
  if(D.pickMode){setPick(e.latlng.lat,e.latlng.lng);send({type:"pick",lat:e.latlng.lat,lng:e.latlng.lng});return;}
  if(selected&&markers[selected]){markers[selected].m.setIcon(icon(markers[selected].p,false));selected=null;send({type:"clear"});}
});
var pickMarker=null;
function setPick(lat,lng){var p={color:"#C9952B"};if(pickMarker)pickMarker.setLatLng([lat,lng]);else pickMarker=L.marker([lat,lng],{icon:icon(p,true),draggable:true}).addTo(map).on("dragend",function(ev){var ll=ev.target.getLatLng();send({type:"pick",lat:ll.lat,lng:ll.lng});});}
if(D.pick){setPick(D.pick.lat,D.pick.lng);map.setView([D.pick.lat,D.pick.lng],D.zoom>13?D.zoom:15);}
else if(D.pins.length>1){map.fitBounds(L.latLngBounds(D.pins.map(function(p){return[p.lat,p.lng]})),{padding:[40,40],maxZoom:13});}
else if(D.pins.length===1){map.setView([D.pins[0].lat,D.pins[0].lng],D.zoom||14);}
else if(D.center){map.setView([D.center.lat,D.center.lng],D.zoom);}
else{map.setView([50.5,15],4);}
</script></body></html>`;
}

export type EventsMapProps = {
  pins: MapPin[];
  center?: { lat: number; lng: number };
  zoom?: number;
  /** Вмикає режим вибору точки (undefined — вимкнено, null — ще не вибрано). Зміна значення перебудовує карту. */
  pick?: { lat: number; lng: number } | null;
  interactive?: boolean;
  onPinPress?: (id: number) => void;
  onClear?: () => void;
  onPick?: (lat: number, lng: number) => void;
  style?: StyleProp<ViewStyle>;
};

export type MapMessage = { type: "pin"; id: number } | { type: "pick"; lat: number; lng: number } | { type: "clear" };

export function handleMapMessage(raw: string, p: EventsMapProps) {
  try {
    const m = JSON.parse(raw) as MapMessage;
    if (m.type === "pin") p.onPinPress?.(m.id);
    if (m.type === "clear") p.onClear?.();
    if (m.type === "pick") p.onPick?.(m.lat, m.lng);
  } catch {
    // чуже повідомлення — ігноруємо
  }
}

export function useMapHtml(p: EventsMapProps): string {
  const key = JSON.stringify([p.pins, p.center, p.zoom, p.pick, p.interactive, isDark]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => mapHtml({ pins: p.pins, dark: isDark, center: p.center, zoom: p.zoom, pick: p.pick, interactive: p.interactive }), [key]);
}

