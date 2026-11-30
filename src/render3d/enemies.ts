/**
 * 第 1 关 3D 敌人模型工厂：单细胞生物（变形虫 / 草履虫）+ 小动物（小刺猬 / 小青蛙）+ 大怪 BOSS（巨型青蛙王）
 * ---------------------------------------------------------------
 * 纯程序化低多边形 3D 造型，每类怪物都有鲜活独立的轮廓、材质和生态运动动画（P-038）。
 */

import * as THREE from 'three';
import { makeOutlineGeometry } from './geometry';
import { createBlobShadow, outlineMaterial, toonMaterial } from './materials';

function addOutlined(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...pos);
  mesh.rotation.set(...rot);
  const hull = new THREE.Mesh(makeOutlineGeometry(geo), outlineMaterial());
  hull.position.copy(mesh.position);
  hull.rotation.copy(mesh.rotation);
  hull.renderOrder = 1;
  parent.add(mesh, hull);
  return mesh;
}

export class EnemyModel3D {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  readonly shadow: THREE.Mesh;
  readonly kind: string;
  readonly isBoss: boolean;

  private readonly animParts: THREE.Object3D[] = [];
  private auraRing: THREE.Mesh | null = null;
  private worldX = 0;
  private worldY = 0;
  private worldZ = 0;
  private facing: 1 | -1 = -1;
  /** 俯视战场用的全角度朝向（弧度，模型 +X 为 0）；为 null 时退回左右翻转。 */
  private heading: number | null = null;
  private currentYaw = Math.PI;
  private lunge = 0;
  private moving = false;
  private down = 0;
  private downTarget = 0;
  private hitAt = -10;
  private phase: 1 | 2 = 1;
  private phaseScale = 1;
  private phaseAura: THREE.Mesh | null = null;
  private exposed = false;
  private phaseExtra: THREE.Group | null = null;

  constructor(kind: string) {
    this.kind = kind;
    this.isBoss = kind === 'boss_frog_king' || kind === 'turtle_king' || kind === 'boss_turtle_king' || kind === 'boss_croc_king' || kind === 'boss_eagle_king' || kind === 'boss_scorpion_king' || kind === 'boss_rhino_king' || kind === 'boss_mech_chicken' || kind === 'boss_overlord_chicken';
    this.root.add(this.body);

    const shadowSize = this.isBoss ? 2.6 : kind === 'amoeba' || kind === 'paramecium' ? 1.35 : kind.startsWith('turtle') ? 1.7 : 1.5;
    this.shadow = createBlobShadow(shadowSize);

    if (kind === 'amoeba') this.buildAmoeba();
    else if (kind === 'paramecium') this.buildParamecium();
    else if (kind === 'hedgehog_mob') this.buildHedgehog();
    else if (kind === 'puffer_mob') this.buildPuffer();
    else if (kind === 'crab_mob') this.buildCrab();
    else if (kind === 'dragonfly_mob') this.buildDragonfly();
    else if (kind === 'bat_mob') this.buildBat();
    else if (kind === 'croc_mob') this.buildCroc(0.85, false);
    else if (kind === 'boss_croc_king') this.buildCroc(1.55, true);
    else if (kind === 'eagle_mob') this.buildEagle(0.8, false);
    else if (kind === 'chameleon_mob') this.buildChameleon(0.9);
    else if (kind === 'gecko_mob') this.buildGecko(0.9);
    else if (kind === 'scorpion_mob') this.buildScorpion(0.85, false);
    else if (kind === 'boss_scorpion_king') this.buildScorpion(1.5, true);
    else if (kind === 'ostrich_mob') this.buildOstrich(0.95);
    else if (kind === 'elephant_mob') this.buildElephant(0.95);
    else if (kind === 'deer_mob') this.buildDeer(0.9);
    else if (kind === 'boss_rhino_king') this.buildRhino(1.55, true);
    else if (kind === 'springball_mob') this.buildSpringball(0.95);
    else if (kind === 'shield_guard_mob') this.buildShieldGuard(0.95);
    else if (kind === 'saw_roller_mob') this.buildSawRoller(0.95);
    else if (kind === 'boss_mech_chicken') this.buildMechChicken(1.5);
    else if (kind === 'guard_bio_mob') this.buildGuardBio(0.95);
    else if (kind === 'guard_mech_mob') this.buildGuardMech(0.95);
    else if (kind === 'elite_duo_mob') this.buildEliteDuo(0.9);
    else if (kind === 'boss_overlord_chicken') this.buildOverlord(1.5);
    else if (kind === 'boss_eagle_king') this.buildEagle(1.45, true);
    else if (kind === 'turtle_mob') this.buildTurtle(0.9, false);
    else if (kind === 'turtle_king' || kind === 'boss_turtle_king') this.buildTurtle(1.6, true);
    else if (kind === 'frog_mob') this.buildFrog(1.0, false);
    else this.buildFrog(1.62, true);
  }

