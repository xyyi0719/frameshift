/**
 * 第 1 关 · 全屏 2.5D 横版 3D 推进关卡（P-035 ~ P-038）
 * ---------------------------------------------------------------
 * 核心体验：
 *   1. autoPilot 全自动推进；观察式教学只解释"它会自己做什么"（推进 / 越障 / 举盾 / 三选一）。
 *   2. 敌人层次：先单细胞生物小怪（变形虫/草履虫）→ 再菜园小动物（小刺猬/小青蛙）→ 关底大怪 BOSS（巨型弹跳青蛙王）
 *   3. 右上角实时终点小地图：清晰显示玩家位置、每个小怪点、BOSS 图标与终点旗帜距离！
 *   4. 击败阶段小怪群与关底 BOSS 时弹出「随机三选一」盲盒零件，选完原地发光变身继续推进！
 */

import * as THREE from 'three';
import {
  autoPilot,
  rateStars,
  pveHit,
  stepBossMove,
  type BossMoveDef,
  type BossMoveState,
  type BossTickInput,
  type CreatureStats,
  type MoveHitTag,
  type PilotInput,
  type PilotState,
  type PilotThreat,
  type ManualInput,
  type LootOption,
  type SettleOutcome,
} from '../core';
import type { ChickModel } from '../render3d/chick';
import { EnemyModel3D } from '../render3d/enemies';
import { BossTelegraphFx } from '../render3d/boss-fx';
import { HazardZone3D } from '../render3d/hazards';
import type { SceneView } from '../render3d/scene';
import { AutoControl, DEFAULT_CONTROL_MODE, ManualControl, type ControlSource } from './control-source';
import { el } from './dom';
import { t } from './strings';
import type { RuntimeEncounter, StageRuntime } from './stage-runtime';

type TutorialStep = 'move' | 'jump' | 'attack' | 'dodge' | 'loot' | 'done';

const JOYSTICK_HORIZONTAL_DEADZONE = 8;
/** 上推超过该像素触发跳跃；避免水平拖动轻微上偏误触。 */
const JOYSTICK_JUMP_THRESHOLD = 22;
const JOYSTICK_KNOB_RADIUS_RATIO = 0.34;

interface ActiveEnemy {
  readonly def: RuntimeEncounter;
  readonly model: EnemyModel3D;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  alive: boolean;
  awake: boolean;
  atkTimer: number;
  jumpTimer: number;
  shotTimer: number;
  poisonTime: number;
  poisonTick: number;
  slowTime: number;
  lunge: number;
  dotEl: HTMLElement;
  phase: 1 | 2;
  moveState: BossMoveState;
  moveDef: BossMoveDef | null;
  airborne: boolean;
  invincible: boolean;
  stunTicks: number;
  autoAttackTimer: number;
  wave: 0 | 1 | 2;
}

interface PlayerState {
  x: number;
  y: number;
  groundY: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  atkCooldown: number;
  specialCooldown: number;
  guardTime: number;
  dashTime: number;
  poisonTime: number;
  poisonTick: number;
  poisonStacks: number;
  slowTime: number;
  regenTick: number;
  teslaTick: number;
  reviveUsed: boolean;
  lunge: number;
  jumpedInStep: boolean;
}

interface Projectile3D {
  mesh: THREE.Mesh;
  side: 'player' | 'enemy';
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  canHitAir: boolean;
  life: number;
  pierce: boolean;
  poison: boolean;
  slow: boolean;
}

interface ActiveHazard {
  readonly zone: HazardZone3D;
  armed: boolean;
  remaining: number;
}

interface PendingHit {
  at: number;
  damage: number;
  tag: MoveHitTag;
  radius?: number;
  x: number;
  source: ActiveEnemy;
  moveName: string;
}

interface BeamFx3D {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface FloatingTag {
  node: HTMLElement;
  born: number;
}

export interface StageBattleCallbacks {
  onRequestLoot: (
    encounter: RuntimeEncounter,
    round: 1 | 2 | 3,
    onPicked: (option: LootOption, nextStats: CreatureStats) => void,
  ) => void;
  onStageClear: (
    elapsedSec: number,
    stars: number,
    bankedSource: number,
  ) => SettleOutcome & { firstClear: boolean; baseSource: number; starBonus: number; unlockedParts?: string[] };
  onStageFail: (elapsedSec: number, bankedSource: number) => void;
  onCodexEncounter: (enemyId: string) => { name: { zh: string }; fact: string } | null;
  onCodexDefeat: (enemyId: string) => void;
  onTutorialComplete: () => void;
  onGoAssembly: () => void;
  onGoLevelSelect: () => void;
  onRetry: () => void;
  onExpeditionContinue: () => void;
  onNewExpedition: () => void;
}

/** UI 层确定性 RNG：只用于暴击/闪避，固定种子，避免 Math.random。 */
class PilotRng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 1;
  }
  next(): number {
    this.s ^= this.s << 13;
    this.s >>>= 0;
    this.s ^= this.s >>> 17;
    this.s ^= this.s << 5;
    this.s >>>= 0;
    return this.s / 4294967296;
  }
}

const ARENA_MIN_X = -1.5;
const GRAVITY = -22;

export class StageBattleArena {
  readonly el: HTMLElement;
  private readonly hud: HTMLElement;
  private readonly playerHpFill: HTMLElement;
  private readonly playerHpText: HTMLElement;
  private readonly targetPanel: HTMLElement;
  private readonly targetNameEl: HTMLElement;
  private readonly targetBioEl: HTMLElement;
  private readonly targetHpFill: HTMLElement;
  private readonly targetHpText: HTMLElement;

  // 右上角实时终点小地图
  private readonly minimapEl: HTMLElement;
  private readonly minimapTrack: HTMLElement;
  private readonly minimapPlayerDot: HTMLElement;
  private readonly minimapStatus: HTMLElement;
  private readonly lootProgress: HTMLElement;
  private readonly minimapTitle: HTMLElement;
  private readonly minimapFlag: HTMLElement;
  private readonly battleSource: HTMLElement;
  private readonly resultEyebrow: HTMLElement;
  private readonly retryBtn: HTMLButtonElement;
  private readonly continueBtn: HTMLButtonElement;
  private readonly newRunBtn: HTMLButtonElement;
  private readonly asmBtn: HTMLButtonElement;
  private readonly dirBtn: HTMLButtonElement;
  private entryMode: 'expedition' | 'practice' = 'practice';
  private lastHitBy = '';
  private lastMoveName = '';

  // 聚焦式分步教学层（带聚光灯压暗 + 实体立体键帽）
  private readonly spotlightMask: HTMLElement;
  private readonly focusCard: HTMLElement;
  private readonly focusStepBadge: HTMLElement;
  private readonly focusTitle: HTMLElement;
  private readonly focusKeysWrap: HTMLElement;
  private readonly focusDesc: HTMLElement;

  // 生物进化科普条
  private readonly bioBanner: HTMLElement;
  private readonly bioBannerTag: HTMLElement;
  private readonly bioBannerText: HTMLElement;

  // 底部自动控制条 + AI 决策提示
  private readonly autoBar: HTMLElement;
  private readonly autoStatus: HTMLElement;
  private readonly speedButtons: HTMLButtonElement[] = [];
  private pauseBtn!: HTMLButtonElement;
  private readonly pauseCover: HTMLElement;
  private readonly aiActionEl: HTMLElement;
  private readonly controlModeEl: HTMLButtonElement;
  private readonly autoControl = new AutoControl();
  private readonly manualControl = new ManualControl();
  private control: ControlSource = this.autoControl;
  private controlMode: 'auto' | 'manual' = DEFAULT_CONTROL_MODE;
  private manualInput: ManualInput = { left: false, right: false, jump: false };
  private injectedManual: ManualInput | null = null;
  private readonly heldKeys = new Set<string>();
  private joystickDir: -1 | 0 | 1 = 0;
  private joystickJump = false;
  private readonly touchControls: HTMLElement;
  private readonly joystickKnob: HTMLElement;

  private readonly floatLayer: HTMLElement;
  private readonly resultModal: HTMLElement;
  private readonly resultTitle: HTMLElement;
  private readonly resultSub: HTMLElement;
  private readonly resultStats: HTMLElement;
  private readonly codexStrip: HTMLElement;
  private readonly codexBadge: HTMLElement;
  private codexBadgeTimer: number | null = null;
  private newCodex: { name: string; fact: string }[] = [];

  private active = false;
  private paused = false;
  private userPaused = false;
  private lootPaused = false;
  private lootIntroPending = false;
  private lootServed = 0;
  private bankedSource = 0;
  private shieldHp = 0;
  private hazards: ActiveHazard[] = [];
  private readonly poisonBadge: HTMLElement;
  private poisonContact = false;
  private poisonTickTimer = 0;
  private pendingHits: PendingHit[] = []
  private bossPoisonStacks = 0;
  private bossPoisonRemaining = 0;
  private bossPoisonDps = 0;
  private readonly waveLooted = [false, false, false];
  private readonly waveOf = new Map<string, 0 | 1 | 2>();
  private finished = false;
  private speed: 1 | 2 = 1;
  private accumulator = 0;
  private pilotTick = 0;
  private pilot: PilotInput = { right: false, left: false, jump: false, attack: false, special: false, defend: false };
  private prevPilot: PilotInput = { right: false, left: false, jump: false, attack: false, special: false, defend: false };
  private aiActionTimer = 0;
  private rng = new PilotRng(0x51c4b1);
  private readonly bossFx = new BossTelegraphFx();
  private readonly bossTellLabel: HTMLElement;
  private bossTick = 0;
  private bossRng = new PilotRng(0xb055);
  private stage!: StageRuntime;
  private playerStats!: CreatureStats;
  private p!: PlayerState;
  private enemies: ActiveEnemy[] = [];
  private tutorialStep: TutorialStep = 'move';
  private inputKind: 'keyboard' | 'touch' = 'keyboard';
  private jumpHintShown = false;
  private tutorialDoneOnce = false;
  private tutorialSteps = 0;
  private dodgedHeavyBites = 0;
  private airHits = 0;
  private comboCount = 0;
  private mechPartCount = 0;
  private maxPartLevel = 1;
  private tutorialStepAt = 0;
  private elapsed = 0;
  private bioBannerTimer = 0;

  private projectiles: Projectile3D[] = [];
  private beams: BeamFx3D[] = [];
  private floats: FloatingTag[] = [];
  private readonly tmpVec = new THREE.Vector3();
  private readonly projPt = { x: 0, y: 0, visible: false };

  private get arenaMaxX(): number {
    return this.stage.length + 1.5;
  }

  private get hurdleX(): number {
    return this.stage.hurdleX;
  }

  private get hasHurdle(): boolean {
    return this.stage.hurdleX >= 0;
  }

