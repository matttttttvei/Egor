import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface JerboaTextureLibrary {
  snow: PBRTextureSet;
  snowBank: PBRTextureSet;
  snowCap: PBRTextureSet;
  road: PBRTextureSet;
  curb: PBRTextureSet;
  bark: PBRTextureSet;
  woodRing: PBRTextureSet;
  pineNeedles: PBRTextureSet;
  rock: PBRTextureSet;
  steelPole: PBRTextureSet;
  gantrySign: THREE.CanvasTexture;
  turbineTower: PBRTextureSet;
  turbineBlade: PBRTextureSet;
  turbineNacelle: PBRTextureSet;
  barrierFront: THREE.CanvasTexture;
  barrierSide: THREE.CanvasTexture;
  barrierTop: THREE.CanvasTexture;
  barrierNormal: THREE.CanvasTexture;
  barrierRoughness: THREE.CanvasTexture;
  containerVariants: Array<{
    side: THREE.CanvasTexture;
    door: THREE.CanvasTexture;
    top: THREE.CanvasTexture;
    sideNormal: THREE.CanvasTexture;
    doorNormal: THREE.CanvasTexture;
    topNormal: THREE.CanvasTexture;
    roughness: THREE.CanvasTexture;
  }>;
  tallWallConcrete: PBRTextureSet;
  tallWallSign: THREE.CanvasTexture;
  tallWallSignBack: THREE.CanvasTexture;
  tallWallSignNormal: THREE.CanvasTexture;
  tallWallSignRoughness: THREE.CanvasTexture;
  trafficCone: PBRTextureSet;
  parcelSide: THREE.CanvasTexture;
  parcelTop: THREE.CanvasTexture;
  parcelNormal: THREE.CanvasTexture;
  parcelRoughness: THREE.CanvasTexture;
  coinFace: PBRTextureSet;
  coinRim: PBRTextureSet;
  crystal: PBRTextureSet;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

// Deterministic fast PRNG for crisp repeatable procedural textures
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  options: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    maxAniso: number;
    wrap?: THREE.Wrapping;
  }
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  const wrapMode = options.wrap ?? THREE.RepeatWrapping;
  tex.wrapS = wrapMode;
  tex.wrapT = wrapMode;
  if (options.repeatX !== undefined || options.repeatY !== undefined) {
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  tex.anisotropy = options.maxAniso;
  tex.needsUpdate = true;
  return tex;
}

// Sobel heightmap -> tangent-space normal map
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  options: { repeatX?: number; repeatY?: number; maxAniso: number; wrap?: THREE.Wrapping }
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const [outCanvas, outCtx] = makeCanvas(w, h);
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;

      let nx = -dX;
      let ny = -dY;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return configureTexture(outCanvas, {
    srgb: false,
    repeatX: options.repeatX,
    repeatY: options.repeatY,
    maxAniso: options.maxAniso,
    wrap: options.wrap,
  });
}

function createSnowSet(
  maxAniso: number,
  repeatX: number,
  repeatY: number,
  seed: number
): PBRTextureSet {
  const S = 512;
  const rng = mulberry32(seed);
  const [albedoC, aCtx] = makeCanvas(S, S);
  const [heightC, hCtx] = makeCanvas(S, S);
  const [roughC, rCtx] = makeCanvas(S, S);

  // Base crisp blue-white arctic snow
  aCtx.fillStyle = '#dce8f6';
  aCtx.fillRect(0, 0, S, S);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);

  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, S, S);

  // Seamless wind-carved sastrugi drifts
  for (let i = 0; i < 65; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const w = 90 + rng() * 190;
    const h = 18 + rng() * 44;
    const bright = rng() > 0.42;

    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const g = aCtx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, w * 0.5);
        if (bright) {
          g.addColorStop(0, 'rgba(248, 252, 255, 0.45)');
          g.addColorStop(1, 'rgba(248, 252, 255, 0)');
        } else {
          g.addColorStop(0, 'rgba(155, 182, 214, 0.32)');
          g.addColorStop(1, 'rgba(155, 182, 214, 0)');
        }
        aCtx.save();
        aCtx.translate(x + ox, y + oy);
        aCtx.scale(1, h / w);
        aCtx.translate(-(x + ox), -(y + oy));
        aCtx.fillStyle = g;
        aCtx.fillRect(x + ox - w, y + oy - w, w * 2, w * 2);
        aCtx.restore();

        const hg = hCtx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, w * 0.48);
        hg.addColorStop(0, bright ? 'rgba(235,235,235,0.45)' : 'rgba(55,55,55,0.35)');
        hg.addColorStop(1, 'rgba(128,128,128,0)');
        hCtx.save();
        hCtx.translate(x + ox, y + oy);
        hCtx.scale(1, h / w);
        hCtx.translate(-(x + ox), -(y + oy));
        hCtx.fillStyle = hg;
        hCtx.fillRect(x + ox - w, y + oy - w, w * 2, w * 2);
        hCtx.restore();
      }
    }
  }

  // Fine granular snow crust & ice crystal glints
  for (let i = 0; i < 9000; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const sz = 1 + rng() * 2.2;
    const isGlint = rng() > 0.94;
    if (isGlint) {
      aCtx.fillStyle = 'rgba(255,255,255,0.92)';
      rCtx.fillStyle = 'rgba(45,45,45,0.85)'; // icy sparkle = lower roughness
      hCtx.fillStyle = 'rgba(240,240,240,0.6)';
    } else {
      const shade = rng() > 0.5 ? 'rgba(255,255,255,0.2)' : 'rgba(130,158,192,0.18)';
      aCtx.fillStyle = shade;
      rCtx.fillStyle = rng() > 0.5 ? 'rgba(225,225,225,0.3)' : 'rgba(175,175,175,0.3)';
      hCtx.fillStyle = rng() > 0.5 ? 'rgba(190,190,190,0.25)' : 'rgba(80,80,80,0.25)';
    }
    aCtx.fillRect(x, y, sz, sz);
    rCtx.fillRect(x, y, sz, sz);
    hCtx.fillRect(x, y, sz, sz);
  }

  return {
    map: configureTexture(albedoC, { srgb: true, repeatX, repeatY, maxAniso }),
    normalMap: heightCanvasToNormalTexture(heightC, 2.2, { repeatX, repeatY, maxAniso }),
    roughnessMap: configureTexture(roughC, { srgb: false, repeatX, repeatY, maxAniso }),
  };
}

