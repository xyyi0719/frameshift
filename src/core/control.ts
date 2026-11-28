/**
 * 手动控制与 AI 的合并（A 负责，P-080）
 * ---------------------------------------------------------------
 * 玩家只接管移动/跳跃；攻击、爆发、防御仍由 autoPilot 决定。
 * 纯函数、无副作用；玩家左右同时按下视为都不按。
 */

import type { PilotInput } from './autoPilot';

export interface ManualInput {
  left: boolean;
  right: boolean;
  jump: boolean;
}

/** 闲置 4 秒（30Hz = 120 tick）后由 AI 接管移动。 */
export const IDLE_TAKEOVER_TICKS = 120;

/**
 * 合并一帧输入：
 * - manual 存在时覆盖 left / right / jump；
 * - attack / special / defend 永远取 AI；
 * - 左右同时按下 → 两个方向都为 false（不原地抖动）。
 */
export function mergeControl(ai: PilotInput, manual: ManualInput | null): PilotInput {
  if (manual === null) return { ...ai };

  const both = manual.left === true && manual.right === true;
  return {
    ...ai,
    left: both ? false : manual.left === true,
    right: both ? false : manual.right === true,
    jump: manual.jump === true,
  };
}

/**
 * 闲置达到阈值则 AI 接管移动。
 * 负数 / 非数字视为未闲置。
 */
export function shouldAutoTakeover(idleTicks: number): boolean {
  if (typeof idleTicks !== 'number' || !Number.isFinite(idleTicks)) return false;
  return idleTicks >= IDLE_TAKEOVER_TICKS;
}
