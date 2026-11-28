import { describe, expect, it } from 'vitest';
import {
  SAVE_SCHEMA_VERSION,
  SAVE_STORAGE_KEY,
  loadSave,
  migrateSave,
  removeSave,
  writeSave,
} from '../src/core';
import type { SaveStorage } from '../src/core';

class MemoryStorage implements SaveStorage {
  private readonly map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  raw(): Map<string, string> {
    return this.map;
  }
}

describe('save（共享存档）', () => {
  it('键名沿用 UI 现有 key，schemaVersion 写入', () => {
    expect(SAVE_STORAGE_KEY).toBe('build-a-chick.economy.v1');
    const storage = new MemoryStorage();
    writeSave(storage, { source: 42, clearedLevels: { 'stage-1': { stars: 3, cleared: true } } });
    const raw = storage.raw().get(SAVE_STORAGE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw as string) as { schemaVersion: number; source: number };
    expect(parsed.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(parsed.source).toBe(42);
  });

  it('空存档返回默认值；写读往返保持数据', () => {
    const storage = new MemoryStorage();
    expect(loadSave(storage)).toEqual({
      schemaVersion: SAVE_SCHEMA_VERSION,
      source: 0,
      clearedLevels: {},
    });

    writeSave(storage, { source: 88, clearedLevels: { 'stage-2': { stars: 2 } } });
    const loaded = loadSave(storage);
    expect(loaded.source).toBe(88);
    expect(loaded.clearedLevels['stage-2']).toEqual({ stars: 2, cleared: true });
  });

  it('旧的 v0 存档（无 schemaVersion）自动迁移', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({ source: 15, clearedLevels: { 'stage-1': { stars: 2, cleared: true } } }),
    );
    const loaded = loadSave(storage);
    expect(loaded.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(loaded.source).toBe(15);
    expect(loaded.clearedLevels['stage-1'].stars).toBe(2);
  });

  it('损坏 JSON / 非法字段回落到安全值', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_STORAGE_KEY, '{oops');
    expect(loadSave(storage)).toEqual({
      schemaVersion: SAVE_SCHEMA_VERSION,
      source: 0,
      clearedLevels: {},
    });

    const migrated = migrateSave({ source: -5, clearedLevels: { x: { stars: 99 }, y: 'bad' } });
    expect(migrated.source).toBe(0);
    expect(migrated.clearedLevels.x).toEqual({ stars: 3, cleared: true });
    expect(migrated.clearedLevels.y).toBeUndefined();
  });

  it('storage 抛异常时不崩；removeSave 生效', () => {
    const broken: SaveStorage = {
      getItem: () => {
        throw new Error('nope');
      },
      setItem: () => {
        throw new Error('nope');
      },
      removeItem: () => {
        throw new Error('nope');
      },
    };
    expect(() => loadSave(broken)).not.toThrow();
    expect(() => writeSave(broken, { source: 1 })).not.toThrow();
    expect(() => removeSave(broken)).not.toThrow();

    const storage = new MemoryStorage();
    writeSave(storage, { source: 10 });
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeTruthy();
    removeSave(storage);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
  });
});
