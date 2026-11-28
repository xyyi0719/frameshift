/**
 * 官方种子快照 → 练习模式「标准体验装」（A 负责）
 * ---------------------------------------------------------------
 * 数据照 docs/design-workbench/12_万坤封神榜自动AI决策树与官方种子快照库.md §4.1~§4.3。
 * 12 套原型按初级 / 进阶 / 巅峰三池；零件名 → id 以 src/data/parts.ts 为准。
 * 属我方解读（待用户确认）：把官方种子复用作练习体验装，按关卡档位取池、variant 轮换。
 */

import type { Creature, PartInstance, SlotId } from '../core/types';
import { createCreature } from '../core/creature';

export type PracticePool = 'beginner' | 'advanced' | 'peak';

export interface PracticePresetEntry {
  readonly slot: SlotId;
  readonly defId: string;
  readonly level: 1 | 2 | 3;
}

export interface PracticePreset {
  readonly id: string;
  readonly name: string;
  readonly style: string;
  readonly pool: PracticePool;
  readonly combo: string;
  readonly entries: readonly PracticePresetEntry[];
}

export const PRACTICE_PRESETS: readonly PracticePreset[] = [
  /* ---------------- 4.1 初级池（1-1 ~ 1-3） ---------------- */
  {
    id: 'seed_t1_hopper',
    name: '池塘跳跳蛙鸡',
    style: '跳跃机动',
    pool: 'beginner',
    combo: 'jump + regen + 高频连啄',
    entries: [
      { slot: 'body', defId: 'body.caterpillar', level: 1 },
      { slot: 'legs', defId: 'legs.frog', level: 2 },
      { slot: 'beak', defId: 'beak.woodpecker', level: 1 },
    ],
  },
  {
    id: 'seed_t1_spiky',
    name: '菜园刺球鸡',
    style: '反伤入门',
    pool: 'beginner',
    combo: 'thorns + dodge',
    entries: [
      { slot: 'body', defId: 'body.hedgehog', level: 2 },
      { slot: 'beak', defId: 'beak.woodpecker', level: 1 },
      { slot: 'crest', defId: 'crest.rabbit', level: 1 },
    ],
  },
  {
    id: 'seed_t1_turtle',
    name: '小龟硬壳鸡',
    style: '重甲入门',
    pool: 'beginner',
    combo: 'heavy_armor + knockback',
    entries: [
      { slot: 'body', defId: 'body.turtle', level: 1 },
      { slot: 'tail', defId: 'tail.ankylo', level: 1 },
      { slot: 'wings', defId: 'wings.mantis', level: 1 },
    ],
  },
  {
    id: 'seed_t1_croc',
    name: '河湾暴躁鳄鸡',
    style: '重咬爆发',
    pool: 'beginner',
    combo: 'heavy_bite + armor_pierce + 弹飞',
    entries: [
      { slot: 'body', defId: 'body.puffer', level: 1 },
      { slot: 'beak', defId: 'beak.croc', level: 2 },
      { slot: 'wings', defId: 'wings.crab', level: 1 },
    ],
  },

  /* ---------------- 4.2 进阶池（1-4 ~ 1-6） ---------------- */
  {
    id: 'seed_t2_air',
    name: '林冠滑翔狙击鸡',
    style: '制空炮台',
    pool: 'advanced',
    combo: '【高空制空炮台】',
    entries: [
      { slot: 'body', defId: 'body.swift', level: 2 },
      { slot: 'wings', defId: 'wings.dragonfly', level: 2 },
      { slot: 'beak', defId: 'beak.chameleon', level: 2 },
      { slot: 'legs', defId: 'legs.frog', level: 1 },
      { slot: 'crest', defId: 'crest.rabbit', level: 1 },
    ],
  },
  {
    id: 'seed_t2_bouncer',
    name: '带刺河豚弹球鸡',
    style: '双拼色反伤',
    pool: 'advanced',
    combo: '【带刺弹力球】+ 断尾保命',
    entries: [
      { slot: 'body', defId: 'body.puffer', level: 2 },
      { slot: 'body', defId: 'body.hedgehog', level: 2 },
      { slot: 'legs', defId: 'legs.octopus', level: 1 },
      { slot: 'beak', defId: 'beak.croc', level: 1 },
      { slot: 'tail', defId: 'tail.gecko', level: 1 },
    ],
  },
  {
    id: 'seed_t2_venom',
    name: '毒沼潜行老六鸡',
    style: '施毒闪避',
    pool: 'advanced',
    combo: 'poison 真伤 + 高闪避 + 暴击',
    entries: [
      { slot: 'body', defId: 'body.caterpillar', level: 2 },
      { slot: 'tail', defId: 'tail.scorpion', level: 2 },
      { slot: 'crest', defId: 'crest.angler', level: 2 },
      { slot: 'legs', defId: 'legs.ostrich', level: 2 },
      { slot: 'beak', defId: 'beak.chameleon', level: 1 },
    ],
  },
  {
    id: 'seed_t2_rhino',
    name: '草原泥头车鸡',
    style: '高速冲撞',
    pool: 'advanced',
    combo: '极速拉近 + 犀牛破甲冲锋 + 甩鼻控距',
    entries: [
      { slot: 'body', defId: 'body.turtle', level: 1 },
      { slot: 'body', defId: 'body.swift', level: 1 },
      { slot: 'legs', defId: 'legs.ostrich', level: 2 },
      { slot: 'crest', defId: 'crest.rhino', level: 2 },
      { slot: 'beak', defId: 'beak.elephant', level: 2 },
      { slot: 'wings', defId: 'wings.bat', level: 1 },
    ],
  },

  /* ---------------- 4.3 巅峰池（1-7 ~ 1-8） ---------------- */
  {
    id: 'seed_t3_fortress',
    name: '三拼色反甲堡垒坤',
    style: '重甲反伤极',
    pool: 'peak',
    combo: '【移动铁桶堡垒】+【反甲铁龟】',
    entries: [
      { slot: 'body', defId: 'body.turtle', level: 3 },
      { slot: 'body', defId: 'body.hedgehog', level: 2 },
      { slot: 'body', defId: 'body.iron', level: 2 },
      { slot: 'wings', defId: 'wings.shield', level: 3 },
      { slot: 'legs', defId: 'legs.elephant', level: 2 },
      { slot: 'beak', defId: 'beak.croc', level: 2 },
      { slot: 'tail', defId: 'tail.gecko', level: 2 },
      { slot: 'crest', defId: 'crest.deer', level: 2 },
    ],
  },
  {
    id: 'seed_t3_sky',
    name: '苍穹制导炮台坤',
    style: '制空远程极',
    pool: 'peak',
    combo: '【高空制空炮台】+【全图制导锁定】',
    entries: [
      { slot: 'body', defId: 'body.swift', level: 3 },
      { slot: 'body', defId: 'body.caterpillar', level: 2 },
      { slot: 'wings', defId: 'wings.jetpack', level: 3 },
      { slot: 'beak', defId: 'beak.cannon', level: 3 },
      { slot: 'crest', defId: 'crest.radar', level: 3 },
      { slot: 'tail', defId: 'tail.tesla', level: 2 },
      { slot: 'legs', defId: 'legs.spring', level: 2 },
    ],
  },
  {
    id: 'seed_t3_rocket',
    name: '星际火箭头槌坤',
    style: '爆发突进极',
    pool: 'peak',
    combo: '【火箭头槌】+ 喷气碎甲一击',
    entries: [
      { slot: 'body', defId: 'body.iron', level: 2 },
      { slot: 'body', defId: 'body.swift', level: 2 },
      { slot: 'wings', defId: 'wings.jetpack', level: 3 },
      { slot: 'crest', defId: 'crest.rhino', level: 3 },
      { slot: 'beak', defId: 'beak.croc', level: 3 },
      { slot: 'legs', defId: 'legs.ostrich', level: 2 },
      { slot: 'tail', defId: 'tail.propeller', level: 2 },
    ],
  },
  {
    id: 'seed_t3_grinder',
    name: '赛博电锯毒绞坤',
    style: '破甲真伤极',
    pool: 'peak',
    combo: '【贴脸绞肉机】+ 双破甲 + 5 层剧毒爆发',
    entries: [
      { slot: 'body', defId: 'body.caterpillar', level: 2 },
      { slot: 'body', defId: 'body.puffer', level: 2 },
      { slot: 'legs', defId: 'legs.octopus', level: 3 },
      { slot: 'beak', defId: 'beak.chainsaw', level: 3 },
      { slot: 'wings', defId: 'wings.crab', level: 2 },
      { slot: 'tail', defId: 'tail.scorpion', level: 3 },
      { slot: 'crest', defId: 'crest.crown', level: 2 },
    ],
  },
];

function poolForStage(stageNumber: number): PracticePool {
  const n = Math.round(stageNumber);
  if (n <= 3) return 'beginner';
  if (n <= 6) return 'advanced';
  return 'peak';
}

/** 取某关档的练习体验装；variant 在池内轮换。 */
export function practiceBuildFor(stageNumber: number, variant = 0): Creature {
  const pool = poolForStage(stageNumber);
  const presets = PRACTICE_PRESETS.filter((preset) => preset.pool === pool);
  const index = Math.abs(Math.floor(Number.isFinite(variant) ? variant : 0)) % presets.length;
  const preset = presets[index];
  const creature = createCreature(`practice-${preset.id}`, 3);
  const slots = creature.slots as Record<SlotId, PartInstance[]>;
  for (const entry of preset.entries) {
    slots[entry.slot].push({ defId: entry.defId, level: entry.level });
  }
  return creature;
}
