import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Crosshair,
  EyeOff,
  FastForward,
  Gift,
  Moon,
  SkipForward,
  Sparkles,
  Sun,
  Sunset,
  Users,
} from 'lucide-react';
import * as THREE from 'three';
import { getTodayIsoDate } from '../../domain/formatters';
import type { StaffAccessory } from '../../domain/types';
import { resolveOfficeTier, type OfficeExpansionTier } from '../../simulation/officeLayout';
import {
  buildSmartHuddleQuotes,
  OfficeSimulationWorld,
  type SparkleBurst,
  type VisitorAgent,
} from '../../simulation/officeWorld';
import { useAppStore } from '../../store/useAppStore';
import { ChibiCharacterMesh } from './ChibiCharacterMesh';
import { IsometricCameraRig, type CameraTargetState } from './IsometricCameraRig';
import {
  LIGHTING_MODE_LABELS,
  LIGHTING_PRESETS,
  resolveEffectiveLighting,
  type EffectiveLightingPreset,
} from './lightingPresets';
import { OfficeRoomsMesh } from './OfficeRoomsMesh';
import { StaffProfilePopover } from './StaffProfilePopover';

interface Office3DStageProps {
  visible: boolean;
  paused: boolean;
}

interface OverlayBadge {
  id: string;
  text: string;
  tone: 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'BUBBLE';
}

function getCameraPresetForTier(tier: OfficeExpansionTier): {
  zoom: number;
  panMaxX: number;
  panMaxZ: number;
} {
  if (tier === 3) return { zoom: 19.5, panMaxX: 7.8, panMaxZ: 7.8 };
  if (tier === 2) return { zoom: 22.5, panMaxX: 6.5, panMaxZ: 6.8 };
  return { zoom: 27, panMaxX: 5.0, panMaxZ: 5.5 };
}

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
  uniformExec: boolean;
  lightingPreset: EffectiveLightingPreset;
  selectedStaffId: string | null;
  customAccessoryMap: Record<string, StaffAccessory | null>;
  onSelectStaff: (staffId: string) => void;
  cameraTargetRef: React.MutableRefObject<CameraTargetState>;
  overlayElRefs: React.MutableRefObject<Map<string, HTMLDivElement>>;
  onOverlayListChange: (items: OverlayBadge[]) => void;
  onJobCountChange: (count: number) => void;
}

