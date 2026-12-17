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

export async function tryLoadJerboaModel(castShadow: boolean): Promise<LoadedCustomJerboa | null> {
  const [manifest, index] = await Promise.all([
    fetchJsonSafe<JerboaManifest>(`${JERBOA_BASE_URL}manifest.json`),
    fetchModelIndex(JERBOA_BASE_URL),
  ]);

  const discovered = (index?.files ?? []).filter((f) =>
    /\.(zip|glb|gltf|fbx)$/i.test(f)
  );

  let candidates: string[] = [];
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

  const box = computeRenderableBounds(rawModel);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const rawHeight = size.y > 0.001 ? size.y : 1.0;
  const rawHoriz = Math.max(size.x, size.z, 0.001);
  let normScale = 1.24 / rawHeight;
  if (rawHoriz * normScale > 1.85) {
    normScale = Math.max(1.85 / rawHoriz, 0.78 / rawHeight);
  }
  if (typeof manifest?.scale === 'number' && Number.isFinite(manifest.scale) && manifest.scale > 0) {
    normScale *= manifest.scale;
  }

  rawModel.scale.multiplyScalar(normScale);
  rawModel.position.set(
    -center.x * normScale,
    -box.min.y * normScale,
    -center.z * normScale
  );

  const orientationPivot = new THREE.Group();
  orientationPivot.rotation.y =
    typeof manifest?.rotationY === 'number' && Number.isFinite(manifest.rotationY)
      ? manifest.rotationY
      : Math.PI;
  orientationPivot.add(rawModel);

  const root = new THREE.Group();
  root.add(orientationPivot);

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
