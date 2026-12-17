import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { JerboaTextureLibrary } from './jerboaTextures';

const _mergeDummy = new THREE.Object3D();

function xformGeo(
  geo: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1
): THREE.BufferGeometry {
  _mergeDummy.position.set(x, y, z);
  _mergeDummy.rotation.set(rx, ry, rz);
  _mergeDummy.scale.set(sx, sy, sz);
  _mergeDummy.updateMatrix();
  geo.applyMatrix4(_mergeDummy.matrix);
  return geo;
}

function bakeMergedGeometry(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 1) return parts[0];
  const normalized = parts.map((g) => {
    const res = g.index ? g.toNonIndexed() : g;
    if (!res.attributes.uv) {
      const count = res.attributes.position.count;
      res.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const key of Object.keys(res.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        res.deleteAttribute(key);
      }
    }
    return res;
  });
  const merged = mergeGeometries(normalized, false);
  for (const g of parts) g.dispose();
  for (const g of normalized) {
    if (!parts.includes(g)) g.dispose();
  }
  return merged ?? parts[0];
}

interface SharedTallWallMaterials {
  tallWallConcrete: THREE.MeshStandardMaterial;
  darkRecess: THREE.MeshStandardMaterial;
  hazard: THREE.MeshStandardMaterial;
  solar: THREE.MeshStandardMaterial;
  signFront: THREE.MeshStandardMaterial;
  signBack: THREE.MeshStandardMaterial;
  ledLens: THREE.MeshBasicMaterial;
}

const sharedMatCache = new WeakMap<JerboaTextureLibrary, SharedTallWallMaterials>();

function getSharedObstacleMats(texLib: JerboaTextureLibrary): SharedTallWallMaterials {
  const existing = sharedMatCache.get(texLib);
  if (existing) return existing;

  const created: SharedTallWallMaterials = {
    tallWallConcrete: new THREE.MeshStandardMaterial({
      map: texLib.tallWallConcrete.map,
      normalMap: texLib.tallWallConcrete.normalMap,
      roughnessMap: texLib.tallWallConcrete.roughnessMap,
      roughness: 0.9,
      metalness: 0.05,
    }),
    darkRecess: new THREE.MeshStandardMaterial({
      color: 0x10131a,
      roughness: 0.95,
      metalness: 0.1,
    }),
    hazard: new THREE.MeshStandardMaterial({
      map: texLib.barrierFront,
      normalMap: texLib.barrierNormal,
      roughnessMap: texLib.barrierRoughness,
      roughness: 0.48,
      metalness: 0.25,
    }),
    solar: new THREE.MeshStandardMaterial({
      color: 0x162b4d,
      roughness: 0.22,
      metalness: 0.7,
    }),
    signFront: new THREE.MeshStandardMaterial({
      map: texLib.tallWallSign,
      normalMap: texLib.tallWallSignNormal,
      roughnessMap: texLib.tallWallSignRoughness,
      emissiveMap: texLib.tallWallSign,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.28,
      roughness: 0.42,
      metalness: 0.24,
    }),
    signBack: new THREE.MeshStandardMaterial({
      map: texLib.tallWallSignBack,
      roughness: 0.52,
      metalness: 0.55,
    }),
    ledLens: new THREE.MeshBasicMaterial({ color: 0xfff3d1 }),
  };

  sharedMatCache.set(texLib, created);
  return created;
}

export function buildSkyDome(): {
  skyMesh: THREE.Mesh;
  skyMat: THREE.ShaderMaterial;
  stars: THREE.Points;
  moonGroup: THREE.Group;
} {
  const skyGeo = new THREE.SphereGeometry(135, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      uniform float uTime;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 horizon = vec3(0.118, 0.192, 0.332);
        vec3 midSky = vec3(0.048, 0.074, 0.145);
        vec3 zenith = vec3(0.018, 0.026, 0.052);
        vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.3, h));
        col = mix(col, zenith, smoothstep(0.3, 0.88, h));

        // Crisp arctic aurora ribbons near northern horizon
        float wave = sin(dir.x * 4.5 + uTime * 0.42) * 0.5 + cos(dir.z * 3.8 - uTime * 0.32) * 0.5;
        float auroraMask = smoothstep(0.07, 0.28, h) * (1.0 - smoothstep(0.28, 0.62, h));
        float ribbon = smoothstep(0.12, 0.88, wave * 0.5 + 0.5);
        vec3 auroraCol = mix(
          vec3(0.15, 0.48, 0.58),
          vec3(0.58, 0.32, 0.56),
          sin(uTime * 0.22 + dir.x * 2.2) * 0.5 + 0.5
        );
        col += auroraCol * auroraMask * ribbon * 0.26;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);

  const starCount = 520;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.46;
    const r = 122;
    starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = r * Math.cos(phi) + 4;
    starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xf5f8ff,
    size: 0.78,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.9,
  });
  const stars = new THREE.Points(starGeo, starMat);

  const moonGroup = new THREE.Group();
  moonGroup.position.set(-28, 36, -92);
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(4.5, 24, 20),
    new THREE.MeshBasicMaterial({ color: 0xfff8eb })
  );
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(4.7, 9.2, 32),
    new THREE.MeshBasicMaterial({
      color: 0xa8c8ff,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
    })
  );
  moonGroup.add(moon, halo);

  return { skyMesh, skyMat, stars, moonGroup };
}

