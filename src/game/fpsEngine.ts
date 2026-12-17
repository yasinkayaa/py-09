import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GameHudState, StoryLevel } from '../types/game';
import { soundEngine } from './soundEngine';

interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface CoverNode {
  x: number;
  z: number;
  radius: number;
  height: number;
}

type DroneAiState = 'flank' | 'cover' | 'peek';

interface DroneActor {
  id: number;
  group: THREE.Group;
  rotorRing: THREE.Mesh;
  eyeMesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
  hp: number;
  maxHp: number;
  homePos: THREE.Vector3;
  orbitRadius: number;
  orbitAngle: number;
  preferredDist: number;
  strafeDir: 1 | -1;
  aiState: DroneAiState;
  stateTimer: number;
  coverCooldown: number;
  coverTarget: THREE.Vector3;
  peekTarget: THREE.Vector3;
  speed: number;
  attackCooldown: number;
  hitFlash: number;
  alive: boolean;
}

interface TerminalActor {
  taskIndex: number;
  taskId: string;
  group: THREE.Group;
  screenMesh: THREE.Mesh;
  beaconMat: THREE.MeshStandardMaterial;
  position: THREE.Vector3;
  solved: boolean;
}

interface LaserBeam {
  mesh: THREE.Mesh;
  life: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

export interface FpsEngineCallbacks {
  onHudUpdate: (hud: GameHudState) => void;
  onOpenTerminal: (taskIndex: number) => void;
  onLevelComplete: (stats: {
    levelIndex: number;
    score: number;
    dronesDefeatedInLevel: number;
    shotsFired: number;
    shotsHit: number;
  }) => void;
  onPlayerDefeated: () => void;
}

// Reusable math scratch objects (Zero GC inside animation loop)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _toPlayer = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _beamMid = new THREE.Vector3();
const _beamUp = new THREE.Vector3(0, 1, 0);
const _beamQuat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createFloorTexture(accentHex: number, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#151a24';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle brushed metal micro-lines
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < 512; y += 4) {
    ctx.fillRect(0, y, 512, 1);
  }

