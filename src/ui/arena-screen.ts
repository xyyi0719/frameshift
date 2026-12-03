/**
 * 俯视战场界面层：输入（点地移动 + 键盘）、HUD、飘字、标题 / 结算遮罩
 * ---------------------------------------------------------------
 * 亡灵杀手式点触操作：点一下地图，小鸡走到那个点；按住拖动可持续改方向。
 * 没有摇杆、没有跳跃、没有攻击键；攻击与连招由 core/arena 自动完成。
 */

import * as THREE from 'three';
import {
  ARENA_TICK_RATE,
  ARENA_WAVES,
  COMBO_STEPS,
  DODGE_COOLDOWN,
  IDLE_INPUT,
  arenaCreature,
  arenaSummary,
  createArena,
  stepArena,
  type ArenaEvent,
  type ArenaInput,
  type ArenaState,
} from '../core/arena';
import type { ArenaScene } from '../render3d/arena-scene';
import { el } from './dom';

interface DmgNum {
  node: HTMLElement;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
}

const MAX_DMG_NUMS = 24;
/** 点地移动的到达半径：小于它就清掉目标标记。 */
const ARRIVE = 0.18;

const THREE_VEC = new THREE.Vector3();

export class ArenaScreen {
  readonly el: HTMLElement;
  state: ArenaState;
  private readonly scene: ArenaScene;
  private readonly hud: HTMLElement;
  private readonly hpFill: HTMLElement;
  private readonly hpText: HTMLElement;
  private readonly waveText: HTMLElement;
  private readonly leftText: HTMLElement;
  private readonly killText: HTMLElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly dashBtn: HTMLButtonElement;
  private readonly dashCdFill: HTMLElement;
  private readonly comboText: HTMLElement;
  private readonly comboBar: HTMLElement;
  private readonly dmgLayer: HTMLElement;
  private readonly dmgNums: DmgNum[] = [];
  private readonly overlay: HTMLElement;
  private readonly hurtFlash: HTMLElement;
  private target: { x: number; z: number } | null = null;
  /** 当前正在控制移动的指针 ID（防止移动端多指误触或按按钮时打断拖动转向）。 */
  private activePointerId: number | null = null;
  /** 新的一次点击 / 按键（只给下一个模拟步用一次）。 */
  private pulse: { x: number; z: number } | null = null;
  /** 移动端触控冲刺按钮请求（只给下一个模拟步用一次）。 */
  private dashQueued = false;

  private readonly keys = new Set<string>();
  private accumulator = 0;
  private hitStop = 0;
  /** 上一个模拟步的位置快照，用于渲染插值（消除 30Hz 模拟与帧率不一致造成的跳动）。 */
  private prevPos = { px: 0, pz: 0, enemies: new Map<number, { x: number; z: number; y: number }>() };
  private visualNow = 0;
  private started = false;
  private paused = false;
  private comboHits = 0;
  private comboExpire = 0;
  private readonly proj = { x: 0, y: 0, visible: false };

