import type * as THREE from 'three';

const registeredModels = new Map<string, THREE.Object3D>();

/**
 * Registry hook allowing external Blender `.glb` assets to override procedural
 * Chibi or furniture meshes in future releases without altering simulation logic.
 */
export function registerExternalGlb(key: string, object3d: THREE.Object3D): void {
  registeredModels.set(key, object3d);
}

export function getExternalModel(key: string): THREE.Object3D | undefined {
  return registeredModels.get(key);
}
