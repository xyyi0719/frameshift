/**
 * 共享存档（A 负责）
 * ---------------------------------------------------------------
 * core 只做纯数据读写，不依赖 DOM：调用方注入最小 storage 接口。
 * 存档键沿用 UI 现有 `build-a-chick.economy.v1`，不能换，否则会丢已玩进度。
 */

import type { ClearedLevelRecord, EconomySave } from './economy';

/** 与 UI 现有 localStorage 键保持一致。 */
export const SAVE_STORAGE_KEY = 'build-a-chick.economy.v1';
/** 当前存档结构版本；缺失时按 0 迁移。 */
export const SAVE_SCHEMA_VERSION = 1;

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveData extends EconomySave {
  readonly schemaVersion: number;
  readonly source: number;
  readonly clearedLevels: Readonly<Record<string, ClearedLevelRecord>>;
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

/** 把任意历史 JSON 迁移成当前 SaveData；非法输入返回默认存档。 */
export function migrateSave(raw: unknown): SaveData {
  if (typeof raw !== 'object' || raw === null) {
    return { schemaVersion: SAVE_SCHEMA_VERSION, source: 0, clearedLevels: {} };
  }
  const obj = raw as Record<string, unknown>;
  // v0（无 schemaVersion）与 v1 结构一致；未来版本在这里逐级迁移。
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    source: finiteInt(obj.source, 0),
    clearedLevels: normalizeLevels(obj.clearedLevels),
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
