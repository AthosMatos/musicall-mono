/**
 * The back arrow of an inner screen, first in its title row. Pulled left so the
 * arrow, not its touch area, lines up with the content below.
 */
import { colors } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, type StyleProp, type ViewStyle } from "react-native";

export function BackButton({ style }: { style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  return (
    <Pressable
      onPress={() => (router.canGoBack() ? router.back() : router.replace("/home"))}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={t("app.header.back")}
      style={[{ width: 34, height: 36, marginLeft: -8, alignItems: "center", justifyContent: "center" }, style]}
    >
      <Ionicons name="chevron-back" size={24} color={colors.ink2} />
    </Pressable>
  );
}
