/**
 * 操作输入接缝 + 手动 / 自动控制（B 负责，P-080）
 * ---------------------------------------------------------------
 * 关卡只依赖 ControlSource.sample(PilotState) → PilotInput。
 * 默认模式见 DEFAULT_CONTROL_MODE（用户 2026-11-29 已确认：手动）。
 * 手动只接管 left/right/jump；攻击、爆发、举盾永远来自 autoPilot。
 */

import {
  autoPilot,
  mergeControl,
  type ManualInput,
  type PilotInput,
  type PilotState,
} from '../core';

/** 默认模式（用户尚未最终拍板；先按沟通设为 manual）。 */
export const DEFAULT_CONTROL_MODE: 'auto' | 'manual' = 'manual';

export interface ControlSource {
  readonly name: 'auto' | 'manual';
  /** 返回本帧输入；manual 未接管的攻击/技能/举盾由 AI 补齐。 */
  sample(ctx: PilotState): PilotInput;
}

/** 全自动：现状，全部动作来自 autoPilot。 */
export class AutoControl implements ControlSource {
  readonly name = 'auto' as const;

  sample(ctx: PilotState): PilotInput {
    return autoPilot(ctx);
  }
}

/** 手动移动/跳跃 + AI 攻击技能；frame 为 null 时视为无输入（站立不动）。 */
export class ManualControl implements ControlSource {
  readonly name = 'manual' as const;
  private manual: ManualInput | null = null;

  setInput(frame: ManualInput | null): void {
    this.manual = frame;
  }

  sample(ctx: PilotState): PilotInput {
    return mergeControl(autoPilot(ctx), this.manual);
  }
}