  /** 单细胞 · 绿藻变形虫：半透明果冻伪足 + 内部悬浮深绿细胞核 */
  private buildAmoeba(): void {
    const gelMat = toonMaterial({ color: 0x56e8a8, transparent: true, opacity: 0.78 });
    const coreGeo = new THREE.IcosahedronGeometry(0.56, 1);
    const core = new THREE.Mesh(coreGeo, gelMat);
    core.scale.set(1.2, 0.75, 1.0);
    core.position.set(0, 0.56, 0);
    this.body.add(core);
    this.animParts.push(core);

    // 4 根蠕动伪足
    const pseudoOffsets: Array<[number, number, number]> = [
      [0.52, 0.32, 0.24],
      [0.44, 0.3, -0.3],
      [-0.5, 0.34, 0.22],
      [-0.42, 0.32, -0.26],
    ];
    for (const [px, py, pz] of pseudoOffsets) {
      const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), gelMat);
      lobe.position.set(px, py, pz);
      lobe.userData.baseX = px;
      lobe.userData.baseZ = pz;
      this.body.add(lobe);
      this.animParts.push(lobe);
    }

    // 内部深绿细胞核 + 小液泡
    const nucleus = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 8, 6),
      toonMaterial({ color: 0x177049 }),
    );
    nucleus.position.set(0.05, 0.58, 0);
    const vac = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xd9fff0 }),
    );
    vac.position.set(-0.22, 0.64, 0.14);
    this.body.add(nucleus, vac);
  }

  /** 单细胞 · 纤毛草履虫：淡蓝草鞋形透明体 + 紫核 + 一圈晃动纤毛 */
  private buildParamecium(): void {
    const cellMat = toonMaterial({ color: 0x62d8f5, transparent: true, opacity: 0.82 });
    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.72, 6, 10), cellMat);
    shoe.rotation.z = Math.PI / 2;
    shoe.position.set(0, 0.68, 0);
    this.body.add(shoe);

    const nucleus = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 6),
      toonMaterial({ color: 0x8c4fd6 }),
    );
    nucleus.position.set(0.1, 0.68, 0);
    const star = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.1, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    star.position.set(-0.28, 0.72, 0.08);
    this.body.add(nucleus, star);

    // 周边一圈小纤毛
    const ciliaMat = new THREE.MeshBasicMaterial({ color: 0xe6fbff });
    const ciliaGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.2, 4);
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      const c = new THREE.Mesh(ciliaGeo, ciliaMat);
      c.position.set(Math.cos(a) * 0.58, 0.68 + Math.sin(a) * 0.34, (i % 2 ? 0.12 : -0.12));
      c.rotation.z = a - Math.PI / 2;
      this.body.add(c);
      this.animParts.push(c);
    }
  }

  /** 小动物 · 菜园小刺猬：圆棕身躯 + 尖鼻 + 满背浅色锥刺 */
  private buildHedgehog(): void {
    const bodyMat = toonMaterial({ color: 0x8b5a3c });
    const faceMat = toonMaterial({ color: 0xebd1b0 });
    const spineMat = toonMaterial({ color: 0xf4e3be });

    const torsoGeo = new THREE.SphereGeometry(0.54, 10, 8);
    torsoGeo.scale(1.18, 0.88, 0.92);
    addOutlined(this.body, torsoGeo, bodyMat, [0, 0.54, 0]);

    const snoutGeo = new THREE.ConeGeometry(0.22, 0.42, 6);
    snoutGeo.rotateZ(-Math.PI / 2);
    addOutlined(this.body, snoutGeo, faceMat, [0.64, 0.42, 0]);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), new THREE.MeshBasicMaterial({ color: 0x241b16 }));
    nose.position.set(0.84, 0.42, 0);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x241b16 });
    const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), eyeMat);
    e1.position.set(0.54, 0.56, 0.22);
    const e2 = e1.clone();
    e2.position.z = -0.22;
    this.body.add(nose, e1, e2);

    // 放射硬刺
    const spikeGeo = new THREE.ConeGeometry(0.075, 0.34, 4);
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      const elev = i % 2 === 0 ? 0.45 : 1.05;
      const dir = new THREE.Vector3(
        Math.cos(a) * Math.cos(elev) - 0.2,
        Math.sin(elev),
        Math.sin(a) * Math.cos(elev),
      ).normalize();
      const s = new THREE.Mesh(spikeGeo, spineMat);
      s.position.set(dir.x * 0.58 - 0.08, 0.54 + dir.y * 0.52, dir.z * 0.5);
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      this.body.add(s);
    }
  }

  /** 小动物/BOSS · 弹跳小青蛙 & 巨型弹跳青蛙王（BOSS 戴黄金王冠 + 气场环！） */
  private buildFrog(scale: number, isBoss: boolean): void {
    const frogMat = toonMaterial({ color: isBoss ? 0x2d9c52 : 0x45c45e });
    const bellyMat = toonMaterial({ color: isBoss ? 0xe8f59d : 0xd5ffad });

    const torsoGeo = new THREE.SphereGeometry(0.58, 12, 8);
    torsoGeo.scale(1.18, 0.78, 1.02);
    addOutlined(this.body, torsoGeo, frogMat, [0, 0.58, 0]);

    const bellyGeo = new THREE.SphereGeometry(0.46, 10, 6);
    bellyGeo.scale(1.05, 0.65, 0.9);
    const belly = new THREE.Mesh(bellyGeo, bellyMat);
    belly.position.set(0.14, 0.44, 0);
    this.body.add(belly);

    // 头顶一对标志大凸眼
    const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: isBoss ? 0xc92626 : 0x1a1a1a });
    for (const sz of [-0.26, 0.26]) {
      const bulge = addOutlined(this.body, new THREE.SphereGeometry(0.18, 8, 6), frogMat, [0.34, 0.98, sz]);
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), eyeWhiteMat);
      white.position.set(0.43, 1.0, sz);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), pupilMat);
      pupil.position.set(0.52, 1.0, sz);
      this.body.add(white, pupil);
      void bulge;
    }

    // 折叠强壮后腿
    const legGeo = new THREE.BoxGeometry(0.46, 0.2, 0.24);
    for (const sz of [-0.52, 0.52]) {
      const leg = addOutlined(this.body, legGeo, frogMat, [-0.14, 0.26, sz], [0, 0, -0.22]);
      this.animParts.push(leg);
    }

    // BOSS 专属黄金王冠 + 脚底金色威压光环
    if (isBoss) {
      const crownMat = toonMaterial({ color: 0xffd038 });
      const ring = new THREE.CylinderGeometry(0.24, 0.2, 0.16, 8);
      addOutlined(this.body, ring, crownMat, [0.1, 1.24, 0]);
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2;
        addOutlined(
          this.body,
          new THREE.ConeGeometry(0.06, 0.2, 4),
          crownMat,
          [0.1 + Math.cos(a) * 0.18, 1.4, Math.sin(a) * 0.18],
        );
      }
      const aura = new THREE.Mesh(
        new THREE.RingGeometry(1.1, 1.35, 32),
        new THREE.MeshBasicMaterial({ color: 0xffc83d, side: THREE.DoubleSide, transparent: true, opacity: 0.72 }),
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.03;
      this.auraRing = aura;
      this.root.add(aura);
    }

    this.body.scale.setScalar(scale);
  }

  /** 第 2 关 · 鼓气河豚：圆球身体 + 放射短刺 + 小鳍。 */
  private buildPuffer(): void {
    const bodyMat = toonMaterial({ color: 0xd9b75e });
    const finMat = toonMaterial({ color: 0xe8cd86 });
    const body = addOutlined(this.body, new THREE.SphereGeometry(0.56, 10, 8), bodyMat, [0, 0.58, 0]);
    body.scale.set(1.1, 0.95, 0.95);
    this.animParts.push(body);

    const spikeMat = toonMaterial({ color: 0xf4e2b0 });
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.28, 4), spikeMat);
      spike.position.set(Math.cos(a) * 0.5, 0.58 + Math.sin(a) * 0.42, (i % 2 ? 0.24 : -0.24));
      spike.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(Math.cos(a), Math.sin(a), 0).normalize(),
      );
      this.body.add(spike);
      this.animParts.push(spike);
    }
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x241b16 });
    for (const z of [-0.22, 0.22]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 5), eyeMat);
      eye.position.set(0.35, 0.68, z);
      this.body.add(eye);
    }
    for (const z of [-0.62, 0.62]) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 4), finMat);
      fin.rotation.z = Math.PI / 2;
      fin.position.set(-0.2, 0.48, z);
      this.body.add(fin);
    }
    this.baseScale = 1;
  }

  /** 第 2 关 · 龟形：圆壳 + 四条短腿 + 头 + 尾；BOSS 放大戴冠。 */
  private buildTurtle(scale: number, isBoss: boolean): void {
    const shellMat = toonMaterial({ color: isBoss ? 0x5b704e : 0x6e8c58 });
    const rimMat = toonMaterial({ color: isBoss ? 0x9b8c62 : 0xb4a477 });
    const skinMat = toonMaterial({ color: isBoss ? 0x8ea86d : 0x9dbd73 });
    const bellyMat = toonMaterial({ color: 0xe4d6a6 });

    // 圆壳（上壳 + 腹部）
    const shellGeo = new THREE.SphereGeometry(0.78, 12, 8);
    shellGeo.scale(1.05, 0.6, 1.2);
    addOutlined(this.body, shellGeo, shellMat, [0, 0.6, 0]);
    const bellyGeo = new THREE.SphereGeometry(0.68, 10, 6);
    bellyGeo.scale(1.08, 0.32, 1.18);
    const belly = new THREE.Mesh(bellyGeo, bellyMat);
    belly.position.set(0.02, 0.3, 0);
    this.body.add(belly);

    // 壳缘环
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.07, 5, 14), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 0.52, 0);
    rim.scale.set(1.04, 1.16, 1);
    this.body.add(rim);

    // 头 + 眼睛 + 嘴
    const head = new THREE.Group();
    head.position.set(0.82, 0.58, 0);
    addOutlined(head, new THREE.SphereGeometry(0.22, 8, 6), skinMat);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1f1a14 });
    for (const z of [-0.11, 0.11]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), eyeMat);
      eye.position.set(0.14, 0.07, z);
      head.add(eye);
    }
    this.body.add(head);
    this.animParts.push(head);

    // 四条短腿
    const legGeo = new THREE.BoxGeometry(0.26, 0.22, 0.2);
    for (const [x, z] of [
      [0.46, -0.5],
      [0.46, 0.5],
      [-0.46, -0.5],
      [-0.46, 0.5],
    ] as const) {
      const leg = addOutlined(this.body, legGeo, skinMat, [x, 0.16, z]);
      this.animParts.push(leg);
    }

    // 小尾巴
    const tail = addOutlined(this.body, new THREE.ConeGeometry(0.08, 0.3, 5), skinMat, [-0.88, 0.4, 0], [0, 0, Math.PI / 2]);
    this.animParts.push(tail);

    if (isBoss) {
      const crownMat = toonMaterial({ color: 0xffd45a });
      const crown = addOutlined(this.body, new THREE.CylinderGeometry(0.22, 0.18, 0.15, 8), crownMat, [0.64, 0.9, 0]);
      this.animParts.push(crown);
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2;
        addOutlined(
          this.body,
          new THREE.ConeGeometry(0.05, 0.18, 4),
          crownMat,
          [0.64 + Math.cos(a) * 0.16, 1.04, Math.sin(a) * 0.16],
        );
      }
      const aura = new THREE.Mesh(
        new THREE.RingGeometry(1.25, 1.5, 40),
        new THREE.MeshBasicMaterial({ color: 0x8b6bff, side: THREE.DoubleSide, transparent: true, opacity: 0.65 }),
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.03;
      this.auraRing = aura;
      this.root.add(aura);
    }

    this.body.scale.setScalar(scale);
    this.baseScale = scale;
  }

  /** 后摇翻肚皮：身体侧翻，给玩家输出窗口。 */
  setExposed(exposed: boolean): void {
    this.exposed = exposed;
  }

  /** 半血二阶段：放大 8% + 偏红发光环。 */
  setPhase(phase: 1 | 2): void {
    if (phase <= this.phase) return;
    this.phase = phase;
    this.phaseScale = this.kind === 'boss_overlord_chicken' || this.kind === 'boss_mech_chicken' ? 1.14 : 1.08;
    if (this.phaseExtra) this.phaseExtra.visible = true;
    const red = new THREE.Color(0xff6a4a);
    this.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = obj.material;
      if (mat instanceof THREE.MeshToonMaterial) {
        const cloned = mat.clone();
        cloned.color.lerp(red, 0.24);
        obj.material = cloned;
      }
    });
    const aura = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.2, 36),
      new THREE.MeshBasicMaterial({ color: 0xff4a35, side: THREE.DoubleSide, transparent: true, opacity: 0.7 }),
    );
    aura.rotation.x = -Math.PI / 2;
    aura.position.y = 0.035;
    this.phaseAura = aura;
    this.root.add(aura);
  }

  private baseScale = 1;

  /** 1-3 · 横行钳蟹：红壳 + 双钳 + 侧腿。 */
  private buildCrab(): void {
    const shellMat = toonMaterial({ color: 0xc95b45 });
    const limbMat = toonMaterial({ color: 0xe08a60 });
    const body = addOutlined(this.body, new THREE.SphereGeometry(0.5, 10, 6), shellMat, [0, 0.38, 0]);
    body.scale.set(1.3, 0.55, 1.0);
    for (const z of [-0.28, 0.28]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), new THREE.MeshBasicMaterial({ color: 0x111111 }));
      eye.position.set(0.3, 0.52, z);
      this.body.add(eye);
    }
    for (const side of [-1, 1] as const) {
      const claw = addOutlined(this.body, new THREE.ConeGeometry(0.16, 0.36, 5), limbMat, [0.4, 0.4, side * 0.42], [0, 0, side * 0.6]);
      this.animParts.push(claw);
      for (let i = 0; i < 3; i += 1) {
        const leg = addOutlined(this.body, new THREE.CylinderGeometry(0.035, 0.045, 0.32, 4), limbMat, [-0.15 + i * 0.2, 0.2, side * 0.45], [0, 0, side * 0.3]);
        this.animParts.push(leg);
      }
    }
    this.baseScale = 0.85;
    this.body.scale.setScalar(0.85);
  }

  /** 1-4 · 疾风蜻蜓：细长身体 + 两对薄翼。 */
  private buildDragonfly(): void {
    const bodyMat = toonMaterial({ color: 0x5fa8a2 });
    const wingMat = toonMaterial({ color: 0xc8f4ff, transparent: true, opacity: 0.62, side: THREE.DoubleSide });
    const torso = addOutlined(this.body, new THREE.CylinderGeometry(0.12, 0.08, 0.85, 6), bodyMat, [0, 0.55, 0], [0, 0, Math.PI / 2]);
    void torso;
    addOutlined(this.body, new THREE.SphereGeometry(0.18, 7, 5), bodyMat, [0.5, 0.55, 0]);
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < 2; i += 1) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.02, 0.18), wingMat);
        wing.position.set(0.05 - i * 0.15, 0.64 + i * 0.03, side * 0.32);
        wing.rotation.y = side * 0.22;
        this.body.add(wing);
        this.animParts.push(wing);
      }
    }
    this.baseScale = 0.85;
    this.body.scale.setScalar(0.85);
  }

  /** 1-4 · 夜袭蝙蝠：毛球 + 两片蝠翼 + 耳朵。 */
  private buildBat(): void {
    const bodyMat = toonMaterial({ color: 0x4b3d55 });
    const wingMat = toonMaterial({ color: 0x8a6b9c, side: THREE.DoubleSide });
    addOutlined(this.body, new THREE.SphereGeometry(0.42, 8, 6), bodyMat, [0, 0.45, 0]);
    for (const z of [-0.16, 0.16]) {
      const ear = addOutlined(this.body, new THREE.ConeGeometry(0.1, 0.24, 4), bodyMat, [0.14, 0.82, z]);
      this.animParts.push(ear);
    }
    for (const side of [-1, 1] as const) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.03, 0.42), wingMat);
      wing.position.set(-0.1, 0.62, side * 0.4);
      wing.rotation.z = side * 0.18;
      this.body.add(wing);
      this.animParts.push(wing);
    }
    for (const z of [-0.12, 0.12]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffd25a }));
      eye.position.set(0.3, 0.5, z);
      this.body.add(eye);
    }
    this.baseScale = 0.8;
    this.body.scale.setScalar(0.8);
  }

  /** 1-5 · 变色龙：卷尾 + 弹舌。 */
  private buildChameleon(scale: number): void {
    const skin = toonMaterial({ color: 0x5b9a54 });
    const accent = toonMaterial({ color: 0x9bd15a });
    const body = addOutlined(this.body, new THREE.SphereGeometry(0.48, 10, 7), skin, [0, 0.55, 0]);
    body.scale.set(1.25, 0.8, 0.9);
    const head = addOutlined(this.body, new THREE.SphereGeometry(0.28, 8, 6), accent, [0.5, 0.68, 0]);
    head.scale.set(1.2, 0.9, 1);
    for (const z of [-0.18, 0.18]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffd86a }));
      eye.position.set(0.64, 0.73, z);
      this.body.add(eye);
    }
    const tongue = addOutlined(this.body, new THREE.CylinderGeometry(0.025, 0.035, 0.75, 5), toonMaterial({ color: 0xff6b87 }), [0.95, 0.64, 0], [0, 0, Math.PI / 2]);
    this.animParts.push(tongue);
    const tail = addOutlined(this.body, new THREE.TorusGeometry(0.24, 0.045, 5, 12, Math.PI * 1.5), accent, [-0.55, 0.5, 0], [0, 0, 0.4]);
    this.animParts.push(tail);
    for (const [x, z] of [[0.3, -0.34], [0.3, 0.34], [-0.3, -0.32], [-0.3, 0.32]] as const) {
      this.animParts.push(addOutlined(this.body, new THREE.BoxGeometry(0.22, 0.16, 0.16), skin, [x, 0.16, z]));
    }
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-5 · 壁虎：小蜥蜴 + 可断长尾。 */
  private buildGecko(scale: number): void {
    const skin = toonMaterial({ color: 0x8cbc62 });
    const body = addOutlined(this.body, new THREE.SphereGeometry(0.42, 9, 6), skin, [0, 0.42, 0]);
    body.scale.set(1.35, 0.55, 0.9);
    const head = addOutlined(this.body, new THREE.SphereGeometry(0.22, 7, 5), skin, [0.5, 0.44, 0]);
    for (const z of [-0.12, 0.12]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), new THREE.MeshBasicMaterial({ color: 0x221a12 }));
      eye.position.set(0.64, 0.5, z);
      this.body.add(eye);
    }
    const tail = addOutlined(this.body, new THREE.ConeGeometry(0.12, 0.9, 6), skin, [-0.75, 0.34, 0], [0, 0, Math.PI / 2]);
    this.animParts.push(tail);
    for (const [x, z] of [[0.28, -0.3], [0.28, 0.3], [-0.26, -0.28], [-0.26, 0.28]] as const) {
      this.animParts.push(addOutlined(this.body, new THREE.BoxGeometry(0.18, 0.12, 0.14), skin, [x, 0.13, z]));
    }
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-5 · 幽光巨蝎：钳 + 分节尾 + 毒针。 */
  private buildScorpion(scale: number, isBoss: boolean): void {
    const shell = toonMaterial({ color: isBoss ? 0x3d3a68 : 0x5a557a });
    const glow = toonMaterial({ color: isBoss ? 0x65ff8e : 0x85c66d });
    const body = addOutlined(this.body, new THREE.SphereGeometry(0.48, 10, 7), shell, [0, 0.48, 0]);
    body.scale.set(1.2, 0.6, 0.9);
    for (const z of [-0.2, 0.2]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), new THREE.MeshBasicMaterial({ color: 0xaaff9b }));
      eye.position.set(0.38, 0.58, z);
      this.body.add(eye);
    }
    // 双钳
    for (const side of [-1, 1] as const) {
      const arm = addOutlined(this.body, new THREE.CylinderGeometry(0.06, 0.08, 0.55, 5), shell, [0.35, 0.5, side * 0.34], [side * 0.5, 0, Math.PI / 2]);
      const claw = addOutlined(this.body, new THREE.ConeGeometry(0.14, 0.34, 5), glow, [0.72, 0.5, side * 0.44], [0, 0, side * 0.6]);
      this.animParts.push(arm, claw);
    }
    // 分节尾巴
    for (let i = 0; i < 4; i += 1) {
      const seg = addOutlined(this.body, new THREE.SphereGeometry(0.13 - i * 0.015, 6, 5), shell, [-0.4 - i * 0.16, 0.62 + i * 0.18, 0]);
      this.animParts.push(seg);
    }
    addOutlined(this.body, new THREE.ConeGeometry(0.1, 0.35, 5), glow, [-1.0, 1.35, 0], [0, 0, -0.5]);
    // 腿
    for (const [x, z] of [[0.25, -0.35], [0.1, -0.4], [-0.1, 0.38], [-0.25, 0.34]] as const) {
      this.animParts.push(addOutlined(this.body, new THREE.CylinderGeometry(0.03, 0.05, 0.3, 4), shell, [x, 0.18, z], [0, 0, z > 0 ? 0.3 : -0.3]));
    }
    if (isBoss) {
      const aura = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.45, 36), new THREE.MeshBasicMaterial({ color: 0x66ff9b, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }));
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.03;
      this.auraRing = aura;
      this.root.add(aura);
    }
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-6 · 鸵鸟：长颈 + 长腿。 */
  private buildOstrich(scale: number): void {
    const feather = toonMaterial({ color: 0x5f4d43 });
    const neck = toonMaterial({ color: 0xe6c79a });
    const body = addOutlined(this.body, new THREE.SphereGeometry(0.45, 9, 7), feather, [0, 0.9, 0]);
    body.scale.set(1.2, 0.85, 0.8);
    const neckMesh = addOutlined(this.body, new THREE.CylinderGeometry(0.08, 0.11, 0.8, 5), neck, [0.42, 1.35, 0], [0, 0, -0.25]);
    this.animParts.push(neckMesh);
    addOutlined(this.body, new THREE.SphereGeometry(0.16, 7, 5), neck, [0.55, 1.75, 0]);
    addOutlined(this.body, new THREE.ConeGeometry(0.07, 0.24, 4), toonMaterial({ color: 0xf0b54d }), [0.72, 1.74, 0], [0, 0, -Math.PI / 2]);
    for (const z of [-0.16, 0.16]) {
      this.animParts.push(addOutlined(this.body, new THREE.CylinderGeometry(0.045, 0.06, 0.75, 4), neck, [0.08, 0.38, z]));
    }
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-6 · 小象：大耳 + 象鼻 + 象牙。 */
  private buildElephant(scale: number): void {
    const skin = toonMaterial({ color: 0x8a8c96 });
    const dark = toonMaterial({ color: 0x6c6d78 });
    const body = addOutlined(this.body, new THREE.SphereGeometry(0.72, 11, 8), skin, [0, 0.72, 0]);
    body.scale.set(1.2, 0.85, 0.95);
    const head = addOutlined(this.body, new THREE.SphereGeometry(0.42, 9, 7), skin, [0.65, 0.78, 0]);
    const trunk = addOutlined(this.body, new THREE.CylinderGeometry(0.09, 0.12, 0.7, 6), skin, [0.95, 0.5, 0], [0, 0, -0.35]);
    this.animParts.push(trunk);
    for (const z of [-0.3, 0.3]) {
      const ear = new THREE.Mesh(new THREE.CircleGeometry(0.34, 8), dark);
      ear.position.set(0.58, 0.87, z);
      ear.rotation.y = z > 0 ? 0.3 : -0.3;
      this.body.add(ear);
    }
    addOutlined(this.body, new THREE.ConeGeometry(0.05, 0.3, 4), toonMaterial({ color: 0xfff1c9 }), [0.92, 0.45, -0.2], [0, 0, Math.PI]);
    addOutlined(this.body, new THREE.ConeGeometry(0.05, 0.3, 4), toonMaterial({ color: 0xfff1c9 }), [0.92, 0.45, 0.2], [0, 0, Math.PI]);
    for (const [x, z] of [[0.4, -0.45], [0.4, 0.45], [-0.4, -0.42], [-0.4, 0.42]] as const) {
      this.animParts.push(addOutlined(this.body, new THREE.CylinderGeometry(0.13, 0.17, 0.38, 5), dark, [x, 0.2, z]));
    }
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-6 · 野鹿：鹿角 + 修长四肢。 */
  private buildDeer(scale: number): void {
    const fur = toonMaterial({ color: 0x9a6a42 });
    const antler = toonMaterial({ color: 0xe1c88d });
    const body = addOutlined(this.body, new THREE.SphereGeometry(0.42, 9, 7), fur, [0, 0.72, 0]);
    body.scale.set(1.35, 0.7, 0.8);
    const head = addOutlined(this.body, new THREE.SphereGeometry(0.24, 8, 6), fur, [0.55, 1.05, 0]);
    for (const side of [-1, 1] as const) {
      const a1 = addOutlined(this.body, new THREE.CylinderGeometry(0.025, 0.035, 0.42, 4), antler, [0.45, 1.35, side * 0.12], [0, 0, side * 0.3]);
      this.animParts.push(a1);
      const a2 = addOutlined(this.body, new THREE.CylinderGeometry(0.018, 0.025, 0.26, 4), antler, [0.35, 1.5, side * 0.24], [0, 0, side * 0.6]);
      this.animParts.push(a2);
    }
    for (const z of [-0.1, 0.1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), new THREE.MeshBasicMaterial({ color: 0x20160f }));
      eye.position.set(0.68, 1.08, z);
      this.body.add(eye);
    }
    for (const [x, z] of [[0.3, -0.28], [0.3, 0.28], [-0.32, -0.26], [-0.32, 0.26]] as const) {
      this.animParts.push(addOutlined(this.body, new THREE.CylinderGeometry(0.035, 0.045, 0.7, 4), fur, [x, 0.35, z]));
    }
    void head;
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-6 · 裂地犀牛王：巨大躯体 + 角 + 装甲。 */
  private buildRhino(scale: number, isBoss: boolean): void {
    const hide = toonMaterial({ color: isBoss ? 0x6c4b3d : 0x7d5a45 });
    const armor = toonMaterial({ color: 0x9b8262 });
    const horn = toonMaterial({ color: 0xfff0c2 });
    const body = addOutlined(this.body, new THREE.SphereGeometry(0.82, 11, 8), hide, [0, 0.7, 0]);
    body.scale.set(1.45, 0.9, 0.9);
    const head = addOutlined(this.body, new THREE.SphereGeometry(0.46, 9, 7), hide, [0.85, 0.68, 0]);
    void head;
    const hornMesh = addOutlined(this.body, new THREE.ConeGeometry(0.13, 0.55, 5), horn, [1.2, 0.72, 0], [0, 0, -Math.PI / 2]);
    this.animParts.push(hornMesh);
    addOutlined(this.body, new THREE.ConeGeometry(0.09, 0.35, 5), horn, [1.2, 0.45, 0], [0, 0, -Math.PI / 2]);
    for (const x of [-0.2, 0.2, 0.45]) {
      const plate = addOutlined(this.body, new THREE.BoxGeometry(0.3, 0.12, 0.95), armor, [x, 1.15, 0]);
      this.animParts.push(plate);
    }
    for (const z of [-0.2, 0.2]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffd45a }));
      eye.position.set(0.7, 0.82, z);
      this.body.add(eye);
    }
    for (const [x, z] of [[0.45, -0.5], [0.45, 0.5], [-0.45, -0.48], [-0.45, 0.48]] as const) {
      this.animParts.push(addOutlined(this.body, new THREE.CylinderGeometry(0.13, 0.17, 0.38, 5), hide, [x, 0.2, z]));
    }
    if (isBoss) {
      const aura = new THREE.Mesh(new THREE.RingGeometry(1.35, 1.6, 40), new THREE.MeshBasicMaterial({ color: 0xff8c3a, side: THREE.DoubleSide, transparent: true, opacity: 0.6 }));
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.03;
      this.auraRing = aura;
      this.root.add(aura);
    }
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-3 · 沼泽巨鳄王：长吻、背甲、四短腿、长尾。 */
  private buildCroc(scale: number, isBoss: boolean): void {
    const hide = toonMaterial({ color: isBoss ? 0x365f45 : 0x4f7a52 });
    const belly = toonMaterial({ color: 0x9aaf7a });
    const scute = toonMaterial({ color: isBoss ? 0x8b6b36 : 0x6f8b54 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xd7ff8a });

    const torso = addOutlined(this.body, new THREE.SphereGeometry(0.62, 12, 8), hide, [0, 0.48, 0]);
    torso.scale.set(1.75, 0.55, 0.72);
    const bellyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 6), belly);
    bellyMesh.scale.set(1.5, 0.28, 0.62);
    bellyMesh.position.set(0, 0.27, 0);
    this.body.add(bellyMesh);

    // 长吻
    const snout = addOutlined(this.body, new THREE.BoxGeometry(1.15, 0.28, 0.38), hide, [1.15, 0.47, 0]);
    snout.scale.x = 1.15;
    const jaw = addOutlined(this.body, new THREE.BoxGeometry(1.0, 0.12, 0.34), belly, [1.14, 0.32, 0]);
    jaw.scale.x = 1.0;
    const toothMat = new THREE.MeshBasicMaterial({ color: 0xfff2cf });
    for (let i = 0; i < 4; i += 1) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.15, 4), toothMat);
      tooth.position.set(0.85 + i * 0.22, 0.27, 0.16);
      this.body.add(tooth);
    }

    // 背甲刺
    for (let i = 0; i < 6; i += 1) {
      const spike = addOutlined(this.body, new THREE.ConeGeometry(0.11, 0.32, 4), scute, [-0.55 + i * 0.22, 0.78, 0]);
      this.animParts.push(spike);
    }

    // 四短腿
    for (const [x, z] of [[0.55, -0.5], [0.55, 0.5], [-0.5, -0.48], [-0.5, 0.48]] as const) {
      this.animParts.push(addOutlined(this.body, new THREE.BoxGeometry(0.28, 0.2, 0.2), hide, [x, 0.15, z]));
    }

    // 长尾
    const tail = addOutlined(this.body, new THREE.ConeGeometry(0.24, 1.4, 6), hide, [-1.3, 0.4, 0], [0, 0, Math.PI / 2]);
    this.animParts.push(tail);

    // 眼睛
    for (const z of [-0.2, 0.2]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), eyeMat);
      eye.position.set(0.78, 0.62, z);
      this.body.add(eye);
    }

    if (isBoss) {
      const crown = addOutlined(this.body, new THREE.CylinderGeometry(0.22, 0.18, 0.15, 8), toonMaterial({ color: 0xffd45a }), [0.4, 0.88, 0]);
      this.animParts.push(crown);
      const aura = new THREE.Mesh(
        new THREE.RingGeometry(1.3, 1.52, 40),
        new THREE.MeshBasicMaterial({ color: 0x8fce68, side: THREE.DoubleSide, transparent: true, opacity: 0.62 }),
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.03;
      this.auraRing = aura;
      this.root.add(aura);
    }
    this.body.scale.setScalar(scale);
    this.baseScale = scale;
  }

  /** 1-4 · 疾风鹰王：大翼展、钩喙、利爪、尾羽。 */
  private buildEagle(scale: number, isBoss: boolean): void {
    const feather = toonMaterial({ color: isBoss ? 0x735b45 : 0x8e7356 });
    const light = toonMaterial({ color: isBoss ? 0xd8c49c : 0xe6d5b4 });
    const beak = toonMaterial({ color: 0xffc24b });
    const talon = toonMaterial({ color: 0xf4d47a });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff2b0 });

    const torso = addOutlined(this.body, new THREE.SphereGeometry(0.52, 10, 8), feather, [0, 0.72, 0]);
    torso.scale.set(0.9, 1.15, 0.78);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), light);
    chest.scale.set(0.75, 0.9, 0.65);
    chest.position.set(0.18, 0.62, 0);
    this.body.add(chest);

    // 头 + 钩喙
    const head = addOutlined(this.body, new THREE.SphereGeometry(0.28, 8, 6), feather, [0.32, 1.25, 0]);
    void head;
    const hook = addOutlined(this.body, new THREE.ConeGeometry(0.13, 0.42, 5), beak, [0.68, 1.2, 0], [0, 0, -Math.PI / 2]);
    const hookTip = addOutlined(this.body, new THREE.ConeGeometry(0.07, 0.18, 4), beak, [0.78, 1.1, 0], [0, 0, -2.2]);
    void hook;
    void hookTip;
    for (const z of [-0.15, 0.15]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), eyeMat);
      eye.position.set(0.52, 1.3, z);
      this.body.add(eye);
    }

    // 大翼（两片，会扇动；横向展开，2.5D 侧视也能看清翼展）
    const wingGeo = new THREE.BoxGeometry(1.65, 0.06, 0.55);
    for (const side of [-1, 1] as const) {
      const wing = addOutlined(this.body, wingGeo.clone(), light, [-0.05, 0.92, side * 0.38], [0, 0, side * 0.18]);
      this.animParts.push(wing);
      for (let k = 0; k < 3; k += 1) {
        const tipFeather = addOutlined(
          this.body,
          new THREE.BoxGeometry(0.38, 0.04, 0.16),
          light,
          [-0.95 + k * 0.34, 0.9 - k * 0.03, side * 0.56],
          [0, 0, side * 0.18],
        );
        this.animParts.push(tipFeather);
      }
    }

    // 爪
    for (const z of [-0.2, 0.2]) {
      const claw = addOutlined(this.body, new THREE.ConeGeometry(0.07, 0.24, 4), talon, [0.05, 0.12, z], [0, 0, Math.PI]);
      this.animParts.push(claw);
    }

    // 尾羽
    for (let i = -1; i <= 1; i += 1) {
      this.animParts.push(
        addOutlined(this.body, new THREE.BoxGeometry(0.55, 0.04, 0.18), light, [-0.55, 0.72, i * 0.16], [0, 0, -0.18 * i]),
      );
    }

    if (isBoss) {
      const aura = new THREE.Mesh(
        new THREE.RingGeometry(1.2, 1.45, 36),
        new THREE.MeshBasicMaterial({ color: 0x9adfff, side: THREE.DoubleSide, transparent: true, opacity: 0.62 }),
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.03;
      this.auraRing = aura;
      this.root.add(aura);
    }
    this.body.scale.setScalar(scale);
    this.baseScale = scale;
  }

  /** 1-7 · 暴走弹簧球：弹簧 + 球体。 */
  private buildSpringball(scale: number): void {
    const ball = toonMaterial({ color: 0xd75a3f });
    const metal = toonMaterial({ color: 0x9aa4a6 });
    addOutlined(this.body, new THREE.SphereGeometry(0.42, 10, 7), ball, [0, 0.55, 0]);
    for (let i = 0; i < 4; i += 1) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.045, 5, 12), metal);
      coil.rotation.x = Math.PI / 2;
      coil.position.set(0, 0.12 + i * 0.1, 0);
      this.body.add(coil);
    }
    addOutlined(this.body, new THREE.CylinderGeometry(0.06, 0.08, 0.25, 5), metal, [0, 0.95, 0]);
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-7 · 铁盾守卫：机械躯干 + 大盾。 */
  private buildShieldGuard(scale: number): void {
    const metal = toonMaterial({ color: 0x71807f });
    const rust = toonMaterial({ color: 0x8f5639 });
    const body = addOutlined(this.body, new THREE.BoxGeometry(0.65, 0.85, 0.55), metal, [0, 0.65, 0]);
    void body;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.05), new THREE.MeshBasicMaterial({ color: 0xff5533 }));
    visor.position.set(0.3, 0.9, 0);
    this.body.add(visor);
    const shield = addOutlined(this.body, new THREE.BoxGeometry(0.18, 0.95, 0.8), rust, [-0.42, 0.68, 0]);
    shield.rotation.z = 0.12;
    for (const z of [-0.28, 0.28]) this.animParts.push(addOutlined(this.body, new THREE.CylinderGeometry(0.1, 0.13, 0.35, 5), rust, [0, 0.18, z]));
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-7 · 电锯滚轮机：锯轮 + 引擎。 */
  private buildSawRoller(scale: number): void {
    const steel = toonMaterial({ color: 0x8d989b });
    const hot = toonMaterial({ color: 0xd98038 });
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.22, 14), steel);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.y = 0.6;
    this.body.add(wheel);
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 4), hot);
      tooth.position.set(Math.cos(a) * 0.62, 0.6 + Math.sin(a) * 0.62, 0);
      tooth.rotation.z = a - Math.PI / 2;
      this.body.add(tooth);
    }
    addOutlined(this.body, new THREE.BoxGeometry(0.8, 0.35, 0.45), steel, [0, 0.95, 0]);
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-7 · 特斯拉机甲鸡：金属鸡 + 转子 + 电尾。 */
  private buildMechChicken(scale: number): void {
    const metal = toonMaterial({ color: 0x879ba2 });
    const gold = toonMaterial({ color: 0xffc84d });
    const body = addOutlined(this.body, new THREE.SphereGeometry(0.58, 10, 7), metal, [0, 0.78, 0]);
    body.scale.set(1.2, 0.95, 0.85);
    addOutlined(this.body, new THREE.SphereGeometry(0.32, 8, 6), metal, [0.45, 1.25, 0]);
    addOutlined(this.body, new THREE.ConeGeometry(0.14, 0.42, 5), gold, [0.82, 1.22, 0], [0, 0, -Math.PI / 2]);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.3), new THREE.MeshBasicMaterial({ color: 0x8dffef }));
    visor.position.set(0.47, 1.33, 0);
    this.body.add(visor);
    for (const side of [-1, 1] as const) {
      const rotor = addOutlined(this.body, new THREE.BoxGeometry(0.12, 0.2, 1.0), toonMaterial({ color: 0x9aa4a6 }), [0, 0.95, side * 0.5]);
      this.animParts.push(rotor);
    }
    const tail = addOutlined(this.body, new THREE.CylinderGeometry(0.07, 0.11, 0.9, 5), gold, [-0.7, 0.95, 0], [0, 0, Math.PI / 2]);
    this.animParts.push(tail);
    for (const z of [-0.25, 0.25]) this.animParts.push(addOutlined(this.body, new THREE.CylinderGeometry(0.06, 0.08, 0.5, 4), metal, [0.05, 0.25, z]));
    this.addPhaseExtra(0xc8d2d6);
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-8 · 禁卫生物兵。 */
  private buildGuardBio(scale: number): void {
    const hide = toonMaterial({ color: 0x526b4b });
    const armor = toonMaterial({ color: 0x9b8c62 });
    addOutlined(this.body, new THREE.SphereGeometry(0.45, 9, 7), hide, [0, 0.62, 0]);
    addOutlined(this.body, new THREE.SphereGeometry(0.26, 7, 5), hide, [0.38, 0.92, 0]);
    addOutlined(this.body, new THREE.BoxGeometry(0.55, 0.3, 0.7), armor, [0, 0.85, 0]);
    for (const z of [-0.18, 0.18]) this.animParts.push(addOutlined(this.body, new THREE.CylinderGeometry(0.05, 0.07, 0.45, 4), hide, [0.03, 0.22, z]));
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-8 · 禁卫机械兵。 */
  private buildGuardMech(scale: number): void {
    const metal = toonMaterial({ color: 0x7f8b9b });
    const red = new THREE.MeshBasicMaterial({ color: 0xff4f46 });
    addOutlined(this.body, new THREE.BoxGeometry(0.55, 0.8, 0.5), metal, [0, 0.62, 0]);
    addOutlined(this.body, new THREE.BoxGeometry(0.36, 0.28, 0.4), metal, [0.1, 1.12, 0]);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.05), red);
    eye.position.set(0.3, 1.14, 0);
    this.body.add(eye);
    addOutlined(this.body, new THREE.BoxGeometry(0.12, 0.72, 0.65), metal, [-0.34, 0.68, 0]);
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-8 · 空陆精英双人组：一小一大两个单位。 */
  private buildEliteDuo(scale: number): void {
    const bio = toonMaterial({ color: 0x5f8b62 });
    const mech = toonMaterial({ color: 0x7e91a8 });
    addOutlined(this.body, new THREE.SphereGeometry(0.3, 8, 6), bio, [-0.28, 0.42, 0]);
    addOutlined(this.body, new THREE.BoxGeometry(0.38, 0.62, 0.35), mech, [0.28, 0.42, 0]);
    for (const x of [-0.28, 0.28]) addOutlined(this.body, new THREE.BoxGeometry(0.14, 0.18, 0.4), mech, [x, 0.15, 0]);
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  /** 1-8 · 苍穹铁羽暴君鸡：机甲鹰 + 两阶段外挂。 */
  private buildOverlord(scale: number): void {
    const metal = toonMaterial({ color: 0x5b6178 });
    const feather = toonMaterial({ color: 0x8b6d9c });
    const gold = toonMaterial({ color: 0xffc84d });
    addOutlined(this.body, new THREE.SphereGeometry(0.6, 10, 7), metal, [0, 0.8, 0]);
    addOutlined(this.body, new THREE.SphereGeometry(0.3, 8, 6), feather, [0.42, 1.25, 0]);
    addOutlined(this.body, new THREE.ConeGeometry(0.13, 0.45, 5), gold, [0.78, 1.22, 0], [0, 0, -Math.PI / 2]);
    for (const side of [-1, 1] as const) {
      const wing = addOutlined(this.body, new THREE.BoxGeometry(1.7, 0.05, 0.5), feather, [0, 0.95, side * 0.4], [0, 0, side * 0.2]);
      this.animParts.push(wing);
    }
    for (const z of [-0.22, 0.22]) {
      const cannon = addOutlined(this.body, new THREE.CylinderGeometry(0.09, 0.12, 0.65, 6), metal, [0.55, 0.7, z], [0, 0, Math.PI / 2]);
      this.animParts.push(cannon);
    }
    this.addPhaseExtra(0xff5e58);
    this.baseScale = scale;
    this.body.scale.setScalar(scale);
  }

  private addPhaseExtra(color: number): void {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.78, side: THREE.DoubleSide });
    for (const side of [-1, 1] as const) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.1, 4), mat);
      fin.position.set(-0.35, 1.25, side * 0.5);
      fin.rotation.z = side * 0.5;
      group.add(fin);
    }
    group.visible = false;
    this.phaseExtra = group;
    this.root.add(group);
  }

  setWorld(x: number, y = 0, z = 0): void {
    this.worldX = x;
    this.worldY = Math.max(0, y);
    this.worldZ = z;
  }

  setFacing(dir: 1 | -1): void {
    this.heading = null;
    this.facing = dir;
  }

  /** 设置全角度朝向：模型面朝 (dx, dz) 方向（俯视战场，X 向右、Z 向下）。 */
  setHeading(dx: number, dz: number): void {
    this.heading = Math.atan2(-dz, dx);
    this.facing = Math.abs(dx) < 1e-6 ? this.facing : dx >= 0 ? 1 : -1;
  }

  setLunge(dx: number): void {
    this.lunge = dx;
  }

  setMoving(moving: boolean): void {
    this.moving = moving;
  }

  setDown(down: boolean): void {
    this.downTarget = down ? 1 : 0;
  }

  hit(now: number): void {
    this.hitAt = now;
  }

  getHeadWorld(out: THREE.Vector3): THREE.Vector3 {
    const h = this.kind.startsWith('turtle') ? (this.isBoss ? 1.9 : 0.95) : this.kind === 'puffer_mob' ? 1.1 : this.kind.startsWith('croc') ? (this.isBoss ? 1.1 : 0.8) : this.kind.startsWith('eagle') ? (this.isBoss ? 1.7 : 1.1) : this.kind === 'crab_mob' ? 0.75 : this.kind === 'dragonfly_mob' || this.kind === 'bat_mob' ? 0.95 : this.kind.startsWith('scorpion') || this.kind === 'boss_scorpion_king' ? (this.isBoss ? 1.7 : 0.9) : this.kind === 'boss_rhino_king' ? 1.3 : this.kind === 'elephant_mob' ? 1.2 : this.kind === 'ostrich_mob' ? 1.8 : this.isBoss ? 2.4 : this.kind === 'amoeba' || this.kind === 'paramecium' ? 1.2 : 1.45;
    return out.set(this.worldX + this.lunge, this.worldY + h, this.worldZ);
  }

  update(dt: number, now: number): void {
    const age = now - this.hitAt;
    const punch = age >= 0 && age < 0.4 ? 1 + 0.14 * Math.exp(-12 * age) : 1;
    const shake = age >= 0 && age < 0.4 ? 0.08 * Math.exp(-9 * age) * Math.sin(54 * age) : 0;

    this.down += (this.downTarget - this.down) * Math.min(1, dt * 8);
    const targetYaw = this.heading ?? (this.facing === 1 ? 0 : Math.PI);
    let diff = targetYaw - this.currentYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.currentYaw += diff * Math.min(1, dt * 14);

    if (this.kind === 'amoeba') {
      const pulse = 1 + 0.1 * Math.sin(now * 4.5);
      this.body.scale.set(pulse * punch, (2 - pulse) * punch, pulse * punch);
      for (let i = 1; i < this.animParts.length; i += 1) {
        const lobe = this.animParts[i];
        lobe.position.x = (lobe.userData.baseX as number) + Math.sin(now * 5 + i * 1.5) * 0.1;
      }
    } else if (this.kind === 'paramecium') {
      this.body.position.y = 0.08 * Math.sin(now * 5.2);
      this.body.scale.setScalar(punch);
      for (let i = 0; i < this.animParts.length; i += 1) {
        this.animParts[i].rotation.x = Math.sin(now * 14 + i) * 0.4;
      }
    } else if (this.kind === 'hedgehog_mob') {
      const bob = this.moving ? Math.abs(Math.sin(now * 10)) * 0.1 : 0;
      this.body.position.y = bob;
      this.body.scale.setScalar(punch);
    } else if (
      this.kind === 'chameleon_mob' ||
      this.kind === 'gecko_mob' ||
      this.kind === 'scorpion_mob' ||
      this.kind === 'boss_scorpion_king' ||
      this.kind === 'ostrich_mob' ||
      this.kind === 'elephant_mob' ||
      this.kind === 'deer_mob' ||
      this.kind === 'boss_rhino_king' ||
      this.kind === 'springball_mob' ||
      this.kind === 'shield_guard_mob' ||
      this.kind === 'saw_roller_mob' ||
      this.kind === 'boss_mech_chicken' ||
      this.kind === 'guard_bio_mob' ||
      this.kind === 'guard_mech_mob' ||
      this.kind === 'elite_duo_mob' ||
      this.kind === 'boss_overlord_chicken'
    ) {
      const base = this.baseScale || 1;
      const bob = this.moving ? Math.abs(Math.sin(now * 8 + this.worldX)) * 0.045 : 0;
      this.body.position.y = bob;
      this.body.scale.set(base * this.phaseScale * punch, base * this.phaseScale * punch, base * this.phaseScale * punch);
      for (let i = 0; i < this.animParts.length; i += 1) {
        this.animParts[i].rotation.z += Math.sin(now * 6 + i) * 0.002;
      }
    } else if (this.kind === 'croc_mob' || this.kind === 'boss_croc_king') {
      const base = this.baseScale || 1;
      const bob = this.moving ? Math.abs(Math.sin(now * 7)) * 0.05 : 0;
      this.body.position.y = bob;
      this.body.scale.set(base * this.phaseScale * punch, base * this.phaseScale * punch, base * this.phaseScale * punch);
    } else if (this.kind === 'eagle_mob' || this.kind === 'boss_eagle_king') {
      const base = this.baseScale || 1;
      const flap = Math.sin(now * (this.isBoss ? 6 : 9)) * 0.22;
      this.body.position.y = 0.06 * Math.sin(now * 4);
      const exposeTarget = this.exposed ? 0.32 : 0;
      this.body.rotation.z += (exposeTarget - this.body.rotation.z) * Math.min(1, 0.2);
      this.body.scale.set(base * this.phaseScale * punch, base * this.phaseScale * punch, base * this.phaseScale * punch);
      for (let i = 0; i < this.animParts.length; i += 1) {
        const part = this.animParts[i];
        if (i < 2) part.rotation.z = flap * (i === 0 ? 1 : -1);
      }
    } else if (this.kind === 'crab_mob') {
      const base = this.baseScale || 0.85;
      this.body.scale.setScalar(base * punch);
      this.body.position.y = this.moving ? Math.abs(Math.sin(now * 10)) * 0.04 : 0;
    } else if (this.kind === 'dragonfly_mob' || this.kind === 'bat_mob') {
      const base = this.baseScale || 0.85;
      this.body.position.y = 0.08 * Math.sin(now * 7.5);
      this.body.scale.setScalar(base * punch);
      for (let i = 0; i < this.animParts.length; i += 1) {
        this.animParts[i].rotation.x = Math.sin(now * 22 + i) * 0.5;
      }
    } else if (this.kind === 'puffer_mob') {
      const pulse = 1 + 0.08 * Math.sin(now * 4.8);
      this.body.scale.setScalar(0.9 * pulse * punch);
    } else if (this.kind.startsWith('turtle')) {
      const base = this.baseScale || (this.isBoss ? 1.6 : 0.9);
      const bob = this.moving ? Math.abs(Math.sin(now * 7.5)) * 0.06 : 0;
      const breath = 1 + 0.025 * Math.sin(now * 2.6);
      this.body.position.y = bob;
      const exposeTarget = this.exposed ? 0.46 : 0;
      this.body.rotation.z += (exposeTarget - this.body.rotation.z) * Math.min(1, dt * 10);
      this.body.scale.set(base * this.phaseScale * punch, base * this.phaseScale * breath * punch, base * this.phaseScale * punch);
      for (let i = 1; i < this.animParts.length; i += 1) {
        this.animParts[i].rotation.z = Math.sin(now * 8 + i) * (this.moving ? 0.12 : 0.025);
      }
    } else {
      const base = this.isBoss ? 1.62 : 1.0;
      const breath = 1 + 0.04 * Math.sin(now * 3.4);
      this.body.scale.set(base * this.phaseScale * punch, base * this.phaseScale * breath * punch, base * this.phaseScale * punch);
    }

    const fx = Math.cos(this.currentYaw);
    const fz = -Math.sin(this.currentYaw);
    this.root.position.set(this.worldX + this.lunge * fx + shake, this.worldY, this.worldZ + this.lunge * fz);
    this.root.rotation.y = this.currentYaw;
    this.root.rotation.z = -1.3 * this.down;

    if (this.auraRing) {
      this.auraRing.position.y = 0.03 - this.worldY;
      this.auraRing.rotation.z = now * 1.4;
    }

    if (this.phaseAura) {
      this.phaseAura.position.y = 0.035 - this.worldY;
      this.phaseAura.rotation.z = now * 2.2;
      (this.phaseAura.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.25 * Math.sin(now * 4);
    }

    this.shadow.position.set(this.worldX + this.lunge * fx, 0.014, this.worldZ + this.lunge * fz);
    const hFactor = Math.max(0.28, 1 - this.worldY / 3.5);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.42 * hFactor;
    this.shadow.scale.set(hFactor, 1, hFactor);
  }

  dispose(): void {
    this.shadow.geometry.dispose();
    (this.shadow.material as THREE.Material).dispose();
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
  }
}