export function buildPineTree(
  trunkMat: THREE.Material,
  foliageMat: THREE.Material,
  snowMat: THREE.Material,
  castShadow: boolean
): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 1.25, 9), trunkMat);
  trunk.position.y = 0.625;
  trunk.castShadow = castShadow;
  g.add(trunk);

  const tiers = [
    { y: 1.56, r: 1.15, h: 1.56 },
    { y: 2.38, r: 0.88, h: 1.38 },
    { y: 3.1, r: 0.58, h: 1.1 },
  ];
  for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
    const t = tiers[tIdx];
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 14, 2), foliageMat);
    cone.position.y = t.y;
    cone.castShadow = castShadow;
    cone.receiveShadow = true;
    g.add(cone);

    // Slope-matched 3D snow mantle hugging upper half of each pine tier with scalloped snow edges
    const capH = t.h * 0.54;
    const capR = t.r * 0.54 + 0.032;
    const capGeo = new THREE.ConeGeometry(capR, capH, 14, 2, false);
    const pos = capGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      if (py < -capH * 0.25) {
        const px = pos.getX(i);
        const pz = pos.getZ(i);
        const ang = Math.atan2(pz, px);
        const wave = Math.sin(ang * 5 + tIdx * 1.4) * 0.065 + Math.cos(ang * 3) * 0.035;
        pos.setY(i, py + wave);
      }
    }
    capGeo.computeVertexNormals();

    const snowCap = new THREE.Mesh(capGeo, snowMat);
    // Align cap apex 0.025m above foliage apex so slope hugs branches smoothly
    snowCap.position.y = t.y + t.h * 0.5 + 0.025 - capH * 0.5;
    snowCap.receiveShadow = true;
    g.add(snowCap);
  }

  // Soft snow crown tuft on the very top tip
  const topTuft = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), snowMat);
  topTuft.scale.set(1.0, 0.85, 1.0);
  topTuft.position.y = tiers[2].y + tiers[2].h * 0.5 + 0.03;
  g.add(topTuft);

  return g;
}

function buildSnowDroplet(
  snowMat: THREE.Material,
  rx: number,
  ry: number,
  rz: number,
  seed: number,
  receiveShadow = true
): THREE.Mesh {
  const geo = new THREE.SphereGeometry(1, 18, 12);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const lobe =
      1 +
      Math.sin(ang * 2 + seed) * 0.16 +
      Math.cos(ang * 3 - seed * 1.7) * 0.1 +
      Math.sin(ang * 5 + seed * 0.6) * 0.04;

    if (y < 0) {
      y = y * 0.14;
      const skirt = 1 + (1 + y) * 0.05;
      x *= rx * lobe * skirt;
      z *= rz * lobe * skirt;
    } else {
      const dome = Math.pow(y, 0.82);
      x *= rx * lobe;
      z *= rz * lobe;
      y = dome * ry * (1 + Math.cos(ang * 2 + seed) * 0.08);
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, snowMat);
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

export function buildSnowyRock(
  rockMat: THREE.Material,
  snowMat: THREE.Material,
  seed: number
): THREE.Group {
  const g = new THREE.Group();
  const r1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 1), rockMat);
  r1.scale.set(1.25, 0.72, 1.05);
  r1.position.y = 0.34;
  r1.rotation.set((seed % 3) * 0.2, seed * 0.7, 0.1);
  r1.receiveShadow = true;

  const r2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 1), rockMat);
  r2.scale.set(1.1, 0.68, 0.9);
  r2.position.set(0.55, 0.22, 0.22);
  r2.rotation.y = seed * 1.1;

  const snowTop = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 8), snowMat);
  snowTop.scale.set(1.32, 0.28, 1.08);
  snowTop.position.set(0, 0.64, 0);
  snowTop.receiveShadow = true;

  g.add(r1, r2, snowTop);
  return g;
}

export function buildStreetLamp(
  poleMat: THREE.Material,
  bulbMat: THREE.Material,
  lightPoolMat: THREE.Material,
  side: number
): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.45, 10), poleMat);
  base.position.y = 0.225;

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 5.4, 10), poleMat);
  pole.position.y = 2.7;

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.1, 0.1), poleMat);
  arm.position.set(side > 0 ? -0.72 : 0.72, 5.32, 0);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.34), poleMat);
  housing.position.set(side > 0 ? -1.3 : 1.3, 5.26, 0);

  const lampHead = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.26), bulbMat);
  lampHead.position.set(side > 0 ? -1.3 : 1.3, 5.18, 0);

  // Subtle warm light pool projected onto snow & road shoulder beneath lamp
  const pool = new THREE.Mesh(new THREE.CircleGeometry(3.4, 20), lightPoolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(side > 0 ? -1.35 : 1.35, 0.025, 0);

  g.add(base, pole, arm, housing, lampHead, pool);
  return g;
}

export function buildOverheadArch(
  steelMat: THREE.Material,
  signMat: THREE.Material,
  beaconMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const pillarGeo = new THREE.CylinderGeometry(0.18, 0.24, 6.4, 10);
  const leftPillar = new THREE.Mesh(pillarGeo, steelMat);
  leftPillar.position.set(-4.65, 3.2, 0);
  const rightPillar = new THREE.Mesh(pillarGeo, steelMat);
  rightPillar.position.set(4.65, 3.2, 0);

  const footGeo = new THREE.BoxGeometry(0.62, 0.4, 0.62);
  const leftFoot = new THREE.Mesh(footGeo, steelMat);
  leftFoot.position.set(-4.65, 0.2, 0);
  const rightFoot = new THREE.Mesh(footGeo, steelMat);
  rightFoot.position.set(4.65, 0.2, 0);

  const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.36, 0.48), steelMat);
  crossBeam.position.set(0, 6.25, 0);

  const signPlate = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.45, 0.16), signMat);
  signPlate.position.set(0, 6.25, 0.26);

  const beaconGeo = new THREE.SphereGeometry(0.15, 10, 10);
  const b1 = new THREE.Mesh(beaconGeo, beaconMat);
  b1.position.set(-3.4, 6.55, 0.24);
  const b2 = new THREE.Mesh(beaconGeo, beaconMat);
  b2.position.set(0, 7.06, 0.24);
  const b3 = new THREE.Mesh(beaconGeo, beaconMat);
  b3.position.set(3.4, 6.55, 0.24);

  g.add(leftPillar, rightPillar, leftFoot, rightFoot, crossBeam, signPlate, b1, b2, b3);
  return g;
}

