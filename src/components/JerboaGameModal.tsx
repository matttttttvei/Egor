import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { IconClose } from './Icons';

interface JerboaGameModalProps {
  isOpen: boolean;
  highScore: number;
  onClose: () => void;
  onRunFinished: (distance: number, coinsCollected: number) => void;
  onCoinPickupSound: () => void;
  onUiClick: () => void;
}

const LANE_X = [-2.4, 0, 2.4];

function createRoadTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;

  // Rich matte asphalt base
  ctx.fillStyle = '#13141a';
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle tire wear bands in the 3 lanes
  const laneCenters = [190, 512, 834];
  for (const cx of laneCenters) {
    const grad = ctx.createLinearGradient(cx - 80, 0, cx + 80, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.035)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - 80, 0, 160, 1024);
  }

  // Asphalt micro-aggregate grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const a = 0.02 + Math.random() * 0.055;
    ctx.fillStyle = Math.random() > 0.3 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Crisp outer shoulder lines
  ctx.fillStyle = 'rgba(245, 245, 247, 0.72)';
  ctx.fillRect(28, 0, 10, 1024);
  ctx.fillRect(986, 0, 10, 1024);

  // Dashed lane separators
  ctx.fillStyle = 'rgba(245, 245, 247, 0.5)';
  for (let y = 24; y < 1024; y += 128) {
    ctx.fillRect(344, y, 8, 66);
    ctx.fillRect(672, y, 8, 66);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.anisotropy = maxAniso;
  return tex;
}

function createHazardTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#18181f';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#f5f5f7';
  for (let i = -256; i < 512; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 24, 0);
    ctx.lineTo(i + 280, 256);
    ctx.lineTo(i + 256, 256);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function buildSkyDome(): {
  skyMesh: THREE.Mesh;
  skyMat: THREE.ShaderMaterial;
  stars: THREE.Points;
  moonGroup: THREE.Group;
} {
  const skyGeo = new THREE.SphereGeometry(125, 32, 20);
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
        vec3 horizon = vec3(0.085, 0.105, 0.165);
        vec3 midSky = vec3(0.035, 0.045, 0.085);
        vec3 zenith = vec3(0.015, 0.018, 0.032);
        vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.35, h));
        col = mix(col, zenith, smoothstep(0.35, 0.9, h));

        // Animated subtle northern aurora band near horizon
        float wave = sin(dir.x * 5.0 + uTime * 0.45) * 0.5 + cos(dir.z * 4.0 - uTime * 0.35) * 0.5;
        float auroraMask = smoothstep(0.05, 0.28, h) * (1.0 - smoothstep(0.28, 0.62, h));
        float ribbon = smoothstep(0.15, 0.85, wave * 0.5 + 0.5);
        vec3 auroraCol = mix(vec3(0.12, 0.38, 0.48), vec3(0.55, 0.28, 0.48), sin(uTime * 0.25 + dir.x * 2.0) * 0.5 + 0.5);
        col += auroraCol * auroraMask * ribbon * 0.22;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);

  // Twinkling Starfield
  const starCount = 460;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.46;
    const r = 112;
    starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = r * Math.cos(phi) + 4;
    starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xf5f5f7,
    size: 0.72,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
  });
  const stars = new THREE.Points(starGeo, starMat);

  // Crisp Moon + atmospheric halo
  const moonGroup = new THREE.Group();
  moonGroup.position.set(-28, 34, -85);
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(4.2, 24, 20),
    new THREE.MeshBasicMaterial({ color: 0xf5f5f7 })
  );
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(4.4, 8.2, 32),
    new THREE.MeshBasicMaterial({
      color: 0x9fb8ff,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
    })
  );
  moonGroup.add(moon, halo);

  return { skyMesh, skyMat, stars, moonGroup };
}

