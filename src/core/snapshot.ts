/**
 * 成型快照（A 负责，05 §5 / 08 §2 / 12 §2）
 * ---------------------------------------------------------------
 * 快照只记录装配、阶数、造型微调与关档/风格标签，不含任何走位输入。
 * 纯函数：封存 / 分池 / 风格识别 / 合法性校验。
 */

import type { Creature, SlotId } from './types';
import { SLOT_IDS } from './types';
import { PART_BY_ID } from '../data/parts';
import { MAX_BODY_FUSION } from './creature';
import { cloneCreature } from './creature';
import { deriveStats } from './stats';
import { PART_DEFS } from '../data/parts';
import { SYNERGIES } from './synergies';

export type SnapshotPool = 'novice' | 'advanced' | 'peak';
export type SnapshotOwner = 'player' | 'official';

export type CombatStyle = 'sky_turret' | 'kite' | 'jump_rush' | 'melee_rush' | 'armor_counter';

export const STYLE_LABELS: Readonly<Record<CombatStyle, { zh: string; en: string }>> = {
  sky_turret: { zh: '制空炮台型', en: 'Sky Turret' },
  kite: { zh: '远程风筝型', en: 'Kite' },
  jump_rush: { zh: '跳跃机动型', en: 'Jump Rush' },
  melee_rush: { zh: '近战突进型', en: 'Melee Rush' },
  armor_counter: { zh: '重甲盾反型', en: 'Armor Counter' },
};

const STYLE_ORDER: readonly CombatStyle[] = [
  'sky_turret',
  'kite',
  'jump_rush',
  'melee_rush',
  'armor_counter',
];

export interface CreatureSnapshot {
  v: 1;
  id: string;
  name: string;
  owner: SnapshotOwner;
  creature: Creature;
  /** 封存时所在关（1~8）。 */
  stageNumber: number;
  pool: SnapshotPool;
  style: string;
  /** 配置指纹，P-066。 */
  contentHash: string;
}

export function poolFor(stageNumber: number): SnapshotPool {
  const n = Math.max(1, Math.min(8, Math.round(stageNumber)));
  if (n <= 3) return 'novice';
  if (n <= 6) return 'advanced';
  return 'peak';
}

