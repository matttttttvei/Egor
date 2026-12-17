import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { IconClose } from './Icons';
import { createJerboaTextureLibrary, PBRTextureSet } from '../utils/jerboaTextures';
import {
  buildBarrierObstacle,
  buildJerboaMesh,
  buildOverheadArch,
  buildParcelCrateObstacle,
  buildPineTree,
  buildRivalHumanMesh,
  buildRollingLogObstacle,
  buildShippingContainerObstacle,
  buildSkyDome,
  buildSnowyRock,
  buildStreetLamp,
  buildTallWallObstacle,
  buildTrafficConeObstacle,
  buildWindTurbine,
} from '../utils/jerboaBuilders';
import { LoadedFbxRival, RivalAnimRole, tryLoadRivalFbx } from '../utils/rivalFbxLoader';
import { LoadedCustomJerboa, tryLoadJerboaModel } from '../utils/modelAssetLoader';
import grassSpriteImg from '../assets/images/sprite_grass_tuft_1797525431948.jpg';
import bushSpriteImg from '../assets/images/sprite_steppe_bush_1797525432065.jpg';
import signSpriteImg from '../assets/images/sprite_road_sign_1797525433410.jpg';
import ridgeSpriteImg from '../assets/images/sprite_mountain_ridge_1797525434494.jpg';

interface JerboaGameModalProps {
  isOpen: boolean;
  highScore: number;
  onClose: () => void;
  onRunFinished: (distance: number, coinsCollected: number) => void;
  onCoinPickupSound: () => void;
  onUiClick: () => void;
}

const LANE_X = [-2.4, 0, 2.4];
const LANES = [0, 1, 2] as const;

const SPRITE_URLS = {
  grass: grassSpriteImg,
  bush: bushSpriteImg,
  sign: signSpriteImg,
  ridge: ridgeSpriteImg,
} as const;

function createChromaSpriteTexture(
  url: string,
  maxAniso: number,
  options?: { maxDim?: number; repeatX?: number }
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 4;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 4, 4);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  if (options?.repeatX && options.repeatX > 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(options.repeatX, 1);
  }

  const img = new Image();
  if (!/^(data:|blob:)/.test(url)) {
    img.crossOrigin = 'anonymous';
  }
  img.onload = () => {
    const maxDim = options?.maxDim ?? 512;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(2, Math.round(img.width * scale));
    const h = Math.max(2, Math.round(img.height * scale));
    c.width = w;
    c.height = h;
    ctx.drawImage(img, 0, 0, w, h);

    try {
      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const magentaExcess = Math.min(r, b) - g;
        if (magentaExcess > 24 && r > 105 && b > 105) {
          if (magentaExcess >= 72) {
            data[i + 3] = 0;
          } else {
            const t = (magentaExcess - 24) / 48;
            data[i + 3] = Math.round(255 * (1 - t));
            data[i] = Math.min(r, g + 18);
            data[i + 2] = Math.min(b, g + 18);
          }
        }
      }
      ctx.putImageData(imgData, 0, 0);
    } catch {
      // Keep original pixels if canvas is tainted
    }
    tex.needsUpdate = true;
  };
  img.src = url;
  return tex;
}

function createWarmLightPoolTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 224, 165, 0.42)');
  grad.addColorStop(0.45, 'rgba(255, 206, 130, 0.16)');
  grad.addColorStop(1, 'rgba(255, 200, 120, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function scrollPBRSetY(set: PBRTextureSet, deltaOffsetY: number) {
  set.map.offset.y = (set.map.offset.y + deltaOffsetY) % 1;
  set.normalMap.offset.y = (set.normalMap.offset.y + deltaOffsetY) % 1;
  set.roughnessMap.offset.y = (set.roughnessMap.offset.y + deltaOffsetY) % 1;
}

const MIN_FOG_STRENGTH = 1;
const MAX_FOG_STRENGTH = 2.5;
const FOG_STORAGE_KEY = 'archive_jerboa_fog_strength';

function getFogBounds(strength: number): { near: number; far: number } {
  const clamped = THREE.MathUtils.clamp(strength, MIN_FOG_STRENGTH, MAX_FOG_STRENGTH);
  const t = (clamped - MIN_FOG_STRENGTH) / (MAX_FOG_STRENGTH - MIN_FOG_STRENGTH);
  return {
    near: THREE.MathUtils.lerp(22, 8, t),
    far: THREE.MathUtils.lerp(124, 42, t),
  };
}

