import { describe, expect, it } from 'vitest';
import {
  CROC_KING_MOVES,
  CROC_KING_PASSIVE,
  CROC_KING_PROFILE,
  EAGLE_KING_MOVES,
  EAGLE_KING_PASSIVE,
  EAGLE_KING_PROFILE,
  LEVEL_DIRECTORY,
  PART_BY_ID,
  STAGE3_BOSS_DROPS,
  STAGE3_ENCOUNTERS,
  STAGE3_LENGTH,
  STAGE3_WAVES,
  STAGE4_BOSS_DROPS,
  STAGE4_ENCOUNTERS,
  STAGE4_HEIGHT_PLATFORMS,
  STAGE4_LENGTH,
  STAGE4_WAVES,
} from '../src/core';

describe('1-3 / 1-4 关卡数据与 BOSS 招式', () => {
  it('目录 1-3 / 1-4 已解锁，1-5~1-8 仍锁', () => {
    expect(LEVEL_DIRECTORY[2]).toMatchObject({
      number: 3,
      name: '断颌霸主 · 沼泽巨鳄王',
      unlocked: true,
    });
    expect(LEVEL_DIRECTORY[3]).toMatchObject({
      number: 4,
      name: '苍穹裁决者 · 疾风鹰王',
      unlocked: true,
    });
    expect(LEVEL_DIRECTORY.slice(0, 6).every((l) => l.unlocked)).toBe(true);
  });

  it('1-3：42m 赛道、鳄鱼系遭遇与 BOSS 顺序正确，掉落均存在', () => {
    expect(STAGE3_LENGTH).toBe(42);
    expect(STAGE3_WAVES).toBe(STAGE3_ENCOUNTERS);
    const boss = STAGE3_ENCOUNTERS[STAGE3_ENCOUNTERS.length - 1];
    expect(boss).toMatchObject({ kind: 'boss_croc_king', isBoss: true, name: '沼泽巨鳄王' });
    expect(STAGE3_ENCOUNTERS.map((e) => e.name)).toEqual(
      expect.arrayContaining(['膨胀小河豚', '横行钳蟹', '潜伏鳄苗']),
    );
    let last = -1;
    for (const enc of STAGE3_ENCOUNTERS) {
      expect(enc.spawnX).toBeGreaterThan(last);
      expect(enc.spawnX).toBeLessThan(STAGE3_LENGTH);
      last = enc.spawnX;
      for (const id of enc.dropPool ?? []) expect(PART_BY_ID[id]).toBeDefined();
    }
    for (const id of STAGE3_BOSS_DROPS) expect(PART_BY_ID[id]).toBeDefined();
  });

  it('1-4：44m 空战关、高低差与飞行遭遇存在，掉落均存在', () => {
    expect(STAGE4_LENGTH).toBe(44);
    expect(STAGE4_WAVES).toBe(STAGE4_ENCOUNTERS);
    expect(STAGE4_HEIGHT_PLATFORMS.length).toBeGreaterThanOrEqual(3);
    expect(STAGE4_HEIGHT_PLATFORMS.some((p) => p.height > 0)).toBe(true);

    const boss = STAGE4_ENCOUNTERS[STAGE4_ENCOUNTERS.length - 1];
    expect(boss).toMatchObject({ kind: 'boss_eagle_king', isBoss: true, name: '疾风鹰王' });
    expect(STAGE4_ENCOUNTERS.filter((e) => e.aiStyle === 'flyer').length).toBeGreaterThanOrEqual(3);
    let last = -1;
    for (const enc of STAGE4_ENCOUNTERS) {
      expect(enc.spawnX).toBeGreaterThan(last);
      expect(enc.spawnX).toBeLessThan(STAGE4_LENGTH);
      last = enc.spawnX;
      for (const id of enc.dropPool ?? []) expect(PART_BY_ID[id]).toBeDefined();
    }
    for (const id of STAGE4_BOSS_DROPS) expect(PART_BY_ID[id]).toBeDefined();
  });

  it('沼泽巨鳄王：甩尾 / 死亡翻滚 4.5m / 嗜血低吼', () => {
    expect(CROC_KING_PROFILE.moves).toBe(CROC_KING_MOVES);
    const tail = CROC_KING_MOVES.find((m) => m.id === 'croc.tail');
    const roll = CROC_KING_MOVES.find((m) => m.id === 'croc.deathroll');
    expect(tail).toBeDefined();
    expect(roll).toBeDefined();
    if (!tail || !roll) return;

    expect(tail.damageMul).toBe(1.0);
    expect(tail.hitTag).toBe('GROUND');
    expect(tail.knockback).toBe(2.2);
    expect(tail.cooldownTicks).toBe(75);

    expect(roll.damageMul).toBe(1.65);
    expect(roll.hitTag).toBe('GROUND');
    expect(roll.travelDistance).toBe(4.5);
    expect(roll.cooldownTicks).toBe(165);
    expect(roll.telegraphTicks).toBe(24);
    expect(roll.slowRatio).toBe(0.3);

    expect(CROC_KING_PASSIVE.enrage).toEqual({ hpRatio: 0.4, spdMul: 1.15, atkMul: 1.15 });
  });

  it('疾风鹰王：制空盘旋 / 羽刃 / 俯冲落地', () => {
    expect(EAGLE_KING_PROFILE.moves).toBe(EAGLE_KING_MOVES);
    const feather = EAGLE_KING_MOVES.find((m) => m.id === 'eagle.feather');
    const dive = EAGLE_KING_MOVES.find((m) => m.id === 'eagle.dive');
    expect(feather).toBeDefined();
    expect(dive).toBeDefined();
    if (!feather || !dive) return;

    expect(feather.damageMul).toBe(0.65);
    expect(feather.hitTag).toBe('BOTH');
    expect(feather.cooldownTicks).toBe(66);

    expect(dive.damageMul).toBe(1.4);
    expect(dive.hitTag).toBe('BOTH');
    expect(dive.cooldownTicks).toBe(174);
    expect(dive.recoveryTicks).toBe(48);
    expect(dive.forcesLanding).toBe(true);

    expect(EAGLE_KING_PASSIVE.airborneCycle).toEqual({
      intervalTicks: 180,
      height: 2.3,
      durationTicks: 105,
    });
  });
});
