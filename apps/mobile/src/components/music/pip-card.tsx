/**
 * Picture-in-picture card: floats over the screen, drags anywhere by its
 * grip, minimises to a pill on the right edge and comes back on tap.
 * Used for the always-visible tab preview while building a tab.
 */
import { colors, fonts } from "@/theme";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { MOTION } from "@/theme/motion";

export function PipCard({
  title,
  pillLabel = "TAB",
  bottom = 22,
  onExpand,
  children,
}: {
  title: string;
  pillLabel?: string;
  bottom?: number;
  onExpand?: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [minimized, setMinimized] = useState(false);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const sx = useSharedValue(0);
  const sy = useSharedValue(0);

  const drag = Gesture.Pan()
    .onStart(() => {
      sx.value = x.value;
      sy.value = y.value;
    })
    .onUpdate((e) => {
      x.value = sx.value + e.translationX;
      y.value = sy.value + e.translationY;
    })
    .onEnd(() => {
      // Settle back horizontally so the card never hangs off-screen.
      x.value = withTiming(0, MOTION.base);
    });

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));

  if (minimized) {
    return (
      <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} style={{ position: "absolute", right: 0, bottom: bottom + 100 }}>
        <Pressable
          onPress={() => setMinimized(false)}
          accessibilityLabel={t("chordTools.pip.show")}
          style={{
            height: 48,
            paddingLeft: 16,
            paddingRight: 14,
            borderTopLeftRadius: 24,
            borderBottomLeftRadius: 24,
            borderWidth: 1,
            borderRightWidth: 0,
            borderColor: colors.borderDrag,
            backgroundColor: "#241e16",
            justifyContent: "center",
          }}
        >
          <Text style={{ fontFamily: fonts.mono, fontSize: 13, color: "#f2c06c" }}>◂ {pillLabel}</Text>
        </Pressable>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(120)}
      style={[
        {
          position: "absolute",
          left: 12,
          right: 12,
          bottom,
          backgroundColor: "#241e16",
          borderWidth: 1,
          borderColor: colors.borderDrag,
          borderRadius: 16,
          paddingHorizontal: 12,
          paddingTop: 8,
          paddingBottom: 12,
          shadowColor: "#000",
          shadowOpacity: 0.5,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 10 },
          elevation: 12,
        },
        style,
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 6 }}>
        <GestureDetector gesture={drag}>
          <View hitSlop={10} style={{ paddingVertical: 8, paddingRight: 6 }}>
            <View style={{ width: 28, height: 4, borderRadius: 2, backgroundColor: "#4a4036" }} />
          </View>
        </GestureDetector>
        <Text style={{ flex: 1, fontFamily: fonts.mono, fontSize: 11, color: colors.meta, letterSpacing: 1 }} numberOfLines={1}>
          {title.toUpperCase()}
        </Text>
        {onExpand && (
          <Pressable onPress={onExpand} accessibilityLabel={t("chordTools.pip.fullscreen")} style={pipButton}>
            <Text style={{ color: colors.ink3 }}>⤢</Text>
          </Pressable>
        )}
        <Pressable onPress={() => setMinimized(true)} accessibilityLabel={t("chordTools.pip.minimize")} style={pipButton}>
          <Text style={{ color: colors.ink3 }}>–</Text>
        </Pressable>
      </View>
      {children}
    </Animated.View>
  );
}

const pipButton = {
  width: 34,
  height: 34,
  borderRadius: 8,
  borderWidth: 1,
  borderColor: colors.borderStrong,
  alignItems: "center" as const,
  justifyContent: "center" as const,
};
