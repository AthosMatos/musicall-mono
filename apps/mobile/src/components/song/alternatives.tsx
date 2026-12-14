/**
 * Lyric alternatives: the modal that writes one (short label + text), and the
 * popover listing every alternative of a marked stretch with a favourite star.
 */
import AppModal from "@/components/ui/modal";
import {
  createAlternative,
  deleteAlternative,
  LyricAlternative,
  toggleFavoriteAlternative,
  updateAlternative,
  useRealm,
} from "@/db";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { popIn } from "@/theme/motion";

export interface AltAnchor {
  anchorText: string;
  start: number;
  end: number;
  /** Text around the selection, for context in the modal header. */
  before?: string;
}

export function AlternativeModal({
  songId,
  anchor,
  editing,
  visible,
  onClose,
}: {
  songId: string;
  anchor: AltAnchor | null;
  editing?: LyricAlternative | null;
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const realm = useRealm();
  const [label, setLabel] = useState("");
  const [text, setText] = useState("");
  const [favorite, setFavorite] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLabel(editing?.label ?? "");
    setText(editing?.text ?? "");
    setFavorite(editing?.isFavorite ?? false);
  }, [visible, editing]);

  function save() {
    if (!anchor || !text.trim()) return;
    const shortLabel = (label.trim() || text.trim()).slice(0, 10);
    if (editing) {
      updateAlternative(realm, editing.id, { label: shortLabel, text: text.trim() });
      if (favorite !== editing.isFavorite) toggleFavoriteAlternative(realm, editing.id);
    } else {
      createAlternative(realm, songId, { ...anchor, label: shortLabel, text: text.trim(), isFavorite: favorite });
    }
    onClose();
  }

  return (
    <AppModal visible={visible} onClose={onClose}>
      <View style={{ gap: 14 }}>
        <View>
          <Text style={label12}>{editing ? t("sheet.alt.editTitle") : t("sheet.alt.forTitle")}</Text>
          <Text style={{ marginTop: 6, fontFamily: fonts.ui, fontSize: 16, color: colors.lyric }}>
            {anchor?.before ? `${anchor.before} ` : ""}
            <Text style={{ fontFamily: fonts.uiSemiBold, color: colors.ink, textDecorationLine: "underline", textDecorationStyle: "dotted", textDecorationColor: colors.amber }}>
              {anchor?.anchorText}
            </Text>
          </Text>
        </View>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta }}>{t("sheet.alt.shortLabel")}</Text>
            <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.ink3 }}>{label.length}/10</Text>
          </View>
          <TextInput
            value={label}
            onChangeText={(v) => setLabel(v.slice(0, 10))}
            maxLength={10}
            placeholder={t("sheet.alt.labelPlaceholder")}
            placeholderTextColor={colors.faint}
            selectionColor={colors.accent}
            style={[inputStyle, { borderColor: colors.accent }]}
          />
        </View>
        <View style={{ gap: 6 }}>
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta }}>{t("sheet.alt.text")}</Text>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            autoFocus={!editing}
            placeholder={t("sheet.alt.textPlaceholder")}
            placeholderTextColor={colors.faint}
            selectionColor={colors.accent}
            style={[inputStyle, { height: 84, paddingTop: 10, textAlignVertical: "top" }]}
          />
        </View>
        <Pressable
          onPress={() => setFavorite((v) => !v)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: favorite }}
          style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: favorite ? "#4a3b22" : colors.borderStrong, backgroundColor: favorite ? "rgba(207,155,63,0.1)" : "transparent" }}
        >
          <Ionicons name={favorite ? "star" : "star-outline"} size={18} color={favorite ? colors.amber : colors.meta} />
          <Text style={{ fontFamily: fonts.ui, fontSize: 14, color: favorite ? "#f2c06c" : colors.ink3 }}>{t("sheet.alt.markFavorite")}</Text>
        </Pressable>
        <View style={{ flexDirection: "row", gap: 10 }}>
          {editing && (
            <Pressable
              onPress={() =>
                Alert.alert(t("sheet.alt.deleteConfirm"), undefined, [
                  { text: t("common.cancel"), style: "cancel" },
                  { text: t("common.delete"), style: "destructive", onPress: () => (deleteAlternative(realm, editing.id), onClose()) },
                ])
              }
              accessibilityLabel={t("sheet.alt.delete")}
              style={{ width: 46, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="trash-outline" size={18} color={colors.highlight} />
            </Pressable>
          )}
          <Pressable onPress={onClose} style={[btn, { borderWidth: 1, borderColor: colors.borderStrong }]}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 15, color: colors.ink3 }}>{t("common.cancel")}</Text>
          </Pressable>
          <Pressable onPress={save} disabled={!text.trim()} style={[btn, { backgroundColor: colors.accent, opacity: text.trim() ? 1 : 0.5 }]}>
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.onAccent }}>{t("common.save")}</Text>
          </Pressable>
        </View>
      </View>
    </AppModal>
  );
}

