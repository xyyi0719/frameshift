/**
 * 共享存档（A 负责）
 * ---------------------------------------------------------------
 * core 只做纯数据读写，不依赖 DOM：调用方注入最小 storage 接口。
 * 存档键沿用 UI 现有 `build-a-chick.economy.v1`，不能换，否则会丢已玩进度。
 */

import type { ClearedLevelRecord, CodexSave, Conveniences, EconomySave } from './economy';
import { defaultCodex, defaultConveniences } from './economy';
import type { ExpeditionState } from './expedition';

/** 与 UI 现有 localStorage 键保持一致。 */
export const SAVE_STORAGE_KEY = 'build-a-chick.economy.v1';
/** 当前存档结构版本；缺失时按 0 迁移。 */
export const SAVE_SCHEMA_VERSION = 3;

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveData extends EconomySave {
  readonly schemaVersion: number;
  readonly source: number;
  readonly clearedLevels: Readonly<Record<string, ClearedLevelRecord>>;
  readonly codex: CodexSave;
  readonly codexMilestonesClaimed: readonly string[];
  readonly starChestsClaimed: readonly string[];
  readonly conveniences: Conveniences;
  readonly unlockedParts: readonly string[];
  readonly expedition: ExpeditionState | null;
}

function finiteInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : fallback;
}

function normalizeLevels(value: unknown): Record<string, ClearedLevelRecord> {
  if (typeof value !== 'object' || value === null) return {};
  const out: Record<string, ClearedLevelRecord> = {};
  for (const [id, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry !== 'object' || entry === null) continue;
    const e = entry as Record<string, unknown>;
    const stars = finiteInt(e.stars, 0);
    const record: ClearedLevelRecord = {
      stars: Math.min(3, stars),
      cleared: e.cleared === false ? false : true,
    };
    out[id] = record;
  }
  return out;
}

function normalizeClaims(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((v): v is string => typeof v === 'string'))];
}

function normalizeCodex(value: unknown): CodexSave {
  if (typeof value !== 'object' || value === null) return defaultCodex();
  const obj = value as Record<string, unknown>;
  const seen = Array.isArray(obj.seen)
    ? [...new Set(obj.seen.filter((v): v is string => typeof v === 'string'))]
    : [];
  const defeated: Record<string, number> = {};
  if (typeof obj.defeated === 'object' && obj.defeated !== null) {
    for (const [id, count] of Object.entries(obj.defeated as Record<string, unknown>)) {
      defeated[id] = finiteInt(count, 0);
    }
  }
  return { seen, defeated };
}

function normalizeUnlockedParts(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((v): v is string => typeof v === 'string'))];
}

function normalizeExpedition(value: unknown): ExpeditionState | null {
  if (typeof value !== 'object' || value === null) return null;
  const e = value as Record<string, unknown>;
  if (e.v !== 1 || typeof e.active !== 'boolean') return null;
  if (typeof e.stageNumber !== 'number' || !Number.isFinite(e.stageNumber)) return null;
  if (typeof e.creature !== 'object' || e.creature === null) return null;
  return value as ExpeditionState;
}

function normalizeConveniences(value: unknown): Conveniences {
  const fallback = defaultConveniences();
  if (typeof value !== 'object' || value === null) return fallback;
  const obj = value as Record<string, unknown>;
  const rawReroll = finiteInt(obj.rerollLevel, 0);
  const rawSlots = finiteInt(obj.snapshotSlots, 3);
  return {
    rerollLevel: (rawReroll >= 2 ? 2 : rawReroll) as 0 | 1 | 2,
    startingPick: obj.startingPick === true,
    snapshotSlots: (rawSlots >= 6 ? 6 : rawSlots <= 3 ? 3 : rawSlots) as 3 | 4 | 5 | 6,
    ...(typeof obj.startingPickId === 'string' ? { startingPickId: obj.startingPickId } : {}),
  };
}

/** 把任意历史 JSON 迁移成当前 SaveData；非法输入返回默认存档。 */
export function migrateSave(raw: unknown): SaveData {
  if (typeof raw !== 'object' || raw === null) {
    return {
      schemaVersion: SAVE_SCHEMA_VERSION,
      source: 0,
      clearedLevels: {},
      ...defaultEconomyFields(),
    };
  }
  const obj = raw as Record<string, unknown>;
  // v1 → v2：source / clearedLevels 原样保留，新字段取默认值。
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    source: finiteInt(obj.source, 0),
    clearedLevels: normalizeLevels(obj.clearedLevels),
    codex: normalizeCodex(obj.codex),
    codexMilestonesClaimed: normalizeClaims(obj.codexMilestonesClaimed),
    starChestsClaimed: normalizeClaims(obj.starChestsClaimed),
    conveniences: normalizeConveniences(obj.conveniences),
    unlockedParts: normalizeUnlockedParts(obj.unlockedParts),
    expedition: normalizeExpedition(obj.expedition),
  };
}

function defaultEconomyFields(): Pick<
  SaveData,
  | 'codex'
  | 'codexMilestonesClaimed'
  | 'starChestsClaimed'
  | 'conveniences'
  | 'unlockedParts'
  | 'expedition'
> {
  return {
    codex: defaultCodex(),
    codexMilestonesClaimed: [],
    starChestsClaimed: [],
    conveniences: defaultConveniences(),
    unlockedParts: [],
    expedition: null,
  };
}

/** 读取存档；storage 不可用 / JSON 损坏时返回默认值，绝不抛。 */
export function loadSave(storage: SaveStorage): SaveData {
  try {
    const rawText = storage.getItem(SAVE_STORAGE_KEY);
    if (!rawText) return migrateSave(null);
    return migrateSave(JSON.parse(rawText) as unknown);
  } catch {
    return migrateSave(null);
  }
}

/** 写入存档；storage 不可用时静默失败（调用方仍可保留内存态）。 */
export function writeSave(storage: SaveStorage, save: EconomySave): void {
  try {
    const data: SaveData = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      source: finiteInt(save.source, 0),
      clearedLevels: normalizeLevels(save.clearedLevels),
      codex: normalizeCodex(save.codex),
      codexMilestonesClaimed: normalizeClaims(save.codexMilestonesClaimed),
      starChestsClaimed: normalizeClaims(save.starChestsClaimed),
      conveniences: normalizeConveniences(save.conveniences),
      unlockedParts: normalizeUnlockedParts(save.unlockedParts),
      expedition: normalizeExpedition(save.expedition),
    };
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* 本地存储不可用：不打断游戏 */
  }
}

/** 清空存档（调试/重置用）。 */
export function removeSave(storage: SaveStorage): void {
  try {
    storage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
