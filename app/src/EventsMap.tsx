// Карта івентів на телефоні: Leaflet у WebView. Вебверсія — EventsMap.web.tsx.
import { View } from "react-native";
import { WebView } from "react-native-webview";

import { handleMapMessage, useMapHtml, type EventsMapProps } from "./mapHtml";
import { colors } from "./ui";

export type { EventsMapProps } from "./mapHtml";

export function EventsMap(p: EventsMapProps) {
  const html = useMapHtml(p);
  return (
    <View style={[{ borderRadius: 20, overflow: "hidden", backgroundColor: colors.surfaceAlt }, p.style]}>
      <WebView
        originWhitelist={["*"]}
        source={{ html }}
        onMessage={(e) => handleMapMessage(e.nativeEvent.data, p)}
        style={{ flex: 1, backgroundColor: "transparent" }}
        scrollEnabled={false}
        setSupportMultipleWindows={false}
      />
    </View>
  );
}
