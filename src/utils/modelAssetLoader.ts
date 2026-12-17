import * as THREE from 'three';
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface ModelIndex {
  files?: string[];
}

export interface JerboaManifest {
  model?: string | null;
  rotationY?: number | null;
  scale?: number | null;
}

export interface LoadedCustomJerboa {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  action: THREE.AnimationAction | null;
  hasAnimation: boolean;
  updateProcedural: (
    animPhase: number,
    dt: number,
    onGround: boolean,
    vy: number,
    lateralVel: number
  ) => void;
  triggerLandingSquash: () => void;
  resetAnimation: () => void;
  dispose: () => void;
}

export interface LoadedSceneAsset {
  group: THREE.Group;
  animations: THREE.AnimationClip[];
  revokeBlobUrls: () => void;
}

export interface UnpackedZipEntry {
  path: string;
  lowerPath: string;
  basenameLower: string;
  blobUrl: string;
}

export interface UnpackedZipArchive {
  entries: UnpackedZipEntry[];
  blobUrls: string[];
  createManager: (activeEntryPath: string) => THREE.LoadingManager;
  revokeAll: () => void;
}

const JERBOA_BASE_URL = './models/jerboa/';
const RIVAL_BASE_URL = './models/rival/';
const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.6/';

const arrayBufferCache = new Map<string, Promise<ArrayBuffer>>();
const indexCache = new Map<string, Promise<ModelIndex | null>>();
let prefetchStarted = false;

export function encodeAssetPath(baseUrl: string, relPath: string): string {
  const clean = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const encoded = clean
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `${baseUrl}${encoded}`;
}

export async function fetchJsonSafe<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function fetchModelIndex(baseUrl: string): Promise<ModelIndex | null> {
  const url = `${baseUrl}index.json`;
  const existing = indexCache.get(url);
  if (existing) return existing;
  const promise = fetchJsonSafe<ModelIndex>(url).then((res) => {
    if (!res) indexCache.delete(url);
    return res;
  });
  indexCache.set(url, promise);
  return promise;
}

export function fetchArrayBufferCached(url: string): Promise<ArrayBuffer> {
  const existing = arrayBufferCache.get(url);
  if (existing) return existing;
  const promise = fetch(url, { cache: 'default' })
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      return res.arrayBuffer();
    })
    .catch((err) => {
      arrayBufferCache.delete(url);
      throw err;
    });
  arrayBufferCache.set(url, promise);
  return promise;
}

export async function hasAnyCustomModels(): Promise<boolean> {
  const [jerboaIdx, rivalIdx] = await Promise.all([
    fetchModelIndex(JERBOA_BASE_URL),
    fetchModelIndex(RIVAL_BASE_URL),
  ]);
  const jerboaFiles = (jerboaIdx?.files ?? []).filter((f) =>
    /\.(zip|glb|gltf|fbx)$/i.test(f)
  );
  const rivalFiles = (rivalIdx?.files ?? []).filter((f) =>
    /\.(zip|glb|gltf|fbx)$/i.test(f)
  );
  return jerboaFiles.length > 0 || rivalFiles.length > 0;
}

export function prefetchCustomModels(): void {
  if (prefetchStarted) return;
  prefetchStarted = true;
  const targets = [
    { base: JERBOA_BASE_URL },
    { base: RIVAL_BASE_URL },
  ];
  for (const { base } of targets) {
    void fetchModelIndex(base).then((idx) => {
      const files = (idx?.files ?? []).filter((f) => /\.(zip|glb|gltf|fbx)$/i.test(f));
      for (const f of files.slice(0, 6)) {
        void fetchArrayBufferCached(encodeAssetPath(base, f)).catch(() => {});
      }
    });
  }
}

function guessMimeType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.gltf')) return 'model/gltf+json';
  if (lower.endsWith('.glb')) return 'model/gltf-binary';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'application/octet-stream';
}

function normalizeVirtualPath(raw: string): string {
  const parts = raw
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
    .split('/');
  const out: string[] = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') {
      if (out.length > 0) out.pop();
    } else {
      out.push(p);
    }
  }
  return out.join('/');
}