function buildPineTree(trunkMat: THREE.Material, foliageMat: THREE.Material, snowMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.1, 7), trunkMat);
  trunk.position.y = 0.55;
  g.add(trunk);

  const tiers = [
    { y: 1.55, r: 1.05, h: 1.5 },
    { y: 2.35, r: 0.82, h: 1.35 },
    { y: 3.05, r: 0.55, h: 1.1 },
  ];
  for (const t of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 8), foliageMat);
    cone.position.y = t.y;
    g.add(cone);

    const snowCap = new THREE.Mesh(new THREE.ConeGeometry(t.r * 0.62, t.h * 0.42, 8), snowMat);
    snowCap.position.y = t.y + t.h * 0.3;
    g.add(snowCap);
  }
  return g;
}

function buildStreetLamp(poleMat: THREE.Material, bulbMat: THREE.Material, side: number): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.2, 8), poleMat);
  pole.position.y = 2.6;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.09, 0.09), poleMat);
  arm.position.set(side > 0 ? -0.65 : 0.65, 5.15, 0);
  const lampHead = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.28), bulbMat);
  lampHead.position.set(side > 0 ? -1.15 : 1.15, 5.06, 0);
  g.add(pole, arm, lampHead);
  return g;
}

function buildOverheadArch(steelMat: THREE.Material, beaconMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const pillarGeo = new THREE.BoxGeometry(0.32, 6.2, 0.32);
  const leftPillar = new THREE.Mesh(pillarGeo, steelMat);
  leftPillar.position.set(-4.6, 3.1, 0);
  const rightPillar = new THREE.Mesh(pillarGeo, steelMat);
  rightPillar.position.set(4.6, 3.1, 0);

  const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.34, 0.45), steelMat);
  crossBeam.position.set(0, 6.1, 0);

  const signPlate = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.68, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x16161c, roughness: 0.4, metalness: 0.5 })
  );
  signPlate.position.set(0, 6.1, 0.24);

  const beaconGeo = new THREE.SphereGeometry(0.14, 10, 10);
  const b1 = new THREE.Mesh(beaconGeo, beaconMat);
  b1.position.set(-2.4, 6.38, 0.22);
  const b2 = new THREE.Mesh(beaconGeo, beaconMat);
  b2.position.set(0, 6.38, 0.22);
  const b3 = new THREE.Mesh(beaconGeo, beaconMat);
  b3.position.set(2.4, 6.38, 0.22);

  g.add(leftPillar, rightPillar, crossBeam, signPlate, b1, b2, b3);
  return g;
}

function buildJerboaMesh(): {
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

  // 1. Primary torso
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 20), furMat);
  torso.scale.set(0.92, 0.98, 1.18);
  torso.position.set(0, 0.62, 0);
  torso.castShadow = true;
  group.add(torso);

  // 2. Belly patch
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.35, 18, 16), bellyMat);
  belly.scale.set(0.84, 0.85, 0.95);
  belly.position.set(0, 0.56, -0.1);
  group.add(belly);

  // 3. Head Group (head, nose, eyes, ears)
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

  // 4. Tiny front paws
  const frontPawGeo = new THREE.CapsuleGeometry(0.045, 0.14, 6, 10);
  const fpLeft = new THREE.Mesh(frontPawGeo, bellyMat);
  fpLeft.position.set(-0.16, 0.52, -0.38);
  fpLeft.rotation.x = Math.PI / 3;
  const fpRight = new THREE.Mesh(frontPawGeo, bellyMat);
  fpRight.position.set(0.16, 0.52, -0.38);
  fpRight.rotation.x = Math.PI / 3;
  group.add(fpLeft, fpRight);

  // 5. Long articulated hind legs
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

  // 6. Long curved tail + black-and-white banner tuft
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

