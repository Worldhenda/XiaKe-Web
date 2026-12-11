import * as THREE from 'three';

/**
 * XIAKE Flagship High-Poly 3D Model Builder
 * Scale: 1 scene unit = 10 mm (so 13.6 units = 136 mm desktop combat robot)
 * Ground plane: Y = 0
 * Front (Drum side): +Z
 * Every circular surface uses 64-128 segments; every armor plate has true thickness & multi-segment bevels.
 */

function createBeveledBox(w, h, d, bevel = 0.08, bevelSegments = 4) {
  const hw = Math.max(0.01, w / 2 - bevel);
  const hh = Math.max(0.01, h / 2 - bevel);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, d - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
    curveSegments: 24,
  });
  geo.center();
  return geo;
}

/**
 * Helper to create a realistic M2.5 countersunk black hex socket bolt
 */
function createHexBolt(mats, radius = 0.14, height = 0.08) {
  const group = new THREE.Group();
  const head = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 0.85, height, 32),
    mats.blackOxideBolt
  );
  head.castShadow = true;
  group.add(head);

  // Inner hex socket ring (visual depth)
  const socket = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, height * 0.45, 6),
    mats.icPlastic
  );
  socket.position.y = height * 0.32;
  group.add(socket);

  return group;
}

/**
 * Helper to apply clean planar top-down UVs to an ExtrudeGeometry lying in X-Z
 */
function applyPlanarXZUVs(geometry, minX, maxX, minZ, maxZ) {
  const pos = geometry.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const spanX = maxX - minX || 1;
  const spanZ = maxZ - minZ || 1;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    uv[i * 2] = (x - minX) / spanX;
    uv[i * 2 + 1] = 1.0 - (z - minZ) / spanZ;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function registerComponent(registry, group, meta) {
  group.name = meta.id;
  group.userData = { ...meta };
  group.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      child.userData.componentId = meta.id;
    }
  });
  registry.push({
    ...meta,
    object: group,
    basePosition: group.position.clone(),
    explodeOffset: new THREE.Vector3(...meta.explodeOffset),
  });
}

/**
 * LAYER 2: Anodized Crimson Top Armor Plate (with front drum notch & corner bolts)
 */
function buildRedTopArmor(mats) {
  const group = new THREE.Group();

  // Outline in 2D (X = width, Y_2d = length Z where +Y_2d is front +Z)
  // Overall width: 9.0 (-4.5 to +4.5), rear Z = -5.4, front arms Z = +5.1, notch Z = +3.1, notch X = ±3.35
  const s = new THREE.Shape();
  const hw = 4.45;
  const rearZ = -5.35;
  const frontZ = 5.05;
  const notchZ = 3.15;
  const notchW = 3.25;
  const r = 0.16;

  s.moveTo(-hw + r, rearZ);
  s.lineTo(hw - r, rearZ);
  s.quadraticCurveTo(hw, rearZ, hw, rearZ + r);
  s.lineTo(hw, frontZ - r);
  s.quadraticCurveTo(hw, frontZ, hw - r, frontZ);
  s.lineTo(notchW + r, frontZ);
  s.quadraticCurveTo(notchW, frontZ, notchW, frontZ - r);
  s.lineTo(notchW, notchZ + r);
  s.quadraticCurveTo(notchW, notchZ, notchW - r, notchZ);
  s.lineTo(-notchW + r, notchZ);
  s.quadraticCurveTo(-notchW, notchZ, -notchW, notchZ + r);
  s.lineTo(-notchW, frontZ - r);
  s.quadraticCurveTo(-notchW, frontZ, -notchW - r, frontZ);
  s.lineTo(-hw + r, frontZ);
  s.quadraticCurveTo(-hw, frontZ, -hw, frontZ - r);
  s.lineTo(-hw, rearZ + r);
  s.quadraticCurveTo(-hw, rearZ, -hw + r, rearZ);

  const thickness = 0.34;
  const bevel = 0.06;
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 5,
    curveSegments: 24,
  });

  // Rotate from XY to XZ (so shape +Y maps to +Z front, extrusion depth maps to +Y up)
  geo.rotateX(Math.PI / 2);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  // Normalize vertical center
  geo.translate(0, -(bb.min.y + bb.max.y) / 2, 0);
  applyPlanarXZUVs(geo, -hw - bevel, hw + bevel, rearZ - bevel, frontZ + bevel);

  const plate = new THREE.Mesh(geo, mats.redTopArmor);
  group.add(plate);

  // Countersunk hex bolts at the 4 corners + 2 front arm tips
  const boltCoords = [
    [-3.95, -4.85],
    [3.95, -4.85],
    [-3.95, 0.2],
    [3.95, 0.2],
    [-3.85, 4.55],
    [3.85, 4.55],
  ];
  for (const [bx, bz] of boltCoords) {
    const bolt = createHexBolt(mats, 0.16, 0.07);
    bolt.position.set(bx, thickness * 0.48, bz);
    group.add(bolt);
  }

  group.position.set(0, 3.16, -0.15);
  return group;
}

/**
 * LAYER 3: Bead-Blasted Matte Black Side Wheel Guards (Left & Right)
 */
