/**
 * Realm object schemas — the app's only source of truth. Everything lives on
 * the device; there is no server and no sync (see `src/db/realm.ts`).
 *
 * The property names mirror the domain glossary in the repo's CONTEXT.md so
 * screens keep reading `song.title`, `song.status`, `collection.type`, … just
 * as they did when the data came from the API.
 *
 * Primary keys are called `id` (not the Realm-idiomatic `_id`) and hold plain
 * hex UUID strings, because they double as expo-router path params.
 */
import type { CollectionStatus, CollectionType, MediaType, SongStatus } from "@monorepo/core";
import { Realm } from "realm";

/** Fresh primary key for any of the objects below. */
export function newId(): string {
  return new Realm.BSON.UUID().toHexString();
}

/** The one and only profile row's primary key — the app is single-user. */
export const PROFILE_ID = "me";

export class UserProfile extends Realm.Object<UserProfile> {
  id!: string;
  name!: string;
  /** Local file URI of the avatar picked during onboarding. */
  avatarUri!: string | null;
  /** BCP-47 base tag chosen on the first screen: "pt" or "en". */
  language!: string;
  /** Instrument used for chord/progression audio previews (v2). */
  previewSound!: string;
  /** Built-in chord names the user chose to hide from the library (v2). */
  hiddenChords!: Realm.List<string>;
  createdAt!: Date;

  static schema: Realm.ObjectSchema = {
    name: "UserProfile",
    primaryKey: "id",
    properties: {
      id: "string",
      name: "string",
      avatarUri: "string?",
      language: { type: "string", default: "pt" },
      previewSound: { type: "string", default: "acoustic" },
      hiddenChords: "string[]",
      createdAt: "date",
    },
  };
}

export class Song extends Realm.Object<Song> {
  id!: string;
  title!: string;
  status!: SongStatus;
  key!: string | null;
  bpm!: number | null;
  timeSignature!: string | null;
  genre!: string | null;
  notes!: string | null;
  isFavorite!: boolean;
  coverMediaId!: string | null;
  /**
   * A Single has its own cover and Images tab; any other song shows the cover
   * of the first collection it belongs to (v2).
   */
  isSingle!: boolean;
  /** Print settings for the sheet PDF, as JSON (paper, orientation, …) (v2). */
  sheetCfg!: string | null;
  /**
   * The voicing chosen for each chord in this song, as JSON
   * `{ "C": "x35553" }` (chord name → frets as `fretsToString` writes them).
   * Null or a missing chord = the library's default shape (v3).
   */
  chordShapes!: string | null;
  /**
   * Strumming patterns, as JSON `{ "all": "A.DU.UDU", "chorus": "…" }`: one for
   * the song and optional ones per section type (see music/strum.ts). Null =
   * each chord is strummed once (v4).
   */
  strum!: string | null;
  createdAt!: Date;
  updatedAt!: Date;
  /** Soft delete — the trash. Non-null rows are hidden from every list. */
  deletedAt!: Date | null;

  static schema: Realm.ObjectSchema = {
    name: "Song",
    primaryKey: "id",
    properties: {
      id: "string",
      title: "string",
      status: { type: "string", default: "draft" },
      key: "string?",
      bpm: "int?",
      timeSignature: "string?",
      genre: "string?",
      notes: "string?",
      isFavorite: { type: "bool", default: false },
      coverMediaId: "string?",
      isSingle: { type: "bool", default: false },
      sheetCfg: "string?",
      chordShapes: "string?",
      strum: "string?",
      createdAt: "date",
      updatedAt: "date",
      deletedAt: "date?",
    },
  };
}

/**
 * An instrument part of a song — "Base", "Solo", "Dist alt"… Each part keeps
 * its own capo, tuning, chord set and progressions; tabs point at a part. The
 * part with `isSheet` is the one whose chords live inline in the lyric sheet
 * (v2).
 */
export class SongPart extends Realm.Object<SongPart> {
  id!: string;
  songId!: string;
  name!: string;
  color!: string;
  position!: number;
  capo!: number;
  tuningId!: string;
  /** Chord names added to this part, in the order the user added them. */
  chords!: Realm.List<string>;
  /** JSON `[{ section: string; chords: string[] }]` — only for non-sheet parts. */
  progressions!: string;
  isSheet!: boolean;
  /**
   * This part's own Sheet (same words as the song's, its own chords), kept in
   * step by saveSheet(). Null = nothing in the Sheet yet; always null for the
   * `isSheet` part, whose chords live in the song's primary lyric version (v4).
   */
  sheet!: string | null;
  createdAt!: Date;

  static schema: Realm.ObjectSchema = {
    name: "SongPart",
    primaryKey: "id",
    properties: {
      id: "string",
      songId: { type: "string", indexed: true },
      name: "string",
      color: "string",
      position: { type: "int", default: 0 },
      capo: { type: "int", default: 0 },
      tuningId: { type: "string", default: "standard" },
      chords: "string[]",
      progressions: { type: "string", default: "[]" },
      isSheet: { type: "bool", default: false },
      sheet: "string?",
      createdAt: "date",
    },
  };
}

/**
 * Another way to sing/write a stretch of the lyrics, anchored on a range of
 * the plain lyric text (markup stripped). `anchorText` lets the range be found
 * again when the lyrics are edited (v2).
 */
