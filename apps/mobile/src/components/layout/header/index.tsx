import { AppIcon } from "@/components/icon";
import { useProfile } from "@/db";
import { colors, fonts } from "@/theme";
import { inPrimaryPageAtom } from "@root/src/atoms/pages";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { router } from "expo-router";
import { useAtomValue } from "jotai";
import { ChevronLeft } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeInLeft, FadeOutLeft, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Height of the bar itself, below the status-bar inset. */
export const HEADER_BAR_HEIGHT = 52;

/**
 * The one persistent header: app logo on the far left, the user's photo on
 * the far right (opens the profile). On inner screens a back arrow slides in
 * before the logo. Screens below it must not add their own top inset.
 */
export default function Header() {
  const { t } = useTranslation();
  const isInPrimaryPage = useAtomValue(inPrimaryPageAtom);
  const { top } = useSafeAreaInsets();
  const profile = useProfile();
  const initial = profile?.name?.trim().charAt(0).toUpperCase() ?? "";

  return (
    <View
      style={{
        paddingTop: top,
        backgroundColor: colors.bg,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      }}
    >
      <View
        style={{
          height: HEADER_BAR_HEIGHT,
          flexDirection: "row",
          alignItems: "center",
          paddingLeft: 8,
          paddingRight: 14,
        }}
      >
        {!isInPrimaryPage && (
          <Animated.View entering={FadeInLeft.duration(180)} exiting={FadeOutLeft.duration(140)}>
            <Pressable
              onPress={() => router.back()}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={t("app.header.back")}
              style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
            >
              <ChevronLeft size={24} color={colors.ink2} />
            </Pressable>
          </Animated.View>
        )}
        <Animated.View layout={LinearTransition.duration(180)} style={{ paddingLeft: isInPrimaryPage ? 8 : 0 }}>
          <AppIcon stroke={colors.accent} size={38} />
        </Animated.View>
        <View style={{ flex: 1 }} />
        <Pressable
          onPress={() => router.push("/profile")}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t("profile.title")}
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: colors.borderChip,
            backgroundColor: colors.accentDeep,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {profile?.avatarUri ? (
            <Image source={{ uri: profile.avatarUri }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
          ) : (
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.ink }}>{initial}</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}
