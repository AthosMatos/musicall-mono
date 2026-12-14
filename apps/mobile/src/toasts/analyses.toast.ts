import { t } from "i18next";
import { Toast } from "toastify-react-native";

const showError = (text1: string, text2: string) => {
	Toast.hide();
	Toast.show({ type: "default", text1, text2, useModal: false });
};

export const analysesToast = {
	error: {
		get: (error: string) =>
			showError(error, t("app.toasts.analyses.loadList")),
		getbyId: (error: string) =>
			showError(error, t("app.toasts.analyses.load")),
		post: (error: string) =>
			showError(error, t("app.toasts.analyses.create")),
		put: (error: string) =>
			showError(error, t("app.toasts.analyses.update")),
		patch: (error: string) =>
			showError(error, t("app.toasts.analyses.update")),
		delete: (error: string) =>
			showError(error, t("app.toasts.analyses.delete")),
	},
	success: {
		post: () => Toast.show({ type: "default", text1: t("app.toasts.analyses.created") }),
		put: () => Toast.show({ type: "default", text1: t("app.toasts.analyses.updated") }),
		delete: () => Toast.show({ type: "default", text1: t("app.toasts.analyses.deleted") }),
	},
};