function buildSideArmor(mats, side = 1) {
  const group = new THREE.Group();

  // Outer panel with clean bevels
  const len = 8.4;
  const h = 1.48;
  const thick = 0.32;
  const geo = createBeveledBox(thick, h, len, 0.055, 4);

  // Fix side-face planar UVs so chevron decal maps cleanly on the outward X face
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const y = pos.getY(i);
    uv[i * 2] = (z + len / 2) / len;
    uv[i * 2 + 1] = (y + h / 2) / h;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

  const panel = new THREE.Mesh(geo, mats.blackSideArmor);
  group.add(panel);

  // 3 recessed M2.5 hex bolts along the outer face (front, center, rear)
  for (const bz of [-3.65, 0, 3.65]) {
    const bolt = createHexBolt(mats, 0.16, 0.09);
    bolt.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    bolt.position.set(side * (thick * 0.48), 0, bz);
    group.add(bolt);
  }

  group.position.set(side * 6.08, 1.56, -0.95);
  return group;
}

/**
 * LAYER 4A: Front Faceted Weapon Bulkheads & Modular Wedges (Dual Forks + Optional Full Wedge)
 */
function buildFrontProtection(mats) {
  const group = new THREE.Group();

  // Left & Right multi-faceted dark metallic weapon bulkheads (matching reference!)
  for (const side of [-1, 1]) {
    const bhGroup = new THREE.Group();

    // Main faceted housing
    const shape = new THREE.Shape();
    shape.moveTo(-1.1, -1.05);
    shape.lineTo(0.85, -1.05);
    shape.lineTo(1.25, -0.42);
    shape.lineTo(1.25, 0.45);
    shape.lineTo(0.78, 1.05);
    shape.lineTo(-1.1, 1.05);
    shape.closePath();

    const bhGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.92,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.12,
      bevelSegments: 4,
    });
    bhGeo.center();
    bhGeo.rotateY(Math.PI / 2);

    const bhMesh = new THREE.Mesh(bhGeo, mats.blackBulkhead);
    bhGroup.add(bhMesh);

    // Flanged steel bearing ring on inner face
    const bearing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 0.22, 64),
      mats.brushedSteel
    );
    bearing.rotation.z = Math.PI / 2;
    bearing.position.set(-side * 0.56, 0.05, 0.1);
    bhGroup.add(bearing);

    bhGroup.position.set(side * 3.85, 1.72, 4.75);
    group.add(bhGroup);
  }

  // Front lower aluminum bridge rail under the drum
  const frontRail = new THREE.Mesh(
    createBeveledBox(7.2, 0.28, 0.52, 0.04, 3),
    mats.machinedAluminum
  );
  frontRail.position.set(0, 0.46, 5.18);
  group.add(frontRail);

  // Configuration A: Iconic Dual Front Brushed Aluminum Wedges (Forks)
  const dualWedgesGroup = new THREE.Group();
  dualWedgesGroup.name = 'config_dual_wedges';
  for (const side of [-1, 1]) {
    const wShape = new THREE.Shape();
    wShape.moveTo(0, 0);
    wShape.lineTo(2.35, 0);
    wShape.lineTo(2.35, 0.16);
    wShape.lineTo(0.32, 1.18);
    wShape.lineTo(0, 1.18);
    wShape.closePath();

    const wGeo = new THREE.ExtrudeGeometry(wShape, {
      depth: 1.02,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 4,
    });
    wGeo.center();
    wGeo.rotateY(-Math.PI / 2);

    const wedge = new THREE.Mesh(wGeo, mats.machinedAluminum);
    wedge.position.set(side * 3.88, 0.68, 6.22);
    wedge.rotation.y = side * 0.14;
    dualWedgesGroup.add(wedge);

    // Mounting flange connecting wedge to bulkhead
    const tab = new THREE.Mesh(
      createBeveledBox(0.95, 0.22, 0.9, 0.03, 3),
      mats.machinedAluminum
    );
    tab.position.set(side * 3.85, 0.46, 5.15);
    dualWedgesGroup.add(tab);
  }
  group.add(dualWedgesGroup);

  // Configuration B: Full-Width Anti-Horizontal Curved Wedge (hidden by default, toggleable!)
  const fullWedgeGroup = new THREE.Group();
  fullWedgeGroup.name = 'config_full_wedge';
  fullWedgeGroup.visible = false;
  const fwShape = new THREE.Shape();
  fwShape.moveTo(0, 0);
  fwShape.lineTo(2.45, 0);
  fwShape.lineTo(2.45, 0.14);
  fwShape.quadraticCurveTo(1.2, 0.65, 0.15, 1.48);
  fwShape.lineTo(0, 1.48);
  fwShape.closePath();

  const fwGeo = new THREE.ExtrudeGeometry(fwShape, {
    depth: 9.0,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 5,
    curveSegments: 32,
  });
  fwGeo.center();
  fwGeo.rotateY(-Math.PI / 2);
  const fullWedgeMesh = new THREE.Mesh(fwGeo, mats.machinedAluminum);
  fullWedgeMesh.position.set(0, 0.80, 6.18);
  fullWedgeGroup.add(fullWedgeMesh);
  group.add(fullWedgeGroup);

  return group;
}

