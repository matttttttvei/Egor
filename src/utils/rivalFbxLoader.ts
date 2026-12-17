import * as THREE from 'three';
import {
  computeRenderableBounds,
  disposeObjectHierarchy,
  encodeAssetPath,
  fetchArrayBufferCached,
  fetchJsonSafe,
  fetchModelIndex,
  hasRenderableMesh,
  loadAnyModelFromBase,
  LoadedSceneAsset,
  loadSceneFromUrl,
  sanitizeAndPrepareModel,
  unpackZipArchive,
} from './modelAssetLoader';

export type RivalAnimRole = 'run' | 'turn' | 'backward' | 'taunt';

interface RivalManifest {
  model?: string | null;
  rotationY?: number | null;
  scale?: number | null;
  animations?: Partial<Record<RivalAnimRole, string | null>> | string[];
}

export interface LoadedFbxRival {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<RivalAnimRole, THREE.AnimationAction>>;
  headHeight: number;
  hasBackwardClip: boolean;
  hasAnyAnimation: boolean;
  dispose: () => void;
}

const RIVAL_BASE_URL = './models/rival/';

function classifyAnimName(name: string): RivalAnimRole | null {
  const n = name.toLowerCase();
  if (/(backward|backpedal|back_run|run_back|reverse|задом|назад)/.test(n)) return 'backward';
  if (/(turn|spin|rotate|180|поворот)/.test(n)) return 'turn';
  if (/(taunt|talk|speak|laugh|point|wave|mock|idle_talk|говор|смех|насмеш)/.test(n)) return 'taunt';
  if (/(run|sprint|jog|dash|бег|walk|move)/.test(n)) return 'run';
  return null;
}

