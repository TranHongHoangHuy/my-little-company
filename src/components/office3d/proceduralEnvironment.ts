import * as THREE from 'three';

/**
 * Generates an ultra-lightweight procedural studio HDR-like environment map via PMREMGenerator
 * so metallic/glass office props (vault safe, trophies, server racks, desk chrome) show soft
 * highlights without bundling any external HDR assets.
 */
export function createStudioEnvironment(
  renderer: THREE.WebGLRenderer
): THREE.WebGLRenderTarget | null {
  try {
    const envScene = new THREE.Scene();
    const disposables: Array<{ dispose: () => void }> = [];

    const roomGeo = new THREE.BoxGeometry(24, 16, 24);
    const roomMat = new THREE.MeshBasicMaterial({
      color: '#DCE6F2',
      side: THREE.BackSide,
    });
    envScene.add(new THREE.Mesh(roomGeo, roomMat));
    disposables.push(roomGeo, roomMat);

    // Overhead warm-white softbox ceiling panel
    const ceilingGeo = new THREE.PlaneGeometry(16, 16);
    const ceilingMat = new THREE.MeshBasicMaterial({
      color: '#FFF8EB',
      side: THREE.DoubleSide,
    });
    const ceilingMesh = new THREE.Mesh(ceilingGeo, ceilingMat);
    ceilingMesh.position.set(0, 7.6, 0);
    ceilingMesh.rotation.x = Math.PI / 2;
    envScene.add(ceilingMesh);
    disposables.push(ceilingGeo, ceilingMat);

    // Cool daylight softbox fill on West/Front wall
    const keyPanelGeo = new THREE.PlaneGeometry(14, 9);
    const keyPanelMat = new THREE.MeshBasicMaterial({
      color: '#BAE6FD',
      side: THREE.DoubleSide,
    });
    const keyPanel = new THREE.Mesh(keyPanelGeo, keyPanelMat);
    keyPanel.position.set(-11.4, 2.5, 2);
    keyPanel.rotation.y = Math.PI / 2;
    envScene.add(keyPanel);
    disposables.push(keyPanelGeo, keyPanelMat);

    // Warm golden rim softbox on North/East wall
    const rimPanelGeo = new THREE.PlaneGeometry(12, 8);
    const rimPanelMat = new THREE.MeshBasicMaterial({
      color: '#FDE68A',
      side: THREE.DoubleSide,
    });
    const rimPanel = new THREE.Mesh(rimPanelGeo, rimPanelMat);
    rimPanel.position.set(2, 2.2, -11.4);
    envScene.add(rimPanel);
    disposables.push(rimPanelGeo, rimPanelMat);

    // Subtle dark floor bounce for crisp metallic contrast
    const floorGeo = new THREE.PlaneGeometry(22, 22);
    const floorMat = new THREE.MeshBasicMaterial({
      color: '#334155',
      side: THREE.DoubleSide,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(0, -7.6, 0);
    floorMesh.rotation.x = -Math.PI / 2;
    envScene.add(floorMesh);
    disposables.push(floorGeo, floorMat);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const target = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();

    for (const d of disposables) {
      d.dispose();
    }

    return target;
  } catch {
    return null;
  }
}
