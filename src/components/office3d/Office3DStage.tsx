import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  EyeOff,
  Moon,
  Sparkles,
  Sun,
  Sunset,
  Users,
} from 'lucide-react';
import * as THREE from 'three';
import { getTodayIsoDate } from '../../domain/formatters';
import type { StaffAccessory } from '../../domain/types';
import { useI18n } from '../../i18n/useI18n';
import { resolveOfficeTier, type OfficeExpansionTier } from '../../simulation/officeLayout';
import {
  buildSmartHuddleQuotes,
  OfficeSimulationWorld,
  type VisitorAgent,
} from '../../simulation/officeWorld';
import { useAppStore } from '../../store/useAppStore';
import { ChibiCharacterMesh } from './ChibiCharacterMesh';
import { IsometricCameraRig, type CameraTargetState } from './IsometricCameraRig';
import {
  getLightingModeLabel,
  GRAPHICS_QUALITY_PRESETS,
  LIGHTING_PRESETS,
  resolveEffectiveLighting,
  type EffectiveLightingPreset,
  type GraphicsQualitySpec,
} from './lightingPresets';
import { OfficeRoomsMesh } from './OfficeRoomsMesh';
import { createStudioEnvironment } from './proceduralEnvironment';
import { createSoftShadowTexture } from './proceduralTextures';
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

const MAX_SPARKLE_BURSTS = 4;
const SPARKLE_DOTS_PER_BURST = 8;

function SparkleBurstsMesh({ world }: { world: OfficeSimulationWorld }) {
  const groupRefs = useRef<Array<THREE.Group | null>>([]);
  const dotRefs = useRef<Array<THREE.Mesh | null>>([]);

  const dots = useMemo(
    () =>
      Array.from({ length: SPARKLE_DOTS_PER_BURST }).map((_, i) => {
        const angle = (i / SPARKLE_DOTS_PER_BURST) * Math.PI * 2;
        return { dx: Math.cos(angle), dz: Math.sin(angle), dy: 0.5 + (i % 3) * 0.35 };
      }),
    []
  );

  const sharedGeo = useMemo(() => new THREE.OctahedronGeometry(0.11, 0), []);
  const goldMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#FBBF24' }), []);
  const emeraldMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#34D399' }), []);

  useEffect(() => {
    return () => {
      sharedGeo.dispose();
      goldMat.dispose();
      emeraldMat.dispose();
    };
  }, [sharedGeo, goldMat, emeraldMat]);

  useFrame(() => {
    const bursts = world.sparkleBursts;
    for (let bIdx = 0; bIdx < MAX_SPARKLE_BURSTS; bIdx += 1) {
      const grp = groupRefs.current[bIdx];
      if (!grp) continue;
      const burst = bursts[bIdx];
      if (!burst) {
        grp.visible = false;
        continue;
      }
      grp.visible = true;
      const progress = Math.min(1, burst.age / burst.ttl);
      const radius = 0.25 + progress * 1.15;
      const scale = Math.max(0.05, 1 - progress);
      grp.position.set(burst.x, burst.y + progress * 0.7, burst.z);

      for (let dIdx = 0; dIdx < SPARKLE_DOTS_PER_BURST; dIdx += 1) {
        const mesh = dotRefs.current[bIdx * SPARKLE_DOTS_PER_BURST + dIdx];
        if (!mesh) continue;
        const d = dots[dIdx];
        mesh.position.set(d.dx * radius, d.dy * progress, d.dz * radius);
        mesh.scale.setScalar(scale);
      }
    }
  });

  return (
    <group>
      {Array.from({ length: MAX_SPARKLE_BURSTS }).map((_, bIdx) => (
        <group
          key={bIdx}
          visible={false}
          ref={(el) => {
            groupRefs.current[bIdx] = el;
          }}
        >
          {dots.map((__, dIdx) => (
            <mesh
              key={dIdx}
              geometry={sharedGeo}
              material={dIdx % 2 === 0 ? goldMat : emeraldMat}
              ref={(el) => {
                dotRefs.current[bIdx * SPARKLE_DOTS_PER_BURST + dIdx] = el;
              }}
            />
          ))}
        </group>
      ))}
    </group>
  );
}

