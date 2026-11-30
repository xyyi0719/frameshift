import { describe, expect, it } from 'vitest';
import {
  BASE_ATK,
  BASE_CAPACITY,
  BASE_HP,
  DIVISIONS,
  PART_DEFS,
  PART_LV3_EFFECTS,
  STAGE1_ENCOUNTERS,
  STAGE2_ENCOUNTERS,
  STAGE3_ENCOUNTERS,
  STAGE4_ENCOUNTERS,
  STAGE5_ENCOUNTERS,
  STAGE6_ENCOUNTERS,
  STAGE7_ENCOUNTERS,
  STAGE8_ENCOUNTERS,
  SYNERGIES,
  applyMatch,
  apexLossMagnitude,
  apexWinDelta,
  createCreature,
  deriveStats,
  pveHit,
  resolveAttack,
} from '../src/core';
import type { Creature, PartInstance, SlotId, StageEncounter } from '../src/core';

function creature(slots: Partial<Record<SlotId, PartInstance[]>>): Creature {
  const c = createCreature('num09');
  for (const [slot, list] of Object.entries(slots)) c.slots[slot as SlotId] = list ?? [];
  return c;
}

function stats(slots: Partial<Record<SlotId, PartInstance[]>>) {
  return deriveStats(creature(slots), PART_DEFS, SYNERGIES);
}

describe('09 §2 基准与推导', () => {
  it('裸鸡：HP100 / ATK10 / DEF0 / SPD100 / CAPACITY14', () => {
    const s = stats({});
    expect(BASE_HP).toBe(100);
    expect(BASE_ATK).toBe(10);
    expect(BASE_CAPACITY).toBe(14);
    expect(s).toMatchObject({ hp: 100, atk: 10, def: 0, spd: 100, mass: 0, capacity: 14 });
  });

  it('bodySize 提升容量；叠阶 1.35 / 1.75；躯干拼色 1/2/3 折算', () => {
    const one = stats({ body: [{ defId: 'body.swift', level: 1 }] });
    expect(one.capacity).toBe(18);
    expect(one.hp).toBe(120);

    const lv2 = stats({ body: [{ defId: 'body.turtle', level: 2 }] });
    expect(lv2.hp).toBe(174); // 100 + round(55*1.35)=74
    expect(lv2.capacity).toBe(26);

    const two = stats({
      body: [
        { defId: 'body.swift', level: 1 },
        { defId: 'body.turtle', level: 1 },
      ],
    });
    expect(two.capacity).toBe(24); // 14 + (1+3)*0.65*4
    expect(two.mass).toBeCloseTo(7.2, 6); // (1+8)*0.8
    expect(two.hp).toBe(149); // 100 + round(20*.65)+round(55*.65)=149

    const three = stats({
      body: [
        { defId: 'body.swift', level: 1 },
        { defId: 'body.turtle', level: 1 },
        { defId: 'body.hedgehog', level: 1 },
      ],
    });
    expect(three.capacity).toBe(26); // 14 + 1+3+2=6 * .5 *4 =26
    expect(three.mass).toBeCloseTo(9.75, 6); // (1+8+4)*.75
  });

  it('黄金王冠按阶数 1.08 / 1.12 / 1.16 放大 HP/ATK/DEF', () => {
    const lv1 = stats({ crest: [{ defId: 'crest.crown', level: 1 }] });
    expect(lv1.hp).toBe(130); // (100+20)*1.08
    const lv3 = stats({ crest: [{ defId: 'crest.crown', level: 3 }] });
    expect(lv3.hp).toBe(157); // (100+35)*1.16
  });

  it('全量 36 件与 Lv3 质变文案齐全', () => {
    expect(PART_DEFS).toHaveLength(36);
    expect(Object.keys(PART_LV3_EFFECTS)).toHaveLength(36);
    for (const def of PART_DEFS) expect(PART_LV3_EFFECTS[def.id]?.length ?? 0).toBeGreaterThan(0);
    expect(PART_DEFS.find((p) => p.id === 'body.turtle')).toMatchObject({
      tier: 2,
      size: 3,
      mass: 8,
      stats: { hp: 55, def: 11, spd: -6 },
    });
    expect(PART_DEFS.find((p) => p.id === 'beak.cannon')).toMatchObject({
      tier: 3,
      size: 2,
      mass: 3,
      stats: { atk: 11 },
      canHitAir: true,
    });
  });
});

