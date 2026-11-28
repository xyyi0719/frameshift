/**
 * 持续伤害地形（1-5 毒潭）视觉：紫绿地面区域 + 涟漪 + 气泡。
 * 数据坐标/半径来自 core 的 STAGE5_HAZARDS；动态毒潭由 BOSS 招式创建。
 */

import * as THREE from 'three';

export interface HazardZoneData {
  x: number;
  radius: number;
  dps: number;
}

export class HazardZone3D {
  readonly group = new THREE.Group();
  readonly data: HazardZoneData;
  private readonly bubbles: THREE.Mesh[] = [];
  private readonly ring: THREE.Mesh;
  private age = 0;

  constructor(data: HazardZoneData) {
    this.data = data;
    this.group.name = 'poison-pool';
    this.group.position.set(data.x, 0, 0);

    const fillMat = new THREE.MeshBasicMaterial({
      color: 0x4f2f72,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 36), fillMat);
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.021;
    fill.scale.setScalar(data.radius);
    this.group.add(fill);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x72ff9a,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40), ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.026;
    this.ring.scale.setScalar(data.radius);
    this.group.add(this.ring);

    const bubbleMat = new THREE.MeshBasicMaterial({
      color: 0xb7ffcf,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    for (let i = 0; i < 6; i += 1) {
      const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.07 + (i % 3) * 0.025, 6, 4), bubbleMat);
      const angle = (i / 6) * Math.PI * 2;
      const rr = data.radius * (0.25 + (i % 3) * 0.22);
      bubble.position.set(Math.cos(angle) * rr, 0.08, Math.sin(angle) * rr);
      bubble.userData.baseY = bubble.position.y;
      bubble.userData.phase = i * 0.9;
      this.group.add(bubble);
      this.bubbles.push(bubble);
    }
  }

  update(dt: number): void {
    this.age += dt;
    const pulse = 1 + Math.sin(this.age * 3.2) * 0.035;
    this.ring.scale.setScalar(this.data.radius * pulse);
    (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.22 * Math.sin(this.age * 4);
    for (const bubble of this.bubbles) {
      const base = Number(bubble.userData.baseY) || 0.06;
      const phase = Number(bubble.userData.phase) || 0;
      bubble.position.y = base + Math.abs(Math.sin(this.age * 2.4 + phase)) * 0.28;
      (bubble.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.3 * Math.abs(Math.sin(this.age * 2 + phase));
    }
  }

  dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
  }
}
