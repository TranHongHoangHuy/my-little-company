import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  Component,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  EyeOff,
  Mic,
  Moon,
  Receipt,
  RotateCcw,
  Send,
  Sparkles,
  Sun,
  Sunset,
  Users,
} from 'lucide-react';
import * as THREE from 'three';
import { soundManager } from '../../audio/soundManager';
import { getTodayIsoDate } from '../../domain/formatters';
import {
  askStaffAssistantAi,
  buildInstantDismissalReply,
  classifyMessageRouting,
  getOrRollStaffMood,
  parseExpandedStaffCommand,
  shouldAllowPlayfulRefusal,
  type StaffChatTurn,
} from '../../domain/staffAssistantAiService';
import { suggestInvestigationRooms } from '../../domain/staffAssistantDataService';
import type { OfficeJobEvent, StaffAccessory, TransactionRecord } from '../../domain/types';
import { useI18n } from '../../i18n/useI18n';
import { resolveOfficeTier, type OfficeExpansionTier } from '../../simulation/officeLayout';
import {
  buildSmartHuddleQuotes,
  OfficeSimulationWorld,
  STAFF_ROSTER,
  type BossInquiryPhase,
  type VisitorAgent,
} from '../../simulation/officeWorld';
import { useAppStore } from '../../store/useAppStore';
import { captureVoiceText, languageToSpeechLocale } from '../../utils/nativeBridges';
import { getProviderApiKey, loadGeminiAiConfig } from '../../utils/receiptMedia';
import { appendStaffChatEntry } from '../../utils/staffChatHistory';
import { useKeyboardOpen } from '../../utils/useKeyboardOpen';
import { ReceiptLightboxModal } from '../receipt/ReceiptLightboxModal';
import { ChibiCharacterMesh } from './ChibiCharacterMesh';
import {
  IsometricCameraRig,
  startCameraGlide,
  type CameraTargetState,
} from './IsometricCameraRig';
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
  hudContainer?: HTMLElement | null;
  isKeyboardOpen?: boolean;
}

interface OverlayBadge {
  id: string;
  text: string;
  tone: 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'BUBBLE' | 'QUESTION_MARK' | 'DIALOGUE' | 'STATUS';
}

interface InquiryUiState {
  staffId: string;
  phase: BossInquiryPhase;
}

interface RecordedTxToast {
  txIds: string[];
  label: string;
}

export const HIDDEN_OVERLAY_TRANSFORM = 'translate3d(-9999px, -9999px, 0)';

