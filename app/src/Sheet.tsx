// Нижня шторка для фільтрів: «Cancel · Заголовок · Reset», вміст і кнопка внизу.
import type { ReactNode } from "react";
import { Modal, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "./i18n";
import { Button, colors, fonts, styles } from "./ui";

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
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: "flex-end" }}>
        <View
          style={{
            backgroundColor: colors.bg,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            maxHeight: "88%",
            paddingBottom: insets.bottom + 12,
            width: "100%",
            maxWidth: 640,
            alignSelf: "center",
          }}
        >
          <View style={{ alignItems: "center", paddingTop: 8 }}>
            <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border }} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 }}>
            <Button title={t("Cancel")} variant="secondary" small onPress={onClose} />
            <Text style={[styles.h3, { flexShrink: 1, textAlign: "center" }]} numberOfLines={1}>{title}</Text>
            <Text
              onPress={() => canReset && onReset?.()}
              style={{ fontFamily: fonts.extrabold, color: canReset ? colors.goldDark : colors.faint, fontSize: 15, width: 70, textAlign: "right" }}
            >
              {onReset ? t("Reset") : ""}
            </Text>
          </View>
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
        </View>
      </View>
    </Modal>
  );
}
