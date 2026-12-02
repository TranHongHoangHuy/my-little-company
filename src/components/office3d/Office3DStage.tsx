import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, FastForward, SkipForward, Sparkles } from 'lucide-react';
import * as THREE from 'three';
import {
  OfficeSimulationWorld,
  type SparkleBurst,
} from '../../simulation/officeWorld';
import { useAppStore } from '../../store/useAppStore';
import { ChibiCharacterMesh } from './ChibiCharacterMesh';
import { IsometricCameraRig, type CameraTargetState } from './IsometricCameraRig';
import { OfficeRoomsMesh } from './OfficeRoomsMesh';

interface Office3DStageProps {
  visible: boolean;
  paused: boolean;
}

interface OverlayBadge {
  id: string;
  text: string;
  tone: 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'BUBBLE';
}

const DEFAULT_CAMERA: CameraTargetState = { x: 0, z: 0.4, zoom: 28 };

class WebGlErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function SparkleBurstsMesh({ bursts }: { bursts: SparkleBurst[] }) {
  const dots = useMemo(
    () =>
      Array.from({ length: 8 }).map((_, i) => {
        const angle = (i / 8) * Math.PI * 2;
        return { dx: Math.cos(angle), dz: Math.sin(angle), dy: 0.5 + (i % 3) * 0.35 };
      }),
    []
  );