export function unpackZipArchive(buffer: ArrayBuffer): UnpackedZipArchive {
  const unzipped = unzipSync(new Uint8Array(buffer));
  const entries: UnpackedZipEntry[] = [];
  const exactMap = new Map<string, string>();
  const lowerMap = new Map<string, string>();
  const baseMap = new Map<string, string>();
  const blobUrlSet = new Set<string>();
  const blobUrls: string[] = [];

  for (const [rawName, data] of Object.entries(unzipped)) {
    if (!rawName || rawName.endsWith('/')) continue;
    const cleanPath = normalizeVirtualPath(rawName);
    if (
      !cleanPath ||
      cleanPath.startsWith('__MACOSX/') ||
      cleanPath.includes('/__MACOSX/') ||
      cleanPath.endsWith('.DS_Store') ||
      cleanPath.endsWith('Thumbs.db')
    ) {
      continue;
    }

    const blob = new Blob([new Uint8Array(data)], { type: guessMimeType(cleanPath) });
    const blobUrl = URL.createObjectURL(blob);
    blobUrls.push(blobUrl);
    blobUrlSet.add(blobUrl);

    const lowerPath = cleanPath.toLowerCase();
    const basenameLower = (lowerPath.split('/').pop() ?? lowerPath).toLowerCase();

    entries.push({
      path: cleanPath,
      lowerPath,
      basenameLower,
      blobUrl,
    });

    exactMap.set(cleanPath, blobUrl);
    lowerMap.set(lowerPath, blobUrl);
    if (!baseMap.has(basenameLower)) {
      baseMap.set(basenameLower, blobUrl);
    }
  }

  const createManager = (activeEntryPath: string): THREE.LoadingManager => {
    const manager = new THREE.LoadingManager();
    const normalizedEntry = normalizeVirtualPath(activeEntryPath);
    const lastSlash = normalizedEntry.lastIndexOf('/');
    const entryDir = lastSlash >= 0 ? normalizedEntry.slice(0, lastSlash + 1) : '';
    const entryBlobUrl = exactMap.get(normalizedEntry);

    manager.setURLModifier((requestedUrl: string) => {
      if (!requestedUrl || requestedUrl.startsWith('data:')) return requestedUrl;
      if (blobUrlSet.has(requestedUrl)) return requestedUrl;
      if (entryBlobUrl && requestedUrl === normalizedEntry) return entryBlobUrl;

      let stripped = requestedUrl;
      // Strip blob:origin/ or http(s)://origin/ prefix emitted when resolving relative URIs against blob URLs
      const blobPrefixMatch = stripped.match(/^blob:(?:https?:\/\/)?[^/]+\/(.*)$/i);
      if (blobPrefixMatch) {
        stripped = blobPrefixMatch[1];
      } else if (/^https?:\/\//i.test(stripped)) {
        try {
          const parsed = new URL(stripped);
          stripped = parsed.pathname;
        } catch {
          // Keep original
        }
      }

      const decoded = (() => {
        try {
          return decodeURIComponent(stripped);
        } catch {
          return stripped;
        }
      })();

      const rel = normalizeVirtualPath(decoded);
      const relLower = rel.toLowerCase();

      const candidateWithDir = normalizeVirtualPath(`${entryDir}${rel}`);
      const hit =
        exactMap.get(candidateWithDir) ??
        lowerMap.get(candidateWithDir.toLowerCase()) ??
        exactMap.get(rel) ??
        lowerMap.get(relLower);
      if (hit) return hit;

      const suffixHit = entries.find((e) => e.lowerPath.endsWith(`/${relLower}`));
      if (suffixHit) return suffixHit.blobUrl;

      const baseName = relLower.split('/').pop() ?? relLower;
      const baseHit = baseMap.get(baseName);
      if (baseHit) return baseHit;

      return requestedUrl;
    });

    return manager;
  };

  return {
    entries,
    blobUrls,
    createManager,
    revokeAll: () => {
      for (const u of blobUrls) {
        URL.revokeObjectURL(u);
      }
      blobUrls.length = 0;
      blobUrlSet.clear();
    },
  };
}

