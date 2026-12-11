import * as THREE from 'three';

/**
 * XIAKE Photorealistic PBR Material & Normal-Map Generator
 * Generates true tangent-space normal maps, calibrated roughness maps,
 * and integrates the user's official `assets/textures/top_armor_official.png`.
 */

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function makeTex(canvas, { srgb = false, rx = 1, ry = 1 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Convert a grayscale height canvas into a true tangent-space RGB Normal Map
 */
function heightToNormalCanvas(heightCanvas, strength = 2.0) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = createCanvas(w, h);
  const outCtx = out.getContext('2d');
  const dst = outCtx.createImageData(w, h);
  const d = dst.data;

  const sample = (x, y) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);
      const idx = (y * w + x) * 4;
      d[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  outCtx.putImageData(dst, 0, 0);
  return out;
}

function fillGrain(ctx, w, h, base = 128, amp = 18, seedInit = 1337) {
  const img = ctx.createImageData(w, h);
  const d = img.data;
  let seed = seedInit;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, Math.round(base + (rand() - 0.5) * 2 * amp)));
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * 1. Official Anodized Crimson Top Armor
 * Uses user's official `assets/textures/top_armor_official.png` + fine bead-blasted normal map
 * + satin automotive clearcoat.
 */
export function createRedTopArmorMaterial() {
  const loader = new THREE.TextureLoader();
  const albedo = loader.load('./assets/textures/top_armor_official.png');
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 16;
  albedo.wrapS = THREE.ClampToEdgeWrapping;
  albedo.wrapT = THREE.ClampToEdgeWrapping;

  const hCanvas = createCanvas(512, 512);
  fillGrain(hCanvas.getContext('2d'), 512, 512, 128, 22, 101);
  const normalCanvas = heightToNormalCanvas(hCanvas, 0.85);

  const rCanvas = createCanvas(512, 512);
  fillGrain(rCanvas.getContext('2d'), 512, 512, 72, 14, 103); // ~0.28 satin anodized

  return new THREE.MeshPhysicalMaterial({
    map: albedo,
    normalMap: makeTex(normalCanvas, { rx: 3, ry: 3 }),
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughnessMap: makeTex(rCanvas, { rx: 3, ry: 3 }),
    metalness: 0.82,
    roughness: 1.0,
    clearcoat: 0.62,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.35,
  });
}

/**
 * 2. Anodized Crimson CNC Wheel Rim
 */
export function createRedAnodizedRimMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#9c1920'),
    metalness: 0.92,
    roughness: 0.22,
    clearcoat: 0.72,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.45,
  });
}

/**
 * 3. Bead-Blasted Matte Black Side Armor (with crisp red chevron decals & real micro-normal)
 */
export function createSideArmorMaterial({ withChevron = true } = {}) {
  const w = 1024;
  const h = 256;

  const cMap = createCanvas(w, h);
  const ctx = cMap.getContext('2d');
  ctx.fillStyle = '#17191e';
  ctx.fillRect(0, 0, w, h);

  if (withChevron) {
    const drawChevron = (cx, dir = 1) => {
      ctx.fillStyle = '#a81d24';
      for (let i = 0; i < 3; i++) {
        const x = cx + i * 42 * dir;
        ctx.beginPath();
        ctx.moveTo(x, 24);
        ctx.lineTo(x + 24 * dir, 24);
        ctx.lineTo(x + 68 * dir, h / 2);
        ctx.lineTo(x + 24 * dir, h - 24);
        ctx.lineTo(x, h - 24);
        ctx.lineTo(x + 44 * dir, h / 2);
        ctx.closePath();
        ctx.fill();
      }
    };
    drawChevron(w * 0.30, 1);
    drawChevron(w * 0.56, 1);
  }

  const hCanvas = createCanvas(512, 256);
  fillGrain(hCanvas.getContext('2d'), 512, 256, 128, 30, 211);
  const nCanvas = heightToNormalCanvas(hCanvas, 1.1);

  const rCanvas = createCanvas(512, 256);
  fillGrain(rCanvas.getContext('2d'), 512, 256, 104, 16, 223); // ~0.40 bead-blast satin

  return new THREE.MeshPhysicalMaterial({
    map: makeTex(cMap, { srgb: true }),
    normalMap: makeTex(nCanvas, { rx: 2, ry: 1 }),
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughnessMap: makeTex(rCanvas, { rx: 2, ry: 1 }),
    metalness: 0.84,
    roughness: 1.0,
    clearcoat: 0.16,
    clearcoatRoughness: 0.36,
    envMapIntensity: 1.35,
  });
}

/**
 * 4. Anisotropic Lathe-Brushed 304 Stainless Steel (Drum Weapon)
 * Rich metallic silver-graphite tone with fine lathe grooves so it never blows out to white.
 */