/**
 * LAYER 4B: CNC Machined Aluminum Chassis Monocoque Frame
 */
function buildChassisFrame(mats) {
  const group = new THREE.Group();

  // Bottom skid plate (true 3.2mm thickness with beveled perimeter)
  const bottomPlate = new THREE.Mesh(
    createBeveledBox(8.6, 0.32, 10.2, 0.05, 4),
    mats.machinedAluminum
  );
  bottomPlate.position.set(0, 0.48, -0.35);
  group.add(bottomPlate);

  // Inner longitudinal chassis walls (housing electronics bay)
  for (const side of [-1, 1]) {
    const innerWall = new THREE.Mesh(
      createBeveledBox(0.32, 2.38, 10.1, 0.04, 3),
      mats.machinedAluminum
    );
    innerWall.position.set(side * 4.18, 1.72, -0.35);
    group.add(innerWall);

    // Diagonal wheel-bay structural truss ribs (matching reference!)
    const ribPositions = [
      { z: -4.85, rotY: side * 0.48, len: 2.35 },
      { z: -0.95, rotY: 0, len: 1.85 },
      { z: 3.15, rotY: -side * 0.44, len: 2.25 },
    ];
    for (const r of ribPositions) {
      const rib = new THREE.Mesh(
        createBeveledBox(r.len, 1.72, 0.24, 0.03, 3),
        mats.machinedAluminum
      );
      rib.position.set(side * 5.08, 1.56, r.z);
      rib.rotation.y = r.rotY;
      group.add(rib);
    }

    // Precision motor axle boss sleeves
    for (const wz of [-3.15, 1.25]) {
      const boss = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.46, 0.36, 48),
        mats.brushedSteel
      );
      boss.rotation.z = Math.PI / 2;
      boss.position.set(side * 4.35, 1.80, wz);
      group.add(boss);
    }
  }

  // Rear structural bulkhead wall
  const rearWall = new THREE.Mesh(
    createBeveledBox(8.6, 2.38, 0.34, 0.04, 4),
    mats.machinedAluminum
  );
  rearWall.position.set(0, 1.72, -5.28);
  group.add(rearWall);

  // Mid bulkhead separating electronics bay from drum bay
  const midWall = new THREE.Mesh(
    createBeveledBox(8.1, 2.24, 0.30, 0.04, 3),
    mats.machinedAluminum
  );
  midWall.position.set(0, 1.66, 2.88);
  group.add(midWall);

  // Rear subtle acrylic telemetry window inset (avoids Faraday cage + adds luxury detail)
  const rearWindow = new THREE.Mesh(
    createBeveledBox(2.6, 0.52, 0.12, 0.02, 2),
    mats.icPlastic
  );
  rearWindow.position.set(0, 1.72, -5.45);
  group.add(rearWindow);

  // Subtle crimson LED status strip inside rear window
  const ledStrip = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 0.08, 0.04),
    new THREE.MeshStandardMaterial({
      color: 0xff2a30,
      emissive: 0xd91820,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    })
  );
  ledStrip.position.set(0, 1.72, -5.50);
  group.add(ledStrip);

  return group;
}

/**
 * LAYER 5: High-Poly Brushed Stainless Steel Drum Weapon Appearance (128 radial segments)
 */
function buildDrumAssembly(mats) {
  const group = new THREE.Group();

  // Lathe profile for ultra-smooth stainless steel drum with precision chamfered ends
  const radius = 1.18;
  const halfLen = 3.05;
  const ch = 0.10;
  const profile = [
    new THREE.Vector2(0.01, -halfLen),
    new THREE.Vector2(radius * 0.72, -halfLen),
    new THREE.Vector2(radius * 0.72, -halfLen + 0.06),
    new THREE.Vector2(radius - ch, -halfLen + 0.06),
    new THREE.Vector2(radius, -halfLen + 0.06 + ch),
    new THREE.Vector2(radius, halfLen - 0.06 - ch),
    new THREE.Vector2(radius - ch, halfLen - 0.06),
    new THREE.Vector2(radius * 0.72, halfLen - 0.06),
    new THREE.Vector2(radius * 0.72, halfLen),
    new THREE.Vector2(0.01, halfLen),
  ];

  // 128 radial segments = perfectly continuous circular silhouette even at macro zoom!
  const drumGeo = new THREE.LatheGeometry(profile, 128);
  drumGeo.rotateZ(Math.PI / 2);
  const drumMesh = new THREE.Mesh(drumGeo, mats.brushedSteel);
  group.add(drumMesh);

  // Two symmetric precision-chamfered stainless tooth bars (signature look from reference)
  for (const angle of [0.35, Math.PI + 0.35]) {
    for (const tx of [-0.95, 0.95]) {
      const tooth = new THREE.Mesh(
        createBeveledBox(1.55, 0.28, 0.44, 0.035, 3),
        mats.brushedSteel
      );
      const rPos = radius + 0.06;
      tooth.position.set(tx, Math.sin(angle) * rPos, Math.cos(angle) * rPos);
      tooth.rotation.x = -angle;
      group.add(tooth);
    }
  }

  // Hardened central stainless axle shaft
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 7.6, 64),
    mats.rfShieldNickel
  );
  shaft.rotation.z = Math.PI / 2;
  group.add(shaft);

  // Precision end spacer collars
  for (const side of [-1, 1]) {
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.46, 0.26, 64),
      mats.blackOxideBolt
    );
    collar.rotation.z = Math.PI / 2;
    collar.position.set(side * 3.22, 0, 0);
    group.add(collar);
  }

  group.position.set(0, 1.76, 4.86);
  return group;
}