function createConfiguredGltfLoader(manager?: THREE.LoadingManager): {
  loader: GLTFLoader;
  draco: DRACOLoader;
} {
  const loader = new GLTFLoader(manager);
  const draco = new DRACOLoader(manager);
  draco.setDecoderPath(DRACO_DECODER_PATH);
  loader.setDRACOLoader(draco);
  return { loader, draco };
}

export async function loadSceneFromUrl(
  url: string,
  ext: 'fbx' | 'glb' | 'gltf',
  manager?: THREE.LoadingManager,
  resourcePath?: string
): Promise<{ group: THREE.Group; animations: THREE.AnimationClip[] }> {
  if (ext === 'fbx') {
    const loader = new FBXLoader(manager);
    if (resourcePath) loader.setResourcePath(resourcePath);
    const buf = await fetchArrayBufferCached(url);
    const group = loader.parse(buf, resourcePath ?? '');
    return {
      group,
      animations: group.animations ?? [],
    };
  }

  const { loader, draco } = createConfiguredGltfLoader(manager);
  if (resourcePath) loader.setResourcePath(resourcePath);
  try {
    if (url.startsWith('blob:')) {
      const gltf = await loader.loadAsync(url);
      return {
        group: gltf.scene,
        animations: gltf.animations ?? gltf.scene.animations ?? [],
      };
    }
    const buf = await fetchArrayBufferCached(url);
    const base = resourcePath ?? url.slice(0, url.lastIndexOf('/') + 1);
    const gltf = await loader.parseAsync(buf, base);
    return {
      group: gltf.scene,
      animations: gltf.animations ?? gltf.scene.animations ?? [],
    };
  } finally {
    draco.dispose();
  }
}

export function sanitizeAndPrepareModel(root: THREE.Object3D, castShadow: boolean): void {
  const toRemove: THREE.Object3D[] = [];
  root.traverse((child) => {
    if ((child as THREE.Light).isLight || (child as THREE.Camera).isCamera) {
      toRemove.push(child);
      return;
    }
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.frustumCulled = false;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        const std = mat as THREE.MeshStandardMaterial;
        if (std.map) {
          std.map.colorSpace = THREE.SRGBColorSpace;
          std.map.needsUpdate = true;
        }
        if (std.emissiveMap) {
          std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
          std.emissiveMap.needsUpdate = true;
        }
        if (mat.transparent && mat.opacity <= 0.01 && !std.alphaMap) {
          mat.opacity = 1;
          mat.transparent = false;
        }
        mat.needsUpdate = true;
      }
    }
  });
  for (const node of toRemove) {
    node.parent?.remove(node);
  }
}

export function hasRenderableMesh(obj: THREE.Object3D): boolean {
  let found = false;
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) found = true;
  });
  return found;
}

export function computeRenderableBounds(obj: THREE.Object3D): THREE.Box3 {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3();
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (!mesh.geometry.boundingBox) {
      mesh.geometry.computeBoundingBox();
    }
    const meshBox = new THREE.Box3().setFromObject(mesh);
    if (!meshBox.isEmpty() && Number.isFinite(meshBox.min.x) && Number.isFinite(meshBox.max.x)) {
      box.union(meshBox);
    }
  });
  if (box.isEmpty()) {
    box.setFromObject(obj);
  }
  return box;
}

export function disposeObjectHierarchy(root: THREE.Object3D): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      for (const value of Object.values(mat)) {
        if (value && (value as THREE.Texture).isTexture && !disposedTex.has(value as THREE.Texture)) {
          disposedTex.add(value as THREE.Texture);
          (value as THREE.Texture).dispose();
        }
      }
      if (!disposedMats.has(mat)) {
        disposedMats.add(mat);
        mat.dispose();
      }
    }
  });
}