describe('09 §4.3 组合数值', () => {
  it('火箭头槌 ATK×1.20 + SPD+15', () => {
    const s = stats({
      wings: [{ defId: 'wings.jetpack', level: 1 }],
      crest: [{ defId: 'crest.rhino', level: 1 }],
    });
    expect(s.combos).toContain('combo_rocket_headbutt');
    expect(s.atk).toBe(30); // (10 + 6 + 9) * 1.2
  });

  it('移动铁桶堡垒 HP×1.18 / DEF+8', () => {
    const s = stats({
      body: [{ defId: 'body.turtle', level: 1 }],
      wings: [{ defId: 'wings.shield', level: 1 }],
      legs: [{ defId: 'legs.elephant', level: 1 }],
    });
    expect(s.combos).toContain('combo_iron_fortress');
    expect(s.hp).toBe(266); // (100+55+35+35)*1.18 = 265.5
    expect(s.def).toBe(39); // 11+12+8+8
  });

  it('带刺弹力球 HP+25 / 反甲铁龟 DEF+6', () => {
    const spiky = stats({
      body: [
        { defId: 'body.puffer', level: 1 },
        { defId: 'body.hedgehog', level: 1 },
      ],
    });
    expect(spiky.combos).toContain('combo_spiky_puffer');
    expect(spiky.hp).toBe(187); // 100 + 39 + 23 + 25
    expect(spiky.hp).toBeGreaterThan(100);

    const thorn = stats({
      body: [
        { defId: 'body.turtle', level: 1 },
        { defId: 'body.hedgehog', level: 1 },
      ],
    });
    expect(thorn.combos).toContain('combo_thorn_turtle');
    expect(thorn.def).toBe(16); // round(11*.65)+round(5*.65)+6
  });
});

describe('09 §5.1 8 关 BOSS 数值', () => {
  it('8 关关底 HP/ATK/DEF 对表', () => {
    const expected: [readonly StageEncounter[], number, number, number][] = [
      [STAGE1_ENCOUNTERS, 190, 12, 2],
      [STAGE2_ENCOUNTERS, 280, 14, 12],
      [STAGE3_ENCOUNTERS, 360, 19, 6],
      [STAGE4_ENCOUNTERS, 420, 21, 7],
      [STAGE5_ENCOUNTERS, 500, 23, 9],
      [STAGE6_ENCOUNTERS, 620, 27, 13],
      [STAGE7_ENCOUNTERS, 740, 30, 14],
      [STAGE8_ENCOUNTERS, 920, 34, 16],
    ];
    for (const [list, hp, atk, def] of expected) {
      const boss = list[list.length - 1];
      expect(boss.isBoss).toBe(true);
      expect([boss.hp, boss.atk, boss.def]).toEqual([hp, atk, def]);
    }
  });
});

describe('09 §6.1 段位积分与关档衰减', () => {
  it('7 段位基础胜/负/连胜分对表', () => {
    expect(DIVISIONS.map((d) => [d.win, d.loss, d.streakBonus])).toEqual([
      [30, 0, 10],
      [26, 10, 8],
      [25, 14, 8],
      [24, 18, 8],
      [22, 20, 6],
      [20, 22, 5],
      [20, 22, 0],
    ]);
  });

  it('关档池衰减：铁羽初级半额、奇美拉初级零、机甲进阶半额、霸主非巅峰零', () => {
    const iron = applyMatch({ rank: { score: 600 } }, 'win', { pool: 'novice' });
    expect(iron.delta).toBe(13); // round(25*.5)
    const chimera = applyMatch({ rank: { score: 1000 } }, 'win', { pool: 'novice' });
    expect(chimera.delta).toBe(0);
    const mecha = applyMatch({ rank: { score: 1500 } }, 'win', { pool: 'advanced' });
    expect(mecha.delta).toBe(11); // 22*.5
    const overlord = applyMatch({ rank: { score: 2000 } }, 'win', { pool: 'advanced' });
    expect(overlord.delta).toBe(0);
    const apexNovice = applyMatch({ rank: { score: 2500 } }, 'win', { pool: 'novice' });
    expect(apexNovice.delta).toBe(0);
  });

  it('巅峰榜 Elo：越强对手胜分越高；输给弱者扣更多', () => {
    expect(apexWinDelta(2500, 2650)).toBe(28);
    expect(apexWinDelta(2500, 2350)).toBe(12);
    expect(apexLossMagnitude(2500, 2650)).toBe(12);
    expect(apexLossMagnitude(2500, 2350)).toBe(28);
    const win = applyMatch({ rank: { score: 2500 } }, 'win', { pool: 'peak', opponentScore: 2700 });
    expect(win.delta).toBe(28);
    const lose = applyMatch({ rank: { score: 2500 } }, 'lose', { pool: 'peak', opponentScore: 2300 });
    expect(lose.delta).toBe(-28);
  });
});

describe('pveHit 与 resolveAttack 同管线', () => {
  it('普通命中、对空 Miss、25s 过载', () => {
    const normal = pveHit(
      'player',
      {
        attacker: { stats: { atk: 100 } },
        target: { stats: { def: 0, hp: 100 }, maxHp: 100 },
      },
      () => 0.99,
    );
    expect(normal).toEqual(
      resolveAttack(
        { atk: 100, targetDef: 0, targetHp: 100, targetMaxHp: 100 },
        { rng: () => 0.99, tick: 0, enrageMul: 1 },
      ),
    );

    const air = pveHit(
      'enemy',
      {
        attacker: { stats: { atk: 30 } },
        target: { stats: { def: 0, hp: 100 }, maxHp: 100, y: 1.2 },
      },
      () => 0.99,
    );
    expect(air.miss).toBe('air');

    const over = pveHit(
      'player',
      {
        attacker: { stats: { atk: 100 } },
        target: { stats: { def: 0, hp: 100 }, maxHp: 100 },
        tick: 780,
      },
      () => 0.99,
    );
    expect(over.final).toBeGreaterThan(100);
  });
});
