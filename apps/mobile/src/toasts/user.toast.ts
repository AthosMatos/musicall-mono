import { t } from "i18next";
import { Toast } from "toastify-react-native";

export const userToast = {
	success: {
		update: () => Toast.show({ type: "default", text1: t("app.toasts.user.updated") }),
	},
	error: {
		update: (error: string) => {
			Toast.hide();
			Toast.show({
				type: "default",
				text1: error,
				text2: t("app.toasts.user.updateError"),
				useModal: false,
			});
		},
		galleryPermission: () => {
			Toast.hide();
			Toast.show({
				type: "default",
				text1: t("app.toasts.user.permissionDenied"),
				text2: t("app.toasts.user.galleryPermission"),
				useModal: false,
			});
		},
	},
};
