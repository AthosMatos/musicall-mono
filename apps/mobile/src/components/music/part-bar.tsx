/**
 * Part selector shown at the top of the Chords and Tab screens ("Base",
 * "Solo", user-made parts). Tapping the selected part opens rename/delete;
 * "+" creates one. Each part keeps its own capo, tuning, chords and tabs.
 */
import AppModal from "@/components/ui/modal";
import { createPart, deletePart, SongPart, updatePart, useRealm } from "@/db";
import { colors, fonts } from "@/theme";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";

const SUGGESTIONS = ["distAlt", "distSupport", "acoustic", "slide", "keys"] as const;

export function PartBar({
  songId,
  parts,
  selectedId,
  onSelect,
}: {
  songId: string;
  parts: SongPart[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const realm = useRealm();
  const [menuOpen, setMenuOpen] = useState(false);
  const [modal, setModal] = useState<null | "new" | "rename">(null);
  const [name, setName] = useState("");
  const selected = parts.find((p) => p.id === selectedId) ?? parts[0];

  function save() {
    const value = name.trim() || t("chordTools.parts.defaultName");
    if (modal === "rename" && selected) updatePart(realm, selected.id, { name: value });
    else onSelect(createPart(realm, songId, value).id);
    setModal(null);
  }

  function remove() {
    setMenuOpen(false);
    if (!selected) return;
    if (selected.isSheet) {
      Alert.alert(t("chordTools.parts.mainTitle"), t("chordTools.parts.mainBody"));
      return;
    }
    Alert.alert(t("chordTools.parts.deleteTitle", { name: selected.name }), t("chordTools.parts.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("chordTools.parts.delete"),
        style: "destructive",
        onPress: () => {
          const fallback = parts.find((p) => p.id !== selected.id);
          if (deletePart(realm, selected.id) && fallback) onSelect(fallback.id);
        },
      },
    ]);
  }

  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: "center", paddingHorizontal: 16 }}>
        <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.meta, letterSpacing: 1, paddingRight: 2 }}>{t("chordTools.parts.barTitle")}</Text>
        {parts.map((p) => {
          const on = p.id === selected?.id;
          return (
            <Pressable
              key={p.id}
              onPress={() => (on ? setMenuOpen((v) => !v) : (setMenuOpen(false), onSelect(p.id)))}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={{
                height: 34,
                paddingHorizontal: 12,
                borderRadius: 17,
                borderWidth: 1,
                borderColor: on ? p.color : colors.borderStrong,
                backgroundColor: on ? colors.surfaceActive : colors.surface,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
              }}
            >
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.color }} />
              <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 13, color: on ? colors.ink : colors.meta }}>{p.name}</Text>
              {on && <Text style={{ fontSize: 12, color: colors.ink3 }}>⋯</Text>}
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => {
            setMenuOpen(false);
            setName("");
            setModal("new");
          }}
          accessibilityLabel={t("chordTools.parts.new")}
          style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDrag, alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ color: colors.ink3, fontSize: 16 }}>+</Text>
        </Pressable>
      </ScrollView>

      {menuOpen && selected && (
        <View style={{ marginHorizontal: 16, marginTop: 6, flexDirection: "row", gap: 8 }}>
          <Pressable
            onPress={() => {
              setMenuOpen(false);
              setName(selected.name);
              setModal("rename");
            }}
            style={{ flex: 1, height: 40, borderRadius: 10, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}
          >
            <Text style={{ fontFamily: fonts.ui, fontSize: 14, color: colors.ink }}>{t("chordTools.parts.rename", { name: selected.name })}</Text>
          </Pressable>
          {!selected.isSheet && (
            <Pressable
              onPress={remove}
              style={{ width: 110, height: 40, borderRadius: 10, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}
            >
              <Text style={{ fontFamily: fonts.ui, fontSize: 14, color: colors.highlight }}>{t("chordTools.parts.delete")}</Text>
            </Pressable>
          )}
        </View>
      )}

      <AppModal visible={modal !== null} onClose={() => setModal(null)} title={modal === "rename" ? t("chordTools.parts.renameTitle") : t("chordTools.parts.new")}>
        <View style={{ gap: 12 }}>
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={16}
            autoFocus
            placeholder={t("chordTools.parts.placeholder")}
            placeholderTextColor={colors.faint}
            selectionColor={colors.accent}
            style={{ height: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.accent, paddingHorizontal: 12, color: colors.ink, fontFamily: fonts.ui, fontSize: 15 }}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {SUGGESTIONS.map((id) => {
              const s = t(`chordTools.parts.suggestion.${id}`);
              return (
              <Pressable key={id} onPress={() => setName(s)} style={{ height: 32, paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.borderStrong, justifyContent: "center" }}>
                <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink3 }}>{s}</Text>
              </Pressable>
              );
            })}
          </View>
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta }}>
            {t("chordTools.parts.explainer")}
          </Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable onPress={() => setModal(null)} style={{ flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: fonts.ui, fontSize: 15, color: colors.ink3 }}>{t("common.cancel")}</Text>
            </Pressable>
            <Pressable onPress={save} style={{ flex: 1, height: 46, borderRadius: 12, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.onAccent }}>{modal === "rename" ? t("common.save") : t("chordTools.parts.create")}</Text>
            </Pressable>
          </View>
        </View>
      </AppModal>
    </View>
  );
}

/** 0–10 capo picker; 0 = no capo. `written` marks the fret a tab was written with. */
export function CapoPicker({
  value,
  written,
  onChange,
}: {
  value: number;
  written?: number;
  onChange: (fret: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 3 }}>
      {Array.from({ length: 11 }, (_, k) => {
        const on = k === value;
        return (
          <Pressable
            key={k}
            onPress={() => onChange(k)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={k === 0 ? t("chordTools.capo.none") : t("chordTools.capo.atFret", { n: k })}
            style={{
              flex: 1,
              height: 34,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: on ? colors.accent : colors.borderStrong,
              backgroundColor: on ? colors.accent : colors.bg,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 12, color: on ? colors.onAccent : colors.ink3 }}>{k}</Text>
            {written === k && !on && (
              <View style={{ position: "absolute", bottom: 3, width: 4, height: 4, borderRadius: 2, backgroundColor: colors.amber }} />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