function getFileExt(name: string): 'zip' | 'glb' | 'gltf' | 'fbx' | null {
  const lower = name.toLowerCase();
  if (lower.endsWith('.zip')) return 'zip';
  if (lower.endsWith('.glb')) return 'glb';
  if (lower.endsWith('.gltf')) return 'gltf';
  if (lower.endsWith('.fbx')) return 'fbx';
  return null;
}

function pickPrimaryZipModelEntry(entries: UnpackedZipEntry[]): UnpackedZipEntry | null {
  const modelEntries = entries.filter((e) => /\.(glb|gltf|fbx)$/i.test(e.path));
  if (modelEntries.length === 0) return null;

  const scoreEntry = (e: UnpackedZipEntry): number => {
    let score = 0;
    const ext = getFileExt(e.path);
    if (ext === 'glb') score += 30;
    else if (ext === 'gltf') score += 25;
    else if (ext === 'fbx') score += 15;
    if (/(scene|model|jerboa|character|mesh)/i.test(e.basenameLower)) score += 10;
    // Prefer shallower directory depth
    score -= e.path.split('/').length * 2;
    return score;
  };

  return [...modelEntries].sort((a, b) => scoreEntry(b) - scoreEntry(a))[0];
}

export async function loadAnyModelFromBase(
  baseUrl: string,
  file: string
): Promise<LoadedSceneAsset | null> {
  const ext = getFileExt(file);
  if (!ext) return null;

  if (ext === 'zip') {
    const zipUrl = encodeAssetPath(baseUrl, file);
    const buf = await fetchArrayBufferCached(zipUrl);
    const archive = unpackZipArchive(buf);
    const primary = pickPrimaryZipModelEntry(archive.entries);
    if (!primary) {
      archive.revokeAll();
      return null;
    }
    const primaryExt = getFileExt(primary.path);
    if (!primaryExt || primaryExt === 'zip') {
      archive.revokeAll();
      return null;
    }
    try {
      const manager = archive.createManager(primary.path);
      const { group, animations } = await loadSceneFromUrl(primary.blobUrl, primaryExt, manager);
      return {
        group,
        animations,
        revokeBlobUrls: () => archive.revokeAll(),
      };
    } catch (err) {
      archive.revokeAll();
      throw err;
    }
  }

  const fullUrl = encodeAssetPath(baseUrl, file);
  const subDir = fullUrl.slice(0, fullUrl.lastIndexOf('/') + 1);
  const { group, animations } = await loadSceneFromUrl(fullUrl, ext, undefined, subDir);
  return {
    group,
    animations,
    revokeBlobUrls: () => {},
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = THREE.MathUtils.clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

function detectJerboaFacingAndBodyCenter(
  root: THREE.Object3D,
  box: THREE.Box3
): { flipY: boolean; bodyCenterX: number; bodyCenterZ: number } {
  root.updateMatrixWorld(true);
  const sizeY = Math.max(0.001, box.max.y - box.min.y);
  const sizeZ = Math.max(0.001, box.max.z - box.min.z);
  const boxCenterZ = (box.min.z + box.max.z) * 0.5;
  const boxCenterX = (box.min.x + box.max.x) * 0.5;

  let upperCount = 0;
  let upperZSum = 0;
  const upperThresholdY = box.min.y + sizeY * 0.58;
  const v = new THREE.Vector3();

  // Pass 1: find upper-body / head / ears centroid along Z to distinguish nose/head end vs long tail
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) return;
    const step = Math.max(1, Math.floor(pos.count / 1200));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v.y >= upperThresholdY) {
        upperZSum += v.z;
        upperCount++;
      }
    }
  });

  const upperZ = upperCount > 0 ? upperZSum / upperCount : boxCenterZ;
  // Standard glTF/FBX faces +Z unless built facing -Z; compare head/ears end against tail extent
  const distToNegEnd = Math.abs(upperZ - box.min.z);
  const distToPosEnd = Math.abs(box.max.z - upperZ);
  const flipY =
    sizeZ > sizeY * 1.05
      ? distToPosEnd < distToNegEnd // Long tail extends toward -Z -> flip 180° so tail faces +Z
      : upperZ > boxCenterZ + sizeZ * 0.06;

  // Pass 2: compute body/feet centroid X & Z (excluding far tail extremity)
  let bodyCount = 0;
  let bodyXSum = 0;
  let bodyZSum = 0;
  const bodyZLimit = flipY ? box.min.z + sizeZ * 0.52 : box.max.z - sizeZ * 0.52;

  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) return;
    const step = Math.max(1, Math.floor(pos.count / 1600));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      const inBodyZ = flipY ? v.z >= bodyZLimit : v.z <= bodyZLimit;
      if (inBodyZ) {
        bodyXSum += v.x;
        bodyZSum += v.z;
        bodyCount++;
      }
    }
  });

  return {
    flipY,
    bodyCenterX: bodyCount > 0 ? bodyXSum / bodyCount : boxCenterX,
    bodyCenterZ: bodyCount > 0 ? bodyZSum / bodyCount : boxCenterZ,
  };
}

