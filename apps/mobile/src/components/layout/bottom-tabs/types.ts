import type { Href } from "expo-router";

export interface TabType {
	path: Href;
	/** i18n key read by screen readers. */
	label: string;
	icon: ({ color, selected }: { color: string, selected?: boolean }) => React.JSX.Element;
}

export interface TabProps extends TabType {
	selected?: boolean;
	onPress?: () => void;
}