export function buildWindTurbine(
  texLib: JerboaTextureLibrary,
  beaconMat: THREE.Material
): { group: THREE.Group; rotor: THREE.Group } {
  const group = new THREE.Group();

  const towerMat = new THREE.MeshStandardMaterial({
    map: texLib.turbineTower.map,
    normalMap: texLib.turbineTower.normalMap,
    roughnessMap: texLib.turbineTower.roughnessMap,
    roughness: 0.65,
    metalness: 0.32,
  });

  const nacelleMat = new THREE.MeshStandardMaterial({
    map: texLib.turbineNacelle.map,
    normalMap: texLib.turbineNacelle.normalMap,
    roughnessMap: texLib.turbineNacelle.roughnessMap,
    roughness: 0.6,
    metalness: 0.35,
  });

  const bladeMat = new THREE.MeshStandardMaterial({
    map: texLib.turbineBlade.map,
    normalMap: texLib.turbineBlade.normalMap,
    roughnessMap: texLib.turbineBlade.roughnessMap,
    roughness: 0.48,
    metalness: 0.12,
  });

  const basePadMat = new THREE.MeshStandardMaterial({
    map: texLib.tallWallConcrete.map,
    normalMap: texLib.tallWallConcrete.normalMap,
    roughnessMap: texLib.tallWallConcrete.roughnessMap,
    roughness: 0.9,
    metalness: 0.05,
  });

  // 1. Reinforced Concrete Pedestal
  const basePad = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, 0.8, 12), basePadMat);
  basePad.position.y = 0.4;
  group.add(basePad);

  // 2. Tapered Steel Tower
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.64, 15.5, 14), towerMat);
  tower.position.y = 8.15;
  group.add(tower);

  // 3. Nacelle Housing + Cooling Fin + Aviation Strobe Beacon
  const nacelle = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.05, 2.55), nacelleMat);
  nacelle.position.set(0, 16.05, -0.45);
  group.add(nacelle);

  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), beaconMat);
  strobe.position.set(0, 16.72, -1.2);
  group.add(strobe);

  // 4. Rotor Hub + Nose Spinner + 3 Tapered Fiberglass Blades
  const rotor = new THREE.Group();
  rotor.position.set(0, 16.05, 0.95);

  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.25, 14), nacelleMat);
  spinner.rotation.x = Math.PI / 2;
  spinner.position.z = 0.35;
  rotor.add(spinner);

  // Custom tapered blade geometry with clean vertical UVs (0 at tip -> 1 at root)
  const bladeGeo = new THREE.BoxGeometry(0.42, 5.4, 0.11, 1, 6, 1);
  const posAttr = bladeGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const y = posAttr.getY(i);
    // y spans -2.7 .. +2.7; normalize t from 0 (root) to 1 (tip)
    const t = (y + 2.7) / 5.4;
    const taper = THREE.MathUtils.lerp(1.0, 0.28, t);
    posAttr.setX(i, posAttr.getX(i) * taper);
    posAttr.setZ(i, posAttr.getZ(i) * THREE.MathUtils.lerp(1.2, 0.35, t));
  }
  bladeGeo.computeVertexNormals();

  for (let b = 0; b < 3; b++) {
    const pivot = new THREE.Group();
    pivot.rotation.z = (b * Math.PI * 2) / 3;

    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.y = 2.85;
    blade.rotation.y = 0.18; // realistic aerodynamic pitch angle
    pivot.add(blade);

    rotor.add(pivot);
  }

  group.add(rotor);
  return { group, rotor };
}

export function buildBarrierObstacle(
  texLib: JerboaTextureLibrary,
  contactShadowGeo: THREE.BufferGeometry,
  contactShadowMat: THREE.Material,
  poleMat: THREE.Material,
  concreteMat: THREE.Material,
  snowMat: THREE.Material,
  beaconMat: THREE.Material,
  castShadow: boolean
): THREE.Group {
  const g = new THREE.Group();

  const shadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  shadow.name = 'contact_shadow';
  shadow.scale.set(1.35, 1, 0.9);
  shadow.position.y = 0.02;
  g.add(shadow);

  const frontMat = new THREE.MeshStandardMaterial({
    map: texLib.barrierFront,
    normalMap: texLib.barrierNormal,
    roughnessMap: texLib.barrierRoughness,
    roughness: 0.45,
    metalness: 0.3,
  });
  const sideMat = new THREE.MeshStandardMaterial({
    map: texLib.barrierSide,
    roughness: 0.52,
    metalness: 0.45,
  });
  const topMat = new THREE.MeshStandardMaterial({
    map: texLib.barrierTop,
    roughness: 0.58,
    metalness: 0.4,
  });

  // Multi-side materials: [+X, -X, +Y, -Y, +Z, -Z]
  const plank = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.7, 0.46), [
    sideMat,
    sideMat,
    topMat,
    sideMat,
    frontMat,
    frontMat,
  ]);
  plank.position.y = 0.64;
  plank.castShadow = castShadow;
  plank.receiveShadow = true;
  g.add(plank);

  // Small sculpted snow droplet on barrier top rail (keeps steel diamond tread exposed)
  const railSnow = buildSnowDroplet(snowMat, 0.34, 0.075, 0.17, 1.8);
  railSnow.position.set(-0.24, 0.99, 0.02);
  g.add(railSnow);

  // Steel posts, weighted concrete base feet & warning beacons
  const postGeo = new THREE.BoxGeometry(0.14, 1.08, 0.16);
  const footGeo = new THREE.BoxGeometry(0.26, 0.22, 0.66);
  const beaconGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.11, 8);
  for (const sx of [-0.76, 0.76]) {
    const foot = new THREE.Mesh(footGeo, concreteMat);
    foot.position.set(sx, 0.11, 0);
    foot.castShadow = castShadow;
    const post = new THREE.Mesh(postGeo, poleMat);
    post.position.set(sx, 0.56, 0);
    post.castShadow = castShadow;
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(sx, 1.15, 0);
    g.add(foot, post, beacon);
  }

  return g;
}