function AmbientDustMotes({
  count,
  lightingPreset,
  halfWidth,
  halfDepth,
}: {
  count: number;
  lightingPreset: EffectiveLightingPreset;
  halfWidth: number;
  halfDepth: number;
}) {
  const pointsRef = useRef<THREE.Points>(null);

  const { positions, seeds } = useMemo(() => {
    const pos = new Float32Array(Math.max(1, count) * 3);
    const seedArr = new Float32Array(Math.max(1, count));
    for (let i = 0; i < count; i += 1) {
      const rx = ((i * 73 + 19) % 100) / 100 - 0.5;
      const ry = ((i * 41 + 7) % 100) / 100;
      const rz = ((i * 59 + 31) % 100) / 100 - 0.5;
      pos[i * 3] = rx * halfWidth * 1.7;
      pos[i * 3 + 1] = 0.6 + ry * 2.2;
      pos[i * 3 + 2] = rz * halfDepth * 1.7;
      seedArr[i] = i * 0.85;
    }
    return { positions: pos, seeds: seedArr };
  }, [count, halfWidth, halfDepth]);

  const clockRef = useRef(0);

  useFrame((_, rawDt) => {
    if (!pointsRef.current || count <= 0 || lightingPreset === 'NIGHT') return;
    clockRef.current += Math.min(0.05, Math.max(0.001, rawDt));
    const attr = pointsRef.current.geometry.getAttribute('position') as THREE.BufferAttribute;
    const t = clockRef.current;
    for (let i = 0; i < count; i += 1) {
      const s = seeds[i];
      attr.setY(i, 0.7 + ((Math.sin(t * 0.42 + s) * 0.5 + 0.5) * 2.1));
      attr.setX(i, positions[i * 3] + Math.sin(t * 0.3 + s) * 0.14);
    }
    attr.needsUpdate = true;
  });

  if (count <= 0 || lightingPreset === 'NIGHT') {
    return null;
  }

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={count}
          array={positions}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial
        color={lightingPreset === 'SUNSET' ? '#FED7AA' : '#FFFBEB'}
        size={0.08}
        transparent
        opacity={lightingPreset === 'SUNSET' ? 0.55 : 0.42}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
}

interface SceneControllerProps {
  world: OfficeSimulationWorld;
  paused: boolean;
  batterySaver: boolean;
  qualitySpec: GraphicsQualitySpec;
  dynamicShadows: boolean;
  uniformExec: boolean;
  lightingPreset: EffectiveLightingPreset;
  selectedStaffId: string | null;
  customAccessoryMap: Record<string, StaffAccessory | null>;
  onSelectStaff: (staffId: string) => void;
  onContextLost: () => void;
  onContextRestored: () => void;
  cameraTargetRef: React.MutableRefObject<CameraTargetState>;
  overlayElRefs: React.MutableRefObject<Map<string, HTMLDivElement>>;
  onOverlayListChange: (items: OverlayBadge[]) => void;
}