  constructor(root: HTMLElement, scene: ArenaScene) {
    this.scene = scene;
    this.state = createArena(Date.now() >>> 0);
    scene.setPlayerCreature(arenaCreature());

    this.el = el('div', 'arena-ui');
    root.append(this.el);

    // ---- HUD ----
    this.hud = el('div', 'arena-hud');
    const plate = el('div', 'hud-plate');
    const hpRow = el('div', 'hp-row');
    const hpBar = el('div', 'hp-bar');
    this.hpFill = el('div', 'hp-fill');
    hpBar.append(this.hpFill);
    this.hpText = el('span', 'hp-text', '');
    hpRow.append(hpBar, this.hpText);
    this.comboBar = el('div', 'combo-bar');
    for (let i = 0; i < COMBO_STEPS.length; i += 1) {
      const c = el('span', 'combo-step', COMBO_STEPS[i].name);
      this.comboBar.append(c);
    }
    plate.append(hpRow, this.comboBar);
    this.hud.append(plate);

    const rightWrap = el('div', 'hud-right-wrap');
    const wavePlate = el('div', 'hud-plate hud-right');
    this.waveText = el('div', 'wave-text', '');
    this.leftText = el('div', 'sub-text', '');
    wavePlate.append(this.waveText, this.leftText);

    const subRow = el('div', 'hud-sub-row');
    this.killText = el('div', 'kill-counter', '击杀 0');
    this.pauseBtn = el('button', 'hud-pause-btn', '⏸') as HTMLButtonElement;
    this.pauseBtn.type = 'button';
    this.pauseBtn.setAttribute('aria-label', '暂停');
    this.pauseBtn.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    this.pauseBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.togglePause();
    });
    subRow.append(this.killText, this.pauseBtn);
    rightWrap.append(wavePlate, subRow);
    this.hud.append(rightWrap);

    this.comboText = el('div', 'combo-counter', '');
    this.hud.append(this.comboText);

    // 移动端触控操作区：右下角固定「冲刺」按钮（与双击冲刺并存，防触屏双击误触）
    const mobileActions = el('div', 'mobile-actions');
    this.dashBtn = el('button', 'touch-dash-btn') as HTMLButtonElement;
    this.dashBtn.type = 'button';
    this.dashBtn.setAttribute('aria-label', '冲刺闪避');
    this.dashCdFill = el('span', 'dash-cd-fill');
    const dashLabel = el('span', 'dash-label', '冲刺');
    this.dashBtn.append(this.dashCdFill, dashLabel);
    this.dashBtn.addEventListener('pointerdown', this.onDashPointerDown);
    mobileActions.append(this.dashBtn);
    this.hud.append(mobileActions);

    this.el.append(this.hud);

    const hint = el('div', 'control-hint', '点击移动（随时打断攻击）· 战斗中往身后点 = 后空翻 · 同方向连点两下 = 冲刺 · P 暂停 · R 重开');
    this.el.append(hint);

    // ---- 飘字 ----
    this.dmgLayer = el('div', 'dmg-layer');
    for (let i = 0; i < MAX_DMG_NUMS; i += 1) {
      const node = el('span', 'dmg-num');
      node.style.display = 'none';
      this.dmgLayer.append(node);
      this.dmgNums.push({ node, x: 0, y: 0, z: 0, life: 0, maxLife: 1 });
    }
    this.el.append(this.dmgLayer);

    // ---- 受击闪红 ----
    this.hurtFlash = el('div', 'hurt-flash');
    this.el.append(this.hurtFlash);

    // ---- 遮罩（标题 / 暂停 / 结算共用）----
    this.overlay = el('div', 'arena-overlay');
    this.el.append(this.overlay);
    this.showTitle();

    this.bindInput();
  }

  /* ------------------------------ 遮罩 ------------------------------ */

  private isTouchLike(): boolean {
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      window.innerWidth <= 768 ||
      window.innerHeight <= 480
    );
  }

  private showTitle(): void {
    this.overlay.replaceChildren();
    const card = el('div', 'overlay-card');
    const touch = this.isTouchLike();
    const controlsText = touch
      ? '点地走位 / 按住拖动转向（随时打断攻击）· 交战中点身后 = 后空翻 · 同方向双击或点右下角「冲刺」= 无敌冲刺'
      : '点一下地图就走过去（随时打断攻击）· 交战中往身后点 = 后空翻 · 同方向连点两下 = 冲刺闪避';
    card.append(
      el('div', 'eyebrow', 'ARENA SLICE · 俯视割草战斗场景'),
      el('h1', '', '拼装小鸡'),
      el('p', 'lead', '你只管走位，小鸡自己会扇翅膀、射羽毛、甩尾巴。清空三波小怪就赢。'),
      el('p', 'controls', controlsText),
    );
    const btn = el('button', 'btn primary big', '开始战斗');
    btn.type = 'button';
    btn.addEventListener('click', () => this.start());
    card.append(btn);
    this.overlay.append(card);
    this.overlay.hidden = false;
  }

  private showEnd(result: 'won' | 'lost'): void {
    const sum = arenaSummary(this.state);
    this.overlay.replaceChildren();
    const card = el('div', `overlay-card ${result}`);
    const secs = (sum.ticks / ARENA_TICK_RATE).toFixed(1);
    card.append(
      el('div', 'eyebrow', result === 'won' ? 'VICTORY' : 'DEFEATED'),
      el('h1', '', result === 'won' ? '战场清扫完毕' : '小鸡倒下了'),
      el('p', 'lead', `用时 ${secs} 秒 · 击杀 ${sum.kills} · 剩余 HP ${sum.remainingHp} / ${sum.maxHp}`),
    );
    const row = el('div', 'overlay-actions');
    const again = el('button', 'btn primary big', '再来一局');
    again.type = 'button';
    again.addEventListener('click', () => this.start());
    row.append(again);
    card.append(row);
    this.overlay.append(card);
    this.overlay.hidden = false;
  }

  private showPause(): void {
    this.overlay.replaceChildren();
    const card = el('div', 'overlay-card');
    card.append(
      el('h1', '', '已暂停'),
      el('p', 'lead', this.isTouchLike() ? '点击下方按钮继续或重开' : '按 P 或点击继续'),
    );
    const row = el('div', 'overlay-actions');
    const btn = el('button', 'btn primary big', '继续');
    btn.type = 'button';
    btn.addEventListener('click', () => this.togglePause());
    const restart = el('button', 'btn primary', '重开');
    restart.type = 'button';
    restart.addEventListener('click', () => this.start());
    row.append(btn, restart);
    card.append(row);
    this.overlay.append(card);
    this.overlay.hidden = false;
  }

  start(): void {
    this.state = createArena(Date.now() >>> 0);
    this.started = true;
    this.paused = false;
    this.hitStop = 0;
    this.accumulator = 0;
    this.comboHits = 0;
    this.activePointerId = null;
    this.dashQueued = false;
    this.prevPos.px = 0;
    this.prevPos.pz = 0;
    this.prevPos.enemies.clear();
    this.clearTarget();
    this.overlay.hidden = true;
    this.overlay.replaceChildren();
    for (const d of this.dmgNums) {
      d.life = 0;
      d.node.style.display = 'none';
    }
  }

  togglePause(): void {
    if (!this.started) return;
    if (this.state.phase === 'won' || this.state.phase === 'lost') return;
    this.paused = !this.paused;
    this.activePointerId = null;
    if (this.paused) this.showPause();
    else {
      this.overlay.hidden = true;
      this.overlay.replaceChildren();
    }
  }

  private get running(): boolean {
    return this.started && !this.paused && this.state.phase !== 'won' && this.state.phase !== 'lost';
  }

  /* ------------------------------ 输入 ------------------------------ */

  private bindInput(): void {
    const canvas = this.scene.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('contextmenu', this.preventNative);
    canvas.addEventListener('gesturestart', this.preventNative);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  private preventNative = (ev: Event): void => {
    ev.preventDefault();
  };

  /** 移动端触控右下角「冲刺」按钮：不打断另一只手指的拖动转向。 */
  private onDashPointerDown = (ev: PointerEvent): void => {
    ev.preventDefault();
    ev.stopPropagation();
    if (!this.running) return;
    this.dashQueued = true;
  };


  private onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.repeat) return ev.preventDefault();
    if (ev.code === 'KeyP' || ev.code === 'Escape') {
      ev.preventDefault();
      this.togglePause();
      return;
    }
    if (ev.code === 'KeyR') {
      ev.preventDefault();
      if (this.started) this.start();
      return;
    }
    if (ev.code === 'Enter' || ev.code === 'Space') {
      if (!this.started || this.state.phase === 'won' || this.state.phase === 'lost') {
        ev.preventDefault();
        this.start();
        return;
      }
    }
    this.keys.add(ev.code);
    // 新按键算一次「脉冲」：方向由这个键决定（用于打断连招 / 后空翻 / 双击冲刺）
    const kx = ev.code === 'KeyD' || ev.code === 'ArrowRight' ? 1 : ev.code === 'KeyA' || ev.code === 'ArrowLeft' ? -1 : 0;
    const kz = ev.code === 'KeyS' || ev.code === 'ArrowDown' ? 1 : ev.code === 'KeyW' || ev.code === 'ArrowUp' ? -1 : 0;
    if (kx !== 0 || kz !== 0) {
      const l = Math.hypot(kx, kz);
      this.pulse = { x: kx / l, z: kz / l };
      this.clearTarget();
    }
  };

  private onKeyUp = (ev: KeyboardEvent): void => {
    this.keys.delete(ev.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.activePointerId = null;
    this.dashQueued = false;
  };

  private groundAt(ev: PointerEvent): { x: number; z: number } | null {
    const rect = this.scene.renderer.domElement.getBoundingClientRect();
    const out = { x: 0, z: 0 };
    if (!this.scene.screenToGround(ev.clientX - rect.left, ev.clientY - rect.top, out)) return null;
    return out;
  }

  /** 点一下 / 按住：把目标点设到地图上对应位置（按 pointerId 隔离多指，防误触）。 */
  private onPointerDown = (ev: PointerEvent): void => {
    if (!this.running) return;
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    if (this.activePointerId !== null && this.activePointerId !== ev.pointerId) return;
    ev.preventDefault();
    const pt = this.groundAt(ev);
    if (!pt) return;
    this.activePointerId = ev.pointerId;
    this.setTarget(pt);
    // 点击方向 = 点相对小鸡的方向；触屏下收窄死区（0.18m），手指遮挡时往身后点更容易触发后空翻
    const p = this.state.player;
    const dx = pt.x - p.x;
    const dz = pt.z - p.z;
    const l = Math.hypot(dx, dz);
    const deadzone = ev.pointerType === 'touch' ? 0.18 : 0.25;
    this.pulse = l > deadzone ? { x: dx / l, z: dz / l } : { x: p.fx, z: p.fz };
    try {
      this.scene.renderer.domElement.setPointerCapture(ev.pointerId);
    } catch {
      /* 某些环境不支持，忽略 */
    }
  };

  private onPointerMove = (ev: PointerEvent): void => {
    if (this.activePointerId !== ev.pointerId || !this.running) return;
    const pt = this.groundAt(ev);
    if (pt) this.setTarget(pt);
  };

  private onPointerUp = (ev: PointerEvent): void => {
    // 松手不清目标：点地即走到点（亡灵杀手式）；仅释放当前追踪手指
    if (this.activePointerId === ev.pointerId) this.activePointerId = null;
  };

  private setTarget(pt: { x: number; z: number }): void {
    this.target = pt;
    this.scene.setMoveTarget(pt);
  }

  private clearTarget(): void {
    this.target = null;
    this.scene.setMoveTarget(null);
  }

  private readInput(): ArenaInput {
    const k = this.keys;
    let x = 0;
    let z = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) z -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) z += 1;
    const pulse = this.pulse;
    this.pulse = null;
    const dash = this.dashQueued;
    this.dashQueued = false;
    if (x !== 0 || z !== 0) {
      // 键盘优先，并取消点地目标
      this.clearTarget();
      return { x, z, target: null, pulse, dash };
    }
    const p = this.state.player;
    if (this.target && Math.hypot(this.target.x - p.x, this.target.z - p.z) < ARRIVE) this.clearTarget();
    return { x: 0, z: 0, target: this.target, pulse, dash };
  }

  /* ------------------------------ 每帧 ------------------------------ */

  update(dtReal: number, now: number): void {
    // 顿帧期间冻结模拟与视觉时钟（P-073 的打击感梯度）
    if (this.hitStop > 0) this.hitStop = Math.max(0, this.hitStop - dtReal);
    const frozen = this.hitStop > 0;
    const dt = frozen ? 0 : Math.min(0.05, dtReal);
    this.visualNow += dt;

    if (this.running && !frozen) {
      this.accumulator += dt;
      const stepDt = 1 / ARENA_TICK_RATE;
      let guard = 0;
      while (this.accumulator >= stepDt && guard < 4) {
        guard += 1;
        this.accumulator -= stepDt;
        this.snapshotPrev();
        const events: ArenaEvent[] = [];
        stepArena(this.state, this.readInput(), events);
        for (const ev of events) this.onEvent(ev, now);
        if (this.hitStop > 0) break;
      }
      if (guard >= 4) this.accumulator = 0;
    }

    this.scene.sync(this.renderState(), dt, this.visualNow, Math.min(0.05, dtReal));
    this.updateHud();
    this.updateDmgNums(dt);
  }

  private snapshotPrev(): void {
    const pp = this.prevPos;
    pp.px = this.state.player.x;
    pp.pz = this.state.player.z;
    for (const e of this.state.enemies) {
      const r = pp.enemies.get(e.id);
      if (r) {
        r.x = e.x;
        r.z = e.z;
        r.y = e.y;
      } else {
        pp.enemies.set(e.id, { x: e.x, z: e.z, y: e.y });
      }
    }
  }

  /** 当前模拟状态 + 与上一步之间的插值，仅供渲染。 */
  private renderState(): ArenaState {
    const st = this.state;
    const alpha = Math.max(0, Math.min(1, this.accumulator / (1 / ARENA_TICK_RATE)));
    const pp = this.prevPos;
    const lerp = (a: number, b: number): number => a + (b - a) * alpha;
    const player = { ...st.player, x: lerp(pp.px, st.player.x), z: lerp(pp.pz, st.player.z) };
    const enemies = st.enemies.map((e) => {
      const r = pp.enemies.get(e.id);
      if (!r || e.state === 'dead') return e;
      return { ...e, x: lerp(r.x, e.x), z: lerp(r.z, e.z), y: lerp(r.y, e.y) };
    });
    return { ...st, player, enemies };
  }

  private onEvent(ev: ArenaEvent, now: number): void {
    const stop = this.scene.onEvent(ev);
    switch (ev.type) {
      case 'hit': {
        this.spawnDmg(ev.x, ev.z, ev.heavy ? `${ev.damage}!` : String(ev.damage), ev.heavy ? 'heavy' : '');
        this.comboHits += 1;
        this.comboExpire = now + 1500;
        break;
      }
      case 'hurt': {
        this.spawnDmg(ev.x, ev.z, `-${ev.damage}`, 'player');
        this.comboHits = 0;
        this.hurtFlash.classList.remove('on');
        void this.hurtFlash.offsetWidth;
        this.hurtFlash.classList.add('on');
        break;
      }
      case 'end': {
        this.showEnd(ev.result);
        break;
      }
      default:
        break;
    }
    if (stop > 0) this.hitStop = Math.max(this.hitStop, stop);
  }

  private spawnDmg(x: number, z: number, text: string, cls: string): void {
    const slot = this.dmgNums.find((d) => d.life <= 0) ?? this.dmgNums[0];
    slot.x = x + (Math.random() - 0.5) * 0.5;
    slot.y = 1.1;
    slot.z = z + (Math.random() - 0.5) * 0.3;
    slot.life = cls === 'player' ? 0.9 : 0.7;
    slot.maxLife = slot.life;
    slot.node.textContent = text;
    slot.node.className = `dmg-num ${cls}`;
    slot.node.style.display = 'block';
  }

  private updateDmgNums(dt: number): void {
    const v = THREE_VEC;
    for (const d of this.dmgNums) {
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life <= 0) {
        d.node.style.display = 'none';
        continue;
      }
      d.y += dt * 1.6;
      v.set(d.x, d.y, d.z);
      this.scene.project(v, this.proj);
      if (!this.proj.visible) {
        d.node.style.display = 'none';
        continue;
      }
      const k = d.life / d.maxLife;
      d.node.style.transform = `translate(-50%, -50%) translate(${this.proj.x}px, ${this.proj.y}px) scale(${0.7 + 0.5 * Math.min(1, (1 - k) * 4)})`;
      d.node.style.opacity = String(Math.min(1, k * 2.5));
    }
  }

  private updateHud(): void {
    const p = this.state.player;
    const ratio = Math.max(0, p.hp / p.maxHp);
    this.hpFill.style.width = `${ratio * 100}%`;
    this.hpFill.classList.toggle('low', ratio < 0.3);
    this.hpText.textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    this.killText.textContent = `击杀 ${this.state.kills}`;
    const w = this.state.wave;
    if (w === 0) {
      this.waveText.textContent = '准备';
      this.leftText.textContent = '';
    } else {
      this.waveText.textContent = `第 ${w} / ${ARENA_WAVES} 波`;
      const alive = this.state.enemies.filter((e) => e.state !== 'dead').length + this.state.pending.length;
      if (this.state.phase === 'intermission') this.leftText.textContent = `清空了！第 ${w + 1} 波即将到来`;
      else this.leftText.textContent = `剩余 ${alive}`;
    }
    const steps = this.comboBar.children;
    for (let i = 0; i < steps.length; i += 1) steps[i].classList.toggle('on', p.combo === i);
    // 同步移动端冲刺按钮冷却进度
    const cooling = p.dodge !== null || p.dodgeCd > 0;
    this.dashBtn.classList.toggle('cooling', cooling);
    const cdRatio = p.dodge !== null ? 1 : Math.max(0, Math.min(1, p.dodgeCd / Math.max(1, DODGE_COOLDOWN)));
    this.dashCdFill.style.height = `${cdRatio * 100}%`;
    if (this.comboHits >= 2) {
      this.comboText.textContent = `${this.comboHits} 连击`;
      this.comboText.classList.add('show');
    } else {
      this.comboText.classList.remove('show');
    }
  }

  /** 供主循环调用：连击超时清零。 */
  tickClock(now: number): void {
    if (this.comboHits > 0 && now > this.comboExpire) this.comboHits = 0;
  }

  dispose(): void {
    const canvas = this.scene.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('contextmenu', this.preventNative);
    canvas.removeEventListener('gesturestart', this.preventNative);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.el.remove();
  }
}

