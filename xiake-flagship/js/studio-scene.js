import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createMaterialLibrary } from './textures.js';
import { loadXiakeStepModel } from './step-loader.js';

/**
 * Generates a continuous, smooth 360-degree Equirectangular Commercial Photography HDRI Dome
 * using soft Gaussian studio lightbanks and cyclorama gradients so metals reflect silky,
 * photographic liquid-metal gradients instead of harsh binary white blocks.
 */
function createStudioEquirectHDRI(renderer, mood = 'obsidian') {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Base vertical studio cyclorama gradient
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  if (mood === 'silver') {
    bg.addColorStop(0.0, '#d8dde6');
    bg.addColorStop(0.35, '#8c94a2');
    bg.addColorStop(0.52, '#3a3f4a');
    bg.addColorStop(0.62, '#1d2026');
    bg.addColorStop(1.0, '#0f1014');
  } else if (mood === 'crimson') {
    bg.addColorStop(0.0, '#1b161b');
    bg.addColorStop(0.32, '#140c10');
    bg.addColorStop(0.52, '#2d0a10');
    bg.addColorStop(0.65, '#0b080a');
    bg.addColorStop(1.0, '#050507');
  } else {
    // obsidian (Porsche / Leica commercial dark studio)
    bg.addColorStop(0.0, '#222630');
    bg.addColorStop(0.28, '#101218');
    bg.addColorStop(0.50, '#1b1e26');
    bg.addColorStop(0.58, '#0b0c10');
    bg.addColorStop(1.0, '#040507');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Soft elliptical studio softbox helper (smooth Gaussian-like radial falloff)
  const addSoftbox = (cx, cy, rx, ry, innerColor, midColor) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
    g.addColorStop(0.0, innerColor);
    g.addColorStop(0.45, midColor);
    g.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  if (mood === 'silver') {
    addSoftbox(w * 0.50, h * 0.16, 360, 75, 'rgba(255,255,255,0.95)', 'rgba(240,245,255,0.45)');
    addSoftbox(w * 0.22, h * 0.34, 220, 90, 'rgba(255,250,244,0.85)', 'rgba(230,235,245,0.32)');
    addSoftbox(w * 0.80, h * 0.32, 200, 95, 'rgba(225,238,255,0.85)', 'rgba(180,200,230,0.3)');
  } else if (mood === 'crimson') {
    addSoftbox(w * 0.50, h * 0.15, 320, 62, 'rgba(255,246,242,0.92)', 'rgba(220,180,185,0.28)');
    addSoftbox(w * 0.18, h * 0.42, 240, 88, 'rgba(215,42,50,0.72)', 'rgba(140,18,24,0.22)');
    addSoftbox(w * 0.82, h * 0.34, 210, 95, 'rgba(215,230,255,0.82)', 'rgba(120,150,200,0.20)');
    addSoftbox(w * 0.52, h * 0.48, 280, 45, 'rgba(185,32,38,0.45)', 'rgba(90,12,16,0.12)');
  } else {
    // obsidian flagship studio: crisp overhead softbank + warm key + cool rim + subtle horizon sweep
    addSoftbox(w * 0.50, h * 0.14, 340, 60, 'rgba(255,253,248,0.94)', 'rgba(220,228,240,0.32)');
    addSoftbox(w * 0.20, h * 0.34, 210, 82, 'rgba(255,244,230,0.88)', 'rgba(210,195,180,0.26)');
    addSoftbox(w * 0.80, h * 0.32, 200, 88, 'rgba(210,230,255,0.90)', 'rgba(130,165,215,0.24)');
    addSoftbox(w * 0.50, h * 0.44, 420, 32, 'rgba(190,202,220,0.34)', 'rgba(110,124,148,0.08)');
    addSoftbox(w * 0.36, h * 0.48, 160, 42, 'rgba(175,30,36,0.26)', 'rgba(90,14,18,0.06)');
  }

  const equirect = new THREE.CanvasTexture(c);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  equirect.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return rt.texture;
}

/**
 * Multi-layered grounded contact AO shadow beneath the robot chassis
 */
function createContactShadowPlane(sizeX, sizeZ) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(256, 256, 36, 256, 256, 250);
  g.addColorStop(0.0, 'rgba(0, 0, 0, 0.90)');
  g.addColorStop(0.42, 'rgba(0, 0, 0, 0.58)');
  g.addColorStop(0.75, 'rgba(0, 0, 0, 0.16)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(sizeX * 1.55, sizeZ * 1.55),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.008;
  return mesh;
}

/**
 * Translucent dark studio vignette overlay above the real-time floor mirror
 * so reflections fade organically into the dark obsidian showroom void.
 */
function createFloorVignetteOverlay(radius = 38) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(256, 256, 28, 256, 256, 250);
  g.addColorStop(0.0, 'rgba(6, 7, 10, 0.72)');
  g.addColorStop(0.45, 'rgba(6, 7, 10, 0.86)');
  g.addColorStop(0.82, 'rgba(6, 7, 10, 0.98)');
  g.addColorStop(1.0, 'rgba(6, 7, 10, 1.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 128),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.002;
  return mesh;
}

const STUDIO_MOODS = {
  obsidian: { bg: 0x06070a, fog: 0x06070a, envIntensity: 1.25, keyColor: 0xfff4e8, keyInt: 2.3, rimColor: 0xc8deff, rimInt: 1.7, kickColor: 0xaa1c24, kickInt: 0.85, exposure: 1.02 },
  silver:   { bg: 0x181a20, fog: 0x181a20, envIntensity: 1.35, keyColor: 0xffffff, keyInt: 2.6, rimColor: 0xe6f0ff, rimInt: 1.6, kickColor: 0xffffff, kickInt: 0.50, exposure: 1.08 },
  crimson:  { bg: 0x070406, fog: 0x070406, envIntensity: 1.30, keyColor: 0xffe8e4, keyInt: 2.1, rimColor: 0xd0e2ff, rimInt: 1.6, kickColor: 0xe01e26, kickInt: 2.20, exposure: 1.04 },
};

export class XiakeAutomotiveStudio {
  constructor(container, options = {}) {
    this.container = container;
    this.options = {
      stepUrl: './assets/xiake.step',
      onProgress: null,
      onLoaded: null,
      onError: null,
      onHover: null,
      onSelect: null,
      onExplodeChange: null,
      ...options,
    };

    this.components = [];
    this.overallDimsMm = null;
    this.boundingSize = new THREE.Vector3(12, 2.6, 9.4);
    this.presets = {};
    this.envCache = {};
    this.currentMood = 'obsidian';

    this.targetExplode = 0;
    this.currentExplode = 0;
    this.explodeAnimState = 'idle';
    this.explodePausedDir = 'playing_out';
    this.activeLayer = 1;
    this.hoveredId = null;
    this.selectedId = null;

    this.isAnimatingCamera = false;
    this.camGoalPos = new THREE.Vector3();
    this.camGoalTarget = new THREE.Vector3();

    this._initScene();
    this._initEvents();
    this._startLoop();
    this._loadStep();
  }

  _initScene() {
    const w = this.container.clientWidth || 1280;
    const h = this.container.clientHeight || 800;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x06070a);
    this.scene.fog = new THREE.FogExp2(0x06070a, 0.011);

    this.camera = new THREE.PerspectiveCamera(27, w / h, 0.15, 280);
    this.camera.position.set(14, 7.2, 15);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    // Post-processing Pipeline: RenderPass + Subtle Photographic UnrealBloomPass + OutputPass
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.18, 0.48, 0.92);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Key Sculptural Softbox Light
    this.keyLight = new THREE.DirectionalLight(0xfff4e8, 2.3);
    this.keyLight.position.set(-10, 20, 12);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 55;
    this.keyLight.shadow.camera.left = -16;
    this.keyLight.shadow.camera.right = 16;
    this.keyLight.shadow.camera.top = 16;
    this.keyLight.shadow.camera.bottom = -16;
    this.keyLight.shadow.bias = -0.0003;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    // Cool Sculptural Rim Light
    this.rimLight = new THREE.DirectionalLight(0xc8deff, 1.7);
    this.rimLight.position.set(16, 11, -13);
    this.scene.add(this.rimLight);

    // Architectural Crimson Accent Kicker (back-left drama)
    this.kickLight = new THREE.SpotLight(0xaa1c24, 0.85, 50, Math.PI * 0.35, 0.85, 1.2);
    this.kickLight.position.set(-14, 7, -14);
    this.scene.add(this.kickLight);

    // Glossy Satin-Obsidian Showroom Floor (PBR Clearcoat — 100% compatible with EffectComposer + Bloom)
    this.showroomFloor = new THREE.Mesh(
      new THREE.CircleGeometry(46, 128),
      new THREE.MeshPhysicalMaterial({
        color: 0x0b0c10,
        metalness: 0.58,
        roughness: 0.28,
        clearcoat: 0.85,
        clearcoatRoughness: 0.16,
        envMapIntensity: 0.95,
      })
    );
    this.showroomFloor.rotation.x = -Math.PI / 2;
    this.showroomFloor.position.y = -0.012;
    this.showroomFloor.receiveShadow = true;
    this.scene.add(this.showroomFloor);

    // Subtle concentric showroom plinth ring
    const plinthRing = new THREE.Mesh(
      new THREE.RingGeometry(11.4, 11.46, 128),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, side: THREE.DoubleSide })
    );
    plinthRing.rotation.x = -Math.PI / 2;
    plinthRing.position.y = -0.004;
    this.scene.add(plinthRing);

    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 120),
      new THREE.ShadowMaterial({ opacity: 0.58 })
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0.002;
    shadowCatcher.receiveShadow = true;
    this.scene.add(shadowCatcher);

    // Apply initial flagship studio HDRI mood
    this.setStudioMood('obsidian');

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enableRotate = true;
    this.controls.enableZoom = true;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = true;
    this.controls.maxPolarAngle = Math.PI * 0.488;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 54;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    this.controls.addEventListener('start', () => {
      this.isAnimatingCamera = false;
    });
  }

  setStudioMood(mood) {
    const cfg = STUDIO_MOODS[mood] || STUDIO_MOODS.obsidian;
    this.currentMood = mood;

    if (!this.envCache[mood]) {
      this.envCache[mood] = createStudioEquirectHDRI(this.renderer, mood);
    }
    this.scene.environment = this.envCache[mood];
    this.scene.environmentIntensity = cfg.envIntensity;
    this.scene.background.setHex(cfg.bg);
    this.scene.fog.color.setHex(cfg.fog);

    this.keyLight.color.setHex(cfg.keyColor);
    this.keyLight.intensity = cfg.keyInt;
    this.rimLight.color.setHex(cfg.rimColor);
    this.rimLight.intensity = cfg.rimInt;
    this.kickLight.color.setHex(cfg.kickColor);
    this.kickLight.intensity = cfg.kickInt;
    this.renderer.toneMappingExposure = cfg.exposure;
  }

  async _loadStep() {
    this.materials = createMaterialLibrary();
    try {
      const loaded = await loadXiakeStepModel(
        this.options.stepUrl,
        this.materials,
        (pct, msg) => this.options.onProgress?.(pct, msg)
      );

      this.robotRoot = loaded.root;
      this.components = loaded.components;
      this.overallDimsMm = loaded.overallDimsMm;
      this.boundingSize = loaded.boundingSize;
      this.scene.add(this.robotRoot);

      this.contactShadow = createContactShadowPlane(this.boundingSize.x, this.boundingSize.z);
      this.scene.add(this.contactShadow);

      this._computeCameraPresets();
      this.setCameraPreset('hero', true);
      this.options.onLoaded?.(loaded);
    } catch (err) {
      console.error('STEP Load Error:', err);
      this.options.onError?.(err);
    }
  }

  _computeCameraPresets() {
    const s = this.boundingSize;
    const span = Math.max(s.x, s.z, 9.5);
    const cy = s.y * 0.48;
    const aspect = (this.container.clientWidth || 1280) / (this.container.clientHeight || 800);
    const portraitBoost = aspect < 1 ? Math.min(2.55, 1.18 / Math.max(0.42, aspect)) : 1.0;
    const dist = span * 1.66 * portraitBoost;

    const drumComp = this.components.find((c) => c.category === 'drum');
    const wheelComp = this.components.find((c) => c.category === 'wheel');
    const topComp = this.components.find((c) => c.category === 'top_armor');

    const drumCenter = new THREE.Vector3(0, cy, s.z * 0.36);
    if (drumComp) drumComp.box.getCenter(drumCenter);
    const frontSign = drumCenter.z >= 0 ? 1 : -1;

    const wheelCenter = new THREE.Vector3(s.x * 0.42, cy, 0);
    if (wheelComp) wheelComp.box.getCenter(wheelCenter);

    const topCenter = new THREE.Vector3(0, s.y * 0.85, 0);
    if (topComp) topComp.box.getCenter(topCenter);

    this.presets = {
      hero: {
        pos: [dist * 0.82, dist * 0.40, frontSign * dist * 0.88],
        target: [0, cy * 0.85, 0],
      },
      front: {
        pos: [0, cy + dist * 0.10, frontSign * dist * 1.12],
        target: [0, cy, 0],
      },
      back: {
        pos: [0, cy + dist * 0.14, -frontSign * dist * 1.12],
        target: [0, cy, 0],
      },
      side: {
        pos: [dist * 1.14, cy + dist * 0.12, 0],
        target: [0, cy, 0],
      },
      top: {
        pos: [0, dist * 1.32, frontSign * 0.04],
        target: [0, cy, 0],
      },
      exploded: {
        pos: [dist * 1.08, dist * 0.66, frontSign * dist * 1.12],
        target: [0, cy + 1.15, 0],
      },
      drum_detail: {
        pos: [drumCenter.x + span * 0.42, drumCenter.y + span * 0.18, drumCenter.z + frontSign * span * 0.64],
        target: [drumCenter.x, drumCenter.y, drumCenter.z],
      },
      wheel_detail: {
        pos: [
          wheelCenter.x + Math.sign(wheelCenter.x || 1) * span * 0.62,
          wheelCenter.y + span * 0.16,
          wheelCenter.z + frontSign * span * 0.36,
        ],
        target: [wheelCenter.x, wheelCenter.y, wheelCenter.z],
      },
      armor_detail: {
        pos: [-span * 0.58, topCenter.y + span * 0.58, frontSign * span * 0.46],
        target: [topCenter.x, topCenter.y * 0.72, topCenter.z],
      },
    };
  }

  _initEvents() {
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    document.addEventListener('fullscreenchange', this._onResize);

    const dom = this.renderer.domElement;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this._downPos = { x: 0, y: 0 };

    dom.addEventListener('dblclick', () => this.resetView());
    dom.addEventListener('pointerdown', (e) => {
      this._downPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointermove', (e) => {
      if (!this.robotRoot) return;
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.robotRoot.children, true);
      const hitId = hits.length > 0 ? hits[0].object.userData.componentId : null;

      if (hitId !== this.hoveredId) {
        this.hoveredId = hitId;
        dom.style.cursor = hitId ? 'pointer' : 'grab';
        this._refreshHighlightStates();
        const comp = hitId ? this.components.find((c) => c.id === hitId) : null;
        this.options.onHover?.(comp, e.clientX - rect.left, e.clientY - rect.top);
      } else if (hitId && this.options.onHover) {
        const comp = this.components.find((c) => c.id === hitId);
        this.options.onHover(comp, e.clientX - rect.left, e.clientY - rect.top);
      }
    });

    dom.addEventListener('pointerleave', () => {
      if (this.hoveredId) {
        this.hoveredId = null;
        this._refreshHighlightStates();
        this.options.onHover?.(null, 0, 0);
      }
    });

    dom.addEventListener('pointerup', (e) => {
      if (!this.robotRoot) return;
      if (Math.hypot(e.clientX - this._downPos.x, e.clientY - this._downPos.y) > 6) return;

      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.robotRoot.children, true);
      if (hits.length > 0) {
        const compId = hits[0].object.userData.componentId;
        if (compId) this.selectComponent(compId);
      }
    });
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
    if (this.robotRoot) this._computeCameraPresets();
  }

  _refreshHighlightStates() {
    for (const comp of this.components) {
      const isSelected = comp.id === this.selectedId;
      const isHovered = comp.id === this.hoveredId;
      const isDimmed = this.activeLayer > 1 && comp.layer !== this.activeLayer && !isSelected;

      comp.object.traverse((child) => {
        if (!child.isMesh) return;
        if (!child.userData._baseMat) {
          child.userData._baseMat = child.material.clone();
          child.material = child.userData._baseMat;
        }
        const m = child.material;
        if (isDimmed) {
          m.transparent = true;
          m.opacity = 0.16;
          m.depthWrite = false;
        } else {
          m.transparent = false;
          m.opacity = 1.0;
          m.depthWrite = true;
        }
        if (m.emissive) {
          if (isSelected) {
            m.emissive.setHex(0x8c181d);
            m.emissiveIntensity = 0.5;
          } else if (isHovered) {
            m.emissive.setHex(0x2f3b4d);
            m.emissiveIntensity = 0.32;
          } else {
            m.emissive.setHex(0x000000);
            m.emissiveIntensity = 0;
          }
        }
      });
    }
  }

  selectComponent(compId) {
    this.selectedId = compId;
    this._refreshHighlightStates();
    const comp = this.components.find((c) => c.id === compId) || null;
    this.options.onSelect?.(comp);
  }

  clearSelection() {
    this.selectedId = null;
    this._refreshHighlightStates();
    this.options.onSelect?.(null);
  }

  setCameraPreset(name, instant = false) {
    const p = this.presets[name];
    if (!p) return;
    this.camGoalPos.set(...p.pos);
    this.camGoalTarget.set(...p.target);
    if (instant) {
      this.camera.position.copy(this.camGoalPos);
      this.controls.target.copy(this.camGoalTarget);
      this.controls.update();
      this.isAnimatingCamera = false;
    } else {
      this.isAnimatingCamera = true;
    }
  }

  resetView() {
    this.setCameraPreset(this.currentExplode > 0.35 ? 'exploded' : 'hero', false);
  }

  setAutoRotate(enabled) {
    this.controls.autoRotate = enabled;
    this.controls.autoRotateSpeed = 0.45;
  }

  setExplode(val) {
    this.explodeAnimState = 'idle';
    this.targetExplode = Math.max(0, Math.min(1, val));
    this.options.onExplodeChange?.(this.targetExplode, this.explodeAnimState);
  }

  playExplode(direction = null) {
    const dir = direction || (this.targetExplode < 0.5 ? 'playing_out' : 'playing_in');
    this.explodeAnimState = dir;
    this.explodePausedDir = dir;
    if (dir === 'playing_out') this.setCameraPreset('exploded');
    this.options.onExplodeChange?.(this.targetExplode, this.explodeAnimState);
  }

  pauseExplode() {
    if (this.explodeAnimState === 'playing_out' || this.explodeAnimState === 'playing_in') {
      this.explodePausedDir = this.explodeAnimState;
      this.explodeAnimState = 'paused';
      this.options.onExplodeChange?.(this.targetExplode, this.explodeAnimState);
    }
  }

  resumeExplode() {
    if (this.explodeAnimState === 'paused') {
      this.explodeAnimState = this.explodePausedDir;
      this.options.onExplodeChange?.(this.targetExplode, this.explodeAnimState);
    } else {
      this.playExplode();
    }
  }

  resetExplode() {
    this.explodeAnimState = 'idle';
    this.targetExplode = 0;
    this.activeLayer = 1;
    this.selectedId = null;
    this._refreshHighlightStates();
    this.setCameraPreset('hero');
    this.options.onExplodeChange?.(0, 'idle');
    this.options.onSelect?.(null);
  }

  setLayerFilter(layerNum) {
    this.activeLayer = layerNum;
    if (layerNum === 1) {
      this.setExplode(0);
      this.setCameraPreset('hero');
    } else {
      this.setExplode(0.92);
      this.setCameraPreset('exploded');
    }
    this._refreshHighlightStates();
  }

  toggleFullscreen() {
    const targetEl = this.container.closest('.stage-shell') || this.container;
    if (!document.fullscreenElement) {
      targetEl.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }

  exportGLB(filename = 'xiake_cad_flagship.glb') {
    if (!this.robotRoot) return;
    const exporter = new GLTFExporter();
    exporter.parse(
      this.robotRoot,
      (result) => {
        const blob = new Blob([result], { type: 'model/gltf-binary' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      (err) => console.error('GLB export failed:', err),
      { binary: true }
    );
  }

  _startLoop() {
    const clock = new THREE.Clock();
    const tick = () => {
      this._rafId = requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.05);

      if (this.explodeAnimState === 'playing_out') {
        this.targetExplode = Math.min(1, this.targetExplode + dt * 0.38);
        this.options.onExplodeChange?.(this.targetExplode, this.explodeAnimState);
        if (this.targetExplode >= 1) {
          this.explodeAnimState = 'idle';
          this.options.onExplodeChange?.(1, 'idle');
        }
      } else if (this.explodeAnimState === 'playing_in') {
        this.targetExplode = Math.max(0, this.targetExplode - dt * 0.38);
        this.options.onExplodeChange?.(this.targetExplode, this.explodeAnimState);
        if (this.targetExplode <= 0) {
          this.explodeAnimState = 'idle';
          this.options.onExplodeChange?.(0, 'idle');
        }
      }

      const diff = this.targetExplode - this.currentExplode;
      if (Math.abs(diff) > 0.0004) {
        this.currentExplode += diff * Math.min(1, dt * 6.8);
        for (const comp of this.components) {
          comp.object.position
            .copy(comp.basePosition)
            .addScaledVector(comp.explodeOffset, this.currentExplode);
        }
        if (this.contactShadow) {
          this.contactShadow.material.opacity = Math.max(0.16, 1 - this.currentExplode * 0.68);
        }
      }

      if (this.isAnimatingCamera) {
        const alpha = Math.min(1, dt * 4.2);
        this.camera.position.lerp(this.camGoalPos, alpha);
        this.controls.target.lerp(this.camGoalTarget, alpha);
        if (
          this.camera.position.distanceTo(this.camGoalPos) < 0.05 &&
          this.controls.target.distanceTo(this.camGoalTarget) < 0.05
        ) {
          this.isAnimatingCamera = false;
        }
      }

      this.controls.update();
      this.composer.render();
    };
    tick();
  }
}
