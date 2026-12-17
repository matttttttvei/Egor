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

function createTrackTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Matte asphalt surface
  ctx.fillStyle = '#141418';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle grain
  for (let i = 0; i < 1800; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const a = 0.03 + Math.random() * 0.04;
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Outer track borders
  ctx.fillStyle = 'rgba(245, 245, 247, 0.45)';
  ctx.fillRect(18, 0, 6, 512);
  ctx.fillRect(488, 0, 6, 512);

  // Dashed lane dividers
  ctx.fillStyle = 'rgba(245, 245, 247, 0.25)';
  for (let y = 16; y < 512; y += 64) {
    ctx.fillRect(172, y, 4, 34);
    ctx.fillRect(336, y, 4, 34);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.anisotropy = maxAniso;
  return tex;
}

function buildJerboaMesh(): {
  group: THREE.Group;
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
  const tuftBlackMat = new THREE.MeshStandardMaterial({
    color: 0x16161a,
    roughness: 0.8,
  });
  const tuftWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf5f5f7,
    roughness: 0.85,
  });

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

  // 3. Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 22, 18), furMat);
  head.scale.set(1.04, 0.92, 1.08);
  head.position.set(0, 0.94, -0.28);
  head.castShadow = true;
  group.add(head);

  // 4. Nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), earInnerMat);
  nose.position.set(0, 0.92, -0.62);
  group.add(nose);

  // 5. Eyes (glossy)
  const eyeGeo = new THREE.SphereGeometry(0.068, 14, 12);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.2, 1.0, -0.5);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.2, 1.0, -0.5);
  group.add(leftEye, rightEye);

  // 6. Iconic giant ears
  const createEar = (side: number) => {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.17, 1.15, -0.18);
    earPivot.rotation.set(-0.18, 0, -side * 0.28);

    const outer = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.44, 8, 14), furMat);
    outer.scale.set(0.95, 1, 0.45);
    outer.position.y = 0.26;
    outer.castShadow = true;

    const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.34, 6, 12), earInnerMat);
    inner.scale.set(0.9, 1, 0.35);
    inner.position.set(0, 0.25, -0.025);

    earPivot.add(outer, inner);
    group.add(earPivot);
    return earPivot;
  };
  const leftEar = createEar(-1);
  const rightEar = createEar(1);

  // 7. Tiny front paws
  const frontPawGeo = new THREE.CapsuleGeometry(0.045, 0.14, 6, 10);
  const fpLeft = new THREE.Mesh(frontPawGeo, bellyMat);
  fpLeft.position.set(-0.16, 0.52, -0.38);
  fpLeft.rotation.x = Math.PI / 3;
  const fpRight = new THREE.Mesh(frontPawGeo, bellyMat);
  fpRight.position.set(0.16, 0.52, -0.38);
  fpRight.rotation.x = Math.PI / 3;
  group.add(fpLeft, fpRight);

  // 8. Long articulated hind legs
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

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.045, 0.34), bellyMat);
    foot.position.set(0, -0.41, -0.06);
    foot.castShadow = true;

    leg.add(thigh, shin, foot);
    group.add(leg);
    return leg;
  };
  const leftLeg = createHindLeg(-1);
  const rightLeg = createHindLeg(1);

  // 9. Long curved tail + black-and-white banner tuft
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

  return { group, leftLeg, rightLeg, tailGroup, ears: [leftEar, rightEar] };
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
      controlsRef.current.vy = 11.8;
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

  // Keyboard bindings while open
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

  // Main Three.js lifecycle — completely pauses & disposes when closed!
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

    // Software WebGL guard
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
    renderer.toneMappingExposure = 1.1;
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
    scene.background = new THREE.Color(0x0a0a0e);
    scene.fog = new THREE.FogExp2(0x0a0a0e, 0.022);

    try {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      pmremGenerator.dispose();
    } catch {
      // Fallback to 3-point scene lighting if PMREM is unsupported
    }

    const camera = new THREE.PerspectiveCamera(
      58,
      initialWidth / Math.max(1, initialHeight),
      0.1,
      140
    );
    camera.position.set(0, 3.6, 5.8);
    camera.lookAt(0, 0.9, -4);

    // 3-Point Studio + Outdoor Lighting
    const hemi = new THREE.HemisphereLight(0xa5bfff, 0x18181f, 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
    keyLight.position.set(7, 13, 8);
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

    const rimLight = new THREE.DirectionalLight(0xf5f5f7, 0.65);
    rimLight.position.set(-6, 5, -10);
    scene.add(rimLight);

    // Vast outdoor ground & track
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x0f0f13,
      roughness: 0.95,
      metalness: 0.05,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 240), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.02, -80);
    ground.receiveShadow = true;
    scene.add(ground);

    const trackTex = createTrackTexture(renderer.capabilities.getMaxAnisotropy());
    const trackMat = new THREE.MeshStandardMaterial({
      map: trackTex,
      roughness: 0.78,
      metalness: 0.1,
    });
    const track = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 150), trackMat);
    track.rotation.x = -Math.PI / 2;
    track.position.set(0, 0, -60);
    track.receiveShadow = true;
    scene.add(track);

    // Distant side monolith markers (InstancedMesh for crisp speed sensation)
    const pylonGeo = new THREE.BoxGeometry(0.28, 1.4, 0.28);
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x26262e,
      roughness: 0.55,
      metalness: 0.4,
    });
    const pylonCount = 36;
    const pylons = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < pylonCount; i++) {
      const side = i % 2 === 0 ? -5.2 : 5.2;
      const z = -Math.floor(i / 2) * 7.5;
      dummy.position.set(side, 0.7, z);
      dummy.updateMatrix();
      pylons.setMatrixAt(i, dummy.matrix);
    }
    pylons.frustumCulled = false;
    scene.add(pylons);

    // Jerboa hero
    const jerboa = buildJerboaMesh();
    scene.add(jerboa.group);

    // Obstacles & Coins pools
    const crateGeo = new THREE.BoxGeometry(1.45, 1.15, 1.35);
    const crateMat = new THREE.MeshStandardMaterial({
      color: 0x27272e,
      roughness: 0.42,
      metalness: 0.35,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xf5f5f7,
      roughness: 0.3,
      metalness: 0.2,
    });

    const coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 20);
    coinGeo.rotateX(Math.PI / 2);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf5c451,
      roughness: 0.18,
      metalness: 0.92,
    });
    const pinkBonusMat = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      roughness: 0.25,
      metalness: 0.45,
      emissive: 0x4b1230,
      emissiveIntensity: 0.5,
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
      // Clear previous
      for (const e of entities) scene.remove(e.mesh);
      entities.length = 0;

      for (let i = 0; i < 14; i++) {
        const isCoin = i % 2 === 1;
        const isPink = i === 11;
        const group = new THREE.Group();

        if (isCoin) {
          const coin = new THREE.Mesh(coinGeo, isPink ? pinkBonusMat : goldMat);
          coin.position.y = 0.72;
          coin.castShadow = !isSoftwareGl;
          group.add(coin);
        } else {
          const box = new THREE.Mesh(crateGeo, crateMat);
          box.position.y = 0.58;
          box.castShadow = !isSoftwareGl;
          const trim = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.14, 1.38), stripeMat);
          trim.position.y = 0.95;
          group.add(box, trim);
        }

        const lane = Math.floor(Math.random() * 3);
        const z = -22 - i * 10.5;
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
        // Proceed cleanly if pre-compile fails
      }
    }

    // Touch swipe & tap-to-jump detection (plus desktop click-to-jump)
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
    // Sync size once layout settles
    requestAnimationFrame(onResize);

    // Game simulation state
    let speed = 15.5;
    let distAcc = 0;
    let coinAcc = 0;
    let bonusScoreAcc = 0;
    let dead = false;
    let animPhase = 0;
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

      if (controlsRef.current.restartFlag) {
        controlsRef.current.restartFlag = false;
        speed = 15.5;
        distAcc = 0;
        coinAcc = 0;
        bonusScoreAcc = 0;
        dead = false;
        jerboa.group.position.set(0, 0, 0);
        jerboa.group.rotation.set(0, 0, 0);
        spawnPool();
      }

      if (!dead) {
        speed = Math.min(34, speed + dt * 0.42);
        distAcc += speed * dt;
        animPhase += dt * (speed * 0.82);

        // Scroll track texture
        trackTex.offset.y -= (speed * dt) / 10.7;

        // Scroll side pylons
        for (let i = 0; i < pylonCount; i++) {
          pylons.getMatrixAt(i, dummy.matrix);
          dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
          dummy.position.z += speed * dt;
          if (dummy.position.z > 8) {
            dummy.position.z -= 135;
          }
          dummy.updateMatrix();
          pylons.setMatrixAt(i, dummy.matrix);
        }
        pylons.instanceMatrix.needsUpdate = true;

        // Smooth lane damping & banking tilt
        const targetX = LANE_X[controlsRef.current.lane];
        const prevX = jerboa.group.position.x;
        jerboa.group.position.x = THREE.MathUtils.damp(prevX, targetX, 15, dt);
        const lateralVel = (jerboa.group.position.x - prevX) / Math.max(dt, 0.001);
        jerboa.group.rotation.z = THREE.MathUtils.damp(
          jerboa.group.rotation.z,
          THREE.MathUtils.clamp(-lateralVel * 0.035, -0.32, 0.32),
          12,
          dt
        );

        // Vertical jump physics
        if (!controlsRef.current.onGround) {
          jerboa.group.position.y += controlsRef.current.vy * dt;
          controlsRef.current.vy -= 30 * dt;
          if (jerboa.group.position.y <= 0) {
            jerboa.group.position.y = 0;
            controlsRef.current.vy = 0;
            controlsRef.current.onGround = true;
          }
        }

        // Jerboa bounding hop & ear/tail animation
        const hopBounce = controlsRef.current.onGround ? Math.abs(Math.sin(animPhase)) * 0.16 : 0;
        jerboa.group.children[0].position.y = 0.62 + hopBounce;
        const legSwing = Math.sin(animPhase) * 0.55;
        jerboa.leftLeg.rotation.x = legSwing;
        jerboa.rightLeg.rotation.x = -legSwing * 0.6;
        jerboa.tailGroup.rotation.x = Math.sin(animPhase * 0.8) * 0.14;
        jerboa.ears[0].rotation.x = -0.18 + Math.sin(animPhase) * 0.12;
        jerboa.ears[1].rotation.x = -0.18 + Math.cos(animPhase) * 0.12;

        // Move & collide entities
        for (const ent of entities) {
          ent.z += speed * dt;
          ent.mesh.position.z = ent.z;
          if (ent.kind !== 'obstacle') {
            ent.mesh.rotation.y += dt * 3.5;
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
              if (dx < 0.95 && dy < 1.35) {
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
                callbacksRef.current.onCoinPickupSound();
              }
            }
          }

          // Recycle entity behind camera
          if (ent.z > 8) {
            const furthestZ = entities.reduce((min, o) => Math.min(min, o.z), -30);
            ent.z = Math.min(-75, furthestZ - (8.5 + Math.random() * 5.5));
            ent.lane = Math.floor(Math.random() * 3);
            ent.mesh.position.set(LANE_X[ent.lane], 0, ent.z);
            ent.active = true;
            ent.mesh.visible = true;
          }
        }

        // Camera smooth chase & speed FOV
        camera.position.x = THREE.MathUtils.damp(camera.position.x, jerboa.group.position.x * 0.42, 7, dt);
        const targetFov = 58 + (speed - 15.5) * 0.65;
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
      trackTex.dispose();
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
        {/* Top Minimal HUD Bar (solid rgba, zero backdrop-blur over WebGL) */}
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

        {/* Dedicated Three.js Canvas Mount */}
        <div ref={mountRef} className="flex-1 w-full h-full min-h-[300px] relative">
          {webglError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#0A0A0C]">
              <p className="text-sm font-semibold text-[#F5F5F7]">WebGL недоступен на этом устройстве</p>
              <p className="text-xs text-[#8E8E93] mt-1">Тушканчик временно ушёл в спячку.</p>
            </div>
          )}
        </div>

        {/* Bottom Touch Controls Dock (Mobile & Desktop) */}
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

        {/* Game Over Overlay */}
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
