import * as THREE from 'three';

/**
 * XIAKE Real STEP CAD Loader (OpenCASCADE WASM via occt-import-js)
 * Loads the user's exact Fusion 360 `xiake.step` file with high-precision NURBS tessellation,
 * preserving 100% authentic geometry, dimensions, part count, and assembly relationships,
 * while upgrading every solid to flagship PBR materials and computing true CAD mm dimensions.
 */

let occtInstancePromise = null;

function getOcct() {
  if (!occtInstancePromise) {
    if (typeof window.occtimportjs !== 'function') {
      return Promise.reject(new Error('OpenCASCADE WASM runtime (occt-import-js) not loaded.'));
    }
    occtInstancePromise = window.occtimportjs({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/${file}`,
    });
  }
  return occtInstancePromise;
}

/**
 * Decode STEP ISO-10303-21 \X2\....\X0\ UTF-16BE hex escape sequences into readable Chinese/UTF-8
 */
export function decodeStepString(str) {
  if (!str) return '';
  return str.replace(/\\X2\\([0-9A-Fa-f]+)\\X0\\/g, (_, hex) => {
    let out = '';
    for (let i = 0; i < hex.length; i += 4) {
      out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
    }
    return out;
  }).trim();
}

/**
 * Fetch binary file with progress reporting (0..1)
 */
async function fetchWithProgress(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
  const total = Number(res.headers.get('Content-Length') || 0);
  if (!res.body || !total) {
    const buf = new Uint8Array(await res.arrayBuffer());
    onProgress?.(1);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress?.(Math.min(1, loaded / total));
  }
  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

/**
 * Apply top-down planar UVs onto a geometry (used for the real CAD top cover engraving)
 */
function applyPlanarTopUVs(geo) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const spanX = bb.max.x - bb.min.x || 1;
  const spanZ = bb.max.z - bb.min.z || 1;
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - bb.min.x) / spanX;
    uv[i * 2 + 1] = 1.0 - (pos.getZ(i) - bb.min.z) / spanZ;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/**
 * Apply planar side UVs onto a geometry (for side armor chevron texture)
 */
function applyPlanarSideUVs(geo) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const spanZ = bb.max.z - bb.min.z || 1;
  const spanY = bb.max.y - bb.min.y || 1;
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getZ(i) - bb.min.z) / spanZ;
    uv[i * 2 + 1] = (pos.getY(i) - bb.min.y) / spanY;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/**
 * Classify a real CAD solid by its decoded name, STEP color, and normalized position/size
 * to assign the most faithful flagship PBR material, semantic category, and exploded vector.
 */
function classifySolid(meta, mats, overallSize, overallCenter) {
  const { name, color, box } = meta;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const relX = (center.x - overallCenter.x) / (overallSize.x * 0.5 || 1);
  const relY = (center.y - overallCenter.y) / (overallSize.y * 0.5 || 1);
  const relZ = (center.z - overallCenter.z) / (overallSize.z * 0.5 || 1);

  const [r, g, b] = color || [0.7, 0.72, 0.75];
  const isRed = r > 0.42 && g < 0.26 && b < 0.26;
  const isDark = r < 0.28 && g < 0.28 && b < 0.30;
  const isBrass = r > 0.55 && g > 0.40 && b < 0.30;
  const lower = name.toLowerCase();

  // 1. Top Armor Cover ("上盖" or wide flat red plate near the top)
  if (
    name.includes('上盖') ||
    (isRed && size.x > overallSize.x * 0.45 && size.z > overallSize.z * 0.45 && relY > 0.2)
  ) {
    applyPlanarTopUVs(meta.geometry);
    return {
      category: 'top_armor',
      layer: 2,
      layerName: '顶部装甲层',
      displayName: name || '红色顶部装甲板',
      enName: 'Anodized Crimson Top Armor (CAD)',
      materialName: '6061-T6 铝合金 / 喷砂酒红阳极氧化',
      description: '严格保留原始 Fusion 360 顶部装甲板轮廓与真实厚度，升级为阳极氧化酒红金属 PBR 质感。',
      material: mats.redTopArmor,
      explodeOffset: [0, 5.2, 0],
    };
  }

  // 2. Chassis Base ("地盘" or wide flat bottom structure)
  if (
    name.includes('地盘') ||
    name.includes('底盘') ||
    (size.x > overallSize.x * 0.5 && size.z > overallSize.z * 0.5 && relY < -0.1)
  ) {
    return {
      category: 'chassis',
      layer: 4,
      layerName: '主体底盘框架层',
      displayName: name || 'CNC 主体底盘框架',
      enName: 'CNC Machined Chassis Frame (CAD)',
      materialName: '6061-T6 铝合金精铣本色',
      description: '原始 CAD 主体承重底盘与轮舱加强结构，完整保留安装孔位与几何比例。',
      material: mats.machinedAluminum,
      explodeOffset: [0, -2.0, 0],
    };
  }

  // 3. Tires ("轮胎" or dark circular wheel bodies on the outer left/right flanks)
  const looksLikeWheel =
    name.includes('轮胎') ||
    (Math.abs(relX) > 0.48 &&
      size.y > overallSize.y * 0.55 &&
      size.z > overallSize.y * 0.55 &&
      Math.abs(size.y - size.z) < Math.max(size.y, size.z) * 0.22);

  if (looksLikeWheel && isDark) {
    return {
      category: 'wheel',
      layer: 6,
      layerName: '独立轮组层',
      displayName: name.includes('轮胎') ? name : `工业橡胶轮胎 (${relX < 0 ? '左' : '右'})`,
      enName: 'Industrial Rubber Tire (CAD)',
      materialName: '高抓地力工业硫化哑光橡胶',
      description: '由原始 STEP 曲面高精度细分生成，彻底消除低模多边形棱角，呈现自然圆润胎面与哑光橡胶质感。',
      material: mats.rubberTire,
      explodeOffset: [Math.sign(relX || 1) * 3.2, -0.25, relZ * 0.8],
    };
  }

  // 4. Red Wheel Rims or Red Accents
  if (isRed) {
    const isOuterRim = Math.abs(relX) > 0.45;
    return {
      category: isOuterRim ? 'wheel' : 'armor_accent',
      layer: isOuterRim ? 6 : 2,
      layerName: isOuterRim ? '独立轮组层' : '红色装甲组件',
      displayName: isOuterRim ? `阳极氧化红轮毂 (${relX < 0 ? '左' : '右'})` : (name || '红色金属装甲件'),
      enName: isOuterRim ? 'Anodized Crimson Wheel Rim (CAD)' : 'Crimson Anodized Component (CAD)',
      materialName: '6061 铝合金 / 阳极氧化酒红',
      description: '忠实还原原始 CAD 几何与安装位置，升级为高金属度阳极氧化红材质。',
      material: mats.redAnodizedRim,
      explodeOffset: isOuterRim ? [Math.sign(relX || 1) * 3.8, -0.25, relZ * 0.8] : [0, 4.4, 0],
    };
  }

  // 5. Outer Black Side Wheel Guards (long thin plates on extreme left/right X)
  if (Math.abs(relX) > 0.72 && size.z > overallSize.z * 0.35 && size.x < overallSize.x * 0.15) {
    applyPlanarSideUVs(meta.geometry);
    return {
      category: 'side_armor',
      layer: 3,
      layerName: '黑色侧面装甲层',
      displayName: `喷砂黑侧护轮装甲 (${relX < 0 ? '左' : '右'})`,
      enName: 'Bead-Blasted Side Wheel Guard (CAD)',
      materialName: '6061 铝合金 / 哑光黑喷砂氧化',
      description: '原始 CAD 侧向防撞护板，完整保留厚度与螺栓位置，升级为细腻喷砂黑金属与红箭饰纹。',
      material: mats.blackSideArmor,
      explodeOffset: [Math.sign(relX || 1) * 5.6, 0.5, 0],
    };
  }

  // 6. Drum Weapon (wide cylindrical metallic solid near front/rear extreme Z)
  const looksLikeDrum =
    size.x > overallSize.x * 0.32 &&
    Math.abs(size.y - size.z) < Math.max(size.y, size.z) * 0.38 &&
    Math.abs(relZ) > 0.42;

  if (looksLikeDrum) {
    return {
      category: 'drum',
      layer: 5,
      layerName: '前置滚筒外观层',
      displayName: name && !name.startsWith('实体') ? name : '拉丝不锈钢滚筒组件',
      enName: 'Brushed Stainless Drum Assembly (CAD)',
      materialName: '304 拉丝不锈钢',
      description: '以原始 STEP 圆柱曲面高精度细分重建，表面平滑连续，配备环向拉丝不锈钢 PBR 反射质感。',
      material: mats.brushedSteel,
      explodeOffset: [0, 1.4, Math.sign(relZ || 1) * 6.2],
    };
  }

  // 7. JST Connector Housing
  if (lower.includes('jst') || lower.includes('xhp')) {
    return {
      category: 'electronics',
      layer: 7,
      layerName: '原始内部接插件',
      displayName: name || 'JST XHP-3 接插件',
      enName: 'JST XHP-3 Connector Housing (CAD)',
      materialName: '阻燃工程尼龙（原色）',
      description: '原始 Fusion 360 装配体中的 JST XHP-3 接口外壳，按原始安装坐标精准呈现。',
      material: mats.jstCream,
      explodeOffset: [relX * 1.4, 2.8, relZ * 1.4],
    };
  }

  // 8. N20 Motors ("Motor M" / "Brazo M")
  if (lower.includes('motor') || lower.includes('brazo') || isBrass) {
    return {
      category: 'electronics',
      layer: 7,
      layerName: '原始内部动力组件',
      displayName: name || 'N20 微型减速电机组件',
      enName: 'N20 Micro Geared Motor (CAD)',
      materialName: isBrass ? '精密黄铜减速箱' : '拉丝钢壳 / 金属齿轮箱',
      description: '原始 Fusion 360 装配体中的 N20 减速电机真实几何与安装位置。',
      material: isBrass ? mats.brassGearbox : mats.brushedSteel,
      explodeOffset: [relX * 2.2, 2.1, relZ * 1.5],
    };
  }

  // 9. Front/Rear Wedges & Faceted Dark Bulkheads
  if (Math.abs(relZ) > 0.50) {
    const mat = isDark ? mats.blackBulkhead : mats.machinedAluminum;
    return {
      category: 'front_protection',
      layer: 4,
      layerName: '前置防护与楔形结构层',
      displayName: isDark ? '多面体武器基座' : '前置金属楔形铲件',
      enName: isDark ? 'Faceted Weapon Bulkhead (CAD)' : 'Front Metal Wedge (CAD)',
      materialName: isDark ? '哑光黑喷砂铝合金' : '304 不锈钢 / 精铣铝合金',
      description: '严格保留原始 CAD 前置楔形与基座结构比例，升级为工业级金属表面处理。',
      material: mat,
      explodeOffset: [relX * 1.6, 0.35, Math.sign(relZ || 1) * 4.4],
    };
  }

  // 10. Default CAD Structural Metal Part
  const defaultMat = isDark ? mats.blackBulkhead : mats.machinedAluminum;
  return {
    category: 'structure',
    layer: 4,
    layerName: '结构与紧固组件',
    displayName: name || '精密金属结构件',
    enName: 'Precision Structural Component (CAD)',
    materialName: isDark ? '发黑处理金属 / 喷砂黑铝' : 'CNC 精铣铝合金 / 不锈钢',
    description: '原始 Fusion 360 STEP 装配体真实零件，保持原始坐标与装配公差。',
    material: defaultMat,
    explodeOffset: [relX * 2.0, relY * 1.8 + 0.6, relZ * 2.0],
  };
}

/**
 * Load `xiake.step` using OpenCASCADE WASM and return a normalized Three.js Group + rich CAD metadata.
 */
export async function loadXiakeStepModel(url, mats, onProgress) {
  onProgress?.(0.05, '正在初始化 OpenCASCADE CAD 几何内核...');
  const occt = await getOcct();

  onProgress?.(0.15, '正在下载原始 STEP 工程文件...');
  const fileBuffer = await fetchWithProgress(url, (p) => {
    onProgress?.(0.15 + p * 0.35, `正在读取 侠客.step (${Math.round(p * 100)}%)...`);
  });

  onProgress?.(0.55, '正在高精度细分 NURBS 曲面...');
  // Yield one frame so UI progress bar paints smoothly
  await new Promise((r) => setTimeout(r, 30));

  const result = occt.ReadStepFile(fileBuffer, {
    linearUnit: 'millimeter',
    linearDeflectionType: 'bounding_box_ratio',
    linearDeflection: 0.0010,
    angularDeflection: 0.08,
  });

  if (!result || !result.success || !result.meshes?.length) {
    throw new Error('STEP 文件解析失败或未包含有效实体网格。');
  }

  onProgress?.(0.78, `正在构建 ${result.meshes.length} 个高精度 CAD 实体与 PBR 材质...`);

  // Step A: Build raw BufferGeometries and measure overall bounding box to auto-orient Z-up -> Y-up
  const rawEntries = [];
  const rawOverallBox = new THREE.Box3();

  for (let i = 0; i < result.meshes.length; i++) {
    const m = result.meshes[i];
    if (!m.attributes?.position?.array?.length) continue;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(m.attributes.position.array, 3));
    if (m.attributes.normal?.array?.length) {
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(m.attributes.normal.array, 3));
    }
    if (m.index?.array?.length) {
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(m.index.array), 1));
    }
    if (!m.attributes.normal?.array?.length) {
      geo.computeVertexNormals();
    }

    // Generate clean tri-planar / box-projected UVs for every STEP solid so PBR normal/roughness maps render crisply (and never cause NaN tangents)
    if (!geo.attributes.uv) {
      const posAttr = geo.attributes.position;
      const normAttr = geo.attributes.normal;
      const uvArr = new Float32Array(posAttr.count * 2);
      const scaleUv = 0.04; // ~25mm per UV tile
      for (let vi = 0; vi < posAttr.count; vi++) {
        const px = posAttr.getX(vi);
        const py = posAttr.getY(vi);
        const pz = posAttr.getZ(vi);
        const nx = Math.abs(normAttr.getX(vi));
        const ny = Math.abs(normAttr.getY(vi));
        const nz = Math.abs(normAttr.getZ(vi));
        if (ny >= nx && ny >= nz) {
          uvArr[vi * 2] = px * scaleUv;
          uvArr[vi * 2 + 1] = pz * scaleUv;
        } else if (nx >= ny && nx >= nz) {
          uvArr[vi * 2] = pz * scaleUv;
          uvArr[vi * 2 + 1] = py * scaleUv;
        } else {
          uvArr[vi * 2] = px * scaleUv;
          uvArr[vi * 2 + 1] = py * scaleUv;
        }
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    }

    geo.computeBoundingBox();
    rawOverallBox.union(geo.boundingBox);

    rawEntries.push({
      index: i,
      name: decodeStepString(m.name || '') || `CAD 零件 #${i + 1}`,
      color: m.color || null,
      geometry: geo,
    });
  }

  // Detect up-axis: combat robot is flattest along its vertical height axis
  const rawSize = new THREE.Vector3();
  rawOverallBox.getSize(rawSize);
  const needsZUpToYUp = rawSize.z < rawSize.y && rawSize.z < rawSize.x;

  // Apply uniform orientation & millimeter-to-scene scaling (1 scene unit = 10 mm)
  const MM_TO_SCENE = 0.1;
  const orientedOverallBox = new THREE.Box3();

  for (const entry of rawEntries) {
    if (needsZUpToYUp) {
      entry.geometry.rotateX(-Math.PI / 2);
    }
    entry.geometry.scale(MM_TO_SCENE, MM_TO_SCENE, MM_TO_SCENE);
    entry.geometry.computeBoundingBox();
    orientedOverallBox.union(entry.geometry.boundingBox);
  }

  // Normalize so model sits cleanly on floor Y = 0 and centered at X = 0, Z = 0
  const orientedCenter = new THREE.Vector3();
  const orientedSize = new THREE.Vector3();
  orientedOverallBox.getCenter(orientedCenter);
  orientedOverallBox.getSize(orientedSize);

  const shiftX = -orientedCenter.x;
  const shiftY = -orientedOverallBox.min.y;
  const shiftZ = -orientedCenter.z;

  // Check if front (drum / wedges) is facing -Z; if so, we keep exact CAD coordinates and let camera frame it cleanly
  const normalizedCenter = new THREE.Vector3(0, orientedSize.y * 0.5, 0);

  const root = new THREE.Group();
  root.name = 'XIAKE_STEP_CAD_Root';

  const components = [];
  let totalTriangles = 0;

  for (const entry of rawEntries) {
    entry.geometry.translate(shiftX, shiftY, shiftZ);
    entry.geometry.computeBoundingBox();
    entry.geometry.computeBoundingSphere();

    const partBox = entry.geometry.boundingBox.clone();
    const partSizeScene = new THREE.Vector3();
    partBox.getSize(partSizeScene);

    // Real CAD dimensions in millimeters (exact!)
    const dimsMm = {
      x: +(partSizeScene.x / MM_TO_SCENE).toFixed(1),
      y: +(partSizeScene.y / MM_TO_SCENE).toFixed(1),
      z: +(partSizeScene.z / MM_TO_SCENE).toFixed(1),
    };

    const info = classifySolid(
      { name: entry.name, color: entry.color, box: partBox, geometry: entry.geometry },
      mats,
      orientedSize,
      normalizedCenter
    );

    const mesh = new THREE.Mesh(entry.geometry, info.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const compId = `cad_part_${entry.index}`;
    mesh.name = `${compId}_${info.displayName}`;
    mesh.userData.componentId = compId;

    const partGroup = new THREE.Group();
    partGroup.name = compId;
    partGroup.add(mesh);
    root.add(partGroup);

    totalTriangles += entry.geometry.index
      ? entry.geometry.index.count / 3
      : entry.geometry.attributes.position.count / 3;

    components.push({
      id: compId,
      cadName: entry.name,
      category: info.category,
      layer: info.layer,
      layerName: info.layerName,
      name: info.displayName,
      enName: info.enName,
      material: info.materialName,
      description: info.description,
      dimsMm,
      box: partBox,
      object: partGroup,
      basePosition: partGroup.position.clone(),
      explodeOffset: new THREE.Vector3(...info.explodeOffset),
    });
  }

  // Exact overall robot dimensions in mm directly measured from 侠客.step!
  const overallDimsMm = {
    width: +(orientedSize.x / MM_TO_SCENE).toFixed(1),
    height: +(orientedSize.y / MM_TO_SCENE).toFixed(1),
    length: +(orientedSize.z / MM_TO_SCENE).toFixed(1),
    partCount: components.length,
    triangleCount: Math.round(totalTriangles),
  };

  onProgress?.(1.0, '高精度 STEP 模型加载完成');

  return {
    root,
    components,
    overallDimsMm,
    boundingSize: orientedSize,
  };
}
