/**
 * 关卡星级评价（A 负责）
 * ---------------------------------------------------------------
 * 依据 docs/design-workbench/07_单机关卡体系与关卡奖励.md §4 的
 * 「3 星评价口径」实现；17 号文档只有验收指标，没有逐关星级条件。
 *
 * 通用：
 *   1★ = 通关；
 *   2★ = 通关且剩余 HP ≥ 50%；
 *   3★ = 满足 2★ + 本关专属条件。
 */

export interface StageStarResult {
  readonly cleared: boolean;
  /** 剩余生命比例 0~1（也可用 remainingHpRatio）。 */
  readonly hpRatio?: number;
  readonly remainingHpRatio?: number;
  /** 通关耗时（秒）；也可用 elapsedSeconds。 */
  readonly seconds?: number;
  readonly elapsedSeconds?: number;
  /** 1-1 观察式教学完成的步骤数（0~5）。 */
  readonly tutorialSteps?: number;
  /** 1-3 躲过的巨鳄重咬次数。 */
  readonly dodgedHeavyBites?: number;
  /** 1-4 对 BOSS 的空中/对空命中次数。 */
  readonly airHits?: number;
  /** 1-5 触发的特殊组合数。 */
  readonly comboCount?: number;
  /** 1-7 身上装备的机械件数量。 */
  readonly mechPartCount?: number;
  /** 1-8 携带的最高零件等级。 */
  readonly maxPartLevel?: number;
}

function ratio(result: StageStarResult): number {
  const raw = result.hpRatio ?? result.remainingHpRatio ?? 0;
  return Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0;
}

function secondsOf(result: StageStarResult): number {
  const raw = result.seconds ?? result.elapsedSeconds ?? Number.POSITIVE_INFINITY;
  return Number.isFinite(raw) ? raw : Number.POSITIVE_INFINITY;
}

function stageNumber(levelId: string): number | null {
  const stage = /^stage-(\d+)$/.exec(levelId);
  if (stage) return Number(stage[1]);
  const chapter = /^(\d+)-(\d+)$/.exec(levelId);
  if (chapter) return Number(chapter[2]);
  return null;
}

function meetsStageThreeStar(levelId: string, result: StageStarResult): boolean {
  const n = stageNumber(levelId);
  if (n === null) {
    // 文档未覆盖的新关卡：暂沿用 UI 的 60% 三星口径。
    return ratio(result) >= 0.6;
  }

  switch (n) {
    case 1:
      return (result.tutorialSteps ?? 0) >= 5 && secondsOf(result) <= 90;
    case 2:
      return secondsOf(result) <= 85;
    case 3:
      return (result.dodgedHeavyBites ?? 0) >= 2;
    case 4:
      return (result.airHits ?? 0) >= 5;
    case 5:
      return (result.comboCount ?? 0) >= 1;
    case 6:
      return secondsOf(result) <= 95;
    case 7:
      return (result.mechPartCount ?? 0) >= 2;
    case 8:
      return (result.maxPartLevel ?? 0) >= 3 || (result.comboCount ?? 0) >= 1;
    default:
      return ratio(result) >= 0.6;
  }
}

/**
 * 纯函数：按 07 的逐关口径给星。
 * 未通关调用方应忽略返回值；为满足 1|2|3 签名，这里返回 1。
 */
export function rateStars(levelId: string, result: StageStarResult): 1 | 2 | 3 {
  if (!result.cleared) return 1;

  const n = stageNumber(levelId);
  // 07 未覆盖的新关卡：沿用 UI 暂定规则（≥60% 三星、≥25% 二星）。
  if (n === null || n < 1 || n > 8) {
    const hp = ratio(result);
    if (hp >= 0.6) return 3;
    if (hp >= 0.25) return 2;
    return 1;
  }

  const hp = ratio(result);
  if (hp < 0.5) return 1;
  if (!meetsStageThreeStar(levelId, result)) return 2;
  return 3;
}
