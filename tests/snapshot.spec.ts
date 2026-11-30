import { describe, expect, it } from 'vitest';
import {
  createCreature,
  detectStyle,
  poolFor,
  practiceBuildFor,
  sealSnapshot,
  validateSnapshot,
} from '../src/core';
import type { Creature } from '../src/core';

function withParts(spec: Partial<Record<keyof Creature['slots'], { defId: string; level: 1 | 2 | 3 }[]>>): Creature {
  const c = createCreature('snap-test');
  for (const [slot, list] of Object.entries(spec)) {
    c.slots[slot as keyof Creature['slots']] = list ?? [];
  }
  return c;
}

describe('snapshot 封存 / 分池 / 风格 / 校验', () => {
  it('poolFor：1-3 初级、4-6 进阶、7-8 巅峰', () => {
    expect([1, 3].map(poolFor)).toEqual(['novice', 'novice']);
    expect([4, 6].map(poolFor)).toEqual(['advanced', 'advanced']);
    expect([7, 8].map(poolFor)).toEqual(['peak', 'peak']);
    expect(poolFor(99)).toBe('peak');
  });

  it('sealSnapshot：记录装配与指纹，不包含走位输入', () => {
    const c = withParts({
      body: [{ defId: 'body.turtle', level: 2 }],
      beak: [{ defId: 'beak.croc', level: 1 }],
    });
    const snap = sealSnapshot(c, 4, ' 铁龟测试鸡 ');
    expect(snap.v).toBe(1);
    expect(snap.owner).toBe('player');
    expect(snap.name).toBe(' 铁龟测试鸡 ');
    expect(snap.stageNumber).toBe(4);
    expect(snap.pool).toBe('advanced');
    expect(snap.contentHash).toMatch(/^[0-9a-f]{8}$/);
    expect(snap.creature).not.toBe(c);
    expect(snap).not.toHaveProperty('inputs');
    expect(snap).not.toHaveProperty('manual');

    const same = sealSnapshot(c, 4, '另一个名字');
    expect(same.contentHash).toBe(snap.contentHash);
    expect(same.id).toBe(snap.id);
    const different = sealSnapshot(c, 5, '另一个名字');
    expect(different.contentHash).toBe(snap.contentHash);
    expect(different.id).not.toBe(snap.id);
  });

  it('detectStyle：制空 / 重甲 / 近战识别', () => {
    expect(detectStyle(practiceBuildFor(4, 0))).toBe('sky_turret');
    expect(detectStyle(practiceBuildFor(7, 0))).toBe('armor_counter');
    expect(detectStyle(practiceBuildFor(1, 3))).toBe('melee_rush');
  });

  it('validateSnapshot：合法快照通过；零件/槽位/阶数/躯干上限错误码', () => {
    const ok = sealSnapshot(withParts({ body: [{ defId: 'body.turtle', level: 1 }] }), 1, '合法');
    expect(validateSnapshot(ok)).toEqual({ ok: true, snapshot: ok });

    expect(validateSnapshot(null)).toEqual({ ok: false, code: 'invalid_shape' });
    expect(validateSnapshot({ ...ok, v: 2 })).toEqual({ ok: false, code: 'bad_version' });
    expect(validateSnapshot({ ...ok, stageNumber: 9 })).toEqual({ ok: false, code: 'bad_stage' });
    expect(validateSnapshot({ ...ok, pool: 'peak' })).toEqual({ ok: false, code: 'bad_pool' });
    expect(validateSnapshot({ ...ok, owner: 'nobody' })).toEqual({ ok: false, code: 'bad_owner' });

    const badPart = withParts({ body: [{ defId: 'nope', level: 1 }] });
    const badPartResult = validateSnapshot(sealSnapshot(badPart, 1, 'x'));
    expect(badPartResult.ok).toBe(false);
    if (!badPartResult.ok) expect(badPartResult.code).toBe('bad_part');

    const mismatch = withParts({ legs: [{ defId: 'body.turtle', level: 1 }] });
    const mismatchResult = validateSnapshot(sealSnapshot(mismatch, 1, 'x'));
    expect(mismatchResult.ok).toBe(false);
    if (!mismatchResult.ok) expect(mismatchResult.code).toBe('slot_mismatch');

    const badLevel = withParts({ body: [{ defId: 'body.turtle', level: 9 as 1 }] });
    const badLevelResult = validateSnapshot(sealSnapshot(badLevel, 1, 'x'));
    expect(badLevelResult.ok).toBe(false);
    if (!badLevelResult.ok) expect(badLevelResult.code).toBe('bad_level');

    const fourBodies = withParts({
      body: [
        { defId: 'body.turtle', level: 1 },
        { defId: 'body.hedgehog', level: 1 },
        { defId: 'body.puffer', level: 1 },
        { defId: 'body.swift', level: 1 },
      ],
    });
    const fourResult = validateSnapshot(sealSnapshot(fourBodies, 1, 'x'));
    expect(fourResult.ok).toBe(false);
    if (!fourResult.ok) expect(fourResult.code).toBe('too_many_body');
  });
});