interface ProceduralJerboaRig {
  group: THREE.Group;
  update: (animPhase: number, dt: number, onGround: boolean, vy: number, lateralVel: number) => void;
  triggerLandingSquash: () => void;
  reset: () => void;
}

function buildProceduralJerboaRig(
  sourceRoot: THREE.Object3D,
  normMatrix: THREE.Matrix4,
  normHeight: number,
  tailMaxZ: number,
  castShadow: boolean
): ProceduralJerboaRig {
  const sourceMeshes: THREE.Mesh[] = [];
  sourceRoot.updateMatrixWorld(true);
  sourceRoot.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      sourceMeshes.push(mesh);
    }
  });

  const H = Math.max(0.6, normHeight);
  const hasLongTail = tailMaxZ > 0.35 * H;
  const tailStartZ = hasLongTail ? Math.max(0.24 * H, tailMaxZ * 0.28) : tailMaxZ + 1.0;
  const tailSpan = Math.max(0.35, tailMaxZ - tailStartZ);

  const pelvisY = 0.42 * H;
  const pelvis = new THREE.Bone();
  pelvis.position.set(0, pelvisY, 0);

  const head = new THREE.Bone();
  head.position.set(0, 0.24 * H, -0.12 * H);
  pelvis.add(head);

  const ears = new THREE.Bone();
  ears.position.set(0, 0.2 * H, -0.02 * H);
  head.add(ears);

  const legL = new THREE.Bone();
  legL.position.set(-0.09 * H, -0.08 * H, 0.02 * H);
  pelvis.add(legL);

  const legR = new THREE.Bone();
  legR.position.set(0.09 * H, -0.08 * H, 0.02 * H);
  pelvis.add(legR);

  const tail1 = new THREE.Bone();
  tail1.position.set(0, -0.14 * H, hasLongTail ? tailStartZ : 0.25 * H);
  pelvis.add(tail1);

  const tail2 = new THREE.Bone();
  tail2.position.set(0, -0.04 * H, tailSpan * 0.36);
  tail1.add(tail2);

  const tail3 = new THREE.Bone();
  tail3.position.set(0, 0.04 * H, tailSpan * 0.36);
  tail2.add(tail3);

  const group = new THREE.Group();
  group.add(pelvis);
  group.updateMatrixWorld(true);

  const bones = [pelvis, head, ears, legL, legR, tail1, tail2, tail3];
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();

  const identityBind = new THREE.Matrix4();
  const bakeMatrix = new THREE.Matrix4();
  const v = new THREE.Vector3();

  // Bone indices: 0=pelvis, 1=head, 2=ears, 3=legL, 4=legR, 5=tail1, 6=tail2, 7=tail3
  for (const srcMesh of sourceMeshes) {
    const geo = srcMesh.geometry.clone();
    bakeMatrix.multiplyMatrices(normMatrix, srcMesh.matrixWorld);
    geo.applyMatrix4(bakeMatrix);

    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const count = pos.count;
    const skinIndices = new Uint16Array(count * 4);
    const skinWeights = new Float32Array(count * 4);

    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(pos, i);
      const vx = v.x;
      const vy = v.y;
      const vz = v.z;

      const wTailTotal = hasLongTail
        ? smoothstep(tailStartZ - 0.1 * H, tailStartZ + 0.14 * H, vz)
        : 0;
      const tailT = hasLongTail
        ? THREE.MathUtils.clamp((vz - tailStartZ) / tailSpan, 0, 1)
        : 0;

      const wT1 = wTailTotal * (1 - smoothstep(0.22, 0.56, tailT));
      const wT2 =
        wTailTotal * smoothstep(0.18, 0.5, tailT) * (1 - smoothstep(0.55, 0.88, tailT));
      const wT3 = wTailTotal * smoothstep(0.52, 0.85, tailT);

      const nonTail = 1 - wTailTotal;
      const wLegsTotal = nonTail * (1 - smoothstep(0.22 * H, 0.4 * H, vy));
      const sideBlend = smoothstep(-0.04 * H, 0.04 * H, vx);
      const wLegL = wLegsTotal * (1 - sideBlend);
      const wLegR = wLegsTotal * sideBlend;

      const wEars = nonTail * smoothstep(0.68 * H, 0.84 * H, vy);
      const wHead =
        Math.max(0, nonTail - wEars) *
        smoothstep(0.45 * H, 0.66 * H, vy) *
        smoothstep(0.12 * H, -0.14 * H, vz);

      const wPelvis = Math.max(0, 1 - (wT1 + wT2 + wT3 + wLegL + wLegR + wEars + wHead));

      const rawPairs: Array<[number, number]> = [
        [0, wPelvis],
        [1, wHead],
        [2, wEars],
        [3, wLegL],
        [4, wLegR],
        [5, wT1],
        [6, wT2],
        [7, wT3],
      ];
      rawPairs.sort((a, b) => b[1] - a[1]);

      let sum = 0;
      for (let k = 0; k < 4; k++) sum += rawPairs[k][1];
      if (sum < 1e-5) {
        skinIndices[i * 4] = 0;
        skinWeights[i * 4] = 1;
      } else {
        for (let k = 0; k < 4; k++) {
          skinIndices[i * 4 + k] = rawPairs[k][0];
          skinWeights[i * 4 + k] = rawPairs[k][1] / sum;
        }
      }
    }

    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

    const mats = Array.isArray(srcMesh.material) ? srcMesh.material : [srcMesh.material];
    for (const mat of mats) {
      if (mat && mat.transparent) {
        mat.alphaTest = Math.max(mat.alphaTest || 0, 0.22);
        mat.depthWrite = true;
        mat.needsUpdate = true;
      }
    }

    const skinned = new THREE.SkinnedMesh(geo, srcMesh.material);
    skinned.castShadow = castShadow;
    skinned.receiveShadow = true;
    skinned.frustumCulled = false;
    group.add(skinned);
    skinned.bind(skeleton, identityBind);
  }

  let landingSquash = 0;

  const update = (
    animPhase: number,
    dt: number,
    onGround: boolean,
    vy: number,
    lateralVel: number
  ) => {
    landingSquash = Math.max(0, landingSquash - dt * 5.5);

    const hopCycle = Math.abs(Math.sin(animPhase));
    const stretch = onGround
      ? 1 + (hopCycle - 0.35) * 0.08 - landingSquash * 0.16
      : 1 + THREE.MathUtils.clamp(vy * 0.015, -0.08, 0.12);
    const xzScale = 1 / Math.sqrt(Math.max(0.75, stretch));

    pelvis.position.y = pelvisY * stretch + (onGround ? hopCycle * 0.19 : 0);
    pelvis.scale.set(xzScale, stretch, xzScale);
    pelvis.rotation.x = onGround
      ? Math.cos(animPhase * 2) * 0.11 - 0.05
      : THREE.MathUtils.clamp(vy * 0.03, -0.28, 0.3);

    const legKick = onGround ? Math.sin(animPhase * 2 - 0.4) * 0.46 : 0.36;
    legL.rotation.x = legKick + Math.sin(animPhase) * 0.1;
    legR.rotation.x = legKick - Math.sin(animPhase) * 0.1;

    head.rotation.x = -pelvis.rotation.x * 0.45 + Math.sin(animPhase * 2 + 0.6) * 0.07;
    head.rotation.y = THREE.MathUtils.clamp(-lateralVel * 0.025, -0.22, 0.22);

    ears.rotation.x =
      -0.12 + Math.sin(animPhase * 2 - 1.1) * 0.22 + (onGround ? 0 : -vy * 0.022);
    ears.rotation.z = THREE.MathUtils.clamp(lateralVel * 0.028, -0.24, 0.24);

    if (hasLongTail) {
      const turnWhip = THREE.MathUtils.clamp(lateralVel * 0.03, -0.35, 0.35);
      tail1.rotation.x = 0.08 + Math.sin(animPhase * 2 - 0.8) * 0.18;
      tail2.rotation.x = Math.sin(animPhase * 2 - 1.7) * 0.26;
      tail3.rotation.x = Math.sin(animPhase * 2 - 2.6) * 0.34;
      tail1.rotation.y = turnWhip * 0.6 + Math.cos(animPhase) * 0.12;
      tail2.rotation.y = turnWhip * 0.8 + Math.cos(animPhase - 0.9) * 0.18;
      tail3.rotation.y = turnWhip + Math.cos(animPhase - 1.8) * 0.24;
    }
  };

  return {
    group,
    update,
    triggerLandingSquash: () => {
      landingSquash = 1.0;
    },
    reset: () => {
      landingSquash = 0;
      pelvis.position.set(0, pelvisY, 0);
      pelvis.rotation.set(0, 0, 0);
      pelvis.scale.set(1, 1, 1);
      head.rotation.set(0, 0, 0);
      ears.rotation.set(0, 0, 0);
      legL.rotation.set(0, 0, 0);
      legR.rotation.set(0, 0, 0);
      tail1.rotation.set(0, 0, 0);
      tail2.rotation.set(0, 0, 0);
      tail3.rotation.set(0, 0, 0);
    },
  };
}

