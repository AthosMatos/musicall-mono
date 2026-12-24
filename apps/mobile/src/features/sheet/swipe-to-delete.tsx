/**
 * Slides a sheet section to the left to uncover Delete: a short slide leaves the
 * button open to tap, past half the width it deletes on release. The red panel
 * only fills the space the section leaves, since section cards are see-through.
 */
import { fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { type ReactNode, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const OPEN = 88;
const GAP = 6;
const SLIDE = { duration: 180 };

export function SwipeToDelete({
  open,
  enabled,
  label,
  onOpenChange,
  onDelete,
  children,
}: {
  /** Delete is uncovered (one section at a time, so the sheet owns this). */
  open: boolean;
  enabled: boolean;
  /** Read by screen readers on the Delete button. */
  label: string;
  onOpenChange: (open: boolean) => void;
  /** Called once the section has slid away and closed up. */
  onDelete: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const x = useSharedValue(0);
  const startX = useSharedValue(0);
  const width = useSharedValue(0);
  const height = useSharedValue(0);
  /** 0 while in place, 1 once closed up after deleting. */
  const gone = useSharedValue(0);
  const removing = useSharedValue(false);

  useEffect(() => {
    if (!removing.value) x.value = withTiming(open ? -OPEN : 0, SLIDE);
  }, [open, x, removing]);

  function remove() {
    "worklet";
    if (removing.value) return;
    removing.value = true;
    x.value = withTiming(-width.value - 24, SLIDE);
    gone.value = withTiming(1, { duration: 220 }, (finished) => {
      if (finished) scheduleOnRN(onDelete);
    });
  }

  const pan = Gesture.Pan()
    .enabled(enabled)
    // Sideways only: up and down stays with the scroll, a hold with the words.
    .activeOffsetX([-14, 14])
    .failOffsetY([-12, 12])
    .onStart(() => {
      startX.value = x.value;
    })
    .onUpdate((e) => {
      if (!removing.value) x.value = Math.min(0, startX.value + e.translationX);
    })
    .onEnd((e, success) => {
      if (removing.value) return;
      if (success && x.value < -width.value / 2) {
        remove();
        return;
      }
      const stayOpen = success && x.value < -OPEN / 2;
      x.value = withTiming(stayOpen ? -OPEN : 0, SLIDE);
      scheduleOnRN(onOpenChange, stayOpen);
    });

  const rowStyle = useAnimatedStyle(() => (gone.value > 0 ? { height: height.value * (1 - gone.value), opacity: 1 - gone.value, overflow: "hidden" as const } : {}));
  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const panelStyle = useAnimatedStyle(() => ({ opacity: x.value < -GAP ? 1 : 0, transform: [{ translateX: width.value + x.value + GAP }] }));

  return (
    <Animated.View style={rowStyle}>
      <View
        pointerEvents={open ? "box-none" : "none"}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? "auto" : "no-hide-descendants"}
        style={[StyleSheet.absoluteFill, { overflow: "hidden", borderRadius: 12 }]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "#b3402f", borderRadius: 12 }, panelStyle]}>
          <Pressable
            onPress={() => remove()}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={{ width: OPEN - GAP, height: "100%", alignItems: "center", justifyContent: "center", gap: 4 }}
          >
            <Ionicons name="trash-outline" size={18} color="#fff" />
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 12, color: "#fff" }}>{t("common.delete")}</Text>
          </Pressable>
        </Animated.View>
      </View>
      <GestureDetector gesture={pan}>
        <Animated.View
          onLayout={(e) => {
            width.value = e.nativeEvent.layout.width;
            if (!removing.value) height.value = e.nativeEvent.layout.height;
          }}
          style={cardStyle}
        >
          {children}
          {/* While open, a tap on the section closes it instead of reaching its words. */}
          {open && <Pressable onPress={() => onOpenChange(false)} accessibilityLabel={t("common.close")} style={StyleSheet.absoluteFill} />}
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}