export async function tryLoadRivalFbx(castShadow: boolean): Promise<LoadedFbxRival | null> {
  const [manifest, index] = await Promise.all([
    fetchJsonSafe<RivalManifest>(`${RIVAL_BASE_URL}manifest.json`),
    fetchModelIndex(RIVAL_BASE_URL),
  ]);

  const discoveredFiles = (index?.files ?? []).filter((f) =>
    /\.(fbx|glb|gltf|zip)$/i.test(f)
  );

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

  if (!modelFile && discoveredFiles.length > 0) {
    const preferredCharacter = discoveredFiles.find((f) =>
      /(character|human|rival|man|boy|hero|person|model|человек|персонаж)/i.test(f)
    );
    const nonAnim = discoveredFiles.find((f) => classifyAnimName(f) === null);
    modelFile = preferredCharacter ?? nonAnim ?? discoveredFiles[0];
  }

  if (!modelFile) return null;

  for (const file of discoveredFiles) {
    if (file === modelFile) continue;
    const role = classifyAnimName(file);
    if (role && !explicitAnimMap[role]) {
      explicitAnimMap[role] = file;
    } else if (!Object.values(explicitAnimMap).includes(file)) {
      extraAnimFiles.add(file);
    }
  }

  const extraRevokers: Array<() => void> = [];
  let loadedAsset: LoadedSceneAsset | null = null;
  let embeddedExtraClips: Array<{ clip: THREE.AnimationClip; role?: RivalAnimRole }> = [];

  try {
    // Special handling if the chosen file in rival/ is a .zip containing character + extra anim files
    if (modelFile.toLowerCase().endsWith('.zip')) {
      const zipBuf = await fetchArrayBufferCached(encodeAssetPath(RIVAL_BASE_URL, modelFile));
      const archive = unpackZipArchive(zipBuf);
      extraRevokers.push(() => archive.revokeAll());

      const modelEntries = archive.entries.filter((e) => /\.(glb|gltf|fbx)$/i.test(e.path));
      const primary =
        modelEntries.find((e) =>
          /(character|human|rival|man|boy|hero|person|model|scene)/i.test(e.basenameLower)
        ) ??
        modelEntries.find((e) => classifyAnimName(e.basenameLower) === null) ??
        modelEntries[0];

      if (primary) {
        const primaryExt = primary.lowerPath.endsWith('.glb')
          ? 'glb'
          : primary.lowerPath.endsWith('.gltf')
            ? 'gltf'
            : 'fbx';
        const manager = archive.createManager(primary.path);
        const primaryLoaded = await loadSceneFromUrl(primary.blobUrl, primaryExt, manager);

        // If primary inside zip had no mesh (animation-only FBX), find one that has a mesh
        let chosen = primary;
        let chosenScene = primaryLoaded;
        if (!hasRenderableMesh(primaryLoaded.group) && modelEntries.length > 1) {
          for (const candidate of modelEntries) {
            if (candidate.path === primary.path) continue;
            try {
              const cExt = candidate.lowerPath.endsWith('.glb')
                ? 'glb'
                : candidate.lowerPath.endsWith('.gltf')
                  ? 'gltf'
                  : 'fbx';
              const cLoaded = await loadSceneFromUrl(
                candidate.blobUrl,
                cExt,
                archive.createManager(candidate.path)
              );
              if (hasRenderableMesh(cLoaded.group)) {
                chosen = candidate;
                chosenScene = cLoaded;
                break;
              }
            } catch {
              // Skip unreadable candidate inside zip
            }
          }
        }

        loadedAsset = {
          group: chosenScene.group,
          animations: chosenScene.animations,
          revokeBlobUrls: () => {},
        };

        // Any other model files inside the same zip act as extra animation clips
        for (const other of modelEntries) {
          if (other.path === chosen.path) continue;
          try {
            const oExt = other.lowerPath.endsWith('.glb')
              ? 'glb'
              : other.lowerPath.endsWith('.gltf')
                ? 'gltf'
                : 'fbx';
            const oLoaded = await loadSceneFromUrl(
              other.blobUrl,
              oExt,
              archive.createManager(other.path)
            );
            const role = classifyAnimName(other.basenameLower) ?? undefined;
            for (const clip of oLoaded.animations) {
              const cloned = clip.clone();
              if (!cloned.name || cloned.name === 'mixamo.com') {
                cloned.name = other.basenameLower.replace(/\.(fbx|glb|gltf)$/i, '');
              }
              embeddedExtraClips.push({ clip: cloned, role });
            }
          } catch {
            // Skip broken extra anim inside zip
          }
        }
      }
    } else {
      loadedAsset = await loadAnyModelFromBase(RIVAL_BASE_URL, modelFile);
    }
  } catch {
    for (const revoke of extraRevokers) revoke();
    return null;
  }

  // If the first chosen standalone FBX has no mesh (e.g. only animation), try finding a sibling with geometry
  if (loadedAsset && !hasRenderableMesh(loadedAsset.group) && discoveredFiles.length > 1) {
    let foundAsset: LoadedSceneAsset | null = null;
    for (const candidate of discoveredFiles) {
      if (candidate === modelFile) continue;
      try {
        const candidateLoaded = await loadAnyModelFromBase(RIVAL_BASE_URL, candidate);
        if (candidateLoaded && hasRenderableMesh(candidateLoaded.group)) {
          extraAnimFiles.add(modelFile);
          modelFile = candidate;
          foundAsset = candidateLoaded;
          break;
        }
        candidateLoaded?.revokeBlobUrls();
      } catch {
        // Ignore broken candidate
      }
    }
    if (foundAsset) {
      loadedAsset.revokeBlobUrls();
      loadedAsset = foundAsset;
    }
  }

  if (!loadedAsset || !hasRenderableMesh(loadedAsset.group)) {
    loadedAsset?.revokeBlobUrls();
    for (const revoke of extraRevokers) revoke();
    return null;
  }

  const rawModel = loadedAsset.group;
  extraRevokers.push(() => loadedAsset?.revokeBlobUrls());
  sanitizeAndPrepareModel(rawModel, castShadow);

  // Normalize scale to ~1.88m tall and ground bottom-center at y = 0
  const root = new THREE.Group();
  rawModel.position.set(0, 0, 0);
  const box = computeRenderableBounds(rawModel);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const rawHeight = size.y > 0.001 ? size.y : 1.88;
  let normScale = 1.88 / rawHeight;
  if (typeof manifest?.scale === 'number' && Number.isFinite(manifest.scale) && manifest.scale > 0) {
    normScale *= manifest.scale;
  }
  rawModel.scale.multiplyScalar(normScale);
  rawModel.position.set(-center.x * normScale, -box.min.y * normScale, -center.z * normScale);

  const orientationPivot = new THREE.Group();
  if (typeof manifest?.rotationY === 'number' && Number.isFinite(manifest.rotationY)) {
    orientationPivot.rotation.y = manifest.rotationY;
  }
  orientationPivot.add(rawModel);
  root.add(orientationPivot);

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

  // 1. Register animations embedded inside the primary model (or its zip)
  for (const clip of loadedAsset.animations) {
    registerClip(clip);
  }
  for (const { clip, role } of embeddedExtraClips) {
    registerClip(clip, role);
  }

  // 2. Load external animation files placed next to the character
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
        const animLoaded = await loadAnyModelFromBase(RIVAL_BASE_URL, file);
        if (animLoaded) {
          extraRevokers.push(() => animLoaded.revokeBlobUrls());
          for (const clip of animLoaded.animations) {
            const cleaned = clip.clone();
            if (!cleaned.name || cleaned.name === 'mixamo.com') {
              cleaned.name = file.replace(/\.(fbx|glb|gltf|zip)$/i, '');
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
  const hasAnyAnimation = Object.keys(actions).length > 0;

  return {
    root,
    mixer,
    actions,
    headHeight: 2.08,
    hasBackwardClip,
    hasAnyAnimation,
    dispose: () => {
      mixer.stopAllAction();
      for (const clip of clipsToCleanup) {
        mixer.uncacheClip(clip);
      }
      mixer.uncacheRoot(rawModel);
      disposeObjectHierarchy(root);
      for (const revoke of extraRevokers) revoke();
    },
  };
}