function createDetailedRoadSet(maxAniso: number): PBRTextureSet {
  const S = 1024;
  const rng = mulberry32(4201);
  const [albedoC, aCtx] = makeCanvas(S, S);
  const [heightC, hCtx] = makeCanvas(S, S);
  const [roughC, rCtx] = makeCanvas(S, S);

  // Rich wet-winter asphalt base
  aCtx.fillStyle = '#20242e';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#b8b8b8';
  rCtx.fillRect(0, 0, S, S);

  // Subtle patched asphalt repairs (wrapped seamlessly across Y)
  for (let i = 0; i < 4; i++) {
    const px = 140 + rng() * 740;
    const py = rng() * S;
    const pw = 65 + rng() * 90;
    const ph = 90 + rng() * 140;
    for (const oy of [-S, 0, S]) {
      aCtx.fillStyle = 'rgba(22, 24, 31, 0.5)';
      aCtx.fillRect(px - pw / 2, py + oy - ph / 2, pw, ph);
      aCtx.strokeStyle = 'rgba(10, 11, 16, 0.78)';
      aCtx.lineWidth = 3;
      aCtx.strokeRect(px - pw / 2, py + oy - ph / 2, pw, ph);

      hCtx.strokeStyle = 'rgba(96, 96, 96, 0.6)';
      hCtx.lineWidth = 3;
      hCtx.strokeRect(px - pw / 2, py + oy - ph / 2, pw, ph);
    }
  }

  // Polished tire tracks aligned to exact 3 lanes (-2.4, 0, +2.4 across 8.1m road)
  const laneCenters = [209, 512, 815];
  for (const cx of laneCenters) {
    for (const wheelOffset of [-50, 50]) {
      const wx = cx + wheelOffset;
      const ag = aCtx.createLinearGradient(wx - 34, 0, wx + 34, 0);
      ag.addColorStop(0, 'rgba(0,0,0,0)');
      ag.addColorStop(0.5, 'rgba(12,14,20,0.45)');
      ag.addColorStop(1, 'rgba(0,0,0,0)');
      aCtx.fillStyle = ag;
      aCtx.fillRect(wx - 34, 0, 68, S);

      // Wet / polished smoother roughness along tire tracks
      const rg = rCtx.createLinearGradient(wx - 34, 0, wx + 34, 0);
      rg.addColorStop(0, 'rgba(110,110,110,0)');
      rg.addColorStop(0.5, 'rgba(65,65,65,0.85)');
      rg.addColorStop(1, 'rgba(110,110,110,0)');
      rCtx.fillStyle = rg;
      rCtx.fillRect(wx - 34, 0, 68, S);
    }
  }

  // Coarse & fine asphalt aggregate grit with gentle micro-height variation
  for (let i = 0; i < 20000; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const sz = rng() > 0.85 ? 3 : rng() > 0.4 ? 2 : 1;
    const bright = rng();
    if (bright > 0.72) {
      aCtx.fillStyle = `rgba(185, 198, 218, ${0.05 + rng() * 0.08})`;
      hCtx.fillStyle = `rgba(148, 148, 148, ${0.28 + rng() * 0.18})`;
    } else if (bright < 0.28) {
      aCtx.fillStyle = `rgba(8, 10, 14, ${0.15 + rng() * 0.14})`;
      hCtx.fillStyle = `rgba(108, 108, 108, ${0.28 + rng() * 0.18})`;
    } else {
      aCtx.fillStyle = `rgba(90, 100, 120, ${0.04 + rng() * 0.05})`;
      hCtx.fillStyle = `rgba(134, 134, 134, 0.2)`;
    }
    aCtx.fillRect(x, y, sz, sz);
    hCtx.fillRect(x, y, sz, sz);
  }

  // Tar-sealed hairline road cracks (wrapped seamlessly across Y)
  for (let c = 0; c < 12; c++) {
    let cx = 100 + rng() * (S - 200);
    let cy = rng() * S;
    const pts: Array<[number, number]> = [[cx, cy]];
    const steps = 5 + Math.floor(rng() * 6);
    for (let s = 0; s < steps; s++) {
      cx += (rng() - 0.5) * 28;
      cy += 16 + rng() * 22;
      pts.push([cx, cy]);
    }
    for (const oy of [-S, 0, S]) {
      aCtx.strokeStyle = 'rgba(8, 9, 13, 0.78)';
      aCtx.lineWidth = 1.6;
      hCtx.strokeStyle = 'rgba(88, 88, 88, 0.75)';
      hCtx.lineWidth = 2;
      aCtx.beginPath();
      hCtx.beginPath();
      pts.forEach(([px, py], idx) => {
        if (idx === 0) {
          aCtx.moveTo(px, py + oy);
          hCtx.moveTo(px, py + oy);
        } else {
          aCtx.lineTo(px, py + oy);
          hCtx.lineTo(px, py + oy);
        }
      });
      aCtx.stroke();
      hCtx.stroke();
    }
  }

  // Frost & wind-blown snow dust along outer road edges
  const leftFrost = aCtx.createLinearGradient(0, 0, 88, 0);
  leftFrost.addColorStop(0, 'rgba(216, 232, 248, 0.58)');
  leftFrost.addColorStop(0.45, 'rgba(185, 206, 230, 0.18)');
  leftFrost.addColorStop(1, 'rgba(185, 206, 230, 0)');
  aCtx.fillStyle = leftFrost;
  aCtx.fillRect(0, 0, 88, S);

  const rightFrost = aCtx.createLinearGradient(S, 0, S - 88, 0);
  rightFrost.addColorStop(0, 'rgba(216, 232, 248, 0.58)');
  rightFrost.addColorStop(0.45, 'rgba(185, 206, 230, 0.18)');
  rightFrost.addColorStop(1, 'rgba(185, 206, 230, 0)');
  aCtx.fillStyle = rightFrost;
  aCtx.fillRect(S - 88, 0, 88, S);

  // Rumble strips along outer shoulders
  for (let y = 0; y < S; y += 32) {
    aCtx.fillStyle = 'rgba(14, 16, 22, 0.52)';
    aCtx.fillRect(42, y, 20, 14);
    aCtx.fillRect(S - 62, y, 20, 14);
    hCtx.fillStyle = 'rgba(92, 92, 92, 0.8)';
    hCtx.fillRect(42, y, 20, 14);
    hCtx.fillRect(S - 62, y, 20, 14);
  }

  // Crisp double-edge shoulder markings
  aCtx.fillStyle = 'rgba(242, 246, 252, 0.9)';
  aCtx.fillRect(74, 0, 14, S);
  aCtx.fillRect(S - 88, 0, 14, S);

  aCtx.fillStyle = 'rgba(245, 190, 82, 0.8)';
  aCtx.fillRect(20, 0, 10, S);
  aCtx.fillRect(S - 30, 0, 10, S);

  rCtx.fillStyle = '#707070';
  rCtx.fillRect(74, 0, 14, S);
  rCtx.fillRect(S - 88, 0, 14, S);

  // Dashed lane dividers centered at x = -1.2m (360px) and x = +1.2m (664px)
  for (let y = 24; y < S; y += 128) {
    for (const lx of [354, 658]) {
      aCtx.fillStyle = 'rgba(242, 246, 252, 0.88)';
      aCtx.fillRect(lx, y, 12, 72);
      hCtx.fillStyle = 'rgba(142, 142, 142, 0.45)';
      hCtx.fillRect(lx, y, 12, 72);
      rCtx.fillStyle = '#686868';
      rCtx.fillRect(lx, y, 12, 72);

      for (let k = 0; k < 4; k++) {
        aCtx.fillStyle = 'rgba(32, 36, 46, 0.42)';
        aCtx.fillRect(lx + rng() * 10, y + rng() * 68, 3, 4);
      }
    }
  }

  return {
    map: configureTexture(albedoC, { srgb: true, repeatX: 1, repeatY: 14, maxAniso }),
    normalMap: heightCanvasToNormalTexture(heightC, 1.15, { repeatX: 1, repeatY: 14, maxAniso }),
    roughnessMap: configureTexture(roughC, { srgb: false, repeatX: 1, repeatY: 14, maxAniso }),
  };
}

function createCurbSet(maxAniso: number): PBRTextureSet {
  const S = 512;
  const rng = mulberry32(991);
  const [albedoC, aCtx] = makeCanvas(S, S);
  const [heightC, hCtx] = makeCanvas(S, S);
  const [roughC, rCtx] = makeCanvas(S, S);

  aCtx.fillStyle = '#5a6270';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#cccccc';
  rCtx.fillRect(0, 0, S, S);

  // Concrete grain
  for (let i = 0; i < 6000; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const v = rng() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(15,18,24,0.18)';
    aCtx.fillStyle = v;
    aCtx.fillRect(x, y, 2, 2);
    hCtx.fillStyle = rng() > 0.5 ? 'rgba(190,190,190,0.22)' : 'rgba(70,70,70,0.22)';
    hCtx.fillRect(x, y, 2, 2);
  }

  // Alternating black/amber-white curb hazard segments + expansion seams
  for (let y = 0; y < S; y += 128) {
    const isLight = (y / 128) % 2 === 0;
    aCtx.fillStyle = isLight ? 'rgba(226, 234, 244, 0.72)' : 'rgba(34, 38, 48, 0.8)';
    aCtx.fillRect(0, y + 6, S, 116);

    // Expansion joint groove
    aCtx.fillStyle = '#151821';
    aCtx.fillRect(0, y, S, 6);
    hCtx.fillStyle = '#181818';
    hCtx.fillRect(0, y, S, 6);
  }

  // Frost dusting on curb edges
  aCtx.fillStyle = 'rgba(230, 240, 252, 0.36)';
  aCtx.fillRect(0, 0, 75, S);

  return {
    map: configureTexture(albedoC, { srgb: true, repeatX: 1, repeatY: 22, maxAniso }),
    normalMap: heightCanvasToNormalTexture(heightC, 2.5, { repeatX: 1, repeatY: 22, maxAniso }),
    roughnessMap: configureTexture(roughC, { srgb: false, repeatX: 1, repeatY: 22, maxAniso }),
  };
}

