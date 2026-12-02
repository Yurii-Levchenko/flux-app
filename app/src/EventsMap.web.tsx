// Карта івентів у вебверсії: та сама сторінка Leaflet, але в iframe.
import { createElement, useEffect, useRef } from "react";
import { View } from "react-native";

import { t } from "./i18n";
import { handleMapMessage, useMapHtml, type EventsMapProps } from "./mapHtml";
import { colors } from "./ui";

export type { EventsMapProps } from "./mapHtml";

export function EventsMap(p: EventsMapProps) {
  const html = useMapHtml(p);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const props = useRef(p);
  props.current = p;

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const raw = (e.data as { mintbinderMap?: string } | null)?.mintbinderMap;
      if (typeof raw === "string") handleMapMessage(raw, props.current);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <View style={[{ borderRadius: 20, overflow: "hidden", backgroundColor: colors.surfaceAlt }, p.style]}>
      {createElement("iframe", {
        ref: frame,
        srcDoc: html,
        title: t("Events map"),
        style: { border: 0, width: "100%", height: "100%", display: "block" },
      })}
    </View>
  );
}