/**
 * LAYER 6: Independent High-Poly CNC Wheel + Organic Rubber Tire (96 radial segments)
 */
function buildWheel(mats, side = 1) {
  const group = new THREE.Group();

  const outerR = 1.80;
  const innerR = 1.18;
  const halfW = 0.62;

  // 96-segment LatheGeometry rubber tire with naturally rounded tread shoulders
  const tirePts = [
    new THREE.Vector2(innerR, -halfW * 0.88),
    new THREE.Vector2(outerR - 0.16, -halfW),
    new THREE.Vector2(outerR - 0.05, -halfW * 0.96),
    new THREE.Vector2(outerR - 0.01, -halfW * 0.82),
    new THREE.Vector2(outerR, -halfW * 0.45),
    new THREE.Vector2(outerR, 0),
    new THREE.Vector2(outerR, halfW * 0.45),
    new THREE.Vector2(outerR - 0.01, halfW * 0.82),
    new THREE.Vector2(outerR - 0.05, halfW * 0.96),
    new THREE.Vector2(outerR - 0.16, halfW),
    new THREE.Vector2(innerR, halfW * 0.88),
    new THREE.Vector2(innerR, -halfW * 0.88),
  ];
  const tireGeo = new THREE.LatheGeometry(tirePts, 96);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, mats.rubberTire);
  group.add(tire);

  // CNC Anodized Crimson Aluminum Rim (64 radial segments with stepped dish profile)
  const rimPts = [
    new THREE.Vector2(0.01, -halfW * 0.72),
    new THREE.Vector2(innerR + 0.04, -halfW * 0.72),
    new THREE.Vector2(innerR + 0.04, halfW * 0.86),
    new THREE.Vector2(innerR - 0.14, halfW * 0.86),
    new THREE.Vector2(innerR - 0.18, halfW * 0.48),
    new THREE.Vector2(0.42, halfW * 0.48),
    new THREE.Vector2(0.38, halfW * 0.76),
    new THREE.Vector2(0.01, halfW * 0.76),
  ];
  const rimGeo = new THREE.LatheGeometry(rimPts, 64);
  rimGeo.rotateZ(side > 0 ? -Math.PI / 2 : Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, mats.redAnodizedRim);
  group.add(rim);

  // 6 machined perimeter hub bolts
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const b = createHexBolt(mats, 0.095, 0.08);
    b.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    b.position.set(side * (halfW * 0.50), Math.sin(a) * 0.74, Math.cos(a) * 0.74);
    group.add(b);
  }

  // Center axle lock nut
  const centerNut = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.18, 6),
    mats.blackOxideBolt
  );
  centerNut.rotation.z = Math.PI / 2;
  centerNut.position.set(side * (halfW * 0.76), 0, 0);
  group.add(centerNut);

  return group;
}

/**
 * LAYER 7: Electronics Mounting Carrier, LiPo Battery Pack, Connectors & Wire Harness
 */
function buildElectronicsCarrierAndPower(mats) {
  const group = new THREE.Group();

  // Molded polymer electronics mounting tray
  const tray = new THREE.Mesh(
    createBeveledBox(7.4, 0.18, 7.2, 0.03, 3),
    mats.carrierPolymer
  );
  tray.position.set(0, 0.74, -1.15);
  group.add(tray);

  // Brass hex standoffs for control board & ESP32
  const standoffs = [
    [-2.8, -3.9], [0.2, -3.9], [-2.8, -1.2], [0.2, -1.2],
    [1.1, -3.7], [3.3, -3.7], [1.1, -1.1], [3.3, -1.1],
  ];
  for (const [sx, sz] of standoffs) {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.34, 6),
      mats.brassGearbox
    );
    post.position.set(sx, 0.96, sz);
    group.add(post);
  }

  // LiPo Battery Pack Visual Model (positioned neatly in front-left electronics bay)
  const batGroup = new THREE.Group();
  const batBody = new THREE.Mesh(
    createBeveledBox(4.2, 0.96, 2.05, 0.08, 4),
    mats.batteryWrap
  );
  batGroup.add(batBody);

  // Crimson wrap accent band
  const batBand = new THREE.Mesh(
    createBeveledBox(0.9, 0.99, 2.08, 0.02, 2),
    mats.batteryAccent
  );
  batBand.position.set(-0.85, 0, 0);
  batGroup.add(batBand);

  // JST XHP-3 Balance Connector Housing (matching user's CAD reference!)
  const jst = new THREE.Mesh(
    createBeveledBox(0.58, 0.32, 0.42, 0.02, 2),
    mats.jstCream
  );
  jst.position.set(2.38, 0.05, 0.55);
  batGroup.add(jst);

  batGroup.position.set(-1.35, 1.32, 1.38);
  group.add(batGroup);

  // Smooth 3D curved silicone wire harnesses (Red, Black, Yellow)
  const addWire = (points, mat, r = 0.055) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, r, 16, false), mat);
    group.add(tube);
  };

  addWire([[0.75, 1.35, 1.65], [1.55, 1.48, 1.25], [1.75, 1.38, -0.45], [1.65, 1.32, -1.25]], mats.wireRed);
  addWire([[0.75, 1.22, 1.80], [1.72, 1.36, 1.35], [1.92, 1.28, -0.45], [1.85, 1.24, -1.25]], mats.wireBlack);
  addWire([[0.92, 1.38, 1.92], [1.88, 1.44, 1.45], [2.12, 1.32, -0.35], [2.05, 1.26, -1.15]], mats.wireYellow, 0.04);

  // Signal ribbon wires between ESP32 and Control Board
  addWire([[0.45, 1.40, -2.2], [0.75, 1.56, -2.2], [1.05, 1.42, -2.2]], mats.wireYellow, 0.036);
  addWire([[0.45, 1.40, -2.4], [0.75, 1.54, -2.4], [1.05, 1.42, -2.4]], mats.wireRed, 0.036);
  addWire([[0.45, 1.40, -2.6], [0.75, 1.52, -2.6], [1.05, 1.42, -2.6]], mats.wireBlack, 0.036);

  return group;
}