  // Industrial deck panel seams
  ctx.strokeStyle = '#0b0e15';
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 248, 248);
  ctx.strokeRect(260, 4, 248, 248);
  ctx.strokeRect(4, 260, 248, 248);
  ctx.strokeRect(260, 260, 248, 248);

  // Inner metallic rivet corners
  ctx.fillStyle = '#2b3648';
  const corners = [20, 236, 276, 492];
  for (const cx of corners) {
    for (const cy of corners) {
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle accent guide line
  const hexStr = `#${accentHex.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = hexStr;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(0, 253, 512, 6);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 14);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1b2230';
  ctx.fillRect(0, 0, 512, 512);

  // Horizontal bulkhead ribs
  ctx.fillStyle = '#121722';
  ctx.fillRect(0, 0, 512, 70);
  ctx.fillRect(0, 442, 512, 70);

  ctx.strokeStyle = '#2a354a';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 90, 212, 330);
  ctx.strokeRect(276, 90, 212, 330);

  // Warning chevron strip near bottom
  ctx.fillStyle = '#f59e0b';
  ctx.globalAlpha = 0.35;
  ctx.fillRect(0, 434, 512, 8);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createTerminalScreenTexture(label: string, topic: string, solved: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = solved ? '#062018' : '#071826';
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = solved ? '#10b981' : '#06b6d4';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 300);

  ctx.fillStyle = solved ? '#34d399' : '#22d3ee';
  ctx.font = 'bold 28px monospace';
  ctx.fillText(solved ? 'ERISIM ONAYLANDI' : 'PYTHON TERMINALI', 36, 68);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 22px sans-serif';
  ctx.fillText(label.slice(0, 32), 36, 124);

  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 26px monospace';
  ctx.fillText(`>>> ${topic}`, 36, 186);

  ctx.fillStyle = solved ? '#6ee7b7' : '#94a3b8';
  ctx.font = '20px monospace';
  ctx.fillText(solved ? '[KOD DOGRULANDI]' : '[E] TUSU ILE KODLA', 36, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class FpsEngine {
  private container: HTMLElement;
  private callbacks: FpsEngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envTex: THREE.Texture;
  private raycaster = new THREE.Raycaster();

  private levelGroup = new THREE.Group();
  private weaponGroup = new THREE.Group();
  private muzzleLight = new THREE.PointLight(0x22d3ee, 0, 6);
  private level: StoryLevel | null = null;
  private levelIndex = 0;

  private colliders: BoxCollider[] = [];
  private coverNodes: CoverNode[] = [];
  private coverMeshes: THREE.Object3D[] = [];
  private drones: DroneActor[] = [];
  private terminals: TerminalActor[] = [];
  private beams: LaserBeam[] = [];
  private sparks: SparkParticle[] = [];

  private doorLeft: THREE.Mesh | null = null;
  private doorRight: THREE.Mesh | null = null;
  private doorLasers: THREE.Mesh[] = [];
  private doorStatusMat: THREE.MeshStandardMaterial | null = null;
  private coreCrystal: THREE.Mesh | null = null;

  private keys = new Set<string>();
  private yaw = 0;
  private pitch = 0;
  private pointerLocked = false;
  private rightMouseDown = false;
  private paused = true;
  private active = false;

  // Gameplay stats
  private health = 100;
  private maxHealth = 100;
  private ammo = 30;
  private maxAmmo = 30;
  private reloading = false;
  private reloadTimer = 0;
  private fireCooldown = 0;
  private weaponRecoil = 0;
  private walkBob = 0;
  private score = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private dronesDefeatedInLevel = 0;
  private solvedTaskIds = new Set<string>();
  private doorUnlocked = false;
  private doorOpenProgress = 0;
  private hitMarkerTimer = 0;
  private damageFlashTimer = 0;
  private statusMessage: string | null = null;
  private statusTimer = 0;
  private hintsUsedInLevel = 0;
  private elapsedSec = 0;
  private levelCompletedTriggered = false;

  private frameId = 0;
  private lastTime = 0;
  private hudSyncAccum = 0;
  private disposed = false;

  // Arena dimensions
  private readonly halfW = 11.5;
  private readonly halfL = 17.5;
  private readonly eyeHeight = 1.65;

  constructor(container: HTMLElement, callbacks: FpsEngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090d14);
    this.scene.fog = new THREE.FogExp2(0x090d14, 0.024);

    this.camera = new THREE.PerspectiveCamera(
      72,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.1,
      90,
    );
    this.scene.add(this.camera);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    pmremGenerator.dispose();

    this.setupLighting();
    this.buildFirstPersonBlaster();
    this.scene.add(this.levelGroup);

    this.bindEvents();
    this.lastTime = performance.now();
    this.tick();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0x9ec5fe, 0x161c2a, 0.9);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffdfb0, 1.45);
    keyLight.position.set(8, 15, 10);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -18;
      keyLight.shadow.camera.right = 18;
      keyLight.shadow.camera.top = 22;
      keyLight.shadow.camera.bottom = -22;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rimLight.position.set(-10, 8, -14);
    this.scene.add(rimLight);
  }

  private buildFirstPersonBlaster(): void {
    const gunMatDark = new THREE.MeshStandardMaterial({
      color: 0x1e2533,
      roughness: 0.35,
      metalness: 0.78,
    });
    const gunMatSteel = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.22,
      metalness: 0.92,
    });
    const gunMatGrip = new THREE.MeshStandardMaterial({
      color: 0x0f131b,
      roughness: 0.85,
      metalness: 0.12,
    });
    const energyMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.3,
    });

    // 1. Main receiver body
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.44), gunMatDark);
    this.weaponGroup.add(body);

    // 2. Top steel barrel shroud
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.055, 0.48), gunMatSteel);
    shroud.position.set(0, 0.065, -0.08);
    this.weaponGroup.add(shroud);

    // 3. Twin glowing plasma rails
    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.36), energyMat);
    railL.position.set(-0.048, 0.045, -0.11);
    const railR = railL.clone();
    railR.position.x = 0.048;
    this.weaponGroup.add(railL, railR);

    // 4. Cylindrical emitter barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.24, 12), gunMatSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.32);
    this.weaponGroup.add(barrel);

    // 5. Holographic sight arch + glowing dot
    const sightFrame = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.042, 0.06), gunMatDark);
    sightFrame.position.set(0, 0.11, 0.05);
    const sightDot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 8), energyMat);
    sightDot.position.set(0, 0.115, 0.03);
    this.weaponGroup.add(sightFrame, sightDot);

    // 6. Angled ergonomic grip
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.14, 0.085), gunMatGrip);
    grip.position.set(0, -0.1, 0.12);
    grip.rotation.x = 0.28;
    this.weaponGroup.add(grip);

    // 7. Energy cell canister
    const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.11, 10), energyMat);
    cell.position.set(0, -0.07, -0.04);
    this.weaponGroup.add(cell);

    this.muzzleLight.position.set(0, 0.03, -0.48);
    this.weaponGroup.add(this.muzzleLight);

    this.weaponGroup.position.set(0.28, -0.25, -0.45);
    this.camera.add(this.weaponGroup);
  }

  private createDroneMesh(accentHex: number): {
    group: THREE.Group;
    rotorRing: THREE.Mesh;
    eyeMesh: THREE.Mesh;
    hitMesh: THREE.Mesh;
  } {
    const group = new THREE.Group();

    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x222a38,
      roughness: 0.32,
      metalness: 0.82,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.2,
      metalness: 0.9,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 2.5,
      roughness: 0.1,
      metalness: 0.2,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 1.5,
      roughness: 0.25,
      metalness: 0.4,
    });

    // 1. Armored core body (octagonal)
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 1), hullMat);
    core.scale.set(1.15, 0.8, 1.05);
    core.castShadow = !this.isSoftwareGl;
    group.add(core);

    // 2. Top armored carapace plate
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.56, 0.22, 8), trimMat);
    cap.position.y = 0.36;
    group.add(cap);

    // 3. Glowing crimson optical visor eye
    const eyeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), eyeMat);
    eyeMesh.position.set(0, 0.02, 0.48);
    group.add(eyeMesh);

    // 4. Visor brow guard
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.22), trimMat);
    brow.position.set(0, 0.2, 0.44);
    group.add(brow);

    // 5 & 6. Twin lateral thruster pods
    const podL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.58, 10), hullMat);
    podL.rotation.x = Math.PI / 2;
    podL.position.set(-0.76, 0, -0.05);
    const podR = podL.clone();
    podR.position.x = 0.76;
    group.add(podL, podR);

    // 7. Stabilizer rotor ring
    const rotorRing = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.04, 8, 24), glowMat);
    rotorRing.rotation.x = Math.PI / 2;
    rotorRing.position.y = 0.28;
    group.add(rotorRing);

    // 8. Lower weapon emitter barrel
    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.35, 8), trimMat);
    emitter.position.set(0, -0.42, 0.16);
    emitter.rotation.x = Math.PI / 3;
    group.add(emitter);

    // Invisible simplified hitbox proxy for crisp, generous raycasting
    const hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 8, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    group.add(hitMesh);

    return { group, rotorRing, eyeMesh, hitMesh };
  }

  private createTerminalMesh(
    label: string,
    topic: string,
    solved: boolean,
  ): {
    group: THREE.Group;
    screenMesh: THREE.Mesh;
    beaconMat: THREE.MeshStandardMaterial;
  } {
    const group = new THREE.Group();

    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x1e2636,
      roughness: 0.48,
      metalness: 0.75,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.22,
      metalness: 0.9,
    });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: solved ? 0x10b981 : 0x06b6d4,
      emissive: solved ? 0x10b981 : 0x06b6d4,
      emissiveIntensity: 1.9,
      roughness: 0.2,
      metalness: 0.3,
    });

    // 1. Grounded plinth base (flush on y = 0)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.18, 1.1), baseMat);
    plinth.position.y = 0.09;
    plinth.receiveShadow = !this.isSoftwareGl;
    group.add(plinth);

    // 2. Pedestal column
    const column = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.05, 0.65), baseMat);
    column.position.y = 0.7;
    column.castShadow = !this.isSoftwareGl;
    group.add(column);

    // 3. Angled keyboard console deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.12, 0.56), steelMat);
    deck.position.set(0, 1.24, 0.22);
    deck.rotation.x = 0.32;
    group.add(deck);

    // 4. Holographic display hood
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.96, 0.16), steelMat);
    hood.position.set(0, 1.78, -0.06);
    group.add(hood);

    // 5. Screen canvas surface
    const screenTex = createTerminalScreenTexture(label, topic, solved);
    const screenMat = new THREE.MeshBasicMaterial({ map: screenTex });
    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.8), screenMat);
    screenMesh.position.set(0, 1.78, 0.03);
    group.add(screenMesh);

    // 6. Top status beacon bar
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.09, 0.12), beaconMat);
    beacon.position.set(0, 2.32, -0.06);
    group.add(beacon);

    return { group, screenMesh, beaconMat };
  }

  public loadLevel(
    level: StoryLevel,
    levelIndex: number,
    carryScore: number,
    resetAll = false,
  ): void {
    this.clearLevelObjects();

    this.level = level;
    this.levelIndex = levelIndex;
    this.score = carryScore;
    this.health = this.maxHealth;
    this.ammo = this.maxAmmo;
    this.reloading = false;
    this.dronesDefeatedInLevel = 0;
    this.solvedTaskIds.clear();
    this.doorUnlocked = false;
    this.doorOpenProgress = 0;
    this.hintsUsedInLevel = 0;
    this.levelCompletedTriggered = false;
    if (resetAll) {
      this.shotsFired = 0;
      this.shotsHit = 0;
      this.elapsedSec = 0;
    }

    // Spawn player at south end facing north (-Z)
    this.camera.position.set(0, this.eyeHeight, this.halfL - 3.2);
    this.yaw = 0;
    this.pitch = 0;
    this.camera.quaternion.setFromEuler(_euler.set(0, 0, 0, 'YXZ'));

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const floorTex = createFloorTexture(level.accentHex, maxAniso);
    const wallTex = createWallTexture(maxAniso);

    // Floor
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.45,
      metalness: 0.55,
    });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(this.halfW * 2, this.halfL * 2),
      floorMat,
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = !this.isSoftwareGl;
    this.levelGroup.add(floor);

    // Ceiling
    const ceilMat = new THREE.MeshStandardMaterial({
      color: 0x0e131d,
      roughness: 0.78,
      metalness: 0.35,
    });
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(this.halfW * 2, this.halfL * 2),
      ceilMat,
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = 6.2;
    this.levelGroup.add(ceiling);

    // Perimeter Bulkhead Walls
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.52,
      metalness: 0.6,
    });
    const wallH = 6.2;
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, wallH, this.halfL * 2), wallMat);
    leftWall.position.set(-this.halfW - 0.3, wallH / 2, 0);
    const rightWall = leftWall.clone();
    rightWall.position.x = this.halfW + 0.3;
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(this.halfW * 2 + 1.2, wallH, 0.6), wallMat);
    southWall.position.set(0, wallH / 2, this.halfL + 0.3);
    const northWallL = new THREE.Mesh(new THREE.BoxGeometry(this.halfW - 2.4, wallH, 0.6), wallMat);
    northWallL.position.set(-(this.halfW + 2.4) / 2, wallH / 2, -this.halfL - 0.3);
    const northWallR = northWallL.clone();
    northWallR.position.x = (this.halfW + 2.4) / 2;
    const northHeader = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.0, 0.7), wallMat);
    northHeader.position.set(0, wallH - 1.0, -this.halfL - 0.3);

    this.levelGroup.add(leftWall, rightWall, southWall, northWallL, northWallR, northHeader);

    // Architectural overhead ribs & warm amber light strips
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0x161d2b,
      roughness: 0.4,
      metalness: 0.8,
    });
    const stripMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    for (let z = -12; z <= 12; z += 6) {
      const beamTop = new THREE.Mesh(new THREE.BoxGeometry(this.halfW * 2, 0.38, 0.55), ribMat);
      beamTop.position.set(0, wallH - 0.2, z);
      const colL = new THREE.Mesh(new THREE.BoxGeometry(0.55, wallH, 0.55), ribMat);
      colL.position.set(-this.halfW + 0.25, wallH / 2, z);
      const colR = colL.clone();
      colR.position.x = this.halfW - 0.25;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.08, 0.16), stripMat);
      strip.position.set(0, wallH - 0.42, z);
      this.levelGroup.add(beamTop, colL, colR, strip);
    }

    // Tactical cover crates & pillars (with collision boxes)
    const crateMat = new THREE.MeshStandardMaterial({
      color: 0x263144,
      roughness: 0.55,
      metalness: 0.65,
    });
    const crateTopMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.3,
      metalness: 0.85,
    });

    const coverPositions: Array<[number, number, number, number, number]> = [
      [-5.2, 6.0, 2.4, 1.5, 1.8],
      [5.2, 6.0, 2.4, 1.5, 1.8],
      [-4.8, -4.0, 2.2, 1.7, 2.2],
      [4.8, -4.0, 2.2, 1.7, 2.2],
    ];

    for (const [cx, cz, w, h, d] of coverPositions) {
      const crateGroup = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), crateMat);
      base.position.y = h / 2;
      base.castShadow = !this.isSoftwareGl;
      base.receiveShadow = !this.isSoftwareGl;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.14, d + 0.12), crateTopMat);
      cap.position.y = h + 0.07;
      crateGroup.add(base, cap);
      crateGroup.position.set(cx, 0, cz);
      this.levelGroup.add(crateGroup);
      this.coverMeshes.push(base, cap);

      this.coverNodes.push({
        x: cx,
        z: cz,
        radius: Math.max(w, d) * 0.65,
        height: h,
      });

      this.colliders.push({
        minX: cx - w / 2 - 0.55,
        maxX: cx + w / 2 + 0.55,
        minZ: cz - d / 2 - 0.55,
        maxZ: cz + d / 2 + 0.55,
      });
    }

    // Central sector focal centerpiece (energy reactor / data pillar)
    const centerPillar = new THREE.Group();
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.7, 0.6, 8), ribMat);
    ped.position.y = 0.3;
    const crystalMat = new THREE.MeshStandardMaterial({
      color: level.accentHex,
      emissive: level.accentHex,
      emissiveIntensity: 1.6,
      roughness: 0.15,
      metalness: 0.5,
    });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), crystalMat);
    crystal.position.y = 2.1;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.06, 8, 24), crateTopMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 2.1;
    centerPillar.add(ped, crystal, ring);
    centerPillar.position.set(0, 0, 0.5);
    this.levelGroup.add(centerPillar);
    this.coreCrystal = crystal;
    this.coverMeshes.push(ped, crystal);

    this.coverNodes.push({
      x: 0,
      z: 0.5,
      radius: 1.75,
      height: 2.3,
    });

    this.colliders.push({
      minX: -1.9,
      maxX: 1.9,
      minZ: -1.4,
      maxZ: 2.4,
    });

    // Exit Blast Door at North wall (z = -halfL)
    const doorMat = new THREE.MeshStandardMaterial({
      color: 0x2a3447,
      roughness: 0.35,
      metalness: 0.85,
    });
    this.doorLeft = new THREE.Mesh(new THREE.BoxGeometry(2.5, 4.2, 0.35), doorMat);
    this.doorLeft.position.set(-1.25, 2.1, -this.halfL);
    this.doorRight = new THREE.Mesh(new THREE.BoxGeometry(2.5, 4.2, 0.35), doorMat);
    this.doorRight.position.set(1.25, 2.1, -this.halfL);
    this.levelGroup.add(this.doorLeft, this.doorRight);

    this.doorStatusMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 2.0,
      roughness: 0.2,
    });
    const doorBeacon = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.18, 0.25), this.doorStatusMat);
    doorBeacon.position.set(0, 4.35, -this.halfL + 0.28);
    this.levelGroup.add(doorBeacon);

    this.doorLasers = [];
    for (let y = 0.9; y <= 3.3; y += 0.8) {
      const laser = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 4.8, 8),
        this.doorStatusMat,
      );
      laser.rotation.z = Math.PI / 2;
      laser.position.set(0, y, -this.halfL + 0.32);
      this.levelGroup.add(laser);
      this.doorLasers.push(laser);
    }

    // Two Interactive Python Hacking Terminals (Left & Right flanks)
    const termPositions: Array<{ x: number; z: number; rotY: number }> = [
      { x: -8.6, z: -8.5, rotY: Math.PI * 0.25 },
      { x: 8.6, z: -8.5, rotY: -Math.PI * 0.25 },
    ];

    level.tasks.forEach((task, idx) => {
      const posCfg = termPositions[idx];
      const built = this.createTerminalMesh(task.terminalName, task.topicLabel, false);
      built.group.position.set(posCfg.x, 0, posCfg.z);
      built.group.rotation.y = posCfg.rotY;
      this.levelGroup.add(built.group);

      this.terminals.push({
        taskIndex: idx,
        taskId: task.id,
        group: built.group,
        screenMesh: built.screenMesh,
        beaconMat: built.beaconMat,
        position: new THREE.Vector3(posCfg.x, 0, posCfg.z),
        solved: false,
      });

      this.colliders.push({
        minX: posCfg.x - 1.0,
        maxX: posCfg.x + 1.0,
        minZ: posCfg.z - 0.9,
        maxZ: posCfg.z + 0.9,
      });
    });

    // Spawn Tactical Patrol Drones
    for (let i = 0; i < level.droneCount; i++) {
      const built = this.createDroneMesh(level.accentHex);
      const angle = (i / level.droneCount) * Math.PI * 2;
      const homeX = Math.cos(angle) * 6.5;
      const homeZ = -3.5 + Math.sin(angle) * 7.0;
      const homePos = new THREE.Vector3(homeX, 2.3 + (i % 2) * 0.55, homeZ);
      built.group.position.copy(homePos);
      this.levelGroup.add(built.group);

      this.drones.push({
        id: i + 1,
        group: built.group,
        rotorRing: built.rotorRing,
        eyeMesh: built.eyeMesh,
        hitMesh: built.hitMesh,
        hp: level.droneHp,
        maxHp: level.droneHp,
        homePos,
        orbitRadius: 2.2 + (i % 3) * 0.85,
        orbitAngle: angle,
        preferredDist: 7.0 + (i % 3) * 2.1,
        strafeDir: i % 2 === 0 ? 1 : -1,
        aiState: 'flank',
        stateTimer: 3.0 + i * 0.8,
        coverCooldown: 0.8,
        coverTarget: homePos.clone(),
        peekTarget: homePos.clone(),
        speed: level.droneSpeed,
        attackCooldown: 1.6 + i * 0.55,
        hitFlash: 0,
        alive: true,
      });
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.showStatus(`${level.code}: ${level.title} — Dronları temizle ve terminalleri kodla!`);
    this.emitHud();
  }

  private clearLevelObjects(): void {
    while (this.levelGroup.children.length > 0) {
      const child = this.levelGroup.children[0];
      this.levelGroup.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    }
    this.colliders = [];
    this.coverNodes = [];
    this.coverMeshes = [];
    this.drones = [];
    this.terminals = [];
    this.beams = [];
    this.sparks = [];
    this.doorLeft = null;
    this.doorRight = null;
    this.doorLasers = [];
    this.doorStatusMat = null;
    this.coreCrystal = null;
  }

  public setActive(active: boolean): void {
    this.active = active;
    this.paused = !active;
    if (!active) {
      this.keys.clear();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.keys.clear();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
    }
  }

  public requestPointerLock(): void {
    if (!this.active || this.paused) return;
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // Fallback controls remain active if Pointer Lock is restricted
    }
  }

  public markTaskSolved(taskId: string, points: number, usedHint: boolean): void {
    if (this.solvedTaskIds.has(taskId)) return;
    this.solvedTaskIds.add(taskId);
    if (usedHint) this.hintsUsedInLevel++;
    this.score += points;

    const term = this.terminals.find((t) => t.taskId === taskId);
    if (term && this.level) {
      term.solved = true;
      term.beaconMat.color.setHex(0x10b981);
      term.beaconMat.emissive.setHex(0x10b981);
      const task = this.level.tasks[term.taskIndex];
      const mat = term.screenMesh.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.map = createTerminalScreenTexture(task.terminalName, task.topicLabel, true);
      mat.needsUpdate = true;
    }

    if (this.level && this.solvedTaskIds.size >= this.level.tasks.length) {
      this.doorUnlocked = true;
      soundEngine.playDoorUnlock();
      if (this.doorStatusMat) {
        this.doorStatusMat.color.setHex(0x10b981);
        this.doorStatusMat.emissive.setHex(0x10b981);
      }
      for (const laser of this.doorLasers) {
        laser.visible = false;
      }
      this.showStatus('TÜM TERMİNALLER AÇILDI! Kuzeydeki çıkış kapısından ilerle.');
    } else {
      this.showStatus(`Terminal çözüldü (+${points} puan)! Kalan terminali bul.`);
    }

    this.emitHud();
  }

  public getStatsSnapshot(): {
    score: number;
    shotsFired: number;
    shotsHit: number;
    elapsedSec: number;
    hintsUsedInLevel: number;
    solvedCount: number;
  } {
    return {
      score: this.score,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      elapsedSec: Math.round(this.elapsedSec),
      hintsUsedInLevel: this.hintsUsedInLevel,
      solvedCount: this.solvedTaskIds.size,
    };
  }

  private showStatus(msg: string): void {
    this.statusMessage = msg;
    this.statusTimer = 4.5;
  }

  private fireWeapon(): void {
    if (!this.active || this.paused || this.fireCooldown > 0 || this.reloading) return;
    if (this.ammo <= 0) {
      this.startReload();
      return;
    }

    this.ammo--;
    this.shotsFired++;
    this.fireCooldown = 0.16;
    this.weaponRecoil = 1;
    this.muzzleLight.intensity = 6;
    soundEngine.playLaser();

    // Compute world ray from center reticle
    this.camera.getWorldPosition(_rayOrigin);
    this.camera.getWorldDirection(_rayDir);
    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.far = 55;

    const aliveHitMeshes = this.drones.filter((d) => d.alive).map((d) => d.hitMesh);
    const rayTargets: THREE.Object3D[] = [...aliveHitMeshes, ...this.coverMeshes];
    const hits = this.raycaster.intersectObjects(rayTargets, false);

    // Laser tracer start slightly offset from gun muzzle
    const startPos = _rayOrigin
      .clone()
      .addScaledVector(_rayDir, 0.7)
      .add(new THREE.Vector3(0, -0.14, 0));
    let endPos = _rayOrigin.clone().addScaledVector(_rayDir, 32);
    let hitDroneId: number | null = null;

    if (hits.length > 0) {
      const hitObj = hits[0].object;
      endPos = hits[0].point.clone();
      const drone = this.drones.find((d) => d.hitMesh === hitObj && d.alive);
      if (drone) {
        hitDroneId = drone.id;
        this.shotsHit++;
        drone.hp -= 30;
        drone.hitFlash = 0.14;
        this.hitMarkerTimer = 0.16;
        this.spawnSparks(endPos, 0x22d3ee, 6);

        if (drone.hp <= 0) {
          drone.alive = false;
          drone.group.visible = false;
          this.dronesDefeatedInLevel++;
          this.score += 100;
          soundEngine.playExplosion();
          this.spawnSparks(drone.group.position, 0xf59e0b, 14);
          this.showStatus('Güvenlik dronu etkisiz hale getirildi! (+100 puan)');
        } else {
          soundEngine.playHit();
        }
      } else {
        // Shot hit physical cover crate / pillar
        this.spawnSparks(endPos, 0xf59e0b, 4);
      }
    }

    this.alertDronesOfGunfire(hitDroneId);
    this.spawnLaserBeam(startPos, endPos, 0x22d3ee);
    if (this.ammo === 0) {
      this.startReload();
    }
    this.emitHud();
  }

  private pickCoverPosition(drone: DroneActor): { cover: THREE.Vector3; peek: THREE.Vector3 } | null {
    if (this.coverNodes.length === 0) return null;
    const px = this.camera.position.x;
    const pz = this.camera.position.z;

    let bestNode: CoverNode | null = null;
    let bestScore = Infinity;

    for (const node of this.coverNodes) {
      const distToDrone = Math.hypot(node.x - drone.group.position.x, node.z - drone.group.position.z);
      const distToPlayer = Math.hypot(node.x - px, node.z - pz);
      if (distToPlayer < 2.2) continue;
      // Prefer nearby cover that isn't directly on top of the player
      const score = distToDrone + (distToPlayer < 4.5 ? 5 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestNode = node;
      }
    }

    if (!bestNode) return null;

    // Place drone on the exact far side of the obstacle opposite the player
    let awayX = bestNode.x - px;
    let awayZ = bestNode.z - pz;
    const awayLen = Math.hypot(awayX, awayZ) || 1;
    awayX /= awayLen;
    awayZ /= awayLen;

    const coverOffset = bestNode.radius + 0.95;
    const cx = THREE.MathUtils.clamp(bestNode.x + awayX * coverOffset, -this.halfW + 1.2, this.halfW - 1.2);
    const cz = THREE.MathUtils.clamp(bestNode.z + awayZ * coverOffset, -this.halfL + 1.6, this.halfL - 1.6);
    const cy = Math.min(1.32, bestNode.height * 0.85);

    // Lateral peek point beside the obstacle edge
    const side = drone.strafeDir;
    const perpX = -awayZ * side;
    const perpZ = awayX * side;
    const peekOffset = bestNode.radius + 1.55;
    const peekX = THREE.MathUtils.clamp(bestNode.x + perpX * peekOffset, -this.halfW + 1.2, this.halfW - 1.2);
    const peekZ = THREE.MathUtils.clamp(bestNode.z + perpZ * peekOffset, -this.halfL + 1.6, this.halfL - 1.6);

    return {
      cover: new THREE.Vector3(cx, cy, cz),
      peek: new THREE.Vector3(peekX, 2.25, peekZ),
    };
  }

  private alertDronesOfGunfire(hitDroneId: number | null): void {
    this.camera.getWorldDirection(_rayDir);
    let tookCoverAny = false;

    for (const drone of this.drones) {
      if (!drone.alive) continue;
      const isDirectHit = drone.id === hitDroneId;

      if (!isDirectHit && (drone.aiState === 'cover' || drone.coverCooldown > 0)) {
        continue;
      }

      _toPlayer.subVectors(drone.group.position, this.camera.position);
      const dist = _toPlayer.length();
      if (dist > 0.001) _toPlayer.divideScalar(dist);
      const inAimCone = _toPlayer.dot(_rayDir) > 0.72 && dist < 18;

      if (isDirectHit || inAimCone) {
        const plan = this.pickCoverPosition(drone);
        if (plan) {
          drone.strafeDir = Math.random() < 0.5 ? 1 : -1;
          drone.coverTarget.copy(plan.cover);
          drone.peekTarget.copy(plan.peek);
          drone.aiState = 'cover';
          drone.stateTimer = 1.65 + Math.random() * 1.1;
          drone.coverCooldown = 3.8 + Math.random() * 1.8;
          tookCoverAny = true;
        }
      }
    }

    if (tookCoverAny && hitDroneId !== null) {
      this.showStatus('Dron ateş altında siper aldı! Konum değiştir veya çıkmasını bekle.');
    }
  }

  private startReload(): void {
    if (this.reloading || this.ammo === this.maxAmmo) return;
    this.reloading = true;
    this.reloadTimer = 1.0;
    this.showStatus('Enerji şarjörü yenileniyor...');
    this.emitHud();
  }

  private spawnLaserBeam(start: THREE.Vector3, end: THREE.Vector3, colorHex: number): void {
    const dist = Math.max(0.2, start.distanceTo(end));
    const geo = new THREE.CylinderGeometry(0.024, 0.024, dist, 6);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
    });
    const mesh = new THREE.Mesh(geo, mat);
    _beamMid.addVectors(start, end).multiplyScalar(0.5);
    mesh.position.copy(_beamMid);
    _rayDir.subVectors(end, start).normalize();
    _beamQuat.setFromUnitVectors(_beamUp, _rayDir);
    mesh.quaternion.copy(_beamQuat);
    this.levelGroup.add(mesh);
    this.beams.push({ mesh, life: 0.1 });
  }

  private spawnSparks(origin: THREE.Vector3, colorHex: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const geo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
      const mat = new THREE.MeshBasicMaterial({ color: colorHex });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(origin);
      this.levelGroup.add(mesh);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 7,
          Math.random() * 4.5 + 1,
          (Math.random() - 0.5) * 7,
        ),
        life: 0.45 + Math.random() * 0.25,
      });
    }
  }

  private findNearbyTerminalIndex(): number | null {
    let bestIdx: number | null = null;
    let bestDist = 4.3;
    for (const term of this.terminals) {
      const dx = this.camera.position.x - term.position.x;
      const dz = this.camera.position.z - term.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = term.taskIndex;
      }
    }
    return bestIdx;
  }

  private isNearExitDoor(): boolean {
    return (
      Math.abs(this.camera.position.x) < 2.8 &&
      this.camera.position.z < -this.halfL + 3.2
    );
  }

  public interactNearby(): void {
    if (!this.active || this.paused) return;
    const nearTerm = this.findNearbyTerminalIndex();
    if (nearTerm !== null) {
      soundEngine.playTerminalOpen();
      this.setPaused(true);
      this.callbacks.onOpenTerminal(nearTerm);
      return;
    }
    if (this.doorUnlocked && this.isNearExitDoor()) {
      this.completeCurrentLevel();
    }
  }

  private completeCurrentLevel(): void {
    if (this.levelCompletedTriggered) return;
    this.levelCompletedTriggered = true;
    this.setPaused(true);
    this.callbacks.onLevelComplete({
      levelIndex: this.levelIndex,
      score: this.score,
      dronesDefeatedInLevel: this.dronesDefeatedInLevel,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
    });
  }

  private resolveCollisions(nx: number, nz: number): { x: number; z: number } {
    const r = 0.65;
    let x = THREE.MathUtils.clamp(nx, -this.halfW + r, this.halfW - r);
    let z = THREE.MathUtils.clamp(nz, -this.halfL + r, this.halfL - r);

    for (const box of this.colliders) {
      if (x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ) {
        const dLeft = Math.abs(x - box.minX);
        const dRight = Math.abs(box.maxX - x);
        const dFront = Math.abs(z - box.minZ);
        const dBack = Math.abs(box.maxZ - z);
        const minD = Math.min(dLeft, dRight, dFront, dBack);
        if (minD === dLeft) x = box.minX;
        else if (minD === dRight) x = box.maxX;
        else if (minD === dFront) z = box.minZ;
        else z = box.maxZ;
      }
    }
    return { x, z };
  }

  private update(dt: number): void {
    if (this.coreCrystal) {
      this.coreCrystal.rotation.y += dt * 0.9;
      this.coreCrystal.rotation.x += dt * 0.4;
    }

    // Update blast door sliding smoothly
    if (this.doorUnlocked && this.doorLeft && this.doorRight) {
      this.doorOpenProgress = THREE.MathUtils.damp(this.doorOpenProgress, 1, 4, dt);
      this.doorLeft.position.x = -1.25 - this.doorOpenProgress * 2.2;
      this.doorRight.position.x = 1.25 + this.doorOpenProgress * 2.2;
    }

    if (!this.active || this.paused) return;

    this.elapsedSec += dt;

    // Timers
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.hitMarkerTimer > 0) this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    if (this.damageFlashTimer > 0) this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
    if (this.statusTimer > 0) {
      this.statusTimer -= dt;
      if (this.statusTimer <= 0) this.statusMessage = null;
    }
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.ammo = this.maxAmmo;
      }
    }

    // Keyboard turn fallback (Q / E or Left / Right arrows when not pointer-locked)
    const turnSpeed = 2.0;
    if (this.keys.has('KeyQ') || (!this.pointerLocked && this.keys.has('ArrowLeft'))) {
      this.yaw += turnSpeed * dt;
    }
    if (this.keys.has('KeyE') && this.findNearbyTerminalIndex() === null && !this.isNearExitDoor()) {
      // E prioritizes interaction when near terminal/door; otherwise no-op
    }
    if (!this.pointerLocked && this.keys.has('ArrowRight')) {
      this.yaw -= turnSpeed * dt;
    }

    this.camera.quaternion.setFromEuler(_euler.set(this.pitch, this.yaw, 0, 'YXZ'));

    // Movement on XZ plane
    _forward.set(0, 0, -1).applyAxisAngle(_beamUp, this.yaw);
    _right.set(1, 0, 0).applyAxisAngle(_beamUp, this.yaw);
    _move.set(0, 0, 0);

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) _move.add(_forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) _move.sub(_forward);
    if (this.keys.has('KeyD')) _move.add(_right);
    if (this.keys.has('KeyA')) _move.sub(_right);

    const isMoving = _move.lengthSq() > 0.001;
    if (isMoving) {
      _move.normalize().multiplyScalar(7.6 * dt);
      const next = this.resolveCollisions(
        this.camera.position.x + _move.x,
        this.camera.position.z + _move.z,
      );
      this.camera.position.x = next.x;
      this.camera.position.z = next.z;
      this.walkBob += dt * 10;
    }

    // Weapon recoil & walk bob damping
    this.weaponRecoil = THREE.MathUtils.damp(this.weaponRecoil, 0, 14, dt);
    this.muzzleLight.intensity = THREE.MathUtils.damp(this.muzzleLight.intensity, 0, 26, dt);
    const bobX = isMoving ? Math.cos(this.walkBob) * 0.012 : 0;
    const bobY = isMoving ? Math.abs(Math.sin(this.walkBob)) * 0.015 : 0;
    this.weaponGroup.position.set(
      0.28 + bobX,
      -0.25 - bobY + this.weaponRecoil * 0.018,
      -0.45 + this.weaponRecoil * 0.085,
    );
    this.weaponGroup.rotation.x = this.weaponRecoil * 0.12;

    // Auto-trigger level completion if walking directly into open blast door
    if (this.doorUnlocked && this.isNearExitDoor() && this.camera.position.z < -this.halfL + 1.5) {
      this.completeCurrentLevel();
      return;
    }

    // Update Drones Tactical AI (Smart Player-Centered Flank, Cover & Peek)
    for (const drone of this.drones) {
      if (!drone.alive) continue;

      drone.rotorRing.rotation.z += dt * (drone.aiState === 'cover' ? 7.5 : 4.5);
      if (drone.coverCooldown > 0) drone.coverCooldown = Math.max(0, drone.coverCooldown - dt);
      drone.stateTimer -= dt;

      let targetX = drone.group.position.x;
      let targetY = 2.25;
      let targetZ = drone.group.position.z;
      let moveResponsiveness = 3.2;

      if (drone.aiState === 'cover') {
        targetX = drone.coverTarget.x;
        targetY = drone.coverTarget.y;
        targetZ = drone.coverTarget.z;
        moveResponsiveness = 5.6;

        if (drone.stateTimer <= 0) {
          drone.aiState = 'peek';
          drone.stateTimer = 1.45;
          drone.attackCooldown = Math.min(drone.attackCooldown, 0.35);
        }
      } else if (drone.aiState === 'peek') {
        targetX = drone.peekTarget.x;
        targetY = drone.peekTarget.y;
        targetZ = drone.peekTarget.z;
        moveResponsiveness = 4.6;

        if (drone.stateTimer <= 0) {
          drone.aiState = 'flank';
          drone.stateTimer = 3.4 + Math.random() * 2.2;
          // Sync orbit angle to current position relative to player for smooth transition
          drone.orbitAngle = Math.atan2(
            drone.group.position.z - this.camera.position.z,
            drone.group.position.x - this.camera.position.x,
          );
        }
      } else {
        // Smart tactical patrol / flanking around the player's live position
        if (drone.stateTimer <= 0) {
          drone.strafeDir = drone.strafeDir === 1 ? -1 : 1;
          drone.stateTimer = 3.2 + Math.random() * 2.8;
        }

        drone.orbitAngle += dt * drone.strafeDir * (0.52 + drone.speed * 0.13);
        const desiredX = this.camera.position.x + Math.cos(drone.orbitAngle) * drone.preferredDist;
        const desiredZ = this.camera.position.z + Math.sin(drone.orbitAngle) * drone.preferredDist;

        // Soft separation from other drones so they spread out and surround the player
        let sepX = 0;
        let sepZ = 0;
        for (const other of this.drones) {
          if (!other.alive || other.id === drone.id) continue;
          const dx = drone.group.position.x - other.group.position.x;
          const dz = drone.group.position.z - other.group.position.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.01 && d < 3.4) {
            const push = (3.4 - d) * 0.85;
            sepX += (dx / d) * push;
            sepZ += (dz / d) * push;
          }
        }

        const resolved = this.resolveCollisions(desiredX + sepX, desiredZ + sepZ);
        targetX = resolved.x;
        targetZ = resolved.z;
        targetY = 2.15 + Math.sin(this.elapsedSec * 2.4 + drone.id) * 0.34;
        moveResponsiveness = 2.8 + drone.speed * 0.25;
      }

      drone.group.position.x = THREE.MathUtils.damp(drone.group.position.x, targetX, moveResponsiveness, dt);
      drone.group.position.y = THREE.MathUtils.damp(drone.group.position.y, targetY, moveResponsiveness, dt);
      drone.group.position.z = THREE.MathUtils.damp(drone.group.position.z, targetZ, moveResponsiveness, dt);
      drone.group.lookAt(this.camera.position.x, drone.group.position.y, this.camera.position.z);

      const eyeMat = drone.eyeMesh.material as THREE.MeshStandardMaterial;
      if (drone.hitFlash > 0) {
        drone.hitFlash -= dt;
        eyeMat.emissive.setHex(0xffffff);
      } else {
        // Amber visor while diving into cover, crimson while flanking/peeking
        eyeMat.emissive.setHex(drone.aiState === 'cover' ? 0xf59e0b : 0xef4444);
      }

      drone.attackCooldown -= dt;
      if (drone.aiState !== 'cover' && drone.attackCooldown <= 0) {
        drone.attackCooldown = drone.aiState === 'peek' ? 1.5 : 2.2 + Math.random() * 1.3;
        _toPlayer.subVectors(this.camera.position, drone.group.position);
        const dist = _toPlayer.length();
        if (dist < 22) {
          // Verify line of sight isn't blocked by cover crates
          _rayDir.copy(_toPlayer).divideScalar(dist || 1);
          this.raycaster.set(drone.group.position, _rayDir);
          this.raycaster.far = dist - 0.4;
          const blocked = this.raycaster.intersectObjects(this.coverMeshes, false).length > 0;

          if (!blocked) {
            this.spawnLaserBeam(
              drone.group.position.clone(),
              this.camera.position.clone().add(new THREE.Vector3(0, -0.25, 0)),
              0xef4444,
            );
            const hitChance = isMoving ? 0.38 : 0.68;
            if (Math.random() < hitChance) {
              this.health = Math.max(0, this.health - 9);
              this.damageFlashTimer = 0.22;
              soundEngine.playDamage();
              if (this.health <= 0) {
                this.setPaused(true);
                this.callbacks.onPlayerDefeated();
                return;
              }
            }
          }
        }
      }
    }

    // Update laser beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.levelGroup.remove(b.mesh);
        b.mesh.geometry.dispose();
        (b.mesh.material as THREE.Material).dispose();
        this.beams.splice(i, 1);
      } else {
        (b.mesh.material as THREE.MeshBasicMaterial).opacity = b.life * 9;
      }
    }

    // Update explosion sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.levelGroup.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
      } else {
        s.vel.y -= 11 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.scale.setScalar(Math.max(0.05, s.life * 1.6));
      }
    }

    // Throttle HUD state push (~12 Hz)
    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.08) {
      this.hudSyncAccum = 0;
      this.emitHud();
    }
  }

  private emitHud(): void {
    const dronesRemaining = this.drones.filter((d) => d.alive).length;
    this.callbacks.onHudUpdate({
      levelIndex: this.levelIndex,
      health: this.health,
      maxHealth: this.maxHealth,
      ammo: this.ammo,
      maxAmmo: this.maxAmmo,
      score: this.score,
      dronesRemaining,
      dronesTotal: this.drones.length,
      solvedTaskIds: Array.from(this.solvedTaskIds),
      doorUnlocked: this.doorUnlocked,
      nearbyTerminalIndex: this.findNearbyTerminalIndex(),
      nearbyExitDoor: this.doorUnlocked && this.isNearExitDoor(),
      pointerLocked: this.pointerLocked,
      hitMarker: this.hitMarkerTimer > 0,
      damageFlash: this.damageFlashTimer > 0,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      hintsUsedInLevel: this.hintsUsedInLevel,
      elapsedSec: Math.round(this.elapsedSec),
      statusMessage: this.statusMessage,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.update(dt);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.active || this.paused) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    this.keys.add(e.code);
    if (e.code === 'Space') {
      e.preventDefault();
      this.fireWeapon();
    } else if (e.code === 'KeyR') {
      this.startReload();
    } else if (e.code === 'KeyE' || e.code === 'KeyF') {
      this.interactNearby();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.active || this.paused) return;
    if (!this.pointerLocked && !this.rightMouseDown) return;
    const sensitivity = 0.0022;
    this.yaw -= e.movementX * sensitivity;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - e.movementY * sensitivity,
      -Math.PI * 0.36,
      Math.PI * 0.36,
    );
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (!this.active || this.paused) return;
    if (e.target !== this.renderer.domElement) return;
    if (e.button === 2) {
      this.rightMouseDown = true;
      return;
    }
    if (e.button === 0) {
      if (!this.pointerLocked) {
        this.requestPointerLock();
      }
      this.fireWeapon();
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) this.rightMouseDown = false;
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (e.target === this.renderer.domElement) e.preventDefault();
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);

    this.clearLevelObjects();
    this.envTex.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