  constructor(
    host: HTMLElement,
    private readonly scene: SceneView,
    private readonly playerModel: ChickModel,
    private readonly cb: StageBattleCallbacks,
  ) {
    this.el = el('div', 'level-hud-layer');
    this.el.hidden = true;

    // 1. 顶部左上玩家血条 + 中央目标/BOSS血条
    this.hud = el('div', 'level-top-bar');

    const pBox = el('div', 'level-hp-card player');
    const pTop = el('div', 'battle-side-top');
    pTop.append(el('span', 'battle-name', '你的小鸡'));
    this.playerHpText = el('span', 'battle-hp-text', '30 / 30');
    pTop.append(this.playerHpText);
    this.poisonBadge = el('span', 'poison-badge', '中毒');
    this.poisonBadge.hidden = true;
    pTop.append(this.poisonBadge);
    const pTrack = el('div', 'battle-hp-track');
    this.playerHpFill = el('i', 'battle-hp-fill');
    pTrack.append(this.playerHpFill);
    pBox.append(pTop, pTrack);

    this.targetPanel = el('div', 'level-hp-card enemy');
    this.targetPanel.hidden = true;
    const tTop = el('div', 'battle-side-top');
    this.targetNameEl = el('span', 'battle-name', '敌人');
    this.targetHpText = el('span', 'battle-hp-text', '');
    tTop.append(this.targetNameEl, this.targetHpText);
    const tTrack = el('div', 'battle-hp-track');
    this.targetHpFill = el('i', 'battle-hp-fill');
    tTrack.append(this.targetHpFill);
    this.targetBioEl = el('div', 'target-bio-tag', '');
    this.targetPanel.append(tTop, tTrack, this.targetBioEl);

    // 2. 右上角实时终点小地图（P-037）
    this.minimapEl = el('div', 'minimap-card');
    const mmHead = el('div', 'minimap-head');
    this.minimapTitle = el('span', 'minimap-title', '第 1 关小地图');
    this.minimapFlag = el('span', 'minimap-flag-label', '终点 36m');
    this.battleSource = el('span', 'battle-source', '源质 0');
    mmHead.append(this.minimapTitle, this.battleSource, this.minimapFlag);
    this.minimapTrack = el('div', 'minimap-track');
    const line = el('div', 'minimap-rail');
    const finishMark = el('span', 'minimap-finish', '终');
    this.minimapPlayerDot = el('span', 'minimap-player', '鸡');
    this.minimapTrack.append(line, finishMark, this.minimapPlayerDot);
    this.minimapStatus = el('div', 'minimap-status', '距离终点 36m · 起点教学区');
    this.minimapEl.append(mmHead, this.minimapTrack, this.minimapStatus);

    this.lootProgress = el('div', 'loot-progress', '战利品 0/3');
    this.minimapEl.append(this.lootProgress);
    this.hud.append(pBox, this.targetPanel, this.minimapEl);

    // 3. 生物学习科普提示条（遇新生物时顶部柔和弹出）
    this.bioBanner = el('div', 'bio-banner');
    this.bioBanner.hidden = true;
    this.bioBannerTag = el('span', 'bio-banner-tag', '');
    this.bioBannerText = el('span', 'bio-banner-text', '');
    this.bioBanner.append(this.bioBannerTag, this.bioBannerText);
    this.bossTellLabel = el('div', 'boss-tell-label', '蓄力');
    this.bossTellLabel.hidden = true;

    // 4. 聚焦式分步教学层（聚光灯遮罩 + 屏幕中下大号立体按键卡片，P-036）
    this.spotlightMask = el('div', 'tutorial-spotlight');
    this.spotlightMask.hidden = true;
    this.focusCard = el('div', 'focus-tutorial-card');
    this.focusCard.hidden = true;
    const fHead = el('div', 'focus-head');
    this.focusStepBadge = el('span', 'focus-step', '教学 1 / 4');
    const skipBtn = el('button', 'focus-skip', '跳过教学');
    skipBtn.type = 'button';
    skipBtn.addEventListener('click', () => this.finishTutorial());
    fHead.append(this.focusStepBadge, skipBtn);
    this.focusTitle = el('h3', 'focus-title', '');
    this.focusKeysWrap = el('div', 'focus-keys');
    this.focusDesc = el('p', 'focus-desc', '');
    this.focusCard.append(fHead, this.focusTitle, this.focusKeysWrap, this.focusDesc);

    // 5. 底部自动控制条（P/Esc 暂停，1/2 速度）+ 撤退按钮
    this.autoBar = el('div', 'auto-hud-bar');
    const autoLeft = el('div', 'auto-state');
    autoLeft.append(el('span', 'auto-pulse'), el('span', 'auto-state-label', '自动推进中'));
    this.autoStatus = autoLeft;
    this.autoBar.append(autoLeft);

    this.controlModeEl = el('button', 'control-mode-btn', this.controlMode === 'manual' ? '手动' : '全自动');
    this.controlModeEl.type = 'button';
    this.controlModeEl.title = '切换手动移动 / 全自动';
    this.controlModeEl.addEventListener('click', () => this.toggleControlMode());
    this.autoBar.append(this.controlModeEl);

    const speedWrap = el('div', 'auto-speed');
    speedWrap.append(el('span', 'auto-speed-label', '速度'));
    for (const n of [1, 2] as const) {
      const b = el('button', `auto-speed-btn${n === 1 ? ' active' : ''}`, `×${n}`);
      b.type = 'button';
      b.dataset.speed = String(n);
      b.addEventListener('click', () => this.setSpeed(n));
      this.speedButtons.push(b);
      speedWrap.append(b);
    }
    this.autoBar.append(speedWrap);

    const pause = el('button', 'auto-pause-btn', '暂停');
    pause.type = 'button';
    pause.addEventListener('click', () => this.togglePause());
    this.pauseBtn = pause;
    this.autoBar.append(pause);
    this.autoBar.append(el('span', 'auto-hotkey-hint', 'P / Esc 暂停 · 1 / 2 速度'));

    const backWrap = el('div', 'hud-back-actions');
    const asmBtn = el('button', 'btn ghost retreat-btn', '回装配');
    asmBtn.type = 'button';
    asmBtn.addEventListener('click', () => this.cb.onGoAssembly());
    const mapBtn = el('button', 'btn ghost retreat-btn', '选关');
    mapBtn.type = 'button';
    mapBtn.addEventListener('click', () => this.cb.onGoLevelSelect());
    backWrap.append(asmBtn, mapBtn);
    this.autoBar.append(backWrap);

    // 触屏/鼠标虚拟摇杆（左） + 跳跃（右）
    this.touchControls = el('div', 'touch-controls');
    const joystick = el('div', 'virtual-stick');
    const stickBase = el('div', 'virtual-stick-base');
    const upHint = el('span', 'virtual-stick-up', '↑');
    this.joystickKnob = el('div', 'virtual-stick-knob');
    stickBase.append(upHint, this.joystickKnob);
    joystick.append(stickBase);
    this.setupVirtualControls(joystick);
    this.touchControls.append(joystick);

    // AI 决策可视化：图标 + 一行小字
    this.aiActionEl = el('div', 'ai-action-banner');
    this.aiActionEl.hidden = true;

    // 用户暂停时的遮罩
    this.pauseCover = el('div', 'auto-pause-cover');
    this.pauseCover.hidden = true;
    const pauseCard = el('div', 'auto-pause-card');
    pauseCard.append(
      el('div', 'eyebrow', 'AUTO PILOT'),
      el('h2', 'auto-pause-title', '已暂停'),
      el('p', 'auto-pause-sub', '小鸡会等你。按 P / Esc 或点继续。'),
    );
    const resume = el('button', 'btn primary', '继续');
    resume.type = 'button';
    resume.addEventListener('click', () => this.togglePause());
    pauseCard.append(resume);
    this.pauseCover.append(pauseCard);

    this.floatLayer = el('div', 'damage-layer');

    // 6. 通关 / 战败结算弹窗
    this.resultModal = el('div', 'result-backdrop');
    this.resultModal.hidden = true;
    const card = el('div', 'result-card');
    this.resultEyebrow = el('div', 'eyebrow', 'STAGE 01 · 关卡结算');
    card.append(this.resultEyebrow);
    this.resultTitle = el('h2', 'result-title', '');
    this.resultSub = el('p', 'result-sub', '');
    this.resultStats = el('div', 'result-stats');
    this.codexStrip = el('div', 'codex-result-strip');
    this.codexBadge = el('div', 'codex-new-badge');
    this.codexBadge.hidden = true;
    const actions = el('div', 'result-actions');
    this.asmBtn = el('button', 'btn primary', '回装配车间改装');
    this.asmBtn.type = 'button';
    this.asmBtn.addEventListener('click', () => this.cb.onGoAssembly());
    this.dirBtn = el('button', 'btn ghost', '返回关卡目录');
    this.dirBtn.type = 'button';
    this.dirBtn.addEventListener('click', () => this.cb.onGoLevelSelect());
    this.retryBtn = el('button', 'btn ghost', '再玩第 1 关');
    this.retryBtn.type = 'button';
    this.retryBtn.addEventListener('click', () => this.cb.onRetry());
    this.continueBtn = el('button', 'btn primary', '继续推进下一关');
    this.continueBtn.type = 'button';
    this.continueBtn.addEventListener('click', () => this.cb.onExpeditionContinue());
    this.continueBtn.hidden = true;
    this.newRunBtn = el('button', 'btn primary', '开新远征');
    this.newRunBtn.type = 'button';
    this.newRunBtn.addEventListener('click', () => this.cb.onNewExpedition());
    this.newRunBtn.hidden = true;
    actions.append(this.continueBtn, this.newRunBtn, this.asmBtn, this.dirBtn, this.retryBtn);
    card.append(this.resultTitle, this.resultSub, this.resultStats, this.codexStrip, actions);
    this.resultModal.append(card);

    this.el.append(
      this.spotlightMask,
      this.hud,
      this.bioBanner,
      this.bossTellLabel,
      this.codexBadge,
      this.touchControls,
      this.focusCard,
      this.autoBar,
      this.aiActionEl,
      this.pauseCover,
      this.floatLayer,
      this.resultModal,
    );
    host.appendChild(this.el);
    this.scene.attach(this.bossFx.group);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  start(
    stage: StageRuntime,
    playerStats: CreatureStats,
    showTutorial: boolean,
    loadout: { mechPartCount: number; maxPartLevel: number } = { mechPartCount: 0, maxPartLevel: 1 },
  ): void {
    this.stage = stage;
    this.mechPartCount = loadout.mechPartCount;
    this.maxPartLevel = loadout.maxPartLevel;
    this.stop();
    this.playerStats = playerStats;
    this.active = true;
    this.paused = false;
    this.userPaused = false;
    this.lootPaused = false;
    this.lootIntroPending = false;
    this.finished = false;
    this.elapsed = 0;
    this.accumulator = 0;
    this.pilotTick = 0;
    this.pilot = { right: false, left: false, jump: false, attack: false, special: false, defend: false };
    this.prevPilot = { ...this.pilot };
    this.aiActionTimer = 0;
    this.rng = new PilotRng(0x51c4b1);
    this.bossRng = new PilotRng(0xb055);
    this.bossTick = 0;
    this.bossFx.clear();
    this.lastHitBy = '';
    this.lastMoveName = '';
    this.continueBtn.hidden = true;
    this.newRunBtn.hidden = true;
    for (const h of this.hazards) {
      this.scene.detach(h.zone.group);
      h.zone.dispose();
    }
    this.hazards = [];
    for (const zone of stage.hazards ?? []) {
      this.addHazardZone(zone.x, zone.radius, zone.dps, zone.durationTicks, false);
    }
    this.poisonBadge.hidden = true;
    this.poisonContact = false;
    this.poisonTickTimer = 0;
    this.pendingHits = [];
    this.bossPoisonStacks = 0;
    this.bossPoisonRemaining = 0;
    this.bossPoisonDps = 0;
    this.speed = 1;
    this.controlMode = DEFAULT_CONTROL_MODE;
    this.manualInput = { left: false, right: false, jump: false };
    this.injectedManual = null;
    this.heldKeys.clear();
    this.joystickDir = 0;
    this.joystickJump = false;
    this.manualControl.setInput(null);
    this.updateControlHud();
    this.lootServed = 0;
    this.bankedSource = 0;
    this.newCodex = [];
    this.codexBadge.hidden = true;
    this.codexStrip.replaceChildren();
    this.tutorialStep = 'move';
    this.tutorialStepAt = 0;
    this.tutorialSteps = 0;
    this.dodgedHeavyBites = 0;
    this.airHits = 0;
    this.comboCount = 0;
    this.jumpHintShown = false;
    this.inputKind =
      typeof navigator !== 'undefined' &&
      (navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 760)
        ? 'touch'
        : 'keyboard';
    this.shieldHp = 0;
    this.waveLooted[0] = false;
    this.waveLooted[1] = false;
    this.waveLooted[2] = false;
    this.waveOf.clear();
    this.lootProgress.textContent = '战利品 0/3';
    this.scene.setTheme(stage.theme, stage.length, stage.hurdleX, stage.platforms ?? []);
    this.pauseCover.hidden = true;
    this.updateAutoBar();

    this.p = {
      x: 0.5,
      y: 0,
      groundY: 0,
      vx: 0,
      vy: 0,
      facing: 1,
      hp: playerStats.hp,
      maxHp: playerStats.hp,
      atkCooldown: 0,
      specialCooldown: 0,
      guardTime: 0,
      dashTime: 0,
      poisonTime: 0,
      poisonTick: 0,
      poisonStacks: 0,
      slowTime: 0,
      regenTick: 0,
      teslaTick: 1.5,
      reviveUsed: false,
      lunge: 0,
      jumpedInStep: false,
    };

    // 每关固定 3 次三选一：两组小怪 + BOSS。遭遇按顺序切成两波。
    const mobs = stage.encounters.filter((enc) => !enc.isBoss);
    const firstWaveCount = Math.ceil(mobs.length / 2);
    let mobRank = 0;
    stage.encounters.forEach((enc) => {
      if (enc.isBoss) {
        this.waveOf.set(enc.id, 2);
      } else {
        this.waveOf.set(enc.id, mobRank < firstWaveCount ? 0 : 1);
        mobRank += 1;
      }
    });

    // 在跑道上生成所有小怪与关底 BOSS！
    this.enemies = stage.encounters.map((def) => {
      const model = new EnemyModel3D(def.kind);
      model.setWorld(def.spawnX, 0, 0);
      model.setFacing(-1);
      this.scene.attach(model.root);
      this.scene.attach(model.shadow);

      const dotEl = el('span', `minimap-dot ${def.isBoss ? 'boss' : 'mob'}`, def.isBoss ? 'B' : '');
      dotEl.style.left = `${(def.spawnX / this.stage.length) * 100}%`;
      dotEl.title = def.name;
      this.minimapTrack.append(dotEl);

      return {
        def,
        model,
        x: def.spawnX,
        y: def.aiStyle === 'flyer' ? 0.85 : def.kind === 'boss_eagle_king' ? 0.6 : 0,
        wave: this.waveOf.get(def.id) ?? 0,
        vx: 0,
        vy: 0,
        facing: -1,
        hp: def.hp,
        maxHp: def.hp,
        alive: true,
        awake: false,
        atkTimer: 0.9,
        jumpTimer: 1.4,
        shotTimer: 2.0,
        poisonTime: 0,
        poisonTick: 0,
        slowTime: 0,
        lunge: 0,
        dotEl,
        phase: 1,
        moveState: { moveId: null, phase: 'idle', ticks: 0, cooldown: {} },
        moveDef: null,
        airborne: false,
        invincible: false,
        stunTicks: 0,
        autoAttackTimer: 1.2,
      };
    });

    this.minimapTitle.textContent = `第 ${stage.number} 关小地图`;
    this.minimapFlag.textContent = `终点 ${stage.length}m`;
    this.resultEyebrow.textContent = `STAGE 0${stage.number} · 关卡结算`;
    this.retryBtn.textContent = `再玩第 ${stage.number} 关`;
    this.bossTellLabel.hidden = true;

    this.playerModel.setDown(false);
    this.playerModel.setWorld(this.p.x, 0, 0);
    this.playerModel.setFacing(1);
    this.scene.setFollowX(this.p.x);

    this.el.hidden = false;
    this.resultModal.hidden = true;
    this.targetPanel.hidden = true;

    if (showTutorial && stage.number === 1 && !this.tutorialDoneOnce) {
      this.setTutorialStep('move');
    } else if (stage.number === 1) {
      this.finishTutorial();
    } else {
      this.tutorialStep = 'done';
      this.spotlightMask.hidden = true;
      this.focusCard.hidden = true;
    }
    this.updatePlayerBar();
    this.updateMinimap();
  }

  private setTutorialStep(step: TutorialStep): void {
    if (this.tutorialStep !== step && step !== 'done') this.tutorialSteps = Math.min(5, this.tutorialSteps + 1);
    this.tutorialStep = step;
    this.tutorialStepAt = this.elapsed;
    if (step === 'done') {
      this.tutorialSteps = Math.max(this.tutorialSteps, 5);
      this.spotlightMask.hidden = true;
      this.focusCard.hidden = true;
      this.tutorialDoneOnce = true;
      return;
    }

    this.spotlightMask.hidden = false;
    this.focusCard.hidden = false;
    this.focusKeysWrap.replaceChildren();

    const chip = (icon: string, text: string): void => {
      const node = el('span', 'observe-chip');
      node.append(el('span', 'observe-chip-icon', icon), el('span', '', text));
      this.focusKeysWrap.append(node);
    };

    const touch = this.inputKind === 'touch';
    const moveChip = (): void => chip(touch ? '杆' : 'A/D', touch ? '拖动摇杆左右移动' : '按住 A / D 或 ← / → 移动');
    const jumpChip = (): void => chip(touch ? '↑' : '空格', touch ? '向上推动摇杆起跳' : '空格 / W / ↑ 跳跃');
    if (step === 'move') {
      this.focusStepBadge.textContent = '操作 1 / 5 · 移动';
      this.focusTitle.textContent = '先走起来';
      moveChip();
      this.focusDesc.textContent = touch ? '拖动左下摇杆往外走；AI 仍会帮你攻击。' : '按住 A / D 或方向键向前走；AI 仍会帮你攻击。';
    } else if (step === 'jump') {
      this.focusStepBadge.textContent = '操作 2 / 5 · 跳跃';
      this.focusTitle.textContent = touch ? '向上推摇杆起跳' : '跳过木桩';
      jumpChip();
      this.focusDesc.textContent = touch ? '按住摇杆中心向上推，越过木桩后松开。' : '木桩挡路了，按跳跃越过它。';
    } else if (step === 'attack') {
      this.focusStepBadge.textContent = '操作 3 / 5 · 观察';
      this.focusTitle.textContent = '它会自己打';
      chip('看', '攻击、爆发、举盾仍由 AI 负责');
      this.focusDesc.textContent = '你只管移动和跳跃，靠近敌人后它会自动出手。';
    } else if (step === 'dodge') {
      this.focusStepBadge.textContent = '操作 4 / 5 · 闪避';
      this.focusTitle.textContent = '红圈时跳开';
      chip('跳', '看到地面红圈就跳');
      this.focusDesc.textContent = 'BOSS 前摇会亮红圈；按跳跃躲开，别硬吃。';
    } else if (step === 'loot') {
      this.focusStepBadge.textContent = '操作 5 / 5 · 战利品';
      this.focusTitle.textContent = '打完挑零件';
      chip('选', '鼠标点选 1 项');
      this.focusDesc.textContent = '战斗结束，从战利品里选 1 项。';
    }
  }

  private finishTutorial(): void {
    this.setTutorialStep('done');
    this.cb.onTutorialComplete();
  }

  private showCodexBadge(name: string): void {
    if (this.codexBadgeTimer !== null) window.clearTimeout(this.codexBadgeTimer);
    this.codexBadge.replaceChildren(
      el('b', '', '新收录！'),
      el('span', '', `${name} · 进化秘典 +1`),
    );
    this.codexBadge.hidden = false;
    this.codexBadge.classList.add('show');
    this.codexBadgeTimer = window.setTimeout(() => {
      this.codexBadge.classList.remove('show');
      this.codexBadge.hidden = true;
      this.codexBadgeTimer = null;
    }, 2500);
  }

  private showBioFact(tag: string, fact: string): void {
    this.bioBannerTag.textContent = `生物 · ${tag}`;
    this.bioBannerText.textContent = fact;
    this.bioBanner.hidden = false;
    this.bioBannerTimer = 5.5;
  }

  private updateAutoBar(): void {
    if (!this.autoStatus) return;
    const label = this.autoStatus.querySelector<HTMLElement>('.auto-state-label');
    if (label) {
      label.textContent = this.lootPaused
        ? '等待选择战利品'
        : this.paused
          ? '已暂停'
          : this.controlMode === 'auto'
            ? '全自动推进中'
            : '手动操控中';
    }
    this.autoStatus.classList.toggle('paused', this.paused);
    for (const b of this.speedButtons) {
      b.classList.toggle('active', Number(b.dataset.speed) === this.speed);
    }
    if (this.pauseBtn) this.pauseBtn.textContent = this.paused ? '继续' : '暂停';
    this.pauseCover.hidden = !(this.userPaused && !this.lootPaused);
  }

  private setSpeed(speed: 1 | 2): void {
    this.speed = speed;
    this.updateAutoBar();
  }

  private togglePause(): void {
    if (!this.active || this.finished || this.lootPaused) return;
    this.userPaused = !this.userPaused;
    this.paused = this.userPaused;
    this.updateAutoBar();
    if (this.paused) this.accumulator = 0;
  }

  private onKeyDown = (ev: KeyboardEvent): void => {
    if (!this.active) return;
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const code = ev.code;
    if (code === 'KeyP' || code === 'Escape') {
      ev.preventDefault();
      this.togglePause();
    } else if (code === 'Digit1' || code === 'Numpad1') {
      ev.preventDefault();
      this.setSpeed(1);
    } else if (code === 'Digit2' || code === 'Numpad2') {
      ev.preventDefault();
      this.setSpeed(2);
    } else if (
      code === 'KeyA' ||
      code === 'KeyD' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space' ||
      code === 'KeyW' ||
      code === 'ArrowUp'
    ) {
      ev.preventDefault();
      this.heldKeys.add(code);
      this.inputKind = 'keyboard';
      this.refreshManualInput();
    }
  };

  private onKeyUp = (ev: KeyboardEvent): void => {
    if (!this.active) return;
    const code = ev.code;
    if (
      code === 'KeyA' ||
      code === 'KeyD' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space' ||
      code === 'KeyW' ||
      code === 'ArrowUp'
    ) {
      this.heldKeys.delete(code);
      this.refreshManualInput();
    }
  };

  private aiAction(icon: string, text: string): void {
    if (this.aiActionTimer > 0.35) return;
    this.aiActionEl.replaceChildren(
      el('span', 'ai-action-icon', icon),
      el('span', 'ai-action-text', text),
    );
    this.aiActionEl.hidden = false;
    this.aiActionEl.classList.remove('show');
    void this.aiActionEl.offsetWidth;
    this.aiActionEl.classList.add('show');
    this.aiActionTimer = 1.2;
  }

  private addHazardZone(x: number, radius: number, dps: number, durationTicks: number, armed: boolean): void {
    const zone = new HazardZone3D({ x, radius, dps });
    this.scene.attach(zone.group);
    this.hazards.push({
      zone,
      armed,
      remaining: Math.max(0.1, durationTicks / 30),
    });
  }

  private updatePendingHits(): void {
    if (this.pendingHits.length === 0) return;
    const keep: PendingHit[] = [];
    for (const hit of this.pendingHits) {
      if (this.elapsed + 1e-6 < hit.at) { keep.push(hit); continue; }
      if (hit.radius !== undefined && Math.abs(this.p.x - hit.x) > hit.radius) continue;
      this.lastHitBy = hit.source.def.name;
      this.lastMoveName = hit.moveName;
      this.damagePlayer(hit.damage, hit.source, { canHitAir: hit.tag !== 'GROUND', melee: false });
      this.spawnBeam(hit.x, 0.08, hit.x, 0.08, 0xff7a3a, 0.12);
      this.scene.shake(performance.now(), 0.04);
    }
    this.pendingHits = keep;
  }

  private updateBossPoison(dt: number): void {
    if (this.bossPoisonRemaining <= 0) return;
    this.bossPoisonRemaining = Math.max(0, this.bossPoisonRemaining - dt);
    this.p.hp = Math.max(0, this.p.hp - this.bossPoisonDps * this.bossPoisonStacks * dt);
    this.poisonBadge.hidden = false;
    this.poisonBadge.textContent = `中毒 x${this.bossPoisonStacks} -${Math.ceil(this.bossPoisonDps * this.bossPoisonStacks)}/s`;
    if (this.bossPoisonRemaining <= 0) {
      this.bossPoisonStacks = 0;
      this.bossPoisonDps = 0;
    }
  }

  private updateHazards(dt: number): void {
    let inPoison = false;
    let poisonDps = 0;
    const keep: ActiveHazard[] = [];
    for (const hazard of this.hazards) {
      const z = hazard.zone.data;
      if (!hazard.armed && Math.abs(this.p.x - z.x) <= z.radius + 6.5) hazard.armed = true;
      if (hazard.armed) hazard.remaining -= dt;
      if (hazard.remaining <= 0) {
        this.scene.detach(hazard.zone.group);
        hazard.zone.dispose();
        continue;
      }
      hazard.zone.update(dt);
      if (hazard.armed && Math.abs(this.p.x - z.x) <= z.radius && this.p.y <= 0.22) {
        inPoison = true;
        poisonDps = Math.max(poisonDps, z.dps);
      }
      keep.push(hazard);
    }
    this.hazards = keep;

    this.poisonContact = inPoison;
    if (inPoison) {
      this.p.hp = Math.max(0, this.p.hp - poisonDps * dt);
      this.poisonTickTimer += dt;
      if (this.poisonTickTimer >= 1) {
        this.poisonTickTimer = 0;
        this.spawnCallout(this.playerModel, `中毒 -${Math.ceil(poisonDps)}`, 'poison');
      }
      this.poisonBadge.textContent = `中毒 -${Math.ceil(poisonDps)}/s`;
    } else {
      this.poisonTickTimer = 0;
    }
    this.poisonBadge.hidden = !inPoison;
  }

  private isGrounded(): boolean {
    return this.p.y <= this.p.groundY + 0.02;
  }

  private isAiDriving(): boolean {
    return this.controlMode === 'auto';
  }

  private platformSupportAt(x: number, fromY: number): number {
    let support = 0;
    for (const platform of this.stage.platforms ?? []) {
      const width = platform.width ?? 3.4;
      if (Math.abs(x - platform.x) > width / 2) continue;
      if (platform.height > fromY + 0.06) continue;
      support = Math.max(support, platform.height);
    }
    return support;
  }

  private buildPilotState(): PilotState {
    const st = this.playerStats;
    const attackRange = st.traits.includes('cannon_shot')
      ? 8.2
      : st.traits.includes('tongue_whip')
        ? 5.4
        : st.traits.includes('knockback')
          ? 2.7
          : 2.35;
    const defendRange = Math.max(2.4, attackRange * 0.95);
    const enemies = this.enemies
      .filter((en) => en.alive)
      .map((en) => {
        const dist = Math.abs(en.x - this.p.x);
        const telegraph =
          !en.def.isBoss &&
          dist <= defendRange &&
          (en.atkTimer < 0.38 || (en.def.aiStyle === 'hopper' && en.jumpTimer < 0.32));
        return {
          x: en.x,
          y: en.y,
          hp: en.hp,
          airborne: en.y > 0.45,
          alive: en.alive,
          telegraph,
        };
      });
    let hazard: PilotState['hazard'] =
      this.hasHurdle && this.p.x < this.hurdleX + 0.9
        ? { x: this.hurdleX, kind: 'hurdle' as const }
        : null;
    if (this.stage.theme === 'sky' && this.isGrounded()) {
      const climb = (this.stage.platforms ?? []).find(
        (p) => p.height > 0.5 && p.x > this.p.x && p.x - this.p.x <= 1.35,
      );
      if (climb) hazard = { x: climb.x - 1.0, kind: 'hurdle' as const };
    }
    const boss = this.enemies.find((en) => en.def.isBoss && en.alive);
    let threat: PilotThreat | undefined;
    if (boss && boss.moveState.phase === 'telegraph' && boss.moveDef) {
      const move = boss.moveDef;
      threat = {
        kind:
          move.hitTag === 'BOTH'
            ? 'projectile'
            : move.tell === 'line'
              ? 'charge'
              : 'ground_wave',
        ticksUntilHit: Math.max(0, move.telegraphTicks - boss.moveState.ticks),
      };
      if (move.radius !== undefined) threat.radius = move.radius;
    }
    return {
      x: this.p.x,
      y: this.p.y,
      vx: this.p.vx,
      onGround: this.isGrounded(),
      hp: this.p.hp,
      maxHp: this.p.maxHp,
      goalX: this.stage.length,
      attackRange,
      defendRange,
      enemies,
      hazard,
      cooldown: {
        attack: this.p.atkCooldown,
        special: this.p.specialCooldown,
        // 举盾持续期间视为尚未冷却；有盾特性时与 special 共用冷却。
        defend: Math.max(
          this.p.guardTime,
          this.playerStats.traits.includes('shield_block') ? this.p.specialCooldown : 0,
        ),
      },
      tick: this.pilotTick,
      threat,
      hazards: this.hazards
        .filter((h) => h.armed && h.remaining > 0)
        .map((h) => ({ x: h.zone.data.x, radius: h.zone.data.radius, dps: h.zone.data.dps })),
      canJump: true,
    };
  }

  private applyPilot(input: PilotInput): void {
    const prev = this.prevPilot;
    const wasGrounded = this.isGrounded();

    if (input.jump && !prev.jump) {
      this.tryPlayerJump();
      if (wasGrounded) {
        const air = this.enemies.some(
          (en) => en.alive && en.y > 0.45 && Math.abs(en.x - this.p.x) <= 3.2,
        );
        const aiDriving = this.isAiDriving();
        this.aiAction('跳', `${aiDriving ? 'AI ' : ''}${air ? '跳打空中' : '跳'}`);
      }
    }
    if (input.defend && !prev.defend) {
      this.tryPlayerDefend();
      this.aiAction('盾', 'AI 举盾');
    }
    if (input.special && !prev.special) {
      this.tryPlayerSpecial();
      this.aiAction('爆', this.playerStats.traits.includes('shield_block') ? 'AI 举盾' : 'AI 爆发');
    }
    if (input.attack && !prev.attack) {
      this.tryPlayerAttack();
    }
    this.prevPilot = { ...input };
  }

  private tryPlayerDefend(): void {
    if (this.p.guardTime > 0) return;
    if (this.playerStats.traits.includes('shield_block')) {
      this.tryPlayerSpecial();
      return;
    }
    this.p.guardTime = 0.75;
    this.spawnCallout(this.playerModel, 'AI 举盾', 'accent');
  }

  private nearestAliveEnemy(): ActiveEnemy | null {
    let best: ActiveEnemy | null = null;
    let bestDist = Infinity;
    for (const en of this.enemies) {
      if (!en.alive) continue;
      const d = Math.abs(en.x - this.p.x);
      if (d < bestDist) {
        bestDist = d;
        best = en;
      }
    }
    return best;
  }

  private tryPlayerJump(): void {
    const traits = this.playerStats.traits;
    const grounded = this.isGrounded();
    if (grounded) {
      if (this.tutorialStep === 'move' || this.tutorialStep === 'jump') this.setTutorialStep('attack');
      if (!this.playerStats.flags.canJump && !this.jumpHintShown) {
        this.jumpHintShown = true;
        this.spawnCallout(this.playerModel, '没有弹簧腿 · 基础小跳', 'dim');
      }
      let impulse = 7.2;
      if (traits.includes('super_jump')) impulse = 10.8;
      else if (traits.includes('jump')) impulse = 9.2;
      if (traits.includes('lightweight')) impulse += 1.0;
      if (this.stage.theme === 'sky') impulse += 1.6;
      this.p.vy = impulse;
      this.p.jumpedInStep = true;
      if (traits.includes('jump')) {
        this.spawnCallout(this.playerModel, traits.includes('super_jump') ? '弹簧高跳！' : '青蛙高跳！', 'accent');
      }
    } else if (this.playerStats.flags.grounded && this.playerStats.tags.includes('bio_wing')) {
      this.spawnCallout(this.playerModel, '太沉啦飞不动！', 'bad');
    } else if (traits.includes('jet_boost') && this.p.specialCooldown <= 0.5) {
      this.p.vy = Math.max(this.p.vy, 7.8);
      this.spawnCallout(this.playerModel, '喷气升空！', 'accent');
    }
  }

  private tryPlayerAttack(): void {
    if (this.p.atkCooldown > 0) return;
    const st = this.playerStats;
    const fast = st.traits.includes('fast_hit') || st.traits.includes('meat_grinder');
    const heavy = st.traits.includes('heavy_bite');
    this.p.atkCooldown = fast ? 0.25 : heavy ? 0.56 : 0.36;
    this.p.lunge = 0.32 * this.p.facing;

    const target = this.nearestAliveEnemy();
    const isCannon = st.traits.includes('cannon_shot');
    const isTongue = st.traits.includes('tongue_whip');

    if (isCannon) {
      const dir = target ? (target.x >= this.p.x ? 1 : -1) : this.p.facing;
      this.p.facing = dir;
      const dx = target ? target.x - this.p.x : dir * 6;
      const dy = target ? target.y + 1.0 - (this.p.y + 1.4) : 0;
      const len = Math.max(0.5, Math.hypot(dx, dy));
      this.spawnProjectile({
        side: 'player',
        x: this.p.x + dir * 0.85,
        y: this.p.y + 1.45,
        vx: (dx / len) * 10.5,
        vy: (dy / len) * 10.5,
        damage: Math.max(5, Math.round(st.atk * (st.traits.includes('sky_turret') && this.p.y > 0.4 ? 1.35 : 1.0))),
        canHitAir: true,
        pierce: st.traits.includes('armor_pierce'),
        poison: st.traits.includes('poison'),
        slow: st.traits.includes('slow_on_hit'),
      });
      this.scene.shake(performance.now(), 0.04);
      return;
    }

    if (isTongue && target && Math.abs(target.x - this.p.x) <= 5.6) {
      this.p.facing = target.x >= this.p.x ? 1 : -1;
      this.spawnBeam(this.p.x + this.p.facing * 0.8, this.p.y + 1.5, target.x, target.y + 1.0, 0xf26aa8, 0.18);
      this.damageEnemy(target, Math.max(5, Math.round(st.atk * (target.y > 0.45 ? 1.25 : 1.0))), {
        canHitAir: true,
        melee: false,
      });
      return;
    }

    // 近战范围命中（可同时扫中面前距离内的敌怪）
    const range = st.traits.includes('knockback') ? 2.65 : 2.3;
    let hitAny = false;
    for (const en of this.enemies) {
      if (!en.alive) continue;
      const dx = Math.abs(en.x - this.p.x);
      if (dx <= range) {
        const dy = Math.abs(en.y - this.p.y);
        if (dy > 1.05 && !st.flags.canHitAir) {
          this.spawnCallout(en.model, '空中闪避！', 'accent');
          hitAny = true;
          continue;
        }
        let dmg = st.atk;
        if (st.traits.includes('claw_bonus')) dmg = Math.round(dmg * 1.18);
        if (st.traits.includes('air_strike') && this.p.y > 0.4) dmg = Math.round(dmg * 1.3);
        if (heavy) dmg = Math.round(dmg * 1.35);
        this.damageEnemy(en, dmg, { canHitAir: st.flags.canHitAir || this.p.y > 0.45, melee: true });
        hitAny = true;
      }
    }
    if (!hitAny && target && Math.abs(target.x - this.p.x) < 4.5) {
      this.spawnCallout(this.playerModel, '再靠近一点！', 'dim');
    }
  }

  private tryPlayerSpecial(): void {
    if (this.p.specialCooldown > 0) return;
    this.comboCount += 1;
    const st = this.playerStats;
    if (st.traits.includes('rocket_headbutt')) {
      this.p.specialCooldown = 2.5;
      this.p.dashTime = 0.28;
      this.p.vx = this.p.facing * 14.5;
      this.spawnBeam(this.p.x, this.p.y + 1.1, this.p.x - this.p.facing * 2.2, this.p.y + 1.1, 0xff6a24, 0.26);
      this.spawnCallout(this.playerModel, '火箭头槌！', 'combo');
      for (const en of this.enemies) {
        if (en.alive && Math.abs(en.x - this.p.x) <= 3.6) {
          this.damageEnemy(en, Math.round(st.atk * 1.85), { canHitAir: true, melee: true, forcePierce: true, knockback: 2.2 });
        }
      }
    } else if (st.traits.includes('shield_block')) {
      this.p.specialCooldown = 2.8;
      this.p.guardTime = 1.6;
      this.spawnCallout(this.playerModel, '举盾格挡！', 'accent');
    } else if (st.traits.includes('jet_boost')) {
      this.p.specialCooldown = 2.2;
      this.p.dashTime = 0.24;
      this.p.vx = this.p.facing * 12;
      this.p.vy = Math.max(this.p.vy, 6.4);
      this.spawnCallout(this.playerModel, '喷气爆发！', 'accent');
    } else if (st.traits.includes('charge_horn')) {
      this.p.specialCooldown = 2.4;
      this.p.dashTime = 0.22;
      this.p.vx = this.p.facing * 11.5;
      this.spawnCallout(this.playerModel, '犀牛铁头撞！', 'accent');
      for (const en of this.enemies) {
        if (en.alive && Math.abs(en.x - this.p.x) <= 3.0) {
          this.damageEnemy(en, Math.round(st.atk * 1.45), { canHitAir: false, melee: true, forcePierce: true, knockback: 1.5 });
        }
      }
    } else {
      this.p.specialCooldown = 1.6;
      this.p.dashTime = 0.2;
      this.p.vx = this.p.facing * 10;
      this.spawnCallout(this.playerModel, '灵巧冲刺！', 'accent');
    }
  }

  private damageEnemy(
    en: ActiveEnemy,
    rawDmg: number,
    opts: { canHitAir: boolean; melee: boolean; forcePierce?: boolean; knockback?: number },
  ): void {
    if (en.invincible) {
      this.spawnCallout(en.model, '变身无敌', 'dim');
      return;
    }
    const st = this.playerStats;
    const exposed =
      en.def.isBoss &&
      en.moveDef?.selfDefZeroInRecovery === true &&
      en.moveState.phase === 'recovery';
    const outcome = pveHit(
      'player',
      {
        attacker: {
          stats: { atk: rawDmg },
          multiplier: 1,
          canHitAir: opts.canHitAir,
          armorPierce: Boolean(opts.forcePierce),
          guaranteedLock: st.traits.includes('guaranteed_lock'),
          critBoost: st.traits.includes('crit_boost'),
          radarLock: st.traits.includes('radar_lock'),
          trueDamage: st.traits.includes('true_damage'),
          effects: {
            poison: st.traits.includes('poison'),
            slow: st.traits.includes('slow_on_hit'),
            knockback: st.traits.includes('knockback'),
          },
        },
        target: {
          stats: { def: exposed ? 0 : en.def.def, hp: en.hp },
          maxHp: en.maxHp,
          y: en.y,
          shielding: false,
        },
      },
      () => this.rng.next(),
    );

    if (outcome.miss) {
      this.spawnCallout(en.model, outcome.miss === 'air' ? '空中闪避！' : '闪避！', 'accent');
      return;
    }

    en.hp = outcome.hpAfter;
    if (en.def.isBoss && (this.p.y > 0.45 || en.y > 0.45)) this.airHits += 1;
    en.model.hit(performance.now() / 1000);
    this.scene.shake(performance.now(), outcome.crit ? 0.08 : 0.04);
    this.spawnCallout(
      en.model,
      outcome.crit ? `暴击 -${outcome.hpDamage}!` : `-${outcome.hpDamage}`,
      outcome.crit ? 'combo' : 'hit',
    );

    const kb = opts.knockback ?? (st.traits.includes('knockback') ? 1.2 : 0.4);
    const dir = en.x >= this.p.x ? 1 : -1;
    en.x = Math.min(this.arenaMaxX, Math.max(ARENA_MIN_X, en.x + dir * (en.def.isBoss ? kb * 0.45 : kb)));

    if (outcome.effects.poison) en.poisonTime = 4.0;
    if (outcome.effects.slow) en.slowTime = 2.6;
    if (outcome.reflect > 0) {
      this.p.hp = Math.max(0, this.p.hp - outcome.reflect);
      this.spawnCallout(this.playerModel, `反伤 -${outcome.reflect}`, 'bad');
    }

    if (en.def.isBoss && en.phase === 1 && en.hp > 0 && en.hp <= en.maxHp * 0.5) {
      en.phase = 2;
      en.model.setPhase(2);
      this.showBioFact('BOSS 二阶段', `${en.def.name}变色并膨胀 8%，招式更凶了！`);
      this.spawnCallout(en.model, '二阶段！', 'combo');
    }

    if (en.hp <= 0) this.onEnemyDefeated(en);
  }

  private damagePlayer(
    rawDmg: number,
    fromEnemy: ActiveEnemy,
    opts: { canHitAir: boolean; melee: boolean; armorPierce?: boolean; trueDamage?: boolean },
  ): void {
    const st = this.playerStats;
    this.lastHitBy = fromEnemy.def.name;
    this.lastMoveName = '';
    const reflectTrait = st.traits.includes('thorn_turtle') || st.traits.includes('spiky_puffer')
      ? 0.5
      : st.traits.includes('thorns')
        ? 0.28
        : 0;
    const outcome = pveHit(
      'enemy',
      {
        attacker: {
          stats: { atk: rawDmg },
          multiplier: 1,
          canHitAir: opts.canHitAir,
          armorPierce: opts.armorPierce,
          trueDamage: opts.trueDamage,
        },
        target: {
          stats: { def: st.def, hp: this.p.hp },
          maxHp: this.p.maxHp,
          y: this.p.y,
          shielding: this.p.guardTime > 0,
          dodge: st.traits.includes('dodge') ? 0.24 : 0,
          shield: this.shieldHp,
          reflectRatio: reflectTrait,
          steady: st.traits.includes('steady'),
          ironFortress: st.traits.includes('iron_fortress') || st.tags.includes('iron_fortress'),
          reviveAvailable: st.traits.includes('revive_tail') && !this.p.reviveUsed,
        },
      },
      () => this.rng.next(),
    );

    if (outcome.miss === 'air') {
      this.spawnCallout(this.playerModel, '跳起躲过！', 'accent');
      return;
    }
    if (outcome.miss === 'dodge') {
      this.spawnCallout(this.playerModel, '灵巧闪避！', 'accent');
      return;
    }
    if (outcome.blocked) this.spawnCallout(this.playerModel, '铁盾格挡！', 'accent');
    this.shieldHp = Math.max(0, this.shieldHp - outcome.shieldAbsorbed);
    if (outcome.shieldAbsorbed > 0) this.spawnCallout(this.playerModel, `护盾 -${outcome.shieldAbsorbed}`, 'accent');
    this.p.hp = outcome.hpAfter;
    if (outcome.hpDamage > 0) this.spawnCallout(this.playerModel, `-${outcome.hpDamage}`, 'bad');
    if (outcome.revive) {
      this.p.reviveUsed = true;
      this.spawnCallout(this.playerModel, '断尾保命！', 'combo');
    }
    this.playerModel.hit(performance.now() / 1000);
    this.scene.shake(performance.now(), 0.06);

    if (outcome.reflect > 0 && fromEnemy.alive) {
      fromEnemy.hp = Math.max(0, fromEnemy.hp - outcome.reflect);
      this.spawnCallout(fromEnemy.model, `反刺 -${outcome.reflect}`, 'accent');
      if (fromEnemy.hp <= 0) this.onEnemyDefeated(fromEnemy);
    }
    if (opts.melee && fromEnemy.alive && (st.traits.includes('bounce_knockback') || st.traits.includes('spiky_puffer'))) {
      const pushDir = fromEnemy.x >= this.p.x ? 1 : -1;
      fromEnemy.x = Math.min(this.arenaMaxX, Math.max(ARENA_MIN_X, fromEnemy.x + pushDir * 1.4));
      this.spawnCallout(fromEnemy.model, '弹飞！', 'accent');
    }
  }

  private onEnemyDefeated(en: ActiveEnemy): void {
    en.alive = false;
    this.cb.onCodexDefeat(en.def.id);
    en.model.setDown(true);
    en.dotEl.classList.add('dead');
    this.spawnCallout(en.model, en.def.isBoss ? 'BOSS 击倒！' : '击败！', 'combo');

    // 延迟淡出隐藏倒地小怪
    window.setTimeout(() => {
      if (!en.alive) {
        en.model.root.visible = false;
        en.model.shadow.visible = false;
      }
    }, 650);

    // 每关固定 3 次：两波小怪 + BOSS；波内全灭才触发一次。
    const wave = en.wave;
    if (!this.waveLooted[wave] && !this.enemies.some((other) => other.alive && other.wave === wave)) {
      this.waveLooted[wave] = true;
      this.triggerLoot(wave, en);
    }
  }

  private triggerLoot(wave: 0 | 1 | 2, fallen: ActiveEnemy): void {
    const round = Math.min(3, wave + 1) as 1 | 2 | 3;
    this.lootServed = Math.max(this.lootServed, round);
    this.lootProgress.textContent = `战利品 ${this.lootServed}/3`;
    const members = this.enemies.filter((en) => en.wave === wave);
    const provider =
      members.find((en) => (en.def.dropPool?.length ?? 0) > 0) ??
      this.enemies.find((en) => (en.def.dropPool?.length ?? 0) > 0);
    const encounter = provider?.def ?? fallen.def;

    this.lootPaused = true;
    this.paused = true;
    this.accumulator = 0;
    this.updateAutoBar();

    const openLoot = (): void => {
      this.lootIntroPending = false;
      if (!this.active || this.finished) return;
      this.cb.onRequestLoot(encounter, round, (option, nextStats) => {
        this.applyLootPick(option, nextStats);
        this.lootPaused = false;
        this.paused = this.userPaused;
        if (this.tutorialStep === 'loot') this.finishTutorial();
        this.updateAutoBar();
        this.updatePlayerBar();
        if (round === 3) {
          this.showBioFact('BOSS 击倒！', '终点旗帜就在前方！冲过终点拱门完成本关！');
        }
      });
    };

    if (round === 1 && this.tutorialStep !== 'done' && !this.tutorialDoneOnce) {
      this.setTutorialStep('loot');
      this.lootIntroPending = true;
      window.setTimeout(openLoot, 700);
    } else {
      openLoot();
    }
  }

  private applyLootPick(option: LootOption, nextStats: CreatureStats): void {
    const hpDelta = Math.max(0, nextStats.hp - this.p.maxHp);
    this.playerStats = nextStats;
    this.p.maxHp = nextStats.hp;
    if (hpDelta > 0) this.p.hp = Math.min(this.p.maxHp, this.p.hp + hpDelta);

    if (option.kind === 'part') {
      this.spawnCallout(this.playerModel, '进化变身！', 'combo');
    } else if (option.kind === 'siphon') {
      const heal = Math.round(this.p.maxHp * (option.effect?.healRatio ?? 0.3));
      this.p.hp = Math.min(this.p.maxHp, this.p.hp + heal);
      this.spawnCallout(this.playerModel, `生命汲取 +${heal}`, 'heal');
    } else if (option.kind === 'shield') {
      const shield = Math.round(this.p.maxHp * (option.effect?.shieldRatio ?? 0.25));
      this.shieldHp = Math.max(this.shieldHp, shield);
      this.spawnCallout(this.playerModel, `进化护盾 +${shield}`, 'accent');
    } else if (option.kind === 'bank') {
      this.bankedSource += option.effect?.source ?? 15;
      this.spawnCallout(this.playerModel, `暂存源质 +${option.effect?.source ?? 15}`, 'combo');
    }
    this.p.hp = Math.min(this.p.maxHp, this.p.hp);
  }

  update(dt: number, now: number): void {
    if (!this.active) return;
    // 固定 1/60 步长：1× / 2× 只改变每帧模拟步数，不改变每步输入与判定。
    this.accumulator += Math.min(0.1, Math.max(0, dt)) * this.speed;
    let steps = 0;
    while (this.accumulator >= 1 / 60 && steps < 8) {
      this.accumulator -= 1 / 60;
      if (this.paused || this.finished) break;
      this.step(1 / 60, now);
      steps += 1;
    }
    if (this.paused || this.finished) this.accumulator = 0;
  }

  private step(dt: number, now: number): void {
    this.updateFloats(now);
    this.updateBeams(dt);

    for (const en of this.enemies) {
      en.model.update(dt, now / 1000);
    }

    if (this.paused || this.finished) return;

    this.elapsed += dt;
    this.pilotTick += 1;
    this.bossTick += 1;
    if (this.bioBannerTimer > 0) {
      this.bioBannerTimer -= dt;
      if (this.bioBannerTimer <= 0) this.bioBanner.hidden = true;
    }
    if (this.aiActionTimer > 0) {
      this.aiActionTimer = Math.max(0, this.aiActionTimer - dt);
      if (this.aiActionTimer === 0) this.aiActionEl.hidden = true;
    }

    // ---- 0. 持续伤害地形 + 手动/自动输入 ----
    this.updateHazards(dt);
    const context = this.buildPilotState();
    if (this.controlMode === 'manual') {
      this.manualControl.setInput(this.manualInput);
      this.control = this.manualControl;
    } else {
      this.control = this.autoControl;
    }
    this.pilot = this.control.sample(context);
    this.applyPilot(this.pilot);

    // ---- 1. 玩家水平移动 & 矮木桩障碍碰撞 ----
    const moveL = this.pilot.left;
    const moveR = this.pilot.right;
    const holdJump = this.pilot.jump;

    const baseSpd = 3.2 + (this.playerStats.spd / 100) * 2.2;
    const spd = baseSpd * (this.p.slowTime > 0 ? 0.55 : 1) * (this.playerStats.traits.includes('propeller_boost') ? 1.18 : 1);

    if (this.p.dashTime <= 0) {
      if (moveL && !moveR) {
        this.p.vx = -spd;
        this.p.facing = -1;
      } else if (moveR && !moveL) {
        this.p.vx = spd;
        this.p.facing = 1;
      } else {
        this.p.vx = 0;
      }
    }

    const prevX = this.p.x;
    const prevY = this.p.y;
    let nextX = Math.min(this.arenaMaxX, Math.max(ARENA_MIN_X, this.p.x + this.p.vx * dt));

    // 教学矮木桩（高度 0.55）：AI 会提前起跳越过。
    if (this.hasHurdle && this.p.y < 0.45 && Math.abs(nextX - this.hurdleX) < 0.55) {
      if (prevX < this.hurdleX && nextX > this.hurdleX - 0.55) {
        nextX = this.hurdleX - 0.55;
      } else if (prevX > this.hurdleX && nextX < this.hurdleX + 0.55) {
        nextX = this.hurdleX + 0.55;
      }
    }

    // 还没击败关底 BOSS 时，终点拱门暂时挡路
    const boss = this.enemies.find((e) => e.def.isBoss);
    if (boss && boss.alive && nextX > this.stage.length - 1.2) {
      nextX = this.stage.length - 1.2;
    }

    this.p.x = nextX;

    // 垂直物理、浮岛平台与滞空滑翔
    const gliding = holdJump && this.p.vy < 0 && this.p.y > 0.25 && this.playerStats.flags.canGlide;
    this.p.vy += (gliding ? GRAVITY * 0.22 : GRAVITY) * dt;
    this.p.y += this.p.vy * dt;
    const support = this.platformSupportAt(this.p.x, Math.max(prevY, this.p.y));
    const landingY = this.p.vy <= 0 ? support : 0;
    if (this.p.y <= landingY && prevY >= landingY - 0.08) {
      if (prevY > landingY + 0.9 && this.playerStats.traits.includes('land_shock')) {
        for (const en of this.enemies) {
          if (en.alive && Math.abs(en.x - this.p.x) <= 2.6 && en.y <= 0.4) {
            this.damageEnemy(en, Math.max(4, Math.round(this.playerStats.atk * 0.75)), { canHitAir: false, melee: false, knockback: 1.0 });
          }
        }
        this.spawnCallout(this.playerModel, '震荡落地！', 'accent');
      }
      this.p.y = landingY;
      this.p.vy = 0;
      this.p.groundY = landingY;
    } else if (this.isGrounded() && support < this.p.groundY - 0.01) {
      // 走出平台边缘，开始下落
      this.p.groundY = 0;
    }

    // ---- 2. 操作教学：移动 → 跳跃 → 观察战斗 → 红圈闪避 → 战利品 ----
    if (this.tutorialStep === 'move' && this.p.x > 2.2) this.setTutorialStep('jump');
    if (this.tutorialStep === 'attack' && this.elapsed - this.tutorialStepAt >= 2.2) {
      this.setTutorialStep('dodge');
    }

    // ---- 3. 玩家被动（回血、特斯拉电尾）与状态冷却 ----
    if (this.p.atkCooldown > 0) this.p.atkCooldown = Math.max(0, this.p.atkCooldown - dt);
    if (this.p.specialCooldown > 0) this.p.specialCooldown = Math.max(0, this.p.specialCooldown - dt);
    if (this.p.guardTime > 0) this.p.guardTime = Math.max(0, this.p.guardTime - dt);
    if (this.p.dashTime > 0) this.p.dashTime = Math.max(0, this.p.dashTime - dt);
    if (this.p.slowTime > 0) this.p.slowTime = Math.max(0, this.p.slowTime - dt);

    if (this.playerStats.traits.includes('regen')) {
      this.p.regenTick += dt;
      if (this.p.regenTick >= 2.0 && this.p.hp < this.p.maxHp) {
        this.p.regenTick = 0;
        const heal = Math.max(2, Math.round(this.p.maxHp * 0.06));
        this.p.hp = Math.min(this.p.maxHp, this.p.hp + heal);
        this.spawnCallout(this.playerModel, `+${heal}`, 'heal');
      }
    }
    if (this.playerStats.traits.includes('tesla_zap')) {
      this.p.teslaTick -= dt;
      const tEn = this.nearestAliveEnemy();
      if (this.p.teslaTick <= 0 && tEn && Math.abs(tEn.x - this.p.x) <= 5.5) {
        this.p.teslaTick = 2.0;
        this.spawnBeam(this.p.x - this.p.facing * 0.4, this.p.y + 1.5, tEn.x, tEn.y + 1.0, 0x4cc9ff, 0.22);
        this.damageEnemy(tEn, Math.max(4, Math.round(this.playerStats.atk * 0.7)), { canHitAir: true, melee: false });
      }
    }

    // ---- 4. 沿途小怪 & 关底 BOSS AI ----
    this.updateEnemies(dt);
    this.updatePendingHits();
    this.updateBossPoison(dt);
    this.updateProjectiles(dt);

    this.bossFx.update(this.elapsed * 1000);
    // ---- 5. 同步 3D 玩家与 2.5D 跟随镜头 ----
    this.p.lunge *= Math.max(0, 1 - dt * 14);
    this.playerModel.setWorld(this.p.x, this.p.y, 0);
    this.playerModel.setFacing(this.p.facing);
    this.playerModel.setMoving(Math.abs(this.p.vx) > 0.2);
    this.playerModel.setLunge(this.p.lunge);
    const focusBoss = this.enemies.find((en) => en.def.isBoss && en.alive);
    const focusX =
      focusBoss && Math.abs(focusBoss.x - this.p.x) < 12
        ? (this.p.x + focusBoss.x) / 2 - 1.8
        : this.p.x;
    this.scene.setFollowX(focusX);
    this.scene.setFinishLocked(Boolean(boss?.alive));

    this.updatePlayerBar();
    this.updateTargetBar();
    this.updateMinimap();

    // ---- 6. 抵达终点旗帜（且 BOSS 已倒）→ 第 1 关通关！ ----
    if ((!boss || !boss.alive) && this.p.x >= this.stage.length - 0.8) {
      this.finished = true;
      this.cleanupFx();
      const stars = rateStars(this.stage.id, {
        cleared: true,
        hpRatio: this.p.hp / Math.max(1, this.p.maxHp),
        seconds: this.elapsed,
        tutorialSteps: this.tutorialSteps,
        dodgedHeavyBites: this.dodgedHeavyBites,
        airHits: this.airHits,
        comboCount: this.comboCount,
        mechPartCount: this.mechPartCount,
        maxPartLevel: this.maxPartLevel,
      });
      const outcome = this.cb.onStageClear(this.elapsed, stars, this.bankedSource);
      this.showVictory(stars, outcome);
    } else if (this.p.hp <= 0) {
      // INT-10：1-1 教学未完成前阵亡，原地满血复活重练当前步，远征不受影响。
      if (this.entryMode === 'expedition' && this.stage.number === 1 && this.tutorialStep !== 'done' && !this.tutorialDoneOnce) {
        this.p.hp = this.p.maxHp;
        this.p.vy = 0;
        this.tutorialStepAt = this.elapsed;
        this.spawnCallout(this.playerModel, '蛋壳 0 号急救！满血重练', 'combo');
        this.updatePlayerBar();
        return;
      }
      this.finished = true;
      this.playerModel.setDown(true);
      this.cleanupFx();
      this.cb.onStageFail(this.elapsed, this.bankedSource);
      this.showDefeat();
    }
  }

  private updateEnemies(dt: number): void {
    for (const en of this.enemies) {
      if (!en.alive) continue;

      const dx = this.p.x - en.x;
      const dist = Math.abs(dx);

      // 靠近 8.5m 时唤醒该遭遇，并弹出生物科普条！
      if (!en.awake && dist <= 8.5) {
        en.awake = true;
        this.showBioFact(en.def.bioTag, en.def.bioFact);
        const codex = this.cb.onCodexEncounter(en.def.id);
        if (codex) {
          this.newCodex.push({ name: codex.name.zh, fact: codex.fact });
          this.showCodexBadge(codex.name.zh);
        }
      }
      if (!en.awake) continue;

      const dir: 1 | -1 = dx >= 0 ? 1 : -1;
      en.facing = dir;

      if (en.def.isBoss) {
        this.updateBossMove(en);
        const auto = this.stage.bossPassive?.autoAttack;
        if (auto && en.alive) {
          en.autoAttackTimer -= dt;
          if (en.autoAttackTimer <= 0) {
            en.autoAttackTimer = Math.max(0.2, auto.intervalTicks / 30);
            const damage = Math.max(1, Math.round(auto.damageMul * en.def.atk));
            this.spawnBeam(en.x, en.y + 1.2, this.p.x, this.p.y + 1.0, 0x8dffef, 0.24);
            this.damagePlayer(damage, en, { canHitAir: auto.hitTag !== 'GROUND', melee: false });
          }
        }
      }

      const baseSpd = 1.2 + (en.def.spd / 100) * 1.5;
      const spd = baseSpd * (en.slowTime > 0 ? 0.55 : 1);
      const stopDist = en.def.isBoss ? 2.2 : 1.65;
      const bossBusy = en.def.isBoss && (en.moveState.phase !== 'idle' || en.stunTicks > 0);
      en.vx = !bossBusy && dist > stopDist ? dir * spd : 0;

      // 跳跃型青蛙（非 BOSS）
      if (!en.def.isBoss && en.def.aiStyle === 'hopper') {
        en.jumpTimer -= dt;
        if (en.jumpTimer <= 0 && en.y <= 0.02) {
          en.vy = en.def.isBoss ? 9.4 : 7.8;
          en.vx = dir * spd * 1.4;
          en.jumpTimer = en.def.isBoss ? 2.9 : 2.6;
          this.spawnCallout(en.model, en.def.isBoss ? '蛙王高跳砸地！' : '跳起！', 'dim');
        }
      }

      const prevY = en.y;
      const flyer = en.def.aiStyle === 'flyer' || en.def.kind === 'boss_eagle_king';
      if (en.def.kind === 'boss_eagle_king') {
        en.vy = 0;
        const target = en.airborne ? 2.3 : 0.6;
        en.y += (target - en.y) * Math.min(1, dt * 8);
      } else if (flyer) {
        en.vy = 0;
        en.y = 0.82 + Math.sin(performance.now() / 420 + en.x) * 0.1;
      } else {
        en.vy += GRAVITY * dt;
      }
      en.x = Math.min(this.arenaMaxX, Math.max(this.hasHurdle ? this.hurdleX + 1.2 : 0.6, en.x + en.vx * dt));
      if (!flyer) en.y += en.vy * dt;
      if (!flyer && en.y <= 0) {
        if (!en.def.isBoss && prevY > 0.85 && dist <= 2.1) {
          this.damagePlayer(en.def.atk, en, { canHitAir: false, melee: false });
        }
        en.y = 0;
        en.vy = 0;
      }

      // 近战攻击（BOSS 由招式状态机负责）
      if (!en.def.isBoss) {
        en.atkTimer -= dt;
        if (en.atkTimer <= 0 && dist <= stopDist + 0.35) {
          en.atkTimer = 1.25;
          en.lunge = 0.25 * dir;
          this.damagePlayer(en.def.atk, en, { canHitAir: false, melee: true });
        }
      }

      // 中毒与减速
      if (en.slowTime > 0) en.slowTime = Math.max(0, en.slowTime - dt);
      if (en.poisonTime > 0) {
        en.poisonTime -= dt;
        en.poisonTick += dt;
        if (en.poisonTick >= 0.85) {
          en.poisonTick = 0;
          const d = Math.max(2, Math.round(en.maxHp * 0.04));
          en.hp = Math.max(0, en.hp - d);
          this.spawnCallout(en.model, `中毒 -${d}`, 'poison');
          if (en.hp <= 0) this.onEnemyDefeated(en);
        }
      }

      en.lunge *= Math.max(0, 1 - dt * 14);
      en.model.setWorld(en.x, en.y, 0);
      en.model.setFacing(en.facing);
      en.model.setMoving(Math.abs(en.vx) > 0.15);
      en.model.setLunge(en.lunge);
    }
  }

  /** 每 2 个 60Hz step 推进一次 30Hz BOSS 招式状态机。 */
  private updateBossMove(en: ActiveEnemy): void {
    if (this.bossTick % 2 !== 0) return;
    if (en.stunTicks > 0) {
      en.stunTicks -= 1;
      this.bossTellLabel.textContent = '撞停 · 晕眩！';
      this.bossTellLabel.hidden = false;
      this.positionBossTell(en);
      en.model.setExposed(true);
      this.bossFx.clear();
      if (en.stunTicks === 0) en.model.setExposed(false);
      return;
    }
    const moveSet = this.stage.bossMoves;
    if (moveSet.length === 0) return;
    const distance = Math.abs(this.p.x - en.x);
    const input: BossTickInput = {
      hp: en.hp,
      maxHp: en.maxHp,
      phase: en.phase,
      playerX: this.p.x,
      playerY: this.p.y,
      onGround: this.isGrounded(),
      distance,
      globalTick: Math.floor(this.bossTick / 2),
      atk: en.def.atk,
      rng: () => this.bossRng.next(),
    };
    const out = stepBossMove(en.moveState, input, moveSet, this.stage.bossPassive);
    const wasAirborne = en.airborne;
    en.airborne = out.airborne;
    en.invincible = out.invincible;
    en.moveState = out.state;
    const now = this.elapsed * 1000;
    if (en.def.kind === 'boss_eagle_king') {
      if (en.airborne) {
        en.model.setExposed(false);
      } else if (wasAirborne) {
        this.bossTellLabel.textContent = '落地硬直 · 破绽！';
        this.bossTellLabel.hidden = false;
        this.positionBossTell(en);
        en.model.setExposed(true);
      }
    }
    const move = out.event?.moveId
      ? moveSet.find((item) => item.id === out.event?.moveId) ?? null
      : en.moveDef;
    if (move) en.moveDef = move;

    if (out.event?.type === 'transform') {
      en.phase = out.event.phase === 2 ? 2 : en.phase;
      en.model.setPhase(2);
      this.showBioFact('BOSS 变身', `${en.def.name}进入二阶段：变身期间无敌，闪白结束后再输出！`);
      this.spawnCallout(en.model, '变身无敌！', 'combo');
      this.bossFx.active(now);
      this.scene.shake(performance.now(), 0.08);
      this.bossTellLabel.hidden = true;
      return;
    }
    if (out.event?.type === 'telegraph' && move) {
      this.showBossTelegraph(en, move, now);
      return;
    }
    if (out.event?.type === 'active' && move) {
      this.bossFx.active(now);
      this.scene.shake(now, 0.07);
      this.bossTellLabel.hidden = true;
      en.lunge = (this.p.x >= en.x ? 1 : -1) * 0.28;
      if (move.id === 'croc.deathroll' && !out.hit) this.dodgedHeavyBites += 1;
      if (out.hit) {
        if (move.projectileSpeed !== undefined) {
          this.spawnBossProjectile(en, move, out.hit.damage, out.hit.tag);
        } else {
          this.applyBossHit(en, move, out.hit.damage, out.hit.tag);
        }
        if (move.createsHazard) {
          const ratio = move.createsHazard.dpsRatio;
          this.addHazardZone(
            this.p.x,
            move.createsHazard.radius,
            Math.max(1, Math.round(this.p.maxHp * ratio)),
            move.createsHazard.ticks,
            true,
          );
        }
        const baseDamage = Math.max(1, Math.round(move.damageMul * en.def.atk));
        if (move.multiHit && move.multiHit.count > 1) {
          for (let i = 1; i < move.multiHit.count; i += 1) {
            this.pendingHits.push({
              at: this.elapsed + (move.multiHit.intervalTicks / 30) * i,
              damage: baseDamage,
              tag: move.hitTag,
              radius: move.radius,
              x: this.p.x,
              source: en,
              moveName: move.name.zh,
            });
          }
        }
        if (move.secondaryHit) {
          const second = move.secondaryHit;
          this.pendingHits.push({
            at: this.elapsed + Math.max(0.25, move.activeTicks / 30 + 0.15),
            damage: Math.max(1, Math.round(second.damageMul * en.def.atk)),
            tag: second.hitTag,
            radius: second.radius,
            x: this.p.x,
            source: en,
            moveName: `${move.name.zh} · 二次震波`,
          });
        }
      } else {
        this.spawnCallout(this.playerModel, '躲开了！', 'accent');
      }
      return;
    }
    if (out.event?.type === 'recovery') {
      this.bossTellLabel.hidden = true;
      if (move?.selfDefZeroInRecovery) {
        this.bossTellLabel.textContent = '翻肚皮 · 破绽！';
        this.bossTellLabel.hidden = false;
        this.positionBossTell(en);
        en.model.setExposed(true);
      }
      return;
    }
    if (out.event?.type === 'idle') {
      this.bossTellLabel.hidden = true;
      en.moveDef = null;
      en.model.setExposed(false);
      this.bossFx.clear();
      return;
    }
    if (en.moveState.phase === 'recovery' && move?.selfDefZeroInRecovery) {
      this.bossTellLabel.textContent = '翻肚皮 · 破绽！';
      this.bossTellLabel.hidden = false;
      this.positionBossTell(en);
      en.model.setExposed(true);
    }
  }

  private showBossTelegraph(en: ActiveEnemy, move: BossMoveDef, now: number): void {
    const duration = Math.max(0.2, move.telegraphTicks / 30);
    this.bossTellLabel.textContent = `蓄力 · ${move.name.zh}`;
    this.bossTellLabel.hidden = false;
    this.positionBossTell(en);
    if (move.tell === 'circle') {
      this.bossFx.showCircle(this.p.x, 0, move.radius ?? 2.6, duration, now);
    } else if (move.tell === 'line') {
      const dir = this.p.x >= en.x ? 1 : -1;
      const angle = dir > 0 ? 0 : Math.PI;
      const length = move.id === 'croc.deathroll' ? 4.5 : Math.min(12, Math.max(3.2, Math.abs(this.p.x - en.x) + 2.2));
      this.bossFx.showLine(en.x, 0, angle, length, 1.35, duration, now);
    } else if (move.tell === 'self') {
      this.bossFx.showSelf(en.x, en.y + 0.85, 0, duration, now);
    }
    if (move.id === 'overlord.rocket') {
      this.spawnBeam(en.x, 0.08, this.p.x, 0.08, 0xff3b30, duration);
    }
  }

  private positionBossTell(en: ActiveEnemy): void {
    en.model.getHeadWorld(this.tmpVec);
    this.scene.project(this.tmpVec, this.projPt);
    if (!this.projPt.visible) {
      this.bossTellLabel.hidden = true;
      return;
    }
    this.bossTellLabel.style.left = `${this.projPt.x}px`;
    this.bossTellLabel.style.top = `${Math.max(92, this.projPt.y - 10)}px`;
  }

  private applyBossHit(en: ActiveEnemy, move: BossMoveDef, damage: number, tag: MoveHitTag): void {
    if (tag === 'AIR' && this.p.y <= 0.45) return;
    if (tag === 'GROUND' && this.p.y > 0.65) {
      this.spawnCallout(this.playerModel, '跳起躲过！', 'accent');
      return;
    }
    const guarded = this.p.guardTime > 0;
    this.damagePlayer(damage, en, { canHitAir: tag !== 'GROUND', melee: false, armorPierce: (move.ignoresDefRatio ?? 0) > 0 });
    this.lastMoveName = move.name.zh;
    const poison = this.stage.bossPassive?.poisonOnHit;
    if (poison) {
      this.bossPoisonStacks = Math.min(poison.maxStacks, this.bossPoisonStacks + 1);
      this.bossPoisonRemaining = poison.ticks / 30;
      this.bossPoisonDps = Math.max(1, Math.round(this.p.maxHp * poison.dpsRatio));
    }
    if (guarded) {
      this.spawnCallout(this.playerModel, '盾牌减伤！', 'accent');
      this.scene.shake(performance.now(), 0.03);
      if (move.blockStunTicks) en.stunTicks = move.blockStunTicks;
    }
    void move;
  }

  private spawnBossProjectile(en: ActiveEnemy, move: BossMoveDef, damage: number, tag: MoveHitTag): void {
    const speed = move.projectileSpeed ?? 5.4;
    const tx = this.p.x - en.x;
    const ty = this.p.y + 1.1 - (en.y + 1.4);
    const len = Math.max(0.5, Math.hypot(tx, ty));
    this.spawnProjectile({
      side: 'enemy',
      x: en.x + (this.p.x >= en.x ? 0.8 : -0.8),
      y: en.y + 1.35,
      vx: (tx / len) * speed,
      vy: (ty / len) * speed,
      damage,
      canHitAir: tag !== 'GROUND',
      pierce: false,
      poison: false,
      slow: false,
    });
  }

  private spawnProjectile(init: Omit<Projectile3D, 'mesh' | 'life'>): void {
    const geo = new THREE.SphereGeometry(init.side === 'enemy' ? 0.24 : 0.18, 8, 6);
    const mat = new THREE.MeshBasicMaterial({ color: init.side === 'enemy' ? 0x9bff59 : 0xff6e4a });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(init.x, init.y, 0);
    this.scene.attach(mesh);
    this.projectiles.push({ ...init, mesh, life: 2.2 });
  }

  private updateProjectiles(dt: number): void {
    const alive: Projectile3D[] = [];
    for (const pr of this.projectiles) {
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.mesh.position.set(pr.x, pr.y, 0);

      let hit = false;
      if (pr.side === 'player') {
        for (const en of this.enemies) {
          if (!en.alive) continue;
          if (Math.hypot(pr.x - en.x, pr.y - (en.y + 1.0)) <= (en.def.isBoss ? 1.35 : 0.95)) {
            this.damageEnemy(en, pr.damage, { canHitAir: pr.canHitAir, melee: false, forcePierce: pr.pierce });
            hit = true;
            break;
          }
        }
      } else if (Math.hypot(pr.x - this.p.x, pr.y - (this.p.y + 1.1)) <= 0.9) {
        const boss = this.enemies.find((e) => e.def.isBoss) ?? this.enemies[0];
        if (boss) this.damagePlayer(pr.damage, boss, { canHitAir: pr.canHitAir, melee: false });
        hit = true;
      }

      if (hit || pr.life <= 0 || pr.y < 0) {
        this.scene.detach(pr.mesh);
        pr.mesh.geometry.dispose();
        (pr.mesh.material as THREE.Material).dispose();
        continue;
      }
      alive.push(pr);
    }
    this.projectiles = alive;
  }

  private spawnBeam(x1: number, y1: number, x2: number, y2: number, color: number, duration: number): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.max(0.2, Math.hypot(dx, dy));
    const geo = new THREE.CylinderGeometry(0.06, 0.06, len, 6);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0.1);
    mesh.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
    this.scene.attach(mesh);
    this.beams.push({ mesh, life: duration, maxLife: duration });
  }

  private updateBeams(dt: number): void {
    const alive: BeamFx3D[] = [];
    for (const b of this.beams) {
      b.life -= dt;
      if (b.life <= 0) {
        this.scene.detach(b.mesh);
        b.mesh.geometry.dispose();
        (b.mesh.material as THREE.Material).dispose();
        continue;
      }
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, b.life / b.maxLife);
      alive.push(b);
    }
    this.beams = alive;
  }

  private updatePlayerBar(): void {
    const pct = Math.max(0, Math.min(100, (this.p.hp / Math.max(1, this.p.maxHp)) * 100));
    this.playerHpFill.style.width = `${pct}%`;
    const shield = this.shieldHp > 0 ? ` · 盾 ${Math.ceil(this.shieldHp)}` : '';
    const high = this.p.groundY > 0.5 ? ' · 高台' : '';
    this.playerHpText.textContent = `${Math.ceil(this.p.hp)} / ${this.p.maxHp}${shield}${high}`;
  }

  private updateTargetBar(): void {
    const target = this.nearestAliveEnemy();
    if (!target || Math.abs(target.x - this.p.x) > 10.5) {
      this.targetPanel.hidden = true;
      return;
    }
    this.targetPanel.hidden = false;
    this.targetPanel.classList.toggle('boss', target.def.isBoss);
    this.targetNameEl.textContent = target.def.isBoss ? `BOSS · ${target.def.name}` : target.def.name;
    this.targetBioEl.textContent = `${target.def.bioTag}${target.phase === 2 ? ' · 二阶段' : ''}${target.airborne ? ' · 升空盘旋' : ''}`;
    const pct = Math.max(0, Math.min(100, (target.hp / Math.max(1, target.maxHp)) * 100));
    this.targetHpFill.style.width = `${pct}%`;
    this.targetHpText.textContent = `${Math.ceil(target.hp)} / ${target.maxHp}`;
  }

  private updateMinimap(): void {
    const pct = Math.max(0, Math.min(100, (this.p.x / this.stage.length) * 100));
    this.minimapPlayerDot.style.left = `${pct}%`;
    const remain = Math.max(0, Math.round(this.stage.length - this.p.x));
    const nextEn = this.enemies.find((e) => e.alive && e.x >= this.p.x - 1);
    if (!nextEn) {
      this.minimapStatus.textContent = `距离终点 ${remain}m · 冲向终点旗帜！`;
    } else if (nextEn.def.isBoss) {
      this.minimapStatus.textContent = `距离终点 ${remain}m · 前方 BOSS：${nextEn.def.name}`;
    } else {
      this.minimapStatus.textContent = `距离终点 ${remain}m · 前方：${nextEn.def.name}`;
    }
  }

  private spawnCallout(
    model: { getHeadWorld: (out: THREE.Vector3) => THREE.Vector3 },
    text: string,
    tone: 'hit' | 'bad' | 'accent' | 'combo' | 'heal' | 'poison' | 'dim',
  ): void {
    model.getHeadWorld(this.tmpVec);
    this.scene.project(this.tmpVec, this.projPt);
    if (!this.projPt.visible) return;
    const node = el('div', `damage-number tone-${tone}`, text);
    const jitter = ((this.pilotTick * 17 + text.length * 7) % 28) - 14;
    node.style.left = `${this.projPt.x + jitter}px`;
    node.style.top = `${this.projPt.y - 16}px`;
    this.floatLayer.append(node);
    this.floats.push({ node, born: performance.now() });
  }

  private updateFloats(now: number): void {
    this.floats = this.floats.filter((f) => {
      if (now - f.born > 920) {
        f.node.remove();
        return false;
      }
      return true;
    });
  }

  private threeStarCondition(): string {
    switch (this.stage.number) {
      case 1: return '完成 5 步操作教学且 90s 内通关';
      case 2: return '85s 内通关';
      case 3: return '至少躲开 2 次死亡翻滚';
      case 4: return '至少 5 次对空命中';
      case 5: return '触发至少 1 次特殊组合';
      case 6: return '95s 内通关';
      case 7: return '装备至少 2 件机械件';
      case 8: return '最高零件等级 3 或触发特殊组合';
      default: return '完成本关专属挑战';
    }
  }

  private showVictory(
    stars: number,
    outcome: SettleOutcome & { firstClear: boolean; baseSource: number; starBonus: number; unlockedParts?: string[] },
  ): void {
    this.resultTitle.textContent = this.entryMode === 'practice' ? `练习 · 第 ${this.stage.number} 关完成` : `第 ${this.stage.number} 关通关！`;
    this.resultTitle.className = 'result-title left';
    this.resultSub.textContent = this.entryMode === 'practice'
      ? `${this.stage.name} · 练习结算 · 不计首通、不解锁下一关`
      : this.stage.number >= 8
        ? `${this.stage.name} · 第一卷通关！`
        : `${this.stage.name} · 远征第 ${this.stage.number} 关完成，断点已保存`;
    this.continueBtn.hidden = this.entryMode !== 'expedition' || this.stage.number >= 8;
    if (this.stage.number >= 8 && this.entryMode === 'expedition') {
      this.continueBtn.hidden = true;
      this.newRunBtn.hidden = true;
    } else if (this.entryMode === 'expedition') {
      this.newRunBtn.hidden = true;
    }
    this.retryBtn.hidden = this.entryMode === 'expedition';
    this.asmBtn.hidden = false;
    this.asmBtn.textContent = this.entryMode === 'expedition' ? '暂退' : '回装配车间';
    this.dirBtn.textContent = this.entryMode === 'expedition' ? '结束本关回目录' : '返回关卡目录';
    this.resultStats.replaceChildren();
    this.addStat('通关用时', `${this.elapsed.toFixed(1)}s`);
    this.addStat('星级', '★'.repeat(stars) + '☆'.repeat(3 - stars));
    this.addStat('三星条件', this.threeStarCondition(), 'note');
    this.addStat('剩余生命', `${Math.ceil(this.p.hp)} HP`);
    this.addStat('源质总计', `+${outcome.sourceDelta}`, 'source');
    if (outcome.breakdown.firstClear > 0) this.addStat('首通源质', `+${outcome.breakdown.firstClear}`, 'source');
    if (outcome.breakdown.repeat > 0) this.addStat('重复通关', `+${outcome.breakdown.repeat}`, 'source');
    if (outcome.breakdown.banked > 0) this.addStat('提纯落袋', `+${outcome.breakdown.banked}`, 'source');
    if (outcome.starChest) {
      this.addStat('新星箱', `${outcome.starChest.threshold}★ · +${outcome.starChest.source}（待领取）`, 'source');
    }
    this.addStat('第一卷星数', `${outcome.totalStars} / 24`);
    if (outcome.unlockedParts && outcome.unlockedParts.length > 0) {
      this.addStat('新解锁零件', `${outcome.unlockedParts.length} 件`, 'source');
    }
    this.codexStrip.replaceChildren();
    if (this.newCodex.length > 0) {
      this.codexStrip.append(el('div', 'codex-strip-title', '本关新收录科普卡'));
      const row = el('div', 'codex-strip-cards');
      for (const entry of this.newCodex.slice(0, 3)) {
        const card = el('div', 'codex-strip-card');
        card.append(el('b', '', entry.name));
        if (entry.fact) card.append(el('span', '', entry.fact));
        row.append(card);
      }
      this.codexStrip.append(row);
    }
    this.resultModal.hidden = false;
  }

  private showDefeat(): void {
    this.resultTitle.textContent = this.entryMode === 'practice' ? '练习 · 挑战失败' : t('battle.lose');
    this.resultTitle.className = 'result-title right';
    this.resultSub.textContent = this.entryMode === 'practice'
      ? '练习 · 不计首通；可立即重练本关，局外资产与远征断点不受影响。'
      : `远征结束：本局临时拼装已清空，本关收益作废。${this.lastHitBy ? `死因：被「${this.lastHitBy}」${this.lastMoveName ? `的「${this.lastMoveName}」` : ''}击败。` : ''}`;
    this.continueBtn.hidden = true;
    this.newRunBtn.hidden = this.entryMode !== 'expedition';
    this.retryBtn.hidden = this.entryMode === 'expedition';
    this.asmBtn.hidden = this.entryMode === 'expedition';
    this.asmBtn.textContent = '回装配车间';
    this.dirBtn.textContent = this.entryMode === 'expedition' ? '回主页面' : '返回关卡目录';
    this.resultStats.replaceChildren();
    const defeated = this.enemies.filter((e) => !e.alive).length;
    this.addStat('已推进距离', `${Math.round(this.p.x)} / ${this.stage.length}m`);
    this.addStat('已击败敌人', `${defeated} / ${this.enemies.length}`);
    this.addStat('坚持用时', `${this.elapsed.toFixed(1)}s`);
    if (this.entryMode === 'expedition' && this.bankedSource > 0) {
      this.addStat('暂存源质', `+${this.bankedSource} · 阵亡作废`, 'bad');
    }
    this.resultModal.hidden = false;
  }

  private addStat(label: string, value: string, tone?: 'source' | 'bad' | 'note'): void {
    const box = el('div', `result-stat${tone ? ` ${tone}` : ''}`);
    box.append(el('span', '', label), el('b', '', value));
    this.resultStats.append(box);
  }

  private cleanupFx(): void {
    for (const pr of this.projectiles) {
      this.scene.detach(pr.mesh);
      pr.mesh.geometry.dispose();
      (pr.mesh.material as THREE.Material).dispose();
    }
    this.projectiles = [];
    for (const b of this.beams) {
      this.scene.detach(b.mesh);
      b.mesh.geometry.dispose();
      (b.mesh.material as THREE.Material).dispose();
    }
    this.beams = [];
  }

  /* ==========================================================================
   * 输入：默认手动移动/跳跃；攻击/技能/举盾始终 AI
   * ========================================================================== */
  setControlSource(source: ControlSource): void {
    this.control = source;
  }

  setControlMode(mode: 'auto' | 'manual'): void {
    this.controlMode = mode;
    if (mode === 'auto') this.manualControl.setInput(null);
    this.updateControlHud();
  }

  /** 外部注入玩家输入（只合并 left/right/jump）；null = 无外部输入。 */
  setManualInput(frame: ManualInput | null): void {
    this.injectedManual = frame;
    this.refreshManualInput();
  }

  private toggleControlMode(): void {
    this.setControlMode(this.controlMode === 'manual' ? 'auto' : 'manual');
    this.spawnCallout(this.playerModel, this.controlMode === 'manual' ? '手动模式' : '全自动模式', 'accent');
  }

  private updateControlHud(): void {
    this.controlModeEl.textContent = this.controlMode === 'manual' ? '手动' : '全自动';
    this.touchControls.hidden = this.controlMode !== 'manual';
    const label = this.autoStatus.querySelector('.auto-state-label');
    if (label) label.textContent = this.controlMode === 'auto' ? '全自动推进中' : '手动操控中';
  }

  private refreshManualInput(): void {
    const held = this.heldKeys;
    const keyLeft = held.has('KeyA') || held.has('ArrowLeft');
    const keyRight = held.has('KeyD') || held.has('ArrowRight');
    const keyJump = held.has('Space') || held.has('KeyW') || held.has('ArrowUp');
    const inject = this.injectedManual;
    this.manualInput = {
      left: keyLeft || this.joystickDir < 0 || inject?.left === true,
      right: keyRight || this.joystickDir > 0 || inject?.right === true,
      jump: keyJump || this.joystickJump || inject?.jump === true,
    };
  }

  private setupVirtualControls(joystick: HTMLElement): void {
    let pointerId: number | null = null;
    const updateStick = (clientX: number, clientY: number): void => {
      const rect = joystick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const max = rect.width * JOYSTICK_KNOB_RADIUS_RATIO;
      const len = Math.hypot(dx, dy);
      if (len > max) {
        dx = (dx / len) * max;
        dy = (dy / len) * max;
      }
      this.joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.joystickDir =
        Math.abs(dx) < JOYSTICK_HORIZONTAL_DEADZONE ? 0 : dx < 0 ? -1 : 1;
      // 原始上推量（不按圆环钳制）决定跳跃，水平拖动的小幅上偏不会误触。
      this.joystickJump = clientY - cy <= -JOYSTICK_JUMP_THRESHOLD;
      this.refreshManualInput();
    };
    joystick.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.inputKind = 'touch';
      pointerId = ev.pointerId;
      joystick.setPointerCapture(ev.pointerId);
      joystick.classList.add('active');
      updateStick(ev.clientX, ev.clientY);
    });
    joystick.addEventListener('pointermove', (ev) => {
      if (pointerId !== ev.pointerId) return;
      ev.preventDefault();
      updateStick(ev.clientX, ev.clientY);
    });
    const release = (ev: PointerEvent): void => {
      if (pointerId !== ev.pointerId) return;
      pointerId = null;
      joystick.classList.remove('active');
      this.joystickKnob.style.transform = 'translate(0, 0)';
      this.joystickDir = 0;
      this.joystickJump = false;
      this.refreshManualInput();
    };
    joystick.addEventListener('pointerup', release);
    joystick.addEventListener('pointercancel', release);
  }

  setEntryMode(mode: 'expedition' | 'practice'): void {
    this.entryMode = mode;
    if (mode === 'expedition') {
      this.asmBtn.textContent = '退出本关';
      this.asmBtn.title = '远征中退出本关会消耗本局 1 次意外退出重开机会（若尚未使用）';
      this.dirBtn.textContent = '退出到目录';
      this.retryBtn.textContent = '再试本关';
      const retreats = this.autoBar.querySelectorAll<HTMLButtonElement>('.retreat-btn');
      if (retreats[0]) { retreats[0].textContent = '退出到装配'; retreats[0].title = '退出本关并回到装配车间；会消耗本局 1 次意外退出重开机会'; }
      if (retreats[1]) { retreats[1].textContent = '退出到目录'; retreats[1].title = '退出本关并回到关卡目录；会消耗本局 1 次意外退出重开机会'; }
    } else {
      const retreats = this.autoBar.querySelectorAll<HTMLButtonElement>('.retreat-btn');
      retreats[0] && (retreats[0].textContent = '回装配');
      retreats[1] && (retreats[1].textContent = '选关');
      this.asmBtn.textContent = '回装配车间';
      this.asmBtn.title = '';
      this.dirBtn.textContent = '返回关卡目录';
      this.retryBtn.textContent = `再练第 ${this.stage?.number ?? 1} 关`;
    }
  }

  setSourceValue(source: number): void {
    this.battleSource.textContent = `源质 ${source}`;
  }

  stop(): void {
    this.active = false;
    this.paused = false;
    this.userPaused = false;
    this.lootPaused = false;
    this.finished = false;
    this.accumulator = 0;
    this.cleanupFx();
    for (const h of this.hazards) {
      this.scene.detach(h.zone.group);
      h.zone.dispose();
    }
    this.hazards = [];
    for (const en of this.enemies) {
      this.scene.detach(en.model.root);
      this.scene.detach(en.model.shadow);
      en.model.dispose();
      en.dotEl.remove();
    }
    this.enemies = [];
    this.el.hidden = true;
    this.resultModal.hidden = true;
    this.spotlightMask.hidden = true;
    this.bossTellLabel.hidden = true;
    this.bossFx.clear();
    this.focusCard.hidden = true;
    this.bioBanner.hidden = true;
    this.floatLayer.replaceChildren();
    this.floats = [];
    this.playerModel.setWorld(0, 0, 0);
    this.playerModel.setFacing(1);
    this.playerModel.setLunge(0);
    this.playerModel.setMoving(false);
    this.playerModel.setDown(false);
    this.aiActionEl.hidden = true;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.stop();
  }
}
