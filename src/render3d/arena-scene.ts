/**
 * 俯视战场 3D 场景（亡灵杀手式）：斜俯视相机、暗色亡灵战场、模型同步、打击特效
 * ---------------------------------------------------------------
 * - 相机固定俯角跟随小鸡，人物在画面里偏小、看得见成片敌人；
 * - 小鸡复用 ChickModel；敌人是 UndeadModel（骷髅武士）；
 * - 表现层：刀光扫痕、旋风冲击波、命中火花、挑飞翻滚、灵魂消散、点地移动标记、震屏。
 */

import * as THREE from 'three';
import type { ArenaEvent, ArenaState, EnemyKind, EnemyState } from '../core/arena';
import { ARENA_HALF } from '../core/arena';
import { ChickModel } from './chick';
import { UndeadModel } from './undead';
import { getGlowSpriteTexture, outlineMaterial, toonMaterial } from './materials';
import { REST_POSE, type AttackPose } from './parts';
import { COMBO_STEPS, FEATHER, type AttackWeapon } from '../core/arena';

/* ------------------------------ 攻击动画 ------------------------------ */

type V3 = readonly [number, number, number];
const REST: V3 = [0, 0, 0];
const mirror = (v: V3): V3 => [-v[0], -v[1], -v[2]];
const lerp3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const easeOut = (k: number): number => 1 - (1 - k) ** 3;
const smooth = (k: number): number => k * k * (3 - 2 * k);
const clamp01 = (k: number): number => Math.max(0, Math.min(1, k));

/** 每个招式的三个关键姿态：蓄力（拉开）→ 出手（打出去）→ 收招回位。 */
interface KeyPoses {
  cocked: AttackPose;
  strike: AttackPose;
  /** 身体：拧腰（弧度，正向 = 向左甩）、下蹲（米）、前倾。 */
  cockedBody: { yaw: number; crouch: number; lean: number };
  strikeBody: { yaw: number; crouch: number; lean: number };
}

const KEY: Record<AttackWeapon | 'feather', KeyPoses> = {
  // 左翼扇：左翼抬高向外后拉，身体右拧；出手时左翼向前内方猛扇过去（翅膀瞬间放大），身体向左甩
  wingL: {
    cocked: { wingL: [-70, 75, 0], wingR: [15, -10, 0], tail: REST, wingLScale: 1.15 },
    strike: { wingL: [30, -115, 0], wingR: [-12, 18, 0], tail: [-10, 0, 0], wingLScale: 1.4 },
    cockedBody: { yaw: -0.3, crouch: 0.04, lean: -0.05 },
    strikeBody: { yaw: 0.45, crouch: 0, lean: 0.25 },
  },
  // 右翼扇：镜像
  wingR: {
    cocked: { wingL: [15, -10, 0], wingR: [-70, 75, 0], tail: REST, wingRScale: 1.15 },
    strike: { wingL: [-12, 18, 0], wingR: [30, -115, 0], tail: [-10, 0, 0], wingRScale: 1.4 },
    cockedBody: { yaw: 0.3, crouch: 0.04, lean: -0.05 },
    strikeBody: { yaw: -0.45, crouch: 0, lean: 0.25 },
  },
  // 尾横扫：下蹲压低重心，尾巴压平甩到一侧蓄力，再贴着地面扫到另一侧（角度不跨过身体），腰跟着拧
  tail: {
    cocked: { wingL: [20, 0, 0], wingR: [20, 0, 0], tail: [95, 72, 0] },
    strike: { wingL: [-15, 0, 0], wingR: [-15, 0, 0], tail: [108, -48, 0] },
    cockedBody: { yaw: -0.55, crouch: 0.16, lean: 0.12 },
    strikeBody: { yaw: 0.42, crouch: 0.05, lean: 0.2 },
  },
  // 回旋尾扫：蹲一下起跳，尾巴甩平画一整圈
  tailSpin: {
    cocked: { wingL: [30, 0, 0], wingR: [30, 0, 0], tail: [80, 55, 0] },
    strike: { wingL: [-10, 0, 0], wingR: [-10, 0, 0], tail: [100, 0, 0] },
    cockedBody: { yaw: -0.35, crouch: 0.2, lean: 0.1 },
    strikeBody: { yaw: 0, crouch: 0, lean: 0.05 },
  },
  // 羽毛弹：双翼向后一收，再向前一抖拍出去，身体先后仰再前送
  feather: {
    cocked: { wingL: [70, 45, 0], wingR: mirror([70, 45, 0] as V3), tail: [-15, 0, 0], wingLScale: 1.15, wingRScale: 1.15 },
    strike: { wingL: [-60, -70, 0], wingR: mirror([-60, -70, 0] as V3), tail: [10, 0, 0], wingLScale: 1.35, wingRScale: 1.35 },
    cockedBody: { yaw: 0, crouch: 0.02, lean: -0.2 },
    strikeBody: { yaw: 0, crouch: 0, lean: 0.3 },
  },
};

export interface RenderStats {
  fps: number;
  calls: number;
  triangles: number;
}

export interface Projected {
  x: number;
  y: number;
  visible: boolean;
}

interface EnemyView {
  model: UndeadModel;
  bar: THREE.Group;
  barFg: THREE.Sprite;
  alert: THREE.Sprite;
  flash: number;
  mats: THREE.MeshToonMaterial[];
  fading: number; // <0 正常；0~1 消散进度
}

interface Particle {
  sprite: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  g: number;
  life: number;
  maxLife: number;
  size: number;
}