export async function tryLoadJerboaModel(castShadow: boolean): Promise<LoadedCustomJerboa | null> {
  const [manifest, index] = await Promise.all([
    fetchJsonSafe<JerboaManifest>(`${JERBOA_BASE_URL}manifest.json`),
    fetchModelIndex(JERBOA_BASE_URL),
  ]);

  const discovered = (index?.files ?? []).filter((f) =>
    /\.(zip|glb|gltf|fbx)$/i.test(f)
  );

  const candidates: string[] = [];
  if (typeof manifest?.model === 'string' && manifest.model.trim()) {
    candidates.push(manifest.model.trim());
  }
  const sortedDiscovered = [...discovered].sort((a, b) => {
    const rank = (name: string) => {
      const lower = name.toLowerCase();
      let r = 0;
      if (lower.endsWith('.glb')) r += 40;
      else if (lower.endsWith('.gltf')) r += 35;
      else if (lower.endsWith('.zip')) r += 30;
      else if (lower.endsWith('.fbx')) r += 20;
      if (/(jerboa|тушкан|character|hero|model|scene)/i.test(lower)) r += 10;
      return r;
    };
    return rank(b) - rank(a);
  });

  for (const f of sortedDiscovered) {
    if (!candidates.includes(f)) candidates.push(f);
  }
  if (candidates.length === 0) return null;

  let loadedAsset: LoadedSceneAsset | null = null;
  for (const candidate of candidates) {
    try {
      const asset = await loadAnyModelFromBase(JERBOA_BASE_URL, candidate);
      if (asset && hasRenderableMesh(asset.group)) {
        loadedAsset = asset;
        break;
      }
      asset?.revokeBlobUrls();
    } catch {
      // Try next candidate if archive/file fails
    }
  }

  if (!loadedAsset) return null;

  const { group: rawModel, animations, revokeBlobUrls } = loadedAsset;
  sanitizeAndPrepareModel(rawModel, castShadow);
  rawModel.position.set(0, 0, 0);

  const initialBox = computeRenderableBounds(rawModel);
  const detected = detectJerboaFacingAndBodyCenter(rawModel, initialBox);
  const resolvedRotY =
    typeof manifest?.rotationY === 'number' && Number.isFinite(manifest.rotationY)
      ? manifest.rotationY
      : detected.flipY
        ? Math.PI
        : 0;

  // Apply facing rotation around origin before measuring final bounds & body centering
  const orientedWrap = new THREE.Group();
  orientedWrap.rotation.y = resolvedRotY;
  orientedWrap.add(rawModel);
  orientedWrap.updateMatrixWorld(true);

  const box = computeRenderableBounds(orientedWrap);
  const orientedDetected = detectJerboaFacingAndBodyCenter(orientedWrap, box);
  const size = new THREE.Vector3();
  box.getSize(size);

  const rawHeight = size.y > 0.001 ? size.y : 1.0;
  const rawHoriz = Math.max(size.x, size.z, 0.001);
  let normScale = 1.24 / rawHeight;
  if (rawHoriz * normScale > 1.95) {
    normScale = Math.max(1.95 / rawHoriz, 0.85 / rawHeight);
  }
  if (typeof manifest?.scale === 'number' && Number.isFinite(manifest.scale) && manifest.scale > 0) {
    normScale *= manifest.scale;
  }

  const normHeight = rawHeight * normScale;
  const offsetX = -orientedDetected.bodyCenterX * normScale;
  const offsetY = -box.min.y * normScale;
  const offsetZ = -orientedDetected.bodyCenterZ * normScale;
  const tailMaxZ = box.max.z * normScale + offsetZ;

  // Check if source model already contains skeletal skinning or keyframe animations
  let hasExistingSkinned = false;
  rawModel.traverse((c) => {
    if ((c as THREE.SkinnedMesh).isSkinnedMesh) hasExistingSkinned = true;
  });

  if (animations.length === 0 && !hasExistingSkinned) {
    const normMatrix = new THREE.Matrix4()
      .makeTranslation(offsetX, offsetY, offsetZ)
      .multiply(new THREE.Matrix4().makeScale(normScale, normScale, normScale));

    const rig = buildProceduralJerboaRig(
      orientedWrap,
      normMatrix,
      normHeight,
      tailMaxZ,
      castShadow
    );

    const root = new THREE.Group();
    root.add(rig.group);

    return {
      root,
      mixer: null,
      action: null,
      hasAnimation: false,
      updateProcedural: rig.update,
      triggerLandingSquash: rig.triggerLandingSquash,
      resetAnimation: rig.reset,
      dispose: () => {
        disposeObjectHierarchy(root);
        disposeObjectHierarchy(orientedWrap);
        revokeBlobUrls();
      },
    };
  }

  orientedWrap.scale.multiplyScalar(normScale);
  orientedWrap.position.set(offsetX, offsetY, offsetZ);

  const root = new THREE.Group();
  root.add(orientedWrap);

  let mixer: THREE.AnimationMixer | null = null;
  let action: THREE.AnimationAction | null = null;

  if (animations.length > 0) {
    const preferredClip =
      animations.find((c) => /(run|hop|jump|gallop|sprint|jog)/i.test(c.name)) ??
      animations.find((c) => /(walk|move|locomotion|anim|take)/i.test(c.name)) ??
      animations[0];
    mixer = new THREE.AnimationMixer(rawModel);
    action = mixer.clipAction(preferredClip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
  }

  return {
    root,
    mixer,
    action,
    hasAnimation: Boolean(mixer && action),
    updateProcedural: () => {},
    triggerLandingSquash: () => {},
    resetAnimation: () => {
      if (action) {
        action.reset().setEffectiveWeight(1).play();
      }
    },
    dispose: () => {
      if (mixer) {
        mixer.stopAllAction();
        for (const clip of animations) {
          mixer.uncacheClip(clip);
        }
        mixer.uncacheRoot(rawModel);
      }
      disposeObjectHierarchy(root);
      revokeBlobUrls();
    },
  };
}