function hashString(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** 配置指纹：槽位顺序固定 + 零件 id/阶数 + 造型微调。 */
export function contentHashOf(creature: Creature): string {
  const parts: string[] = [];
  for (const slot of SLOT_IDS) {
    const list = creature.slots[slot] ?? [];
    parts.push(`${slot}:${list.map((p) => `${p.defId}@${p.level}`).join(',')}`);
    const tweak = creature.tweaks?.[slot];
    if (tweak) {
      parts.push(
        `t:${tweak.offset.join('/')}|${tweak.rotation.join('/')}|${tweak.scale.toFixed(3)}`,
      );
    }
  }
  return hashString(`${creature.v}|${parts.join(';')}|skin:${creature.skin ?? ''}`);
}

/** 按 12 §2 的倾向分识别 5 大风格；同分按文档顺序。 */
export function detectStyle(creature: Creature): CombatStyle {
  const stats = deriveStats(creature, PART_DEFS, SYNERGIES);
  const traits = new Set(stats.traits);
  const combos = new Set(stats.combos);

  const scores: Record<CombatStyle, number> = {
    sky_turret: 0,
    kite: 0,
    jump_rush: 0,
    melee_rush: 0,
    armor_counter: 0,
  };

  // ① 制空炮台型：canGlide +3 / ranged +3 / sky_turret +4 / air_strike +2。
  if (stats.flags.canGlide) scores.sky_turret += 3;
  if (traits.has('ranged')) scores.sky_turret += 3;
  if (combos.has('combo_sky_turret')) scores.sky_turret += 4;
  if (traits.has('air_strike')) scores.sky_turret += 2;

  // ② 远程风筝型：ranged +3 / tesla_zap +2 / knockback +2 / guaranteed_lock +3。
  if (traits.has('ranged')) scores.kite += 3;
  if (traits.has('tesla_zap')) scores.kite += 2;
  if (traits.has('knockback')) scores.kite += 2;
  if (traits.has('radar_lock') || combos.has('combo_radar_lock')) scores.kite += 3;

  // ③ 跳跃机动型：super_jump +4 / jump +3 / land_shock +3 / dodge +2。
  if (traits.has('super_jump')) scores.jump_rush += 4;
  if (traits.has('jump')) scores.jump_rush += 3;
  if (traits.has('land_shock')) scores.jump_rush += 3;
  if (traits.has('dodge')) scores.jump_rush += 2;

  // ④ 近战突进型：rocket_headbutt +4 / meat_grinder +4 / fast_hit +2 /
  //    heavy_bite +2 / armor_pierce +2 / charge_horn +2。
  if (combos.has('combo_rocket_headbutt')) scores.melee_rush += 4;
  if (combos.has('combo_meat_grinder')) scores.melee_rush += 4;
  if (traits.has('fast_hit')) scores.melee_rush += 2;
  if (traits.has('heavy_bite')) scores.melee_rush += 2;
  if (traits.has('armor_pierce')) scores.melee_rush += 2;
  if (traits.has('charge_horn')) scores.melee_rush += 2;

  // ⑤ 重甲盾反型：iron_fortress +4 / thorn_turtle +3 / shield_block +3 /
  //    heavy_armor +2 / thorns +2。
  if (combos.has('combo_iron_fortress')) scores.armor_counter += 4;
  if (combos.has('combo_thorn_turtle')) scores.armor_counter += 3;
  if (traits.has('shield_block')) scores.armor_counter += 3;
  if (traits.has('heavy_armor')) scores.armor_counter += 2;
  if (traits.has('thorns')) scores.armor_counter += 2;

  let best: CombatStyle = 'melee_rush';
  let bestScore = -1;
  for (const style of STYLE_ORDER) {
    if (scores[style] > bestScore) {
      best = style;
      bestScore = scores[style];
    }
  }
  return best;
}

/** 封存快照；id 由内容 + 关 + 名称稳定生成。 */
export function sealSnapshot(creature: Creature, stageNumber: number, name: string): CreatureSnapshot {
  const pool = poolFor(stageNumber);
  const contentHash = contentHashOf(creature);
  return {
    v: 1,
    id: `snap-${contentHash}-${Math.max(1, Math.min(8, Math.round(stageNumber)))}`,
    name: typeof name === 'string' && name.trim() ? name : '未命名小鸡',
    owner: 'player',
    creature: cloneCreature(creature),
    stageNumber: Math.max(1, Math.min(8, Math.round(stageNumber))),
    pool,
    style: detectStyle(creature),
    contentHash,
  };
}

export type SnapshotError =
  | 'invalid_shape'
  | 'bad_version'
  | 'bad_stage'
  | 'bad_pool'
  | 'bad_owner'
  | 'bad_part'
  | 'slot_mismatch'
  | 'bad_level'
  | 'too_many_body';

export type SnapshotValidation =
  | { readonly ok: true; readonly snapshot: CreatureSnapshot }
  | { readonly ok: false; readonly code: SnapshotError };

/** 校验快照合法性；非法返回明确错误码。 */
export function validateSnapshot(raw: unknown): SnapshotValidation {
  if (typeof raw !== 'object' || raw === null) return { ok: false, code: 'invalid_shape' };
  const snap = raw as Record<string, unknown>;
  if (snap.v !== 1) return { ok: false, code: 'bad_version' };
  if (snap.owner !== 'player' && snap.owner !== 'official') return { ok: false, code: 'bad_owner' };
  const stage = typeof snap.stageNumber === 'number' ? snap.stageNumber : NaN;
  if (!Number.isFinite(stage) || stage < 1 || stage > 8) return { ok: false, code: 'bad_stage' };
  if (snap.pool !== 'novice' && snap.pool !== 'advanced' && snap.pool !== 'peak') {
    return { ok: false, code: 'bad_pool' };
  }
  if (snap.pool !== poolFor(stage)) return { ok: false, code: 'bad_pool' };

  const creature = snap.creature;
  if (typeof creature !== 'object' || creature === null) return { ok: false, code: 'invalid_shape' };
  const slots = (creature as Record<string, unknown>).slots;
  if (typeof slots !== 'object' || slots === null) return { ok: false, code: 'invalid_shape' };

  let total = 0;
  for (const slot of SLOT_IDS) {
    const list = (slots as Record<string, unknown>)[slot];
    if (!Array.isArray(list)) return { ok: false, code: 'invalid_shape' };
    for (const entry of list) {
      if (typeof entry !== 'object' || entry === null) return { ok: false, code: 'bad_part' };
      const part = entry as Record<string, unknown>;
      const def = typeof part.defId === 'string' ? PART_BY_ID[part.defId] : undefined;
      if (!def) return { ok: false, code: 'bad_part' };
      if (def.slot !== slot) return { ok: false, code: 'slot_mismatch' };
      if (part.level !== 1 && part.level !== 2 && part.level !== 3) {
        return { ok: false, code: 'bad_level' };
      }
      total += 1;
      if (total > 64) return { ok: false, code: 'invalid_shape' };
    }
  }
  const bodyCount = (slots as Record<string, unknown>).body;
  if (Array.isArray(bodyCount) && bodyCount.length > MAX_BODY_FUSION) {
    return { ok: false, code: 'too_many_body' };
  }
  if (typeof snap.id !== 'string' || typeof snap.name !== 'string' || typeof snap.contentHash !== 'string') {
    return { ok: false, code: 'invalid_shape' };
  }
  return { ok: true, snapshot: raw as CreatureSnapshot };
}

/** 便于 UI 的分类槽位类型再导出。 */
export type SnapshotSlot = SlotId;