export class LyricAlternative extends Realm.Object<LyricAlternative> {
  id!: string;
  songId!: string;
  anchorText!: string;
  start!: number;
  end!: number;
  label!: string;
  text!: string;
  isFavorite!: boolean;
  createdAt!: Date;

  static schema: Realm.ObjectSchema = {
    name: "LyricAlternative",
    primaryKey: "id",
    properties: {
      id: "string",
      songId: { type: "string", indexed: true },
      anchorText: "string",
      start: "int",
      end: "int",
      label: "string",
      text: "string",
      isFavorite: { type: "bool", default: false },
      createdAt: "date",
    },
  };
}

/** A chord shape the user created (built-ins live in code) (v2). */
export class CustomChord extends Realm.Object<CustomChord> {
  id!: string;
  name!: string;
  /** Comma-separated frets, low E → high e; -1 = muted. */
  frets!: string;
  barreFret!: number | null;
  barreFrom!: number | null;
  createdAt!: Date;

  static schema: Realm.ObjectSchema = {
    name: "CustomChord",
    primaryKey: "id",
    properties: {
      id: "string",
      name: "string",
      frets: "string",
      barreFret: "int?",
      barreFrom: "int?",
      createdAt: "date",
    },
  };
}

export class LyricVersion extends Realm.Object<LyricVersion> {
  id!: string;
  songId!: string;
  label!: string;
  content!: string;
  isPrimary!: boolean;
  createdAt!: Date;

  static schema: Realm.ObjectSchema = {
    name: "LyricVersion",
    primaryKey: "id",
    properties: {
      id: "string",
      songId: { type: "string", indexed: true },
      label: "string",
      content: "string",
      isPrimary: { type: "bool", default: false },
      createdAt: "date",
    },
  };
}

/**
 * Free-text chord chart from v1. Chords now live inline in the lyric sheet;
 * existing charts are kept and still shown/editable as text notes.
 */
export class ChordChart extends Realm.Object<ChordChart> {
  id!: string;
  songId!: string;
  label!: string;
  content!: string;
  createdAt!: Date;

  static schema: Realm.ObjectSchema = {
    name: "ChordChart",
    primaryKey: "id",
    properties: {
      id: "string",
      songId: { type: "string", indexed: true },
      label: "string",
      content: "string",
      createdAt: "date",
    },
  };
}

export class Tablature extends Realm.Object<Tablature> {
  id!: string;
  songId!: string;
  label!: string;
  /** ASCII rendering — always kept in sync, and the only field v1 had. */
  content!: string;
  instrument!: string | null;
  /** Owning part (v2). Null = the song's first part (v1 tabs). */
  partId!: string | null;
  /** Capo the tab was written with (v2). */
  writtenCapo!: number;
  /** Structured tab events as JSON, when built with the neck (v2). */
  data!: string | null;
  createdAt!: Date;

  static schema: Realm.ObjectSchema = {
    name: "Tablature",
    primaryKey: "id",
    properties: {
      id: "string",
      songId: { type: "string", indexed: true },
      label: "string",
      content: "string",
      instrument: "string?",
      partId: "string?",
      writtenCapo: { type: "int", default: 0 },
      data: "string?",
      createdAt: "date",
    },
  };
}

export class MediaAsset extends Realm.Object<MediaAsset> {
  id!: string;
  songId!: string | null;
  collectionId!: string | null;
  type!: MediaType;
  label!: string;
  mime!: string;
  sizeBytes!: number;
  durationSec!: number | null;
  /**
   * `file://` URI inside the app's document directory. Bytes are copied there
   * on import so the asset survives the OS clearing the cache directory.
   */
  uri!: string;
  createdAt!: Date;

  static schema: Realm.ObjectSchema = {
    name: "MediaAsset",
    primaryKey: "id",
    properties: {
      id: "string",
      songId: { type: "string", optional: true, indexed: true },
      collectionId: { type: "string", optional: true, indexed: true },
      type: "string",
      label: "string",
      mime: "string",
      sizeBytes: { type: "int", default: 0 },
      durationSec: "double?",
      uri: "string",
      createdAt: "date",
    },
  };
}

export class Collection extends Realm.Object<Collection> {
  id!: string;
  type!: CollectionType;
  title!: string;
  description!: string | null;
  status!: CollectionStatus;
  coverMediaId!: string | null;
  /** Track order — the list position *is* the track number. */
  songIds!: Realm.List<string>;
  createdAt!: Date;
  updatedAt!: Date;
  deletedAt!: Date | null;

  static schema: Realm.ObjectSchema = {
    name: "Collection",
    primaryKey: "id",
    properties: {
      id: "string",
      type: { type: "string", default: "album" },
      title: "string",
      description: "string?",
      status: { type: "string", default: "draft" },
      coverMediaId: "string?",
      songIds: "string[]",
      createdAt: "date",
      updatedAt: "date",
      deletedAt: "date?",
    },
  };
}

export const schemas = [
  UserProfile,
  Song,
  SongPart,
  LyricVersion,
  LyricAlternative,
  ChordChart,
  Tablature,
  CustomChord,
  MediaAsset,
  Collection,
];