export function buildShippingContainerObstacle(
  texLib: JerboaTextureLibrary,
  variantIndex: number,
  contactShadowGeo: THREE.BufferGeometry,
  contactShadowMat: THREE.Material,
  snowMat: THREE.Material,
  beaconMat: THREE.Material,
  castShadow: boolean
): THREE.Group {
  const g = new THREE.Group();
  const variant = texLib.containerVariants[variantIndex % texLib.containerVariants.length];

  const shadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  shadow.name = 'contact_shadow';
  shadow.scale.set(1.75, 1, 3.1);
  shadow.position.y = 0.02;
  g.add(shadow);

  const sideMat = new THREE.MeshStandardMaterial({
    map: variant.side,
    normalMap: variant.sideNormal,
    roughnessMap: variant.roughness,
    roughness: 0.62,
    metalness: 0.52,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    map: variant.door,
    normalMap: variant.doorNormal,
    roughnessMap: variant.roughness,
    roughness: 0.58,
    metalness: 0.55,
  });
  const topMat = new THREE.MeshStandardMaterial({
    map: variant.top,
    normalMap: variant.topNormal,
    roughnessMap: variant.roughness,
    roughness: 0.6,
    metalness: 0.52,
  });

  // 2.06m wide x 2.72m tall x 3.85m long (unjumpable!)
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.06, 2.72, 3.85), [
    sideMat,
    sideMat,
    topMat,
    sideMat,
    doorMat,
    doorMat,
  ]);
  body.position.y = 1.36;
  body.castShadow = castShadow;
  body.receiveShadow = true;
  g.add(body);

  // Separate pillowy 3D snow droplets perched organically on corrugated steel roof
  const roofSnowFront = buildSnowDroplet(snowMat, 0.58, 0.14, 0.88, 2.1 + variantIndex);
  roofSnowFront.position.set(0.28, 2.72, 0.78);
  const roofSnowRear = buildSnowDroplet(snowMat, 0.66, 0.17, 1.02, 4.7 + variantIndex);
  roofSnowRear.position.set(-0.22, 2.72, -0.82);
  g.add(roofSnowFront, roofSnowRear);

  // Corner steel frame rails & top clearance warning beacons
  const frameMat = new THREE.MeshStandardMaterial({
    map: texLib.steelPole.map,
    normalMap: texLib.steelPole.normalMap,
    roughness: 0.5,
    metalness: 0.65,
  });
  const postGeo = new THREE.BoxGeometry(0.11, 2.76, 0.11);
  for (const cx of [-1.01, 1.01]) {
    for (const cz of [-1.9, 1.9]) {
      const post = new THREE.Mesh(postGeo, frameMat);
      post.position.set(cx, 1.38, cz);
      g.add(post);
    }
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.14), beaconMat);
    beacon.position.set(cx * 0.88, 2.78, 1.9);
    g.add(beacon);
  }

  return g;
}