/** Popover with every alternative of one marked stretch. */
export function AlternativesPopover({
  original,
  items,
  onEdit,
  onAdd,
  onClose,
}: {
  original: string;
  items: LyricAlternative[];
  onEdit: (alt: LyricAlternative) => void;
  onAdd: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const realm = useRealm();
  return (
    <Animated.View
      entering={popIn}
      exiting={FadeOut.duration(120)}
      style={{
        marginTop: 6,
        backgroundColor: "#241e16",
        borderWidth: 1,
        borderColor: colors.borderDrag,
        borderRadius: 16,
        padding: 8,
        shadowColor: "#000",
        shadowOpacity: 0.55,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 10 },
        elevation: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingTop: 4, paddingBottom: 8 }}>
        <Text style={[label12, { flex: 1 }]} numberOfLines={1}>{t("sheet.alt.original", { text: original })}</Text>
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t("common.close")}>
          <Ionicons name="close" size={16} color={colors.meta} />
        </Pressable>
      </View>
      {items.map((alt) => (
        <Animated.View key={alt.id} entering={FadeIn.duration(140)} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: colors.borderStrong }}>
          <Pressable onPress={() => onEdit(alt)} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 84, paddingVertical: 4, borderRadius: 7, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: "#3a3229", alignItems: "center" }}>
              <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.ink }} numberOfLines={1}>{alt.label}</Text>
            </View>
            <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 14, color: colors.lyric, lineHeight: 18 }}>{alt.text}</Text>
          </Pressable>
          <Pressable
            onPress={() => toggleFavoriteAlternative(realm, alt.id)}
            accessibilityRole="button"
            accessibilityLabel={t("sheet.alt.favorite")}
            accessibilityState={{ selected: alt.isFavorite }}
            style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name={alt.isFavorite ? "star" : "star-outline"} size={20} color={alt.isFavorite ? colors.amber : colors.meta} />
          </Pressable>
        </Animated.View>
      ))}
      <Pressable onPress={onAdd} style={{ height: 42, marginTop: 4, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDrag, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontFamily: fonts.ui, fontSize: 14, color: colors.ink3 }}>+ {t("sheet.alt.new")}</Text>
      </Pressable>
    </Animated.View>
  );
}

const label12 = { fontFamily: fonts.mono, fontSize: 11, color: colors.meta, letterSpacing: 1 };
const inputStyle = {
  height: 44,
  borderRadius: 10,
  borderWidth: 1,
  borderColor: colors.borderStrong,
  backgroundColor: colors.bg,
  color: colors.ink,
  paddingHorizontal: 12,
  fontFamily: fonts.ui,
  fontSize: 15,
};
const btn = { flex: 1, height: 46, borderRadius: 12, alignItems: "center" as const, justifyContent: "center" as const };
