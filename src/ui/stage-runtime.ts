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
  TURTLE_KING_MOVES,
  TURTLE_KING_PROFILE,
  type BossMoveDef,
  type LevelDirectoryItem,
} from '../core';

export type StageTheme = 'pond' | 'quarry';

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

export function runtimeForStage(number: number): StageRuntime {
  return number === 2 ? stage2Runtime() : stage1Runtime();
}

/** 1-2 解锁；其余沿用 A 的目录锁定态（1-3 ~ 1-8）。 */
export function runtimeDirectory(): LevelDirectoryItem[] {
  return LEVEL_DIRECTORY.map((item) => {
    if (item.number !== 2) return item;
    return {
      ...item,
      unlocked: true,
      badge: '可玩 · 1-2',
      enemiesPreview: [
        ...item.enemiesPreview.filter((name) => !name.startsWith('BOSS')),
        TURTLE_KING_PROFILE.name.zh,
      ],
    };
  });
}
