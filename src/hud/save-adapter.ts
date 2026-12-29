import type { EngineResult, GameState, SaveEnvelopeV1, SaveRepository } from "../core/types";
import type { HudPreferences } from "../shared/bridge-contracts";
import { sanitizeHudPreferences } from "./preferences";

export const SAVE_ENVELOPE_KEY = "save_envelope_v1" as const;
export const CORRUPTED_BACKUP_KEY = "save_corrupted_backup" as const;
export const PRE_IMPORT_BACKUP_KEY = "save_pre_import_backup" as const;
export const PREFERENCES_KEY = "hud_preferences_v1" as const;

/** Minimal async key-value backend matching `@tauri-apps/plugin-store` (`autoSave: false`). */
export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  save(): Promise<void>;
}

/** Codec contract decoupling storage persistence from envelope checksum implementation. */
export interface SaveEnvelopeCodec {
  encode(state: GameState, savedAtMs: number): SaveEnvelopeV1;
  decode(raw: unknown): EngineResult<SaveEnvelopeV1>;
}

export interface CorruptedBackupRecord {
  readonly backedUpAtMs: number;
  readonly reason: string;
  readonly raw: unknown;
}

export interface HudPersistence extends SaveRepository {
  loadPreferences(): Promise<HudPreferences>;
  savePreferences(prefs: HudPreferences): Promise<EngineResult<void>>;
  backupBeforeImport?(envelope: SaveEnvelopeV1): Promise<void>;
}

export function createMemoryKeyValueStore(
  initialEntries?: Readonly<Record<string, unknown>>,
): KeyValueStore & {
  readonly snapshot: () => Record<string, unknown>;
  readonly saveCount: () => number;
} {
  const data = new Map<string, unknown>(
    initialEntries !== undefined ? Object.entries(initialEntries) : [],
  );
  let flushCount = 0;

  return {
    async get<T>(key: string): Promise<T | undefined> {
      return data.get(key) as T | undefined;
    },
    async set(key: string, value: unknown): Promise<void> {
      data.set(key, value);
    },
    async save(): Promise<void> {
      flushCount += 1;
    },
    snapshot(): Record<string, unknown> {
      return Object.fromEntries(data.entries());
    },
    saveCount(): number {
      return flushCount;
    },
  };
}

/** Browser `localStorage` adapter for `npm run dev` preview without a Tauri backend. */
export function createBrowserStorageKeyValueStore(namespace = "desk_cultivation"): KeyValueStore {
  const makeKey = (key: string) => `${namespace}:${key}`;
  return {
    async get<T>(key: string): Promise<T | undefined> {
      if (typeof globalThis.localStorage === "undefined") {
        return undefined;
      }
      const raw = globalThis.localStorage.getItem(makeKey(key));
      if (raw === null) {
        return undefined;
      }
      try {
        return JSON.parse(raw) as T;
      } catch {
        return raw as unknown as T;
      }
    },
    async set(key: string, value: unknown): Promise<void> {
      if (typeof globalThis.localStorage === "undefined") {
        return;
      }
      globalThis.localStorage.setItem(makeKey(key), JSON.stringify(value));
    },
    async save(): Promise<void> {
      // `localStorage.setItem` is synchronous and durable per key.
    },
  };
}

/**
 * Managed persistence repository for `float-hud` (the sole writer of `save.json`).
 * Preserves corrupted payloads under `save_corrupted_backup` before reporting `SAVE_CORRUPTED`.
 */
export class ManagedSaveRepository implements HudPersistence {
  private readonly store: KeyValueStore;
  private readonly codec: SaveEnvelopeCodec;
  private readonly nowMs: () => number;

  constructor(options: {
    readonly store: KeyValueStore;
    readonly codec: SaveEnvelopeCodec;
    readonly nowMs?: () => number;
  }) {
    this.store = options.store;
    this.codec = options.codec;
    this.nowMs = options.nowMs ?? (() => Date.now());
  }

  async load(): Promise<EngineResult<SaveEnvelopeV1 | null>> {
    let raw: unknown;
    try {
      raw = await this.store.get<unknown>(SAVE_ENVELOPE_KEY);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: {
          code: "SAVE_CORRUPTED",
          message: `读取存档失败：${detail}`,
        },
      };
    }

    if (raw === undefined || raw === null) {
      return { ok: true, value: null };
    }

    const decoded = this.codec.decode(raw);
    if (!decoded.ok) {
      if (decoded.error.code === "SAVE_CORRUPTED") {
        const backup: CorruptedBackupRecord = {
          backedUpAtMs: this.nowMs(),
          reason: decoded.error.message,
          raw,
        };
        try {
          await this.store.set(CORRUPTED_BACKUP_KEY, backup);
          await this.store.save();
        } catch {
          // Best-effort backup; still surface SAVE_CORRUPTED so runtime boots cleanly.
        }
      }
      return decoded;
    }

    return { ok: true, value: decoded.value };
  }

  async save(envelope: SaveEnvelopeV1): Promise<EngineResult<void>> {
    try {
      await this.store.set(SAVE_ENVELOPE_KEY, envelope);
      await this.store.save();
      return { ok: true, value: undefined };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: {
          code: "SAVE_CORRUPTED",
          message: `保存存档失败：${detail}`,
        },
      };
    }
  }

  async backupBeforeImport(envelope: SaveEnvelopeV1): Promise<void> {
    try {
      await this.store.set(PRE_IMPORT_BACKUP_KEY, {
        backedUpAtMs: this.nowMs(),
        envelope,
      });
      await this.store.save();
    } catch {
      // Best-effort safety backup prior to user-confirmed import.
    }
  }

  async loadPreferences(): Promise<HudPreferences> {
    try {
      const raw = await this.store.get<unknown>(PREFERENCES_KEY);
      return sanitizeHudPreferences(raw);
    } catch {
      return sanitizeHudPreferences(undefined);
    }
  }

  async savePreferences(prefs: HudPreferences): Promise<EngineResult<void>> {
    try {
      await this.store.set(PREFERENCES_KEY, prefs);
      await this.store.save();
      return { ok: true, value: undefined };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: {
          code: "SAVE_CORRUPTED",
          message: `保存偏好设置失败：${detail}`,
        },
      };
    }
  }
}
