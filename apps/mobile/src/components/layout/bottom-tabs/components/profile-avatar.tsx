import { useProfile } from "@/db";
import { colors, fonts } from "@/theme";
import { Image } from "expo-image";
import { Text, View } from "react-native";

const SIZE = 28;

/** The user's photo (or initial) as the last tab; ringed while on the profile. */
export function ProfileAvatar({ selected }: { selected?: boolean }) {
	const profile = useProfile();
	const initial = profile?.name?.trim().charAt(0).toUpperCase() ?? "";
	return (
		// The ring's space is always there, so selecting doesn't nudge the bar.
		<View style={{ margin: -5, padding: 2, borderRadius: SIZE, borderWidth: 2, borderColor: selected ? colors.highlight : "transparent" }}>
			<View style={{ width: SIZE, height: SIZE, borderRadius: SIZE / 2, overflow: "hidden", backgroundColor: colors.accentDeep, alignItems: "center", justifyContent: "center" }}>
				{profile?.avatarUri ? (
					<Image source={{ uri: profile.avatarUri }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
				) : (
					<Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 13, color: colors.ink }}>{initial}</Text>
				)}
			</View>
		</View>
	);
}
