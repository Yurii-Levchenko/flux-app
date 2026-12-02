// Свайпи між екранами.
// • На головних вкладках (Головна · Колекція · Сети · Події) — свайп вліво/вправо перемикає на сусідню вкладку.
// • На вкладених екранах (картка, сет, івент, пошук, налаштування…) — свайп від лівого краю повертає назад.
//   На iOS-застосунку це вже робить нативний стек, тож там свій жест не вмикаємо.
// Поки тягнеш — збоку виїжджає кружечок зі стрілкою; відпустив раніше — нічого не станеться.
import { Ionicons } from "@expo/vector-icons";
import { router, usePathname, useSegments } from "expo-router";
import { useMemo, useRef, type ReactNode } from "react";
import { Animated, PanResponder, Platform, View, type GestureResponderEvent, type PanResponderGestureState } from "react-native";

import { colors, styles } from "./ui";

const TABS = ["/", "/collection", "/sets", "/events"];
const EDGE = 28; // ширина зони біля лівого краю для «назад», px
const TRIGGER = 80; // скільки протягнути, щоб спрацювало, px
const native = Platform.OS !== "web";
const nativeBack = Platform.OS === "ios";

type Mode = { kind: "tab"; index: number } | { kind: "back" } | null;

/** У вебі: жест почався всередині горизонтальної прокрутки (стрічки чипів, міст) чи поля вводу — не заважаємо їм. */
function startsInScroller(e: GestureResponderEvent): boolean {
  if (Platform.OS !== "web") return false;
  let el = ((e.nativeEvent as unknown as { target?: unknown }).target ?? (e as unknown as { target?: unknown }).target) as HTMLElement | null;
  while (el && el.nodeType === 1 && el !== document.body) {
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return true;
    const ox = getComputedStyle(el).overflowX;
    if ((ox === "auto" || ox === "scroll") && el.scrollWidth > el.clientWidth + 2) return true;
    el = el.parentElement;
  }
  return false;
}

const horizontal = (g: PanResponderGestureState) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > 2.2 * Math.abs(g.dy);
// Де почався жест. g.x0 PanResponder заповнює лише після захоплення, а тут ми ще вирішуємо, чи захоплювати.
const fromEdge = (g: PanResponderGestureState) => g.moveX - g.dx <= EDGE;

export function SwipeNav({ children }: { children: ReactNode }) {
  const segments = useSegments() as string[];
  const pathname = usePathname();
  const where = useRef({ segments, pathname });
  where.current = { segments, pathname };

  const left = useRef(new Animated.Value(0)).current;
  const right = useRef(new Animated.Value(0)).current;
  const mode = useRef<Mode>(null);
  const lastMove = useRef(0); // коли палець востаннє рухався: швидкість рахуємо, лише якщо відпустили одразу

  const pan = useMemo(() => {
    /** Що зробить жест на поточному екрані. */
    const modeFor = (e: GestureResponderEvent, g: PanResponderGestureState): Mode => {
      const { segments: segs, pathname: path } = where.current;
      if (segs[0] === "onboarding" || !horizontal(g)) return null;
      const tab = segs[0] === "(tabs)" ? TABS.indexOf(path) : -1;
      if (tab >= 0) {
        if (startsInScroller(e)) return null;
        const next = tab + (g.dx < 0 ? 1 : -1);
        return next >= 0 && next < TABS.length ? { kind: "tab", index: next } : null;
      }
      if (nativeBack) return null;
      return fromEdge(g) && g.dx > 0 ? { kind: "back" } : null;
    };
    const claim = (e: GestureResponderEvent, g: PanResponderGestureState) => {
      mode.current = modeFor(e, g);
      return mode.current !== null;
    };
    const reset = () => {
      Animated.timing(left, { toValue: 0, duration: 160, useNativeDriver: native }).start();
      Animated.timing(right, { toValue: 0, duration: 160, useNativeDriver: native }).start();
      mode.current = null;
    };
    return PanResponder.create({
      // Край екрана — у фазі capture (раніше за кнопки й списки); перемикання вкладок — у звичайній фазі,
      // щоб горизонтальні стрічки на телефоні прокручувались самі. У вебі стрічки відсіює startsInScroller.
      onMoveShouldSetPanResponderCapture: (e, g) => (native ? fromEdge(g) && claim(e, g) : claim(e, g)),
      onMoveShouldSetPanResponder: (e, g) => claim(e, g),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        lastMove.current = Date.now();
        const p = Math.min(1, Math.abs(g.dx) / TRIGGER);
        (g.dx > 0 ? left : right).setValue(p);
        (g.dx > 0 ? right : left).setValue(0);
      },
      onPanResponderRelease: (_, g) => {
        const m = mode.current;
        const flick = Date.now() - lastMove.current < 100 && Math.abs(g.vx) > 0.5 && Math.abs(g.dx) > 30;
        const far = Math.abs(g.dx) >= TRIGGER || flick;
        if (m && far) {
          if (m.kind === "back") {
            if (g.dx > 0) {
              if (router.canGoBack()) router.back();
              else router.navigate("/");
            }
          } else if ((g.dx < 0) === (m.index > TABS.indexOf(where.current.pathname))) {
            router.navigate(TABS[m.index] as never);
          }
        }
        reset();
      },
      onPanResponderTerminate: reset,
    });
  }, [left, right]);

  const hint = (v: Animated.Value, side: "left" | "right") => (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.shadow,
        {
          position: "absolute",
          top: "45%",
          [side]: 0,
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: colors.surface,
          alignItems: "center",
          justifyContent: "center",
          opacity: v,
          transform: [
            { translateX: v.interpolate({ inputRange: [0, 1], outputRange: side === "left" ? [-44, 14] : [44, -14] }) },
            { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
          ],
        },
      ]}
    >
      <Ionicons name={side === "left" ? "chevron-back" : "chevron-forward"} size={22} color={colors.navy} />
    </Animated.View>
  );

  return (
    <View style={{ flex: 1 }} {...pan.panHandlers}>
      {children}
      {/* Підказки ховаються за краями — обрізаємо їх в окремому шарі, щоб екран не ставав ширшим
          (інакше у вебі браузер може прокрутити весь застосунок убік). */}
      <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden" }}>
        {hint(left, "left")}
        {hint(right, "right")}
      </View>
    </View>
  );
}
