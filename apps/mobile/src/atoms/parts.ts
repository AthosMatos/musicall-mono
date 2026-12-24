import { atom } from "jotai";

/** The part being looked at in each open song (song id → part id): Sheet, Chords, Tab and Harmonia share it. */
export const selectedPartAtom = atom<Record<string, string>>({});
