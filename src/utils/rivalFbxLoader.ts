import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

export type RivalAnimRole = 'run' | 'turn' | 'backward' | 'taunt';

interface RivalManifest {
  model?: string | null;
  animations?: Partial<Record<RivalAnimRole, string | null>> | string[];
}

interface RivalIndex {
  files?: string[];
}

export interface LoadedFbxRival {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<RivalAnimRole, THREE.AnimationAction>>;
  headHeight: number;
  hasBackwardClip: boolean;
  dispose: () => void;
}

const RIVAL_BASE_URL = './models/rival/';

function classifyAnimName(name: string): RivalAnimRole | null {
  const n = name.toLowerCase();
  if (/(backward|backpedal|back_run|run_back|reverse|задом|назад)/.test(n)) return 'backward';
  if (/(turn|spin|rotate|180|поворот)/.test(n)) return 'turn';
  if (/(taunt|talk|speak|laugh|point|wave|mock|idle_talk|говор|смех|насмеш)/.test(n)) return 'taunt';
  if (/(run|sprint|jog|dash|бег)/.test(n)) return 'run';
  return null;
}

function loadFbx(loader: FBXLoader, url: string): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });
}

function hasRenderableMesh(obj: THREE.Object3D): boolean {
  let found = false;
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) found = true;
  });
  return found;
}

async function fetchJsonSafe<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function tryLoadRivalFbx(castShadow: boolean): Promise<LoadedFbxRival | null> {
  const [manifest, index] = await Promise.all([
    fetchJsonSafe<RivalManifest>(`${RIVAL_BASE_URL}manifest.json`),
    fetchJsonSafe<RivalIndex>(`${RIVAL_BASE_URL}index.json`),
  ]);

  const discoveredFbx = (index?.files ?? []).filter((f) => f.toLowerCase().endsWith('.fbx'));

  let modelFile: string | null =
    typeof manifest?.model === 'string' && manifest.model.trim() ? manifest.model.trim() : null;

  const explicitAnimMap: Partial<Record<RivalAnimRole, string>> = {};
  const extraAnimFiles = new Set<string>();

  if (manifest?.animations) {
    if (Array.isArray(manifest.animations)) {
      for (const file of manifest.animations) {
        if (typeof file === 'string' && file.trim()) extraAnimFiles.add(file.trim());
      }
    } else {
      for (const role of ['run', 'turn', 'backward', 'taunt'] as RivalAnimRole[]) {
        const val = manifest.animations[role];
        if (typeof val === 'string' && val.trim()) {
          explicitAnimMap[role] = val.trim();
        }
      }
    }
  }

  // If manifest.model isn't set, auto-pick candidate character FBX from neighboring directory scan
  if (!modelFile && discoveredFbx.length > 0) {
    const preferredCharacter = discoveredFbx.find((f) =>
      /(character|human|rival|man|boy|hero|person|model|человек|персонаж)/i.test(f)
    );
    const nonAnim = discoveredFbx.find((f) => classifyAnimName(f) === null);
    modelFile = preferredCharacter ?? nonAnim ?? discoveredFbx[0];
  }

  if (!modelFile) return null;

  // Register any other .fbx files sitting beside the character model as animation candidates
  for (const file of discoveredFbx) {
    if (file === modelFile) continue;
    const role = classifyAnimName(file);
    if (role && !explicitAnimMap[role]) {
      explicitAnimMap[role] = file;
    } else if (!Object.values(explicitAnimMap).includes(file)) {
      extraAnimFiles.add(file);
    }
  }

  const loader = new FBXLoader();
  loader.setResourcePath(RIVAL_BASE_URL);

  let rawModel: THREE.Group;
  try {
    rawModel = await loadFbx(loader, `${RIVAL_BASE_URL}${encodeURIComponent(modelFile)}`);
  } catch {
    return null;
  }

  // If the first chosen FBX has no mesh (e.g. only animation), try finding an FBX with geometry
  if (!hasRenderableMesh(rawModel) && discoveredFbx.length > 1) {
    let foundMeshModel: THREE.Group | null = null;
    for (const candidate of discoveredFbx) {
      if (candidate === modelFile) continue;
      try {
        const loaded = await loadFbx(loader, `${RIVAL_BASE_URL}${encodeURIComponent(candidate)}`);
        if (hasRenderableMesh(loaded)) {
          extraAnimFiles.add(modelFile);
          modelFile = candidate;
          foundMeshModel = loaded;
          break;
        }
      } catch {
        // Ignore broken candidate
      }
    }
    if (foundMeshModel) rawModel = foundMeshModel;
  }

  // Normalize scale to ~1.88m tall and ground bottom-center at y = 0
  const root = new THREE.Group();
  rawModel.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rawModel);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const rawHeight = size.y > 0.001 ? size.y : 1.88;
  const normScale = 1.88 / rawHeight;
  rawModel.scale.multiplyScalar(normScale);
  rawModel.position.set(-center.x * normScale, -box.min.y * normScale, -center.z * normScale);

  rawModel.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial;
        if (std?.map) std.map.colorSpace = THREE.SRGBColorSpace;
      }
    }
  });
  root.add(rawModel);

  const mixer = new THREE.AnimationMixer(rawModel);
  const actions: Partial<Record<RivalAnimRole, THREE.AnimationAction>> = {};
  const clipsToCleanup: THREE.AnimationClip[] = [];

  const registerClip = (clip: THREE.AnimationClip, forcedRole?: RivalAnimRole) => {
    const role = forcedRole ?? classifyAnimName(clip.name);
    clipsToCleanup.push(clip);
    if (role && !actions[role]) {
      actions[role] = mixer.clipAction(clip);
    } else if (!actions.run) {
      actions.run = mixer.clipAction(clip);
    }
  };

  // 1. Register animations embedded directly inside the main character FBX
  if (rawModel.animations?.length) {
    for (const clip of rawModel.animations) {
      registerClip(clip);
    }
  }

  // 2. Load external animation FBX files placed next to the character
  const animJobs: Array<{ file: string; role?: RivalAnimRole }> = [];
  for (const role of ['run', 'turn', 'backward', 'taunt'] as RivalAnimRole[]) {
    const f = explicitAnimMap[role];
    if (f) animJobs.push({ file: f, role });
  }
  for (const f of extraAnimFiles) {
    animJobs.push({ file: f });
  }

  await Promise.all(
    animJobs.map(async ({ file, role }) => {
      try {
        const animGroup = await loadFbx(loader, `${RIVAL_BASE_URL}${encodeURIComponent(file)}`);
        if (animGroup.animations?.length) {
          for (const clip of animGroup.animations) {
            const cleaned = clip.clone();
            if (!cleaned.name || cleaned.name === 'mixamo.com') {
              cleaned.name = file.replace(/\.fbx$/i, '');
            }
            registerClip(cleaned, role);
          }
        }
      } catch {
        // Skip unreadable external animation file
      }
    })
  );

  const hasBackwardClip = Boolean(actions.backward);

  return {
    root,
    mixer,
    actions,
    headHeight: 2.08,
    hasBackwardClip,
    dispose: () => {
      mixer.stopAllAction();
      for (const clip of clipsToCleanup) {
        mixer.uncacheClip(clip);
      }
      mixer.uncacheRoot(rawModel);
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material?.dispose();
        }
      });
    },
  };
}
