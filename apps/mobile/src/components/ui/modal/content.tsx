/**
 * The app's bottom sheet: attached to the bottom edge, with the chord picker's
 * spacing (handle, title row with ✕, 16 side padding, 12 between blocks) and
 * the neon accent border and inner glow.
 */
import { useModalKeyboard } from "@/hooks/useModalKeyboard";
import { colors, fonts } from "@/theme";
import { EASE_OUT, MOTION } from "@/theme/motion";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useEffect, useRef } from "react";
import { Dimensions, type DimensionValue, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { AppModalProps } from "./types";

export const AppModalContent = (props: AppModalProps) => {
	const {
		visible,
		onClose,
		title,
		children,
		footer,
		contentStyle,
		footerStyle,
		subtitle,
		rightComponent,
		height = Dimensions.get("window").height * 0.9,
		icon,
		scrollEnabled,
		useScrollView = true,
		header,
		headerStyle,
		style,
		onScrollPercent,
	} = props;
	const { t } = useTranslation();
	const insets = useSafeAreaInsets();
	const containerBottom = useSharedValue<DimensionValue>("-100%");
	// Inside a native Modal the keyboard would cover the sheet. It rises above
	// the keyboard and gets shorter, so a tall sheet never pushes its top (often
	// the field being edited) off the screen.
	const keyboard = useModalKeyboard(visible);
	const { overlap, windowHeight } = keyboard;

	const containerAnimatedStyle = useAnimatedStyle(() => {
		// The bottom padding clears the home indicator / navigation bar, which the
		// keyboard covers once it is up.
		const paddingBottom = 16 + Math.max(0, insets.bottom - overlap.value);
		const room = windowHeight.value - overlap.value - insets.top - 12;
		return {
			bottom: containerBottom.value,
			transform: [{ translateY: -overlap.value }],
			paddingBottom,
			maxHeight: windowHeight.value > 0 ? Math.min(height, room) : height,
		};
	}, [containerBottom, overlap, windowHeight, insets.top, insets.bottom, height]);

	useEffect(() => {
		containerBottom.value = withTiming(visible ? "0%" : "-100%", { duration: 240, easing: EASE_OUT });
	}, [visible, containerBottom]);

	// Once the sheet has settled above the keyboard, scroll the focused field
	// into view.
	const scrollRef = useRef<ScrollView>(null);
	const innerRef = useRef<View>(null);
	const scrollY = useRef(0);
	const viewportH = useRef(0);
	useEffect(() => {
		if (!keyboard.open || !useScrollView) return;
		const timer = setTimeout(() => {
			const input = TextInput.State.currentlyFocusedInput();
			const inner = innerRef.current;
			if (!input || !inner) return;
			input.measureLayout(
				inner,
				(_x, y, _w, h) => {
					const top = y - 12;
					const bottom = y + h + 12;
					if (top < scrollY.current) {
						scrollRef.current?.scrollTo({ y: Math.max(0, top), animated: true });
					} else if (bottom > scrollY.current + viewportH.current) {
						scrollRef.current?.scrollTo({ y: bottom - viewportH.current, animated: true });
					}
				},
				() => {},
			);
		}, MOTION.base.duration + 60);
		return () => clearTimeout(timer);
	}, [keyboard.open, keyboard.shows, useScrollView]);

	const hasTitleRow = Boolean(title || rightComponent || icon);

	return (
		<>
			<View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={keyboard.onWindowLayout} />
			<Reanimated.View style={[styles.sheet, containerAnimatedStyle]}>
				<View style={styles.handle} />

				{hasTitleRow && (
					<View style={styles.titleRow}>
						{icon}
						<Text style={styles.title} numberOfLines={2}>
							{title}
						</Text>
						{rightComponent}
						<Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("common.close")}>
							<Ionicons name="close" size={20} color={colors.meta} />
						</Pressable>
					</View>
				)}
				{subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
				{header && <View style={headerStyle}>{header}</View>}

				{useScrollView ? (
					<ScrollView
						ref={scrollRef}
						innerViewRef={innerRef as React.RefObject<View>}
						keyboardShouldPersistTaps="handled"
						scrollEventThrottle={16}
						onLayout={(e) => {
							viewportH.current = e.nativeEvent.layout.height;
						}}
						onScroll={(event) => {
							scrollY.current = event.nativeEvent.contentOffset.y;
							const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
							onScrollPercent?.((contentOffset.y / (contentSize.height - layoutMeasurement.height)) * 100);
						}}
						scrollEnabled={scrollEnabled}
						showsVerticalScrollIndicator={false}
						style={[styles.body, style]}
						contentContainerStyle={contentStyle}
					>
						{children}
					</ScrollView>
				) : (
					// flexShrink lets the content give way when the keyboard makes the sheet shorter.
					<View style={[styles.body, style]}>
						<View style={[{ flexShrink: 1 }, contentStyle]}>{children}</View>
					</View>
				)}

				{footer && <View style={[styles.footer, footerStyle]}>{footer}</View>}
			</Reanimated.View>
		</>
	);
};

const styles = StyleSheet.create({
	sheet: {
		position: "absolute",
		left: 0,
		right: 0,
		backgroundColor: colors.bg,
		borderTopLeftRadius: 22,
		borderTopRightRadius: 22,
		borderWidth: 1,
		borderBottomWidth: 0,
		borderColor: colors.accentSoft,
		overflow: "hidden",
		paddingTop: 10,
		paddingHorizontal: 16,
		gap: 12,
		// neon inner glow — mirrors the bottom tabs inset shadow
		boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 24, spreadDistance: 0, color: "rgba(242, 88, 49, 0.415)", inset: true }],
	},
	handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderDrag },
	titleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
	title: { flex: 1, fontFamily: fonts.uiSemiBold, fontSize: 16, color: colors.ink },
	subtitle: { fontFamily: fonts.ui, fontSize: 13, lineHeight: 18, color: colors.ink2, marginTop: -4 },
	body: { flexShrink: 1 },
	footer: { gap: 8 },
});