/**
 * LAYER 8A: Detailed ESP32 Development Board Visual Model
 */
function buildESP32Board(mats) {
  const group = new THREE.Group();

  // Green FR4 PCB substrate with crisp UV silkscreen
  const pcbW = 2.45;
  const pcbL = 4.65;
  const pcbGeo = new THREE.BoxGeometry(pcbW, 0.14, pcbL);
  const pcb = new THREE.Mesh(pcbGeo, mats.esp32Pcb);
  group.add(pcb);

  // Brushed Nickel RF Shield Can (ESP32-WROOM module)
  const shield = new THREE.Mesh(
    createBeveledBox(1.52, 0.28, 1.78, 0.03, 3),
    mats.rfShieldNickel
  );
  shield.position.set(0, 0.21, -0.82);
  group.add(shield);

  // USB-C Metallic Receptacle at rear edge
  const usb = new THREE.Mesh(
    createBeveledBox(0.76, 0.26, 0.56, 0.04, 3),
    mats.rfShieldNickel
  );
  usb.position.set(0, 0.18, 2.15);
  group.add(usb);

  // USB-C dark inner cavity
  const usbSlot = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.12, 0.08),
    mats.icPlastic
  );
  usbSlot.position.set(0, 0.18, 2.42);
  group.add(usbSlot);

  // USB-UART Bridge IC (CP2102 black QFN chip)
  const uartChip = new THREE.Mesh(
    createBeveledBox(0.46, 0.10, 0.46, 0.015, 2),
    mats.icPlastic
  );
  uartChip.position.set(0, 0.12, 1.05);
  group.add(uartChip);

  // Voltage regulator (AMS1117)
  const vreg = new THREE.Mesh(
    createBeveledBox(0.52, 0.12, 0.34, 0.015, 2),
    mats.icPlastic
  );
  vreg.position.set(-0.48, 0.13, 0.48);
  group.add(vreg);

  // EN & BOOT tactile micro-switches
  for (const sx of [-0.62, 0.62]) {
    const swBase = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.10, 0.22), mats.rfShieldNickel);
    swBase.position.set(sx, 0.12, 1.78);
    group.add(swBase);
    const swBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 20), mats.icPlastic);
    swBtn.position.set(sx, 0.19, 1.78);
    group.add(swBtn);
  }

  // Dual rows of black pin headers with gold pins
  for (const px of [-1.02, 1.02]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.22, 3.85), mats.icPlastic);
    rail.position.set(px, 0.18, 0.08);
    group.add(rail);
    for (let i = 0; i < 14; i++) {
      const pin = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.36, 0.045), mats.brassGearbox);
      pin.position.set(px, 0.24, -1.65 + i * 0.265);
      group.add(pin);
    }
  }

  group.position.set(2.18, 1.24, -2.42);
  return group;
}

/**
 * LAYER 8B: Independent N20 Micro Geared Motor Visual Model (64-segment cylindrical can)
 */
