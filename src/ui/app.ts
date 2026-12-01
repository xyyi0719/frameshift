/**
 * 拼装小鸡 · 俯视割草战斗场景（垂直切片）
 * ---------------------------------------------------------------
 * 现在只有一个画面：斜 45° 俯视战场。玩家只控方向，攻击与连招全自动。
 * 旧的横版推图 / 远征 / 排位 / 图鉴 / 经济流程已移除（见 backup/pre-arena-20261130）。
 */

import '../styles.css';
import { ArenaScene, type DebugPoseKind } from '../render3d/arena-scene';
import { el } from './dom';
import { PerfPanel } from './perf';
import { ArenaScreen } from './arena-screen';

export class App {
  private readonly root: HTMLElement;
  private readonly scene: ArenaScene;
  private readonly screen: ArenaScreen;
  private readonly perf: PerfPanel;
  private lastFrame = performance.now();
  private raf = 0;

  constructor(root: HTMLElement) {
    this.root = root;
    root.classList.add('build-a-chick', 'screen-arena');
    root.replaceChildren();

    const stageRoot = el('div', 'app-stage-root');
    const sceneHost = el('div', 'scene-host');
    stageRoot.append(sceneHost);
    root.append(stageRoot);

    this.scene = new ArenaScene(sceneHost);
    this.screen = new ArenaScreen(root, this.scene);
    this.perf = new PerfPanel(root);
    if (import.meta.env.DEV) {
      (window as unknown as { __arena: ArenaScene }).__arena = this.scene;
      (window as unknown as { __screen: ArenaScreen }).__screen = this.screen;
      this.applyDevPreviewParams();
    }

    window.addEventListener('keydown', this.onGlobalKey);
    this.screen.update(0.016, performance.now());
    this.loop(performance.now());
  }

  /** 开发模式 URL 参数预览（W-011 姿态定格检查，如 ?pose=wingL&phase=active&k=1&zoom=0.34&yaw=-0.7）。 */
  private applyDevPreviewParams(): void {
    const q = new URLSearchParams(window.location.search);
    const pose = q.get('pose') as DebugPoseKind | null;
    const zoom = q.get('zoom');
    const yaw = q.get('yaw');
    const overlay = q.get('overlay');
    if (zoom !== null && Number.isFinite(Number(zoom))) this.scene.debugZoom = Number(zoom);
    if (yaw !== null && Number.isFinite(Number(yaw))) this.scene.debugYaw = Number(yaw);
    if (overlay === '1') this.scene.setPartOverlay(true);
    if (pose) {
      const phase = (q.get('phase') as 'windup' | 'active' | 'recover' | null) ?? 'active';
      const k = q.get('k') !== null ? Number(q.get('k')) : 1;
      this.scene.debugPose = { weapon: pose, phase, k: Number.isFinite(k) ? k : 1 };
      this.screen.start();
      this.screen.state.phaseTicks = 99999;
    }
    if (q.get('autostart') === '1') this.screen.start();
    if (q.get('hud') === '0') {
      this.root.querySelector<HTMLElement>('.arena-hud')?.style.setProperty('display', 'none');
      this.root.querySelector<HTMLElement>('.control-hint')?.style.setProperty('display', 'none');
    }
  }

  private onGlobalKey = (ev: KeyboardEvent): void => {
    if (ev.code === 'F3') {
      ev.preventDefault();
      this.perf.setOpen(!this.perf.isOpen);
    }
  };

  private loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.screen.tickClock(now);
    this.screen.update(dt, now);
    this.scene.render(now);
    this.perf.update(this.scene.stats, this.screen.state.enemies.length, now);
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onGlobalKey);
    this.screen.dispose();
    this.scene.dispose();
    this.root.replaceChildren();
  }
}
