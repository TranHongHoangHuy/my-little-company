import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export interface CameraTargetState {
  x: number;
  z: number;
  zoom: number;
}

interface IsometricCameraRigProps {
  targetRef: React.MutableRefObject<CameraTargetState>;
}

const ISO_OFFSET = 14;

export function IsometricCameraRig({ targetRef }: IsometricCameraRigProps) {
  const { camera } = useThree();
  const smoothTarget = useRef({ ...targetRef.current });

  useEffect(() => {
    smoothTarget.current = { ...targetRef.current };
    const ortho = camera as THREE.OrthographicCamera;
    ortho.zoom = targetRef.current.zoom;
    ortho.position.set(
      targetRef.current.x + ISO_OFFSET,
      ISO_OFFSET,
      targetRef.current.z + ISO_OFFSET
    );
    ortho.lookAt(targetRef.current.x, 0, targetRef.current.z);
    ortho.updateProjectionMatrix();
  }, [camera, targetRef]);

  useFrame((_, dt) => {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    const alpha = Math.min(1, safeDt * 14);
    const goal = targetRef.current;
    smoothTarget.current.x += (goal.x - smoothTarget.current.x) * alpha;
    smoothTarget.current.z += (goal.z - smoothTarget.current.z) * alpha;
    smoothTarget.current.zoom += (goal.zoom - smoothTarget.current.zoom) * alpha;

    const ortho = camera as THREE.OrthographicCamera;
    ortho.position.set(
      smoothTarget.current.x + ISO_OFFSET,
      ISO_OFFSET,
      smoothTarget.current.z + ISO_OFFSET
    );
    ortho.lookAt(smoothTarget.current.x, 0, smoothTarget.current.z);
    if (Math.abs(ortho.zoom - smoothTarget.current.zoom) > 0.02) {
      ortho.zoom = smoothTarget.current.zoom;
      ortho.updateProjectionMatrix();
    }
  });

  return null;
}