function createBarkSet(maxAniso: number): PBRTextureSet {
  const S = 512;
  const rng = mulberry32(773);
  const [albedoC, aCtx] = makeCanvas(S, S);
  const [heightC, hCtx] = makeCanvas(S, S);
  const [roughC, rCtx] = makeCanvas(S, S);

  aCtx.fillStyle = '#4e3727';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#8a8a8a';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, S, S);

  // Deep vertical bark ridges, plates & crevices (wrapped cleanly)
  for (let i = 0; i < 240; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const w = 5 + rng() * 16;
    const h = 50 + rng() * 150;
    const isDark = rng() > 0.44;
    aCtx.fillStyle = isDark ? 'rgba(26, 17, 11, 0.78)' : 'rgba(126, 92, 64, 0.62)';
    aCtx.fillRect(x, y, w, h);
    hCtx.fillStyle = isDark ? 'rgba(28, 28, 28, 0.85)' : 'rgba(218, 218, 218, 0.7)';
    hCtx.fillRect(x, y, w, h);
  }

  // Bark knots & mossy lichen patches
  for (let i = 0; i < 28; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 8 + rng() * 15;
    aCtx.fillStyle = i % 3 === 0 ? 'rgba(64, 82, 54, 0.45)' : 'rgba(30, 20, 13, 0.75)';
    aCtx.beginPath();
    aCtx.ellipse(x, y, r * 1.35, r * 0.75, 0, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Rich weathered timber moss & grain highlights (no snow on rolling log bark)
  for (let i = 0; i < 420; i++) {
    const x = rng() * S;
    const y = rng() * S;
    aCtx.fillStyle =
      rng() > 0.35 ? 'rgba(138, 102, 70, 0.42)' : 'rgba(62, 76, 48, 0.32)';
    aCtx.fillRect(x, y, 2 + rng() * 5, 6 + rng() * 14);
  }

  return {
    map: configureTexture(albedoC, { srgb: true, repeatX: 2, repeatY: 2, maxAniso }),
    normalMap: heightCanvasToNormalTexture(heightC, 3.2, { repeatX: 2, repeatY: 2, maxAniso }),
    roughnessMap: configureTexture(roughC, { srgb: false, repeatX: 2, repeatY: 2, maxAniso }),
  };
}

function createWoodRingSet(maxAniso: number): PBRTextureSet {
  const S = 512;
  const rng = mulberry32(314);
  const [albedoC, aCtx] = makeCanvas(S, S);
  const [heightC, hCtx] = makeCanvas(S, S);
  const [roughC, rCtx] = makeCanvas(S, S);

  const cx = S / 2;
  const cy = S / 2;
  aCtx.fillStyle = '#cfA472';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#909090';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#b8b8b8';
  rCtx.fillRect(0, 0, S, S);

  // Darker heartwood center
  const heartGrad = aCtx.createRadialGradient(cx, cy, 8, cx, cy, S * 0.34);
  heartGrad.addColorStop(0, 'rgba(130, 82, 44, 0.65)');
  heartGrad.addColorStop(1, 'rgba(207, 164, 114, 0)');
  aCtx.fillStyle = heartGrad;
  aCtx.fillRect(0, 0, S, S);

  // Concentric growth rings
  for (let r = 8; r < S * 0.47; r += 5 + rng() * 6) {
    aCtx.strokeStyle = `rgba(92, 58, 30, ${0.38 + rng() * 0.35})`;
    aCtx.lineWidth = 1.8 + rng() * 2.2;
    aCtx.beginPath();
    aCtx.arc(cx, cy, r, 0, Math.PI * 2);
    aCtx.stroke();

    hCtx.strokeStyle = 'rgba(72, 72, 72, 0.5)';
    hCtx.lineWidth = 2;
    hCtx.beginPath();
    hCtx.arc(cx, cy, r, 0, Math.PI * 2);
    hCtx.stroke();
  }

  // Radial split cracks
  for (let k = 0; k < 6; k++) {
    const ang = rng() * Math.PI * 2;
    aCtx.strokeStyle = 'rgba(38, 22, 12, 0.85)';
    aCtx.lineWidth = 3.5;
    aCtx.beginPath();
    aCtx.moveTo(cx, cy);
    aCtx.lineTo(cx + Math.cos(ang) * 195, cy + Math.sin(ang) * 195);
    aCtx.stroke();

    hCtx.strokeStyle = 'rgba(20, 20, 20, 0.9)';
    hCtx.lineWidth = 3.5;
    hCtx.beginPath();
    hCtx.moveTo(cx, cy);
    hCtx.lineTo(cx + Math.cos(ang) * 195, cy + Math.sin(ang) * 195);
    hCtx.stroke();
  }

  // Outer bark rim
  aCtx.strokeStyle = '#3b281b';
  aCtx.lineWidth = 26;
  aCtx.beginPath();
  aCtx.arc(cx, cy, S * 0.48, 0, Math.PI * 2);
  aCtx.stroke();

  return {
    map: configureTexture(albedoC, { srgb: true, maxAniso }),
    normalMap: heightCanvasToNormalTexture(heightC, 2.8, { maxAniso }),
    roughnessMap: configureTexture(roughC, { srgb: false, maxAniso }),
  };
}

function createPineNeedlesSet(maxAniso: number): PBRTextureSet {
  const S = 512;
  const rng = mulberry32(551);
  const [albedoC, aCtx] = makeCanvas(S, S);
  const [heightC, hCtx] = makeCanvas(S, S);
  const [roughC, rCtx] = makeCanvas(S, S);

  aCtx.fillStyle = '#193226';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#707070';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, S, S);

  // Rich layered pine needle boughs
  for (let i = 0; i < 2800; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const len = 10 + rng() * 18;
    const ang = -Math.PI / 2 + (rng() - 0.5) * 1.35;
    const frost = rng() > 0.85;
    aCtx.strokeStyle = frost
      ? 'rgba(205, 224, 240, 0.7)'
      : rng() > 0.45
        ? 'rgba(38, 78, 54, 0.88)'
        : 'rgba(16, 40, 28, 0.9)';
    aCtx.lineWidth = 2.2;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    aCtx.stroke();

    hCtx.strokeStyle = frost ? 'rgba(215,215,215,0.6)' : 'rgba(155,155,155,0.5)';
    hCtx.lineWidth = 2;
    hCtx.beginPath();
    hCtx.moveTo(x, y);
    hCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    hCtx.stroke();
  }

  // Natural scalloped snow accumulation draped down the upper boughs of each ConeGeometry tier
  // (ConeGeometry v=1 is apex -> canvas y=0; v=0 is bottom rim -> canvas y=S)
  aCtx.save();
  aCtx.beginPath();
  aCtx.moveTo(0, 0);
  aCtx.lineTo(S, 0);
  const waveSteps = 32;
  for (let i = waveSteps; i >= 0; i--) {
    const px = (i / waveSteps) * S;
    const wave =
      Math.sin((i / waveSteps) * Math.PI * 8) * 34 +
      Math.cos((i / waveSteps) * Math.PI * 14) * 16;
    const py = S * 0.44 + wave;
    aCtx.lineTo(px, py);
  }
  aCtx.closePath();
  const snowGrad = aCtx.createLinearGradient(0, 0, 0, S * 0.52);
  snowGrad.addColorStop(0, '#f4f9ff');
  snowGrad.addColorStop(0.65, '#dfecfa');
  snowGrad.addColorStop(1, 'rgba(215, 232, 248, 0.9)');
  aCtx.fillStyle = snowGrad;
  aCtx.fill();
  aCtx.restore();

  // Soft snow speckles below the snow line on lower needles
  for (let i = 0; i < 650; i++) {
    const x = rng() * S;
    const y = S * 0.35 + rng() * S * 0.48;
    aCtx.fillStyle = 'rgba(235, 244, 255, 0.52)';
    aCtx.beginPath();
    aCtx.arc(x, y, 1.5 + rng() * 3.5, 0, Math.PI * 2);
    aCtx.fill();
  }

  return {
    map: configureTexture(albedoC, {
      srgb: true,
      repeatX: 2,
      repeatY: 1,
      maxAniso,
      wrap: THREE.RepeatWrapping,
    }),
    normalMap: heightCanvasToNormalTexture(heightC, 2.0, {
      repeatX: 2,
      repeatY: 1,
      maxAniso,
      wrap: THREE.RepeatWrapping,
    }),
    roughnessMap: configureTexture(roughC, {
      srgb: false,
      repeatX: 2,
      repeatY: 1,
      maxAniso,
      wrap: THREE.RepeatWrapping,
    }),
  };
}

function createRockSet(maxAniso: number): PBRTextureSet {
  const S = 512;
  const rng = mulberry32(612);
  const [albedoC, aCtx] = makeCanvas(S, S);
  const [heightC, hCtx] = makeCanvas(S, S);
  const [roughC, rCtx] = makeCanvas(S, S);

  aCtx.fillStyle = '#535b68';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#cbcbcb';
  rCtx.fillRect(0, 0, S, S);

  for (let i = 0; i < 160; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 14 + rng() * 44;
    const light = rng() > 0.5;
    aCtx.fillStyle = light ? 'rgba(130, 142, 160, 0.35)' : 'rgba(35, 40, 48, 0.4)';
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();

    hCtx.fillStyle = light ? 'rgba(200, 200, 200, 0.35)' : 'rgba(55, 55, 55, 0.35)';
    hCtx.beginPath();
    hCtx.arc(x, y, r, 0, Math.PI * 2);
    hCtx.fill();
  }

  // Snow patches in rock hollows
  for (let i = 0; i < 35; i++) {
    const x = rng() * S;
    const y = rng() * S * 0.65;
    const r = 16 + rng() * 34;
    aCtx.fillStyle = 'rgba(226, 238, 250, 0.68)';
    aCtx.beginPath();
    aCtx.ellipse(x, y, r * 1.4, r * 0.7, 0, 0, Math.PI * 2);
    aCtx.fill();
  }

  return {
    map: configureTexture(albedoC, { srgb: true, repeatX: 2, repeatY: 2, maxAniso }),
    normalMap: heightCanvasToNormalTexture(heightC, 3.4, { repeatX: 2, repeatY: 2, maxAniso }),
    roughnessMap: configureTexture(roughC, { srgb: false, repeatX: 2, repeatY: 2, maxAniso }),
  };
}

function createSteelPoleSet(maxAniso: number): PBRTextureSet {
  const S = 512;
  const rng = mulberry32(204);
  const [albedoC, aCtx] = makeCanvas(S, S);
  const [heightC, hCtx] = makeCanvas(S, S);
  const [roughC, rCtx] = makeCanvas(S, S);

  aCtx.fillStyle = '#3a404c';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#787878';
  rCtx.fillRect(0, 0, S, S);

  // Brushed vertical metal grain
  for (let i = 0; i < 1200; i++) {
    const x = rng() * S;
    const y = rng() * S;
    aCtx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.09)';
    aCtx.fillRect(x, y, 2, 24 + rng() * 60);
  }

  // Horizontal panel seams & rivet bolts
  for (let y = 64; y < S; y += 128) {
    aCtx.fillStyle = 'rgba(15, 18, 24, 0.7)';
    aCtx.fillRect(0, y, S, 4);
    hCtx.fillStyle = 'rgba(30, 30, 30, 0.9)';
    hCtx.fillRect(0, y, S, 4);

    for (let x = 24; x < S; x += 48) {
      aCtx.fillStyle = '#8c95a6';
      aCtx.beginPath();
      aCtx.arc(x, y - 10, 4, 0, Math.PI * 2);
      aCtx.fill();
      hCtx.fillStyle = '#ececec';
      hCtx.beginPath();
      hCtx.arc(x, y - 10, 4, 0, Math.PI * 2);
      hCtx.fill();
    }
  }

  return {
    map: configureTexture(albedoC, { srgb: true, repeatX: 1, repeatY: 3, maxAniso }),
    normalMap: heightCanvasToNormalTexture(heightC, 2.2, { repeatX: 1, repeatY: 3, maxAniso }),
    roughnessMap: configureTexture(roughC, { srgb: false, repeatX: 1, repeatY: 3, maxAniso }),
  };
}

function createGantrySignTexture(maxAniso: number): THREE.CanvasTexture {
  const W = 1024;
  const H = 256;
  const [c, ctx] = makeCanvas(W, H);

  ctx.fillStyle = '#12243a';
  ctx.fillRect(0, 0, W, H);

  // Reflective border frame
  ctx.strokeStyle = '#e8eff7';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, W - 28, H - 28);

  // Amber highway badge
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(42, 46, 136, 70);
  ctx.fillStyle = '#101218';
  ctx.font = 'bold 38px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('M-01', 110, 82);

  // Highway title
  ctx.fillStyle = '#f5f8fc';
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ARCHIVE · СЕВЕРНЫЙ ТРАКТ', 206, 82);

  // Bottom 3-lane directional chevrons
  ctx.fillStyle = '#9cc2f0';
  ctx.font = 'bold 30px monospace';
  ctx.fillText('▼  ПОЛОСА 1', 120, 185);
  ctx.fillText('▼  ПОЛОСА 2', 420, 185);
  ctx.fillText('▼  ПОЛОСА 3', 720, 185);

  return configureTexture(c, { srgb: true, maxAniso, wrap: THREE.ClampToEdgeWrapping });
}