function buildN20Motor(mats, side = 1) {
  const group = new THREE.Group();

  // Smooth 64-segment brushed steel cylindrical motor body (12mm x 15mm scale)
  const motorCan = new THREE.Mesh(
    new THREE.CylinderGeometry(0.52, 0.52, 1.48, 64),
    mats.brushedSteel
  );
  motorCan.rotation.z = Math.PI / 2;
  motorCan.position.set(-side * 0.72, 0, 0);
  group.add(motorCan);

  // Rear polymer brush end-cap + dual copper solder terminals
  const endCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.50, 0.48, 0.24, 48),
    mats.icPlastic
  );
  endCap.rotation.z = Math.PI / 2;
  endCap.position.set(-side * 1.54, 0, 0);
  group.add(endCap);

  for (const tz of [-0.22, 0.22]) {
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.14), mats.brassGearbox);
    tab.position.set(-side * 1.72, 0, tz);
    group.add(tab);
  }

  // Precision brass rectangular gearbox housing (10mm x 12mm x 9mm scale)
  const gearbox = new THREE.Mesh(
    createBeveledBox(0.92, 0.94, 1.08, 0.03, 3),
    mats.brassGearbox
  );
  gearbox.position.set(side * 0.48, 0, 0);
  group.add(gearbox);

  // Front output boss collar
  const boss = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.18, 48),
    mats.brassGearbox
  );
  boss.rotation.z = Math.PI / 2;
  boss.position.set(side * 1.02, 0, 0);
  group.add(boss);

  // Hardened stainless output shaft (D-shaft visual)
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.88, 48),
    mats.rfShieldNickel
  );
  shaft.rotation.z = Math.PI / 2;
  shaft.position.set(side * 1.48, 0, 0);
  group.add(shaft);

  group.position.set(side * 2.55, 1.80, -3.15);
  return group;
}

/**
 * LAYER 8C: High-Speed Brushless Weapon Motor Visual Model (Non-functional display)
 */
function buildWeaponMotor(mats) {
  const group = new THREE.Group();

  // Outer anodized gunmetal/black CNC rotor bell (64 radial segments)
  const bellPts = [
    new THREE.Vector2(0.24, -0.78),
    new THREE.Vector2(1.06, -0.78),
    new THREE.Vector2(1.12, -0.70),
    new THREE.Vector2(1.12, 0.68),
    new THREE.Vector2(1.04, 0.78),
    new THREE.Vector2(0.26, 0.78),
  ];
  const bellGeo = new THREE.LatheGeometry(bellPts, 64);
  bellGeo.rotateZ(Math.PI / 2);
  const bell = new THREE.Mesh(bellGeo, mats.blackBulkhead);
  group.add(bell);

  // Machined silver chamfer accent rings on rotor bell
  for (const rx of [-0.62, 0.62]) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.11, 0.035, 16, 64),
      mats.brushedSteel
    );
    ring.rotation.y = Math.PI / 2;
    ring.position.x = rx;
    group.add(ring);
  }

  // Visible internal copper stator coils (glimpsed through bell vents)
  const stator = new THREE.Mesh(
    new THREE.CylinderGeometry(0.86, 0.86, 0.96, 48),
    mats.copperWinding
  );
  stator.rotation.z = Math.PI / 2;
  group.add(stator);

  // Mounting base flange with 4 bolts
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(1.02, 1.06, 0.22, 64),
    mats.machinedAluminum
  );
  base.rotation.z = Math.PI / 2;
  base.position.x = -0.88;
  group.add(base);

  // Precision hardened stainless motor shaft
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 2.35, 48),
    mats.rfShieldNickel
  );
  shaft.rotation.z = Math.PI / 2;
  shaft.position.x = 0.25;
  group.add(shaft);

  group.position.set(2.15, 1.72, 1.38);
  return group;
}

/**
 * LAYER 8D: Independent Control Board Visual Model (PCB + MCU + Capacitors + Connectors)
 */
function buildControlBoard(mats) {
  const group = new THREE.Group();

  // Deep slate-teal FR4 PCB
  const pcbW = 3.25;
  const pcbL = 3.15;
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(pcbW, 0.14, pcbL), mats.controlPcb);
  group.add(pcb);

  // Central LQFP Microcontroller IC with metallic gull-wing pin rows
  const mcu = new THREE.Mesh(createBeveledBox(0.95, 0.14, 0.95, 0.02, 2), mats.icPlastic);
  mcu.position.set(-0.2, 0.14, -0.1);
  group.add(mcu);

  for (const side of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      const pinX = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.055), mats.rfShieldNickel);
      pinX.position.set(-0.2 + side * 0.54, 0.09, -0.1 + i * 0.12);
      group.add(pinX);
      const pinZ = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.04, 0.14), mats.rfShieldNickel);
      pinZ.position.set(-0.2 + i * 0.12, 0.09, -0.1 + side * 0.54);
      group.add(pinZ);
    }
  }

  // 4× Electrolytic Capacitors (blue sleeves + brushed aluminum vented tops)
  const capCoords = [[-1.18, -0.95], [-1.18, -0.22], [-1.18, 0.52], [1.05, -0.85]];
  for (const [cx, cz] of capCoords) {
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.56, 36),
      mats.capacitorBlue
    );
    cap.position.set(cx, 0.35, cz);
    group.add(cap);
    const capTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.04, 36),
      mats.rfShieldNickel
    );
    capTop.position.set(cx, 0.64, cz);
    group.add(capTop);
  }

  // 3× Cream JST Connector Headers along front edge
  for (const jx of [-0.75, 0.05, 0.85]) {
    const conn = new THREE.Mesh(createBeveledBox(0.56, 0.32, 0.38, 0.02, 2), mats.jstCream);
    conn.position.set(jx, 0.23, 1.24);
    group.add(conn);
  }

  // Power MOSFET stages
  for (const mz of [0.15, 0.68]) {
    const fet = new THREE.Mesh(createBeveledBox(0.42, 0.14, 0.36, 0.015, 2), mats.icPlastic);
    fet.position.set(0.95, 0.14, mz);
    group.add(fet);
  }

  group.position.set(-1.35, 1.24, -2.55);
  return group;
}

