/**
 * BOSS 招式预警地面特效（B 负责）。
 * ---------------------------------------------------------------
 * circle：红色半透明圆 + 外环，前摇渐显，最后 0.2s 闪烁。
 * line：红色长条，沿 BOSS→玩家方向铺在地面。
 * self：BOSS 自身红色光晕/膨胀提示。
 * active：白闪一下；由关卡层同时触发 screen shake。
 */

import * as THREE from 'three';
import { getGlowSpriteTexture } from './materials';

export type TellShape = 'circle' | 'line' | 'self' | 'none';

const RED = 0xff3b30;
const WHITE = 0xffffff;

export class BossTelegraphFx {
  readonly group = new THREE.Group();
  private readonly circleFill: THREE.Mesh;
  private readonly circleRing: THREE.Mesh;
  private readonly lineFill: THREE.Mesh;
  private readonly lineEdgeA: THREE.Mesh;
  private readonly lineEdgeB: THREE.Mesh;
  private readonly selfSprite: THREE.Sprite;
  private shape: TellShape = 'none';
  private start = 0;
  private duration = 1;
  private activeUntil = 0;
  private selfPos = new THREE.Vector3();

  constructor() {
    this.group.name = 'boss-telegraph-fx';
    this.group.visible = false;

    const fillMat = new THREE.MeshBasicMaterial({
      color: RED,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.circleFill = new THREE.Mesh(new THREE.CircleGeometry(1, 56), fillMat);
    this.circleFill.rotation.x = -Math.PI / 2;
    this.circleFill.position.y = 0.028;
    this.circleFill.renderOrder = 3;

    const ringMat = new THREE.MeshBasicMaterial({
      color: RED,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.circleRing = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 64), ringMat);
    this.circleRing.rotation.x = -Math.PI / 2;
    this.circleRing.position.y = 0.03;
    this.circleRing.renderOrder = 4;

    const lineMat = new THREE.MeshBasicMaterial({
      color: RED,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    this.lineFill = new THREE.Mesh(new THREE.BoxGeometry(1, 0.02, 1), lineMat);
    this.lineFill.position.y = 0.03;
    this.lineFill.renderOrder = 3;
    const edgeMat = new THREE.MeshBasicMaterial({
      color: RED,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    this.lineEdgeA = new THREE.Mesh(new THREE.BoxGeometry(1, 0.025, 0.04), edgeMat);
    this.lineEdgeB = new THREE.Mesh(new THREE.BoxGeometry(1, 0.025, 0.04), edgeMat);
    this.lineEdgeA.position.y = 0.035;
    this.lineEdgeB.position.y = 0.035;
    this.lineEdgeA.renderOrder = 4;
    this.lineEdgeB.renderOrder = 4;

    this.selfSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowSpriteTexture(),
        color: RED,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.selfSprite.scale.set(2, 2, 1);

    this.group.add(this.circleFill, this.circleRing, this.lineFill, this.lineEdgeA, this.lineEdgeB, this.selfSprite);
  }

  showCircle(x: number, z: number, radius: number, durationSec: number, now: number): void {
    this.shape = 'circle';
    this.start = now;
    this.duration = Math.max(0.2, durationSec);
    this.activeUntil = 0;
    this.group.visible = true;
    this.circleFill.visible = true;
    this.circleRing.visible = true;
    this.lineFill.visible = false;
    this.lineEdgeA.visible = false;
    this.lineEdgeB.visible = false;
    this.selfSprite.visible = false;
    this.circleFill.position.set(x, 0.028, z);
    this.circleRing.position.set(x, 0.03, z);
    this.circleFill.scale.setScalar(Math.max(0.25, radius));
    this.circleRing.scale.setScalar(Math.max(0.25, radius));
    this.setColor(RED);
  }

  showLine(
    x: number,
    z: number,
    angle: number,
    length: number,
    width: number,
    durationSec: number,
    now: number,
  ): void {
    this.shape = 'line';
    this.start = now;
    this.duration = Math.max(0.2, durationSec);
    this.activeUntil = 0;
    this.group.visible = true;
    this.circleFill.visible = false;
    this.circleRing.visible = false;
    this.selfSprite.visible = false;
    this.lineFill.visible = true;
    this.lineEdgeA.visible = true;
    this.lineEdgeB.visible = true;
    const cx = x + Math.cos(angle) * length * 0.5;
    const cz = z + Math.sin(angle) * length * 0.5;
    for (const m of [this.lineFill, this.lineEdgeA, this.lineEdgeB]) {
      m.position.x = cx;
      m.position.z = cz;
      m.rotation.y = -angle;
    }
    this.lineFill.scale.set(length, 1, Math.max(0.35, width));
    this.lineEdgeA.scale.set(length, 1, 1);
    this.lineEdgeB.scale.set(length, 1, 1);
    this.lineEdgeA.position.x = cx - (width / 2) * Math.sin(angle);
    this.lineEdgeB.position.x = cx + (width / 2) * Math.sin(angle);
    this.lineEdgeA.position.z = cz - (width / 2) * Math.cos(angle);
    this.lineEdgeB.position.z = cz + (width / 2) * Math.cos(angle);
    this.setColor(RED);
  }

  showSelf(x: number, y: number, z: number, durationSec: number, now: number): void {
    this.shape = 'self';
    this.start = now;
    this.duration = Math.max(0.2, durationSec);
    this.activeUntil = 0;
    this.selfPos.set(x, y, z);
    this.group.visible = true;
    this.circleFill.visible = false;
    this.circleRing.visible = false;
    this.lineFill.visible = false;
    this.lineEdgeA.visible = false;
    this.lineEdgeB.visible = false;
    this.selfSprite.visible = true;
    this.selfSprite.position.copy(this.selfPos);
    this.setColor(RED);
  }

  /** active 帧：白闪 + 短暂保留。 */
  active(now: number): void {
    if (this.shape === 'none') return;
    this.activeUntil = now + 220;
    this.group.visible = true;
    this.setColor(WHITE);
  }

  update(now: number, bossWorld?: THREE.Vector3): void {
    if (!this.group.visible || this.shape === 'none') return;
    const elapsed = Math.max(0, (now - this.start) / 1000);
    const active = now < this.activeUntil;
    if (active) {
      const k = Math.max(0, (this.activeUntil - now) / 220);
      this.selfSprite.material.opacity = 0.9 * k;
      (this.circleFill.material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.35 * k;
      (this.circleRing.material as THREE.MeshBasicMaterial).opacity = 0.95 * k;
      (this.lineFill.material as THREE.MeshBasicMaterial).opacity = 0.45 * k;
      (this.lineEdgeA.material as THREE.MeshBasicMaterial).opacity = 0.9 * k;
      (this.lineEdgeB.material as THREE.MeshBasicMaterial).opacity = 0.9 * k;
      return;
    }
    if (elapsed >= this.duration + 0.04) {
      this.clear();
      return;
    }

    const p = Math.min(1, elapsed / this.duration);
    const pulse = p > 0.8 ? 0.45 + 0.55 * Math.abs(Math.sin(now * 0.035)) : 1;
    if (this.shape === 'circle') {
      (this.circleFill.material as THREE.MeshBasicMaterial).opacity = (0.1 + 0.22 * p) * pulse;
      (this.circleRing.material as THREE.MeshBasicMaterial).opacity = (0.42 + 0.45 * p) * pulse;
    } else if (this.shape === 'line') {
      (this.lineFill.material as THREE.MeshBasicMaterial).opacity = (0.1 + 0.22 * p) * pulse;
      (this.lineEdgeA.material as THREE.MeshBasicMaterial).opacity = (0.45 + 0.4 * p) * pulse;
      (this.lineEdgeB.material as THREE.MeshBasicMaterial).opacity = (0.45 + 0.4 * p) * pulse;
    } else if (this.shape === 'self') {
      if (bossWorld) {
        this.selfPos.copy(bossWorld);
        this.selfSprite.position.copy(bossWorld);
      }
      (this.selfSprite.material as THREE.SpriteMaterial).opacity = (0.3 + 0.55 * p) * pulse;
      const s = 1.8 + 0.9 * p;
      this.selfSprite.scale.set(s, s, 1);
    }
  }

  setSelfPosition(pos: THREE.Vector3): void {
    if (this.shape !== 'self') return;
    this.selfPos.copy(pos);
    this.selfSprite.position.copy(pos);
  }

  private setColor(color: number): void {
    for (const m of [this.circleFill, this.circleRing, this.lineFill, this.lineEdgeA, this.lineEdgeB]) {
      (m.material as THREE.MeshBasicMaterial).color.setHex(color);
    }
    (this.selfSprite.material as THREE.SpriteMaterial).color.setHex(color);
  }

  clear(): void {
    this.shape = 'none';
    this.activeUntil = 0;
    this.group.visible = false;
    this.selfSprite.visible = false;
    this.circleFill.visible = false;
    this.circleRing.visible = false;
    this.lineFill.visible = false;
    this.lineEdgeA.visible = false;
    this.lineEdgeB.visible = false;
  }
}