function createWindTurbineTextures(maxAniso: number): {
  tower: PBRTextureSet;
  blade: PBRTextureSet;
  nacelle: PBRTextureSet;
} {
  // 1. Tower Texture (panel seams, rivets, red aviation warning band, base hatch)
  const S = 512;
  const rng = mulberry32(8801);
  const [tAlb, tACtx] = makeCanvas(S, S);
  const [tHgt, tHCtx] = makeCanvas(S, S);
  const [tRgh, tRCtx] = makeCanvas(S, S);

  tACtx.fillStyle = '#dce3ec';
  tACtx.fillRect(0, 0, S, S);
  tHCtx.fillStyle = '#808080';
  tHCtx.fillRect(0, 0, S, S);
  tRCtx.fillStyle = '#8e8e8e';
  tRCtx.fillRect(0, 0, S, S);

  // Subtle vertical weathering streaks
  for (let i = 0; i < 180; i++) {
    const x = rng() * S;
    const y = rng() * S;
    tACtx.fillStyle = `rgba(110, 126, 145, ${0.06 + rng() * 0.1})`;
    tACtx.fillRect(x, y, 2 + rng() * 5, 30 + rng() * 110);
  }

  // Red & white aviation warning bands near upper section (note V=0 is bottom, V=1 is top in CylinderGeometry)
  tACtx.fillStyle = '#d93829';
  tACtx.fillRect(0, 62, S, 42);
  tACtx.fillRect(0, 146, S, 36);

  // Horizontal bolted tower flange seams
  for (let y = 40; y < S; y += 85) {
    tACtx.fillStyle = 'rgba(70, 82, 96, 0.55)';
    tACtx.fillRect(0, y, S, 3);
    tHCtx.fillStyle = 'rgba(30, 30, 30, 0.9)';
    tHCtx.fillRect(0, y, S, 4);

    for (let x = 16; x < S; x += 32) {
      tACtx.fillStyle = '#9aa6b5';
      tACtx.fillRect(x, y - 5, 3, 3);
      tHCtx.fillStyle = '#dedede';
      tHCtx.fillRect(x, y - 5, 3, 3);
    }
  }

  // Steel maintenance access door near bottom
  tACtx.fillStyle = '#3f4854';
  tACtx.fillRect(S * 0.45, S - 72, 42, 68);
  tACtx.strokeStyle = '#9aa6b5';
  tACtx.lineWidth = 3;
  tACtx.strokeRect(S * 0.45, S - 72, 42, 68);
  tHCtx.fillStyle = '#404040';
  tHCtx.fillRect(S * 0.45, S - 72, 42, 68);

  // 2. Blade Texture (fiberglass ribs, leading edge strip, red safety tip)
  const [bAlb, bACtx] = makeCanvas(S, S);
  const [bHgt, bHCtx] = makeCanvas(S, S);
  const [bRgh, bRCtx] = makeCanvas(S, S);

  bACtx.fillStyle = '#e7edf5';
  bACtx.fillRect(0, 0, S, S);
  bHCtx.fillStyle = '#808080';
  bHCtx.fillRect(0, 0, S, S);
  bRCtx.fillStyle = '#747474';
  bRCtx.fillRect(0, 0, S, S);

  // Composite panel ribs
  for (let y = 64; y < S; y += 64) {
    bACtx.fillStyle = 'rgba(120, 134, 150, 0.35)';
    bACtx.fillRect(0, y, S, 3);
    bHCtx.fillStyle = 'rgba(45, 45, 45, 0.75)';
    bHCtx.fillRect(0, y, S, 3);
  }
  // Leading edge wear & protective strip
  bACtx.fillStyle = '#b4c0cf';
  bACtx.fillRect(0, 0, 74, S);
  bRCtx.fillStyle = '#b0b0b0';
  bRCtx.fillRect(0, 0, 74, S);

  // Red aviation tip stripes
  bACtx.fillStyle = '#dc2626';
  bACtx.fillRect(0, 0, S, 90);
  bACtx.fillStyle = '#f8fafc';
  bACtx.fillRect(0, 90, S, 36);
  bACtx.fillStyle = '#dc2626';
  bACtx.fillRect(0, 126, S, 36);

  // 3. Nacelle Housing Texture (ventilation louvers, service panels)
  const [nAlb, nACtx] = makeCanvas(S, S);
  const [nHgt, nHCtx] = makeCanvas(S, S);
  const [nRgh, nRCtx] = makeCanvas(S, S);

  nACtx.fillStyle = '#cfd8e4';
  nACtx.fillRect(0, 0, S, S);
  nHCtx.fillStyle = '#808080';
  nHCtx.fillRect(0, 0, S, S);
  nRCtx.fillStyle = '#858585';
  nRCtx.fillRect(0, 0, S, S);

  nACtx.strokeStyle = '#6f7c8e';
  nACtx.lineWidth = 4;
  nACtx.strokeRect(24, 24, S - 48, S - 48);
  // Cooling louver vents
  for (let y = 90; y < 320; y += 22) {
    nACtx.fillStyle = '#2c3440';
    nACtx.fillRect(72, y, 180, 10);
    nHCtx.fillStyle = '#222222';
    nHCtx.fillRect(72, y, 180, 10);
  }
  // Yellow warning stripe
  nACtx.fillStyle = '#f59e0b';
  nACtx.fillRect(300, 110, 140, 26);

  return {
    tower: {
      map: configureTexture(tAlb, { srgb: true, maxAniso }),
      normalMap: heightCanvasToNormalTexture(tHgt, 2.4, { maxAniso }),
      roughnessMap: configureTexture(tRgh, { srgb: false, maxAniso }),
    },
    blade: {
      map: configureTexture(bAlb, { srgb: true, maxAniso }),
      normalMap: heightCanvasToNormalTexture(bHgt, 2.0, { maxAniso }),
      roughnessMap: configureTexture(bRgh, { srgb: false, maxAniso }),
    },
    nacelle: {
      map: configureTexture(nAlb, { srgb: true, maxAniso }),
      normalMap: heightCanvasToNormalTexture(nHgt, 2.5, { maxAniso }),
      roughnessMap: configureTexture(nRgh, { srgb: false, maxAniso }),
    },
  };
}