export function createBrushedSteelMaterial() {
  const w = 1024;
  const h = 512;

  const cMap = createCanvas(w, h);
  const ctx = cMap.getContext('2d');
  ctx.fillStyle = '#c4cbd4';
  ctx.fillRect(0, 0, w, h);

  const hCanvas = createCanvas(w, h);
  const hCtx = hCanvas.getContext('2d');
  hCtx.fillStyle = 'rgb(128,128,128)';
  hCtx.fillRect(0, 0, w, h);

  const rCanvas = createCanvas(w, h);
  const rCtx = rCanvas.getContext('2d');
  rCtx.fillStyle = 'rgb(70,70,70)'; // ~0.27 satin lathe steel
  rCtx.fillRect(0, 0, w, h);

  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 1600; i++) {
    const y = rand() * h;
    const thick = 0.6 + rand() * 1.4;
    const shade = Math.floor(170 + rand() * 68);
    ctx.fillStyle = `rgba(${shade}, ${shade + 3}, ${shade + 7}, 0.28)`;
    ctx.fillRect(0, y, w, thick);

    const hv = Math.floor(88 + rand() * 80);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(0, y, w, thick);

    const rv = Math.floor(52 + rand() * 48);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, w, thick);
  }

  const nCanvas = heightToNormalCanvas(hCanvas, 1.35);

  return new THREE.MeshPhysicalMaterial({
    map: makeTex(cMap, { srgb: true, rx: 2, ry: 1 }),
    normalMap: makeTex(nCanvas, { rx: 2, ry: 1 }),
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughnessMap: makeTex(rCanvas, { rx: 2, ry: 1 }),
    metalness: 0.96,
    roughness: 1.0,
    clearcoat: 0.14,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.25,
  });
}

/**
 * 5. CNC Billet 6061-T6 Machined Aluminum (Chassis, Wedges, Internal Frame)
 */
export function createMachinedAluminumMaterial() {
  const w = 512;
  const h = 512;

  const cMap = createCanvas(w, h);
  const ctx = cMap.getContext('2d');
  ctx.fillStyle = '#bcc3ce';
  ctx.fillRect(0, 0, w, h);

  const hCanvas = createCanvas(w, h);
  const hCtx = hCanvas.getContext('2d');
  fillGrain(hCtx, w, h, 128, 16, 307);
  hCtx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let y = 0; y < h; y += 2) hCtx.fillRect(0, y, w, 1);
  const nCanvas = heightToNormalCanvas(hCanvas, 0.9);

  const rCanvas = createCanvas(w, h);
  fillGrain(rCanvas.getContext('2d'), w, h, 66, 14, 311); // ~0.26 crisp CNC billet

  return new THREE.MeshPhysicalMaterial({
    map: makeTex(cMap, { srgb: true, rx: 2, ry: 2 }),
    normalMap: makeTex(nCanvas, { rx: 2, ry: 2 }),
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughnessMap: makeTex(rCanvas, { rx: 2, ry: 2 }),
    metalness: 0.94,
    roughness: 1.0,
    clearcoat: 0.12,
    clearcoatRoughness: 0.24,
    envMapIntensity: 1.38,
  });
}

/**
 * 6. Deep Matte Vulcanized Industrial Rubber (Tires)
 */
export function createRubberTireMaterial() {
  const w = 512;
  const h = 512;

  const hCanvas = createCanvas(w, h);
  fillGrain(hCanvas.getContext('2d'), w, h, 128, 36, 401);
  const nCanvas = heightToNormalCanvas(hCanvas, 1.4);

  return new THREE.MeshStandardMaterial({
    color: new THREE.Color('#141518'),
    normalMap: makeTex(nCanvas, { rx: 3, ry: 2 }),
    normalScale: new THREE.Vector2(0.32, 0.32),
    metalness: 0.0,
    roughness: 0.90,
    envMapIntensity: 0.65,
  });
}

/**
 * 7. Shared Photorealistic PBR Material Library
 */
export function createMaterialLibrary() {
  return {
    redTopArmor: createRedTopArmorMaterial(),
    redAnodizedRim: createRedAnodizedRimMaterial(),
    blackSideArmor: createSideArmorMaterial({ withChevron: true }),
    blackBulkhead: createSideArmorMaterial({ withChevron: false }),
    brushedSteel: createBrushedSteelMaterial(),
    machinedAluminum: createMachinedAluminumMaterial(),
    rubberTire: createRubberTireMaterial(),

    blackOxideBolt: new THREE.MeshStandardMaterial({
      color: 0x15171b,
      metalness: 0.94,
      roughness: 0.24,
      envMapIntensity: 1.3,
    }),
    rfShieldNickel: new THREE.MeshStandardMaterial({
      color: 0xdce1e8,
      metalness: 0.97,
      roughness: 0.18,
      envMapIntensity: 1.4,
    }),
    brassGearbox: new THREE.MeshPhysicalMaterial({
      color: 0xd4aa4a,
      metalness: 0.96,
      roughness: 0.22,
      clearcoat: 0.14,
      envMapIntensity: 1.4,
    }),
    copperWinding: new THREE.MeshStandardMaterial({
      color: 0xc2602c,
      metalness: 0.94,
      roughness: 0.25,
    }),
    icPlastic: new THREE.MeshStandardMaterial({
      color: 0x181a1e,
      metalness: 0.04,
      roughness: 0.52,
    }),
    jstCream: new THREE.MeshStandardMaterial({
      color: 0xe8e2d4,
      metalness: 0.0,
      roughness: 0.54,
    }),
  };
}