interface Slash {
  group: THREE.Group;
  mats: THREE.MeshBasicMaterial[];
  life: number;
  maxLife: number;
  from: number;
  to: number;
  spin: number;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const CAMERA_DIST = 25.5;
const CAMERA_PITCH = 0.72;
/** 镜头阻尼：距离远时用短时间（收得快），距离近时用长时间（慢慢停）。 */
const CAM_SMOOTH_FAR = 0.22;
const CAM_SMOOTH_NEAR = 0.6;
const CAM_MAX_SPEED = 14;
/** 小鸡显示位置的阻尼时间：让起步 / 急停 / 突进带一点惯性。 */
const PLAYER_VIS_SMOOTH = 0.09;
/** 镜头朝移动方向前瞻（秒）。 */
const CAM_LOOKAHEAD = 0.28;

/** Unity 式 SmoothDamp：带惯性、不抖、不会过冲太多。返回 [新值, 新速度]。 */
function smoothDamp(cur: number, target: number, vel: number, smoothTime: number, maxSpeed: number, dt: number): [number, number] {
  const omega = 2 / Math.max(0.01, smoothTime);
  const x = omega * dt;
  const exp = 1 / (1 + x + (0.48 * x * x) + (0.235 * x * x * x));
  let change = cur - target;
  const maxChange = maxSpeed * smoothTime;
  change = Math.max(-maxChange, Math.min(maxChange, change));
  const temp = (vel + omega * change) * dt;
  const v = (vel - omega * temp) * exp;
  let out = target + (change + temp) * exp;
  // 过冲保护：当前在目标下方而输出已越过目标（或反之）→ 吸附到目标
  if (target - cur > 0 === out - target > 0) {
    return [target, 0];
  }
  return [out, v];
}

function easeInOutCubic(k: number): number {
  return k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
}

/** 软边界：超出 lim 的部分只跟随 25%，镜头不会突然停住。 */
function softClamp(v: number, lim: number): number {
  if (v > lim) return lim + (v - lim) * 0.25;
  if (v < -lim) return -lim + (v + lim) * 0.25;
  return v;
}

function nightBackground(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#10141f');
    g.addColorStop(0.55, '#1a2233');
    g.addColorStop(1, '#262a2a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function floorTexture(): THREE.CanvasTexture {
  const tiles = 26;
  const px = 16;
  const c = document.createElement('canvas');
  c.width = tiles * px;
  c.height = tiles * px;
  const ctx = c.getContext('2d');
  if (ctx) {
    for (let i = 0; i < tiles; i += 1) {
      for (let j = 0; j < tiles; j += 1) {
        ctx.fillStyle = (i + j) % 2 === 0 ? '#5c5e4c' : '#54563f';
        ctx.fillRect(i * px, j * px, px, px);
      }
    }
    // 随机的枯草斑与裂纹
    let seed = 3;
    const rnd = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let k = 0; k < 140; k += 1) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(90,96,60,0.35)' : 'rgba(40,38,30,0.4)';
      ctx.fillRect(rnd() * tiles * px, rnd() * tiles * px, 3 + rnd() * 10, 2 + rnd() * 4);
    }
    ctx.strokeStyle = 'rgba(20,20,16,0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= tiles; i += 1) {
      ctx.beginPath();
      ctx.moveTo(i * px, 0);
      ctx.lineTo(i * px, tiles * px);
      ctx.moveTo(0, i * px);
      ctx.lineTo(tiles * px, i * px);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function alertTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ff3b2f';
    ctx.beginPath();
    ctx.arc(32, 32, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 32, 34);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function flatRing(inner: number, outer: number, seg = 32, start = 0, length = Math.PI * 2): THREE.Mesh {
  const geo = new THREE.RingGeometry(inner, outer, seg, 1, start, length);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 3;
  return mesh;
}

function lerpPose(a: AttackPose, b: AttackPose, k: number): AttackPose {
  const sa = a.wingLScale ?? 1;
  const sb = b.wingLScale ?? 1;
  const ra = a.wingRScale ?? 1;
  const rb = b.wingRScale ?? 1;
  return {
    wingL: lerp3(a.wingL, b.wingL, k),
    wingR: lerp3(a.wingR, b.wingR, k),
    tail: lerp3(a.tail, b.tail, k),
    wingLScale: sa + (sb - sa) * k,
    wingRScale: ra + (rb - ra) * k,
  };
}

function lerpBody(a: { yaw: number; crouch: number; lean: number }, b: { yaw: number; crouch: number; lean: number }, k: number): { yaw: number; crouch: number; lean: number } {
  return { yaw: a.yaw + (b.yaw - a.yaw) * k, crouch: a.crouch + (b.crouch - a.crouch) * k, lean: a.lean + (b.lean - a.lean) * k };
}

export class ArenaScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly player: ChickModel;
  private readonly playerPivot = new THREE.Group();
  private readonly torch: THREE.PointLight;

  private readonly host: HTMLElement;
  private readonly bgTexture: THREE.CanvasTexture;
  private readonly enemyViews = new Map<number, EnemyView>();
  private readonly particles: Particle[] = [];
  private readonly slashes: Slash[] = [];
  private readonly markers: THREE.Mesh[] = [];
  private readonly shock: THREE.Mesh[] = [];
  private readonly impact: THREE.Sprite[] = [];
  private readonly moveMark: THREE.Group;
  private readonly alertTex: THREE.CanvasTexture;
  private readonly fxGroup = new THREE.Group();
  private readonly tmp = new THREE.Vector3();
  // 攻击动画的当前姿态（逐帧向目标姿态过渡）
  private poseCur: AttackPose = { wingL: [0, 0, 0], wingR: [0, 0, 0], tail: [0, 0, 0] };
  private bodyCur = { yaw: 0, crouch: 0, lean: 0 };
  private readonly twistQ = new THREE.Quaternion();
  /** 开发调试：强制显示某个招式某个阶段某个进度的姿态。 */
  debugPose: { weapon: AttackWeapon | 'feather'; phase: 'windup' | 'active' | 'recover'; k: number } | null = null;
  /** 开发调试：相机距离倍率（<1 拉近）。 */
  debugZoom = 1;
  private readonly feathers: { mesh: THREE.Mesh; glow: THREE.Sprite }[] = [];
  private readonly flipAxis = new THREE.Vector3();
  private readonly flipQ = new THREE.Quaternion();
  private readonly identityQ = new THREE.Quaternion();

  private followX = 0;
  private followZ = 0;
  private followVX = 0;
  private followVZ = 0;
  private shake = 0;
  private spin = -1;
  private readonly playerVis = { x: 0, z: 0, vx: 0, vz: 0 };
  private playerVisReady = false;
  private moveTarget: { x: number; z: number } | null = null;
  private lastFrame = performance.now();
  private fpsAvg = 60;
  private lastVisualNow = 0;

  private readonly baseRatio = Math.min(window.devicePixelRatio || 1, 2);
  private renderScale = 1;
  private resizeObserver: ResizeObserver;

  constructor(host: HTMLElement) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor('#10141f', 1);

    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    if (/swiftshader|llvmpipe|software/i.test(rendererName)) this.renderScale = 0.6;

    const canvas = this.renderer.domElement;
    canvas.className = 'webgl-canvas';
    canvas.setAttribute('aria-label', '拼装小鸡俯视战场');
    host.appendChild(canvas);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 140);
    this.bgTexture = nightBackground();
    this.scene.background = this.bgTexture;
    this.scene.fog = new THREE.Fog('#1a2130', 30, 90);