export function buildTallWallObstacle(
  texLib: JerboaTextureLibrary,
  contactShadowGeo: THREE.BufferGeometry,
  contactShadowMat: THREE.Material,
  poleMat: THREE.Material,
  snowMat: THREE.Material,
  beaconMat: THREE.Material,
  castShadow: boolean
): THREE.Group {
  // Merged-geometry "ОБЪЕЗД" blockade: identical 53-part silhouette rendered in 9 draw calls!
  const g = new THREE.Group();
  const mats = getSharedObstacleMats(texLib);

  const shadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  shadow.name = 'contact_shadow';
  shadow.scale.set(1.85, 1, 1.2);
  shadow.position.y = 0.02;
  g.add(shadow);

  // 1. Concrete parts merged (tapered Jersey base + upper concrete collar)
  const lowerGeo = new THREE.BoxGeometry(2.14, 0.92, 0.98, 1, 3, 1);
  const lPos = lowerGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < lPos.count; i++) {
    const py = lPos.getY(i);
    const pz = lPos.getZ(i);
    const t = THREE.MathUtils.clamp((py + 0.46) / 0.92, 0, 1);
    const zScale = t < 0.28 ? 1.0 : THREE.MathUtils.lerp(1.0, 0.65, (t - 0.28) / 0.72);
    lPos.setZ(i, pz * zScale);
  }
  lowerGeo.computeVertexNormals();
  const concreteMesh = new THREE.Mesh(
    bakeMergedGeometry([
      xformGeo(lowerGeo, 0, 0.46, 0),
      xformGeo(new THREE.BoxGeometry(1.98, 0.52, 0.62), 0, 1.18, 0),
    ]),
    mats.tallWallConcrete
  );
  concreteMesh.castShadow = castShadow;
  concreteMesh.receiveShadow = true;
  g.add(concreteMesh);

  // 2. Dark recessed forklift pockets merged
  const recessParts = [-0.54, 0.54].map((fx) =>
    xformGeo(new THREE.BoxGeometry(0.36, 0.16, 1.0), fx, 0.1, 0)
  );
  g.add(new THREE.Mesh(bakeMergedGeometry(recessParts), mats.darkRecess));

  // 3. High-visibility hazard bumper rail + twin vertical delineator paddles merged
  const hazardParts: THREE.BufferGeometry[] = [
    xformGeo(new THREE.BoxGeometry(2.08, 0.22, 0.1), 0, 0.94, 0.36),
    xformGeo(new THREE.BoxGeometry(0.16, 0.62, 0.08), -0.96 * 1.16, 1.16, 0.3),
    xformGeo(new THREE.BoxGeometry(0.16, 0.62, 0.08), 0.96 * 1.16, 1.16, 0.3),
  ];
  const hazardMesh = new THREE.Mesh(bakeMergedGeometry(hazardParts), mats.hazard);
  hazardMesh.castShadow = castShadow;
  g.add(hazardMesh);

  // 4. All 36 galvanized steel gantry scaffold / lattice / bezel / visor / light-arm parts merged into ONE mesh!
  const steelParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.68, 0, 0.68]) {
    steelParts.push(xformGeo(new THREE.BoxGeometry(0.11, 0.32, 0.06), sx, 0.88, 0.34));
  }
  for (const hx of [-0.64, 0.64]) {
    steelParts.push(xformGeo(new THREE.TorusGeometry(0.075, 0.02, 6, 12, Math.PI), hx, 1.44, -0.1));
  }
  steelParts.push(xformGeo(new THREE.BoxGeometry(1.94, 0.07, 0.1), 0, 1.76, 0.16));
  for (let bx = -0.78; bx <= 0.79; bx += 0.26) {
    steelParts.push(xformGeo(new THREE.BoxGeometry(0.045, 0.34, 0.05), bx, 1.6, 0.16));
  }

  const beaconParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.96, 0.96]) {
    steelParts.push(
      xformGeo(new THREE.BoxGeometry(0.28, 0.06, 0.28), sx, 1.47, 0.04),
      xformGeo(new THREE.BoxGeometry(0.14, 1.38, 0.16), sx, 2.13, 0.04),
      xformGeo(new THREE.BoxGeometry(0.075, 0.86, 0.075), sx, 1.88, -0.15, 0.48),
      xformGeo(new THREE.CylinderGeometry(0.032, 0.04, 0.16, 8), sx, 2.88, 0.04),
      xformGeo(new THREE.TorusGeometry(0.105, 0.015, 6, 12), sx, 3.01, 0.04),
      xformGeo(new THREE.BoxGeometry(0.06, 1.38, 0.06), sx * 1.15, 0.72, 0.22)
    );
    beaconParts.push(xformGeo(new THREE.CylinderGeometry(0.08, 0.095, 0.16, 10), sx, 3.0, 0.04));
  }

  // Junction box, conduit, top beam, solar frame, bezel rails, corner brackets, visor
  steelParts.push(
    xformGeo(new THREE.BoxGeometry(0.2, 0.32, 0.16), -1.05, 1.84, 0.06),
    xformGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.88, 8), -1.05, 2.38, 0.04),
    xformGeo(new THREE.BoxGeometry(2.14, 0.1, 0.14), 0, 2.8, 0.04),
    xformGeo(new THREE.BoxGeometry(0.66, 0.05, 0.42), 0, 2.9, 0.02, 0.38),
    xformGeo(new THREE.BoxGeometry(2.14, 0.06, 0.14), 0, 2.7, 0.26),
    xformGeo(new THREE.BoxGeometry(2.14, 0.06, 0.14), 0, 1.8, 0.26),
    xformGeo(new THREE.BoxGeometry(0.06, 0.96, 0.14), -1.04, 2.25, 0.26),
    xformGeo(new THREE.BoxGeometry(0.06, 0.96, 0.14), 1.04, 2.25, 0.26),
    xformGeo(new THREE.BoxGeometry(2.16, 0.055, 0.28), 0, 2.74, 0.34, 0.14)
  );
  for (const bx of [-0.94, 0.94]) {
    for (const by of [1.96, 2.52]) {
      steelParts.push(xformGeo(new THREE.BoxGeometry(0.14, 0.09, 0.24), bx, by, 0.14));
    }
  }

  const lensParts: THREE.BufferGeometry[] = [];
  for (const lx of [-0.56, 0.56]) {
    steelParts.push(
      xformGeo(new THREE.BoxGeometry(0.05, 0.05, 0.24), lx, 2.72, 0.44),
      xformGeo(new THREE.BoxGeometry(0.24, 0.07, 0.14), lx, 2.7, 0.56, 0.45)
    );
    lensParts.push(xformGeo(new THREE.BoxGeometry(0.2, 0.025, 0.1), lx, 2.67, 0.55, 0.45));
  }

  const steelMergedMesh = new THREE.Mesh(bakeMergedGeometry(steelParts), poleMat);
  steelMergedMesh.castShadow = castShadow;
  g.add(steelMergedMesh);

  g.add(
    new THREE.Mesh(bakeMergedGeometry(beaconParts), beaconMat),
    new THREE.Mesh(bakeMergedGeometry(lensParts), mats.ledLens)
  );

  // 5. Tilted solar battery panel
  const solarPanel = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.055, 0.35), mats.solar);
  solarPanel.position.set(0, 2.91, 0.02);
  solarPanel.rotation.x = 0.38;
  g.add(solarPanel);

  // 6. Multi-sided Retroreflective "ОБЪЕЗД" Signboard
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.9, 0.1), [
    poleMat,
    poleMat,
    poleMat,
    poleMat,
    mats.signFront,
    mats.signBack,
  ]);
  signBoard.position.set(0, 2.25, 0.26);
  signBoard.castShadow = castShadow;
  signBoard.receiveShadow = true;
  g.add(signBoard);

  // 7. Merged snow droplets resting on visor & lower concrete ledge
  const snowLeft = buildSnowDroplet(snowMat, 0.4, 0.085, 0.13, 0.9);
  const snowRight = buildSnowDroplet(snowMat, 0.3, 0.07, 0.11, 3.1);
  const snowLedge = buildSnowDroplet(snowMat, 0.36, 0.08, 0.14, 5.2);
  const mergedSnow = new THREE.Mesh(
    bakeMergedGeometry([
      xformGeo(snowLeft.geometry, -0.38, 2.77, 0.33),
      xformGeo(snowRight.geometry, 0.42, 2.77, 0.33),
      xformGeo(snowLedge.geometry, 0.32, 1.44, 0.16),
    ]),
    snowMat
  );
  mergedSnow.receiveShadow = true;
  g.add(mergedSnow);

  return g;
}

export function buildRollingLogObstacle(
  texLib: JerboaTextureLibrary,
  contactShadowGeo: THREE.BufferGeometry,
  contactShadowMat: THREE.Material,
  castShadow: boolean
): { group: THREE.Group; rollPivot: THREE.Group } {
  const group = new THREE.Group();

  const shadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  shadow.name = 'contact_shadow';
  shadow.scale.set(1.65, 1, 0.98);
  shadow.position.y = 0.02;
  group.add(shadow);

  const barkMat = new THREE.MeshStandardMaterial({
    map: texLib.bark.map,
    normalMap: texLib.bark.normalMap,
    roughnessMap: texLib.bark.roughnessMap,
    roughness: 0.9,
    metalness: 0.03,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    map: texLib.woodRing.map,
    normalMap: texLib.woodRing.normalMap,
    roughnessMap: texLib.woodRing.roughnessMap,
    roughness: 0.78,
    metalness: 0.04,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    map: texLib.steelPole.map,
    normalMap: texLib.steelPole.normalMap,
    roughness: 0.55,
    metalness: 0.72,
    color: 0x8b6a58,
    side: THREE.DoubleSide,
  });

  const rollPivot = new THREE.Group();
  rollPivot.position.y = 0.5;

  // Main organic timber trunk (zero snow on rolling log)
  const trunkGeo = new THREE.CylinderGeometry(0.47, 0.5, 1.98, 20, 6, false);
  const tPos = trunkGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    const px = tPos.getX(i);
    const py = tPos.getY(i);
    const pz = tPos.getZ(i);
    const r = Math.hypot(px, pz);
    if (r > 0.25) {
      const ang = Math.atan2(pz, px);
      const bump = 1 + Math.sin(ang * 5 + py * 3.2) * 0.035 + Math.cos(ang * 3 - py * 2.1) * 0.02;
      tPos.setX(i, px * bump);
      tPos.setZ(i, pz * bump);
    }
  }
  trunkGeo.computeVertexNormals();

  const logMesh = new THREE.Mesh(trunkGeo, [barkMat, ringMat, ringMat]);
  logMesh.rotation.z = Math.PI / 2;
  logMesh.castShadow = castShadow;
  logMesh.receiveShadow = true;
  rollPivot.add(logMesh);

  // Twin forged iron logging bands + prominent lumber clamp cleat so rotation is super clear
  const bandGeo = new THREE.CylinderGeometry(0.51, 0.51, 0.08, 20, 1, true);
  for (const bx of [-0.6, 0.54]) {
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.rotation.z = Math.PI / 2;
    band.position.x = bx;
    rollPivot.add(band);
  }
  const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.12), bandMat);
  cleat.position.set(0, 0.505, 0);
  rollPivot.add(cleat);

  // Asymmetric sawn branch stubs so physical rolling progression is unmistakable
  const stubs = [
    { x: -0.44, angle: 0.55, tilt: 0.24 },
    { x: 0.36, angle: 3.25, tilt: -0.28 },
  ];
  for (const s of stubs) {
    const stubPivot = new THREE.Group();
    stubPivot.rotation.x = s.angle;
    const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.155, 0.26, 9), [barkMat, ringMat, barkMat]);
    stub.position.set(s.x, 0.5, 0);
    stub.rotation.z = s.tilt;
    stub.castShadow = castShadow;
    stubPivot.add(stub);
    rollPivot.add(stubPivot);
  }

  group.add(rollPivot);
  return { group, rollPivot };
}

