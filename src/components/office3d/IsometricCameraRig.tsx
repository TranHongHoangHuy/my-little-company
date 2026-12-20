import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export interface CameraGlideState {
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  startMs: number;
  durationMs: number;
}

export interface CameraTargetState {
  x: number;
  z: number;
  zoom: number;
  glide?: CameraGlideState | null;
  renderX?: number;
  renderZ?: number;
}

interface IsometricCameraRigProps {
  targetRef: React.MutableRefObject<CameraTargetState>;
}

const ISO_OFFSET = 14;
const MANUAL_SMOOTHING_RATE = 14;
const MIN_GLIDE_DISTANCE = 0.08;

export function smootherstep(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * u * (u * (u * 6 - 15) + 10);
}

export function computeCameraGlideDurationMs(distance: number): number {
  return Math.round(Math.min(720, Math.max(420, 380 + Math.max(0, distance) * 42)));
}

export function startCameraGlide(
  target: CameraTargetState,
  toX: number,
  toZ: number,
  nowMs = performance.now()
): number {
  const fromX = target.renderX ?? target.x;
  const fromZ = target.renderZ ?? target.z;
  const distance = Math.hypot(toX - fromX, toZ - fromZ);
  target.x = toX;
  target.z = toZ;
  if (distance < MIN_GLIDE_DISTANCE) {
    target.glide = null;
    return 0;
  }
  const durationMs = computeCameraGlideDurationMs(distance);
  target.glide = {
    fromX,
    fromZ,
    toX,
    toZ,
    startMs: nowMs,
    durationMs,
  };
  return durationMs;
}

export function IsometricCameraRig({ targetRef }: IsometricCameraRigProps) {
  const { camera } = useThree();
  const smoothTarget = useRef({
    x: targetRef.current.x,
    z: targetRef.current.z,
    zoom: targetRef.current.zoom,
  });

  useEffect(() => {
    smoothTarget.current = {
      x: targetRef.current.x,
      z: targetRef.current.z,
      zoom: targetRef.current.zoom,
    };
    targetRef.current.renderX = targetRef.current.x;
    targetRef.current.renderZ = targetRef.current.z;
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
    const goal = targetRef.current;

    if (goal.glide) {
      const elapsed = performance.now() - goal.glide.startMs;
      const rawT = goal.glide.durationMs > 0 ? elapsed / goal.glide.durationMs : 1;
      if (rawT >= 1) {
        smoothTarget.current.x = goal.glide.toX;
        smoothTarget.current.z = goal.glide.toZ;
        goal.x = goal.glide.toX;
        goal.z = goal.glide.toZ;
        goal.glide = null;
      } else {
        const eased = smootherstep(Math.max(0, rawT));
        smoothTarget.current.x = goal.glide.fromX + (goal.glide.toX - goal.glide.fromX) * eased;
        smoothTarget.current.z = goal.glide.fromZ + (goal.glide.toZ - goal.glide.fromZ) * eased;
      }
    } else {
      const alpha = 1 - Math.exp(-MANUAL_SMOOTHING_RATE * safeDt);
      smoothTarget.current.x += (goal.x - smoothTarget.current.x) * alpha;
      smoothTarget.current.z += (goal.z - smoothTarget.current.z) * alpha;
    }

    const zoomAlpha = 1 - Math.exp(-MANUAL_SMOOTHING_RATE * safeDt);
    smoothTarget.current.zoom += (goal.zoom - smoothTarget.current.zoom) * zoomAlpha;

    goal.renderX = smoothTarget.current.x;
    goal.renderZ = smoothTarget.current.z;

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