function SceneController({
  world,
  paused,
  batterySaver,
  qualitySpec,
  dynamicShadows,
  uniformExec,
  lightingPreset,
  selectedStaffId,
  customAccessoryMap,
  onSelectStaff,
  onContextLost,
  onContextRestored,
  cameraTargetRef,
  overlayElRefs,
  onOverlayListChange,
}: SceneControllerProps) {
  const { camera, size, gl, scene } = useThree();
  const [visitorsSnapshot, setVisitorsSnapshot] = useState<VisitorAgent[]>([]);
  const lastVisitorKeyRef = useRef('');
  const lastOverlayKeyRef = useRef('');
  const frameAccumRef = useRef(0);
  const projVec = useMemo(() => new THREE.Vector3(), []);

  const lightCfg = LIGHTING_PRESETS[lightingPreset];
  // Keep anisotropy constant so switching graphics presets never rebuilds all textures
  const effectiveAnisotropy = useMemo(() => {
    const hwMax = gl.capabilities?.getMaxAnisotropy?.() ?? 4;
    return Math.min(4, Math.max(1, hwMax));
  }, [gl]);

  const chibiSoftShadowTex = useMemo(() => createSoftShadowTexture(), []);

  useEffect(() => {
    return () => {
      chibiSoftShadowTex?.dispose();
    };
  }, [chibiSoftShadowTex]);

  useEffect(() => {
    const canvasEl = gl.domElement;
    if (!canvasEl) return;
    const handleLost = (e: Event) => {
      e.preventDefault();
      onContextLost();
    };
    const handleRestored = () => {
      onContextRestored();
    };
    canvasEl.addEventListener('webglcontextlost', handleLost);
    canvasEl.addEventListener('webglcontextrestored', handleRestored);
    return () => {
      canvasEl.removeEventListener('webglcontextlost', handleLost);
      canvasEl.removeEventListener('webglcontextrestored', handleRestored);
    };
  }, [gl, onContextLost, onContextRestored]);

  useEffect(() => {
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.toneMappingExposure = lightCfg.toneMappingExposure;
  }, [gl, lightCfg.toneMappingExposure]);

  useEffect(() => {
    if (!qualitySpec.enableEnvMap) {
      scene.environment = null;
      return;
    }
    const envRt = createStudioEnvironment(gl);
    if (!envRt) return;
    scene.environment = envRt.texture;
    return () => {
      if (scene.environment === envRt.texture) {
        scene.environment = null;
      }
      envRt.dispose();
    };
  }, [gl, scene, qualitySpec.enableEnvMap]);

  useEffect(() => {
    const sceneWithEnvIntensity = scene as THREE.Scene & { environmentIntensity?: number };
    if (typeof sceneWithEnvIntensity.environmentIntensity === 'number') {
      sceneWithEnvIntensity.environmentIntensity = qualitySpec.envIntensity;
    }
  }, [scene, qualitySpec.envIntensity]);

  useFrame((_, rawDt) => {
    if (paused) return;

    const safeDt = Math.min(0.05, Math.max(0, rawDt));
    const shouldThrottle = qualitySpec.targetFps <= 24 || batterySaver || world.isAllIdle;
    if (shouldThrottle) {
      frameAccumRef.current += safeDt;
      if (frameAccumRef.current < 1 / 24) return;
      const stepDt = frameAccumRef.current;
      frameAccumRef.current = 0;
      world.step(stepDt);
    } else {
      frameAccumRef.current = 0;
      world.step(safeDt);
    }

    const visitorKey = world.visitors.map((v) => v.profile.id).join('|');
    if (visitorKey !== lastVisitorKeyRef.current) {
      lastVisitorKeyRef.current = visitorKey;
      setVisitorsSnapshot([...world.visitors]);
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

  const { roomZones, halfWidth, halfDepth } = world.layout;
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
        castShadow={dynamicShadows}
        shadow-mapSize-width={qualitySpec.shadowMapSize}
        shadow-mapSize-height={qualitySpec.shadowMapSize}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-camera-near={1}
        shadow-camera-far={45}
        shadow-bias={-0.0006}
        shadow-normalBias={0.03}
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
        enableDynamicShadows={dynamicShadows}
        enableContactAo={qualitySpec.enableContactAo}
        maxAnisotropy={effectiveAnisotropy}
      />

      {world.agents.map((agent) => (
        <ChibiCharacterMesh
          key={agent.profile.id}
          agent={agent}
          uniformExec={uniformExec}
          customAccessory={customAccessoryMap[agent.profile.id] ?? null}
          selected={selectedStaffId === agent.profile.id}
          softShadowTex={chibiSoftShadowTex}
          castShadow={dynamicShadows}
          onSelect={onSelectStaff}
        />
      ))}

      {visitorsSnapshot.map((visitor) => (
        <ChibiCharacterMesh
          key={visitor.profile.id}
          agent={visitor}
          uniformExec={false}
          softShadowTex={chibiSoftShadowTex}
          castShadow={dynamicShadows}
        />
      ))}

      <AmbientDustMotes
        count={qualitySpec.dustMoteCount}
        lightingPreset={lightingPreset}
        halfWidth={halfWidth}
        halfDepth={halfDepth}
      />

      <SparkleBurstsMesh world={world} />
    </>
  );
}

export function Office3DStage({ visible, paused }: Office3DStageProps) {
  const activeCompanyId = useAppStore((s) => s.activeCompanyId);
  const totalSummary = useAppStore((s) => s.totalSummary);
  const companyLevel = useAppStore((s) => s.companyState?.level ?? 1);
  const companyLevelTitle = useAppStore((s) => s.companyState?.levelTitle ?? 'Small Office');
  const lastHuddleDate = useAppStore((s) => s.companyState?.lastHuddleDate ?? null);
  const officeModifiers = useAppStore((s) => s.officeModifiers);
  const savingGoals = useAppStore((s) => s.savingGoals);
  const staffStats = useAppStore((s) => s.staffStats);
  const vipUnlocked = useAppStore((s) =>
    s.shopItems.some((i) => i.id === 'item_vip_accessories' && i.owned)
  );
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const setShopSubTab = useAppStore((s) => s.setShopSubTab);
  const setStaffAccessory = useAppStore((s) => s.setStaffAccessory);
  const triggerDailyHuddle = useAppStore((s) => s.triggerDailyHuddle);
  const photoMode = useAppStore((s) => s.photoMode);
  const setPhotoMode = useAppStore((s) => s.setPhotoMode);
  const batterySaver = useAppStore((s) => s.settings.batterySaver);
  const graphicsQuality = useAppStore((s) => s.settings.graphicsQuality);
  const hideBalance = useAppStore((s) => s.settings.hideBalance);
  const lightingMode = useAppStore((s) => s.settings.lightingMode);
  const cycleLightingMode = useAppStore((s) => s.cycleLightingMode);
  const subscribeSimulationJobs = useAppStore((s) => s.subscribeSimulationJobs);
  const { t, localizeLevelTitle } = useI18n();

  const [stageToast, setStageToast] = useState<string | null>(null);
  const stageToastTimerRef = useRef<number | null>(null);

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
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);

  // Pointer gesture tracking (1-finger pan + 2-finger pinch zoom)
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);
  const pointerTravelRef = useRef(0);

  const effectiveLighting = resolveEffectiveLighting(lightingMode);
  const lightCfg = LIGHTING_PRESETS[effectiveLighting];
  const qualitySpec = GRAPHICS_QUALITY_PRESETS[graphicsQuality];

  // Defer Canvas shadow-pipeline remount until the 3D viewport is visible to avoid Android 0x0 WebGL hangs
  const [appliedShadowMode, setAppliedShadowMode] = useState(qualitySpec.enableDynamicShadows);
  const [contextRev, setContextRev] = useState(0);

  useEffect(() => {
    if (visible && appliedShadowMode !== qualitySpec.enableDynamicShadows) {
      setAppliedShadowMode(qualitySpec.enableDynamicShadows);
    }
  }, [visible, appliedShadowMode, qualitySpec.enableDynamicShadows]);

  const accessorySignature = staffStats
    .map((s) => `${s.staffId}:${s.customAccessory ?? ''}`)
    .join('|');

  const customAccessoryMap = useMemo(() => {
    const map: Record<string, StaffAccessory | null> = {};
    for (const s of staffStats) {
      map[s.staffId] = s.customAccessory;
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessorySignature]);

  const selectedStaff = useMemo(
    () => (selectedStaffId ? staffStats.find((s) => s.staffId === selectedStaffId) ?? null : null),
    [selectedStaffId, staffStats]
  );

  useEffect(() => {
    world.setBalances(totalSummary.cashBalance, totalSummary.digitalBalance);
  }, [world, totalSummary.cashBalance, totalSummary.digitalBalance]);

  useEffect(() => {
    prevCompletedGoalsRef.current = null;
  }, [activeCompanyId, world]);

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

  const modifierSignature = `${companyLevel}|${officeModifiers.effectiveMaxStaff}|${officeModifiers.equipmentSpeedFactor}|${officeModifiers.equippedItemIds.join(',')}`;
  const lastModifierSigRef = useRef<string>('');

  useEffect(() => {
    if (lastModifierSigRef.current === modifierSignature) return;
    lastModifierSigRef.current = modifierSignature;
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
  }, [world, modifierSignature, officeModifiers, companyLevel]);

  useEffect(() => {
    return subscribeSimulationJobs((job) => {
      world.enqueueJob(job);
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

  const handleSelectStaff = useCallback((staffId: string) => {
    if (pointerTravelRef.current > 10) return;
    setSelectedStaffId((prev) => (prev === staffId ? null : staffId));
  }, []);

  const handleContextLost = useCallback(() => {}, []);
  const handleContextRestored = useCallback(() => setContextRev((r) => r + 1), []);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    cameraTargetRef.current.zoom = Math.min(
      56,
      Math.max(14, cameraTargetRef.current.zoom - e.deltaY * 0.025)
    );
  };

  useEffect(() => {
    return () => {
      if (stageToastTimerRef.current !== null) {
        window.clearTimeout(stageToastTimerRef.current);
      }
    };
  }, []);

  const showStageToast = (msg: string, durationMs: number) => {
    setStageToast(msg);
    if (stageToastTimerRef.current !== null) {
      window.clearTimeout(stageToastTimerRef.current);
    }
    stageToastTimerRef.current = window.setTimeout(() => {
      setStageToast(null);
    }, durationMs);
  };

  const hasHuddledToday = lastHuddleDate === getTodayIsoDate();

  const handleDailyHuddle = async () => {
    const storeState = useAppStore.getState();
    const quotes = buildSmartHuddleQuotes({
      cfoInsight: storeState.cfoInsight,
      currentMonthReport: storeState.currentMonthReport,
      savingGoals: storeState.savingGoals,
      debtSummary: storeState.debtSummary,
      hideBalance: storeState.settings.hideBalance,
    });
    world.triggerTeamHuddle(quotes);
    try {
      const outcome = await triggerDailyHuddle();
      const msg =
        outcome.awardedCoins > 0
          ? outcome.leveledUp
            ? `${t('office.huddleToast', { xp: outcome.awardedXp, coins: outcome.awardedCoins })} • ${t('hud.levelShort', { level: outcome.newLevel })}!`
            : t('office.huddleToast', { xp: outcome.awardedXp, coins: outcome.awardedCoins })
          : t('office.huddleAlreadyToast');
      showStageToast(msg, 2800);
    } catch {
      // ignore if store not initialized
    }
  };

  const handleCycleLighting = async () => {
    try {
      const nextMode = await cycleLightingMode();
      showStageToast(t('office.lightingToast', { mode: getLightingModeLabel(nextMode) }), 1500);
    } catch {
      // ignore if store not initialized
    }
  };

  const stopTouch = (e: React.PointerEvent) => e.stopPropagation();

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
      aria-hidden={!visible}
      data-testid="office-3d-stage"
      className={`absolute inset-0 overflow-hidden bg-gradient-to-b ${lightCfg.stageBgClass} ${
        visible ? 'visible z-10 pointer-events-auto' : 'invisible z-0 pointer-events-none'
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
              <p className="text-sm font-bold text-slate-900">{t('office.webglFallbackTitle')}</p>
              <p className="mt-1 text-xs text-slate-500">
                {t('office.webglFallbackDesc')}
              </p>
            </div>
          </div>
        }
      >
        <Canvas
          key={`office-canvas-${appliedShadowMode ? 'shadow' : 'noshadow'}-${contextRev}`}
          frameloop={visible && !paused ? 'always' : 'never'}
          orthographic
          shadows={appliedShadowMode}
          dpr={qualitySpec.dpr}
          camera={{ position: [14, 14, 14], zoom: 28, near: 0.1, far: 100 }}
          gl={{
            antialias: true,
            alpha: true,
            powerPreference: 'default',
            toneMapping: THREE.NeutralToneMapping,
            toneMappingExposure: lightCfg.toneMappingExposure,
          }}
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
            qualitySpec={qualitySpec}
            dynamicShadows={appliedShadowMode}
            uniformExec={officeModifiers.equippedItemIds.includes('item_uniform_exec')}
            lightingPreset={effectiveLighting}
            selectedStaffId={selectedStaffId}
            customAccessoryMap={customAccessoryMap}
            onSelectStaff={handleSelectStaff}
            onContextLost={handleContextLost}
            onContextRestored={handleContextRestored}
            cameraTargetRef={cameraTargetRef}
            overlayElRefs={overlayElRefs}
            onOverlayListChange={setOverlayItems}
          />
        </Canvas>
      </WebGlErrorBoundary>

      {/* Projected 2D Crisp Floating Money & Chat Overlay */}
      {visible && !photoMode && (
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

      {visible && (photoMode ? (
        <button
          type="button"
          onPointerDown={stopTouch}
          onClick={() => setPhotoMode(false)}
          aria-label={t('office.exitPhotoModeAria')}
          className="pointer-events-auto absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900/75 px-3 py-1.5 text-xs font-bold text-white shadow-md ring-1 ring-white/25 backdrop-blur-md active:scale-95"
        >
          <EyeOff className="h-3.5 w-3.5" />
          <span>{t('office.exitPhotoMode')}</span>
        </button>
      ) : (
        <>
          {/* Single Non-Overlapping Top Bar (Company Status Left + Huddle & View Controls Right) */}
          <div className="pointer-events-none absolute inset-x-3 top-1.5 flex items-center justify-between gap-2">
            <div
              onPointerDown={stopTouch}
              className="pointer-events-auto inline-flex min-w-0 items-center gap-1 rounded-full border-b-2 border-blue-200 bg-white/95 px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow-sm ring-1 ring-white backdrop-blur-sm"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span className="truncate">
                {localizeLevelTitle(companyLevel, companyLevelTitle)}
              </span>
              <span className="shrink-0 text-slate-300">•</span>
              <span className="shrink-0 whitespace-nowrap text-blue-700">
                {t('office.staffCount', { count: officeModifiers.effectiveMaxStaff })}
              </span>
            </div>

            <div onPointerDown={stopTouch} className="pointer-events-auto flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleDailyHuddle()}
                aria-label={t('office.huddleAria')}
                className="relative inline-flex items-center gap-1 whitespace-nowrap rounded-full border-b-2 border-emerald-200 bg-white/95 px-2.5 py-1 text-[11px] font-bold text-emerald-700 shadow-sm ring-1 ring-emerald-100 active:scale-95"
              >
                <Users className="h-3.5 w-3.5 text-emerald-600" />
                <span>{t('office.huddleBtn')}</span>
                {!hasHuddledToday && (
                  <span className="h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white" />
                )}
              </button>

              <div className="inline-flex items-center divide-x divide-slate-200/80 rounded-full border-b-2 border-slate-200 bg-white/95 shadow-sm ring-1 ring-slate-100 backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => void handleCycleLighting()}
                  aria-label={t('office.lightingAria')}
                  className="relative inline-flex items-center justify-center px-2 py-1 text-slate-700 active:scale-95"
                >
                  {lightingIcon}
                  {lightingMode === 'AUTO' && (
                    <span className="ml-0.5 text-[9px] font-extrabold leading-none text-slate-500">
                      A
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedStaffId(null);
                    setPhotoMode(true);
                  }}
                  aria-label={t('office.photoModeAria')}
                  className="inline-flex items-center justify-center px-2 py-1 text-slate-600 active:scale-95"
                >
                  <Camera className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {stageToast && (
            <div className="pointer-events-none absolute left-1/2 top-11 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-emerald-600/95 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg ring-1 ring-emerald-300 backdrop-blur-sm">
              {stageToast}
            </div>
          )}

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
              {t('office.bottomHint')}
            </div>
          )}
        </>
      ))}
    </section>
  );
}
