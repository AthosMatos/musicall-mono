/**
 * A drag-to-reorder list with fixed-height rows, driven by
 * react-native-gesture-handler + reanimated on the UI thread.
 *
 * The drag starts only on the handle, so the rest of the row stays tappable
 * and the parent ScrollView keeps scrolling. While a row moves, the others
 * spring into their new slots; the new order is reported once, on drop.
 */
import { colors } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  Easing,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

// Rows glide into place with no overshoot: a short ease-out, not a spring.
const SLIDE = { duration: 180, easing: Easing.out(Easing.cubic) };

type Positions = Record<string, number>;

export function SortableList<T extends { id: string }>({
  items,
  rowHeight,
  gap = 8,
  renderRow,
  onReorder,
  onDragChange,
  rowStyle,
}: {
  rowStyle?: StyleProp<ViewStyle>;
  items: T[];
  rowHeight: number;
  gap?: number;
  renderRow: (item: T, index: number) => ReactNode;
  onReorder: (ids: string[]) => void;
  onDragChange?: (dragging: boolean) => void;
}) {
  const step = rowHeight + gap;
  const orderKey = items.map((i) => i.id).join("|");
  const positions = useSharedValue<Positions>({});

  // Re-seed the slots whenever the stored order (or the set of rows) changes.
  useMemo(() => {
    const next: Positions = {};
    items.forEach((item, index) => (next[item.id] = index));
    positions.value = next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderKey]);

  function handleDrop(final: Positions) {
    const ids = Object.keys(final).sort((a, b) => final[a] - final[b]);
    if (ids.join("|") !== orderKey) onReorder(ids);
  }

  return (
    <View style={{ height: Math.max(0, items.length * step - gap) }}>
      {items.map((item, index) => (
        <SortableRow
          key={item.id}
          id={item.id}
          count={items.length}
          step={step}
          rowHeight={rowHeight}
          initialIndex={index}
          positions={positions}
          onDrop={handleDrop}
          onDragChange={onDragChange}
          rowStyle={rowStyle}
        >
          {renderRow(item, index)}
        </SortableRow>
      ))}
    </View>
  );
}

function SortableRow({
  id,
  count,
  step,
  rowHeight,
  initialIndex,
  positions,
  onDrop,
  onDragChange,
  rowStyle,
  children,
}: {
  rowStyle?: StyleProp<ViewStyle>;
  id: string;
  count: number;
  step: number;
  rowHeight: number;
  initialIndex: number;
  positions: SharedValue<Positions>;
  onDrop: (final: Positions) => void;
  onDragChange?: (dragging: boolean) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const top = useSharedValue(initialIndex * step);
  const startTop = useSharedValue(0);
  const active = useSharedValue(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    onDragChange?.(dragging);
  }, [dragging, onDragChange]);

  useAnimatedReaction(
    () => positions.value[id],
    (current, previous) => {
      if (current === undefined || current === previous || active.value) return;
      top.value = withTiming(current * step, SLIDE);
    }
  );

  const pan = Gesture.Pan()
    .minDistance(0)
    .onStart(() => {
      active.value = true;
      startTop.value = top.value;
      scheduleOnRN(setDragging, true);
    })
    .onUpdate((e) => {
      const maxTop = (count - 1) * step;
      top.value = Math.max(-step * 0.3, Math.min(maxTop + step * 0.3, startTop.value + e.translationY));
      const to = Math.max(0, Math.min(count - 1, Math.round(top.value / step)));
      const from = positions.value[id];
      if (to === from) return;
      const next: Positions = {};
      for (const key in positions.value) {
        const p = positions.value[key];
        if (key === id) next[key] = to;
        else if (from < to && p > from && p <= to) next[key] = p - 1;
        else if (from > to && p < from && p >= to) next[key] = p + 1;
        else next[key] = p;
      }
      positions.value = next;
    })
    .onFinalize(() => {
      if (!active.value) return;
      active.value = false;
      top.value = withTiming(positions.value[id] * step, SLIDE);
      scheduleOnRN(setDragging, false);
      scheduleOnRN(onDrop, positions.value);
    });

  const style = useAnimatedStyle(() => ({
    position: "absolute",
    left: 0,
    right: 0,
    height: rowHeight,
    zIndex: active.value ? 10 : 0,
    transform: [{ translateY: top.value }, { scale: withTiming(active.value ? 1.02 : 1, { duration: 120 }) }],
    shadowColor: "#000",
    shadowOpacity: withTiming(active.value ? 0.35 : 0, { duration: 120 }),
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: active.value ? 8 : 0,
  }));

  return (
    <Animated.View style={style}>
      <View style={[{ flex: 1, flexDirection: "row", alignItems: "center" }, rowStyle]}>
        <View style={{ flex: 1, height: "100%" }}>{children}</View>
        <GestureDetector gesture={pan}>
          <View
            hitSlop={8}
            accessibilityLabel={t("app.sortable.dragHandle")}
            style={{ width: 44, height: "100%", alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name="reorder-two" size={22} color={dragging ? colors.accent : colors.meta2} />
          </View>
        </GestureDetector>
      </View>
    </Animated.View>
  );
}