  return (
    <group>
      {bursts.map((burst) => {
        const progress = Math.min(1, burst.age / burst.ttl);
        const radius = 0.25 + progress * 1.15;
        const scale = Math.max(0.05, 1 - progress);
        return (
          <group key={burst.id} position={[burst.x, burst.y + progress * 0.7, burst.z]}>
            {dots.map((d, idx) => (
              <mesh
                key={idx}
                position={[d.dx * radius, d.dy * progress, d.dz * radius]}
                scale={scale}
              >
                <octahedronGeometry args={[0.11, 0]} />
                <meshBasicMaterial color={idx % 2 === 0 ? '#FBBF24' : '#34D399'} />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

interface SceneControllerProps {
  world: OfficeSimulationWorld;
  paused: boolean;
  batterySaver: boolean;
  cameraTargetRef: React.MutableRefObject<CameraTargetState>;
  overlayElRefs: React.MutableRefObject<Map<string, HTMLDivElement>>;
  onOverlayListChange: (items: OverlayBadge[]) => void;
  onJobCountChange: (count: number) => void;
}

function SceneController({
  world,
  paused,
  batterySaver,
  cameraTargetRef,
  overlayElRefs,
  onOverlayListChange,
  onJobCountChange,
}: SceneControllerProps) {
  const { camera, size } = useThree();
  const [burstsSnapshot, setBurstsSnapshot] = useState<SparkleBurst[]>([]);
  const lastOverlayKeyRef = useRef('');
  const lastJobCountRef = useRef(-1);
  const frameAccumRef = useRef(0);
  const projVec = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, rawDt) => {
    if (paused) return;

    const shouldThrottle = batterySaver || world.isAllIdle;
    if (shouldThrottle) {
      frameAccumRef.current += rawDt;
      if (frameAccumRef.current < 1 / 24) return;
      const stepDt = frameAccumRef.current;
      frameAccumRef.current = 0;
      world.step(stepDt);
    } else {
      frameAccumRef.current = 0;
      world.step(rawDt);
    }

    // Update sparkles when bursts are active
    if (world.sparkleBursts.length > 0 || burstsSnapshot.length > 0) {
      setBurstsSnapshot(world.sparkleBursts.map((b) => ({ ...b })));
    }

    const totalJobs = world.activeJobCount + world.queuedJobCount;
    if (totalJobs !== lastJobCountRef.current) {
      lastJobCountRef.current = totalJobs;
      onJobCountChange(totalJobs);
    }

    // Build discrete list of active floating labels + agent chat bubbles
    const items: OverlayBadge[] = [];
    const positions = new Map<string, { x: number; y: number; z: number }>();

    for (const lbl of world.floatingLabels) {
      items.push({ id: lbl.id, text: lbl.text, tone: lbl.tone });
      positions.set(lbl.id, { x: lbl.x, y: lbl.y, z: lbl.z });
    }
    for (const agent of world.agents) {
      if (agent.chatBubble) {
        const id = `bub_${agent.profile.id}`;
        items.push({ id, text: agent.chatBubble, tone: 'BUBBLE' });
        positions.set(id, { x: agent.x, y: 1.72, z: agent.z });
      }
    }

    const key = items.map((i) => `${i.id}:${i.text}`).join('|');
    if (key !== lastOverlayKeyRef.current) {
      lastOverlayKeyRef.current = key;
      onOverlayListChange(items);
    }

    // Project 3D world coords -> 2D screen positions imperatively (0 React re-renders!)
    for (const [id, pos] of positions) {
      const el = overlayElRefs.current.get(id);
      if (!el) continue;
      projVec.set(pos.x, pos.y, pos.z).project(camera);
      const sx = (projVec.x * 0.5 + 0.5) * size.width;
      const sy = (-projVec.y * 0.5 + 0.5) * size.height;
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  });

  return (
    <>
      <ambientLight intensity={0.88} />
      <hemisphereLight args={['#FFFDF7', '#CBD5E1', 0.62]} />
      <directionalLight position={[10, 18, 12]} intensity={0.95} color="#FFFBEB" />

      <IsometricCameraRig targetRef={cameraTargetRef} />
      <OfficeRoomsMesh world={world} />

      {world.agents.map((agent) => (
        <ChibiCharacterMesh key={agent.profile.id} agent={agent} />
      ))}

      <SparkleBurstsMesh bursts={burstsSnapshot} />
    </>
  );
}

export function Office3DStage({ visible, paused }: Office3DStageProps) {
  const totalSummary = useAppStore((s) => s.totalSummary);
  const companyState = useAppStore((s) => s.companyState);
  const simSpeed = useAppStore((s) => s.simSpeed);
  const setSimSpeed = useAppStore((s) => s.setSimSpeed);
  const batterySaver = useAppStore((s) => s.settings.batterySaver);
  const subscribeSimulationJobs = useAppStore((s) => s.subscribeSimulationJobs);

  const worldRef = useRef<OfficeSimulationWorld | null>(null);
  if (!worldRef.current) {
    worldRef.current = new OfficeSimulationWorld(companyState?.maxStaff ?? 5);
  }
  const world = worldRef.current;

  const cameraTargetRef = useRef<CameraTargetState>({ ...DEFAULT_CAMERA });
  const overlayElRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [overlayItems, setOverlayItems] = useState<OverlayBadge[]>([]);
  const [jobCount, setJobCount] = useState(0);

  // Pointer gesture tracking (1-finger pan + 2-finger pinch zoom)
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);

  useEffect(() => {
    world.setBalances(totalSummary.cashBalance, totalSummary.digitalBalance);
  }, [world, totalSummary.cashBalance, totalSummary.digitalBalance]);

  useEffect(() => {
    if (companyState) {
      world.setMaxStaff(companyState.maxStaff);
    }
  }, [world, companyState]);

  useEffect(() => {
    world.setSpeedMultiplier(simSpeed === '2x' ? 2 : 1);
  }, [world, simSpeed]);

  useEffect(() => {
    return subscribeSimulationJobs((job) => {
      world.enqueueJob(job);
      setJobCount(world.activeJobCount + world.queuedJobCount);
    });
  }, [world, subscribeSimulationJobs]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      pinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = pointersRef.current.get(e.pointerId);
    if (!prev) return;

    const nextPt = { x: e.clientX, y: e.clientY };
    pointersRef.current.set(e.pointerId, nextPt);

    if (pointersRef.current.size === 1) {
      const dx = nextPt.x - prev.x;
      const dy = nextPt.y - prev.y;
      const panScale = 0.72 / Math.max(18, cameraTargetRef.current.zoom);
      const nextX = cameraTargetRef.current.x - (dx + dy) * panScale;
      const nextZ = cameraTargetRef.current.z + (dx - dy) * panScale;
      cameraTargetRef.current.x = Math.min(4.5, Math.max(-4.5, nextX));
      cameraTargetRef.current.z = Math.min(5.5, Math.max(-5.5, nextZ));
    } else if (pointersRef.current.size === 2 && pinchDistRef.current !== null) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const delta = dist - pinchDistRef.current;
      pinchDistRef.current = dist;
      cameraTargetRef.current.zoom = Math.min(
        56,
        Math.max(20, cameraTargetRef.current.zoom + delta * 0.08)
      );
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchDistRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    cameraTargetRef.current.zoom = Math.min(
      56,
      Math.max(20, cameraTargetRef.current.zoom - e.deltaY * 0.025)
    );
  };

  const handleSkip = () => {
    world.skipAll();
    setJobCount(0);
  };

  const handleResetView = () => {
    cameraTargetRef.current = { ...DEFAULT_CAMERA };
  };

  const stopTouch = (e: React.PointerEvent) => e.stopPropagation();

  return (
    <section
      className={`relative flex-1 overflow-hidden ${visible ? 'block' : 'hidden'}`}
      style={{ touchAction: 'none' }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onWheel={handleWheel}
    >
      <WebGlErrorBoundary
        fallback={
          <div className="flex h-full items-center justify-center p-6 text-center">
            <div className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
              <p className="text-sm font-bold text-slate-900">Văn phòng 3D thu nhỏ</p>
              <p className="mt-1 text-xs text-slate-500">
                Thiết bị không hỗ trợ WebGL. Các tính năng tài chính vẫn hoạt động đầy đủ.
              </p>
            </div>
          </div>
        }
      >
        <Canvas
          orthographic
          shadows={false}
          dpr={[1, 1.75]}
          camera={{ position: [14, 14, 14], zoom: 28, near: 0.1, far: 100 }}
          gl={{ antialias: true, powerPreference: 'default' }}
          className="h-full w-full"
        >
          <color attach="background" args={['#EEF2F7']} />
          <SceneController
            world={world}
            paused={paused}
            batterySaver={batterySaver}
            cameraTargetRef={cameraTargetRef}
            overlayElRefs={overlayElRefs}
            onOverlayListChange={setOverlayItems}
            onJobCountChange={setJobCount}
          />
        </Canvas>
      </WebGlErrorBoundary>

      {/* Projected 2D Crisp Floating Money & Chat Overlay */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {overlayItems.map((item) => {
          const badgeStyle =
            item.tone === 'INCOME'
              ? 'bg-emerald-600 text-white shadow-md'
              : item.tone === 'EXPENSE'
                ? 'bg-rose-500 text-white shadow-md'
                : item.tone === 'TRANSFER'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'bg-white/95 text-slate-800 shadow-sm ring-1 ring-slate-200';
          return (
            <div
              key={item.id}
              ref={(el) => {
                if (el) overlayElRefs.current.set(item.id, el);
                else overlayElRefs.current.delete(item.id);
              }}
              className={`absolute left-0 top-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeStyle}`}
            >
              {item.text}
            </div>
          );
        })}
      </div>

      {/* Top-Left Company Status Pill */}
      <div
        onPointerDown={stopTouch}
        className="pointer-events-auto absolute left-3 top-1.5 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-[11px] font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200/80 backdrop-blur-sm"
      >
        <Sparkles className="h-3.5 w-3.5 text-amber-500" />
        <span>{companyState?.levelTitle ?? 'Small Office'}</span>
        <span className="text-slate-300">•</span>
        <span>{companyState?.maxStaff ?? 5} NV</span>
      </div>

      {/* Right-Side Simulation Controls (Touch-Isolated) */}
      <div
        onPointerDown={stopTouch}
        className="pointer-events-auto absolute right-3 top-1.5 flex flex-col items-end gap-1.5"
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSimSpeed(simSpeed === '1x' ? '2x' : '1x')}
            className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 active:scale-95"
          >
            <FastForward className="h-3.5 w-3.5 text-transfer" />
            <span>{simSpeed}</span>
          </button>

          <button
            type="button"
            onClick={handleResetView}
            aria-label="Căn giữa văn phòng"
            className="inline-flex items-center justify-center rounded-full bg-white/95 p-1.5 text-slate-600 shadow-sm ring-1 ring-slate-200 active:scale-95"
          >
            <Crosshair className="h-3.5 w-3.5" />
          </button>
        </div>

        {jobCount > 0 && (
          <button
            type="button"
            onClick={handleSkip}
            className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1 text-xs font-bold text-white shadow-md active:scale-95"
          >
            <SkipForward className="h-3.5 w-3.5" />
            <span>Skip ({jobCount})</span>
          </button>
        )}
      </div>

      {/* Bottom Hint */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/80 px-3 py-0.5 text-[10px] font-medium text-slate-500 ring-1 ring-slate-200/70 backdrop-blur-sm">
        Vuốt để xoay nhìn văn phòng • Chụm 2 ngón để thu phóng
      </div>
    </section>
  );
}