    this.buildLights();
    this.buildGround();

    this.player = new ChickModel({ variant: 'player' });
    this.playerPivot.add(this.player.root);
    this.scene.add(this.playerPivot, this.player.shadow);
    this.torch = new THREE.PointLight('#ffc27a', 2.4, 16, 1.3);
    this.torch.position.set(0, 3.2, 1.2);
    this.scene.add(this.torch);

    // 出场预警
    const markerMat = new THREE.MeshBasicMaterial({ color: 0x9b4dff, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false });
    for (let i = 0; i < 12; i += 1) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.72, 28), markerMat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.02;
      m.visible = false;
      this.markers.push(m);
      this.fxGroup.add(m);
    }
    this.alertTex = alertTexture();

    const glow = getGlowSpriteTexture();
    for (let i = 0; i < 72; i += 1) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glow, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 1 }),
      );
      sprite.visible = false;
      this.particles.push({ sprite, vx: 0, vy: 0, vz: 0, g: 1, life: 0, maxLife: 1, size: 0.3 });
      this.fxGroup.add(sprite);
    }
    // 命中「星芒」
    for (let i = 0; i < 10; i += 1) {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glow, color: 0xfff2b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }),
      );
      s.visible = false;
      s.userData.life = 0;
      this.impact.push(s);
      this.fxGroup.add(s);
    }
    // 刀光扫痕：内白外色的双层弧
    for (let i = 0; i < 8; i += 1) {
      const g = new THREE.Group();
      const inner = flatRing(0.55, 0.95, 28, -0.3, 2.3);
      const outer = flatRing(0.95, 1.5, 28, -0.3, 2.3);
      g.add(inner, outer);
      g.position.y = 0.75;
      g.visible = false;
      this.fxGroup.add(g);
      this.slashes.push({
        group: g,
        mats: [inner.material as THREE.MeshBasicMaterial, outer.material as THREE.MeshBasicMaterial],
        life: 0,
        maxLife: 1,
        from: 0.7,
        to: 1.15,
        spin: 0,
      });
    }
    // 地面冲击波
    for (let i = 0; i < 4; i += 1) {
      const m = flatRing(0.9, 1.15, 48);
      m.position.y = 0.03;
      m.visible = false;
      m.userData.life = 0;
      this.shock.push(m);
      this.fxGroup.add(m);
    }
    // 点地移动标记
    this.moveMark = new THREE.Group();
    const mm1 = flatRing(0.28, 0.36, 24);
    const mm2 = flatRing(0.5, 0.54, 24);
    (mm1.material as THREE.MeshBasicMaterial).color.set(0x7dffb0);
    (mm2.material as THREE.MeshBasicMaterial).color.set(0x7dffb0);
    this.moveMark.add(mm1, mm2);
    this.moveMark.position.y = 0.04;
    this.moveMark.visible = false;
    this.fxGroup.add(this.moveMark);
    // 羽毛弹：细长羽片 + 光晕拖尾
    const featherGeo = new THREE.ConeGeometry(0.11, 0.8, 4);
    featherGeo.scale(1, 1, 0.35);
    const featherMat = new THREE.MeshToonMaterial({ color: 0xf6fbff, emissive: 0x7fe9ff, emissiveIntensity: 0.6 });
    for (let i = 0; i < 24; i += 1) {
      const mesh = new THREE.Mesh(featherGeo, featherMat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      const fglow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glow, color: 0x9ff0ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }),
      );
      fglow.scale.set(0.6, 0.6, 1);
      fglow.visible = false;
      this.fxGroup.add(mesh, fglow);
      this.feathers.push({ mesh, glow: fglow });
    }
    this.scene.add(this.fxGroup);

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
  }

  private buildLights(): void {
    const key = new THREE.DirectionalLight('#b8c8ff', 1.6);
    key.position.set(12, 18, 14);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight('#6a80a8', 0.9);
    fill.position.set(-10, 6, -8);
    this.scene.add(fill);
    this.scene.add(new THREE.HemisphereLight('#7a8ab0', '#2a2a22', 1.3));
  }

  /** 夜色荒地 + 石板战场 + 残破石柱围栏 + 枯树 / 墓碑 / 乱石。 */
  private buildGround(): void {
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(170, 170), toonMaterial({ color: 0x3c3e2e }));
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.02;
    this.scene.add(grass);

    const size = ARENA_HALF * 2;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshToonMaterial({ map: floorTexture() }));
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    const stone = toonMaterial({ color: 0x5a5c62 });
    const stoneDark = toonMaterial({ color: 0x3e4047 });
    const pillarGeo = new THREE.BoxGeometry(0.5, 1.3, 0.5);
    const capGeo = new THREE.ConeGeometry(0.4, 0.4, 4);
    const wallGeo = new THREE.BoxGeometry(1, 0.34, 0.26);
    const posts = Math.round(size / 1.6);
    for (let side = 0; side < 4; side += 1) {
      const horizontal = side < 2;
      const sign = side % 2 === 0 ? 1 : -1;
      for (let i = 0; i <= posts; i += 1) {
        const t = -ARENA_HALF + (size * i) / posts;
        const pillar = new THREE.Mesh(pillarGeo, i % 3 === 0 ? stoneDark : stone);
        const cap = new THREE.Mesh(capGeo, stoneDark);
        cap.rotation.y = Math.PI / 4;
        cap.position.y = 0.85;
        pillar.add(cap);
        const h = i % 3 === 0 ? 1 : 0.7;
        pillar.scale.y = h;
        if (horizontal) pillar.position.set(t, 0.65 * h, sign * (ARENA_HALF + 0.3));
        else pillar.position.set(sign * (ARENA_HALF + 0.3), 0.65 * h, t);
        this.scene.add(pillar);
        if (i < posts && i % 3 !== 2) {
          const mid = t + size / posts / 2;
          const wall = new THREE.Mesh(wallGeo, stoneDark);
          wall.scale.x = size / posts;
          if (horizontal) wall.position.set(mid, 0.17, sign * (ARENA_HALF + 0.3));
          else {
            wall.rotation.y = Math.PI / 2;
            wall.position.set(sign * (ARENA_HALF + 0.3), 0.17, mid);
          }
          this.scene.add(wall);
        }
      }
    }

    let seed = 11;
    const rnd = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const bark = toonMaterial({ color: 0x3a2f28 });
    const rockMat = toonMaterial({ color: 0x51555a });
    const graveMat = toonMaterial({ color: 0x6a6c72 });
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.3, 2.4, 6);
    const branchGeo = new THREE.CylinderGeometry(0.05, 0.1, 1.4, 5);
    const rockGeo = new THREE.IcosahedronGeometry(0.55, 0);
    const graveGeo = new THREE.BoxGeometry(0.7, 1.0, 0.22);
    const graveTop = new THREE.CylinderGeometry(0.35, 0.35, 0.22, 10, 1, false, 0, Math.PI);
    for (let i = 0; i < 60; i += 1) {
      const a = rnd() * Math.PI * 2;
      const d = ARENA_HALF + 2.5 + rnd() * 16;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      const r = rnd();
      if (r < 0.4) {
        // 枯树
        const g = new THREE.Group();
        const t = new THREE.Mesh(trunkGeo, bark);
        t.position.y = 1.2;
        g.add(t);
        for (let b = 0; b < 3; b += 1) {
          const br = new THREE.Mesh(branchGeo, bark);
          br.position.set(0, 2.0 + b * 0.25, 0);
          br.rotation.set(rnd() * 1.2 - 0.6, rnd() * Math.PI * 2, 0.9);
          br.translateY(0.6);
          g.add(br);
        }
        g.scale.setScalar(0.8 + rnd() * 0.8);
        g.position.set(x, 0, z);
        this.scene.add(g);
      } else if (r < 0.72) {
        // 墓碑
        const g = new THREE.Group();
        const slab = new THREE.Mesh(graveGeo, graveMat);
        slab.position.y = 0.5;
        const top = new THREE.Mesh(graveTop, graveMat);
        top.rotation.x = Math.PI / 2;
        top.position.y = 1.0;
        g.add(slab, top);
        g.rotation.set((rnd() - 0.5) * 0.3, rnd() * Math.PI, (rnd() - 0.5) * 0.4);
        g.position.set(x, 0, z);
        this.scene.add(g);
      } else {
        const m = new THREE.Mesh(rockGeo, rockMat);
        m.scale.set(0.8 + rnd(), 0.5 + rnd() * 0.5, 0.8 + rnd());
        m.position.set(x, 0.2, z);
        m.rotation.y = rnd() * Math.PI;
        this.scene.add(m);
      }
    }
  }

  /* ------------------------------ 相机 / 视口 ------------------------------ */

  private resize(): void {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setPixelRatio(this.baseRatio * this.renderScale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 54 : 38;
    this.camera.updateProjectionMatrix();
  }

  project(world: THREE.Vector3, out: Projected): void {
    const p = world.clone().project(this.camera);
    out.x = (p.x * 0.5 + 0.5) * this.host.clientWidth;
    out.y = (-p.y * 0.5 + 0.5) * this.host.clientHeight;
    out.visible = p.z < 1;
  }

  /** 屏幕坐标 → 地面点（y=0 平面）。 */
  screenToGround(sx: number, sy: number, out: { x: number; z: number }): boolean {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const ndc = new THREE.Vector3((sx / w) * 2 - 1, -(sy / h) * 2 + 1, 0.5);
    ndc.unproject(this.camera);
    const dir = ndc.sub(this.camera.position).normalize();
    if (Math.abs(dir.y) < 1e-4) return false;
    const t = -this.camera.position.y / dir.y;
    if (t < 0) return false;
    const p = this.camera.position.clone().addScaledVector(dir, t);
    out.x = Math.max(-ARENA_HALF, Math.min(ARENA_HALF, p.x));
    out.z = Math.max(-ARENA_HALF, Math.min(ARENA_HALF, p.z));
    return true;
  }

  get stats(): RenderStats {
    const info = this.renderer.info.render;
    return { fps: this.fpsAvg, calls: info.calls, triangles: info.triangles };
  }

  addShake(amount: number): void {
    this.shake = Math.min(0.7, this.shake + amount);
  }

  setPlayerCreature(creature: Parameters<ChickModel['setCreature']>[0]): void {
    this.player.setCreature(creature);
  }

  /** 点地移动标记。 */
  setMoveTarget(t: { x: number; z: number } | null): void {
    this.moveTarget = t;
    this.moveMark.visible = t !== null;
    if (t) this.moveMark.position.set(t.x, 0.04, t.z);
  }

  /* ------------------------------ 同步 ------------------------------ */

  private makeEnemyView(kind: EnemyKind, id: number): EnemyView {
    const model = new UndeadModel(kind);
    const mats: THREE.MeshToonMaterial[] = [];
    const seen = new Map<THREE.Material, THREE.Material>();
    model.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const src = obj.material as THREE.Material;
      if (src === outlineMaterial()) return;
      let dst = seen.get(src);
      if (!dst) {
        dst = src.clone();
        seen.set(src, dst);
        if (dst instanceof THREE.MeshToonMaterial) {
          dst.emissive = new THREE.Color(0xffffff);
          dst.emissiveIntensity = 0;
          mats.push(dst);
        }
      }
      obj.material = dst;
    });
    this.scene.add(model.root, model.shadow);

    const bar = new THREE.Group();
    const bg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x140a14, transparent: true, opacity: 0.85, depthWrite: false }));
    bg.scale.set(0.9, 0.11, 1);
    const fg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xc44dff, transparent: true, depthWrite: false }));
    fg.scale.set(0.86, 0.075, 1);
    fg.center.set(0, 0.5);
    fg.position.x = -0.43;
    bar.add(bg, fg);
    bar.renderOrder = 5;
    this.scene.add(bar);

    const alert = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.alertTex, transparent: true, depthWrite: false }));
    alert.scale.set(0.5, 0.5, 1);
    alert.visible = false;
    this.scene.add(alert);

    const view: EnemyView = { model, bar, barFg: fg, alert, flash: 0, mats, fading: -1 };
    this.enemyViews.set(id, view);
    return view;
  }

  /**
   * dt 是视觉时钟增量（顿帧时为 0）；dtReal 是真实时间增量，镜头用它以免顿帧时卡住。
   */
  sync(state: ArenaState, dt: number, now: number, dtReal = dt): void {
    this.lastVisualNow = now;
    const p = state.player;

    // 小鸡：显示位置对模拟位置做极短阻尼，起步 / 急停 / 突进都带一点惯性而不是瞬移
    if (!this.playerVisReady) {
      this.playerVis.x = p.x;
      this.playerVis.z = p.z;
      this.playerVisReady = true;
    }
    [this.playerVis.x, this.playerVis.vx] = smoothDamp(this.playerVis.x, p.x, this.playerVis.vx, PLAYER_VIS_SMOOTH, 60, dt);
    [this.playerVis.z, this.playerVis.vz] = smoothDamp(this.playerVis.z, p.z, this.playerVis.vz, PLAYER_VIS_SMOOTH, 60, dt);

    let hop = 0;
    let lunge = 0;
    let lean = 0;
    // ---- 闪避动作 ----
    if (p.dodge) {
      const k = 1 - p.dodge.ticks / p.dodge.total;
      if (p.dodge.kind === 'backflip') {
        // 绕身体侧轴向后翻一整圈，带一个起跳
        const e = easeInOutCubic(k);
        this.flipAxis.set(-p.dodge.dz, 0, p.dodge.dx);
        this.flipQ.setFromAxisAngle(this.flipAxis, Math.PI * 2 * e);
        this.playerPivot.quaternion.copy(this.flipQ);
        hop = Math.sin(Math.PI * k) * 1.1;
        lean = 0;
        lunge = 0;
      } else {
        // 冲刺：低姿态前倾 + 青色残影拖尾
        this.playerPivot.quaternion.copy(this.identityQ);
        lean = 0.55;
        lunge = 0.2;
        this.burst(p.x + (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.6, p.z + (Math.random() - 0.5) * 0.4, 2, 0x7fe9ff, 0.6, 0, 0.9);
      }
    } else {
      this.playerPivot.quaternion.copy(this.identityQ);
    }
    // ---- 攻击姿态：按招式 / 阶段 / 进度取目标姿态，逐帧平滑过渡 ----
    const bodyTarget = { yaw: 0, crouch: 0, lean: p.moving ? 0.13 : 0 };
    let poseTarget: AttackPose = { wingL: [0, 0, 0], wingR: [0, 0, 0], tail: [0, 0, 0] };
    let lungeTarget = 0;
    const dbg = this.debugPose;
    const weapon: AttackWeapon | 'feather' | null = dbg
      ? dbg.weapon
      : p.combo >= 0
        ? COMBO_STEPS[p.combo].weapon
        : p.ranged > 0 || p.rangedRecover > 0
          ? 'feather'
          : null;
    if (weapon) {
      const kp = KEY[weapon];
      let phase: 'windup' | 'active' | 'recover' = 'windup';
      let k = 0;
      if (dbg) {
        phase = dbg.phase;
        k = dbg.k;
      } else if (weapon === 'feather') {
        if (p.ranged > 0) {
          phase = 'windup';
          k = 1 - p.ranged / FEATHER.windup;
        } else {
          phase = 'recover';
          k = 1 - p.rangedRecover / FEATHER.recover;
        }
      } else {
        const step = COMBO_STEPS[p.combo];
        const ph: 'windup' | 'active' | 'recover' = p.phase === 'active' || p.phase === 'recover' ? p.phase : 'windup';
        phase = ph;
        k = 1 - p.phaseTicks / Math.max(1, step[ph]);
      }
      k = clamp01(k);
      if (phase === 'windup') {
        poseTarget = lerpPose(REST_POSE, kp.cocked, easeOut(k));
        Object.assign(bodyTarget, lerpBody({ yaw: 0, crouch: 0, lean: bodyTarget.lean }, kp.cockedBody, easeOut(k)));
        lungeTarget = -0.05 * easeOut(k);
      } else if (phase === 'active') {
        poseTarget = lerpPose(kp.cocked, kp.strike, easeOut(k));
        Object.assign(bodyTarget, lerpBody(kp.cockedBody, kp.strikeBody, easeOut(k)));
        lungeTarget = 0.08 * easeOut(k) - 0.06 * (1 - k);
      } else {
        poseTarget = lerpPose(kp.strike, REST_POSE, smooth(k));
        Object.assign(bodyTarget, lerpBody(kp.strikeBody, { yaw: 0, crouch: 0, lean: bodyTarget.lean }, smooth(k)));
        lungeTarget = 0.04 * (1 - smooth(k));
      }
    }
    // 逐帧过渡：翅膀快、身体稍慢 → 动作连贯不跳
    const kw = Math.min(1, dt * 34);
    const kb = Math.min(1, dt * 20);
    this.poseCur = lerpPose(this.poseCur, poseTarget, kw);
    this.bodyCur.yaw += (bodyTarget.yaw - this.bodyCur.yaw) * kb;
    this.bodyCur.crouch += (bodyTarget.crouch - this.bodyCur.crouch) * kb;
    this.bodyCur.lean += (bodyTarget.lean - this.bodyCur.lean) * kb;
    lean = this.bodyCur.lean;
    lunge = lungeTarget;
    this.player.setAttackPose(this.poseCur);
    if (p.invuln > 8) lean = -0.28; // 刚受击后仰
    // 旋风斩：先加速后减速转一圈，并带一个小跳
    if (this.spin >= 0) {
      this.spin = Math.min(1, this.spin + dt / 0.34);
      const k = easeInOutCubic(this.spin);
      this.playerPivot.quaternion.setFromAxisAngle(UP_AXIS, k * Math.PI * 2);
      hop = Math.sin(Math.PI * this.spin) * 0.18;
      if (this.spin >= 1) {
        this.spin = -1;
        this.playerPivot.quaternion.copy(this.identityQ);
      }
    }

    // 拧腰：在朝向之上再转一个角度（闪避 / 旋风时由它们的四元数接管）
    if (!p.dodge && this.spin < 0) {
      if (Math.abs(this.bodyCur.yaw) > 1e-3) {
        this.twistQ.setFromAxisAngle(UP_AXIS, this.bodyCur.yaw);
        this.playerPivot.quaternion.copy(this.twistQ);
      } else {
        this.playerPivot.quaternion.copy(this.identityQ);
      }
    }
    this.playerPivot.position.y = -this.bodyCur.crouch;
    this.playerPivot.scale.set(1 + this.bodyCur.crouch * 0.6, 1 - this.bodyCur.crouch * 1.2, 1 + this.bodyCur.crouch * 0.6);

    this.player.setWorld(this.playerVis.x, hop, this.playerVis.z);
    this.player.setHeading(p.fx, p.fz);
    this.player.setMoving(p.moving);
    this.player.setLunge(lunge);
    this.player.setLean(lean);
    this.player.root.visible = !(p.invuln > 0 && Math.floor(now * 18) % 2 === 0);
    this.player.update(dt, now, true);
    this.torch.position.set(p.x, 3.4, p.z + 1.2);
    this.syncFeathers(state);

    // 敌人
    const seen = new Set<number>();
    for (const e of state.enemies) {
      seen.add(e.id);
      const v = this.enemyViews.get(e.id) ?? this.makeEnemyView(e.kind, e.id);
      if (v.fading >= 0) v.fading = -1;
      this.syncEnemy(v, e, dt, now);
    }
    for (const [id, v] of this.enemyViews) if (!seen.has(id) && v.fading < 0) v.fading = 0.0001;

    // 出场预警
    let mi = 0;
    for (const sp of state.pending) {
      const wait = sp.at - state.tick;
      if (wait > 18 || mi >= this.markers.length) continue;
      const m = this.markers[mi];
      mi += 1;
      m.visible = true;
      m.position.set(sp.x, 0.02, sp.z);
      const k = 1 - wait / 18;
      m.scale.setScalar(1.7 - 1.0 * k);
      m.rotation.z = now * 2.5;
    }
    for (; mi < this.markers.length; mi += 1) this.markers[mi].visible = false;

    // 移动标记脉动
    if (this.moveMark.visible) {
      const k = (now * 1.6) % 1;
      this.moveMark.children[1].scale.setScalar(0.8 + k * 1.1);
      ((this.moveMark.children[1] as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 1 - k;
      ((this.moveMark.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.9;
    }

    // 相机：阻尼跟随 + 朝移动方向前瞻 + 软边界；距离越远收得越快
    const lim = ARENA_HALF * 0.5;
    const tx = softClamp(this.playerVis.x + Math.max(-1.8, Math.min(1.8, p.dx * CAM_LOOKAHEAD)), lim);
    const tz = softClamp(this.playerVis.z + Math.max(-1.8, Math.min(1.8, p.dz * CAM_LOOKAHEAD)), lim);
    const dist = Math.hypot(tx - this.followX, tz - this.followZ);
    const smoothTime = Math.max(CAM_SMOOTH_FAR, Math.min(CAM_SMOOTH_NEAR, 0.28 + dist * 0.09));
    [this.followX, this.followVX] = smoothDamp(this.followX, tx, this.followVX, smoothTime, CAM_MAX_SPEED, dtReal);
    [this.followZ, this.followVZ] = smoothDamp(this.followZ, tz, this.followVZ, smoothTime, CAM_MAX_SPEED, dtReal);

    this.updateFx(dt);
  }

  private syncEnemy(v: EnemyView, e: EnemyState, dt: number, now: number): void {
    const m = v.model;
    let y = e.y;
    if (e.state === 'spawn') {
      const k = 1 - e.stateTicks / 20;
      y = -1.5 * (1 - k);
    }
    m.setWorld(e.x, y, e.z);
    m.setHeading(e.fx, e.fz);
    m.setMoving(e.moving);
    m.setLunge(e.state === 'strike' ? 0.34 : 0);
    m.setAirborne(e.y > 0.05);
    m.update(dt, now);

    if (v.flash > 0) {
      v.flash = Math.max(0, v.flash - dt * 10);
      for (const mat of v.mats) mat.emissiveIntensity = v.flash * 1.2;
    }

    m.getHeadWorld(this.tmp);
    v.bar.visible = e.state !== 'spawn' && e.hp < e.maxHp && e.hp > 0;
    v.bar.position.set(e.x, this.tmp.y + 0.35, e.z);
    v.barFg.scale.x = 0.86 * Math.max(0, e.hp / e.maxHp);
    v.alert.visible = e.state === 'windup';
    if (v.alert.visible) {
      const pulse = 1 + 0.15 * Math.sin(now * 30);
      v.alert.scale.set(0.5 * pulse, 0.5 * pulse, 1);
      v.alert.position.set(e.x, this.tmp.y + 0.7, e.z);
    }
  }

  /* ------------------------------ 事件 → 表现 ------------------------------ */

  /** 返回建议的顿帧秒数。 */
  onEvent(ev: ArenaEvent): number {
    switch (ev.type) {
      case 'combo': {
        if (ev.weapon === 'tailSpin') {
          this.spin = 0;
          this.spawnShock(ev.x, ev.z);
          this.burst(ev.x, 0.1, ev.z, 12, 0x9a8a6a, 6, 0.6, 2.2);
        } else {
          this.spawnSlash(ev.x, ev.z, ev.fx, ev.fz, ev.weapon);
        }
        return 0;
      }
      case 'feather': {
        // 从两翼尖拍出：翼侧火花
        const lx = -ev.dz * 0.9;
        const lz = ev.dx * 0.9;
        this.burst(ev.x + lx, 1.3, ev.z + lz, 4, 0xdff6ff, 3, 0.6, 0.4);
        this.burst(ev.x - lx, 1.3, ev.z - lz, 4, 0xdff6ff, 3, 0.6, 0.4);
        this.addShake(0.06);
        return 0.02;
      }
      case 'featherHit': {
        const v = this.enemyViews.get(ev.targetId);
        if (v) {
          v.flash = 0.7;
          v.model.hit(this.lastVisualNow);
        }
        this.spawnImpact(ev.x, 1.0, ev.z, 0.6);
        this.burst(ev.x, 1.0, ev.z, 4, 0xcdf3ff, 3, 1, 0.3);
        return 0.015;
      }
      case 'hit': {
        const v = this.enemyViews.get(ev.targetId);
        if (v) {
          v.flash = 1;
          v.model.hit(this.lastVisualNow);
        }
        this.spawnImpact(ev.x, ev.y ?? 0.9, ev.z, ev.heavy ? 1.5 : 0.9);
        this.burst(ev.x, 0.9, ev.z, ev.heavy ? 14 : 6, ev.heavy ? 0xffd36b : 0xfff7d6, ev.heavy ? 7 : 4.5, 1, 0.4);
        this.addShake(ev.heavy ? 0.34 : 0.1);
        return ev.heavy ? 0.075 : 0.035;
      }
      case 'kill': {
        this.burst(ev.x, 0.9, ev.z, 16, 0x7fe9ff, 2.2, -0.6, 0.75);
        this.burst(ev.x, 0.6, ev.z, 8, 0xe6dcc2, 4, 1, 0.5);
        const v = this.enemyViews.get(ev.targetId);
        if (v) v.fading = 0.0001;
        this.addShake(0.18);
        return 0.06;
      }
      case 'dodge': {
        this.burst(ev.x, 0.15, ev.z, ev.kind === 'dash' ? 10 : 6, 0xb9a98a, 3.5, 0.8, 0.5);
        this.addShake(ev.kind === 'dash' ? 0.16 : 0.1);
        return ev.kind === 'dash' ? 0.03 : 0.04;
      }
      case 'hurt': {
        this.burst(ev.x, 0.9, ev.z, 10, 0xff4a3a, 4.5, 1, 0.5);
        this.spawnImpact(ev.x, 0.9, ev.z, 1.2);
        this.addShake(0.45);
        return 0.085;
      }
      default:
        return 0;
    }
  }

  private spawnSlash(x: number, z: number, fx: number, fz: number, weapon: AttackWeapon): void {
    const s = this.slashes.find((k) => k.life <= 0) ?? this.slashes[0];
    const yaw = Math.atan2(-fz, fx);
    const g = s.group;
    // 朝向的右手边
    const sx = -fz;
    const sz = fx;
    let off = 0;
    let h = 0.75;
    let color = 0xffffff;
    let spinDir = 9;
    switch (weapon) {
      case 'wingL':
        off = -0.55;
        h = 1.25;
        color = 0xbfe8ff;
        spinDir = -9;
        break;
      case 'wingR':
        off = 0.55;
        h = 1.25;
        color = 0xbfe8ff;
        spinDir = 9;
        break;
      case 'tail':
        off = 0;
        h = 0.45;
        color = 0xffc24a;
        spinDir = -12;
        break;
    }
    g.position.set(x + sx * off, h, z + sz * off);
    g.rotation.set(Math.PI / 2, 0, -yaw - spinDir * 0.07);
    s.spin = spinDir;
    s.mats[0].color.set(0xffffff);
    s.mats[1].color.set(color);
    s.life = weapon === 'tail' ? 0.22 : 0.16;
    s.maxLife = s.life;
    s.to = weapon === 'tail' ? 1.6 : 1.15;
    g.scale.setScalar(weapon === 'tail' ? 1.25 : 0.9);
    g.visible = true;
  }

  /** 羽毛弹同步到网格池。 */
  private syncFeathers(state: ArenaState): void {
    let i = 0;
    for (const f of state.feathers) {
      if (i >= this.feathers.length) break;
      const v = this.feathers[i];
      i += 1;
      const wob = 1.0 + Math.sin(state.tick * 1.7 + f.id) * 0.06;
      v.mesh.position.set(f.x, wob, f.z);
      v.mesh.rotation.set(0, Math.atan2(-f.dz, f.dx), -Math.PI / 2);
      v.mesh.rotateX(state.tick * 0.9);
      v.mesh.visible = true;
      v.glow.position.set(f.x - f.dx * 0.3, wob, f.z - f.dz * 0.3);
      v.glow.visible = true;
    }
    for (; i < this.feathers.length; i += 1) {
      this.feathers[i].mesh.visible = false;
      this.feathers[i].glow.visible = false;
    }
  }

  private spawnShock(x: number, z: number): void {
    const m = this.shock.find((k) => k.userData.life <= 0) ?? this.shock[0];
    m.position.set(x, 0.03, z);
    m.scale.setScalar(0.4);
    m.userData.life = 0.4;
    (m.material as THREE.MeshBasicMaterial).color.set(0x9fd8ff);
    m.visible = true;
  }

  private spawnImpact(x: number, y: number, z: number, size: number): void {
    const s = this.impact.find((k) => k.userData.life <= 0) ?? this.impact[0];
    s.position.set(x, y, z);
    s.scale.set(0.2, 0.2, 1);
    s.userData.life = 0.14;
    s.userData.size = size;
    s.visible = true;
  }

  private burst(x: number, y: number, z: number, n: number, color: number, speed: number, g: number, size: number): void {
    let left = n;
    for (const pt of this.particles) {
      if (pt.life > 0 || left <= 0) continue;
      left -= 1;
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      pt.vx = Math.cos(a) * v;
      pt.vz = Math.sin(a) * v;
      pt.vy = Math.abs(Math.random()) * speed * 0.8 + 1.2;
      pt.g = g;
      pt.life = 0.3 + Math.random() * 0.35;
      pt.maxLife = pt.life;
      pt.size = size * (0.5 + Math.random() * 0.6);
      pt.sprite.position.set(x, y, z);
      pt.sprite.material.color.set(color);
      pt.sprite.visible = true;
    }
  }

  private updateFx(dt: number): void {
    for (const pt of this.particles) {
      if (pt.life <= 0) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.sprite.visible = false;
        continue;
      }
      pt.vy -= 9 * pt.g * dt;
      pt.sprite.position.x += pt.vx * dt;
      pt.sprite.position.y += pt.vy * dt;
      pt.sprite.position.z += pt.vz * dt;
      if (pt.sprite.position.y < 0.05) {
        pt.sprite.position.y = 0.05;
        pt.vy *= -0.35;
        pt.vx *= 0.6;
        pt.vz *= 0.6;
      }
      const k = pt.life / pt.maxLife;
      pt.sprite.scale.setScalar(pt.size * (0.4 + k));
      pt.sprite.material.opacity = Math.min(1, k * 1.6);
    }
    for (const s of this.slashes) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.group.visible = false;
        continue;
      }
      const k = 1 - s.life / s.maxLife;
      s.group.scale.setScalar(s.from + (s.to - s.from) * k);
      s.group.rotation.z += s.spin * dt;
      s.mats[0].opacity = 1 - k;
      s.mats[1].opacity = 0.85 * (1 - k);
    }
    for (const m of this.shock) {
      const life = m.userData.life as number;
      if (life <= 0) continue;
      m.userData.life = life - dt;
      if (m.userData.life <= 0) {
        m.visible = false;
        continue;
      }
      const k = 1 - m.userData.life / 0.4;
      m.scale.setScalar(0.4 + k * 5.5);
      (m.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
    }
    for (const s of this.impact as THREE.Sprite[]) {
      const life = s.userData.life as number;
      if (life <= 0) continue;
      s.userData.life = life - dt;
      if (s.userData.life <= 0) {
        s.visible = false;
        continue;
      }
      const k = 1 - s.userData.life / 0.14;
      const sz = (s.userData.size as number) * (0.3 + k * 1.2);
      s.scale.set(sz, sz, 1);
      (s as THREE.Sprite).material.opacity = 1 - k;
    }
    // 死亡消散：下沉 + 缩小 + 透明
    for (const [id, v] of this.enemyViews) {
      if (v.fading < 0) continue;
      v.fading += dt;
      const k = Math.min(1, v.fading / 0.4);
      v.model.setWorld(v.model.root.position.x, -0.9 * k, v.model.root.position.z);
      v.model.root.scale.setScalar(1 - 0.6 * k);
      for (const mat of v.mats) {
        mat.transparent = true;
        mat.opacity = 1 - k;
      }
      v.bar.visible = false;
      v.alert.visible = false;
      if (k >= 1) {
        this.scene.remove(v.model.root, v.model.shadow, v.bar, v.alert);
        v.model.dispose();
        this.enemyViews.delete(id);
      }
    }
  }

  /* ------------------------------ 渲染 ------------------------------ */

  render(now: number): void {
    const dtReal = Math.min(0.1, Math.max(0.001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.fpsAvg += (1 / dtReal - this.fpsAvg) * 0.08;

    const sh = this.shake;
    this.shake = Math.max(0, this.shake - dtReal * 1.8);
    const sx = sh > 0 ? Math.sin(now * 0.09) * sh * 0.3 : 0;
    const sz = sh > 0 ? Math.cos(now * 0.11) * sh * 0.3 : 0;

    const dist = CAMERA_DIST * this.debugZoom;
    const h = Math.sin(CAMERA_PITCH) * dist;
    const d = Math.cos(CAMERA_PITCH) * dist;
    this.camera.position.set(this.followX + sx, h, this.followZ + d + sz);
    this.camera.lookAt(this.followX + sx, 0.4, this.followZ + sz);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    for (const v of this.enemyViews.values()) {
      v.model.dispose();
      v.bar.traverse((o) => {
        if (o instanceof THREE.Sprite) o.material.dispose();
      });
      v.alert.material.dispose();
    }
    this.enemyViews.clear();
    this.player.dispose();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        const m = obj.material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else m.dispose();
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      }
    });
    this.bgTexture.dispose();
    this.alertTex.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