/**
 * Main Builder Entry: Constructs the entire XIAKE flagship assembly + 8-layer metadata registry
 */
export function buildXiakeRobot(mats) {
  const root = new THREE.Group();
  root.name = 'XIAKE_Robot_Root';

  const components = [];

  // Layer 2: Red Top Armor
  const redTop = buildRedTopArmor(mats);
  root.add(redTop);
  registerComponent(components, redTop, {
    id: 'red_top_armor',
    layer: 2,
    layerName: '第二层 · 红色顶部装甲',
    name: '阳极氧化红顶装甲',
    enName: 'Anodized Crimson Top Armor',
    material: '6061-T6 铝合金 / 喷砂酒红阳极氧化',
    description: '4.0mm 实心 CNC 铣削装甲板，边缘精密五段倒角，表面浅铣雕刻“侠客”徽标，配 6 颗 12.9 级发黑内六角沉头螺丝。',
    explodeOffset: [0, 5.2, 0],
  });

  // Layer 3: Black Side Armor (Left & Right)
  const sideL = buildSideArmor(mats, -1);
  root.add(sideL);
  registerComponent(components, sideL, {
    id: 'black_side_armor_L',
    layer: 3,
    layerName: '第三层 · 黑色侧面装甲',
    name: '左侧喷砂黑护轮装甲',
    enName: 'Left Bead-Blasted Side Armor',
    material: '6061 铝合金 / 哑光黑喷砂氧化',
    description: '独立侧向防撞护板，带标志性红色三重箭头饰条与三点式沉头锁紧结构，保护侧向双轮组。',
    explodeOffset: [-4.6, 0.6, 0],
  });

  const sideR = buildSideArmor(mats, 1);
  root.add(sideR);
  registerComponent(components, sideR, {
    id: 'black_side_armor_R',
    layer: 3,
    layerName: '第三层 · 黑色侧面装甲',
    name: '右侧喷砂黑护轮装甲',
    enName: 'Right Bead-Blasted Side Armor',
    material: '6061 铝合金 / 哑光黑喷砂氧化',
    description: '对称式独立侧向装甲板，厚重金属倒角与细腻哑光磨砂质感，与主底盘形成严密拼接缝。',
    explodeOffset: [4.6, 0.6, 0],
  });

  // Layer 4: Independent Protection Plates & Chassis Frame
  const frontProt = buildFrontProtection(mats);
  root.add(frontProt);
  registerComponent(components, frontProt, {
    id: 'front_protection',
    layer: 4,
    layerName: '第四层 · 独立外观保护板',
    name: '前置武器座与模块化前铲',
    enName: 'Front Bulkheads & Modular Wedges',
    material: '哑光黑铝合金武器座 / 304 不锈钢前铲',
    description: '多面体切角武器基座配法兰轴承位，支持双前小铲与一体大铲双形态快速切换。',
    explodeOffset: [0, 0.3, 4.4],
  });

  const chassis = buildChassisFrame(mats);
  root.add(chassis);
  registerComponent(components, chassis, {
    id: 'chassis_frame',
    layer: 4,
    layerName: '第四层 · 独立外观保护板',
    name: 'CNC 铝合金一体底盘框架',
    enName: 'CNC Machined Monocoque Chassis',
    material: '6061-T6 铝合金本色精铣',
    description: '高刚性主结构框架，集成轮舱斜向加强筋、电子舱隔板及尾部透波状态窗。',
    explodeOffset: [0, -2.2, 0],
  });

  // Layer 5: Drum Weapon Appearance
  const drum = buildDrumAssembly(mats);
  root.add(drum);
  registerComponent(components, drum, {
    id: 'drum_weapon',
    layer: 5,
    layerName: '第五层 · 滚筒组件外观模型',
    name: '拉丝不锈钢滚筒外观组件',
    enName: 'Brushed Stainless Drum Assembly',
    material: '304 拉丝不锈钢 / 硬化中心轴',
    description: '128 段高精度圆润圆柱主体，表面车削环向拉丝工艺，搭配对称精铣外观齿块（非功能性展示组件）。',
    explodeOffset: [0, 1.8, 7.6],
  });

  // Layer 6: 4× Independent High-Poly Wheel Assemblies
  const wheelDefs = [
    { id: 'wheel_FL', name: '左前独立轮组', side: -1, z: 1.25, off: [-2.4, -0.35, 0.8] },
    { id: 'wheel_RL', name: '左后独立轮组', side: -1, z: -3.15, off: [-2.4, -0.35, -0.8] },
    { id: 'wheel_FR', name: '右前独立轮组', side: 1, z: 1.25, off: [2.4, -0.35, 0.8] },
    { id: 'wheel_RR', name: '右后独立轮组', side: 1, z: -3.15, off: [2.4, -0.35, -0.8] },
  ];
  for (const wd of wheelDefs) {
    const wGroup = buildWheel(mats, wd.side);
    wGroup.position.set(wd.side * 5.05, 1.80, wd.z);
    root.add(wGroup);
    registerComponent(components, wGroup, {
      id: wd.id,
      layer: 6,
      layerName: '第六层 · 轮组外观',
      name: wd.name,
      enName: 'CNC Rim & Rubber Tire Assembly',
      material: '工业硫化哑光橡胶 / 阳极氧化红铝轮毂',
      description: '96 段连续圆润橡胶胎面，内嵌 CNC 红色阳极氧化金属轮毂与 6 颗发黑紧固螺栓，清晰呈现金属与橡胶质感差异。',
      explodeOffset: wd.off,
    });
  }

  // Layer 7: Electronics Carrier, Battery, Connectors & Wire Harness
  const carrier = buildElectronicsCarrierAndPower(mats);
  root.add(carrier);
  registerComponent(components, carrier, {
    id: 'electronics_carrier',
    layer: 7,
    layerName: '第七层 · 电子元件展示层',
    name: '电控托盘、电池与线束模块',
    enName: 'Power Pack, Carrier & Harness',
    material: '工程塑料托盘 / 锂电封装 / JST 接插件',
    description: '独立固定托盘集成黄铜六角铜柱、动力电池外观封装、JST XHP-3 接口及三色硅胶线束（非功能性展示）。',
    explodeOffset: [0, 0.9, 0],
  });

  // Layer 8: Core Electronic Modules (ESP32, 2× N20, High-Speed Motor, Control Board)
  const esp32 = buildESP32Board(mats);
  root.add(esp32);
  registerComponent(components, esp32, {
    id: 'esp32_board',
    layer: 8,
    layerName: '第八层 · 核心电控模块',
    name: 'ESP32 主控开发板',
    enName: 'ESP32 Development Board',
    material: '绿色 FR4 PCB / 镀镍屏蔽罩 / 沉金焊盘',
    description: '真实还原绿色阻焊层走线、金属 RF 屏蔽罩、USB-C 接口、EN/BOOT 微动开关与双排镀金排针。',
    explodeOffset: [1.5, 3.0, -1.2],
  });

  const n20L = buildN20Motor(mats, -1);
  root.add(n20L);
  registerComponent(components, n20L, {
    id: 'n20_motor_L',
    layer: 8,
    layerName: '第八层 · 核心电控模块',
    name: '左侧 N20 微型减速电机',
    enName: 'Left N20 Micro Geared Motor',
    material: '拉丝钢壳 / 黄铜精密减速箱 / 硬化输出轴',
    description: '独立展示的左侧 N20 微型减速电机外观，呈现圆柱金属外壳、黄铜减速箱与 D 型输出轴细节。',
    explodeOffset: [-1.8, 2.2, -2.0],
  });

  const n20R = buildN20Motor(mats, 1);
  root.add(n20R);
  registerComponent(components, n20R, {
    id: 'n20_motor_R',
    layer: 8,
    layerName: '第八层 · 核心电控模块',
    name: '右侧 N20 微型减速电机',
    enName: 'Right N20 Micro Geared Motor',
    material: '拉丝钢壳 / 黄铜精密减速箱 / 硬化输出轴',
    description: '独立展示的右侧 N20 微型减速电机外观，对称布局，配备独立焊片尾盖与金属齿轮箱结构。',
    explodeOffset: [1.8, 2.2, -2.0],
  });

  const weaponMotor = buildWeaponMotor(mats);
  root.add(weaponMotor);
  registerComponent(components, weaponMotor, {
    id: 'weapon_motor',
    layer: 8,
    layerName: '第八层 · 核心电控模块',
    name: '高速武器电机外观模型',
    enName: 'High-Speed Brushless Motor',
    material: '阳极黑 CNC 外转子 / 紫铜定子绕组',
    description: '高精外转子工业电机外观模型，呈现 CNC 车削散热槽、亮银倒角环与内部紫铜绕组质感（非功能性展示）。',
    explodeOffset: [1.8, 2.7, 1.6],
  });

  const ctrlBoard = buildControlBoard(mats);
  root.add(ctrlBoard);
  registerComponent(components, ctrlBoard, {
    id: 'control_board',
    layer: 8,
    layerName: '第八层 · 核心电控模块',
    name: '独立工业控制板',
    enName: 'Dedicated Control Board',
    material: '深蓝绿 FR4 PCB / LQFP 芯片 / 电解电容',
    description: '定制控制板外观模型，包含中央微控芯片、4 颗蓝壳铝顶电解电容、功率管、JST 接口与清晰白色丝印。',
    explodeOffset: [-1.5, 3.0, -0.8],
  });

  // Helper to switch between Dual Wedges and Full Anti-Horizontal Wedge
  const setFrontConfig = (mode) => {
    const dual = frontProt.getObjectByName('config_dual_wedges');
    const full = frontProt.getObjectByName('config_full_wedge');
    if (dual && full) {
      dual.visible = mode === 'dual';
      full.visible = mode === 'full';
    }
  };

  return { root, components, setFrontConfig };
}
