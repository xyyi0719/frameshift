/**
 * 关卡运行时数据适配（B 负责）。
 * ---------------------------------------------------------------
 * 全部来自 A 的 core 数据：STAGE1_* / STAGE2_* / BOSS_PROFILES / LEVEL_DIRECTORY。
 * UI 不写死遭遇位置、波次或掉落数值。
 */

import {
  BOSS_PROFILE_BY_ID,
  FROG_KING_MOVES,
  LEVEL_DIRECTORY,
  STAGE1_ENCOUNTERS,
  STAGE1_HURDLE_X,
  STAGE1_LENGTH,
  STAGE2_ENCOUNTERS,
  STAGE2_LENGTH,
  STAGE3_ENCOUNTERS,
  STAGE3_LENGTH,
  STAGE4_ENCOUNTERS,
  STAGE4_LENGTH,
  CROC_KING_MOVES,
  CROC_KING_PROFILE,
  EAGLE_KING_MOVES,
  EAGLE_KING_PROFILE,
  TURTLE_KING_MOVES,
  TURTLE_KING_PROFILE,
  type BossMoveDef,
  type LevelDirectoryItem,
} from '../core';

export type StageTheme = 'pond' | 'quarry' | 'swamp' | 'sky';

export interface RuntimeEncounter {
  readonly id: string;
  readonly kind: string;
  readonly isBoss: boolean;
  readonly name: string;
  readonly bioTag: string;
  readonly bioFact: string;
  readonly spawnX: number;
  readonly hp: number;
  readonly atk: number;
  readonly def: number;
  readonly spd: number;
  readonly aiStyle: string;
  readonly triggersLoot?: boolean;
  readonly lootTitle?: string;
  readonly dropPool?: readonly string[];
}

export interface StageRuntime {
  readonly number: number;
  readonly id: string;
  readonly name: string;
  readonly length: number;
  readonly hurdleX: number;
  readonly theme: StageTheme;
  readonly encounters: readonly RuntimeEncounter[];
  readonly bossMoves: readonly BossMoveDef[];
  readonly bossName: string;
  readonly placeholder: boolean;
}

export function stage1Runtime(): StageRuntime {
  return {
    number: 1,
    id: 'stage-1',
    name: LEVEL_DIRECTORY.find((item) => item.number === 1)?.name ?? '微光池畔',
    length: STAGE1_LENGTH,
    hurdleX: STAGE1_HURDLE_X,
    theme: 'pond',
    encounters: STAGE1_ENCOUNTERS,
    bossMoves: FROG_KING_MOVES,
    bossName: BOSS_PROFILE_BY_ID['boss-frog-king']?.name.zh ?? '巨蛙王',
    placeholder: false,
  };
}

export function stage2Runtime(): StageRuntime {
  return {
    number: 2,
    id: 'stage-2',
    name: LEVEL_DIRECTORY.find((item) => item.number === 2)?.name ?? '硬壳小丘',
    length: STAGE2_LENGTH,
    hurdleX: -1,
    theme: 'quarry',
    encounters: STAGE2_ENCOUNTERS,
    bossMoves: TURTLE_KING_MOVES,
    bossName: TURTLE_KING_PROFILE.name.zh,
    placeholder: false,
  };
}

export function stage3Runtime(): StageRuntime {
  return {
    number: 3,
    id: 'stage-3',
    name: LEVEL_DIRECTORY.find((item) => item.number === 3)?.name ?? '沼泽巨鳄王',
    length: STAGE3_LENGTH,
    hurdleX: -1,
    theme: 'swamp',
    encounters: STAGE3_ENCOUNTERS,
    bossMoves: CROC_KING_MOVES,
    bossName: CROC_KING_PROFILE.name.zh,
    placeholder: false,
  };
}

export function stage4Runtime(): StageRuntime {
  return {
    number: 4,
    id: 'stage-4',
    name: LEVEL_DIRECTORY.find((item) => item.number === 4)?.name ?? '疾风鹰王',
    length: STAGE4_LENGTH,
    hurdleX: -1,
    theme: 'sky',
    encounters: STAGE4_ENCOUNTERS,
    bossMoves: EAGLE_KING_MOVES,
    bossName: EAGLE_KING_PROFILE.name.zh,
    placeholder: false,
  };
}

export function runtimeForStage(number: number): StageRuntime {
  if (number === 2) return stage2Runtime();
  if (number === 3) return stage3Runtime();
  if (number === 4) return stage4Runtime();
  return stage1Runtime();
}

/** 1-2 解锁；其余沿用 A 的目录锁定态（1-3 ~ 1-8）。 */
export function runtimeDirectory(): LevelDirectoryItem[] {
  return LEVEL_DIRECTORY.map((item) => {
    if (item.number < 2 || item.number > 4) return item;
    return {
      ...item,
      unlocked: true,
      badge: `可玩 · 1-${item.number}`,
      enemiesPreview: item.enemiesPreview,
    };
  });
}