export function buildTrafficConeObstacle(
  texLib: JerboaTextureLibrary,
  contactShadowGeo: THREE.BufferGeometry,
  contactShadowMat: THREE.Material,
  snowMat: THREE.Material,
  castShadow: boolean
): THREE.Group {
  const g = new THREE.Group();

  const shadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  shadow.name = 'contact_shadow';
  shadow.scale.set(1.45, 1, 0.9);
  shadow.position.y = 0.02;
  g.add(shadow);

  const coneMat = new THREE.MeshStandardMaterial({
    map: texLib.trafficCone.map,
    normalMap: texLib.trafficCone.normalMap,
    roughnessMap: texLib.trafficCone.roughnessMap,
    roughness: 0.42,
    metalness: 0.12,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    map: texLib.tallWallConcrete.map,
    roughness: 0.88,
    metalness: 0.08,
    color: 0x222630,
  });
  const barMat = new THREE.MeshStandardMaterial({
    map: texLib.barrierFront,
    roughness: 0.45,
    metalness: 0.25,
  });

  // Twin weighted 3D highway cones with octagonal rubber bases & small snow tip droplets
  const baseGeo = new THREE.BoxGeometry(0.68, 0.11, 0.68);
  const collarGeo = new THREE.CylinderGeometry(0.27, 0.31, 0.08, 14);
  const coneGeo = new THREE.CylinderGeometry(0.095, 0.27, 0.86, 16);

  for (const cx of [-0.54, 0.54]) {
    const base = new THREE.Mesh(baseGeo, rubberMat);
    base.position.set(cx, 0.055, 0);
    base.castShadow = castShadow;
    base.receiveShadow = true;

    const collar = new THREE.Mesh(collarGeo, rubberMat);
    collar.position.set(cx, 0.13, 0);

    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(cx, 0.58, 0);
    cone.castShadow = castShadow;
    cone.receiveShadow = true;

    const tipSnow = buildSnowDroplet(snowMat, 0.085, 0.05, 0.085, cx * 2.1);
    tipSnow.position.set(cx + 0.01, 1.0, 0);

    g.add(base, collar, cone, tipSnow);
  }

  // Striped warning crossbar linking both cones
  const crossBar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 0.1), barMat);
  crossBar.position.set(0, 0.72, 0.12);
  crossBar.castShadow = castShadow;
  g.add(crossBar);

  return g;
}

export function buildParcelCrateObstacle(
  texLib: JerboaTextureLibrary,
  contactShadowGeo: THREE.BufferGeometry,
  contactShadowMat: THREE.Material,
  snowMat: THREE.Material,
  castShadow: boolean
): THREE.Group {
  const g = new THREE.Group();

  const shadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  shadow.name = 'contact_shadow';
  shadow.scale.set(1.35, 1, 1.15);
  shadow.position.y = 0.02;
  g.add(shadow);

  const palletMat = new THREE.MeshStandardMaterial({
    map: texLib.woodRing.map,
    normalMap: texLib.woodRing.normalMap,
    roughness: 0.85,
    metalness: 0.04,
    color: 0xb68d5e,
  });
  const sideMat = new THREE.MeshStandardMaterial({
    map: texLib.parcelSide,
    normalMap: texLib.parcelNormal,
    roughnessMap: texLib.parcelRoughness,
    roughness: 0.76,
    metalness: 0.06,
  });
  const topMat = new THREE.MeshStandardMaterial({
    map: texLib.parcelTop,
    normalMap: texLib.parcelNormal,
    roughnessMap: texLib.parcelRoughness,
    roughness: 0.72,
    metalness: 0.08,
  });

  // Wooden shipping pallet base
  const runnerGeo = new THREE.BoxGeometry(0.16, 0.12, 1.14);
  for (const px of [-0.46, 0, 0.46]) {
    const runner = new THREE.Mesh(runnerGeo, palletMat);
    runner.position.set(px, 0.06, 0);
    runner.castShadow = castShadow;
    runner.receiveShadow = true;
    g.add(runner);
  }
  const palletTop = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.06, 1.14), palletMat);
  palletTop.position.set(0, 0.14, 0);
  palletTop.castShadow = castShadow;
  palletTop.receiveShadow = true;
  g.add(palletTop);

  // Multi-sided 3D parcel box
  const crate = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.82, 1.04), [
    sideMat,
    sideMat,
    topMat,
    sideMat,
    sideMat,
    sideMat,
  ]);
  crate.position.y = 0.58;
  crate.castShadow = castShadow;
  crate.receiveShadow = true;
  g.add(crate);

  // Off-center sculpted snow droplet mound on parcel lid (leaves tape & label clearly visible)
  const snowDroplet = buildSnowDroplet(snowMat, 0.28, 0.095, 0.24, 3.4);
  snowDroplet.position.set(-0.2, 0.99, -0.14);
  g.add(snowDroplet);

  return g;
}

