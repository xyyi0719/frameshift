import { describe, expect, it } from 'vitest';
import {
  OFFICIAL_SNAPSHOTS,
  createCreature,
  officialSnapshotsForPool,
  pickOpponent,
  sealSnapshot,
  validateSnapshot,
} from '../src/core';
import type { EconomySave } from '../src/core';

describe('opponent · 官方种子池', () => {
  it('12 套官方快照、三池各 4；全部合法且 owner=official', () => {
    expect(OFFICIAL_SNAPSHOTS).toHaveLength(12);
    expect(officialSnapshotsForPool('novice')).toHaveLength(4);
    expect(officialSnapshotsForPool('advanced')).toHaveLength(4);
    expect(officialSnapshotsForPool('peak')).toHaveLength(4);
    for (const snap of OFFICIAL_SNAPSHOTS) {
      expect(snap.owner).toBe('official');
      expect(validateSnapshot(snap).ok).toBe(true);
    }
  });

  it('pickOpponent：按玩家快照池取对手，同 seed 确定性，避免连续同一只', () => {
    const playerSnap = sealSnapshot(createCreature('p'), 7, '玩家');
    const save: EconomySave = { snapshots: [playerSnap] };
    const a = pickOpponent(save, 12345);
    expect(a.pool).toBe('peak');
    expect(pickOpponent(save, 12345)).toEqual(a);
    const b = pickOpponent(save, 12345, a.id);
    expect(b.id).not.toBe(a.id);
  });

  it('没有玩家快照时退化到初级池', () => {
    const opp = pickOpponent({}, 0);
    expect(opp.pool).toBe('novice');
  });
});