export const JerboaGameModal: React.FC<JerboaGameModalProps> = ({
  isOpen,
  highScore,
  onClose,
  onRunFinished,
  onCoinPickupSound,
  onUiClick,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [score, setScore] = useState(0);
  const [distance, setDistance] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(28);
  const [coins, setCoins] = useState(0);
  const [gameOver, setGameOver] = useState(false);
  const [webglError, setWebglError] = useState(false);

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

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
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
    scene.background = new THREE.Color(0x0b0e17);
    scene.fog = new THREE.FogExp2(0x101524, 0.016);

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
      180
    );
    camera.position.set(0, 3.65, 5.9);
    camera.lookAt(0, 0.9, -4);

    // 3-Point Studio + Nocturnal Moon Lighting
    const hemi = new THREE.HemisphereLight(0x9cb8ff, 0x181820, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.9);
    keyLight.position.set(8, 14, 7);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa5c4ff, 0.75);
    rimLight.position.set(-7, 6, -12);
    scene.add(rimLight);

    // Animated Sky Dome + Stars + Moon
    const { skyMesh, skyMat, stars, moonGroup } = buildSkyDome();
    scene.add(skyMesh, stars, moonGroup);

    // Ground Terrain + Snow Shoulder
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x12141c,
      roughness: 0.94,
      metalness: 0.04,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 260), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.04, -85);
    ground.receiveShadow = true;
    scene.add(ground);

    // High-detail Asphalt Road + Raised Concrete Curbs
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const roadTex = createRoadTexture(maxAniso);
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: 0.72,
      metalness: 0.14,
    });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 175), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, -68);
    road.receiveShadow = true;
    scene.add(road);

    const curbGeo = new THREE.BoxGeometry(0.38, 0.22, 175);
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x2b2d36, roughness: 0.65, metalness: 0.2 });
    const leftCurb = new THREE.Mesh(curbGeo, curbMat);
    leftCurb.position.set(-4.08, 0.11, -68);
    const rightCurb = new THREE.Mesh(curbGeo, curbMat);
    rightCurb.position.set(4.08, 0.11, -68);
    scene.add(leftCurb, rightCurb);

    // Animated Glowing Road Reflectors along curbs
    const reflectorGeo = new THREE.BoxGeometry(0.14, 0.08, 0.36);
    const reflectorMat = new THREE.MeshBasicMaterial({ color: 0xf5f5f7 });
    const reflectorCount = 44;
    const reflectors = new THREE.InstancedMesh(reflectorGeo, reflectorMat, reflectorCount);
    const reflDummy = new THREE.Object3D();
    for (let i = 0; i < reflectorCount; i++) {
      const side = i % 2 === 0 ? -3.96 : 3.96;
      const z = 4 - Math.floor(i / 2) * 6.5;
      reflDummy.position.set(side, 0.23, z);
      reflDummy.updateMatrix();
      reflectors.setMatrixAt(i, reflDummy.matrix);
    }
    reflectors.frustumCulled = false;
    scene.add(reflectors);

    // Roadside Scenery: Pine Trees, Streetlamps, Overhead Highway Arches, Distant Wind Turbines
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2e2520, roughness: 0.9 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x1b2622, roughness: 0.85 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xe6e9ef, roughness: 0.9 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c2e38, roughness: 0.45, metalness: 0.65 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4b5 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xf472b6 });

    const roadsideProps: Array<{ mesh: THREE.Group; z: number; spacing: number }> = [];
    for (let i = 0; i < 16; i++) {
      const z = -i * 9.5;
      const leftTree = buildPineTree(trunkMat, foliageMat, snowMat);
      leftTree.position.set(-6.5 - Math.random() * 4.5, 0, z);
      const scaleL = 0.85 + Math.random() * 0.55;
      leftTree.scale.setScalar(scaleL);
      scene.add(leftTree);
      roadsideProps.push({ mesh: leftTree, z, spacing: 152 });

      const rightTree = buildPineTree(trunkMat, foliageMat, snowMat);
      rightTree.position.set(6.5 + Math.random() * 4.5, 0, z - 4);
      const scaleR = 0.85 + Math.random() * 0.55;
      rightTree.scale.setScalar(scaleR);
      scene.add(rightTree);
      roadsideProps.push({ mesh: rightTree, z: z - 4, spacing: 152 });

      if (i % 2 === 0) {
        const side = i % 4 === 0 ? -4.7 : 4.7;
        const lamp = buildStreetLamp(poleMat, bulbMat, side);
        lamp.position.set(side, 0, z);
        scene.add(lamp);
        roadsideProps.push({ mesh: lamp, z, spacing: 152 });
      }
    }

    const arches: THREE.Group[] = [];
    for (let i = 0; i < 3; i++) {
      const arch = buildOverheadArch(poleMat, beaconMat);
      arch.position.set(0, 0, -28 - i * 48);
      scene.add(arch);
      arches.push(arch);
    }

    // Distant rotating wind turbine silhouettes
    const turbines: Array<{ rotor: THREE.Group }> = [];
    [-18, 20].forEach((tx, idx) => {
      const tg = new THREE.Group();
      tg.position.set(tx, 0, -68 - idx * 14);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.36, 14, 8), poleMat);
      tower.position.y = 7;
      const rotor = new THREE.Group();
      rotor.position.set(0, 14, 0.35);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 4.6, 0.06), snowMat);
        blade.position.y = 2.3;
        const pivot = new THREE.Group();
        pivot.rotation.z = (b * Math.PI * 2) / 3;
        pivot.add(blade);
        rotor.add(pivot);
      }
      tg.add(tower, rotor);
      scene.add(tg);
      turbines.push({ rotor });
    });

    // Atmospheric Falling 3D Snow / Speed Motes
    const moteCount = 160;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 26;
      motePos[i * 3 + 1] = 0.5 + Math.random() * 11;
      motePos[i * 3 + 2] = -Math.random() * 75;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({ color: 0xf5f5f7, size: 0.12, transparent: true, opacity: 0.65 })
    );
    scene.add(motes);

    // Jerboa Hero
    const jerboa = buildJerboaMesh();
    scene.add(jerboa.group);

    // Dust Burst Particles on jump/landing
    const dustCount = 18;
    const dustPos = new Float32Array(dustCount * 3);
    const dustVel: Array<{ vx: number; vy: number; vz: number }> = Array.from({ length: dustCount }, () => ({
      vx: 0,
      vy: 0,
      vz: 0,
    }));
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({ color: 0xf5f5f7, size: 0.16, transparent: true, opacity: 0 });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);
    let dustLife = 0;

    const triggerDustBurst = (x: number) => {
      dustLife = 0.45;
      dustMat.opacity = 0.85;
      for (let i = 0; i < dustCount; i++) {
        dustPos[i * 3] = x + (Math.random() - 0.5) * 0.4;
        dustPos[i * 3 + 1] = 0.12;
        dustPos[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
        dustVel[i] = {
          vx: (Math.random() - 0.5) * 3.2,
          vy: 1.2 + Math.random() * 2.2,
          vz: 1.5 + Math.random() * 2.5,
        };
      }
      dustGeo.attributes.position.needsUpdate = true;
    };

    // Obstacles & Coins pools
    const hazardTex = createHazardTexture(maxAniso);
    const barrierGeo = new THREE.BoxGeometry(1.52, 1.05, 0.72);
    const barrierMat = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.4,
      metalness: 0.25,
    });
    const crateGeo = new THREE.BoxGeometry(1.42, 1.18, 1.32);
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x262832, roughness: 0.42, metalness: 0.35 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f7, roughness: 0.3, metalness: 0.2 });

    const coinGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.11, 22);
    coinGeo.rotateX(Math.PI / 2);
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf5c451, roughness: 0.16, metalness: 0.92 });
    const gemGeo = new THREE.OctahedronGeometry(0.42, 0);
    const pinkBonusMat = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      roughness: 0.2,
      metalness: 0.45,
      emissive: 0x5c1439,
      emissiveIntensity: 0.6,
    });

    interface Entity {
      mesh: THREE.Group;
      lane: number;
      z: number;
      kind: 'obstacle' | 'coin' | 'pink';
      active: boolean;
    }

    const entities: Entity[] = [];
    const spawnPool = () => {
      for (const e of entities) scene.remove(e.mesh);
      entities.length = 0;

      for (let i = 0; i < 14; i++) {
        const isCoin = i % 2 === 1;
        const isPink = i === 11;
        const group = new THREE.Group();

        if (isPink) {
          const gem = new THREE.Mesh(gemGeo, pinkBonusMat);
          gem.position.y = 0.82;
          gem.castShadow = !isSoftwareGl;
          group.add(gem);
        } else if (isCoin) {
          const coin = new THREE.Mesh(coinGeo, goldMat);
          coin.position.y = 0.74;
          coin.castShadow = !isSoftwareGl;
          group.add(coin);
        } else if (i % 4 === 0) {
          const barrier = new THREE.Mesh(barrierGeo, barrierMat);
          barrier.position.y = 0.54;
          barrier.castShadow = !isSoftwareGl;
          const postL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.2, 0.14), trimMat);
          postL.position.set(-0.7, 0.6, 0);
          const postR = postL.clone();
          postR.position.x = 0.7;
          group.add(barrier, postL, postR);
        } else {
          const box = new THREE.Mesh(crateGeo, crateMat);
          box.position.y = 0.59;
          box.castShadow = !isSoftwareGl;
          const trim = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.14, 1.36), trimMat);
          trim.position.y = 0.96;
          group.add(box, trim);
        }

        const lane = Math.floor(Math.random() * 3);
        const z = -24 - i * 10.5;
        group.position.set(LANE_X[lane], 0, z);
        scene.add(group);
        entities.push({
          mesh: group,
          lane,
          z,
          kind: isPink ? 'pink' : isCoin ? 'coin' : 'obstacle',
          active: true,
        });
      }
    };
    spawnPool();

    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Proceed
      }
    }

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

      // Sky & turbine ambient animations always keep world alive
      skyMat.uniforms.uTime.value = elapsed;
      stars.rotation.y += dt * 0.006;
      for (const tb of turbines) {
        tb.rotor.rotation.z -= dt * 1.4;
      }

      if (controlsRef.current.restartFlag) {
        controlsRef.current.restartFlag = false;
        speed = 15.8;
        distAcc = 0;
        coinAcc = 0;
        bonusScoreAcc = 0;
        dead = false;
        jerboa.group.position.set(0, 0, 0);
        jerboa.group.rotation.set(0, 0, 0);
        spawnPool();
      }

      if (!dead) {
        speed = Math.min(35, speed + dt * 0.42);
        distAcc += speed * dt;
        animPhase += dt * (speed * 0.85);

        // Scroll road texture
        roadTex.offset.y -= (speed * dt) / 12.5;

        // Scroll road reflectors
        for (let i = 0; i < reflectorCount; i++) {
          reflectors.getMatrixAt(i, reflDummy.matrix);
          reflDummy.matrix.decompose(reflDummy.position, reflDummy.quaternion, reflDummy.scale);
          reflDummy.position.z += speed * dt;
          if (reflDummy.position.z > 8) reflDummy.position.z -= 143;
          reflDummy.updateMatrix();
          reflectors.setMatrixAt(i, reflDummy.matrix);
        }
        reflectors.instanceMatrix.needsUpdate = true;

        // Scroll trees & streetlamps
        for (const prop of roadsideProps) {
          prop.z += speed * dt;
          if (prop.z > 10) prop.z -= prop.spacing;
          prop.mesh.position.z = prop.z;
        }

        // Scroll overhead arches
        for (const arch of arches) {
          arch.position.z += speed * dt;
          if (arch.position.z > 10) arch.position.z -= 144;
        }
        beaconMat.color.setHSL(0.91, 0.8, 0.55 + Math.sin(elapsed * 5) * 0.2);

        // Atmospheric snow motes streaming past player
        const mp = moteGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < moteCount; i++) {
          let z = mp.getZ(i) + (speed * 1.15) * dt;
          let y = mp.getY(i) - 1.6 * dt;
          if (z > 6) {
            z = -72 - Math.random() * 12;
            y = 1 + Math.random() * 10;
          }
          if (y < 0.2) y = 10;
          mp.setY(i, y);
          mp.setZ(i, z);
        }
        mp.needsUpdate = true;

        // Smooth lane damping & banking tilt
        const targetX = LANE_X[controlsRef.current.lane];
        const prevX = jerboa.group.position.x;
        jerboa.group.position.x = THREE.MathUtils.damp(prevX, targetX, 15, dt);
        const lateralVel = (jerboa.group.position.x - prevX) / Math.max(dt, 0.001);
        jerboa.group.rotation.z = THREE.MathUtils.damp(
          jerboa.group.rotation.z,
          THREE.MathUtils.clamp(-lateralVel * 0.036, -0.34, 0.34),
          12,
          dt
        );

        // Jump arc & landing dust
        if (!controlsRef.current.onGround) {
          jerboa.group.position.y += controlsRef.current.vy * dt;
          controlsRef.current.vy -= 30 * dt;
          if (jerboa.group.position.y <= 0) {
            jerboa.group.position.y = 0;
            controlsRef.current.vy = 0;
            controlsRef.current.onGround = true;
            triggerDustBurst(jerboa.group.position.x);
          }
        }

        // Expressive Jerboa hopping kinematics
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

        // Dust particle update
        if (dustLife > 0) {
          dustLife -= dt;
          dustMat.opacity = Math.max(0, dustLife * 1.8);
          for (let i = 0; i < dustCount; i++) {
            dustPos[i * 3] += dustVel[i].vx * dt;
            dustPos[i * 3 + 1] += dustVel[i].vy * dt;
            dustPos[i * 3 + 2] += dustVel[i].vz * dt;
            dustVel[i].vy -= 6 * dt;
          }
          dustGeo.attributes.position.needsUpdate = true;
        }

        // Move & collide entities
        for (const ent of entities) {
          ent.z += speed * dt;
          ent.mesh.position.z = ent.z;
          if (ent.kind !== 'obstacle') {
            ent.mesh.rotation.y += dt * 3.8;
            ent.mesh.position.y = Math.sin(elapsed * 4 + ent.z * 0.3) * 0.12;
          }

          if (ent.active && Math.abs(ent.z) < 0.95) {
            const dx = Math.abs(jerboa.group.position.x - LANE_X[ent.lane]);
            const dy = jerboa.group.position.y;

            if (ent.kind === 'obstacle') {
              if (dx < 0.82 && dy < 0.92) {
                dead = true;
                setGameOver(true);
                const finalDist = Math.floor(distAcc);
                setDistance(finalDist);
                setScore(finalDist + bonusScoreAcc);
                callbacksRef.current.onRunFinished(finalDist, coinAcc);
              }
            } else {
              if (dx < 0.95 && dy < 1.38) {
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
                triggerDustBurst(jerboa.group.position.x);
                callbacksRef.current.onCoinPickupSound();
              }
            }
          }

          if (ent.z > 8) {
            const furthestZ = entities.reduce((min, o) => Math.min(min, o.z), -30);
            ent.z = Math.min(-78, furthestZ - (8.5 + Math.random() * 5.5));
            ent.lane = Math.floor(Math.random() * 3);
            ent.mesh.position.set(LANE_X[ent.lane], 0, ent.z);
            ent.active = true;
            ent.mesh.visible = true;
          }
        }

        camera.position.x = THREE.MathUtils.damp(camera.position.x, jerboa.group.position.x * 0.42, 7, dt);
        const targetFov = 58 + (speed - 15.8) * 0.65;
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 4, dt);
        camera.updateProjectionMatrix();

        hudSyncTimer += dt;
        if (hudSyncTimer > 0.08) {
          hudSyncTimer = 0;
          const d = Math.floor(distAcc);
          setDistance(d);
          setScore(d + bonusScoreAcc);
          setSpeedKmh(Math.round(speed * 1.9));
        }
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
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('touchstart', onTouchStart);
      renderer.domElement.removeEventListener('touchend', onTouchEnd);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
      roadTex.dispose();
      hazardTex.dispose();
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

          <button
            type="button"
            aria-label="Закрыть игру"
            onClick={() => {
              onUiClick();
              onClose();
            }}
            className="tactile-btn pointer-events-auto w-11 h-11 rounded-2xl bg-[#131316]/90 border border-white/[0.1] flex items-center justify-center text-[#F5F5F7] hover:bg-[#1B1B1F]"
          >
            <IconClose className="w-5 h-5" />
          </button>
        </div>

        <div ref={mountRef} className="flex-1 w-full h-full min-h-[300px] relative">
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
