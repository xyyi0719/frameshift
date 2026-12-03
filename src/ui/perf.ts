/** 右上角性能面板：FPS / draw calls / 三角面 / 敌人数（F3 开关）。 */

import { el } from './dom';
import type { RenderStats } from '../render3d/arena-scene';

export class PerfPanel {
  readonly el: HTMLElement;
  private readonly fpsEl: HTMLElement;
  private readonly callsEl: HTMLElement;
  private readonly trisEl: HTMLElement;
  private readonly entsEl: HTMLElement;
  private readonly scaleEl: HTMLElement;
  private readonly worstFpsEl: HTMLElement;
  private open = false;
  private openedAt = 0;
  private worstFps = Infinity;
  private lastPaint = 0;

  constructor(host: HTMLElement) {
    this.el = el('section', 'perf-panel');
    this.el.hidden = true;
    const head = el('div', 'perf-head');
    head.append(el('span', 'perf-title', '性能 F3'));
    const reset = el('button', 'perf-reset', '重置最差值');
    reset.type = 'button';
    reset.addEventListener('click', () => this.resetWorst());
    head.append(reset);
    this.el.append(head);

    const grid = el('div', 'perf-grid');
    this.fpsEl = this.metric(grid, 'FPS', '0');
    this.callsEl = this.metric(grid, 'CALLS', '0');
    this.trisEl = this.metric(grid, 'TRIS', '0');
    this.entsEl = this.metric(grid, 'ENTITIES', '0');
    this.scaleEl = this.metric(grid, 'SCALE', '100%');
    this.el.append(grid);

    const worst = el('div', 'perf-worst');
    worst.append(el('div', 'perf-sub', '最差值'));
    this.worstFpsEl = this.metric(worst, '最低 FPS', '—');
    this.el.append(worst);
    this.el.append(el('p', 'perf-hint', 'F3 开关本面板'));
    host.appendChild(this.el);
  }

  private metric(parent: HTMLElement, label: string, value: string): HTMLElement {
    const box = el('div', 'perf-metric');
    box.append(el('span', 'perf-label', label));
    const v = el('b', 'perf-value', value);
    box.append(v);
    parent.append(box);
    return v;
  }

  setOpen(open: boolean, now = performance.now()): void {
    this.open = open;
    this.el.hidden = !open;
    if (open) {
      this.openedAt = now;
      this.resetWorst();
    }
  }

  get isOpen(): boolean {
    return this.open;
  }

  resetWorst(): void {
    this.worstFps = Infinity;
  }

  update(stats: RenderStats, entities: number, now: number): void {
    if (!this.open) return;
    if (now - this.openedAt > 700 && stats.fps > 0.1) this.worstFps = Math.min(this.worstFps, stats.fps);
    if (now - this.lastPaint < 220) return;
    this.lastPaint = now;
    this.fpsEl.textContent = stats.fps.toFixed(0);
    this.callsEl.textContent = String(stats.calls);
    this.trisEl.textContent = stats.triangles > 999 ? `${(stats.triangles / 1000).toFixed(1)}k` : String(stats.triangles);
    this.entsEl.textContent = String(entities);
    this.scaleEl.textContent = `${Math.round(stats.scale * 100)}%`;
    this.worstFpsEl.textContent = Number.isFinite(this.worstFps) ? this.worstFps.toFixed(0) : '—';
  }
}
