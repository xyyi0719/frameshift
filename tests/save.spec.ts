import { describe, expect, it } from 'vitest';
import {
  SAVE_SCHEMA_VERSION,
  SAVE_STORAGE_KEY,
  defaultConveniences,
  defaultRankState,
  loadSave,
  migrateSave,
  removeSave,
  writeSave,
} from '../src/core';
import type { SaveData, SaveStorage } from '../src/core';

class MemoryStorage implements SaveStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null { return this.map.get(key) ?? null; }
  setItem(key: string, value: string): void { this.map.set(key, value); }
  removeItem(key: string): void { this.map.delete(key); }
  raw(): Map<string, string> { return this.map; }
}

function defaultSave(): SaveData {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    source: 0,
    clearedLevels: {},
    codex: { seen: [], defeated: {} },
    codexMilestonesClaimed: [],
    starChestsClaimed: [],
    conveniences: defaultConveniences(),
    unlockedParts: [],
    expedition: null,
    snapshots: [],
    snapshotArchive: [],
    rank: defaultRankState(),
    tutorialCompleted: false,
  };
}

describe('save（schema v3）', () => {
  it('键名沿用 UI 现有 key；schemaVersion=2；写读往返', () => {
    expect(SAVE_STORAGE_KEY).toBe('build-a-chick.economy.v1');
    expect(SAVE_SCHEMA_VERSION).toBe(4);

    const storage = new MemoryStorage();
    expect(loadSave(storage)).toEqual(defaultSave());

    writeSave(storage, {
      source: 42,
      clearedLevels: { 'stage-1': { stars: 3, cleared: true } },
      codex: { seen: ['amoeba', 'boss_frog_king'], defeated: { amoeba: 2 } },
      codexMilestonesClaimed: ['5'],
      starChestsClaimed: ['8'],
      conveniences: { rerollLevel: 2, startingPick: true, snapshotSlots: 5 },
    });
    const parsed = JSON.parse(storage.raw().get(SAVE_STORAGE_KEY) as string) as SaveData;
    expect(parsed.schemaVersion).toBe(4);

    const loaded = loadSave(storage);
    expect(loaded.source).toBe(42);
    expect(loaded.codex.seen).toEqual(['amoeba', 'boss_frog_king']);
    expect(loaded.codex.defeated.amoeba).toBe(2);
    expect(loaded.starChestsClaimed).toEqual(['8']);
    expect(loaded.conveniences.snapshotSlots).toBe(5);
  });

  it('v1 旧档迁移：source / clearedLevels 保留，新字段默认', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, source: 15, clearedLevels: { 'stage-1': { stars: 2, cleared: true } } }),
    );
    const loaded = loadSave(storage);
    expect(loaded.schemaVersion).toBe(4);
    expect(loaded.source).toBe(15);
    expect(loaded.clearedLevels['stage-1'].stars).toBe(2);
    expect(loaded.codex).toEqual({ seen: [], defeated: {} });
    expect(loaded.codexMilestonesClaimed).toEqual([]);
    expect(loaded.starChestsClaimed).toEqual([]);
    expect(loaded.conveniences).toEqual({ rerollLevel: 0, startingPick: false, snapshotSlots: 3 });
    expect(loaded.unlockedParts).toEqual([]);
    expect(loaded.expedition).toBeNull();
    expect(loaded.snapshots).toEqual([]);
    expect(loaded.snapshotArchive).toEqual([]);
    expect(loaded.rank.score).toBe(0);
    expect(loaded.tutorialCompleted).toBe(false);
  });

  it('v2 档迁移：保留 codex / 便利 / 星箱，补 unlockedParts 与 expedition', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 2,
        source: 30,
        clearedLevels: { 'stage-2': { stars: 3, cleared: true } },
        codex: { seen: ['amoeba'], defeated: { amoeba: 4 } },
        codexMilestonesClaimed: ['5'],
        starChestsClaimed: [],
        conveniences: { rerollLevel: 1, startingPick: true, snapshotSlots: 4 },
      }),
    );
    const loaded = loadSave(storage);
    expect(loaded.schemaVersion).toBe(4);
    expect(loaded.source).toBe(30);
    expect(loaded.clearedLevels['stage-2'].stars).toBe(3);
    expect(loaded.codex.seen).toEqual(['amoeba']);
    expect(loaded.codex.defeated.amoeba).toBe(4);
    expect(loaded.codexMilestonesClaimed).toEqual(['5']);
    expect(loaded.conveniences).toEqual({ rerollLevel: 1, startingPick: true, snapshotSlots: 4 });
    expect(loaded.unlockedParts).toEqual([]);
    expect(loaded.expedition).toBeNull();
    expect(loaded.snapshots).toEqual([]);
    expect(loaded.snapshotArchive).toEqual([]);
    expect(loaded.rank.score).toBe(0);
    expect(loaded.tutorialCompleted).toBe(false);
  });

  it('v3 档迁移：保留远征/解锁/便利，补 snapshots/rank/tutorial', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 3,
        source: 40,
        clearedLevels: {},
        codex: { seen: [], defeated: {} },
        codexMilestonesClaimed: [],
        starChestsClaimed: [],
        conveniences: { rerollLevel: 2, startingPick: false, snapshotSlots: 5 },
        unlockedParts: ['legs.frog'],
        expedition: null,
      }),
    );
    const loaded = loadSave(storage);
    expect(loaded.schemaVersion).toBe(4);
    expect(loaded.source).toBe(40);
    expect(loaded.unlockedParts).toEqual(['legs.frog']);
    expect(loaded.conveniences.snapshotSlots).toBe(5);
    expect(loaded.snapshots).toEqual([]);
    expect(loaded.snapshotArchive).toEqual([]);
    expect(loaded.rank).toEqual(defaultRankState());
    expect(loaded.tutorialCompleted).toBe(false);
  });

  it('损坏 JSON / 非法字段回落安全值', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_STORAGE_KEY, '{oops');
    expect(loadSave(storage)).toEqual(defaultSave());

    const migrated = migrateSave({
      source: -5,
      clearedLevels: { x: { stars: 99 }, y: 'bad' },
      codex: { seen: ['amoeba', 'amoeba', 42], defeated: { amoeba: -3, x: 'bad' } },
      codexMilestonesClaimed: ['5', '5', 8],
      starChestsClaimed: 'bad',
      conveniences: { rerollLevel: 99, startingPick: true, snapshotSlots: 99 },
    });
    expect(migrated.source).toBe(0);
    expect(migrated.clearedLevels.x.stars).toBe(3);
    expect(migrated.clearedLevels.y).toBeUndefined();
    expect(migrated.codex.seen).toEqual(['amoeba']);
    expect(migrated.codex.defeated).toEqual({ amoeba: 0, x: 0 });
    expect(migrated.codexMilestonesClaimed).toEqual(['5']);
    expect(migrated.starChestsClaimed).toEqual([]);
    expect(migrated.conveniences).toEqual({
      rerollLevel: 2,
      startingPick: true,
      snapshotSlots: 6,
    });
    expect(migrated.unlockedParts).toEqual([]);
    expect(migrated.expedition).toBeNull();
    expect(migrated.snapshots).toEqual([]);
    expect(migrated.snapshotArchive).toEqual([]);
    expect(migrated.tutorialCompleted).toBe(false);
  });

  it('storage 抛异常时不崩；removeSave 生效', () => {
    const broken: SaveStorage = {
      getItem: () => { throw new Error('nope'); },
      setItem: () => { throw new Error('nope'); },
      removeItem: () => { throw new Error('nope'); },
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