export function buildJerboaMesh(): {
  group: THREE.Group;
  torso: THREE.Mesh;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  tailGroup: THREE.Group;
  ears: [THREE.Group, THREE.Group];
} {
  const group = new THREE.Group();

  const furMat = new THREE.MeshStandardMaterial({
    color: 0xd6b58d,
    roughness: 0.85,
    metalness: 0.02,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xf4e8d6,
    roughness: 0.9,
    metalness: 0.0,
  });
  const earInnerMat = new THREE.MeshStandardMaterial({
    color: 0xe6a5b2,
    roughness: 0.65,
    metalness: 0.02,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x101014,
    roughness: 0.12,
    metalness: 0.25,
  });
  const tuftBlackMat = new THREE.MeshStandardMaterial({ color: 0x16161a, roughness: 0.8 });
  const tuftWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f7, roughness: 0.85 });

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 20), furMat);
  torso.scale.set(0.92, 0.98, 1.18);
  torso.position.set(0, 0.62, 0);
  torso.castShadow = true;
  group.add(torso);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.35, 18, 16), bellyMat);
  belly.scale.set(0.84, 0.85, 0.95);
  belly.position.set(0, 0.56, -0.1);
  group.add(belly);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.94, -0.28);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 22, 18), furMat);
  head.scale.set(1.04, 0.92, 1.08);
  head.castShadow = true;
  headGroup.add(head);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), earInnerMat);
  nose.position.set(0, -0.02, -0.34);
  headGroup.add(nose);

  const eyeGeo = new THREE.SphereGeometry(0.068, 14, 12);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.2, 0.06, -0.22);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.2, 0.06, -0.22);
  headGroup.add(leftEye, rightEye);

  const createEar = (side: number) => {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.17, 0.21, 0.1);
    earPivot.rotation.set(-0.18, 0, -side * 0.28);

    const outer = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.46, 8, 14), furMat);
    outer.scale.set(0.95, 1, 0.45);
    outer.position.y = 0.26;
    outer.castShadow = true;

    const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.35, 6, 12), earInnerMat);
    inner.scale.set(0.9, 1, 0.35);
    inner.position.set(0, 0.25, -0.025);

    earPivot.add(outer, inner);
    headGroup.add(earPivot);
    return earPivot;
  };
  const leftEar = createEar(-1);
  const rightEar = createEar(1);
  group.add(headGroup);

  const frontPawGeo = new THREE.CapsuleGeometry(0.045, 0.14, 6, 10);
  const fpLeft = new THREE.Mesh(frontPawGeo, bellyMat);
  fpLeft.position.set(-0.16, 0.52, -0.38);
  fpLeft.rotation.x = Math.PI / 3;
  const fpRight = new THREE.Mesh(frontPawGeo, bellyMat);
  fpRight.position.set(0.16, 0.52, -0.38);
  fpRight.rotation.x = Math.PI / 3;
  group.add(fpLeft, fpRight);

  const createHindLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.26, 0.44, 0.12);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.22, 6, 12), furMat);
    thigh.position.set(0, -0.08, 0.04);
    thigh.rotation.x = -0.35;
    thigh.castShadow = true;

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.36, 10), bellyMat);
    shin.position.set(0, -0.26, 0.05);
    shin.rotation.x = 0.25;

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.045, 0.36), bellyMat);
    foot.position.set(0, -0.41, -0.06);
    foot.castShadow = true;

    leg.add(thigh, shin, foot);
    group.add(leg);
    return leg;
  };
  const leftLeg = createHindLeg(-1);
  const rightLeg = createHindLeg(1);

  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0.48, 0.35);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.08, 0.55),
    new THREE.Vector3(0, 0.32, 1.1),
    new THREE.Vector3(0, 0.46, 1.55),
  ]);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 18, 0.032, 8, false), furMat);
  tailMesh.castShadow = true;

  const tuftBlack = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), tuftBlackMat);
  tuftBlack.scale.set(0.9, 0.9, 1.45);
  tuftBlack.position.set(0, 0.48, 1.62);

  const tuftWhite = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), tuftWhiteMat);
  tuftWhite.scale.set(0.85, 0.85, 1.3);
  tuftWhite.position.set(0, 0.51, 1.74);

  tailGroup.add(tailMesh, tuftBlack, tuftWhite);
  group.add(tailGroup);

  return { group, torso, headGroup, leftLeg, rightLeg, tailGroup, ears: [leftEar, rightEar] };
}

export interface RivalHumanRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  scarfTail: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  mouthMesh: THREE.Mesh;
}