function SceneController({
  world,
  paused,
  batterySaver,
  uniformExec,
  lightingPreset,
  selectedStaffId,
  customAccessoryMap,
  onSelectStaff,
  cameraTargetRef,
  overlayElRefs,
  onOverlayListChange,
  onJobCountChange,
}: SceneControllerProps) {
  const { camera, size } = useThree();
  const [burstsSnapshot, setBurstsSnapshot] = useState<SparkleBurst[]>([]);
  const [visitorsSnapshot, setVisitorsSnapshot] = useState<VisitorAgent[]>([]);
  const lastVisitorKeyRef = useRef('');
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

    const visitorKey = world.visitors.map((v) => v.profile.id).join('|');
    if (visitorKey !== lastVisitorKeyRef.current) {
      lastVisitorKeyRef.current = visitorKey;
      setVisitorsSnapshot([...world.visitors]);
    }

    const totalJobs = world.activeJobCount + world.queuedJobCount;
    if (totalJobs !== lastJobCountRef.current) {
      lastJobCountRef.current = totalJobs;
      onJobCountChange(totalJobs);
    }

    // Build discrete list of active floating labels + agent & visitor chat bubbles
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
    for (const visitor of world.visitors) {
      if (visitor.chatBubble) {
        const id = `vis_${visitor.profile.id}`;
        items.push({ id, text: visitor.chatBubble, tone: 'BUBBLE' });
        positions.set(id, { x: visitor.x, y: 1.72, z: visitor.z });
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

  const lightCfg = LIGHTING_PRESETS[lightingPreset];
  const { roomZones } = world.layout;
  const roomCeilingCenters = useMemo(
    () =>
      Object.entries(roomZones).map(([id, zone]) => ({
        id,
        cx: (zone.minX + zone.maxX) / 2,
        cz: (zone.minZ + zone.maxZ) / 2,
      })),
    [roomZones]
  );

  return (
    <>
      <ambientLight intensity={lightCfg.ambientIntensity} color={lightCfg.ambientColor} />
      <hemisphereLight args={[lightCfg.hemiSky, lightCfg.hemiGround, lightCfg.hemiIntensity]} />
      <directionalLight
        position={[6, 22, 15]}
        intensity={lightCfg.keyIntensity}
        color={lightCfg.keyColor}
      />
      <directionalLight
        position={[-14, 10, 4]}
        intensity={lightCfg.rimIntensity}
        color={lightCfg.rimColor}
      />

      {lightCfg.indoorCeilingIntensity > 0 && (
        <>
          {roomCeilingCenters.map((room) => (
            <pointLight
              key={`ceil_${room.id}`}
              position={[room.cx, 2.65, room.cz]}
              color={lightCfg.indoorCeilingColor}
              intensity={lightCfg.indoorCeilingIntensity}
              distance={12}
              decay={1.35}
            />
          ))}
          <pointLight
            position={[0, 2.8, 0]}
            color={lightCfg.indoorCeilingColor}
            intensity={lightCfg.indoorCorridorIntensity}
            distance={13}
            decay={1.35}
          />
        </>
      )}

      <IsometricCameraRig targetRef={cameraTargetRef} />
      <OfficeRoomsMesh
        world={world}
        layout={world.layout}
        lightingPreset={lightingPreset}
      />

      {world.agents.map((agent) => (
        <ChibiCharacterMesh
          key={agent.profile.id}
          agent={agent}
          uniformExec={uniformExec}
          customAccessory={customAccessoryMap[agent.profile.id] ?? null}
          selected={selectedStaffId === agent.profile.id}
          onSelect={onSelectStaff}
        />
      ))}

      {visitorsSnapshot.map((visitor) => (
        <ChibiCharacterMesh
          key={visitor.profile.id}
          agent={visitor}
          uniformExec={false}
        />
      ))}

      <SparkleBurstsMesh bursts={burstsSnapshot} />
    </>
  );
}

export function Office3DStage({ visible, paused }: Office3DStageProps) {
  const totalSummary = useAppStore((s) => s.totalSummary);
  const companyState = useAppStore((s) => s.companyState);
  const officeModifiers = useAppStore((s) => s.officeModifiers);
  const savingGoals = useAppStore((s) => s.savingGoals);
  const staffStats = useAppStore((s) => s.staffStats);
  const shopItems = useAppStore((s) => s.shopItems);
  const cfoInsight = useAppStore((s) => s.cfoInsight);
  const currentMonthReport = useAppStore((s) => s.currentMonthReport);
  const debtSummary = useAppStore((s) => s.debtSummary);
  const claimableQuestCount = useAppStore((s) => s.claimableQuestCount);
  const claimableAchievementCount = useAppStore((s) => s.claimableAchievementCount);
  const openQuestsTab = useAppStore((s) => s.openQuestsTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const setShopSubTab = useAppStore((s) => s.setShopSubTab);
  const setStaffAccessory = useAppStore((s) => s.setStaffAccessory);
  const triggerDailyHuddle = useAppStore((s) => s.triggerDailyHuddle);
  const photoMode = useAppStore((s) => s.photoMode);
  const setPhotoMode = useAppStore((s) => s.setPhotoMode);
  const simSpeed = useAppStore((s) => s.simSpeed);
  const setSimSpeed = useAppStore((s) => s.setSimSpeed);
  const batterySaver = useAppStore((s) => s.settings.batterySaver);
  const hideBalance = useAppStore((s) => s.settings.hideBalance);
  const lightingMode = useAppStore((s) => s.settings.lightingMode);
  const cycleLightingMode = useAppStore((s) => s.cycleLightingMode);
  const subscribeSimulationJobs = useAppStore((s) => s.subscribeSimulationJobs);

  const [huddleToast, setHuddleToast] = useState<string | null>(null);
  const huddleToastTimerRef = useRef<number | null>(null);

  const companyLevel = companyState?.level ?? 1;
  const initialTier = resolveOfficeTier(companyLevel, officeModifiers.effectiveMaxStaff);

  const worldRef = useRef<OfficeSimulationWorld | null>(null);
  if (!worldRef.current) {
    worldRef.current = new OfficeSimulationWorld(officeModifiers.effectiveMaxStaff, companyLevel);
  }
  const world = worldRef.current;

  const initialPreset = getCameraPresetForTier(initialTier);
  const cameraTargetRef = useRef<CameraTargetState>({
    x: 0,
    z: 0.4,
    zoom: initialPreset.zoom,
  });
  const prevTierRef = useRef<OfficeExpansionTier>(world.layout.tier);
  const prevCompletedGoalsRef = useRef<Set<string> | null>(null);
  const [, setWorldRevision] = useState(0);
  const overlayElRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [overlayItems, setOverlayItems] = useState<OverlayBadge[]>([]);
  const [jobCount, setJobCount] = useState(0);
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);

  // Pointer gesture tracking (1-finger pan + 2-finger pinch zoom)
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);
  const pointerTravelRef = useRef(0);

  const effectiveLighting = resolveEffectiveLighting(lightingMode);
  const lightCfg = LIGHTING_PRESETS[effectiveLighting];

  const customAccessoryMap = useMemo(() => {
    const map: Record<string, StaffAccessory | null> = {};
    for (const s of staffStats) {
      map[s.staffId] = s.customAccessory;
    }
    return map;
  }, [staffStats]);

  const selectedStaff = useMemo(
    () => (selectedStaffId ? staffStats.find((s) => s.staffId === selectedStaffId) ?? null : null),
    [selectedStaffId, staffStats]
  );

  const vipUnlocked = useMemo(
    () => shopItems.some((i) => i.id === 'item_vip_accessories' && i.owned),
    [shopItems]
  );

  useEffect(() => {
    world.setBalances(totalSummary.cashBalance, totalSummary.digitalBalance);
  }, [world, totalSummary.cashBalance, totalSummary.digitalBalance]);

  useEffect(() => {
    world.setSavingGoals(savingGoals);
    const completedIds = savingGoals.filter((g) => g.completed).map((g) => g.id);
    if (prevCompletedGoalsRef.current === null) {
      prevCompletedGoalsRef.current = new Set(completedIds);
      return;
    }
    const newlyCompleted = completedIds.some((id) => !prevCompletedGoalsRef.current!.has(id));
    prevCompletedGoalsRef.current = new Set(completedIds);
    if (newlyCompleted) {
      world.triggerGoalCelebration();
    }
  }, [world, savingGoals]);

  useEffect(() => {
    world.setCustomAccessories(customAccessoryMap);
  }, [world, customAccessoryMap]);

  useEffect(() => {
    world.setModifiers(
      officeModifiers.effectiveMaxStaff,
      officeModifiers.equipmentSpeedFactor,
      officeModifiers.equippedItemIds,
      companyLevel
    );
    if (world.layout.tier !== prevTierRef.current) {
      prevTierRef.current = world.layout.tier;
      cameraTargetRef.current.zoom = getCameraPresetForTier(world.layout.tier).zoom;
    }
    setWorldRevision((v) => v + 1);
  }, [world, officeModifiers, companyLevel]);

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
    if (pointersRef.current.size === 1) {
      pointerTravelRef.current = 0;
    }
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
      pointerTravelRef.current += Math.hypot(dx, dy);
      const panBounds = getCameraPresetForTier(world.layout.tier);
      const panScale = 0.72 / Math.max(14, cameraTargetRef.current.zoom);
      const nextX = cameraTargetRef.current.x - (dx + dy) * panScale;
      const nextZ = cameraTargetRef.current.z + (dx - dy) * panScale;
      cameraTargetRef.current.x = Math.min(panBounds.panMaxX, Math.max(-panBounds.panMaxX, nextX));
      cameraTargetRef.current.z = Math.min(panBounds.panMaxZ, Math.max(-panBounds.panMaxZ, nextZ));
    } else if (pointersRef.current.size === 2 && pinchDistRef.current !== null) {
      pointerTravelRef.current += 20;
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const delta = dist - pinchDistRef.current;
      pinchDistRef.current = dist;
      cameraTargetRef.current.zoom = Math.min(
        56,
        Math.max(14, cameraTargetRef.current.zoom + delta * 0.08)
      );
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchDistRef.current = null;
    }
  };

  const handleSelectStaff = (staffId: string) => {
    if (pointerTravelRef.current > 10) return;
    setSelectedStaffId((prev) => (prev === staffId ? null : staffId));
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    cameraTargetRef.current.zoom = Math.min(
      56,
      Math.max(14, cameraTargetRef.current.zoom - e.deltaY * 0.025)
    );
  };

  const handleSkip = () => {
    world.skipAll();
    setJobCount(0);
  };

  const handleResetView = () => {
    cameraTargetRef.current = {
      x: 0,
      z: 0.4,
      zoom: getCameraPresetForTier(world.layout.tier).zoom,
    };
  };

  useEffect(() => {
    return () => {
      if (huddleToastTimerRef.current !== null) {
        window.clearTimeout(huddleToastTimerRef.current);
      }
    };
  }, []);

  const hasHuddledToday = companyState?.lastHuddleDate === getTodayIsoDate();

  const handleDailyHuddle = async () => {
    const quotes = buildSmartHuddleQuotes({
      cfoInsight,
      currentMonthReport,
      savingGoals,
      debtSummary,
      hideBalance,
    });
    world.triggerTeamHuddle(quotes);
    try {
      const outcome = await triggerDailyHuddle();
      const msg =
        outcome.awardedCoins > 0
          ? outcome.leveledUp
            ? `🎉 Họp nhanh: +${outcome.awardedXp} XP, +${outcome.awardedCoins} Xu • Lên Cấp ${outcome.newLevel}!`
            : `🎉 Họp giao ban: +${outcome.awardedXp} XP & +${outcome.awardedCoins} Xu!`
          : '📣 Toàn đội họp nhanh! (Đã nhận thưởng hôm nay)';
      setHuddleToast(msg);
      if (huddleToastTimerRef.current !== null) {
        window.clearTimeout(huddleToastTimerRef.current);
      }
      huddleToastTimerRef.current = window.setTimeout(() => {
        setHuddleToast(null);
      }, 2800);
    } catch {
      // ignore if store not initialized
    }
  };

  const stopTouch = (e: React.PointerEvent) => e.stopPropagation();

  const totalRewardBadges = claimableQuestCount + claimableAchievementCount;
  const lightingIcon =
    effectiveLighting === 'NIGHT' ? (
      <Moon className="h-3.5 w-3.5 text-indigo-600" />
    ) : effectiveLighting === 'SUNSET' ? (
      <Sunset className="h-3.5 w-3.5 text-orange-500" />
    ) : (
      <Sun className="h-3.5 w-3.5 text-amber-500" />
    );

  return (
    <section
      className={`relative flex-1 overflow-hidden bg-gradient-to-b ${lightCfg.stageBgClass} ${
        visible ? 'block' : 'hidden'
      }`}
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
          flat
          shadows={false}
          dpr={[1, 1.75]}
          camera={{ position: [14, 14, 14], zoom: 28, near: 0.1, far: 100 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'default' }}
          className="h-full w-full"
          onPointerMissed={() => {
            if (pointerTravelRef.current < 10) {
              setSelectedStaffId(null);
            }
          }}
        >
          <SceneController
            world={world}
            paused={paused}
            batterySaver={batterySaver}
            uniformExec={officeModifiers.equippedItemIds.includes('item_uniform_exec')}
            lightingPreset={effectiveLighting}
            selectedStaffId={selectedStaffId}
            customAccessoryMap={customAccessoryMap}
            onSelectStaff={handleSelectStaff}
            cameraTargetRef={cameraTargetRef}
            overlayElRefs={overlayElRefs}
            onOverlayListChange={setOverlayItems}
            onJobCountChange={setJobCount}
          />
        </Canvas>
      </WebGlErrorBoundary>

      {/* Projected 2D Crisp Floating Money & Chat Overlay */}
      {!photoMode && (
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
      )}

      {photoMode ? (
        <button
          type="button"
          onPointerDown={stopTouch}
          onClick={() => setPhotoMode(false)}
          aria-label="Thoát chế độ chụp ảnh"
          className="pointer-events-auto absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900/75 px-3 py-1.5 text-xs font-bold text-white shadow-md ring-1 ring-white/25 backdrop-blur-md active:scale-95"
        >
          <EyeOff className="h-3.5 w-3.5" />
          <span>Thoát chụp ảnh</span>
        </button>
      ) : (
        <>
          {/* Top-Left Company Status Pill */}
          <div
            onPointerDown={stopTouch}
            className="pointer-events-auto absolute left-3 top-1.5 inline-flex items-center gap-1.5 rounded-full border-b-2 border-blue-200 bg-white/95 px-3 py-1 text-[11px] font-bold text-slate-700 shadow-sm ring-1 ring-white backdrop-blur-sm"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            <span>{companyState?.levelTitle ?? 'Small Office'}</span>
            <span className="text-slate-300">•</span>
            <span className="text-blue-700">{officeModifiers.effectiveMaxStaff} NV</span>
          </div>

          {huddleToast && (
            <div className="pointer-events-none absolute left-1/2 top-12 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-emerald-600/95 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg ring-1 ring-emerald-300 backdrop-blur-sm">
              {huddleToast}
            </div>
          )}

          {/* Right-Side Simulation & Quest Controls (Touch-Isolated) */}
          <div
            onPointerDown={stopTouch}
            className="pointer-events-auto absolute right-3 top-1.5 flex flex-col items-end gap-1.5"
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void openQuestsTab()}
                aria-label="Mở nhiệm vụ"
                className="relative inline-flex items-center gap-1 rounded-full border-b-2 border-amber-200 bg-white/95 px-2.5 py-1 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-amber-100 active:scale-95"
              >
                <Gift className="h-3.5 w-3.5 text-amber-500" />
                <span>Nhiệm vụ</span>
                {totalRewardBadges > 0 && (
                  <span className="h-2 w-2 rounded-full bg-expense ring-2 ring-white" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setSimSpeed(simSpeed === '1x' ? '2x' : '1x')}
                className="inline-flex items-center gap-1 rounded-full border-b-2 border-blue-200 bg-white/95 px-2.5 py-1 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-blue-100 active:scale-95"
              >
                <FastForward className="h-3.5 w-3.5 text-transfer" />
                <span>{simSpeed}</span>
              </button>

              <button
                type="button"
                onClick={handleResetView}
                aria-label="Căn giữa văn phòng"
                className="inline-flex items-center justify-center rounded-full border-b-2 border-slate-200 bg-white/95 p-1.5 text-slate-600 shadow-sm ring-1 ring-slate-100 active:scale-95"
              >
                <Crosshair className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedStaffId(null);
                  setPhotoMode(true);
                }}
                aria-label="Chế độ chụp ảnh 3D"
                className="inline-flex items-center justify-center rounded-full border-b-2 border-slate-200 bg-white/95 p-1.5 text-slate-600 shadow-sm ring-1 ring-slate-100 active:scale-95"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleDailyHuddle()}
                aria-label="Họp giao ban hàng ngày"
                className="relative inline-flex items-center gap-1 rounded-full border-b-2 border-emerald-200 bg-white/95 px-2.5 py-1 text-[11px] font-bold text-emerald-700 shadow-sm ring-1 ring-emerald-100 active:scale-95"
              >
                <Users className="h-3.5 w-3.5 text-emerald-600" />
                <span>Họp nhanh</span>
                {!hasHuddledToday && (
                  <span className="h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void cycleLightingMode()}
                aria-label="Đổi ánh sáng ngày đêm"
                className="inline-flex items-center gap-1 rounded-full border-b-2 border-slate-200 bg-white/95 px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow-sm ring-1 ring-slate-100 active:scale-95"
              >
                {lightingIcon}
                <span>{LIGHTING_MODE_LABELS[lightingMode]}</span>
              </button>

              {jobCount > 0 && (
                <button
                  type="button"
                  onClick={handleSkip}
                  className="inline-flex items-center gap-1 rounded-full border-b-2 border-indigo-800 bg-indigo-600 px-3 py-1 text-xs font-bold text-white shadow-md active:scale-95"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  <span>Skip ({jobCount})</span>
                </button>
              )}
            </div>
          </div>

          {/* Staff Profile Popover on Chibi Tap */}
          {selectedStaff && (
            <StaffProfilePopover
              staff={selectedStaff}
              hideBalance={hideBalance}
              vipUnlocked={vipUnlocked}
              onSelectAccessory={setStaffAccessory}
              onOpenShop={() => {
                setShopSubTab('SHOP');
                setSelectedStaffId(null);
                void setActiveTab('SHOP');
              }}
              onClose={() => setSelectedStaffId(null)}
            />
          )}

          {/* Bottom Hint */}
          {!selectedStaff && (
            <div
              className={`pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-0.5 text-[10px] font-medium ring-1 backdrop-blur-sm ${
                lightCfg.isDarkTheme
                  ? 'bg-slate-900/75 text-slate-200 ring-slate-700/80'
                  : 'bg-white/80 text-slate-500 ring-slate-200/70'
              }`}
            >
              Chạm nhân viên để xem hồ sơ • Vuốt & chụm để điều khiển
            </div>
          )}
        </>
      )}
    </section>
  );
}