export const JerboaGameModal: React.FC<JerboaGameModalProps> = ({
  isOpen,
  highScore,
  onClose,
  onRunFinished,
  onCoinPickupSound,
  onUiClick,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const speechBubbleRef = useRef<HTMLDivElement | null>(null);
  const [score, setScore] = useState(0);
  const [distance, setDistance] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(28);
  const [coins, setCoins] = useState(0);
  const [gameOver, setGameOver] = useState(false);
  const [modelsReady, setModelsReady] = useState(false);
  const [webglError, setWebglError] = useState(false);
  const [fogStrength, setFogStrength] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(FOG_STORAGE_KEY));
      if (Number.isFinite(saved)) {
        return THREE.MathUtils.clamp(saved, MIN_FOG_STRENGTH, MAX_FOG_STRENGTH);
      }
    } catch {
      // Ignore storage access failures
    }
    return MIN_FOG_STRENGTH;
  });

  const fogStrengthRef = useRef(fogStrength);
  fogStrengthRef.current = fogStrength;

  const controlsRef = useRef({
    lane: 1,
    vy: 0,
    onGround: true,
    restartFlag: false,
  });

  const callbacksRef = useRef({
    onRunFinished,
    onCoinPickupSound,
  });
  callbacksRef.current = { onRunFinished, onCoinPickupSound };

  const moveLane = useCallback((delta: -1 | 1) => {
    controlsRef.current.lane = Math.max(0, Math.min(2, controlsRef.current.lane + delta));
  }, []);

  const triggerJump = useCallback(() => {
    if (controlsRef.current.onGround) {
      controlsRef.current.vy = 12.2;
      controlsRef.current.onGround = false;
    }
  }, []);

  const handleRestart = useCallback(() => {
    onUiClick();
    controlsRef.current.lane = 1;
    controlsRef.current.vy = 0;
    controlsRef.current.onGround = true;
    controlsRef.current.restartFlag = true;
    setScore(0);
    setDistance(0);
    setSpeedKmh(28);
    setCoins(0);
    setGameOver(false);
  }, [onUiClick]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') moveLane(-1);
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') moveLane(1);
      else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
        e.preventDefault();
        triggerJump();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, moveLane, triggerJump]);

  useEffect(() => {
    if (!isOpen) return;
    const container = mountRef.current;
    if (!container) return;

    setWebglError(false);
    setModelsReady(false);
    controlsRef.current = { lane: 1, vy: 0, onGround: true, restartFlag: false };
    setScore(0);
    setDistance(0);
    setSpeedKmh(28);
    setCoins(0);
    setGameOver(false);

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    const initialWidth = Math.max(container.clientWidth, window.innerWidth, 320);
    const initialHeight = Math.max(container.clientHeight, Math.floor(window.innerHeight * 0.72), 320);

    const isCompactMobile = initialWidth < 768;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isCompactMobile ? 1.5 : 2)
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(initialWidth, initialHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();
    const fogColor = 0x243656;
    scene.background = new THREE.Color(fogColor);
    const initialFogBounds = getFogBounds(fogStrengthRef.current);
    const sceneFog = new THREE.Fog(fogColor, initialFogBounds.near, initialFogBounds.far);
    scene.fog = sceneFog;

    try {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      pmremGenerator.dispose();
    } catch {
      // Fallback to 3-point lighting
    }

    const camera = new THREE.PerspectiveCamera(
      58,
      initialWidth / Math.max(1, initialHeight),
      0.1,
      190
    );
    camera.position.set(0, 3.75, 6.0);
    camera.lookAt(0, 0.95, -4);

    // Balanced Winter Twilight + Warm Streetlamp Lighting Rig
    const hemi = new THREE.HemisphereLight(0xc2dcff, 0x4b5c78, 1.45);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff3e0, 2.75);
    keyLight.position.set(11, 18, 9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(isCompactMobile ? 1024 : 2048, isCompactMobile ? 1024 : 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 46;
    keyLight.shadow.camera.left = isCompactMobile ? -10 : -14;
    keyLight.shadow.camera.right = isCompactMobile ? 10 : 14;
    keyLight.shadow.camera.top = 18;
    keyLight.shadow.camera.bottom = isCompactMobile ? -12 : -16;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9dc6ff, 1.3);
    rimLight.position.set(-10, 8, -14);
    scene.add(rimLight);

    // Subtle cool-neutral fill light following player area so hero & obstacles always read cleanly
    const heroFillLight = new THREE.PointLight(0xdcebff, 3.6, 14, 1.4);
    heroFillLight.position.set(0, 3.4, 2.6);
    scene.add(heroFillLight);

    // Two dynamic warm streetlamp PointLights that snap to the nearest lamps
    const lampPointLights = [
      new THREE.PointLight(0xffcf87, 16, 20, 1.5),
      new THREE.PointLight(0xffcf87, 16, 20, 1.5),
    ];
    lampPointLights.forEach((pl) => scene.add(pl));

    // Animated Sky Dome + Stars + Moon + Horizon Ridge
    const { skyMesh, skyMat, stars, moonGroup } = buildSkyDome();
    scene.add(skyMesh, stars, moonGroup);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const texLib = createJerboaTextureLibrary(maxAniso);
    const lightPoolTex = createWarmLightPoolTexture();

    const spriteTextures = {
      grass: createChromaSpriteTexture(SPRITE_URLS.grass, maxAniso, { maxDim: 512 }),
      bush: createChromaSpriteTexture(SPRITE_URLS.bush, maxAniso, { maxDim: 512 }),
      sign: createChromaSpriteTexture(SPRITE_URLS.sign, maxAniso, { maxDim: 512 }),
      ridge: createChromaSpriteTexture(SPRITE_URLS.ridge, maxAniso, { maxDim: 1024, repeatX: 2 }),
    };

    const ridgeMat = new THREE.MeshBasicMaterial({
      map: spriteTextures.ridge,
      transparent: true,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ridgePlane = new THREE.Mesh(new THREE.PlaneGeometry(230, 38), ridgeMat);
    ridgePlane.position.set(0, 13.5, -106);
    ridgePlane.matrixAutoUpdate = false;
    ridgePlane.updateMatrix();
    scene.add(ridgePlane);

    // Textured Scrolling Snow Ground Terrain (240 x 260, UV tile = 260 / 26 = 10.0m)
    const groundMat = new THREE.MeshStandardMaterial({
      map: texLib.snow.map,
      normalMap: texLib.snow.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: texLib.snow.roughnessMap,
      roughness: 0.92,
      metalness: 0.04,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 260), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.04, -85);
    ground.receiveShadow = true;
    ground.matrixAutoUpdate = false;
    ground.updateMatrix();
    scene.add(ground);

    // Ultra-Detailed Winter Asphalt Road (8.1 x 175, UV tile = 175 / 14 = 12.5m)
    const roadMat = new THREE.MeshStandardMaterial({
      map: texLib.road.map,
      normalMap: texLib.road.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: texLib.road.roughnessMap,
      roughness: 0.85,
      metalness: 0.14,
    });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(8.1, 175), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, -68);
    road.receiveShadow = true;
    road.matrixAutoUpdate = false;
    road.updateMatrix();
    scene.add(road);

    // Textured Concrete Curbs (repeat 22 -> UV tile = 175 / 22 = 7.9545m)
    // Rotate +X and -X side-face UVs 90deg so curb seams run along Z on every visible face
    const curbGeo = new THREE.BoxGeometry(0.42, 0.24, 175);
    const curbUv = curbGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < 8; i++) {
      const u = curbUv.getX(i);
      const v = curbUv.getY(i);
      curbUv.setXY(i, v, i < 4 ? u : 1 - u);
    }
    curbUv.needsUpdate = true;

    const curbMat = new THREE.MeshStandardMaterial({
      map: texLib.curb.map,
      normalMap: texLib.curb.normalMap,
      roughnessMap: texLib.curb.roughnessMap,
      roughness: 0.82,
      metalness: 0.12,
    });
    const leftCurb = new THREE.Mesh(curbGeo, curbMat);
    leftCurb.position.set(-4.26, 0.1, -68);
    leftCurb.receiveShadow = true;
    leftCurb.matrixAutoUpdate = false;
    leftCurb.updateMatrix();
    const rightCurb = new THREE.Mesh(curbGeo, curbMat);
    rightCurb.position.set(4.26, 0.1, -68);
    rightCurb.receiveShadow = true;
    rightCurb.matrixAutoUpdate = false;
    rightCurb.updateMatrix();
    scene.add(leftCurb, rightCurb);

    // Sculpted Flanking Snowbanks cleanly outside curbs (repeat 28 -> UV tile = 175 / 28 = 6.25m)
    const snowBankGeo = new THREE.CylinderGeometry(0.55, 0.55, 175, 10, 1, false);
    snowBankGeo.rotateX(-Math.PI / 2);
    const snowBankMat = new THREE.MeshStandardMaterial({
      map: texLib.snowBank.map,
      normalMap: texLib.snowBank.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: texLib.snowBank.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
    });
    const leftSnowBank = new THREE.Mesh(snowBankGeo, snowBankMat);
    leftSnowBank.scale.set(1.25, 0.34, 1);
    leftSnowBank.position.set(-5.35, -0.02, -68);
    leftSnowBank.receiveShadow = true;
    leftSnowBank.matrixAutoUpdate = false;
    leftSnowBank.updateMatrix();

    const rightSnowBank = new THREE.Mesh(snowBankGeo, snowBankMat);
    rightSnowBank.scale.set(1.25, 0.34, 1);
    rightSnowBank.position.set(5.35, -0.02, -68);
    rightSnowBank.receiveShadow = true;
    rightSnowBank.matrixAutoUpdate = false;
    rightSnowBank.updateMatrix();
    scene.add(leftSnowBank, rightSnowBank);

    // Glowing Road Reflectors along curbs (direct Z translation without per-frame matrix decompose)
    const reflectorGeo = new THREE.BoxGeometry(0.14, 0.08, 0.36);
    const reflectorMat = new THREE.MeshBasicMaterial({ color: 0xffe8a3 });
    const reflectorCount = 44;
    const reflectors = new THREE.InstancedMesh(reflectorGeo, reflectorMat, reflectorCount);
    const reflectorX = new Float32Array(reflectorCount);
    const reflectorZ = new Float32Array(reflectorCount);
    const reflMatrix = new THREE.Matrix4();
    for (let i = 0; i < reflectorCount; i++) {
      const side = i % 2 === 0 ? -4.12 : 4.12;
      const z = 4 - Math.floor(i / 2) * 6.5;
      reflectorX[i] = side;
      reflectorZ[i] = z;
      reflMatrix.makeTranslation(side, 0.24, z);
      reflectors.setMatrixAt(i, reflMatrix);
    }
    reflectors.frustumCulled = false;
    scene.add(reflectors);

    // Textured Roadside Environment Materials
    const grassMat = new THREE.MeshStandardMaterial({
      map: spriteTextures.grass,
      transparent: true,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.02,
    });
    const bushMat = new THREE.MeshStandardMaterial({
      map: spriteTextures.bush,
      transparent: true,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0.02,
    });
    const signMat = new THREE.MeshStandardMaterial({
      map: spriteTextures.sign,
      transparent: true,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.45,
      metalness: 0.35,
    });
    const grassGeo = new THREE.PlaneGeometry(1.45, 1.3);
    const bushGeo = new THREE.PlaneGeometry(1.85, 1.65);
    const signGeo = new THREE.PlaneGeometry(1.75, 2.35);

    const buildCrossGrass = (mat: THREE.Material, geo: THREE.PlaneGeometry, h: number) => {
      const g = new THREE.Group();
      const p1 = new THREE.Mesh(geo, mat);
      p1.position.y = h * 0.46;
      const p2 = new THREE.Mesh(geo, mat);
      p2.position.y = h * 0.46;
      p2.rotation.y = Math.PI * 0.38;
      g.add(p1, p2);
      return g;
    };

    const trunkMat = new THREE.MeshStandardMaterial({
      map: texLib.bark.map,
      normalMap: texLib.bark.normalMap,
      roughnessMap: texLib.bark.roughnessMap,
      roughness: 0.9,
      metalness: 0.02,
    });
    const foliageMat = new THREE.MeshStandardMaterial({
      map: texLib.pineNeedles.map,
      normalMap: texLib.pineNeedles.normalMap,
      roughnessMap: texLib.pineNeedles.roughnessMap,
      roughness: 0.88,
      metalness: 0.02,
    });
    const snowCapMat = new THREE.MeshStandardMaterial({
      map: texLib.snowCap.map,
      normalMap: texLib.snowCap.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: texLib.snowCap.roughnessMap,
      roughness: 0.84,
      metalness: 0.04,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      map: texLib.rock.map,
      normalMap: texLib.rock.normalMap,
      roughnessMap: texLib.rock.roughnessMap,
      roughness: 0.88,
      metalness: 0.06,
    });
    const poleMat = new THREE.MeshStandardMaterial({
      map: texLib.steelPole.map,
      normalMap: texLib.steelPole.normalMap,
      roughnessMap: texLib.steelPole.roughnessMap,
      roughness: 0.48,
      metalness: 0.68,
    });
    const gantrySignMat = new THREE.MeshStandardMaterial({
      map: texLib.gantrySign,
      roughness: 0.35,
      metalness: 0.25,
    });
    const concreteFootMat = new THREE.MeshStandardMaterial({
      map: texLib.tallWallConcrete.map,
      normalMap: texLib.tallWallConcrete.normalMap,
      roughnessMap: texLib.tallWallConcrete.roughnessMap,
      roughness: 0.9,
      metalness: 0.05,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe6b8 });
    const lightPoolMat = new THREE.MeshBasicMaterial({
      map: lightPoolTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xf472b6 });
    const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const amberBeaconMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

    const roadsideProps: Array<{ mesh: THREE.Group; z: number; spacing: number }> = [];
    const streetLampProps: Array<{ mesh: THREE.Group; side: number }> = [];

    for (let i = 0; i < 16; i++) {
      const z = -i * 9.5;
      const leftTree = buildPineTree(trunkMat, foliageMat, snowCapMat, !isSoftwareGl);
      leftTree.position.set(-7.6 - Math.random() * 5.0, 0, z);
      leftTree.scale.setScalar(0.88 + Math.random() * 0.58);
      scene.add(leftTree);
      roadsideProps.push({ mesh: leftTree, z, spacing: 152 });

      const rightTree = buildPineTree(trunkMat, foliageMat, snowCapMat, !isSoftwareGl);
      rightTree.position.set(7.6 + Math.random() * 5.0, 0, z - 4);
      rightTree.scale.setScalar(0.88 + Math.random() * 0.58);
      scene.add(rightTree);
      roadsideProps.push({ mesh: rightTree, z: z - 4, spacing: 152 });

      // Snowy rock clusters along outer road shoulders
      if (i % 2 === 1) {
        const rockSide = i % 4 === 1 ? -1 : 1;
        const rock = buildSnowyRock(rockMat, snowCapMat, i + 1);
        rock.position.set(rockSide * (6.2 + Math.random() * 2.5), 0, z - 2.6);
        rock.scale.setScalar(0.75 + Math.random() * 0.55);
        scene.add(rock);
        roadsideProps.push({ mesh: rock, z: z - 2.6, spacing: 152 });
      }

      // Crossed grass & steppe bushes
      const grassL = buildCrossGrass(
        i % 3 === 0 ? bushMat : grassMat,
        i % 3 === 0 ? bushGeo : grassGeo,
        i % 3 === 0 ? 1.65 : 1.3
      );
      grassL.position.set(-5.2 - Math.random() * 2.2, -0.02, z - 2.2);
      grassL.scale.setScalar(0.85 + Math.random() * 0.45);
      scene.add(grassL);
      roadsideProps.push({ mesh: grassL, z: z - 2.2, spacing: 152 });

      const grassR = buildCrossGrass(
        i % 3 === 1 ? bushMat : grassMat,
        i % 3 === 1 ? bushGeo : grassGeo,
        i % 3 === 1 ? 1.65 : 1.3
      );
      grassR.position.set(5.2 + Math.random() * 2.2, -0.02, z - 5.4);
      grassR.scale.setScalar(0.85 + Math.random() * 0.45);
      scene.add(grassR);
      roadsideProps.push({ mesh: grassR, z: z - 5.4, spacing: 152 });

      if (i % 3 === 0) {
        const signGroup = new THREE.Group();
        const signMesh = new THREE.Mesh(signGeo, signMat);
        signMesh.position.y = 1.15;
        signGroup.add(signMesh);
        const signSide = i % 6 === 0 ? -4.75 : 4.75;
        signGroup.position.set(signSide, 0, z - 1.2);
        scene.add(signGroup);
        roadsideProps.push({ mesh: signGroup, z: z - 1.2, spacing: 152 });
      }

      if (i % 2 === 0) {
        const side = i % 4 === 0 ? -4.9 : 4.9;
        const lamp = buildStreetLamp(poleMat, bulbMat, lightPoolMat, side);
        lamp.position.set(side, 0, z);
        scene.add(lamp);
        roadsideProps.push({ mesh: lamp, z, spacing: 152 });
        streetLampProps.push({ mesh: lamp, side });
      }
    }

    // Textured Overhead Highway Gantries
    const arches: THREE.Group[] = [];
    for (let i = 0; i < 3; i++) {
      const arch = buildOverheadArch(poleMat, gantrySignMat, beaconMat);
      arch.position.set(0, 0, -28 - i * 48);
      scene.add(arch);
      arches.push(arch);
    }

    // Detailed Textured Wind Turbines on snowy background hills
    const turbines: Array<{ rotor: THREE.Group; speedMult: number }> = [];
    const turbinePlacements = [
      { x: -19, z: -64, scale: 1.05, speedMult: 1.0 },
      { x: 21, z: -74, scale: 1.15, speedMult: 0.88 },
      { x: -28, z: -94, scale: 1.22, speedMult: 1.12 },
      { x: 30, z: -102, scale: 1.0, speedMult: 0.94 },
    ];
    for (const tp of turbinePlacements) {
      const tb = buildWindTurbine(texLib, redBeaconMat);
      tb.group.position.set(tp.x, -0.04, tp.z);
      tb.group.scale.setScalar(tp.scale);
      tb.group.rotation.y = tp.x > 0 ? -0.18 : 0.18;
      scene.add(tb.group);
      turbines.push({ rotor: tb.rotor, speedMult: tp.speedMult });
    }

    // Atmospheric Falling 3D Snowflakes
    const moteCount = 190;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 28;
      motePos[i * 3 + 1] = 0.5 + Math.random() * 11;
      motePos[i * 3 + 2] = -Math.random() * 78;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({ color: 0xf5f9ff, size: 0.13, transparent: true, opacity: 0.72 })
    );
    scene.add(motes);

    // Shared Contact Shadow Geometry & Material
    const contactShadowGeo = new THREE.CircleGeometry(0.68, 16);
    contactShadowGeo.rotateX(-Math.PI / 2);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      color: 0x05070c,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });

    // Jerboa Hero (procedural baseline immediately + optional custom .zip/.gltf/.glb/.fbx from /public/models/jerboa/)
    const jerboaContainer = new THREE.Group();
    const jerboa = buildJerboaMesh();
    jerboaContainer.add(jerboa.group);
    scene.add(jerboaContainer);

    // Human Rival Intro Runner (procedural 3D runner immediately + optional FBX/GLTF/ZIP model from /public/models/rival/)
    const rivalContainer = new THREE.Group();
    rivalContainer.position.set(-1.35, 0, 1.85);
    rivalContainer.rotation.y = Math.PI;
    scene.add(rivalContainer);

    const proceduralRival = buildRivalHumanMesh(contactShadowGeo, contactShadowMat, !isSoftwareGl);
    rivalContainer.add(proceduralRival.group);

    // Soft front portrait light so the rival's face, eyes & expression read clearly at dusk
    const rivalFaceLight = new THREE.PointLight(0xfff1de, 5.5, 6.5, 1.35);
    rivalFaceLight.position.set(-1.35, 2.05, 3.2);
    scene.add(rivalFaceLight);

    let customJerboa: LoadedCustomJerboa | null = null;
    let fbxRival: LoadedFbxRival | null = null;
    let activeFbxRole: RivalAnimRole | null = null;
    let activeFbxAction: THREE.AnimationAction | null = null;
    let simReady = false;

    const setFbxAnimRole = (role: RivalAnimRole, timeScale = 1) => {
      if (!fbxRival) return;
      const targetAction =
        fbxRival.actions[role] ??
        (role === 'backward' ? fbxRival.actions.taunt ?? fbxRival.actions.run : fbxRival.actions.run);
      if (!targetAction) return;

      const resolvedScale =
        role === 'backward' && !fbxRival.hasBackwardClip && targetAction === fbxRival.actions.run
          ? -Math.abs(timeScale)
          : timeScale;

      targetAction.setEffectiveTimeScale(resolvedScale);
      if (activeFbxAction === targetAction && targetAction.isRunning()) {
        activeFbxRole = role;
        return;
      }

      const prevAction = activeFbxAction;
      targetAction.reset().setEffectiveWeight(1).play();
      if (prevAction && prevAction !== targetAction) {
        prevAction.crossFadeTo(targetAction, 0.22, false);
      }
      activeFbxAction = targetAction;
      activeFbxRole = role;
    };

    const modelsLoadPromise = Promise.allSettled([
      tryLoadJerboaModel(!isSoftwareGl),
      tryLoadRivalFbx(!isSoftwareGl),
    ]);

    let modelsApplied = false;
    const applyLoadedModels = (
      loadedJerboa: LoadedCustomJerboa | null,
      loadedRival: LoadedFbxRival | null
    ) => {
      if (modelsApplied) {
        loadedJerboa?.dispose();
        loadedRival?.dispose();
        return;
      }
      modelsApplied = true;
      if (loadedJerboa) {
        customJerboa = loadedJerboa;
        jerboa.group.visible = false;
        jerboaContainer.add(loadedJerboa.root);
      }
      if (loadedRival) {
        fbxRival = loadedRival;
        proceduralRival.group.visible = false;
        rivalContainer.add(loadedRival.root);
        activeFbxRole = null;
        activeFbxAction = null;
        setFbxAnimRole('run', 1.25);
      }
      if ((loadedJerboa || loadedRival) && !isSoftwareGl) {
        try {
          renderer.compile(scene, camera);
        } catch {
          // Proceed
        }
      }
    };

    void modelsLoadPromise.then(([jerboaRes, rivalRes]) => {
      const loadedJerboa = jerboaRes.status === 'fulfilled' ? jerboaRes.value : null;
      const loadedRival = rivalRes.status === 'fulfilled' ? rivalRes.value : null;
      if (cancelled) {
        loadedJerboa?.dispose();
        loadedRival?.dispose();
        return;
      }
      applyLoadedModels(loadedJerboa, loadedRival);
      if (!simReady) {
        lastTs = performance.now();
        simReady = true;
        setModelsReady(true);
      }
    });

    const safetyTimeoutId = window.setTimeout(() => {
      if (!cancelled && !simReady) {
        lastTs = performance.now();
        simReady = true;
        setModelsReady(true);
      }
    }, 45000);

    // Zero-allocation Snow Dust Burst Particles (kept visible during renderer.compile to avoid shader hitch)
    const dustCount = 18;
    const dustPos = new Float32Array(dustCount * 3);
    const dustVx = new Float32Array(dustCount);
    const dustVy = new Float32Array(dustCount);
    const dustVz = new Float32Array(dustCount);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({ color: 0xf5f9ff, size: 0.18, transparent: true, opacity: 0.001 });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    dustPoints.frustumCulled = false;
    scene.add(dustPoints);
    let dustLife = 0;

    const triggerDustBurst = (x: number, z = 0, y = 0.12) => {
      dustLife = 0.45;
      dustMat.opacity = 0.85;
      dustPoints.visible = true;
      for (let i = 0; i < dustCount; i++) {
        dustPos[i * 3] = x + (Math.random() - 0.5) * 0.55;
        dustPos[i * 3 + 1] = y + Math.random() * 0.25;
        dustPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.55;
        dustVx[i] = (Math.random() - 0.5) * 4.2;
        dustVy[i] = 1.4 + Math.random() * 2.6;
        dustVz[i] = 1.0 + Math.random() * 2.5;
      }
      dustGeo.attributes.position.needsUpdate = true;
    };

    // Instanced 3D Wood Splinters & Debris Pools (36 splinters in just 3 draw calls, pre-warmed at init)
    const splinterBarkMat = new THREE.MeshStandardMaterial({
      map: texLib.bark.map,
      normalMap: texLib.bark.normalMap,
      roughness: 0.9,
      metalness: 0.03,
    });
    const splinterCoreMat = new THREE.MeshStandardMaterial({
      map: texLib.woodRing.map,
      normalMap: texLib.woodRing.normalMap,
      roughness: 0.82,
      metalness: 0.04,
    });
    const splinterIronMat = new THREE.MeshStandardMaterial({
      map: texLib.steelPole.map,
      roughness: 0.5,
      metalness: 0.72,
      color: 0x8b6a58,
    });
    const splinterLongGeo = new THREE.BoxGeometry(0.11, 0.07, 0.52);
    const splinterWedgeGeo = new THREE.ConeGeometry(0.1, 0.44, 5);
    const splinterIronGeo = new THREE.BoxGeometry(0.16, 0.04, 0.24);

    const BARK_SPLINTER_CAP = 14;
    const CORE_SPLINTER_CAP = 14;
    const IRON_SPLINTER_CAP = 8;
    const TOTAL_SPLINTERS = BARK_SPLINTER_CAP + CORE_SPLINTER_CAP + IRON_SPLINTER_CAP;

    const splinterBarkInst = new THREE.InstancedMesh(splinterLongGeo, splinterBarkMat, BARK_SPLINTER_CAP);
    const splinterCoreInst = new THREE.InstancedMesh(splinterWedgeGeo, splinterCoreMat, CORE_SPLINTER_CAP);
    const splinterIronInst = new THREE.InstancedMesh(splinterIronGeo, splinterIronMat, IRON_SPLINTER_CAP);
    const splinterInstMeshes = [splinterBarkInst, splinterCoreInst, splinterIronInst] as const;
    const splinterInstCaps = [BARK_SPLINTER_CAP, CORE_SPLINTER_CAP, IRON_SPLINTER_CAP] as const;

    const _spMatrix = new THREE.Matrix4();
    const _spPos = new THREE.Vector3();
    const _spQuat = new THREE.Quaternion();
    const _spEuler = new THREE.Euler();
    const _spScale = new THREE.Vector3();

    _spMatrix.makeScale(0.0001, 0.0001, 0.0001);
    for (let k = 0; k < 3; k++) {
      const inst = splinterInstMeshes[k];
      inst.frustumCulled = false;
      inst.castShadow = !isSoftwareGl && !isCompactMobile;
      for (let j = 0; j < splinterInstCaps[k]; j++) {
        inst.setMatrixAt(j, _spMatrix);
      }
      inst.count = splinterInstCaps[k];
      inst.visible = true;
      inst.instanceMatrix.needsUpdate = true;
      scene.add(inst);
    }

    const spActive = new Uint8Array(TOTAL_SPLINTERS);
    const spKind = new Uint8Array(TOTAL_SPLINTERS);
    const spX = new Float32Array(TOTAL_SPLINTERS);
    const spY = new Float32Array(TOTAL_SPLINTERS);
    const spZ = new Float32Array(TOTAL_SPLINTERS);
    const spVx = new Float32Array(TOTAL_SPLINTERS);
    const spVy = new Float32Array(TOTAL_SPLINTERS);
    const spVz = new Float32Array(TOTAL_SPLINTERS);
    const spRotX = new Float32Array(TOTAL_SPLINTERS);
    const spRotY = new Float32Array(TOTAL_SPLINTERS);
    const spRotZ = new Float32Array(TOTAL_SPLINTERS);
    const spSpinX = new Float32Array(TOTAL_SPLINTERS);
    const spSpinY = new Float32Array(TOTAL_SPLINTERS);
    const spSpinZ = new Float32Array(TOTAL_SPLINTERS);
    const spBaseScale = new Float32Array(TOTAL_SPLINTERS);
    const spLife = new Float32Array(TOTAL_SPLINTERS);

    for (let i = 0; i < TOTAL_SPLINTERS; i++) {
      spKind[i] = i < BARK_SPLINTER_CAP ? 0 : i < BARK_SPLINTER_CAP + CORE_SPLINTER_CAP ? 1 : 2;
    }
    let activeSplinters = 0;

    const resetSplinterPool = (hideForRuntime: boolean) => {
      spActive.fill(0);
      activeSplinters = 0;
      if (hideForRuntime) {
        for (const inst of splinterInstMeshes) {
          inst.count = 0;
          inst.visible = false;
        }
      }
    };

    const triggerSplinterBurst = (x: number, z: number, count: number, bounceBack: boolean) => {
      let spawned = 0;
      for (let i = 0; i < TOTAL_SPLINTERS; i++) {
        if (spActive[i]) continue;
        spActive[i] = 1;
        activeSplinters++;
        spLife[i] = 1.15 + Math.random() * 0.45;
        spX[i] = x + (Math.random() - 0.5) * 0.85;
        spY[i] = 0.28 + Math.random() * 0.55;
        spZ[i] = z + (Math.random() - 0.5) * 0.35;
        spRotX[i] = Math.random() * Math.PI;
        spRotY[i] = Math.random() * Math.PI;
        spRotZ[i] = Math.random() * Math.PI;
        spBaseScale[i] = 0.75 + Math.random() * 0.75;
        spVx[i] = (Math.random() - 0.5) * 13.5;
        spVy[i] = 4.2 + Math.random() * 6.8;
        spVz[i] = bounceBack ? -5.5 + Math.random() * 6.5 : -2.0 + Math.random() * 7.5;
        spSpinX[i] = (Math.random() - 0.5) * 18;
        spSpinY[i] = (Math.random() - 0.5) * 18;
        spSpinZ[i] = (Math.random() - 0.5) * 18;
        spawned++;
        if (spawned >= count) break;
      }
      triggerDustBurst(x, z, 0.42);
    };

    // Obstacle & Collectible Materials (all obstacles are 100% synchronous 3D PBR meshes)
    const coinGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.11, 28);
    coinGeo.rotateX(Math.PI / 2);
    const coinFaceMat = new THREE.MeshStandardMaterial({
      map: texLib.coinFace.map,
      normalMap: texLib.coinFace.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: texLib.coinFace.roughnessMap,
      roughness: 0.28,
      metalness: 0.92,
      envMapIntensity: 1.35,
    });
    const coinRimMat = new THREE.MeshStandardMaterial({
      map: texLib.coinRim.map,
      normalMap: texLib.coinRim.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: texLib.coinRim.roughnessMap,
      roughness: 0.26,
      metalness: 0.92,
      envMapIntensity: 1.35,
    });
    const coinMaterials = [coinRimMat, coinFaceMat, coinFaceMat];

    const gemGeo = new THREE.OctahedronGeometry(0.42, 0);
    gemGeo.scale(0.92, 1.26, 0.92);
    const pinkBonusMat = new THREE.MeshStandardMaterial({
      map: texLib.crystal.map,
      normalMap: texLib.crystal.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: texLib.crystal.roughnessMap,
      roughness: 0.18,
      metalness: 0.38,
      emissiveMap: texLib.crystal.map,
      emissive: new THREE.Color(0xf472b6),
      emissiveIntensity: 0.42,
      envMapIntensity: 1.45,
    });

    type ObstacleStyle =
      | 'barrier'
      | 'rolling_log'
      | 'container'
      | 'tall_wall'
      | 'parcel'
      | 'cone';

    interface Entity {
      mesh: THREE.Group;
      shadowMesh?: THREE.Object3D;
      lane: number;
      z: number;
      kind: 'obstacle' | 'coin' | 'pink';
      style?: ObstacleStyle;
      unjumpable?: boolean;
      hitHeight: number;
      halfZ: number;
      rollPivot?: THREE.Group;
      rollExtraSpeed?: number;
      rollingStarted?: boolean;
      bounceY?: number;
      bounceVy?: number;
      shakeTimer?: number;
      knocked?: {
        vx: number;
        vy: number;
        vz: number;
        rx: number;
        ry: number;
        rz: number;
        timer: number;
      };
      active: boolean;
    }

    const entities: Entity[] = [];

    const isWeakObstacle = (style?: ObstacleStyle): boolean =>
      style === 'cone' || style === 'parcel' || style === 'barrier';

    const isStrongObstacle = (style?: ObstacleStyle): boolean =>
      style === 'container' || style === 'tall_wall';

    const obstacleCycle: ObstacleStyle[] = [
      'barrier',
      'rolling_log',
      'container',
      'parcel',
      'tall_wall',
      'cone',
      'rolling_log',
      'container',
    ];

    const pickFairLane = (
      targetZ: number,
      preferDiffFromLane?: number,
      avoidUnjumpableTrap?: boolean,
      isRollingLog?: boolean
    ): number => {
      const blockedByUnjumpable = avoidUnjumpableTrap
        ? new Set(
            entities
              .filter(
                (o) =>
                  o.active &&
                  o.kind === 'obstacle' &&
                  o.unjumpable &&
                  Math.abs(o.z - targetZ) < 11.5
              )
              .map((o) => o.lane)
          )
        : new Set<number>();

      const candidates = LANES.filter((ln) => {
        if (preferDiffFromLane !== undefined && ln === preferDiffFromLane) return false;
        if (avoidUnjumpableTrap && blockedByUnjumpable.size >= 2 && !blockedByUnjumpable.has(ln)) {
          return false;
        }
        return !entities.some((o) => {
          if (!o.active || o.lane !== ln) return false;
          return Math.abs(o.z - targetZ) < (isRollingLog ? 9.5 : 8.5);
        });
      });
      if (candidates.length > 0) {
        if (isRollingLog) {
          // Prefer lanes with another obstacle ahead in visible range once log starts rolling
          const actionLane = candidates.find((ln) =>
            entities.some(
              (o) =>
                o.active &&
                o.kind === 'obstacle' &&
                o.style !== 'rolling_log' &&
                o.lane === ln &&
                o.z > targetZ + 8.5 &&
                o.z < targetZ + 19.5
            )
          );
          if (actionLane !== undefined && Math.random() < 0.72) return actionLane;
        }
        return candidates[Math.floor(Math.random() * candidates.length)];
      }
      return Math.floor(Math.random() * 3);
    };

    const spawnPool = (hideEffects = true) => {
      for (const e of entities) scene.remove(e.mesh);
      entities.length = 0;
      resetSplinterPool(hideEffects);

      let obstacleSeq = 0;
      let lastObsLane = -1;
      let containerVariant = 0;

      const scriptedIntroCoinLanes = [0, 2, 0, 2, 1];
      const scriptedIntroObsLanes = [0, 2, 0, 2, 0, 2];

      for (let i = 0; i < 16; i++) {
        const isCoin = i % 2 === 1;
        const isPink = i === 13;
        const z = -30 - i * 10.5;

        if (isPink || isCoin) {
          const group = new THREE.Group();
          if (isPink) {
            const gem = new THREE.Mesh(gemGeo, pinkBonusMat);
            gem.position.y = 0.86;
            gem.castShadow = !isSoftwareGl;
            group.add(gem);
          } else {
            const coin = new THREE.Mesh(coinGeo, coinMaterials);
            coin.position.y = 0.76;
            coin.castShadow = !isSoftwareGl;
            group.add(coin);
          }
          const coinIdx = Math.floor(i / 2);
          const lane =
            i < 10 ? scriptedIntroCoinLanes[coinIdx % scriptedIntroCoinLanes.length] : pickFairLane(z);
          group.position.set(LANE_X[lane], 0, z);
          scene.add(group);
          entities.push({
            mesh: group,
            lane,
            z,
            kind: isPink ? 'pink' : 'coin',
            hitHeight: 1.38,
            halfZ: 0.65,
            active: true,
          });
        } else {
          const style = obstacleCycle[obstacleSeq % obstacleCycle.length];
          obstacleSeq++;

          let group: THREE.Group;
          let unjumpable = false;
          let hitHeight = 0.94;
          let halfZ = 0.52;
          let rollPivot: THREE.Group | undefined;
          let rollExtraSpeed = 0;

          if (style === 'barrier') {
            group = buildBarrierObstacle(
              texLib,
              contactShadowGeo,
              contactShadowMat,
              poleMat,
              concreteFootMat,
              snowCapMat,
              amberBeaconMat,
              !isSoftwareGl
            );
            hitHeight = 0.94;
            halfZ = 0.42;
          } else if (style === 'rolling_log') {
            const built = buildRollingLogObstacle(
              texLib,
              contactShadowGeo,
              contactShadowMat,
              !isSoftwareGl
            );
            group = built.group;
            rollPivot = built.rollPivot;
            rollExtraSpeed = 6.8;
            hitHeight = 0.98;
            halfZ = 0.52;
          } else if (style === 'container') {
            group = buildShippingContainerObstacle(
              texLib,
              containerVariant++,
              contactShadowGeo,
              contactShadowMat,
              snowCapMat,
              redBeaconMat,
              !isSoftwareGl
            );
            unjumpable = true;
            hitHeight = 3.15;
            halfZ = 1.92;
          } else if (style === 'tall_wall') {
            group = buildTallWallObstacle(
              texLib,
              contactShadowGeo,
              contactShadowMat,
              poleMat,
              snowCapMat,
              redBeaconMat,
              !isSoftwareGl
            );
            unjumpable = true;
            hitHeight = 3.1;
            halfZ = 0.48;
          } else if (style === 'parcel') {
            group = buildParcelCrateObstacle(
              texLib,
              contactShadowGeo,
              contactShadowMat,
              snowCapMat,
              !isSoftwareGl
            );
            hitHeight = 0.94;
            halfZ = 0.56;
          } else {
            group = buildTrafficConeObstacle(
              texLib,
              contactShadowGeo,
              contactShadowMat,
              snowCapMat,
              !isSoftwareGl
            );
            hitHeight = 0.92;
            halfZ = 0.38;
          }

          const obsIdx = obstacleSeq - 1;
          const lane =
            i <= 10
              ? scriptedIntroObsLanes[obsIdx % scriptedIntroObsLanes.length]
              : pickFairLane(
                  z,
                  unjumpable ? lastObsLane : undefined,
                  unjumpable,
                  style === 'rolling_log'
                );
          lastObsLane = lane;

          group.position.set(LANE_X[lane], 0, z);
          scene.add(group);
          entities.push({
            mesh: group,
            shadowMesh: group.getObjectByName('contact_shadow') ?? undefined,
            lane,
            z,
            kind: 'obstacle',
            style,
            unjumpable,
            hitHeight,
            halfZ,
            rollPivot,
            rollExtraSpeed,
            rollingStarted: false,
            active: true,
          });
        }
      }
    };
    spawnPool(false);

    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Proceed
      }
    }
    resetSplinterPool(true);
    dustPoints.visible = false;
    dustMat.opacity = 0;

    let touchStartX = 0;
    let touchStartY = 0;
    let handledTouch = false;
    const onTouchStart = (e: TouchEvent) => {
      handledTouch = true;
      if (e.touches[0]) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (!e.changedTouches[0]) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy)) {
        moveLane(dx > 0 ? 1 : -1);
      } else if (dy < -24 || (Math.abs(dx) < 20 && Math.abs(dy) < 20)) {
        triggerJump();
      }
    };
    const onMouseDown = () => {
      if (handledTouch) {
        handledTouch = false;
        return;
      }
      triggerJump();
    };
    renderer.domElement.addEventListener('touchstart', onTouchStart, { passive: true });
    renderer.domElement.addEventListener('touchend', onTouchEnd, { passive: true });
    renderer.domElement.addEventListener('mousedown', onMouseDown);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w < 10 || h < 10) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    resizeObserver?.observe(container);
    requestAnimationFrame(onResize);

    let speed = 15.8;
    let distAcc = 0;
    let coinAcc = 0;
    let bonusScoreAcc = 0;
    let dead = false;
    let animPhase = 0;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let lastTs = performance.now();
    let frameId = 0;
    let cancelled = false;

    // Rival Intro Choreography State
    let rivalTimer = 0;
    let rivalActive = true;
    let rivalX = -1.35;
    let rivalZ = 1.85;
    let rivalBurstDone = false;
    const _rivalHeadProj = new THREE.Vector3();
    const _camCurrentLook = new THREE.Vector3(0, 0.95, -4);
    const _camTargetPos = new THREE.Vector3();
    const _camTargetLook = new THREE.Vector3();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext | null;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (cancelled) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (cancelled) return;
      const now = performance.now();
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      elapsed += dt;

      // Live atmospheric fog strength (never below baseline minimum)
      const fogBounds = getFogBounds(fogStrengthRef.current);
      sceneFog.near = fogBounds.near;
      sceneFog.far = fogBounds.far;

      // Sky, turbines & beacons ambient animations
      skyMat.uniforms.uTime.value = elapsed;
      stars.rotation.y += dt * 0.006;
      for (const tb of turbines) {
        tb.rotor.rotation.z -= dt * 1.45 * tb.speedMult;
      }
      const redPulse = 0.52 + Math.sin(elapsed * 4.5) * 0.45;
      redBeaconMat.color.setRGB(1.0, 0.14 + redPulse * 0.18, 0.12 + redPulse * 0.12);
      const amberPulse = 0.5 + Math.cos(elapsed * 5.2) * 0.45;
      amberBeaconMat.color.setRGB(1.0, 0.58 + amberPulse * 0.25, 0.08);

      if (simReady && controlsRef.current.restartFlag) {
        controlsRef.current.restartFlag = false;
        speed = 15.8;
        distAcc = 0;
        coinAcc = 0;
        bonusScoreAcc = 0;
        dead = false;
        jerboaContainer.position.set(0, 0, 0);
        jerboaContainer.rotation.set(0, 0, 0);
        if (customJerboa) {
          customJerboa.root.position.set(0, 0, 0);
          customJerboa.root.rotation.set(0, 0, 0);
          customJerboa.resetAnimation();
        }
        rivalTimer = 0;
        rivalActive = true;
        rivalX = -1.35;
        rivalZ = 1.85;
        rivalBurstDone = false;
        rivalContainer.visible = true;
        rivalContainer.position.set(rivalX, 0, rivalZ);
        rivalContainer.rotation.set(0, Math.PI, 0);
        rivalFaceLight.intensity = 5.5;
        rivalFaceLight.position.set(rivalX, 2.05, rivalZ + 1.45);
        activeFbxRole = null;
        activeFbxAction = null;
        setFbxAnimRole('run', 1.25);
        if (speechBubbleRef.current) {
          speechBubbleRef.current.style.display = 'none';
        }
        camera.position.set(0, 3.75, 6.0);
        camera.fov = 58;
        camera.updateProjectionMatrix();
        _camCurrentLook.set(0, 0.95, -4);
        camera.lookAt(_camCurrentLook);
        spawnPool();
      }

      if (simReady && !dead) {
        speed = Math.min(32, speed + dt * 0.2);
        distAcc += speed * dt;
        animPhase += dt * (speed * 0.85);

        // Scroll road, snow terrain, curbs & flanking snowbanks in world-unit sync
        scrollPBRSetY(texLib.road, (speed * dt) / 12.5);
        scrollPBRSetY(texLib.snow, (speed * dt) / 10.0);
        scrollPBRSetY(texLib.curb, (speed * dt) / (175 / 22));
        scrollPBRSetY(texLib.snowBank, (speed * dt) / 6.25);

        // Scroll road reflectors (direct matrix translation without per-frame decompose)
        for (let i = 0; i < reflectorCount; i++) {
          let z = reflectorZ[i] + speed * dt;
          if (z > 8) z -= 143;
          reflectorZ[i] = z;
          reflMatrix.elements[12] = reflectorX[i];
          reflMatrix.elements[13] = 0.24;
          reflMatrix.elements[14] = z;
          reflectors.setMatrixAt(i, reflMatrix);
        }
        reflectors.instanceMatrix.needsUpdate = true;

        // Scroll trees, rocks, bushes, signs & streetlamps
        for (const prop of roadsideProps) {
          prop.z += speed * dt;
          if (prop.z > 10) prop.z -= prop.spacing;
          prop.mesh.position.z = prop.z;
        }

        // Snap the 2 warm PointLights to the 2 closest streetlamps near the player
        let bestA: { z: number; x: number } | null = null;
        let bestB: { z: number; x: number } | null = null;
        let distA = Infinity;
        let distB = Infinity;
        for (const lp of streetLampProps) {
          const d = Math.abs(lp.mesh.position.z + 4);
          if (d < distA) {
            distB = distA;
            bestB = bestA;
            distA = d;
            bestA = {
              z: lp.mesh.position.z,
              x: lp.mesh.position.x + (lp.side > 0 ? -1.3 : 1.3),
            };
          } else if (d < distB) {
            distB = d;
            bestB = {
              z: lp.mesh.position.z,
              x: lp.mesh.position.x + (lp.side > 0 ? -1.3 : 1.3),
            };
          }
        }
        if (bestA) lampPointLights[0].position.set(bestA.x, 4.9, bestA.z);
        if (bestB) lampPointLights[1].position.set(bestB.x, 4.9, bestB.z);

        // Scroll overhead arches
        for (const arch of arches) {
          arch.position.z += speed * dt;
          if (arch.position.z > 10) arch.position.z -= 144;
        }
        beaconMat.color.setHSL(0.91, 0.85, 0.56 + Math.sin(elapsed * 5) * 0.22);

        // Atmospheric snow motes streaming past player
        const mp = moteGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < moteCount; i++) {
          let z = mp.getZ(i) + speed * 1.15 * dt;
          let y = mp.getY(i) - 1.6 * dt;
          if (z > 6) {
            z = -74 - Math.random() * 12;
            y = 1 + Math.random() * 10;
          }
          if (y < 0.2) y = 10;
          mp.setY(i, y);
          mp.setZ(i, z);
        }
        mp.needsUpdate = true;

        // Smooth lane damping & banking tilt
        const targetX = LANE_X[controlsRef.current.lane];
        const prevX = jerboaContainer.position.x;
        jerboaContainer.position.x = THREE.MathUtils.damp(prevX, targetX, 15, dt);
        const lateralVel = (jerboaContainer.position.x - prevX) / Math.max(dt, 0.001);
        jerboaContainer.rotation.z = THREE.MathUtils.damp(
          jerboaContainer.rotation.z,
          THREE.MathUtils.clamp(-lateralVel * 0.036, -0.34, 0.34),
          12,
          dt
        );
        heroFillLight.position.x = jerboaContainer.position.x * 0.6;

        // Jump arc & landing dust
        if (!controlsRef.current.onGround) {
          jerboaContainer.position.y += controlsRef.current.vy * dt;
          controlsRef.current.vy -= 30 * dt;
          if (jerboaContainer.position.y <= 0) {
            jerboaContainer.position.y = 0;
            controlsRef.current.vy = 0;
            controlsRef.current.onGround = true;
            customJerboa?.triggerLandingSquash();
            triggerDustBurst(jerboaContainer.position.x);
          }
        }

        // Custom GLTF/GLB/FBX Jerboa animation or procedural SkinnedMesh hopping kinematics
        if (customJerboa) {
          if (customJerboa.mixer && customJerboa.hasAnimation) {
            const animSpeedFactor = controlsRef.current.onGround
              ? THREE.MathUtils.clamp(speed / 15.8, 0.9, 1.45)
              : 0.65;
            customJerboa.mixer.update(dt * animSpeedFactor);
            customJerboa.root.position.y = 0;
            customJerboa.root.rotation.x = controlsRef.current.onGround
              ? 0
              : THREE.MathUtils.clamp(controlsRef.current.vy * 0.025, -0.22, 0.22);
          } else {
            customJerboa.updateProcedural(
              animPhase,
              dt,
              controlsRef.current.onGround,
              controlsRef.current.vy,
              lateralVel
            );
          }
        } else {
          const hopBounce = controlsRef.current.onGround ? Math.abs(Math.sin(animPhase)) * 0.17 : 0;
          jerboa.torso.position.y = 0.62 + hopBounce;
          jerboa.headGroup.position.y = 0.94 + hopBounce * 0.85;
          jerboa.headGroup.rotation.x = Math.sin(animPhase) * 0.08;
          const legSwing = Math.sin(animPhase) * 0.62;
          jerboa.leftLeg.rotation.x = legSwing;
          jerboa.rightLeg.rotation.x = -legSwing * 0.65;
          jerboa.tailGroup.rotation.x = Math.sin(animPhase * 0.8) * 0.16;
          jerboa.tailGroup.rotation.y = Math.cos(animPhase * 0.5) * 0.12;
          jerboa.ears[0].rotation.x = -0.18 + Math.sin(animPhase) * 0.15;
          jerboa.ears[1].rotation.x = -0.18 + Math.cos(animPhase) * 0.15;
        }

        // Zero-allocation dust particle update
        if (dustLife > 0) {
          dustLife -= dt;
          if (dustLife <= 0) {
            dustLife = 0;
            dustPoints.visible = false;
          } else {
            dustMat.opacity = Math.max(0, dustLife * 1.8);
            for (let i = 0; i < dustCount; i++) {
              dustPos[i * 3] += dustVx[i] * dt;
              dustPos[i * 3 + 1] += dustVy[i] * dt;
              dustPos[i * 3 + 2] += dustVz[i] * dt;
              dustVy[i] -= 6 * dt;
            }
            dustGeo.attributes.position.needsUpdate = true;
          }
        }

        // Update flying 3D wood splinters via batched InstancedMeshes (zero per-frame GC allocations)
        if (activeSplinters > 0) {
          let barkCount = 0;
          let coreCount = 0;
          let ironCount = 0;
          for (let i = 0; i < TOTAL_SPLINTERS; i++) {
            if (!spActive[i]) continue;
            spLife[i] -= dt;
            spX[i] += spVx[i] * dt;
            spY[i] += spVy[i] * dt;
            spZ[i] += (speed + spVz[i]) * dt;
            spVy[i] -= 21 * dt;
            if (spY[i] < 0.06) {
              spY[i] = 0.06;
              spVy[i] = Math.abs(spVy[i]) * 0.36;
              spVx[i] *= 0.72;
              spVz[i] *= 0.72;
            }
            spRotX[i] += spSpinX[i] * dt;
            spRotY[i] += spSpinY[i] * dt;
            spRotZ[i] += spSpinZ[i] * dt;

            if (spLife[i] <= 0 || spZ[i] > 10) {
              spActive[i] = 0;
              activeSplinters = Math.max(0, activeSplinters - 1);
              continue;
            }

            const s = spBaseScale[i] * (spLife[i] < 0.25 ? Math.max(0.05, spLife[i] / 0.25) : 1);
            _spPos.set(spX[i], spY[i], spZ[i]);
            _spEuler.set(spRotX[i], spRotY[i], spRotZ[i]);
            _spQuat.setFromEuler(_spEuler);
            _spScale.set(s, s, s);
            _spMatrix.compose(_spPos, _spQuat, _spScale);

            const kind = spKind[i];
            if (kind === 0) splinterBarkInst.setMatrixAt(barkCount++, _spMatrix);
            else if (kind === 1) splinterCoreInst.setMatrixAt(coreCount++, _spMatrix);
            else splinterIronInst.setMatrixAt(ironCount++, _spMatrix);
          }

          splinterBarkInst.count = barkCount;
          splinterBarkInst.visible = barkCount > 0;
          if (barkCount > 0) splinterBarkInst.instanceMatrix.needsUpdate = true;

          splinterCoreInst.count = coreCount;
          splinterCoreInst.visible = coreCount > 0;
          if (coreCount > 0) splinterCoreInst.instanceMatrix.needsUpdate = true;

          splinterIronInst.count = ironCount;
          splinterIronInst.visible = ironCount > 0;
          if (ironCount > 0) splinterIronInst.instanceMatrix.needsUpdate = true;
        }

        // Visible field-of-view threshold for activating rolling logs (adapts to fog distance)
        const logTriggerZ = Math.max(-52, 6 - sceneFog.far * 0.62);

        // Move, roll, collide & smash/shatter entities
        for (const ent of entities) {
          if (ent.knocked) {
            // Knocked weak obstacle flying/tumbling dramatically out of the lane
            const k = ent.knocked;
            k.timer += dt;
            ent.mesh.position.x += k.vx * dt;
            ent.mesh.position.y += k.vy * dt;
            ent.z += (speed + k.vz) * dt;
            ent.mesh.position.z = ent.z;
            k.vy -= 20 * dt;
            if (ent.mesh.position.y < 0.15) {
              ent.mesh.position.y = 0.15;
              k.vy = Math.abs(k.vy) * 0.38;
              k.vx *= 0.78;
            }
            ent.mesh.rotation.x += k.rx * dt;
            ent.mesh.rotation.y += k.ry * dt;
            ent.mesh.rotation.z += k.rz * dt;
            if (k.timer > 1.35) {
              ent.mesh.visible = false;
            }
          } else {
            let entAdvance = speed;

            // Rolling log begins rolling ONLY once it enters the camera field of view
            if (ent.active && ent.style === 'rolling_log' && ent.rollPivot) {
              if (!ent.rollingStarted && ent.z >= logTriggerZ) {
                ent.rollingStarted = true;
                ent.bounceVy = 1.65;
                triggerDustBurst(LANE_X[ent.lane], ent.z, 0.2);
              }

              if (ent.rollingStarted) {
                const extra = ent.rollExtraSpeed ?? 6.8;
                entAdvance = speed + extra;
                ent.rollPivot.rotation.x += (extra / 0.5) * dt;

                // Log vertical crush hop physics
                if (ent.bounceVy !== undefined && (ent.bounceVy !== 0 || (ent.bounceY ?? 0) > 0)) {
                  ent.bounceY = (ent.bounceY ?? 0) + ent.bounceVy * dt;
                  ent.bounceVy -= 22 * dt;
                  if (ent.bounceY <= 0) {
                    ent.bounceY = 0;
                    ent.bounceVy = 0;
                  }
                  ent.mesh.position.y = ent.bounceY;
                }

                // Check collisions against obstacles ahead in the same lane
                for (const other of entities) {
                  if (other === ent || !other.active || other.kind !== 'obstacle' || other.lane !== ent.lane) {
                    continue;
                  }
                  if (other.z > ent.z && other.z - other.halfZ <= ent.z + ent.halfZ + 0.18) {
                    if (isWeakObstacle(other.style)) {
                      // Smash weak obstacle aside cleanly without stopping the rolling log!
                      other.active = false;
                      if (other.shadowMesh) other.shadowMesh.visible = false;
                      const side = Math.random() > 0.5 ? 1 : -1;
                      other.knocked = {
                        vx: side * (5.8 + Math.random() * 4.2),
                        vy: 6.4 + Math.random() * 3.0,
                        vz: extra + 2.8 + Math.random() * 2.5,
                        rx: (Math.random() - 0.5) * 10,
                        ry: (Math.random() - 0.5) * 12,
                        rz: -side * (6 + Math.random() * 6),
                        timer: 0,
                      };
                      ent.bounceVy = 3.2;
                      triggerSplinterBurst(LANE_X[ent.lane], other.z, 7, false);
                    } else if (isStrongObstacle(other.style)) {
                      // Shatter the rolling log into flying wood splinters against steel/concrete!
                      ent.active = false;
                      ent.mesh.visible = false;
                      other.shakeTimer = 0.24;
                      triggerSplinterBurst(LANE_X[ent.lane], other.z - other.halfZ, 22, true);
                      break;
                    }
                  }
                }
              }
            }

            ent.z += entAdvance * dt;
            ent.mesh.position.z = ent.z;

            if (ent.shakeTimer && ent.shakeTimer > 0) {
              ent.shakeTimer = Math.max(0, ent.shakeTimer - dt);
              const amp = (ent.shakeTimer / 0.24) * 0.055;
              ent.mesh.position.x = LANE_X[ent.lane] + Math.sin(elapsed * 75) * amp;
              if (ent.shakeTimer === 0) ent.mesh.position.x = LANE_X[ent.lane];
            }

            if (ent.kind !== 'obstacle') {
              ent.mesh.rotation.y += dt * 3.8;
              ent.mesh.position.y = Math.sin(elapsed * 4 + ent.z * 0.3) * 0.12;
            }
          }

          // Asymmetric jerboa torso Z-bounds [-0.42, +0.28] prevent hitting trailing air behind passed obstacles
          const zOverlap = ent.z + ent.halfZ > -0.42 && ent.z - ent.halfZ < 0.28;
          if (ent.active && zOverlap) {
            const dx = Math.abs(jerboaContainer.position.x - LANE_X[ent.lane]);
            const dy = jerboaContainer.position.y;

            if (ent.kind === 'obstacle') {
              if ((!rivalActive || rivalTimer >= 4.4) && dx < 0.78 && dy < ent.hitHeight) {
                dead = true;
                setGameOver(true);
                const finalDist = Math.floor(distAcc);
                setDistance(finalDist);
                setScore(finalDist + bonusScoreAcc);
                callbacksRef.current.onRunFinished(finalDist, coinAcc);
              }
            } else {
              if (dx < 0.95 && dy < ent.hitHeight) {
                ent.active = false;
                ent.mesh.visible = false;
                if (ent.kind === 'pink') {
                  coinAcc += 5;
                  bonusScoreAcc += 150;
                } else {
                  coinAcc += 1;
                  bonusScoreAcc += 25;
                }
                setCoins(coinAcc);
                triggerDustBurst(jerboaContainer.position.x);
                callbacksRef.current.onCoinPickupSound();
              }
            }
          }

          if (ent.z > 10) {
            const furthestZ = entities.reduce((min, o) => Math.min(min, o.z), -34);
            const spacingGap = ent.unjumpable ? 12.5 + Math.random() * 5.0 : 9.0 + Math.random() * 5.2;
            ent.z = Math.min(-92, furthestZ - spacingGap);

            const nextLane = pickFairLane(
              ent.z,
              undefined,
              ent.unjumpable,
              ent.style === 'rolling_log'
            );
            ent.lane = nextLane;
            ent.knocked = undefined;
            ent.shakeTimer = undefined;
            ent.rollingStarted = false;
            ent.bounceY = 0;
            ent.bounceVy = 0;
            if (ent.shadowMesh) ent.shadowMesh.visible = true;
            if (ent.rollPivot) ent.rollPivot.rotation.x = 0;
            ent.mesh.rotation.set(0, 0, 0);
            ent.mesh.position.set(LANE_X[ent.lane], 0, ent.z);
            ent.active = true;
            ent.mesh.visible = true;
          }
        }

        // Update Scripted Human Rival Intro Choreography & Speech Bubble (zero erratic collision dodging)
        if (rivalActive) {
          rivalTimer += dt;
          let targetRivalX = 0;
          let targetRivalZ = -3.6;
          let targetRotY = Math.PI;
          let strideDir = 1;
          let strideSpeed = 14;
          let isTaunting = false;
          let showSpeech = false;

          if (rivalTimer < 1.25) {
            // Phase 1: Passes jerboa cleanly along left gap and pulls smoothly into center showcase lane
            const p = THREE.MathUtils.clamp(rivalTimer / 1.25, 0, 1);
            const easeOut = 1 - Math.pow(1 - p, 2.2);
            targetRivalX = THREE.MathUtils.lerp(-1.35, 0.0, Math.pow(p, 1.55));
            targetRivalZ = THREE.MathUtils.lerp(1.85, -3.35, easeOut);
            targetRotY = Math.PI;
            strideDir = 1;
            strideSpeed = 15.5;
            setFbxAnimRole('run', 1.35);
          } else if (rivalTimer < 1.85) {
            // Phase 2: Smooth 180-degree turn right in front of the camera
            const p = THREE.MathUtils.clamp((rivalTimer - 1.25) / 0.6, 0, 1);
            const smooth = p * p * (3 - 2 * p);
            targetRivalX = 0.0;
            targetRivalZ = THREE.MathUtils.lerp(-3.35, -3.6, smooth);
            targetRotY = THREE.MathUtils.lerp(Math.PI, 0, smooth);
            strideDir = smooth > 0.5 ? -1 : 1;
            strideSpeed = 12.5;
            if (fbxRival?.actions.turn) setFbxAnimRole('turn', 1.25);
            else setFbxAnimRole(smooth > 0.5 ? 'backward' : 'run', 1.15);
          } else if (rivalTimer < 5.15) {
            // Phase 3: Confident close-up backpedal down scripted clear center lane with face toward camera
            const p = (rivalTimer - 1.85) / 3.3;
            targetRivalX = Math.sin((rivalTimer - 1.85) * 1.1) * 0.22;
            targetRivalZ = -3.6 - Math.sin(p * Math.PI) * 0.55;
            targetRotY = Math.sin((rivalTimer - 1.85) * 1.1) * -0.06;
            strideDir = -1;
            strideSpeed = 13.0;
            isTaunting = true;
            showSpeech = rivalTimer < 4.95;
            setFbxAnimRole('backward', 1.18);
          } else {
            // Phase 4: Turns back forward and rockets away down the clear center lane
            const p = THREE.MathUtils.clamp((rivalTimer - 5.15) / 0.38, 0, 1);
            const smooth = p * p * (3 - 2 * p);
            targetRotY = THREE.MathUtils.lerp(0, -Math.PI, smooth);
            targetRivalX = THREE.MathUtils.damp(rivalX, 0, 6, dt);
            const dashElapsed = Math.max(0, rivalTimer - 5.3);
            targetRivalZ = -3.6 - dashElapsed * 24 - dashElapsed * dashElapsed * 14;
            strideDir = 1;
            strideSpeed = 17.5;
            if (!rivalBurstDone && rivalTimer > 5.3) {
              rivalBurstDone = true;
              triggerDustBurst(rivalX, rivalZ, 0.14);
            }
            setFbxAnimRole('run', 1.65);
          }

          rivalX = THREE.MathUtils.damp(rivalX, targetRivalX, 11, dt);
          rivalZ = THREE.MathUtils.damp(rivalZ, targetRivalZ, rivalTimer >= 5.15 ? 12 : 9, dt);

          rivalContainer.position.set(rivalX, 0, rivalZ);
          rivalContainer.rotation.y = targetRotY;

          // Keep portrait light aimed straight at his face while facing us
          rivalFaceLight.position.set(rivalX, 2.02, rivalZ + 1.45);
          rivalFaceLight.intensity =
            rivalTimer < 1.25 ? 2.5 : rivalTimer < 5.15 ? 6.2 : Math.max(0, 6.2 * (1 - (rivalTimer - 5.15) * 1.4));

          if (fbxRival) {
            if (fbxRival.hasAnyAnimation) {
              fbxRival.mixer.update(dt);
            } else {
              const rPhase = rivalTimer * strideSpeed * strideDir;
              fbxRival.root.position.y = Math.abs(Math.cos(rPhase)) * 0.08;
              fbxRival.root.rotation.x = strideDir > 0 ? 0.1 : -0.05;
            }
          } else {
            const rPhase = rivalTimer * strideSpeed * strideDir;
            const swing = Math.sin(rPhase);
            const opposite = Math.sin(rPhase + Math.PI);
            const bounce = Math.abs(Math.cos(rPhase)) * 0.08;

            proceduralRival.bodyPivot.position.y = 0.96 + bounce;
            proceduralRival.torsoGroup.rotation.x = strideDir > 0 ? 0.18 : -0.04;
            proceduralRival.torsoGroup.rotation.y = swing * 0.12;
            // Slightly tilt chin up toward camera lens so eyes, brows & mouth read crisply
            proceduralRival.headGroup.rotation.x = isTaunting
              ? -0.1 + Math.sin(rivalTimer * 14) * 0.04
              : strideDir > 0
                ? -0.1
                : -0.05;
            proceduralRival.headGroup.rotation.y = isTaunting ? Math.sin(rivalTimer * 2.8) * 0.12 : 0;

            proceduralRival.scarfTail.rotation.x = 0.18 + Math.sin(rivalTimer * 14) * 0.28;
            proceduralRival.scarfTail.rotation.y = Math.cos(rivalTimer * 10) * 0.22;

            // Articulated Hip + Knee Sprint / Backpedal Cycle
            proceduralRival.leftHip.rotation.x = swing * 0.88;
            proceduralRival.rightHip.rotation.x = opposite * 0.88;
            proceduralRival.leftKnee.rotation.x = Math.max(0, -swing * strideDir) * 1.05;
            proceduralRival.rightKnee.rotation.x = Math.max(0, -opposite * strideDir) * 1.05;

            // Arms (Right arm lifts & gestures smugly while speaking backwards!)
            proceduralRival.leftShoulder.rotation.x = opposite * 0.82;
            if (isTaunting) {
              proceduralRival.rightShoulder.rotation.x = -1.22 + Math.sin(rivalTimer * 9) * 0.24;
              proceduralRival.rightShoulder.rotation.z = 0.28 + Math.cos(rivalTimer * 6) * 0.12;
              const jaw = 0.7 + Math.abs(Math.sin(rivalTimer * 22)) * 1.95;
              proceduralRival.mouthMesh.scale.set(1, jaw, 1);
            } else {
              proceduralRival.rightShoulder.rotation.x = swing * 0.82;
              proceduralRival.rightShoulder.rotation.z = 0;
              proceduralRival.mouthMesh.scale.set(1, 1, 1);
            }
          }

          if (rivalZ < -96) {
            rivalActive = false;
            rivalContainer.visible = false;
            rivalFaceLight.intensity = 0;
            if (speechBubbleRef.current) speechBubbleRef.current.style.display = 'none';
          }
        }

        // Camera choreography: smooth dramatic face zoom on the running rival at intro start, then return to chase view
        let zoomWeight = 0;
        if (rivalActive && rivalTimer >= 0.85 && rivalTimer < 5.05) {
          if (rivalTimer < 1.75) {
            const t = THREE.MathUtils.clamp((rivalTimer - 0.85) / 0.9, 0, 1);
            zoomWeight = t * t * (3 - 2 * t);
          } else if (rivalTimer < 3.85) {
            zoomWeight = 1;
          } else {
            const t = THREE.MathUtils.clamp((rivalTimer - 3.85) / 1.2, 0, 1);
            zoomWeight = 1 - t * t * (3 - 2 * t);
          }
        }

        const baseCamX = jerboaContainer.position.x * 0.42;
        const baseLookX = jerboaContainer.position.x * 0.22;
        const baseFov = 58 + (speed - 15.8) * 0.58;

        const rivalFaceY = fbxRival ? fbxRival.headHeight * 0.8 : 1.7;
        const zoomCamZ = rivalZ + 2.15;
        const zoomCamY = rivalFaceY + 0.06;
        const zoomLookY = rivalFaceY + 0.08;

        _camTargetPos.set(
          THREE.MathUtils.lerp(baseCamX, rivalX, zoomWeight),
          THREE.MathUtils.lerp(3.75, zoomCamY, zoomWeight),
          THREE.MathUtils.lerp(6.0, zoomCamZ, zoomWeight)
        );
        _camTargetLook.set(
          THREE.MathUtils.lerp(baseLookX, rivalX, zoomWeight),
          THREE.MathUtils.lerp(0.95, zoomLookY, zoomWeight),
          THREE.MathUtils.lerp(-4, rivalZ, zoomWeight)
        );

        const camFollowRate = zoomWeight > 0.001 ? 14 : 7;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTargetPos.x, camFollowRate, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTargetPos.y, camFollowRate, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTargetPos.z, camFollowRate, dt);

        _camCurrentLook.x = THREE.MathUtils.damp(_camCurrentLook.x, _camTargetLook.x, camFollowRate, dt);
        _camCurrentLook.y = THREE.MathUtils.damp(_camCurrentLook.y, _camTargetLook.y, camFollowRate, dt);
        _camCurrentLook.z = THREE.MathUtils.damp(_camCurrentLook.z, _camTargetLook.z, camFollowRate, dt);
        camera.lookAt(_camCurrentLook);

        const targetFov = THREE.MathUtils.lerp(baseFov, 41, zoomWeight);
        const nextFov = THREE.MathUtils.damp(camera.fov, targetFov, 8, dt);
        if (Math.abs(nextFov - camera.fov) > 0.004) {
          camera.fov = nextFov;
          camera.updateProjectionMatrix();
        }
        camera.updateMatrixWorld();

        // Project comic speech bubble cleanly above rival's head AFTER updating camera transforms
        const bubbleEl = speechBubbleRef.current;
        if (bubbleEl) {
          const showBubble = rivalActive && rivalTimer >= 1.85 && rivalTimer < 4.95;
          if (showBubble) {
            const cw = container.clientWidth;
            const ch = container.clientHeight;
            const headH = fbxRival ? fbxRival.headHeight : 2.18;
            _rivalHeadProj.set(rivalX, headH, rivalZ).project(camera);
            if (_rivalHeadProj.z < 1) {
              const rawSx = (_rivalHeadProj.x * 0.5 + 0.5) * cw;
              const rawSy = (-_rivalHeadProj.y * 0.5 + 0.5) * ch;
              const sx = THREE.MathUtils.clamp(rawSx, 118, Math.max(118, cw - 118));
              const sy = THREE.MathUtils.clamp(rawSy, 112, Math.max(120, ch * 0.62));
              const pop = Math.min(1, (rivalTimer - 1.85) / 0.22);
              const fadeOut = rivalTimer > 4.65 ? Math.max(0, (4.95 - rivalTimer) / 0.3) : 1;
              const scale = pop * fadeOut;
              bubbleEl.style.display = 'block';
              bubbleEl.style.opacity = String(fadeOut);
              bubbleEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
            } else {
              bubbleEl.style.display = 'none';
            }
          } else {
            bubbleEl.style.display = 'none';
          }
        }

        hudSyncTimer += dt;
        if (hudSyncTimer > 0.08) {
          hudSyncTimer = 0;
          const d = Math.floor(distAcc);
          setDistance(d);
          setScore(d + bonusScoreAcc);
          setSpeedKmh(Math.round(speed * 1.9));
        }
      } else if (speechBubbleRef.current) {
        speechBubbleRef.current.style.display = 'none';
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    if (isSoftwareGl) frameId = window.setTimeout(tick, 16);
    else frameId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      clearTimeout(safetyTimeoutId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('touchstart', onTouchStart);
      renderer.domElement.removeEventListener('touchend', onTouchEnd);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);

      customJerboa?.dispose();
      fbxRival?.dispose();
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.geometry && !disposedGeos.has(m.geometry)) {
            disposedGeos.add(m.geometry);
            m.geometry.dispose();
          }
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat && !disposedMats.has(mat)) {
              disposedMats.add(mat);
              mat.dispose();
            }
          }
        }
      });
      texLib.dispose();
      lightPoolTex.dispose();
      Object.values(spriteTextures).forEach((t) => t.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [isOpen, moveLane, triggerJump]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Тушканчик-Гонки 3D"
        className="animate-modal-in relative w-full h-full sm:max-w-4xl sm:h-[88vh] bg-[#0A0A0C] sm:border sm:border-white/[0.1] sm:rounded-3xl overflow-hidden flex flex-col"
      >
        <div className="absolute top-0 left-0 right-0 z-20 p-3.5 sm:p-5 flex items-center justify-between gap-3 pointer-events-none">
          <div className="flex items-center gap-3 bg-[#131316]/90 border border-white/[0.1] rounded-2xl px-4 py-2.5 pointer-events-auto">
            <div>
              <div className="text-[10px] text-[#8E8E93]">Очки / Дистанция</div>
              <div className="font-mono-tabular text-sm sm:text-base font-semibold text-[#F5F5F7]">
                {score} · {distance} м
              </div>
            </div>
            <div className="h-6 w-px bg-white/[0.08]" />
            <div>
              <div className="text-[10px] text-[#8E8E93]">Скорость</div>
              <div className="font-mono-tabular text-sm sm:text-base font-semibold text-[#F5F5F7]">
                {speedKmh} км/ч
              </div>
            </div>
            <div className="hidden sm:block h-6 w-px bg-white/[0.08]" />
            <div className="hidden sm:block">
              <div className="text-[10px] text-[#8E8E93]">Рекорд / Монеты</div>
              <div className="font-mono-tabular text-sm sm:text-base font-semibold text-[#F5F5F7]">
                {Math.max(highScore, distance)} м · +{coins * 50} ₽
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 pointer-events-auto">
            <label
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className="flex items-center gap-2.5 bg-[#131316]/90 border border-white/[0.1] rounded-2xl px-3 py-2"
            >
              <span className="text-[11px] font-medium text-[#8E8E93] whitespace-nowrap">
                Туман
              </span>
              <input
                type="range"
                aria-label="Сила тумана"
                min={MIN_FOG_STRENGTH}
                max={MAX_FOG_STRENGTH}
                step={0.05}
                value={fogStrength}
                onChange={(e) => {
                  const next = THREE.MathUtils.clamp(
                    parseFloat(e.target.value),
                    MIN_FOG_STRENGTH,
                    MAX_FOG_STRENGTH
                  );
                  setFogStrength(next);
                  try {
                    localStorage.setItem(FOG_STORAGE_KEY, String(next));
                  } catch {
                    // Ignore storage failures
                  }
                }}
                className="w-16 sm:w-24 accent-[#F5F5F7] cursor-pointer"
              />
              <span className="font-mono-tabular text-xs font-semibold text-[#F5F5F7] w-10 text-right">
                {Math.round(fogStrength * 100)}%
              </span>
            </label>

            <button
              type="button"
              aria-label="Закрыть игру"
              onClick={() => {
                onUiClick();
                onClose();
              }}
              className="tactile-btn w-11 h-11 rounded-2xl bg-[#131316]/90 border border-white/[0.1] flex items-center justify-center text-[#F5F5F7] hover:bg-[#1B1B1F]"
            >
              <IconClose className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div ref={mountRef} className="flex-1 w-full h-full min-h-[300px] relative overflow-hidden">
          <div
            ref={speechBubbleRef}
            style={{ display: 'none', left: 0, top: 0 }}
            className="pointer-events-none absolute z-20 max-w-[230px] sm:max-w-[270px] origin-bottom select-none"
          >
            <div className="relative bg-[#FFFDF7] text-[#111827] border-2 border-[#111827] rounded-2xl px-3.5 py-2 shadow-[0_6px_18px_rgba(0,0,0,0.42)]">
              <p className="text-xs sm:text-[13px] font-bold leading-snug text-center">
                Увидимся в конце, пупсы-неудачники!
              </p>
              <span
                aria-hidden="true"
                className="absolute left-1/2 -bottom-[9px] -translate-x-1/2 w-3.5 h-3.5 bg-[#FFFDF7] border-r-2 border-b-2 border-[#111827] rotate-45"
              />
            </div>
          </div>
          {!modelsReady && !webglError && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
              <div className="bg-[#131316]/90 border border-white/[0.1] rounded-2xl px-4 py-2.5 flex items-center gap-2.5 shadow-xl">
                <div className="w-3.5 h-3.5 rounded-full border-2 border-[#F472B6] border-t-transparent animate-spin" />
                <span className="text-xs font-medium text-[#F5F5F7]">Загрузка 3D-моделей…</span>
              </div>
            </div>
          )}
          {webglError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#0A0A0C]">
              <p className="text-sm font-semibold text-[#F5F5F7]">WebGL недоступен на этом устройстве</p>
              <p className="text-xs text-[#8E8E93] mt-1">Тушканчик временно ушёл в спячку.</p>
            </div>
          )}
        </div>

        {!gameOver && !webglError && (
          <div className="absolute bottom-4 left-4 right-4 z-20 flex items-center justify-between gap-3 max-w-md mx-auto">
            <button
              type="button"
              onClick={() => {
                onUiClick();
                moveLane(-1);
              }}
              className="tactile-btn flex-1 h-14 rounded-2xl bg-[#131316]/90 border border-white/[0.12] text-sm font-semibold text-[#F5F5F7]"
            >
              ← Влево
            </button>
            <button
              type="button"
              onClick={() => {
                onUiClick();
                triggerJump();
              }}
              className="tactile-btn flex-1 h-14 rounded-2xl bg-[#F5F5F7] text-[#0A0A0C] text-sm font-semibold"
            >
              Прыжок
            </button>
            <button
              type="button"
              onClick={() => {
                onUiClick();
                moveLane(1);
              }}
              className="tactile-btn flex-1 h-14 rounded-2xl bg-[#131316]/90 border border-white/[0.12] text-sm font-semibold text-[#F5F5F7]"
            >
              Вправо →
            </button>
          </div>
        )}

        {gameOver && (
          <div className="absolute inset-0 z-30 bg-black/75 flex items-center justify-center p-5">
            <div className="animate-modal-in w-full max-w-sm bg-[#131316] border border-white/[0.1] rounded-3xl p-6 text-center space-y-5">
              <div>
                <p className="text-xs text-[#8E8E93]">Тушканчик врезался в реальность</p>
                <h3 className="text-xl font-semibold text-[#F5F5F7] mt-1">Забег завершён</h3>
              </div>

              <div className="grid grid-cols-3 gap-2 py-3 border-y border-white/[0.08]">
                <div>
                  <div className="text-[11px] text-[#8E8E93]">Дистанция</div>
                  <div className="font-mono-tabular text-base font-semibold text-[#F5F5F7] mt-0.5">
                    {distance} м
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#8E8E93]">Рекорд</div>
                  <div className="font-mono-tabular text-base font-semibold text-[#F5F5F7] mt-0.5">
                    {Math.max(highScore, distance)} м
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#8E8E93]">В кошелёк</div>
                  <div className="font-mono-tabular text-base font-semibold text-[#F5F5F7] mt-0.5">
                    +{coins * 50} ₽
                  </div>
                </div>
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onUiClick();
                    onClose();
                  }}
                  className="tactile-btn flex-1 h-12 rounded-xl bg-[#1B1B1F] border border-white/[0.08] text-sm font-medium text-[#F5F5F7]"
                >
                  Выйти
                </button>
                <button
                  type="button"
                  onClick={handleRestart}
                  className="tactile-btn flex-1 h-12 rounded-xl bg-[#F5F5F7] text-[#0A0A0C] text-sm font-semibold"
                >
                  Рестарт
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
