// Нижні шторки. SheetModal — спільна рамка: затемнення (тап — закрити), «ручка» зверху і свайп вниз, щоб закрити.
// Sheet — шторка фільтрів на її основі: «Cancel · Заголовок · Reset», вміст і кнопка внизу.
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Animated, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "./i18n";
import { Button, colors, fonts, styles } from "./ui";

const native = Platform.OS !== "web";

/**
 * Свайп вниз, щоб закрити. Повертає обробники для зони, за яку тягнемо, і зсув для панелі.
 * Тягнемо далі ніж на 90 px або різко — шторка доїжджає вниз і закривається; інакше пружинить назад.
 */
export function useSwipeDown(visible: boolean, onClose: () => void) {
  const y = useRef(new Animated.Value(0)).current;
  const close = useRef(onClose);
  const lastMove = useRef(0);
  close.current = onClose;

  useEffect(() => {
    if (visible) y.setValue(0);
  }, [visible, y]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => {
          lastMove.current = Date.now();
          y.setValue(Math.max(0, g.dy));
        },
        onPanResponderRelease: (_, g) => {
          const flick = Date.now() - lastMove.current < 100 && g.vy > 0.6 && g.dy > 20;
          if (g.dy > 90 || flick) {
            Animated.timing(y, { toValue: 900, duration: 180, useNativeDriver: native }).start(() => close.current());
          } else {
            Animated.spring(y, { toValue: 0, useNativeDriver: native, bounciness: 4 }).start();
          }
        },
        onPanResponderTerminate: () => Animated.spring(y, { toValue: 0, useNativeDriver: native }).start(),
      }),
    [y],
  );

  return { panHandlers: pan.panHandlers, style: { transform: [{ translateY: y }] } };
}

/** «Ручка» шторки — сіра смужка зверху. */
export function SheetHandle() {
  return (
    <View style={{ alignItems: "center", paddingTop: 8, paddingBottom: 2 }}>
      <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border }} />
    </View>
  );
}

/**
 * Рамка нижньої шторки. Тягнути можна за ручку й `header`; з `dragAnywhere` — за всю панель
 * (коли всередині немає прокрутки). Тап по затемненню теж закриває.
 */
export function SheetModal({
  visible,
  onClose,
  header,
  children,
  dragAnywhere,
  style,
}: {
  visible: boolean;
  onClose: () => void;
  header?: ReactNode;
  children: ReactNode;
  dragAnywhere?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  const swipe = useSwipeDown(visible, onClose);
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      {/* KeyboardAvoidingView: на iOS клавіатура піднімає шторку, а не перекриває поле вводу. */}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: "flex-end" }}>
        <Pressable onPress={onClose} accessibilityLabel={t("Close")} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
        <Animated.View
          {...(dragAnywhere ? swipe.panHandlers : {})}
          style={[
            {
              backgroundColor: colors.bg,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              maxHeight: "88%",
              paddingBottom: insets.bottom + 12,
              width: "100%",
              maxWidth: 640,
              alignSelf: "center",
            },
            style,
            swipe.style,
          ]}
        >
          <View {...(dragAnywhere ? {} : swipe.panHandlers)}>
            <SheetHandle />
            {header}
          </View>
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Sheet({
  visible,
  title,
  onClose,
  onReset,
  canReset,
  applyTitle,
  onApply,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  onReset?: () => void;
  canReset?: boolean;
  applyTitle?: string;
  onApply: () => void;
  children: ReactNode;
}) {
  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      header={
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 }}>
          <Button title={t("Cancel")} variant="secondary" small onPress={onClose} />
          <Text style={[styles.h3, { flexShrink: 1, textAlign: "center" }]} numberOfLines={1}>
            {title}
          </Text>
          <Text
            onPress={() => canReset && onReset?.()}
            style={{ fontFamily: fonts.extrabold, color: canReset ? colors.goldDark : colors.faint, fontSize: 15, width: 70, textAlign: "right" }}
          >
            {onReset ? t("Reset") : ""}
          </Text>
        </View>
      }
    >
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 12 }}>{children}</ScrollView>
      <View style={{ paddingHorizontal: 16 }}>
        <Button
          title={applyTitle ?? t("Show results")}
          onPress={() => {
            onApply();
            onClose();
          }}
        />
      </View>
    </SheetModal>
  );
}