export function buildRivalHumanMesh(
  contactShadowGeo: THREE.BufferGeometry,
  contactShadowMat: THREE.Material,
  castShadow: boolean
): RivalHumanRig {
  // Built facing +Z in local space (matching Mixamo/FBX human orientation)
  // Facing down the track (-Z): rotation.y = Math.PI
  // Facing the jerboa/camera (+Z): rotation.y = 0
  const group = new THREE.Group();

  const shadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  shadow.scale.set(0.88, 1, 0.88);
  shadow.position.y = 0.02;
  group.add(shadow);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.62,
    metalness: 0.08,
  });
  const yokeMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.72,
    metalness: 0.1,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x172033,
    roughness: 0.82,
    metalness: 0.04,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.45,
    metalness: 0.15,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xf6cbb0,
    roughness: 0.6,
    metalness: 0.02,
  });
  const scleraMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.25,
    metalness: 0.0,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.16,
  });
  const teethMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.25,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.12,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.85,
    metalness: 0.02,
  });
  const sneakerMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.52,
    metalness: 0.12,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x0b1220,
    roughness: 0.12,
    metalness: 0.15,
  });
  const metalZipMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    roughness: 0.28,
    metalness: 0.82,
  });

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.96;
  group.add(bodyPivot);

  const torsoGroup = new THREE.Group();
  bodyPivot.add(torsoGroup);

  // Pelvis / Waistband
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.25), pantsMat);
  pelvis.position.y = 0.02;
  pelvis.castShadow = castShadow;
  torsoGroup.add(pelvis);

  // Sculpted Puffer Jacket Torso
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.54, 0.29), jacketMat);
  chest.position.y = 0.36;
  chest.castShadow = castShadow;
  chest.receiveShadow = true;
  torsoGroup.add(chest);

  const shoulderYoke = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.31), yokeMat);
  shoulderYoke.position.y = 0.56;
  shoulderYoke.castShadow = castShadow;
  torsoGroup.add(shoulderYoke);

  // Center front zipper strip & collar
  const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.52, 0.025), metalZipMat);
  zipper.position.set(0, 0.36, 0.15);
  torsoGroup.add(zipper);

  // Warm winter scarf wrapped around neck + trailing scarf tail
  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.055, 8, 16), scarfMat);
  scarfRing.rotation.x = Math.PI / 2;
  scarfRing.position.set(0, 0.67, 0.01);
  torsoGroup.add(scarfRing);

  const scarfTail = new THREE.Group();
  scarfTail.position.set(0.09, 0.64, -0.14);
  const scarfStrip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.38), scarfMat);
  scarfStrip.position.set(0, -0.02, -0.16);
  scarfStrip.rotation.x = -0.25;
  scarfTail.add(scarfStrip);
  torsoGroup.add(scarfTail);

  // Head + Knit Beanie + High-Contrast Expressive Smirking Face (+Z facing)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.72, 0.01);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.092, 0.11, 10), skinMat);
  neck.position.y = 0.04;
  headGroup.add(neck);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.215, 20, 18), skinMat);
  cranium.scale.set(0.96, 1.07, 0.98);
  cranium.position.y = 0.23;
  cranium.castShadow = castShadow;
  headGroup.add(cranium);

  // Nose & Ears
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.075, 8), skinMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.215, 0.215);
  headGroup.add(nose);

  for (const ex of [-0.2, 0.2]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 8), skinMat);
    ear.position.set(ex, 0.22, 0.0);
    headGroup.add(ear);
  }

  // Expressive High-Contrast Eyes (White Sclera + Pupil + Catchlight) & Thick Brows
  for (const sx of [-1, 1]) {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), scleraMat);
    sclera.scale.set(1.0, 1.15, 0.52);
    sclera.position.set(sx * 0.076, 0.255, 0.184);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 10), eyeMat);
    pupil.scale.set(1, 1, 0.65);
    pupil.position.set(sx * 0.076, 0.255, 0.203);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), scleraMat);
    glint.position.set(sx * 0.076 + 0.011, 0.266, 0.215);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.02, 0.024), yokeMat);
    brow.position.set(sx * 0.078, 0.312, 0.19);
    brow.rotation.z = sx * -0.22;
    headGroup.add(sclera, pupil, glint, brow);
  }

  // Expressive talking mouth + bright upper teeth smirk
  const mouthMesh = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.032, 0.024), eyeMat);
  mouthMesh.position.set(0.006, 0.145, 0.194);
  mouthMesh.rotation.z = 0.08;
  headGroup.add(mouthMesh);

  const upperTeeth = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.013, 0.026), teethMat);
  upperTeeth.position.set(0.006, 0.155, 0.196);
  upperTeeth.rotation.z = 0.08;
  headGroup.add(upperTeeth);

  // Knit Winter Beanie raised slightly higher so forehead & eyes stay completely clear
  const beanieCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
    yokeMat
  );
  beanieCap.position.set(0, 0.285, -0.02);
  beanieCap.rotation.x = -0.22;
  beanieCap.castShadow = castShadow;

  const beanieCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.212, 0.215, 0.075, 18), jacketMat);
  beanieCuff.position.set(0, 0.325, -0.02);
  beanieCuff.rotation.x = -0.22;

  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), stripeMat);
  pom.position.set(0, 0.495, -0.085);
  headGroup.add(beanieCap, beanieCuff, pom);

  torsoGroup.add(headGroup);

  // Articulated Arms
  const createArm = (side: -1 | 1): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.31, 0.55, 0);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.22, 6, 10), jacketMat);
    upperArm.position.y = -0.13;
    upperArm.castShadow = castShadow;

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.2, 6, 10), jacketMat);
    forearm.position.set(0, -0.32, 0.07);
    forearm.rotation.x = -0.58;
    forearm.castShadow = castShadow;

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), yokeMat);
    glove.scale.set(0.95, 1.05, 1.2);
    glove.position.set(0, -0.42, 0.16);

    shoulder.add(upperArm, forearm, glove);
    torsoGroup.add(shoulder);
    return shoulder;
  };
  const leftShoulder = createArm(-1);
  const rightShoulder = createArm(1);

  // Articulated Legs (Hip -> Thigh -> Knee -> Shin -> Sneaker)
  const createLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.135, 0.0, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.32, 6, 12), pantsMat);
    thigh.position.y = -0.21;
    thigh.castShadow = castShadow;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.34, 6, 12), pantsMat);
    shin.position.y = -0.21;
    shin.castShadow = castShadow;
    knee.add(shin);

    // Side athletic reflective stripe along shin
    const sideStripe = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.3, 0.03), stripeMat);
    sideStripe.position.set(side * 0.07, -0.2, 0);
    knee.add(sideStripe);

    // Winter Running Sneaker (toe faces +Z)
    const shoeUpper = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.28), sneakerMat);
    shoeUpper.position.set(0, -0.44, 0.055);
    shoeUpper.castShadow = castShadow;

    const shoeSole = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.3), stripeMat);
    shoeSole.position.set(0, -0.495, 0.055);
    knee.add(shoeUpper, shoeSole);

    bodyPivot.add(hip);
    return { hip, knee };
  };

  const leftLegRig = createLeg(-1);
  const rightLegRig = createLeg(1);

  return {
    group,
    bodyPivot,
    torsoGroup,
    headGroup,
    scarfTail,
    leftShoulder,
    rightShoulder,
    leftHip: leftLegRig.hip,
    rightHip: rightLegRig.hip,
    leftKnee: leftLegRig.knee,
    rightKnee: rightLegRig.knee,
    mouthMesh,
  };
}

