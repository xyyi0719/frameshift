import { describe, expect, it } from 'vitest';
import {
  LOOT_ROUNDS_PER_STAGE,
  STAGE1_ENCOUNTERS,
  STAGE2_ENCOUNTERS,
  STAGE3_ENCOUNTERS,
  STAGE4_ENCOUNTERS,
  STAGE5_ENCOUNTERS,
  STAGE6_ENCOUNTERS,
  STAGE7_ENCOUNTERS,
  STAGE8_ENCOUNTERS,
  SIPHON_BANK_SOURCE,
  SIPHON_HEAL_RATIO,
  SIPHON_SHIELD_RATIO,
  buildLootOptions,
  createCreature,
  isBossLootRound,
} from '../src/core';
import type { Creature, LootOption } from '../src/core';

function withParts(slots: Partial<Record<keyof Creature['slots'], { defId: string; level: 1 | 2 | 3 }[]>>): Creature {
  const c = createCreature('loot-test');
  for (const [slot, list] of Object.entries(slots)) {
    c.slots[slot as keyof Creature['slots']] = list ?? [];
  }
  return c;
}

function kinds(options: readonly LootOption[]): string[] {
  return options.map((o) => o.kind);
}

describe('buildLootOptions（P-058 3 次三选一 + 基因汲取）', () => {
  it('每关固定 3 次；第 3 次是 BOSS 专属', () => {
    expect(LOOT_ROUNDS_PER_STAGE).toBe(3);
    expect(isBossLootRound(1)).toBe(false);
    expect(isBossLootRound(2)).toBe(false);
    expect(isBossLootRound(3)).toBe(true);
  });

  it('四个已上线关卡都恰好 3 次三选一：2 小怪波 + 1 BOSS', () => {
    for (const stage of [
      STAGE1_ENCOUNTERS,
      STAGE2_ENCOUNTERS,
      STAGE3_ENCOUNTERS,
      STAGE4_ENCOUNTERS,
  STAGE5_ENCOUNTERS,
  STAGE6_ENCOUNTERS,
  STAGE7_ENCOUNTERS,
  STAGE8_ENCOUNTERS,
    ]) {
      const loots = stage.filter((e) => e.triggersLoot);
      expect(loots).toHaveLength(3);
      expect(loots[loots.length - 1].isBoss).toBe(true);
      expect(loots.slice(0, 2).every((e) => !e.isBoss)).toBe(true);
      for (const enc of loots) expect(enc.dropPool?.length ?? 0).toBeGreaterThanOrEqual(3);
    }
  });

  it('正常装配：最多 3 个零件 + 常驻 3 个转化选项，数值正确', () => {
    const drops = ['legs.frog', 'beak.croc', 'wings.crab', 'body.puffer', 'tail.ankylo'];
    const options = buildLootOptions(createCreature(), drops, { seed: 123 });
    const parts = options.filter((o) => o.kind === 'part');
    expect(parts).toHaveLength(3);
    for (const part of parts) expect(part.def).toBeDefined();

    const siphon = options.find((o) => o.kind === 'siphon');
    const shield = options.find((o) => o.kind === 'shield');
    const bank = options.find((o) => o.kind === 'bank');
    expect(siphon?.effect?.healRatio).toBe(SIPHON_HEAL_RATIO);
    expect(shield?.effect?.shieldRatio).toBe(SIPHON_SHIELD_RATIO);
    expect(bank?.effect?.source).toBe(SIPHON_BANK_SOURCE);
    expect(siphon?.effect?.healRatio).toBe(0.3);
    expect(shield?.effect?.shieldRatio).toBe(0.25);
    expect(bank?.effect?.source).toBe(15);
  });

  it('已满 3 阶的零件被过滤，不硬塞不能用的件', () => {
    const creature = withParts({ legs: [{ defId: 'legs.frog', level: 3 }] });
    const options = buildLootOptions(creature, ['legs.frog', 'beak.croc'], { seed: 1 });
    const partIds = options.filter((o) => o.kind === 'part').map((o) => o.def?.id);
    expect(partIds).not.toContain('legs.frog');
    expect(partIds).toContain('beak.croc');
    expect(options.filter((o) => o.kind !== 'part')).toHaveLength(3);
  });

  it('躯干已满 3 拼色：新躯干被过滤，转化选项仍在', () => {
    const creature = withParts({
      body: [
        { defId: 'body.turtle', level: 1 },
        { defId: 'body.hedgehog', level: 1 },
        { defId: 'body.puffer', level: 1 },
      ],
    });
    const options = buildLootOptions(creature, ['body.swift', 'body.iron'], { seed: 2 });
    expect(options.filter((o) => o.kind === 'part')).toHaveLength(0);
    expect(options.map((o) => o.kind)).toEqual(['siphon', 'shield', 'bank']);
  });

  it('空掉落池只返回 3 个转化选项', () => {
    const options = buildLootOptions(createCreature(), [], { seed: 3 });
    expect(kinds(options)).toEqual(['siphon', 'shield', 'bank']);
  });

  it('同 seed 结果确定；BOSS 专属零件优先放入', () => {
    const drops = ['legs.frog', 'beak.croc', 'wings.crab'];
    const a = buildLootOptions(createCreature(), drops, { seed: 99, round: 3 });
    const b = buildLootOptions(createCreature(), drops, { seed: 99, round: 3 });
    expect(a).toEqual(b);

    const withSignature = buildLootOptions(createCreature(), drops, {
      seed: 5,
      round: 3,
      signatureDrop: 'beak.croc',
    });
    expect(withSignature.find((o) => o.kind === 'part')?.def?.id).toBe('beak.croc');
    expect(withSignature.filter((o) => o.kind === 'part')).toHaveLength(3);
  });

  it('非法/重复 drop id 被忽略', () => {
    const options = buildLootOptions(
      createCreature(),
      ['nope', 'legs.frog', 'legs.frog'],
      { seed: 4 },
    );
    const parts = options.filter((o) => o.kind === 'part');
    expect(parts).toHaveLength(1);
    expect(parts[0].def?.id).toBe('legs.frog');
  });
});