export function formatOverlayTransform(x: number, y: number): string {
  return `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
}

export function bindOverlayElementRef(
  id: string,
  el: HTMLDivElement | null,
  elMap: Map<string, HTMLDivElement>,
  posMap: Map<string, { x: number; y: number }>
): void {
  if (!el) {
    elMap.delete(id);
    return;
  }
  elMap.set(id, el);
  const pos = posMap.get(id);
  if (pos) {
    el.style.transform = formatOverlayTransform(pos.x, pos.y);
    el.dataset.positioned = '1';
  } else {
    el.style.transform = HIDDEN_OVERLAY_TRANSFORM;
    el.dataset.positioned = '0';
  }
}

function getCameraPresetForTier(tier: OfficeExpansionTier): {
  zoom: number;
  panMaxX: number;
  panMaxZ: number;
} {
  if (tier === 3) return { zoom: 19.5, panMaxX: 11.5, panMaxZ: 11.5 };
  if (tier === 2) return { zoom: 22.5, panMaxX: 9.5, panMaxZ: 10.0 };
  return { zoom: 27, panMaxX: 7.5, panMaxZ: 8.0 };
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
  isKeyboardOpen: boolean;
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
  lastCameraInteractionMsRef: React.MutableRefObject<number>;
  cameraAnimUntilMsRef: React.MutableRefObject<number>;
  wakePacerRef: React.MutableRefObject<(() => void) | null>;
  overlayElRefs: React.MutableRefObject<Map<string, HTMLDivElement>>;
  overlayScreenPosRef: React.MutableRefObject<Map<string, { x: number; y: number }>>;
  onOverlayListChange: (items: OverlayBadge[]) => void;
  onInquiryUiChange: (state: InquiryUiState | null) => void;
}

function SceneController({
  world,
  paused,
  isKeyboardOpen,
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
  lastCameraInteractionMsRef,
  cameraAnimUntilMsRef,
  wakePacerRef,
  overlayElRefs,
  overlayScreenPosRef,
  onOverlayListChange,
  onInquiryUiChange,
}: SceneControllerProps) {
  const { camera, size, gl, scene, invalidate } = useThree();
  const [visitorsSnapshot, setVisitorsSnapshot] = useState<VisitorAgent[]>([]);
  const lastVisitorKeyRef = useRef('');
  const lastOverlayKeyRef = useRef('');
  const lastInquiryKeyRef = useRef('');
  const lastOverlayPosRef = useRef<Map<string, { x: number; y: number }>>(new Map());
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

  // Hybrid CPU-sleep render pacer:
  // - Pan/zoom/tap (<450ms): rAF capped at 55fps for buttery gesture feedback
  // - Active motion: setTimeout paced to 30-38fps (12fps while typing, 22fps low/battery)
  // - Idle / reading dialogue: setTimeout truly sleeps CPU (15fps, or 6fps while keyboard open)
  useEffect(() => {
    if (paused) {
      wakePacerRef.current = null;
      return;
    }
    let cancelled = false;
    let rafId = 0;
    let timerId = 0;
    let lastInvalidateMs = 0;

    const clearPending = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (timerId) {
        window.clearTimeout(timerId);
        timerId = 0;
      }
    };

    const scheduleNext = () => {
      if (cancelled) return;
      const now = performance.now();
      const interacting =
        now - lastCameraInteractionMsRef.current < 450 || now < cameraAnimUntilMsRef.current;
      if (interacting) {
        rafId = window.requestAnimationFrame(runFrame);
        return;
      }
      let delayMs: number;
      if (isKeyboardOpen) {
        delayMs = world.hasActiveMotion ? 85 : 165;
      } else if (world.hasActiveMotion) {
        const targetFps =
          qualitySpec.targetFps <= 24 || batterySaver
            ? 22
            : qualitySpec.id === 'HIGH'
              ? 38
              : 30;
        delayMs = Math.round(1000 / targetFps);
      } else {
        delayMs = qualitySpec.targetFps <= 24 || batterySaver ? 75 : 65;
      }
      timerId = window.setTimeout(() => {
        timerId = 0;
        if (!cancelled) {
          invalidate();
          scheduleNext();
        }
      }, delayMs);
    };

    const runFrame = (now: number) => {
      rafId = 0;
      if (cancelled) return;
      if (now - lastInvalidateMs >= 1000 / 55) {
        lastInvalidateMs = now;
        invalidate();
      }
      scheduleNext();
    };

    wakePacerRef.current = () => {
      clearPending();
      if (!cancelled) {
        lastInvalidateMs = performance.now();
        invalidate();
        scheduleNext();
      }
    };

    invalidate();
    scheduleNext();
    return () => {
      cancelled = true;
      wakePacerRef.current = null;
      clearPending();
    };
  }, [
    paused,
    isKeyboardOpen,
    batterySaver,
    qualitySpec.targetFps,
    qualitySpec.id,
    world,
    invalidate,
    lastCameraInteractionMsRef,
    cameraAnimUntilMsRef,
    wakePacerRef,
  ]);

  useEffect(() => {
    if (!paused) {
      invalidate();
    }
  }, [paused, lightingPreset, uniformExec, selectedStaffId, qualitySpec, invalidate]);

  useFrame((_, rawDt) => {
    if (paused) return;

    const safeDt = Math.min(0.08, Math.max(0.001, rawDt));
    world.step(safeDt);

    const visitorKey = world.visitors.map((v) => v.profile.id).join('|');
    if (visitorKey !== lastVisitorKeyRef.current) {
      lastVisitorKeyRef.current = visitorKey;
      setVisitorsSnapshot([...world.visitors]);
    }

    // Build discrete list of active floating labels + agent & visitor chat bubbles
    const items: OverlayBadge[] = [];
    const positions = new Map<string, { x: number; y: number; z: number; clamp?: boolean }>();

    for (const lbl of world.floatingLabels) {
      items.push({ id: lbl.id, text: lbl.text, tone: lbl.tone });
      positions.set(lbl.id, { x: lbl.x, y: lbl.y, z: lbl.z });
    }
    for (const agent of world.agents) {
      if (agent.dialogueOverlay) {
        const id = `dlg_${agent.profile.id}`;
        const tone = agent.dialogueOverlay.kind;
        items.push({ id, text: agent.dialogueOverlay.text, tone });
        positions.set(id, {
          x: agent.x,
          y: tone === 'DIALOGUE' ? 1.88 : 1.78,
          z: agent.z,
          clamp: tone === 'DIALOGUE',
        });
      } else if (agent.chatBubble) {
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

    const inquiry = world.getActiveBossInquiry();
    const inquiryKey = inquiry ? `${inquiry.staffId}:${inquiry.phase}` : '';
    if (inquiryKey !== lastInquiryKeyRef.current) {
      lastInquiryKeyRef.current = inquiryKey;
      onInquiryUiChange(inquiry);
    }

    // Project 3D world coords -> 2D screen positions BEFORE notifying React,
    // so newly mounted overlay nodes receive their exact screen coords on first paint.
    const prevPosMap = lastOverlayPosRef.current;
    const screenPosMap = overlayScreenPosRef.current;
    for (const oldKey of prevPosMap.keys()) {
      if (!positions.has(oldKey)) {
        prevPosMap.delete(oldKey);
      }
    }
    for (const oldKey of screenPosMap.keys()) {
      if (!positions.has(oldKey)) {
        screenPosMap.delete(oldKey);
      }
    }
    for (const [id, pos] of positions) {
      projVec.set(pos.x, pos.y, pos.z).project(camera);
      let sx = (projVec.x * 0.5 + 0.5) * size.width;
      let sy = (-projVec.y * 0.5 + 0.5) * size.height;
      if (pos.clamp) {
        const minX = Math.min(126, size.width * 0.4);
        const maxX = Math.max(minX, size.width - minX);
        sx = Math.min(maxX, Math.max(minX, sx));
        sy = Math.min(Math.max(120, size.height - 148), Math.max(120, sy));
      }
      screenPosMap.set(id, { x: sx, y: sy });

      const el = overlayElRefs.current.get(id);
      if (!el) continue;
      const needsInitialApply = el.dataset.positioned !== '1';
      const prev = prevPosMap.get(id);
      if (!needsInitialApply && prev && Math.abs(sx - prev.x) < 0.5 && Math.abs(sy - prev.y) < 0.5) {
        continue;
      }
      prevPosMap.set(id, { x: sx, y: sy });
      el.style.transform = formatOverlayTransform(sx, sy);
      el.dataset.positioned = '1';
    }

    const key = items.map((i) => `${i.id}:${i.tone}:${i.text}`).join('|');
    if (key !== lastOverlayKeyRef.current) {
      lastOverlayKeyRef.current = key;
      onOverlayListChange(items);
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

      {lightCfg.indoorCeilingIntensity > 0 &&
        (qualitySpec.id === 'HIGH' ? (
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
        ) : (
          <>
            <pointLight
              position={[0, 2.8, -2.5]}
              color={lightCfg.indoorCeilingColor}
              intensity={lightCfg.indoorCeilingIntensity * 1.18}
              distance={16}
              decay={1.25}
            />
            <pointLight
              position={[0, 2.8, 2.5]}
              color={lightCfg.indoorCeilingColor}
              intensity={lightCfg.indoorCeilingIntensity * 1.18}
              distance={16}
              decay={1.25}
            />
          </>
        ))}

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

export const Office3DStage = memo(function Office3DStage({
  visible,
  paused,
  hudContainer = null,
  isKeyboardOpen: parentKeyboardOpen = false,
}: Office3DStageProps) {
  const activeCompanyId = useAppStore((s) => s.activeCompanyId);
  const totalSummary = useAppStore((s) => s.totalSummary);
  const companyLevel = useAppStore((s) => s.companyState?.level ?? 1);
  const companyLevelTitle = useAppStore((s) => s.companyState?.levelTitle ?? 'Small Office');
  const companyCoins = useAppStore((s) => s.companyState?.coins ?? 0);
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
  const updateStaffProfile = useAppStore((s) => s.updateStaffProfile);
  const boostStaffMoodWithCoins = useAppStore((s) => s.boostStaffMoodWithCoins);
  const buildStaffAssistantSnapshot = useAppStore((s) => s.buildStaffAssistantSnapshot);
  const recordTransactionFromStaff = useAppStore((s) => s.recordTransactionFromStaff);
  const updateTransactionFromStaff = useAppStore((s) => s.updateTransactionFromStaff);
  const deleteTransactionFromStaff = useAppStore((s) => s.deleteTransactionFromStaff);
  const findReceiptsForAssistant = useAppStore((s) => s.findReceiptsForAssistant);
  const removeTransaction = useAppStore((s) => s.removeTransaction);
  const triggerDailyHuddle = useAppStore((s) => s.triggerDailyHuddle);
  const photoMode = useAppStore((s) => s.photoMode);
  const setPhotoMode = useAppStore((s) => s.setPhotoMode);
  const batterySaver = useAppStore((s) => s.settings.batterySaver);
  const graphicsQuality = useAppStore((s) => s.settings.graphicsQuality);
  const hideBalance = useAppStore((s) => s.settings.hideBalance);
  const lightingMode = useAppStore((s) => s.settings.lightingMode);
  const cycleLightingMode = useAppStore((s) => s.cycleLightingMode);
  const subscribeSimulationJobs = useAppStore((s) => s.subscribeSimulationJobs);
  const { t, language, localizeLevelTitle, formatMoney } = useI18n();
  const { isKeyboardOpen: localKeyboardOpen, keyboardOffsetPx } = useKeyboardOpen();
  const effectiveKeyboardOpen = parentKeyboardOpen || localKeyboardOpen;

  const [stageToast, setStageToast] = useState<string | null>(null);
  const stageToastTimerRef = useRef<number | null>(null);
  const [txToast, setTxToast] = useState<RecordedTxToast | null>(null);
  const txToastTimerRef = useRef<number | null>(null);
  const [inquiryUiState, setInquiryUiState] = useState<InquiryUiState | null>(null);
  const [followUpDraft, setFollowUpDraft] = useState('');
  const [followUpListening, setFollowUpListening] = useState(false);
  const [moodRev, setMoodRev] = useState(0);
  const [matchedReceiptTx, setMatchedReceiptTx] = useState<TransactionRecord | null>(null);
  const [viewingReceiptTx, setViewingReceiptTx] = useState<TransactionRecord | null>(null);
  const lastRecordedTxRef = useRef<TransactionRecord | null>(null);
  const chatHistoriesRef = useRef<Map<string, StaffChatTurn[]>>(new Map());
  const refusedLastTurnRef = useRef<Map<string, boolean>>(new Map());
  const activeInquirySeqRef = useRef(0);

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
  const lastCameraInteractionMsRef = useRef(0);
  const cameraAnimUntilMsRef = useRef(0);
  const wakePacerRef = useRef<(() => void) | null>(null);
  const prevTierRef = useRef<OfficeExpansionTier>(world.layout.tier);
  const prevCompletedGoalsRef = useRef<Set<string> | null>(null);
  const [, setWorldRevision] = useState(0);
  const overlayElRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const overlayScreenPosRef = useRef<Map<string, { x: number; y: number }>>(new Map());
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

  const selectedStaffMood = useMemo(
    () => (selectedStaffId ? getOrRollStaffMood(selectedStaffId) : 'NORMAL'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedStaffId, moodRev]
  );

  useEffect(() => {
    world.setBalances(totalSummary.cashBalance, totalSummary.digitalBalance);
  }, [world, totalSummary.cashBalance, totalSummary.digitalBalance]);

  useEffect(() => {
    prevCompletedGoalsRef.current = null;
    chatHistoriesRef.current.clear();
    refusedLastTurnRef.current.clear();
    activeInquirySeqRef.current += 1;
    const active = world.getActiveBossInquiry();
    if (active) {
      world.dismissAgentFromBoss(active.staffId);
    }
    setSelectedStaffId(null);
    setInquiryUiState(null);
    setFollowUpDraft('');
  }, [activeCompanyId, world]);

  useEffect(() => {
    world.onBossBubbleShown = () => {
      soundManager.playBubblePop();
    };
    return () => {
      world.onBossBubbleShown = null;
    };
  }, [world]);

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
      if (cameraTargetRef.current.glide) {
        cameraTargetRef.current.x = cameraTargetRef.current.renderX ?? cameraTargetRef.current.x;
        cameraTargetRef.current.z = cameraTargetRef.current.renderZ ?? cameraTargetRef.current.z;
        cameraTargetRef.current.glide = null;
        cameraAnimUntilMsRef.current = 0;
      }
      lastCameraInteractionMsRef.current = performance.now();
      wakePacerRef.current?.();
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
      if (cameraTargetRef.current.glide) {
        cameraTargetRef.current.x = cameraTargetRef.current.renderX ?? cameraTargetRef.current.x;
        cameraTargetRef.current.z = cameraTargetRef.current.renderZ ?? cameraTargetRef.current.z;
        cameraTargetRef.current.glide = null;
        cameraAnimUntilMsRef.current = 0;
      }
      lastCameraInteractionMsRef.current = performance.now();
      wakePacerRef.current?.();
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

  const focusCameraOnAgent = useCallback(
    (staffId: string, liftMode: 'none' | 'compact' | 'tall' = 'tall') => {
      const agent = world.agents.find((a) => a.profile.id === staffId);
      if (!agent) return;
      const panBounds = getCameraPresetForTier(world.layout.tier);
      const liftOffset = liftMode === 'tall' ? 1.55 : liftMode === 'compact' ? 0.95 : 0.45;
      const targetX = Math.min(
        panBounds.panMaxX,
        Math.max(-panBounds.panMaxX, agent.x + liftOffset)
      );
      const targetZ = Math.min(
        panBounds.panMaxZ,
        Math.max(-panBounds.panMaxZ, agent.z + liftOffset)
      );
      const now = performance.now();
      const durationMs = startCameraGlide(cameraTargetRef.current, targetX, targetZ, now);
      lastCameraInteractionMsRef.current = now;
      if (durationMs > 0) {
        cameraAnimUntilMsRef.current = Math.max(cameraAnimUntilMsRef.current, now + durationMs + 60);
      }
      wakePacerRef.current?.();
    },
    [world]
  );

  useEffect(() => {
    if (
      inquiryUiState &&
      (inquiryUiState.phase === 'REPORTING' || inquiryUiState.phase === 'FOLLOW_UP')
    ) {
      focusCameraOnAgent(inquiryUiState.staffId, 'tall');
    }
  }, [inquiryUiState, focusCameraOnAgent]);

  useEffect(() => {
    if (selectedStaffId && parentKeyboardOpen) {
      focusCameraOnAgent(selectedStaffId, 'tall');
    }
  }, [selectedStaffId, parentKeyboardOpen, focusCameraOnAgent]);

  const handleSelectStaff = useCallback(
    (staffId: string) => {
      if (pointerTravelRef.current > 10) return;
      const current = world.getActiveBossInquiry();
      if (current?.staffId === staffId && current.phase === 'SUMMONED') {
        world.dismissAgentFromBoss(staffId);
        setSelectedStaffId(null);
        return;
      }
      soundManager.playHeadBoop();
      world.summonAgentForBoss(staffId);
      focusCameraOnAgent(staffId, 'compact');
      setSelectedStaffId(staffId);
    },
    [world, focusCameraOnAgent]
  );

  const showTxUndoToast = useCallback((toast: RecordedTxToast) => {
    setTxToast(toast);
    if (txToastTimerRef.current !== null) {
      window.clearTimeout(txToastTimerRef.current);
    }
    txToastTimerRef.current = window.setTimeout(() => {
      setTxToast(null);
    }, 4500);
  }, []);

  const handleAskStaff = useCallback(
    async (staffId: string, rawQuestion: string) => {
      const question = rawQuestion.trim();
      if (!question) return;

      // Dismiss mobile keyboard & close popover so the user can watch the 3D errand run
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setSelectedStaffId(null);
      setFollowUpDraft('');

      const storeState = useAppStore.getState();
      const language = storeState.settings.language;
      const currency = storeState.settings.currency;
      const mood = getOrRollStaffMood(staffId);
      const profile = STAFF_ROSTER.find((p) => p.id === staffId);
      const statView = storeState.staffStats.find((s) => s.staffId === staffId);
      const staffName = statView?.name ?? profile?.name ?? staffId;
      const department = profile?.department ?? 'ACCOUNTING';

      const route = classifyMessageRouting(question);

      // Layer 1: instant local dismissal check (0ms, 0 API tokens, no running!)
      if (route === 'INSTANT_DISMISS') {
        const instant = buildInstantDismissalReply(staffId, mood, language);
        world.dismissAgentFromBoss(staffId, instant.bubbles[0]);
        refusedLastTurnRef.current.set(staffId, false);
        lastCameraInteractionMsRef.current = performance.now();
        wakePacerRef.current?.();
        return;
      }

      const seq = (activeInquirySeqRef.current += 1);
      lastCameraInteractionMsRef.current = performance.now();
      wakePacerRef.current?.();
      setMatchedReceiptTx(null);
      if (route === 'QUICK_CHAT') {
        world.startAgentThinkingInPlace(staffId);
      } else {
        const rooms = suggestInvestigationRooms(question);
        world.startAgentInvestigation(staffId, rooms);
      }

      const wasRefusedLastTurn = refusedLastTurnRef.current.get(staffId) ?? false;
      const refuseAllowed = shouldAllowPlayfulRefusal({
        staffId,
        mood,
        question,
        wasRefusedLastTurn,
      });

      try {
        const snapshot = await buildStaffAssistantSnapshot(
          question,
          route === 'QUICK_CHAT' ? { lightOnly: true } : undefined
        );
        if (activeInquirySeqRef.current !== seq) return;

        // Layer 1.5: Expanded local actions (transfer, edit last, delete last, receipt lookup)
        const expanded = parseExpandedStaffCommand(question, snapshot);
        if (expanded) {
          let bubbles: string[] = [];
          const pendingJobs: OfficeJobEvent[] = [];
          if (expanded.kind === 'TRANSFER' && expanded.transfer) {
            const { tx, job } = await recordTransactionFromStaff(expanded.transfer, staffId);
            lastRecordedTxRef.current = tx;
            pendingJobs.push(job);
            showTxUndoToast({
              txIds: [tx.id],
              label: t('staff.ask.txRecordedToast')
                .replace('{amount}', formatMoney(tx.amount, { hidden: false }))
                .replace('{category}', t('history.transferLabel')),
            });
            bubbles = [t('staff.action.transferDone', { amount: formatMoney(tx.amount, { hidden: false }) })];
          } else if (expanded.kind === 'EDIT_LAST' && expanded.editPatch?.amount) {
            const newest =
              lastRecordedTxRef.current ??
              storeState.historyGroups[0]?.items[0] ??
              null;
            if (newest) {
              const updated = await updateTransactionFromStaff(newest.id, {
                type: newest.type,
                amount: expanded.editPatch.amount,
                categoryId: newest.categoryId,
                accountId: newest.accountId,
                toAccountId: newest.toAccountId,
                txDate: newest.txDate,
                note: newest.note,
                tags: newest.tags,
                receiptUri: newest.receiptUri,
                receiptSource: newest.receiptSource,
              });
              lastRecordedTxRef.current = updated;
              bubbles = [t('staff.action.editDone', { amount: formatMoney(updated.amount, { hidden: false }) })];
            } else {
              bubbles = [t('staff.action.noRecentTx')];
            }
          } else if (expanded.kind === 'DELETE_LAST') {
            const newest =
              lastRecordedTxRef.current ??
              storeState.historyGroups[0]?.items[0] ??
              null;
            if (newest) {
              await deleteTransactionFromStaff(newest.id);
              lastRecordedTxRef.current = null;
              bubbles = [t('staff.action.deleteDone')];
            } else {
              bubbles = [t('staff.action.noRecentTx')];
            }
          } else if (expanded.kind === 'RECEIPT_SEARCH') {
            const matches = await findReceiptsForAssistant(expanded.receiptQuery ?? '', 3);
            if (matches.length > 0) {
              setMatchedReceiptTx(matches[0]);
              bubbles = [t('staff.action.receiptFound', { count: matches.length })];
            } else {
              bubbles = [t('staff.action.receiptNotFound')];
            }
          }
          if (bubbles.length > 0) {
            appendStaffChatEntry(storeState.activeCompanyId, staffId, {
              role: 'BOSS',
              text: question,
            });
            appendStaffChatEntry(storeState.activeCompanyId, staffId, {
              role: 'STAFF',
              text: bubbles.join(' '),
            });
            world.deliverAgentReport(staffId, {
              bubbles,
              followUp: t('staff.ask.followUpPlaceholder'),
              dismissAfter: false,
              refused: false,
              pendingJobs,
              immediate: route === 'QUICK_CHAT',
            });
            return;
          }
        }

        const aiConfig = loadGeminiAiConfig();
        const history = chatHistoriesRef.current.get(staffId) ?? [];

        const reply = await askStaffAssistantAi({
          config: aiConfig,
          staffId,
          staffName,
          department,
          mood,
          refuseAllowed,
          question,
          snapshot,
          history,
          currency,
          language,
        });

        // Guard against stale async completion if user switched company or tapped someone else
        if (activeInquirySeqRef.current !== seq) return;

        refusedLastTurnRef.current.set(staffId, reply.refused);
        appendStaffChatEntry(storeState.activeCompanyId, staffId, {
          role: 'BOSS',
          text: question,
        });
        appendStaffChatEntry(storeState.activeCompanyId, staffId, {
          role: 'STAFF',
          text: reply.bubbles.join(' '),
        });
        chatHistoriesRef.current.set(
          staffId,
          [
            ...history,
            { role: 'boss' as const, text: question },
            { role: 'staff' as const, text: reply.bubbles.join(' ') },
          ].slice(-8)
        );

        const pendingJobs: OfficeJobEvent[] = [];
        const createdTxIds: string[] = [];
        let lastSummary = '';

        for (const proposed of reply.transactionsToCreate) {
          try {
            const { tx, job } = await recordTransactionFromStaff(
              {
                type: proposed.type,
                amount: proposed.amount,
                categoryId: proposed.categoryId,
                accountId: proposed.accountId,
                toAccountId: proposed.toAccountId,
                txDate: proposed.txDate,
                note: proposed.note,
              },
              staffId
            );
            createdTxIds.push(tx.id);
            pendingJobs.push(job);
            lastSummary = t('staff.ask.txRecordedToast', {
              amount: formatMoney(tx.amount),
              category: tx.categoryName ?? (tx.type === 'TRANSFER' ? '⇄' : ''),
            });
          } catch {
            // Skip invalid item safely
          }
        }

        if (createdTxIds.length > 0 && lastSummary) {
          showTxUndoToast({
            txIds: createdTxIds,
            label:
              createdTxIds.length > 1
                ? `${lastSummary} (+${createdTxIds.length - 1})`
                : lastSummary,
          });
        }

        const immediate =
          route === 'QUICK_CHAT' ||
          reply.refused ||
          reply.intent === 'DISMISS' ||
          reply.intent === 'CHITCHAT';

        world.deliverAgentReport(staffId, {
          bubbles: reply.bubbles,
          followUp: reply.followUp,
          dismissAfter: reply.dismissAfter,
          refused: reply.refused,
          immediate,
          pendingJobs,
        });
      } catch {
        if (activeInquirySeqRef.current !== seq) return;
        world.deliverAgentReport(staffId, {
          bubbles: ['Ôi lỗi mạng xíu rồi sếp ơi, thử hỏi lại em nhé! 😅'],
          followUp: 'Sếp còn muốn em thử lại câu nào không ạ? 🙂',
          dismissAfter: false,
          refused: false,
        });
      }
    },
    [
      world,
      buildStaffAssistantSnapshot,
      recordTransactionFromStaff,
      updateTransactionFromStaff,
      deleteTransactionFromStaff,
      findReceiptsForAssistant,
      showTxUndoToast,
      t,
      formatMoney,
    ]
  );

  const handleDismissFollowUp = useCallback(() => {
    if (!inquiryUiState) return;
    const storeState = useAppStore.getState();
    const mood = getOrRollStaffMood(inquiryUiState.staffId);
    const instant = buildInstantDismissalReply(
      inquiryUiState.staffId,
      mood,
      storeState.settings.language
    );
    world.dismissAgentFromBoss(inquiryUiState.staffId, instant.bubbles[0]);
    setFollowUpDraft('');
  }, [inquiryUiState, world]);

  useEffect(() => {
    const onVoiceLog = () => {
      const storeState = useAppStore.getState();
      const targetStaff =
        storeState.staffStats.find((s) => s.staffId === 'staff_minh') ??
        storeState.staffStats[0];
      if (!targetStaff) return;
      void captureVoiceText({
        locale: languageToSpeechLocale(storeState.settings.language),
        prompt: t('voice.staffPrompt'),
      })
        .then((spoken) => {
          if (spoken.trim()) {
            void handleAskStaff(targetStaff.staffId, spoken.trim());
          }
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err ?? '');
          showStageToast(
            msg.includes('PERMISSION_DENIED') ? t('voice.permDenied') : t('voice.unavailable'),
            3000
          );
        });
    };
    window.addEventListener('mlc-voice-log-trigger', onVoiceLog);
    return () => {
      window.removeEventListener('mlc-voice-log-trigger', onVoiceLog);
    };
  }, [handleAskStaff, t]);

  const handleUndoRecordedTx = useCallback(async () => {
    if (!txToast) return;
    const ids = txToast.txIds;
    setTxToast(null);
    if (txToastTimerRef.current !== null) {
      window.clearTimeout(txToastTimerRef.current);
    }
    for (const id of ids) {
      try {
        await removeTransaction(id);
      } catch {
        // ignore if already removed
      }
    }
  }, [txToast, removeTransaction]);

  const handleContextLost = useCallback(() => {}, []);
  const handleContextRestored = useCallback(() => setContextRev((r) => r + 1), []);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    lastCameraInteractionMsRef.current = performance.now();
    wakePacerRef.current?.();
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
      if (txToastTimerRef.current !== null) {
        window.clearTimeout(txToastTimerRef.current);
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
          frameloop={visible && !paused ? 'demand' : 'never'}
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
              const active = world.getActiveBossInquiry();
              if (active && active.phase === 'SUMMONED') {
                world.dismissAgentFromBoss(active.staffId);
              }
              setSelectedStaffId(null);
            }
          }}
        >
          <SceneController
            world={world}
            paused={paused}
            isKeyboardOpen={effectiveKeyboardOpen || keyboardOffsetPx > 0}
            batterySaver={batterySaver}
            qualitySpec={qualitySpec}
            dynamicShadows={appliedShadowMode}
            uniformExec={officeModifiers.equippedItemIds.includes('item_uniform_exec')}
            lightingPreset={effectiveLighting}
            selectedStaffId={selectedStaffId ?? inquiryUiState?.staffId ?? null}
            customAccessoryMap={customAccessoryMap}
            onSelectStaff={handleSelectStaff}
            onContextLost={handleContextLost}
            onContextRestored={handleContextRestored}
            cameraTargetRef={cameraTargetRef}
            lastCameraInteractionMsRef={lastCameraInteractionMsRef}
            cameraAnimUntilMsRef={cameraAnimUntilMsRef}
            wakePacerRef={wakePacerRef}
            overlayElRefs={overlayElRefs}
            overlayScreenPosRef={overlayScreenPosRef}
            onOverlayListChange={setOverlayItems}
            onInquiryUiChange={setInquiryUiState}
          />
        </Canvas>
      </WebGlErrorBoundary>

      {/* Projected 2D Crisp Floating Money & Chat Overlay */}
      {visible && !photoMode && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {overlayItems.map((item) => {
            if (item.tone === 'QUESTION_MARK') {
              return (
                <div
                  key={item.id}
                  ref={(el) =>
                    bindOverlayElementRef(
                      item.id,
                      el,
                      overlayElRefs.current,
                      overlayScreenPosRef.current
                    )
                  }
                  style={{ transform: HIDDEN_OVERLAY_TRANSFORM }}
                  className="mlc-bubble-pop absolute left-0 top-0 whitespace-nowrap rounded-full bg-amber-400 px-2.5 py-0.5 text-xs font-black tracking-wider text-slate-900 shadow-lg ring-2 ring-white"
                >
                  {item.text}
                </div>
              );
            }

            if (item.tone === 'DIALOGUE') {
              return (
                <div
                  key={item.id}
                  ref={(el) =>
                    bindOverlayElementRef(
                      item.id,
                      el,
                      overlayElRefs.current,
                      overlayScreenPosRef.current
                    )
                  }
                  style={{ transform: HIDDEN_OVERLAY_TRANSFORM }}
                  className="absolute left-0 top-0 z-10"
                >
                  <div
                    key={item.text}
                    className="mlc-bubble-pop relative w-max max-w-[236px] whitespace-normal rounded-2xl bg-white/95 px-3 py-2 text-center text-xs font-bold leading-snug text-slate-900 shadow-xl ring-2 ring-indigo-200/90"
                  >
                    <span>{item.text}</span>
                    <span className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 rounded-br-sm border-b-2 border-r-2 border-indigo-200 bg-white" />
                  </div>
                </div>
              );
            }

            if (item.tone === 'STATUS') {
              return (
                <div
                  key={item.id}
                  ref={(el) =>
                    bindOverlayElementRef(
                      item.id,
                      el,
                      overlayElRefs.current,
                      overlayScreenPosRef.current
                    )
                  }
                  style={{ transform: HIDDEN_OVERLAY_TRANSFORM }}
                  className="absolute left-0 top-0 whitespace-nowrap rounded-full bg-indigo-600/95 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-md ring-1 ring-white/80"
                >
                  {item.text}
                </div>
              );
            }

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
                ref={(el) =>
                  bindOverlayElementRef(
                    item.id,
                    el,
                    overlayElRefs.current,
                    overlayScreenPosRef.current
                  )
                }
                style={{ transform: HIDDEN_OVERLAY_TRANSFORM }}
                className={`absolute left-0 top-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeStyle}`}
              >
                {item.text}
              </div>
            );
          })}
        </div>
      )}

      {visible &&
        (() => {
          const hudChrome = photoMode ? (
        <button
          type="button"
          onPointerDown={stopTouch}
          onClick={() => setPhotoMode(false)}
          aria-label={t('office.exitPhotoModeAria')}
          className="pointer-events-auto absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900/90 px-3 py-1.5 text-xs font-bold text-white shadow-md ring-1 ring-white/25 active:scale-95"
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
              className="pointer-events-auto inline-flex min-w-0 items-center gap-1 rounded-full border-b-2 border-blue-200 bg-white/95 px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow-sm ring-1 ring-white"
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

              <div className="inline-flex items-center divide-x divide-slate-200/80 rounded-full border-b-2 border-slate-200 bg-white/95 shadow-sm ring-1 ring-slate-100 dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900/95 dark:ring-slate-800">
                <button
                  type="button"
                  onClick={() => void handleCycleLighting()}
                  aria-label={t('office.lightingAria')}
                  className="relative inline-flex items-center justify-center px-2 py-1 text-slate-700 active:scale-95 dark:text-slate-200"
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
                    const active = world.getActiveBossInquiry();
                    if (active) world.dismissAgentFromBoss(active.staffId);
                    setSelectedStaffId(null);
                    setPhotoMode(true);
                  }}
                  aria-label={t('office.photoModeAria')}
                  className="inline-flex items-center justify-center px-2 py-1 text-slate-600 active:scale-95 dark:text-slate-200"
                >
                  <Camera className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {stageToast && (
            <div className="pointer-events-none absolute left-1/2 top-11 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-emerald-600/95 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg ring-1 ring-emerald-300">
              {stageToast}
            </div>
          )}

          {txToast && (
            <div
              onPointerDown={stopTouch}
              className="pointer-events-auto absolute left-1/2 top-11 z-30 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-slate-900/92 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg ring-1 ring-white/20"
            >
              <span>{txToast.label}</span>
              <button
                type="button"
                onClick={() => void handleUndoRecordedTx()}
                className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-bold text-amber-300 active:scale-95"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t('staff.ask.undo')}</span>
              </button>
            </div>
          )}

          {/* Staff Profile Popover on Chibi Tap */}
          {selectedStaff && (
            <StaffProfilePopover
              staff={selectedStaff}
              companyId={activeCompanyId}
              mood={selectedStaffMood}
              coins={companyCoins}
              hideBalance={hideBalance}
              vipUnlocked={vipUnlocked}
              hasAiKey={Boolean(getProviderApiKey(loadGeminiAiConfig()))}
              keyboardOpen={effectiveKeyboardOpen}
              bottomOffsetPx={keyboardOffsetPx > 0 ? keyboardOffsetPx + 8 : undefined}
              onAskStaff={(q) => void handleAskStaff(selectedStaff.staffId, q)}
              onOpenAiSettings={() => {
                const active = world.getActiveBossInquiry();
                if (active) world.dismissAgentFromBoss(active.staffId);
                setSelectedStaffId(null);
                void setActiveTab('SETTINGS');
              }}
              onSelectAccessory={setStaffAccessory}
              onUpdateProfile={updateStaffProfile}
              onBoostMood={async (sid) => {
                const ok = await boostStaffMoodWithCoins(sid, 15);
                if (ok) {
                  setMoodRev((r) => r + 1);
                  world.triggerGoalCelebration();
                }
                return ok;
              }}
              onOpenShop={() => {
                const active = world.getActiveBossInquiry();
                if (active) world.dismissAgentFromBoss(active.staffId);
                setShopSubTab('SHOP');
                setSelectedStaffId(null);
                void setActiveTab('SHOP');
              }}
              onClose={() => {
                const active = world.getActiveBossInquiry();
                if (active && active.phase === 'SUMMONED') {
                  world.dismissAgentFromBoss(active.staffId);
                }
                setSelectedStaffId(null);
              }}
            />
          )}

          {/* Matched Receipt Shortcut Pill from AI Search */}
          {matchedReceiptTx?.receiptUri && matchedReceiptTx.receiptSource && (
            <button
              type="button"
              onPointerDown={stopTouch}
              onClick={() => setViewingReceiptTx(matchedReceiptTx)}
              className="pointer-events-auto absolute bottom-20 left-1/2 z-30 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg ring-2 ring-white active:scale-95"
            >
              <Receipt className="h-3.5 w-3.5" />
              <span>{t('staff.action.openMatchedReceipt')}</span>
            </button>
          )}

          {viewingReceiptTx?.receiptUri && viewingReceiptTx.receiptSource && (
            <ReceiptLightboxModal
              uri={viewingReceiptTx.receiptUri}
              source={viewingReceiptTx.receiptSource}
              onClose={() => setViewingReceiptTx(null)}
            />
          )}

          {/* Compact Follow-Up Chat Bar while Staff waits for Boss reply */}
          {!selectedStaff && inquiryUiState?.phase === 'FOLLOW_UP' && (
            <div
              onPointerDown={stopTouch}
              data-testid="staff-followup-bar"
              style={
                keyboardOffsetPx > 0
                  ? { bottom: `${keyboardOffsetPx + 8}px` }
                  : effectiveKeyboardOpen
                    ? { bottom: 'calc(var(--mlc-ime-bottom, 0px) + 8px)' }
                    : undefined
              }
              className="pointer-events-auto absolute inset-x-3 bottom-4 z-20 rounded-2xl bg-white/95 p-2 shadow-xl ring-1 ring-indigo-200 dark:bg-slate-900/95 dark:ring-indigo-800"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAskStaff(inquiryUiState.staffId, followUpDraft);
                }}
                className="flex items-center gap-1.5"
              >
                <span className="shrink-0 rounded-xl bg-indigo-100 px-2 py-1 text-[10px] font-extrabold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                  {staffStats.find((s) => s.staffId === inquiryUiState.staffId)?.name ??
                    STAFF_ROSTER.find((p) => p.id === inquiryUiState.staffId)?.name ??
                    'AI'}
                </span>
                <input
                  type="text"
                  value={followUpDraft}
                  onChange={(e) => setFollowUpDraft(e.target.value)}
                  onFocus={() => world.setBossInputFocused(inquiryUiState.staffId, true)}
                  onBlur={() => world.setBossInputFocused(inquiryUiState.staffId, false)}
                  placeholder={t('staff.ask.followUpPlaceholder')}
                  className="min-w-0 flex-1 rounded-xl bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-400 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700"
                />
                <button
                  type="button"
                  disabled={followUpListening}
                  aria-label={t('voice.tapToSpeak')}
                  onClick={async () => {
                    setFollowUpListening(true);
                    try {
                      const spoken = await captureVoiceText({
                        locale: languageToSpeechLocale(language),
                        prompt: t('voice.staffPrompt'),
                      });
                      if (spoken) void handleAskStaff(inquiryUiState.staffId, spoken);
                    } catch (err) {
                      const msg = err instanceof Error ? err.message : String(err ?? '');
                      showStageToast(
                        msg.includes('PERMISSION_DENIED')
                          ? t('voice.permDenied')
                          : t('voice.unavailable'),
                        3000
                      );
                    } finally {
                      setFollowUpListening(false);
                    }
                  }}
                  className={`inline-flex shrink-0 items-center justify-center rounded-xl p-1.5 active:scale-95 ${
                    followUpListening
                      ? 'bg-rose-500 text-white'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  <Mic className="h-3.5 w-3.5" />
                </button>
                <button
                  type="submit"
                  disabled={!followUpDraft.trim()}
                  aria-label={t('staff.ask.send')}
                  className="inline-flex shrink-0 items-center justify-center rounded-xl bg-indigo-600 p-1.5 text-white active:scale-95 disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDismissFollowUp}
                  className="shrink-0 whitespace-nowrap rounded-xl bg-slate-100 px-2 py-1.5 text-[10px] font-bold text-slate-700 active:scale-95 dark:bg-slate-800 dark:text-slate-200"
                >
                  {t('staff.ask.dismissBtn')}
                </button>
              </form>
            </div>
          )}

          {/* Bottom Hint */}
          {!selectedStaff && inquiryUiState?.phase !== 'FOLLOW_UP' && (
            <div
              className={`pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-0.5 text-[10px] font-medium ring-1 ${
                lightCfg.isDarkTheme
                  ? 'bg-slate-900/90 text-slate-200 ring-slate-700/80'
                  : 'bg-white/95 text-slate-500 ring-slate-200/70'
              }`}
            >
              {t('office.bottomHint')}
            </div>
          )}
        </>
      );
          return hudContainer ? createPortal(hudChrome, hudContainer) : hudChrome;
        })()}
    </section>
  );
});