function createBarrierMultiSideTextures(maxAniso: number): {
  front: THREE.CanvasTexture;
  side: THREE.CanvasTexture;
  top: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const S = 512;
  const rng = mulberry32(3007);

  // Front/Back face: crisp reflective orange-amber & charcoal hazard chevrons + rivets + scratches
  const [fC, fCtx] = makeCanvas(S, S);
  const [nC, nCtx] = makeCanvas(S, S);
  const [rC, rCtx] = makeCanvas(S, S);

  fCtx.fillStyle = '#1b1f28';
  fCtx.fillRect(0, 0, S, S);
  nCtx.fillStyle = '#808080';
  nCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#909090';
  rCtx.fillRect(0, 0, S, S);

  // Diagonal hazard stripes
  fCtx.save();
  fCtx.beginPath();
  fCtx.rect(24, 34, S - 48, S - 68);
  fCtx.clip();
  fCtx.fillStyle = '#f59e0b';
  for (let i = -S; i < S * 2; i += 86) {
    fCtx.beginPath();
    fCtx.moveTo(i, 0);
    fCtx.lineTo(i + 44, 0);
    fCtx.lineTo(i + 44 + S, S);
    fCtx.lineTo(i + S, S);
    fCtx.closePath();
    fCtx.fill();
  }
  fCtx.restore();

  // Steel border frame & corner bolts
  fCtx.strokeStyle = '#9aa3b2';
  fCtx.lineWidth = 22;
  fCtx.strokeRect(11, 11, S - 22, S - 22);
  nCtx.strokeStyle = '#d4d4d4';
  nCtx.lineWidth = 22;
  nCtx.strokeRect(11, 11, S - 22, S - 22);

  for (const bx of [26, S - 26]) {
    for (const by of [26, S - 26]) {
      fCtx.fillStyle = '#dfe5ee';
      fCtx.beginPath();
      fCtx.arc(bx, by, 9, 0, Math.PI * 2);
      fCtx.fill();
      nCtx.fillStyle = '#ffffff';
      nCtx.beginPath();
      nCtx.arc(bx, by, 9, 0, Math.PI * 2);
      nCtx.fill();
    }
  }

  // Winter scuffs & snow splashes along lower edge
  for (let i = 0; i < 360; i++) {
    const x = rng() * S;
    const y = S * 0.65 + rng() * S * 0.35;
    fCtx.fillStyle = 'rgba(225, 236, 248, 0.38)';
    fCtx.fillRect(x, y, 3 + rng() * 6, 2 + rng() * 4);
  }

  // Side end-cap texture (+X / -X)
  const [sC, sCtx] = makeCanvas(S, S);
  sCtx.fillStyle = '#38404d';
  sCtx.fillRect(0, 0, S, S);
  sCtx.strokeStyle = '#7b8698';
  sCtx.lineWidth = 24;
  sCtx.strokeRect(12, 12, S - 24, S - 24);
  // Amber side reflector bar
  sCtx.fillStyle = '#f59e0b';
  sCtx.fillRect(140, 180, 232, 140);
  sCtx.strokeStyle = '#181c24';
  sCtx.lineWidth = 8;
  sCtx.strokeRect(140, 180, 232, 140);

  // Top rail texture (+Y) with crisp steel diamond tread & brushed border (3D snow droplets sit separately)
  const [tC, tCtx] = makeCanvas(S, S);
  tCtx.fillStyle = '#3c4452';
  tCtx.fillRect(0, 0, S, S);
  tCtx.strokeStyle = '#7b8698';
  tCtx.lineWidth = 20;
  tCtx.strokeRect(10, 10, S - 20, S - 20);
  for (let y = 36; y < S - 36; y += 32) {
    for (let x = 36; x < S - 36; x += 32) {
      tCtx.fillStyle = ((x + y) / 32) % 2 === 0 ? '#5b6678' : '#2c333f';
      tCtx.fillRect(x, y, 16, 8);
    }
  }
  tCtx.fillStyle = '#f59e0b';
  tCtx.fillRect(20, 20, 48, S - 40);
  tCtx.fillRect(S - 68, 20, 48, S - 40);

  return {
    front: configureTexture(fC, { srgb: true, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    side: configureTexture(sC, { srgb: true, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    top: configureTexture(tC, { srgb: true, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    normal: heightCanvasToNormalTexture(nC, 2.5, { maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    roughness: configureTexture(rC, { srgb: false, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
  };
}

function createShippingContainerSet(
  maxAniso: number,
  palette: { base: string; dark: string; accent: string; code: string },
  seed: number
) {
  const S = 512;
  const rng = mulberry32(seed);

  // 1. Corrugated Side Panel
  const [sideC, sideCtx] = makeCanvas(S, S);
  const [sideH, sideHCtx] = makeCanvas(S, S);
  const [rghC, rghCtx] = makeCanvas(S, S);

  sideCtx.fillStyle = palette.base;
  sideCtx.fillRect(0, 0, S, S);
  sideHCtx.fillStyle = '#808080';
  sideHCtx.fillRect(0, 0, S, S);
  rghCtx.fillStyle = '#a0a0a0';
  rghCtx.fillRect(0, 0, S, S);

  // Vertical corrugated steel ribs
  const ribPitch = 24;
  for (let x = 28; x < S - 28; x += ribPitch) {
    const grad = sideCtx.createLinearGradient(x, 0, x + ribPitch, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.34)');
    grad.addColorStop(0.28, 'rgba(255,255,255,0.16)');
    grad.addColorStop(0.65, 'rgba(0,0,0,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0.34)');
    sideCtx.fillStyle = grad;
    sideCtx.fillRect(x, 28, ribPitch, S - 56);

    const hGrad = sideHCtx.createLinearGradient(x, 0, x + ribPitch, 0);
    hGrad.addColorStop(0, '#282828');
    hGrad.addColorStop(0.35, '#e8e8e8');
    hGrad.addColorStop(0.7, '#d0d0d0');
    hGrad.addColorStop(1, '#282828');
    sideHCtx.fillStyle = hGrad;
    sideHCtx.fillRect(x, 28, ribPitch, S - 56);
  }

  // Top & Bottom Heavy Structural Frame Rails
  sideCtx.fillStyle = palette.dark;
  sideCtx.fillRect(0, 0, S, 28);
  sideCtx.fillRect(0, S - 34, S, 34);
  sideCtx.fillRect(0, 0, 24, S);
  sideCtx.fillRect(S - 24, 0, 24, S);

  // Bottom hazard chevron strip so player spots unjumpable obstacle cleanly
  for (let x = 24; x < S - 24; x += 48) {
    sideCtx.fillStyle = '#f59e0b';
    sideCtx.fillRect(x, S - 24, 24, 14);
    sideCtx.fillStyle = '#18181f';
    sideCtx.fillRect(x + 24, S - 24, 24, 14);
  }

  // Shipping stencil logo & ISO code
  sideCtx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  sideCtx.font = 'bold 42px monospace';
  sideCtx.textAlign = 'left';
  sideCtx.fillText(palette.code, 48, 108);
  sideCtx.font = 'bold 20px monospace';
  sideCtx.fillStyle = palette.accent;
  sideCtx.fillText('ARCHIVE CARGO · 45G1 · MAX 30.4T', 48, 142);

  // Weathering rust chips & snow frost
  for (let i = 0; i < 400; i++) {
    const x = rng() * S;
    const y = rng() * S;
    sideCtx.fillStyle = rng() > 0.4 ? 'rgba(92, 46, 22, 0.35)' : 'rgba(230, 240, 252, 0.25)';
    sideCtx.fillRect(x, y, 3 + rng() * 8, 2 + rng() * 5);
    rghCtx.fillStyle = 'rgba(215,215,215,0.45)';
    rghCtx.fillRect(x, y, 4 + rng() * 8, 4 + rng() * 8);
  }

  // 2. Front / Back Cargo Doors
  const [doorC, doorCtx] = makeCanvas(S, S);
  const [doorH, doorHCtx] = makeCanvas(S, S);

  doorCtx.fillStyle = palette.base;
  doorCtx.fillRect(0, 0, S, S);
  doorHCtx.fillStyle = '#808080';
  doorHCtx.fillRect(0, 0, S, S);

  // Horizontal door ribs
  for (let y = 52; y < S - 52; y += 44) {
    doorCtx.fillStyle = 'rgba(0,0,0,0.22)';
    doorCtx.fillRect(32, y, S - 64, 14);
    doorHCtx.fillStyle = '#383838';
    doorHCtx.fillRect(32, y, S - 64, 14);
  }

  // Door outer steel frame + center rubber gasket split
  doorCtx.strokeStyle = palette.dark;
  doorCtx.lineWidth = 28;
  doorCtx.strokeRect(14, 14, S - 28, S - 28);
  doorCtx.fillStyle = '#14171f';
  doorCtx.fillRect(S / 2 - 6, 24, 12, S - 48);
  doorHCtx.fillStyle = '#1c1c1c';
  doorHCtx.fillRect(S / 2 - 6, 24, 12, S - 48);

  // 4 Vertical Steel Locking Bars
  for (const lx of [105, 195, 315, 405]) {
    doorCtx.fillStyle = '#9aa5b5';
    doorCtx.fillRect(lx - 7, 24, 14, S - 48);
    doorCtx.fillStyle = '#475161';
    doorCtx.fillRect(lx + 4, 24, 4, S - 48);
    doorHCtx.fillStyle = '#ededed';
    doorHCtx.fillRect(lx - 7, 24, 14, S - 48);

    // Handle bracket
    doorCtx.fillStyle = '#d97706';
    doorCtx.fillRect(lx - 14, S * 0.62, 28, 16);
  }

  // Warning placard & bright red/white unjumpable X-chevron band
  doorCtx.fillStyle = '#f8fafc';
  doorCtx.fillRect(210, 74, 92, 54);
  doorCtx.fillStyle = '#dc2626';
  doorCtx.font = 'bold 26px monospace';
  doorCtx.textAlign = 'center';
  doorCtx.fillText('STOP', 256, 110);

  for (let x = 28; x < S - 28; x += 48) {
    doorCtx.fillStyle = '#ef4444';
    doorCtx.fillRect(x, S - 42, 24, 18);
    doorCtx.fillStyle = '#f8fafc';
    doorCtx.fillRect(x + 24, S - 42, 24, 18);
  }

  // 3. Corrugated Steel Roof (crisp painted steel ribs, welded seams & corner castings — 3D snow droplets added on top)
  const [topC, topCtx] = makeCanvas(S, S);
  const [topH, topHCtx] = makeCanvas(S, S);
  topCtx.fillStyle = palette.base;
  topCtx.fillRect(0, 0, S, S);
  topHCtx.fillStyle = '#808080';
  topHCtx.fillRect(0, 0, S, S);

  // Outer perimeter roof rail & corner castings
  topCtx.strokeStyle = palette.dark;
  topCtx.lineWidth = 34;
  topCtx.strokeRect(17, 17, S - 34, S - 34);

  // Corrugated steel roof ribs running across width
  for (let y = 34; y < S - 34; y += 22) {
    const grad = topCtx.createLinearGradient(0, y, 0, y + 22);
    grad.addColorStop(0, 'rgba(0,0,0,0.34)');
    grad.addColorStop(0.32, 'rgba(255,255,255,0.18)');
    grad.addColorStop(0.68, 'rgba(0,0,0,0.06)');
    grad.addColorStop(1, 'rgba(0,0,0,0.32)');
    topCtx.fillStyle = grad;
    topCtx.fillRect(34, y, S - 68, 22);

    const hGrad = topHCtx.createLinearGradient(0, y, 0, y + 22);
    hGrad.addColorStop(0, '#2a2a2a');
    hGrad.addColorStop(0.38, '#ececec');
    hGrad.addColorStop(0.7, '#cccccc');
    hGrad.addColorStop(1, '#2a2a2a');
    topHCtx.fillStyle = hGrad;
    topHCtx.fillRect(34, y, S - 68, 22);
  }

  // Structural transverse weld seams & roof serial stencil
  for (const sy of [170, 342]) {
    topCtx.fillStyle = palette.dark;
    topCtx.fillRect(34, sy - 4, S - 68, 8);
    topHCtx.fillStyle = '#e5e5e5';
    topHCtx.fillRect(34, sy - 4, S - 68, 8);
  }
  topCtx.fillStyle = 'rgba(248, 250, 252, 0.72)';
  topCtx.font = 'bold 28px monospace';
  topCtx.textAlign = 'center';
  topCtx.fillText(palette.code, S / 2, 266);

  // Corner steel twist-lock plates & weathered scratches
  for (const cx of [14, S - 46]) {
    for (const cy of [14, S - 46]) {
      topCtx.fillStyle = '#1f2530';
      topCtx.fillRect(cx, cy, 32, 32);
    }
  }
  for (let i = 0; i < 160; i++) {
    topCtx.fillStyle = rng() > 0.5 ? 'rgba(92, 46, 22, 0.25)' : 'rgba(255, 255, 255, 0.08)';
    topCtx.fillRect(34 + rng() * (S - 68), 34 + rng() * (S - 68), 4 + rng() * 14, 2 + rng() * 5);
  }

  return {
    side: configureTexture(sideC, { srgb: true, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    door: configureTexture(doorC, { srgb: true, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    top: configureTexture(topC, { srgb: true, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    sideNormal: heightCanvasToNormalTexture(sideH, 3.8, { maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    doorNormal: heightCanvasToNormalTexture(doorH, 3.4, { maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    topNormal: heightCanvasToNormalTexture(topH, 2.5, { maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    roughness: configureTexture(rghC, { srgb: false, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
  };
}

function createTallWallSet(maxAniso: number): {
  concrete: PBRTextureSet;
  sign: THREE.CanvasTexture;
  signBack: THREE.CanvasTexture;
  signNormal: THREE.CanvasTexture;
  signRoughness: THREE.CanvasTexture;
} {
  const S = 512;
  const rng = mulberry32(5050);
  const [cAlb, aCtx] = makeCanvas(S, S);
  const [cHgt, hCtx] = makeCanvas(S, S);
  const [cRgh, rCtx] = makeCanvas(S, S);

  aCtx.fillStyle = '#67707d';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, S, S);

  // Monolithic cast-concrete formwork bands & horizontal pour lines
  for (let y = 0; y < S; y += 256) {
    aCtx.fillStyle = (y / 256) % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(12,16,22,0.07)';
    aCtx.fillRect(0, y, S, 256);
    aCtx.fillStyle = 'rgba(28, 33, 42, 0.72)';
    aCtx.fillRect(0, y, S, 5);
    hCtx.fillStyle = '#262626';
    hCtx.fillRect(0, y, S, 5);
  }

  // Vertical precast panel expansion joints
  for (const vx of [0, 256]) {
    aCtx.fillStyle = '#222730';
    aCtx.fillRect(vx, 0, 6, S);
    aCtx.fillStyle = 'rgba(210, 222, 236, 0.16)';
    aCtx.fillRect(vx + 6, 0, 3, S);
    hCtx.fillStyle = '#181818';
    hCtx.fillRect(vx, 0, 6, S);
  }

  // Precast tie-rod cone pockets with vertical rust drips
  for (const row of [88, 184, 344, 440]) {
    for (const col of [72, 184, 328, 440]) {
      aCtx.fillStyle = '#1a1f27';
      aCtx.beginPath();
      aCtx.arc(col, row, 7, 0, Math.PI * 2);
      aCtx.fill();
      hCtx.fillStyle = '#101010';
      hCtx.beginPath();
      hCtx.arc(col, row, 7, 0, Math.PI * 2);
      hCtx.fill();

      const drip = aCtx.createLinearGradient(col, row + 6, col, row + 44);
      drip.addColorStop(0, 'rgba(116, 64, 34, 0.38)');
      drip.addColorStop(1, 'rgba(116, 64, 34, 0)');
      aCtx.fillStyle = drip;
      aCtx.fillRect(col - 3, row + 6, 6, 38);
    }
  }

  // Fine aggregate pitting + winter salt/slush splash along bottom
  for (let i = 0; i < 6500; i++) {
    const x = rng() * S;
    const y = rng() * S;
    aCtx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(15,18,24,0.16)';
    aCtx.fillRect(x, y, 2, 2);
    hCtx.fillStyle = rng() > 0.5 ? 'rgba(185,185,185,0.24)' : 'rgba(70,70,70,0.24)';
    hCtx.fillRect(x, y, 2, 2);
  }
  for (let i = 0; i < 180; i++) {
    aCtx.fillStyle = 'rgba(220, 232, 246, 0.19)';
    aCtx.fillRect(rng() * S, S * 0.72 + rng() * S * 0.28, 6 + rng() * 14, 3 + rng() * 7);
  }

  // High-detail Micro-Prismatic Highway Detour Signboard Front (1024x512)
  const W = 1024;
  const H = 512;
  const [sC, sCtx] = makeCanvas(W, H);
  const [sHC, sHCtx] = makeCanvas(W, H);
  const [sRC, sRCtx] = makeCanvas(W, H);

  sCtx.fillStyle = '#2d3542';
  sCtx.fillRect(0, 0, W, H);
  sHCtx.fillStyle = '#808080';
  sHCtx.fillRect(0, 0, W, H);
  sRCtx.fillStyle = '#585858'; // high-gloss retroreflective face
  sRCtx.fillRect(0, 0, W, H);

  // Outer galvanized aluminum frame rim
  sCtx.fillStyle = '#738092';
  sCtx.fillRect(0, 0, W, 20);
  sCtx.fillRect(0, H - 20, W, 20);
  sCtx.fillRect(0, 0, 20, H);
  sCtx.fillRect(W - 20, 0, 20, H);
  sHCtx.fillStyle = '#d8d8d8';
  sHCtx.fillRect(0, 0, W, 20);
  sHCtx.fillRect(0, H - 20, W, 20);
  sHCtx.fillRect(0, 0, 20, H);
  sHCtx.fillRect(W - 20, 0, 20, H);

  // Deep crimson retroreflective backing
  const faceGrad = sCtx.createLinearGradient(0, 20, 0, H - 20);
  faceGrad.addColorStop(0, '#e11d48');
  faceGrad.addColorStop(0.5, '#b91c1c');
  faceGrad.addColorStop(1, '#7f1d1d');
  sCtx.fillStyle = faceGrad;
  sCtx.fillRect(20, 20, W - 40, H - 40);

  // Micro-prismatic honeycomb shimmer grid across reflective face
  sCtx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  for (let py = 28; py < H - 28; py += 16) {
    const shift = ((py / 16) % 2) * 8;
    for (let px = 28 + shift; px < W - 28; px += 16) {
      sCtx.fillRect(px, py, 6, 6);
    }
  }

  // Top & Bottom red-white diagonal road-closure hazard stripes
  for (const bandY of [28, H - 72]) {
    sCtx.save();
    sCtx.beginPath();
    sCtx.rect(28, bandY, W - 56, 44);
    sCtx.clip();
    for (let x = -60; x < W + 60; x += 72) {
      sCtx.fillStyle = '#f8fafc';
      sCtx.beginPath();
      sCtx.moveTo(x, bandY);
      sCtx.lineTo(x + 36, bandY);
      sCtx.lineTo(x + 62, bandY + 44);
      sCtx.lineTo(x + 26, bandY + 44);
      sCtx.closePath();
      sCtx.fill();

      sCtx.fillStyle = '#dc2626';
      sCtx.beginPath();
      sCtx.moveTo(x + 36, bandY);
      sCtx.lineTo(x + 72, bandY);
      sCtx.lineTo(x + 98, bandY + 44);
      sCtx.lineTo(x + 62, bandY + 44);
      sCtx.closePath();
      sCtx.fill();
    }
    sCtx.restore();
  }

  // Inner dark high-contrast signboard panel
  sCtx.fillStyle = '#141822';
  sCtx.fillRect(42, 84, W - 84, H - 168);
  sCtx.strokeStyle = '#f8fafc';
  sCtx.lineWidth = 8;
  sCtx.strokeRect(42, 84, W - 84, H - 168);

  // Dual glowing amber detour chevron arrows (Left & Right flanking "ОБЪЕЗД")
  const drawChevronArrow = (cx: number, cy: number, dir: -1 | 1) => {
    sCtx.fillStyle = '#f59e0b';
    sCtx.beginPath();
    sCtx.moveTo(cx + dir * 48, cy);
    sCtx.lineTo(cx - dir * 10, cy - 52);
    sCtx.lineTo(cx - dir * 36, cy - 52);
    sCtx.lineTo(cx + dir * 18, cy);
    sCtx.lineTo(cx - dir * 36, cy + 52);
    sCtx.lineTo(cx - dir * 10, cy + 52);
    sCtx.closePath();
    sCtx.fill();

    sCtx.fillStyle = '#fde047';
    sCtx.beginPath();
    sCtx.moveTo(cx + dir * 14, cy);
    sCtx.lineTo(cx - dir * 32, cy - 38);
    sCtx.lineTo(cx - dir * 48, cy - 38);
    sCtx.lineTo(cx - dir * 6, cy);
    sCtx.lineTo(cx - dir * 48, cy + 38);
    sCtx.lineTo(cx - dir * 32, cy + 38);
    sCtx.closePath();
    sCtx.fill();
  };
  drawChevronArrow(126, 206, -1);
  drawChevronArrow(W - 126, 206, 1);

  // Bold embossed "ОБЪЕЗД" headline
  sCtx.fillStyle = '#05070c';
  sCtx.font = 'bold 124px sans-serif';
  sCtx.textAlign = 'center';
  sCtx.textBaseline = 'middle';
  sCtx.fillText('ОБЪЕЗД', W / 2 + 4, 198);
  sCtx.fillStyle = '#ffffff';
  sCtx.fillText('ОБЪЕЗД', W / 2, 194);

  sHCtx.fillStyle = '#e0e0e0';
  sHCtx.font = 'bold 124px sans-serif';
  sHCtx.textAlign = 'center';
  sHCtx.textBaseline = 'middle';
  sHCtx.fillText('ОБЪЕЗД', W / 2, 194);

  // Crisp amber warning sub-banner ("НЕ ПЕРЕПРЫГНУТЬ · СМЕНИ ПОЛОСУ")
  sCtx.fillStyle = '#f59e0b';
  sCtx.fillRect(190, 294, W - 380, 68);
  sCtx.fillStyle = '#11141b';
  sCtx.font = 'bold 34px monospace';
  sCtx.fillText('НЕ ПЕРЕПРЫГНУТЬ', W / 2, 329);

  // Corner rivets & vertical mounting bolts
  for (const rx of [62, W / 2, W - 62]) {
    for (const ry of [104, H - 104]) {
      sCtx.fillStyle = '#94a3b8';
      sCtx.beginPath();
      sCtx.arc(rx, ry, 7, 0, Math.PI * 2);
      sCtx.fill();
      sHCtx.fillStyle = '#ffffff';
      sHCtx.beginPath();
      sHCtx.arc(rx, ry, 7, 0, Math.PI * 2);
      sHCtx.fill();
    }
  }

  // Winter scuffs & frost splatters on sign
  for (let i = 0; i < 300; i++) {
    sCtx.fillStyle = rng() > 0.45 ? 'rgba(235, 244, 255, 0.22)' : 'rgba(14, 18, 26, 0.16)';
    sCtx.fillRect(rng() * W, rng() * H, 2 + rng() * 6, 2 + rng() * 4);
  }

  // Galvanized steel backing panel (-Z face)
  const [sbC, sbCtx] = makeCanvas(S, S);
  sbCtx.fillStyle = '#505a68';
  sbCtx.fillRect(0, 0, S, S);
  sbCtx.strokeStyle = '#738092';
  sbCtx.lineWidth = 22;
  sbCtx.strokeRect(11, 11, S - 22, S - 22);
  for (let y = 76; y < S - 60; y += 90) {
    sbCtx.fillStyle = '#3a424d';
    sbCtx.fillRect(24, y, S - 48, 16);
    sbCtx.fillStyle = '#8b97a8';
    sbCtx.fillRect(24, y + 16, S - 48, 5);
  }
  sbCtx.fillStyle = 'rgba(226, 232, 240, 0.45)';
  sbCtx.font = 'bold 26px monospace';
  sbCtx.textAlign = 'center';
  sbCtx.fillText('ДОРСЕРВИС · M-01', S / 2, S / 2 - 6);

  return {
    concrete: {
      map: configureTexture(cAlb, { srgb: true, repeatX: 2, repeatY: 2, maxAniso }),
      normalMap: heightCanvasToNormalTexture(cHgt, 2.8, { repeatX: 2, repeatY: 2, maxAniso }),
      roughnessMap: configureTexture(cRgh, { srgb: false, repeatX: 2, repeatY: 2, maxAniso }),
    },
    sign: configureTexture(sC, { srgb: true, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    signBack: configureTexture(sbC, { srgb: true, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    signNormal: heightCanvasToNormalTexture(sHC, 2.2, { maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    signRoughness: configureTexture(sRC, { srgb: false, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
  };
}

function createTrafficConeSet(maxAniso: number): PBRTextureSet {
  const S = 512;
  const rng = mulberry32(8123);
  const [albedoC, aCtx] = makeCanvas(S, S);
  const [heightC, hCtx] = makeCanvas(S, S);
  const [roughC, rCtx] = makeCanvas(S, S);

  // Vivid safety orange polymer
  aCtx.fillStyle = '#f97316';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#9a9a9a';
  rCtx.fillRect(0, 0, S, S);

  // Two bright high-visibility reflective collars
  for (const band of [
    { y: 120, h: 76 },
    { y: 265, h: 86 },
  ]) {
    aCtx.fillStyle = '#f1f5f9';
    aCtx.fillRect(0, band.y, S, band.h);
    aCtx.strokeStyle = '#94a3b8';
    aCtx.lineWidth = 4;
    aCtx.strokeRect(0, band.y, S, band.h);

    hCtx.fillStyle = '#a8a8a8';
    hCtx.fillRect(0, band.y, S, band.h);
    rCtx.fillStyle = '#484848'; // reflective collar glossier
    rCtx.fillRect(0, band.y, S, band.h);
  }

  // Winter grime & scuff marks
  for (let i = 0; i < 450; i++) {
    const x = rng() * S;
    const y = rng() * S;
    aCtx.fillStyle = y > S * 0.72 ? 'rgba(220, 232, 244, 0.45)' : 'rgba(30, 32, 40, 0.14)';
    aCtx.fillRect(x, y, 3 + rng() * 8, 2 + rng() * 5);
  }

  return {
    map: configureTexture(albedoC, { srgb: true, maxAniso }),
    normalMap: heightCanvasToNormalTexture(heightC, 1.8, { maxAniso }),
    roughnessMap: configureTexture(roughC, { srgb: false, maxAniso }),
  };
}

function createParcelBoxTextures(maxAniso: number): {
  side: THREE.CanvasTexture;
  top: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const S = 512;
  const rng = mulberry32(9442);

  const [sideC, sCtx] = makeCanvas(S, S);
  const [topC, tCtx] = makeCanvas(S, S);
  const [hC, hCtx] = makeCanvas(S, S);
  const [rC, rCtx] = makeCanvas(S, S);

  // Corrugated kraft cardboard base
  sCtx.fillStyle = '#b98956';
  sCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#cbcbcb';
  rCtx.fillRect(0, 0, S, S);

  // Fine cardboard corrugation & kraft fiber grain
  for (let x = 0; x < S; x += 12) {
    sCtx.fillStyle = 'rgba(0,0,0,0.04)';
    sCtx.fillRect(x, 0, 5, S);
    hCtx.fillStyle = '#727272';
    hCtx.fillRect(x, 0, 5, S);
  }

  // Dark upper box lid rim
  sCtx.fillStyle = '#252934';
  sCtx.fillRect(0, 0, S, 110);
  sCtx.fillStyle = '#181b22';
  sCtx.fillRect(0, 110, S, 12);

  // White shipping tape & barcode sticker
  sCtx.fillStyle = '#f8fafc';
  sCtx.fillRect(184, 0, 74, 240);
  sCtx.fillRect(184, 310, 74, 202);
  sCtx.fillStyle = '#111827';
  for (let bx = 196; bx < 248; bx += 7) {
    sCtx.fillRect(bx, 22, rng() > 0.4 ? 4 : 2, 72);
    sCtx.fillRect(bx, 336, rng() > 0.4 ? 4 : 2, 86);
  }
  sCtx.font = 'bold 20px monospace';
  sCtx.fillText('MP-7890', 188, 178);

  // Corner protectors & snow dusting
  sCtx.fillStyle = '#333a48';
  sCtx.fillRect(0, S - 46, S, 46);
  for (let i = 0; i < 240; i++) {
    sCtx.fillStyle = 'rgba(232, 242, 252, 0.35)';
    sCtx.fillRect(rng() * S, S * 0.72 + rng() * S * 0.28, 3 + rng() * 6, 2 + rng() * 4);
  }

  // Top lid texture (crisp dark lid, tape & shipping label — snow sits separately as a 3D droplet)
  tCtx.fillStyle = '#252934';
  tCtx.fillRect(0, 0, S, S);
  tCtx.strokeStyle = '#3b4254';
  tCtx.lineWidth = 14;
  tCtx.strokeRect(18, 18, S - 36, S - 36);
  tCtx.fillStyle = '#f8fafc';
  tCtx.fillRect(204, 0, 104, S);
  tCtx.fillStyle = '#111827';
  for (let by = 40; by < S - 40; by += 12) {
    tCtx.fillRect(220, by, 72, rng() > 0.45 ? 6 : 3);
  }
  // Red fragile shipping sticker on lid
  tCtx.fillStyle = '#dc2626';
  tCtx.fillRect(46, 330, 128, 66);
  tCtx.fillStyle = '#f8fafc';
  tCtx.font = 'bold 20px monospace';
  tCtx.fillText('ARCHIVE', 62, 370);

  return {
    side: configureTexture(sideC, { srgb: true, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    top: configureTexture(topC, { srgb: true, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    normal: heightCanvasToNormalTexture(hC, 1.5, { maxAniso, wrap: THREE.ClampToEdgeWrapping }),
    roughness: configureTexture(rC, { srgb: false, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
  };
}

function createCoinTextures(maxAniso: number): {
  face: PBRTextureSet;
  rim: PBRTextureSet;
} {
  const S = 512;
  const rng = mulberry32(4815);
  const cx = S / 2;
  const cy = S / 2;

  // 1. Stamped Gold Coin Face (front/back cap)
  const [fAlb, aCtx] = makeCanvas(S, S);
  const [fHgt, hCtx] = makeCanvas(S, S);
  const [fRgh, rCtx] = makeCanvas(S, S);

  // Recessed satin gold field vs raised mirror-polished relief
  const bgGrad = aCtx.createRadialGradient(cx - 40, cy - 40, 20, cx, cy, S * 0.5);
  bgGrad.addColorStop(0, '#fae078');
  bgGrad.addColorStop(0.55, '#dca22b');
  bgGrad.addColorStop(1, '#b67d18');
  aCtx.fillStyle = bgGrad;
  aCtx.fillRect(0, 0, S, S);

  hCtx.fillStyle = '#5a5a5a';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#626262'; // satin frosted mint background
  rCtx.fillRect(0, 0, S, S);

  // Radial sunburst lathe lines in recessed field
  for (let i = 0; i < 72; i++) {
    const ang = (i / 72) * Math.PI * 2;
    aCtx.strokeStyle = i % 2 === 0 ? 'rgba(255, 248, 200, 0.14)' : 'rgba(130, 82, 10, 0.12)';
    aCtx.lineWidth = 3;
    aCtx.beginPath();
    aCtx.moveTo(cx, cy);
    aCtx.lineTo(cx + Math.cos(ang) * (S * 0.44), cy + Math.sin(ang) * (S * 0.44));
    aCtx.stroke();
  }

  // Outer raised milled collar rim
  aCtx.strokeStyle = '#ffec99';
  aCtx.lineWidth = 28;
  aCtx.beginPath();
  aCtx.arc(cx, cy, S * 0.455, 0, Math.PI * 2);
  aCtx.stroke();
  hCtx.strokeStyle = '#f2f2f2';
  hCtx.lineWidth = 28;
  hCtx.beginPath();
  hCtx.arc(cx, cy, S * 0.455, 0, Math.PI * 2);
  hCtx.stroke();
  rCtx.strokeStyle = '#242424'; // polished rim
  rCtx.lineWidth = 28;
  rCtx.beginPath();
  rCtx.arc(cx, cy, S * 0.455, 0, Math.PI * 2);
  rCtx.stroke();

  // Inner engraved channel ring + pearl-bead mint ring
  aCtx.strokeStyle = '#8f5f10';
  aCtx.lineWidth = 8;
  aCtx.beginPath();
  aCtx.arc(cx, cy, S * 0.405, 0, Math.PI * 2);
  aCtx.stroke();
  hCtx.strokeStyle = '#202020';
  hCtx.lineWidth = 8;
  hCtx.beginPath();
  hCtx.arc(cx, cy, S * 0.405, 0, Math.PI * 2);
  hCtx.stroke();

  for (let i = 0; i < 40; i++) {
    const ang = (i / 40) * Math.PI * 2;
    const bx = cx + Math.cos(ang) * (S * 0.365);
    const by = cy + Math.sin(ang) * (S * 0.365);
    aCtx.fillStyle = '#ffe994';
    aCtx.beginPath();
    aCtx.arc(bx, by, 6, 0, Math.PI * 2);
    aCtx.fill();
    hCtx.fillStyle = '#ebebeb';
    hCtx.beginPath();
    hCtx.arc(bx, by, 6, 0, Math.PI * 2);
    hCtx.fill();
    rCtx.fillStyle = '#262626';
    rCtx.beginPath();
    rCtx.arc(bx, by, 6, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Center raised inner medallion ring
  aCtx.strokeStyle = '#f8d464';
  aCtx.lineWidth = 10;
  aCtx.beginPath();
  aCtx.arc(cx, cy, S * 0.27, 0, Math.PI * 2);
  aCtx.stroke();
  hCtx.strokeStyle = '#e0e0e0';
  hCtx.lineWidth = 10;
  hCtx.beginPath();
  hCtx.arc(cx, cy, S * 0.27, 0, Math.PI * 2);
  hCtx.stroke();

  // Embossed Ruble / Archive Mint Mark ("₽") in the center
  aCtx.fillStyle = '#9c6814';
  aCtx.font = 'bold 210px sans-serif';
  aCtx.textAlign = 'center';
  aCtx.textBaseline = 'middle';
  aCtx.fillText('₽', cx + 4, cy + 12);
  aCtx.fillStyle = '#fff0a8';
  aCtx.fillText('₽', cx, cy + 6);

  hCtx.fillStyle = '#f6f6f6';
  hCtx.font = 'bold 210px sans-serif';
  hCtx.textAlign = 'center';
  hCtx.textBaseline = 'middle';
  hCtx.fillText('₽', cx, cy + 6);

  rCtx.fillStyle = '#1e1e1e';
  rCtx.font = 'bold 210px sans-serif';
  rCtx.textAlign = 'center';
  rCtx.textBaseline = 'middle';
  rCtx.fillText('₽', cx, cy + 6);

  // Subtle mint micro-scuffs
  for (let i = 0; i < 240; i++) {
    aCtx.fillStyle = rng() > 0.5 ? 'rgba(255,255,230,0.1)' : 'rgba(90,55,8,0.12)';
    aCtx.fillRect(rng() * S, rng() * S, 2 + rng() * 14, 1);
  }

  // 2. Milled / Reeded Coin Edge Rim
  const [rAlb, raCtx] = makeCanvas(S, 128);
  const [rHgt, rhCtx] = makeCanvas(S, 128);
  const [rRgh, rrCtx] = makeCanvas(S, 128);
  raCtx.fillStyle = '#dba028';
  raCtx.fillRect(0, 0, S, 128);
  rhCtx.fillStyle = '#808080';
  rhCtx.fillRect(0, 0, S, 128);
  rrCtx.fillStyle = '#383838';
  rrCtx.fillRect(0, 0, S, 128);

  for (let x = 0; x < S; x += 8) {
    raCtx.fillStyle = '#ffec9c';
    raCtx.fillRect(x, 0, 4, 128);
    raCtx.fillStyle = '#8f5f10';
    raCtx.fillRect(x + 4, 0, 4, 128);

    rhCtx.fillStyle = '#efefef';
    rhCtx.fillRect(x, 0, 4, 128);
    rhCtx.fillStyle = '#202020';
    rhCtx.fillRect(x + 4, 0, 4, 128);

    rrCtx.fillStyle = '#222222';
    rrCtx.fillRect(x, 0, 4, 128);
    rrCtx.fillStyle = '#686868';
    rrCtx.fillRect(x + 4, 0, 4, 128);
  }

  return {
    face: {
      map: configureTexture(fAlb, { srgb: true, maxAniso, wrap: THREE.ClampToEdgeWrapping }),
      normalMap: heightCanvasToNormalTexture(fHgt, 2.8, {
        maxAniso,
        wrap: THREE.ClampToEdgeWrapping,
      }),
      roughnessMap: configureTexture(fRgh, {
        srgb: false,
        maxAniso,
        wrap: THREE.ClampToEdgeWrapping,
      }),
    },
    rim: {
      map: configureTexture(rAlb, { srgb: true, repeatX: 2, repeatY: 1, maxAniso }),
      normalMap: heightCanvasToNormalTexture(rHgt, 3.0, { repeatX: 2, repeatY: 1, maxAniso }),
      roughnessMap: configureTexture(rRgh, { srgb: false, repeatX: 2, repeatY: 1, maxAniso }),
    },
  };
}

function createCrystalSet(maxAniso: number): PBRTextureSet {
  const S = 512;
  const rng = mulberry32(9907);
  const [albedoC, aCtx] = makeCanvas(S, S);
  const [heightC, hCtx] = makeCanvas(S, S);
  const [roughC, rCtx] = makeCanvas(S, S);

  // Luminous rose-ruby crystal depth base
  const baseGrad = aCtx.createLinearGradient(0, 0, S, S);
  baseGrad.addColorStop(0, '#ff8ad4');
  baseGrad.addColorStop(0.45, '#ec4899');
  baseGrad.addColorStop(1, '#9d174d');
  aCtx.fillStyle = baseGrad;
  aCtx.fillRect(0, 0, S, S);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#242424'; // ultra-glossy gem polish
  rCtx.fillRect(0, 0, S, S);

  // Internal faceted crystal growth shards & quartz cleavage planes (wrapped seamlessly)
  for (let i = 0; i < 42; i++) {
    const px = rng() * S;
    const py = rng() * S;
    const sz = 44 + rng() * 96;
    const ang = rng() * Math.PI * 2;
    const bright = rng() > 0.42;

    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        aCtx.save();
        aCtx.translate(px + ox, py + oy);
        aCtx.rotate(ang);
        aCtx.beginPath();
        aCtx.moveTo(-sz * 0.5, -sz * 0.18);
        aCtx.lineTo(sz * 0.5, -sz * 0.32);
        aCtx.lineTo(sz * 0.28, sz * 0.34);
        aCtx.closePath();
        aCtx.fillStyle = bright
          ? 'rgba(255, 224, 246, 0.24)'
          : 'rgba(112, 16, 62, 0.28)';
        aCtx.fill();
        aCtx.strokeStyle = 'rgba(255, 240, 250, 0.32)';
        aCtx.lineWidth = 2;
        aCtx.stroke();
        aCtx.restore();

        hCtx.save();
        hCtx.translate(px + ox, py + oy);
        hCtx.rotate(ang);
        hCtx.beginPath();
        hCtx.moveTo(-sz * 0.5, -sz * 0.18);
        hCtx.lineTo(sz * 0.5, -sz * 0.32);
        hCtx.lineTo(sz * 0.28, sz * 0.34);
        hCtx.closePath();
        hCtx.fillStyle = bright ? 'rgba(218,218,218,0.4)' : 'rgba(54,54,54,0.35)';
        hCtx.fill();
        hCtx.strokeStyle = 'rgba(245,245,245,0.6)';
        hCtx.lineWidth = 2.5;
        hCtx.stroke();
        hCtx.restore();
      }
    }
  }

  // Luminous frost energy veins & crystalline edge highlights
  for (let i = 0; i < 24; i++) {
    const x1 = rng() * S;
    const y1 = rng() * S;
    const x2 = x1 + (rng() - 0.5) * 210;
    const y2 = y1 + (rng() - 0.5) * 210;
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        aCtx.strokeStyle = 'rgba(255, 232, 248, 0.58)';
        aCtx.lineWidth = 2.2;
        aCtx.beginPath();
        aCtx.moveTo(x1 + ox, y1 + oy);
        aCtx.lineTo(x2 + ox, y2 + oy);
        aCtx.stroke();

        rCtx.strokeStyle = 'rgba(138, 138, 138, 0.7)'; // etched micro-seam slightly rougher
        rCtx.lineWidth = 3;
        rCtx.beginPath();
        rCtx.moveTo(x1 + ox, y1 + oy);
        rCtx.lineTo(x2 + ox, y2 + oy);
        rCtx.stroke();
      }
    }
  }

  // Crystalline sparkle flecks
  for (let i = 0; i < 420; i++) {
    aCtx.fillStyle = 'rgba(255, 250, 255, 0.75)';
    aCtx.fillRect(rng() * S, rng() * S, 2, 2);
  }

  return {
    map: configureTexture(albedoC, { srgb: true, maxAniso }),
    normalMap: heightCanvasToNormalTexture(heightC, 2.4, { maxAniso }),
    roughnessMap: configureTexture(roughC, { srgb: false, maxAniso }),
  };
}

export function createJerboaTextureLibrary(maxAniso: number): JerboaTextureLibrary {
  const snow = createSnowSet(maxAniso, 22, 26, 101);
  const snowBank = createSnowSet(maxAniso, 2, 28, 202);
  const snowCap = createSnowSet(maxAniso, 2, 2, 303);
  const road = createDetailedRoadSet(maxAniso);
  const curb = createCurbSet(maxAniso);
  const bark = createBarkSet(maxAniso);
  const woodRing = createWoodRingSet(maxAniso);
  const pineNeedles = createPineNeedlesSet(maxAniso);
  const rock = createRockSet(maxAniso);
  const steelPole = createSteelPoleSet(maxAniso);
  const gantrySign = createGantrySignTexture(maxAniso);
  const turbine = createWindTurbineTextures(maxAniso);
  const barrier = createBarrierMultiSideTextures(maxAniso);

  const containerVariants = [
    createShippingContainerSet(
      maxAniso,
      { base: '#b84a27', dark: '#6c2914', accent: '#fef08a', code: 'ARCH-402' },
      701
    ),
    createShippingContainerSet(
      maxAniso,
      { base: '#254a73', dark: '#132840', accent: '#f8fafc', code: 'NORD-881' },
      702
    ),
    createShippingContainerSet(
      maxAniso,
      { base: '#2b4c45', dark: '#152824', accent: '#fde047', code: 'OZON-774' },
      703
    ),
  ];

  const tallWall = createTallWallSet(maxAniso);
  const trafficCone = createTrafficConeSet(maxAniso);
  const parcelBox = createParcelBoxTextures(maxAniso);
  const coin = createCoinTextures(maxAniso);
  const crystal = createCrystalSet(maxAniso);

  const allTextures: THREE.Texture[] = [
    snow.map,
    snow.normalMap,
    snow.roughnessMap,
    snowBank.map,
    snowBank.normalMap,
    snowBank.roughnessMap,
    snowCap.map,
    snowCap.normalMap,
    snowCap.roughnessMap,
    road.map,
    road.normalMap,
    road.roughnessMap,
    curb.map,
    curb.normalMap,
    curb.roughnessMap,
    bark.map,
    bark.normalMap,
    bark.roughnessMap,
    woodRing.map,
    woodRing.normalMap,
    woodRing.roughnessMap,
    pineNeedles.map,
    pineNeedles.normalMap,
    pineNeedles.roughnessMap,
    rock.map,
    rock.normalMap,
    rock.roughnessMap,
    steelPole.map,
    steelPole.normalMap,
    steelPole.roughnessMap,
    gantrySign,
    turbine.tower.map,
    turbine.tower.normalMap,
    turbine.tower.roughnessMap,
    turbine.blade.map,
    turbine.blade.normalMap,
    turbine.blade.roughnessMap,
    turbine.nacelle.map,
    turbine.nacelle.normalMap,
    turbine.nacelle.roughnessMap,
    barrier.front,
    barrier.side,
    barrier.top,
    barrier.normal,
    barrier.roughness,
    tallWall.concrete.map,
    tallWall.concrete.normalMap,
    tallWall.concrete.roughnessMap,
    tallWall.sign,
    tallWall.signBack,
    tallWall.signNormal,
    tallWall.signRoughness,
    trafficCone.map,
    trafficCone.normalMap,
    trafficCone.roughnessMap,
    parcelBox.side,
    parcelBox.top,
    parcelBox.normal,
    parcelBox.roughness,
    coin.face.map,
    coin.face.normalMap,
    coin.face.roughnessMap,
    coin.rim.map,
    coin.rim.normalMap,
    coin.rim.roughnessMap,
    crystal.map,
    crystal.normalMap,
    crystal.roughnessMap,
  ];

  for (const cv of containerVariants) {
    allTextures.push(cv.side, cv.door, cv.top, cv.sideNormal, cv.doorNormal, cv.topNormal, cv.roughness);
  }

  return {
    snow,
    snowBank,
    snowCap,
    road,
    curb,
    bark,
    woodRing,
    pineNeedles,
    rock,
    steelPole,
    gantrySign,
    turbineTower: turbine.tower,
    turbineBlade: turbine.blade,
    turbineNacelle: turbine.nacelle,
    barrierFront: barrier.front,
    barrierSide: barrier.side,
    barrierTop: barrier.top,
    barrierNormal: barrier.normal,
    barrierRoughness: barrier.roughness,
    containerVariants,
    tallWallConcrete: tallWall.concrete,
    tallWallSign: tallWall.sign,
    tallWallSignBack: tallWall.signBack,
    tallWallSignNormal: tallWall.signNormal,
    tallWallSignRoughness: tallWall.signRoughness,
    trafficCone,
    parcelSide: parcelBox.side,
    parcelTop: parcelBox.top,
    parcelNormal: parcelBox.normal,
    parcelRoughness: parcelBox.roughness,
    coinFace: coin.face,
    coinRim: coin.rim,
    crystal,
    dispose: () => {
      for (const t of allTextures) t.dispose();
    },
  };
}
