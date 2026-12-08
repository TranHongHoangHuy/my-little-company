import { useFrame } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { OfficeTierLayout } from '../../simulation/officeLayout';
import {
  computeTreasuryLedLevel,
  computeVaultStackCount,
  type OfficeSimulationWorld,
} from '../../simulation/officeWorld';
import {
  LIGHTING_PRESETS,
  type EffectiveLightingPreset,
} from './lightingPresets';
import {
  buildOfficeVisualTextures,
  disposeOfficeVisualTextures,
} from './proceduralTextures';

interface OfficeRoomsMeshProps {
  world: OfficeSimulationWorld;
  layout?: OfficeTierLayout;
  lightingPreset?: EffectiveLightingPreset;
  enableDynamicShadows?: boolean;
  enableContactAo?: boolean;
  maxAnisotropy?: number;
}

const WALL_HEIGHT = 1.08;
const WALL_THICKNESS = 0.16;

const CASH_SLOTS: ReadonlyArray<{ x: number; y: number; z: number }> = (() => {
  const slots: Array<{ x: number; y: number; z: number }> = [];
  const ys = [0.46, 0.92, 1.38];
  const zs = [-0.65, -0.22, 0.22, 0.65];
  const xs = [-0.2, 0.2];
  for (const y of ys) {
    for (const z of zs) {
      for (const x of xs) {
        slots.push({ x, y, z });
      }
    }
  }
  return slots;
})();

export const OfficeRoomsMesh = memo(function OfficeRoomsMesh({
  world,
  layout,
  lightingPreset = 'DAY',
  enableDynamicShadows = false,
  enableContactAo = true,
  maxAnisotropy = 4,
}: OfficeRoomsMeshProps) {
  const activeLayout = layout ?? world.layout;
  const fullWidth = activeLayout.halfWidth * 2;
  const fullDepth = activeLayout.halfDepth * 2;
  const lightCfg = LIGHTING_PRESETS[lightingPreset];

  const vaultShelfRef = useRef<THREE.Group>(null);
  const safeBodyMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const safeDoorMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const cashSlotRefs = useRef<Array<THREE.Group | null>>([]);
  const ledMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const queueDocRefs = useRef<Array<THREE.Mesh | null>>([]);
  const upgradeRefs = useRef<Record<string, THREE.Group | null>>({});
  const lampRefs = useRef<Array<THREE.Group | null>>([]);
  const headrestRefs = useRef<Array<THREE.Group | null>>([]);
  const goalBarRefs = useRef<Array<THREE.Mesh | null>>([]);
  const goalCrownRef = useRef<THREE.Group>(null);
  const koiSwimRef = useRef<THREE.Group>(null);
  const animClockRef = useRef(0);

  const floorTextures = useMemo(
    () => buildOfficeVisualTextures(maxAnisotropy),
    [maxAnisotropy]
  );

  useEffect(() => {
    return () => {
      disposeOfficeVisualTextures(floorTextures);
    };
  }, [floorTextures]);

  const wallSegments = useMemo(
    () =>
      activeLayout.interiorWalls.map((w, idx) => {
        const dx = w.x2 - w.x1;
        const dz = w.z2 - w.z1;
        const len = Math.hypot(dx, dz);
        const cx = (w.x1 + w.x2) / 2;
        const cz = (w.z1 + w.z2) / 2;
        const isHorizontal = Math.abs(dx) > Math.abs(dz);
        return {
          key: `wall_${activeLayout.tier}_${idx}`,
          cx,
          cz,
          sx: isHorizontal ? len : WALL_THICKNESS,
          sz: isHorizontal ? WALL_THICKNESS : len,
        };
      }),
    [activeLayout.interiorWalls, activeLayout.tier]
  );

  const westWindows = useMemo(() => {
    if (activeLayout.tier === 3) return [6.2, 0.0, -5.8];
    if (activeLayout.tier === 2) return [4.6, -4.6];
    return [4.1, -4.1];
  }, [activeLayout.tier]);

  const northWindows = useMemo(() => {
    if (activeLayout.tier === 3) return [-7.8, 1.95, 7.8];
    if (activeLayout.tier === 2) return [-7.1, 7.1];
    return [];
  }, [activeLayout.tier]);

  useFrame((_, rawDt) => {
    animClockRef.current += Math.min(0.05, Math.max(0.001, rawDt));

    // 1. Vault Cash Shelf spring bounce + stack count visibility
    if (vaultShelfRef.current) {
      const bounce =
        world.vaultBounceAmplitude > 0.005
          ? Math.sin(world.vaultBouncePhase) * world.vaultBounceAmplitude * 0.14
          : 0;
      vaultShelfRef.current.scale.set(1 - bounce * 0.25, 1 + bounce, 1 - bounce * 0.25);
    }

    const visibleStacks = computeVaultStackCount(world.cashBalance);
    for (let i = 0; i < cashSlotRefs.current.length; i++) {
      const slot = cashSlotRefs.current[i];
      if (slot) slot.visible = i < visibleStacks;
    }

    // 2. Treasury Server LEDs based on digitalBalance & active pulse + subtle shimmer
    const ledLevel = computeTreasuryLedLevel(world.digitalBalance);
    const pulse = world.treasuryPulse;
    const hasTurbo = world.equippedItems.has('item_server_turbo');
    for (let rack = 0; rack < 3; rack++) {
      for (let bar = 0; bar < 5; bar++) {
        const mesh = ledMeshRefs.current[rack * 5 + bar];
        if (!mesh) continue;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const isLit = bar < ledLevel;
        const wave = 0.92 + 0.08 * Math.sin(animClockRef.current * 3.2 - rack * 0.7 - bar * 0.45);
        if (isLit) {
          mat.color.set(hasTurbo ? '#22D3EE' : bar >= 3 ? '#34D399' : '#38BDF8');
          mat.emissive.set(hasTurbo ? '#06B6D4' : bar >= 3 ? '#10B981' : '#0EA5E9');
          mat.emissiveIntensity =
            ((hasTurbo ? 1.35 : 0.85) + pulse * 1.1) * wave * lightCfg.screenEmissiveBoost;
        } else {
          mat.color.set('#334155');
          mat.emissive.set('#1E293B');
          mat.emissiveIntensity = (0.25 + pulse * 0.4) * lightCfg.screenEmissiveBoost;
        }
      }
    }

    // 3. Reception tray pending document stack
    const pendingDocs = Math.min(6, world.queuedJobCount + world.activeJobCount);
    for (let i = 0; i < queueDocRefs.current.length; i++) {
      const doc = queueDocRefs.current[i];
      if (doc) doc.visible = i < pendingDocs;
    }

    // 4. Shop-unlocked 3D decor & upgrades visibility
    for (const [itemId, grp] of Object.entries(upgradeRefs.current)) {
      if (grp) grp.visible = world.equippedItems.has(itemId);
    }
    const showLamps = world.equippedItems.has('item_desk_lamp');
    for (const lamp of lampRefs.current) {
      if (lamp) lamp.visible = showLamps;
    }
    const showHeadrests = world.equippedItems.has('item_ergonomic_chair');
    for (const headrest of headrestRefs.current) {
      if (headrest) headrest.visible = showHeadrests;
    }

    const hasGoldSafe = world.equippedItems.has('item_gold_safe');
    if (safeBodyMatRef.current) {
      safeBodyMatRef.current.color.set(hasGoldSafe ? '#D97706' : '#065F46');
      safeBodyMatRef.current.emissive.set(hasGoldSafe ? '#B45309' : '#064E3B');
      safeBodyMatRef.current.emissiveIntensity = hasGoldSafe ? 0.16 : 0.08;
      safeBodyMatRef.current.metalness = hasGoldSafe ? 0.68 : 0.45;
      safeBodyMatRef.current.roughness = hasGoldSafe ? 0.24 : 0.34;
    }
    if (safeDoorMatRef.current) {
      safeDoorMatRef.current.color.set(hasGoldSafe ? '#F59E0B' : '#047857');
      safeDoorMatRef.current.metalness = hasGoldSafe ? 0.68 : 0.42;
      safeDoorMatRef.current.roughness = hasGoldSafe ? 0.22 : 0.32;
    }

    // 5. Vault Saving Goals Showcase Pillars + Crown Topper
    const goalVisuals = world.goalVisuals;
    let anyGoalCompleted = false;
    for (let i = 0; i < 3; i++) {
      const bar = goalBarRefs.current[i];
      if (!bar) continue;
      const g = goalVisuals[i];
      if (!g) {
        bar.visible = false;
        continue;
      }
      bar.visible = true;
      const fillH = Math.max(0.08, g.progressRatio * 0.56);
      bar.scale.set(1, fillH / 0.56, 1);
      bar.position.y = 0.72 + fillH / 2;
      const mat = bar.material as THREE.MeshStandardMaterial;
      mat.color.set(g.completed ? '#FBBF24' : g.color || '#38BDF8');
      mat.emissive.set(g.completed ? '#F59E0B' : g.color || '#0284C7');
      mat.emissiveIntensity = (g.completed ? 0.65 : 0.28) * lightCfg.lampEmissiveBoost;
      if (g.completed) anyGoalCompleted = true;
    }
    if (goalCrownRef.current) {
      goalCrownRef.current.visible = anyGoalCompleted;
      if (anyGoalCompleted) {
        goalCrownRef.current.rotation.y += 0.02;
      }
    }

    // 6. Animate Koi fish swimming gently in Koi Pond when equipped
    if (koiSwimRef.current && world.equippedItems.has('item_koi_pond')) {
      koiSwimRef.current.rotation.y += Math.min(0.08, rawDt) * 0.9;
    }
  });

  const roomTextureMap: Record<string, THREE.CanvasTexture | null> = {
    RECEPTION: floorTextures.reception,
    ACCOUNTING: floorTextures.accounting,
    TREASURY: floorTextures.treasury,
    VAULT: floorTextures.vault,
  };

  const { props, halfWidth, halfDepth, workstations, roomZones } = activeLayout;
  const receptionWs = workstations.find((w) => w.kind === 'RECEPTION_COUNTER');

  return (
    <group>
      {/* ================= WALNUT MAQUETTE BASE PLINTH (TIER-SIZED) ================= */}
      <mesh position={[0, -0.36, 0]}>
        <boxGeometry args={[fullWidth + 0.8, 0.72, fullDepth + 0.8]} />
        <meshStandardMaterial color="#5C2D16" roughness={0.72} />
      </mesh>
      <mesh position={[0, -0.04, 0]}>
        <boxGeometry args={[fullWidth + 0.36, 0.1, fullDepth + 0.36]} />
        <meshStandardMaterial color="#92400E" roughness={0.65} />
      </mesh>
      {/* Golden Front Nameplate Accent */}
      <mesh position={[0, -0.32, halfDepth + 0.42]}>
        <boxGeometry args={[3.4, 0.24, 0.05]} />
        <meshStandardMaterial
          color="#FBBF24"
          emissive="#D97706"
          emissiveIntensity={lightCfg.fixturesLit ? 0.55 : 0.2}
          roughness={0.25}
          metalness={0.62}
          envMapIntensity={0.85}
        />
      </mesh>
      <mesh position={[0, -0.32, halfDepth + 0.45]}>
        <boxGeometry args={[3.1, 0.15, 0.03]} />
        <meshStandardMaterial color="#1E293B" roughness={0.45} metalness={0.2} />
      </mesh>

      {/* Main Ivory Porcelain Corridor Slab */}
      <mesh position={[0, -0.01, 0]} receiveShadow={enableDynamicShadows}>
        <boxGeometry args={[fullWidth + 0.04, 0.08, fullDepth + 0.04]} />
        <meshStandardMaterial
          map={floorTextures.corridor ?? undefined}
          color="#FFFFFF"
          roughness={0.86}
          metalness={0}
          envMapIntensity={0}
        />
      </mesh>

      {/* 4 Patterned High-Contrast Room Floors */}
      {Object.entries(roomZones).map(([id, zone]) => {
        const w = zone.maxX - zone.minX;
        const d = zone.maxZ - zone.minZ;
        const cx = (zone.minX + zone.maxX) / 2;
        const cz = (zone.minZ + zone.maxZ) / 2;
        const tex = roomTextureMap[id];
        return (
          <mesh key={id} position={[cx, 0.025, cz]} receiveShadow={enableDynamicShadows}>
            <boxGeometry args={[w, 0.05, d]} />
            <meshStandardMaterial
              map={tex ?? undefined}
              color={tex ? '#FFFFFF' : zone.color}
              roughness={0.86}
              metalness={0}
              envMapIntensity={0}
            />
          </mesh>
        );
      })}

      {/* ================= BACKDROP WALLS + WINDOWS + CLOCK + CHART ================= */}
      {/* North Wall */}
      <mesh position={[0, 0.96, -halfDepth - 0.13]}>
        <boxGeometry args={[fullWidth + 0.28, 1.92, 0.26]} />
        <meshStandardMaterial color="#FFFDF7" roughness={0.85} envMapIntensity={0} />
      </mesh>
      <mesh position={[0, 1.95, -halfDepth - 0.13]}>
        <boxGeometry args={[fullWidth + 0.36, 0.09, 0.34]} />
        <meshStandardMaterial color="#78350F" roughness={0.65} envMapIntensity={0} />
      </mesh>
      {/* West Wall */}
      <mesh position={[-halfWidth - 0.13, 0.96, 0]}>
        <boxGeometry args={[0.26, 1.92, fullDepth + 0.28]} />
        <meshStandardMaterial color="#FFFDF7" roughness={0.85} envMapIntensity={0} />
      </mesh>
      <mesh position={[-halfWidth - 0.13, 1.95, 0]}>
        <boxGeometry args={[0.34, 0.09, fullDepth + 0.36]} />
        <meshStandardMaterial color="#78350F" roughness={0.65} envMapIntensity={0} />
      </mesh>

      {/* Daylight Windows on West Wall */}
      {westWindows.map((wz, idx) => (
        <group key={`win_w_${idx}`} position={[-halfWidth + 0.02, 1.18, wz]}>
          <mesh>
            <boxGeometry args={[0.08, 0.95, 1.8]} />
            <meshStandardMaterial color="#78350F" roughness={0.6} />
          </mesh>
          <mesh position={[0.02, 0, 0]}>
            <boxGeometry args={[0.06, 0.78, 1.6]} />
            <meshStandardMaterial
              color={lightCfg.windowColor}
              emissive={lightCfg.windowEmissive}
              emissiveIntensity={lightCfg.windowEmissiveIntensity}
            />
          </mesh>
          <mesh position={[0.04, 0, 0]}>
            <boxGeometry args={[0.05, 0.78, 0.06]} />
            <meshStandardMaterial color="#FFFFFF" />
          </mesh>
        </group>
      ))}

      {/* Additional Daylight Windows on North Wall for Tier 2 / Tier 3 */}
      {northWindows.map((wx, idx) => (
        <group
          key={`win_n_${idx}`}
          position={[wx, 1.18, -halfDepth + 0.02]}
          rotation={[0, -Math.PI / 2, 0]}
        >
          <mesh>
            <boxGeometry args={[0.08, 0.95, 1.8]} />
            <meshStandardMaterial color="#78350F" roughness={0.6} />
          </mesh>
          <mesh position={[0.02, 0, 0]}>
            <boxGeometry args={[0.06, 0.78, 1.6]} />
            <meshStandardMaterial
              color={lightCfg.windowColor}
              emissive={lightCfg.windowEmissive}
              emissiveIntensity={lightCfg.windowEmissiveIntensity}
            />
          </mesh>
          <mesh position={[0.04, 0, 0]}>
            <boxGeometry args={[0.05, 0.78, 0.06]} />
            <meshStandardMaterial color="#FFFFFF" />
          </mesh>
        </group>
      ))}

      {/* Wall Clock above Central Corridor */}
      <group position={[0, 1.4, -halfDepth + 0.04]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.34, 0.34, 0.08, 18]} />
          <meshStandardMaterial color="#1E293B" />
        </mesh>
        <mesh position={[0, 0, 0.03]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.27, 0.27, 0.04, 18]} />
          <meshStandardMaterial
            color="#FFFFFF"
            emissive="#F8FAFC"
            emissiveIntensity={lightCfg.fixturesLit ? 0.55 : 0.15}
          />
        </mesh>
        <mesh position={[0, 0.07, 0.06]}>
          <boxGeometry args={[0.03, 0.14, 0.02]} />
          <meshStandardMaterial color="#EF4444" />
        </mesh>
        <mesh position={[0.07, 0, 0.06]}>
          <boxGeometry args={[0.13, 0.03, 0.02]} />
          <meshStandardMaterial color="#0F172A" />
        </mesh>
      </group>

      {/* Financial Growth Whiteboard on Accounting North Wall + Top Light Bar */}
      <group position={[-3.55, 1.25, -halfDepth + 0.04]}>
        <mesh castShadow={enableDynamicShadows}>
          <boxGeometry args={[1.65, 0.85, 0.06]} />
          <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.2} />
        </mesh>
        <mesh position={[0, 0, 0.025]}>
          <boxGeometry args={[1.5, 0.72, 0.03]} />
          <meshStandardMaterial
            map={floorTextures.whiteboard ?? undefined}
            color="#FFFFFF"
            emissive="#FFFBEB"
            emissiveIntensity={lightCfg.fixturesLit ? 0.22 : 0.04}
            roughness={0.4}
          />
        </mesh>
        <mesh position={[0, 0.47, 0.03]}>
          <boxGeometry args={[1.1, 0.05, 0.08]} />
          <meshStandardMaterial
            color={lightCfg.fixturesLit ? '#FEF08A' : '#475569'}
            emissive={lightCfg.fixturesLit ? '#F59E0B' : '#000000'}
            emissiveIntensity={lightCfg.fixturesLit ? 1.3 : 0}
          />
        </mesh>
      </group>

      {/* Architectural Warm Wall Sconces (North & West Walls) */}
      <WallSconce position={[-5.45, 1.52, -halfDepth + 0.05]} lit={lightCfg.fixturesLit} />
      <WallSconce position={[-0.9, 1.52, -halfDepth + 0.05]} lit={lightCfg.fixturesLit} />
      <WallSconce position={[0.9, 1.52, -halfDepth + 0.05]} lit={lightCfg.fixturesLit} />
      <WallSconce position={[4.35, 1.84, -halfDepth + 0.05]} lit={lightCfg.fixturesLit} />
      <WallSconce
        position={[-halfWidth + 0.05, 1.52, 2.15]}
        rotationY={Math.PI / 2}
        lit={lightCfg.fixturesLit}
      />
      <WallSconce
        position={[-halfWidth + 0.05, 1.52, -2.15]}
        rotationY={Math.PI / 2}
        lit={lightCfg.fixturesLit}
      />

      {/* Interior Cutaway Walls with Walnut Top Cap & Dark Baseboard */}
      {wallSegments.map((seg) => (
        <group key={seg.key} position={[seg.cx, WALL_HEIGHT / 2 + 0.04, seg.cz]}>
          {enableContactAo && (
            <ContactShadowDecal
              tex={floorTextures.rectShadow}
              position={[0, -WALL_HEIGHT / 2 + 0.015, 0]}
              width={seg.sx + 0.32}
              depth={seg.sz + 0.32}
              opacity={0.34}
            />
          )}
          <mesh castShadow={enableDynamicShadows} receiveShadow={enableDynamicShadows}>
            <boxGeometry args={[seg.sx, WALL_HEIGHT, seg.sz]} />
            <meshStandardMaterial color="#FFFDF7" roughness={0.85} envMapIntensity={0} />
          </mesh>
          <mesh position={[0, -WALL_HEIGHT / 2 + 0.06, 0]}>
            <boxGeometry args={[seg.sx + 0.02, 0.12, seg.sz + 0.02]} />
            <meshStandardMaterial color="#475569" roughness={0.7} envMapIntensity={0} />
          </mesh>
          <mesh position={[0, WALL_HEIGHT / 2 + 0.025, 0]}>
            <boxGeometry args={[seg.sx + 0.04, 0.06, seg.sz + 0.04]} />
            <meshStandardMaterial color="#78350F" roughness={0.6} envMapIntensity={0} />
          </mesh>
        </group>
      ))}

      {/* Entrance Canopy & Welcome Mat (EXIT) */}
      <group position={[0, 0.05, halfDepth - 0.05]}>
        <mesh position={[0, 0.01, 0]}>
          <boxGeometry args={[1.85, 0.03, 0.92]} />
          <meshStandardMaterial color="#1D4ED8" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.02, 0]}>
          <boxGeometry args={[1.45, 0.03, 0.56]} />
          <meshStandardMaterial color="#F59E0B" roughness={0.85} />
        </mesh>
        {[-1.05, 1.05].map((px, idx) => (
          <mesh key={idx} position={[px, 0.65, 0.2]}>
            <boxGeometry args={[0.14, 1.3, 0.16]} />
            <meshStandardMaterial color="#1E3A8A" />
          </mesh>
        ))}
        <mesh position={[0, 1.35, 0.2]}>
          <boxGeometry args={[2.3, 0.18, 0.36]} />
          <meshStandardMaterial color="#2563EB" />
        </mesh>
        <mesh position={[0, 1.25, 0.2]}>
          <boxGeometry args={[2.0, 0.04, 0.26]} />
          <meshStandardMaterial
            color={lightCfg.fixturesLit ? '#FEF08A' : '#CBD5E1'}
            emissive={lightCfg.fixturesLit ? '#FBBF24' : '#000000'}
            emissiveIntensity={lightCfg.fixturesLit ? 1.4 : 0}
          />
        </mesh>
      </group>

      {/* ================= 1. RECEPTION (Lễ tân) ================= */}
      <group>
        {/* Two-Tone Walnut + White Stone Counter (synced to props.receptionCounter) */}
        <group position={[props.receptionCounter.x, 0.05, props.receptionCounter.z]}>
          {enableContactAo && (
            <ContactShadowDecal
              tex={floorTextures.rectShadow}
              position={[0, 0.004, 0]}
              width={1.1}
              depth={2.65}
              opacity={0.44}
            />
          )}
          <mesh position={[0, 0.44, 0]} castShadow={enableDynamicShadows}>
            <boxGeometry args={[0.76, 0.88, 2.24]} />
            <meshStandardMaterial color="#78350F" roughness={0.62} />
          </mesh>
          <mesh position={[0.39, 0.12, 0]}>
            <boxGeometry args={[0.04, 0.06, 2.26]} />
            <meshStandardMaterial
              color="#7DD3FC"
              emissive="#0EA5E9"
              emissiveIntensity={0.65 * lightCfg.screenEmissiveBoost}
            />
          </mesh>
          <mesh position={[0, 0.92, 0]} castShadow={enableDynamicShadows}>
            <boxGeometry args={[0.84, 0.09, 2.32]} />
            <meshStandardMaterial color="#FFFFFF" roughness={0.35} metalness={0.04} />
          </mesh>
          {/* Reception iMac facing -X toward Minh seated on the West side */}
          <mesh position={[0, 1.0, -0.35]}>
            <boxGeometry args={[0.14, 0.09, 0.14]} />
            <meshStandardMaterial color="#CBD5E1" roughness={0.3} metalness={0.45} />
          </mesh>
          <mesh position={[0, 1.2, -0.35]} castShadow={enableDynamicShadows}>
            <boxGeometry args={[0.07, 0.36, 0.54]} />
            <meshStandardMaterial color="#1E293B" roughness={0.45} metalness={0.25} />
          </mesh>
          <mesh position={[-0.045, 1.2, -0.35]}>
            <boxGeometry args={[0.02, 0.3, 0.48]} />
            <meshStandardMaterial
              map={floorTextures.monitorScreenBlue ?? undefined}
              emissiveMap={floorTextures.monitorScreenBlue ?? undefined}
              color="#FFFFFF"
              emissive="#FFFFFF"
              emissiveIntensity={(lightCfg.fixturesLit ? 0.72 : 0.42) * lightCfg.screenEmissiveBoost}
              roughness={0.25}
            />
          </mesh>
          {lightCfg.fixturesLit && (
            <mesh position={[-0.24, 0.97, -0.35]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.26, 14]} />
              <meshBasicMaterial color="#38BDF8" transparent opacity={0.18} />
            </mesh>
          )}
          {/* Gold Service Bell (East visitor side) */}
          <mesh position={[0.22, 0.99, 0.08]}>
            <sphereGeometry args={[0.07, 12, 12]} />
            <meshStandardMaterial
              color="#FBBF24"
              emissive="#D97706"
              emissiveIntensity={0.2}
              metalness={0.68}
              roughness={0.22}
            />
          </mesh>
          {/* Pending Queue Document Tray */}
          <mesh position={[0.18, 0.98, 0.58]}>
            <boxGeometry args={[0.4, 0.04, 0.48]} />
            <meshStandardMaterial color="#334155" />
          </mesh>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <mesh
              key={`qdoc_${i}`}
              ref={(el) => {
                queueDocRefs.current[i] = el;
              }}
              position={[0.18, 1.02 + i * 0.038, 0.58]}
              visible={false}
            >
              <boxGeometry args={[0.3, 0.03, 0.38]} />
              <meshStandardMaterial color={i % 2 === 0 ? '#FFFFFF' : '#DBEAFE'} />
            </mesh>
          ))}
        </group>

        {/* Plush 2-Tone Royal Blue Sofa (back against West wall, facing +X) + Coffee Table */}
        <group position={[props.receptionSofa.pos.x, 0.05, props.receptionSofa.pos.z]} rotation={[0, -Math.PI / 2, 0]}>
          <mesh position={[0, 0.22, 0]}>
            <boxGeometry args={[1.95, 0.36, 0.82]} />
            <meshStandardMaterial color="#1E40AF" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.42, -0.04]}>
            <boxGeometry args={[1.76, 0.14, 0.66]} />
            <meshStandardMaterial color="#3B82F6" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.64, 0.3]}>
            <boxGeometry args={[1.95, 0.48, 0.22]} />
            <meshStandardMaterial color="#1D4ED8" roughness={0.75} />
          </mesh>
          <mesh position={[-0.6, 0.56, 0.12]} rotation={[0.2, 0.15, 0]}>
            <boxGeometry args={[0.32, 0.26, 0.12]} />
            <meshStandardMaterial color="#FBBF24" />
          </mesh>
          <mesh position={[0.6, 0.56, 0.12]} rotation={[0.2, -0.15, 0]}>
            <boxGeometry args={[0.32, 0.26, 0.12]} />
            <meshStandardMaterial color="#F43F5E" />
          </mesh>
        </group>
        <group position={[props.receptionSofa.coffeeTable.x, 0.05, props.receptionSofa.coffeeTable.z]}>
          <mesh position={[0, 0.32, 0]}>
            <cylinderGeometry args={[0.4, 0.4, 0.06, 16]} />
            <meshStandardMaterial color="#78350F" />
          </mesh>
          <mesh position={[0, 0.16, 0]}>
            <cylinderGeometry args={[0.08, 0.14, 0.32, 10]} />
            <meshStandardMaterial color="#334155" />
          </mesh>
          <mesh position={[0.04, 0.36, 0]}>
            <boxGeometry args={[0.22, 0.03, 0.3]} />
            <meshStandardMaterial color="#F97316" />
          </mesh>
        </group>
      </group>

      {/* ================= DYNAMIC 1-TO-1 WORKSTATIONS (DESKS + SWIVEL CHAIRS) ================= */}
      {workstations.map((ws, idx) => (
        <group key={ws.stationId}>
          {ws.kind !== 'RECEPTION_COUNTER' && (
            <WalnutWorkDesk
              position={[ws.deskPos.x, 0.05, ws.deskPos.z]}
              accent={ws.accentColor}
              binderColor={ws.binderColor}
              dualMonitor={ws.kind === 'DUAL_MONITOR'}
              lampBoost={lightCfg.lampEmissiveBoost}
              screenBoost={lightCfg.screenEmissiveBoost}
              fixturesLit={lightCfg.fixturesLit}
              screenBlueTex={floorTextures.monitorScreenBlue}
              screenEmeraldTex={floorTextures.monitorScreenEmerald}
              contactShadowTex={enableContactAo ? floorTextures.rectShadow : null}
              castShadow={enableDynamicShadows}
              lampRef={(el) => {
                lampRefs.current[idx] = el;
              }}
            />
          )}
          <SwivelChair
            position={[ws.seatPos.x, 0.05, ws.seatPos.z]}
            rotationY={ws.facingY + Math.PI}
            color={ws.chairColor}
            castShadow={enableDynamicShadows}
            headrestRef={(el) => {
              headrestRefs.current[idx] = el;
            }}
          />
        </group>
      ))}

      {/* ================= 2. ACCOUNTING (Kế toán) ================= */}
      <group>
        {/* Approval Stamp Station */}
        <group position={[props.approvalDesk.x, 0.05, props.approvalDesk.z]}>
          {enableContactAo && (
            <ContactShadowDecal
              tex={floorTextures.rectShadow}
              position={[0, 0.004, 0]}
              width={1.85}
              depth={1.08}
              opacity={0.42}
            />
          )}
          <mesh position={[0, 0.4, 0]} castShadow={enableDynamicShadows}>
            <boxGeometry args={[1.5, 0.8, 0.76]} />
            <meshStandardMaterial color="#78350F" roughness={0.62} />
          </mesh>
          <mesh position={[0, 0.83, 0]}>
            <boxGeometry args={[1.56, 0.07, 0.82]} />
            <meshStandardMaterial color="#FEF3C7" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.87, 0]}>
            <boxGeometry args={[0.92, 0.02, 0.48]} />
            <meshStandardMaterial color="#059669" />
          </mesh>
          <mesh position={[0.22, 0.93, 0]}>
            <cylinderGeometry args={[0.09, 0.12, 0.12, 12]} />
            <meshStandardMaterial color="#EF4444" />
          </mesh>
          <mesh position={[-0.36, 0.91, 0]}>
            <boxGeometry args={[0.32, 0.08, 0.4]} />
            <meshStandardMaterial color="#2563EB" />
          </mesh>
          <mesh position={[-0.36, 0.98, 0]}>
            <boxGeometry args={[0.3, 0.06, 0.36]} />
            <meshStandardMaterial color="#FFFFFF" />
          </mesh>
        </group>

        {/* Detailed 3-Drawer Filing Cabinets */}
        {props.filingCabinets.map((cab, idx) => (
          <group key={`cab_${idx}`} position={[cab.x, 0.05, cab.z]}>
            {enableContactAo && (
              <ContactShadowDecal
                tex={floorTextures.rectShadow}
                position={[0, 0.004, 0]}
                width={0.92}
                depth={0.94}
                opacity={0.4}
              />
            )}
            <mesh position={[0, 0.68, 0]} castShadow={enableDynamicShadows}>
              <boxGeometry args={[0.64, 1.36, 0.66]} />
              <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.22} />
            </mesh>
            {[0.28, 0.68, 1.08].map((dy, dIdx) => (
              <group key={dIdx} position={[0, dy, 0.34]}>
                <mesh>
                  <boxGeometry args={[0.52, 0.32, 0.03]} />
                  <meshStandardMaterial color="#94A3B8" roughness={0.4} metalness={0.25} />
                </mesh>
                <mesh position={[0, 0.05, 0.03]}>
                  <boxGeometry args={[0.2, 0.04, 0.03]} />
                  <meshStandardMaterial color="#F8FAFC" roughness={0.25} metalness={0.6} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 1.48, 0]}>
              <boxGeometry args={[0.44, 0.24, 0.48]} />
              <meshStandardMaterial color={idx === 0 ? '#D97706' : '#2563EB'} />
            </mesh>
          </group>
        ))}

        {/* Multifunction Office Printer (rotated PI so LCD & tray face -Z toward standing user) */}
        <group position={[props.printer.x, 0.05, props.printer.z]} rotation={[0, Math.PI, 0]}>
          <mesh position={[0, 0.38, 0]}>
            <boxGeometry args={[0.78, 0.76, 0.62]} />
            <meshStandardMaterial color="#475569" roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.9, 0]}>
            <boxGeometry args={[0.68, 0.32, 0.52]} />
            <meshStandardMaterial color="#F8FAFC" />
          </mesh>
          <mesh position={[0, 1.07, -0.04]}>
            <boxGeometry args={[0.64, 0.04, 0.44]} />
            <meshStandardMaterial color="#1E293B" />
          </mesh>
          <mesh position={[0.2, 0.94, 0.27]}>
            <boxGeometry args={[0.16, 0.08, 0.02]} />
            <meshStandardMaterial
              color="#6EE7B7"
              emissive="#10B981"
              emissiveIntensity={0.6 * lightCfg.screenEmissiveBoost}
            />
          </mesh>
          <mesh position={[-0.08, 0.86, 0.3]}>
            <boxGeometry args={[0.32, 0.02, 0.22]} />
            <meshStandardMaterial color="#FFFFFF" />
          </mesh>
        </group>
      </group>

      {/* ================= 3. TREASURY (Ngân quỹ) ================= */}
      <group>
        {props.serverRacks.map((rackPos, rackIdx) => (
          <group key={`rack_${rackIdx}`} position={[rackPos.x, 0.05, rackPos.z]}>
            {enableContactAo && (
              <ContactShadowDecal
                tex={floorTextures.rectShadow}
                position={[0, 0.004, 0]}
                width={1.24}
                depth={1.04}
                opacity={0.45}
              />
            )}
            <mesh position={[0, 0.82, 0]} castShadow={enableDynamicShadows}>
              <boxGeometry args={[0.96, 1.64, 0.74]} />
              <meshStandardMaterial color="#1E293B" roughness={0.42} metalness={0.35} />
            </mesh>
            {[-0.45, 0.45].map((rx, idx) => (
              <mesh key={idx} position={[rx, 0.82, 0.37]}>
                <boxGeometry args={[0.07, 1.62, 0.04]} />
                <meshStandardMaterial color="#CBD5E1" roughness={0.25} metalness={0.65} envMapIntensity={0.85} />
              </mesh>
            ))}
            <mesh position={[0, 1.66, 0]}>
              <boxGeometry args={[1.0, 0.06, 0.78]} />
              <meshStandardMaterial color="#64748B" roughness={0.35} metalness={0.45} envMapIntensity={0.8} />
            </mesh>
            <mesh position={[0, 1.73, 0.25]}>
              <cylinderGeometry args={[0.06, 0.07, 0.08, 10]} />
              <meshStandardMaterial
                color="#7DD3FC"
                emissive="#0EA5E9"
                emissiveIntensity={0.9 * lightCfg.screenEmissiveBoost}
              />
            </mesh>
            {[0, 1, 2, 3, 4].map((barIdx) => (
              <mesh
                key={`led_${rackIdx}_${barIdx}`}
                ref={(el) => {
                  ledMeshRefs.current[rackIdx * 5 + barIdx] = el;
                }}
                position={[0, 0.32 + barIdx * 0.25, 0.38]}
              >
                <boxGeometry args={[0.64, 0.1, 0.04]} />
                <meshStandardMaterial color="#334155" emissive="#1E293B" emissiveIntensity={0.25} />
              </mesh>
            ))}
          </group>
        ))}
        {/* Overhead Golden Cable Bridge */}
        <mesh position={[4.35, 1.74, props.serverRacks[0].z]}>
          <boxGeometry args={[3.6, 0.06, 0.22]} />
          <meshStandardMaterial color="#F59E0B" roughness={0.28} metalness={0.6} envMapIntensity={0.85} />
        </mesh>
      </group>

      {/* ================= 4. VAULT (Kho tiền) ================= */}
      <group>
        {/* Emerald-Steel Bank Vault Safe rotated +PI/2 so chrome door & 4-spoke wheel face +Z */}
        <group position={[props.vaultSafe.x, 0.05, props.vaultSafe.z]} rotation={[0, Math.PI / 2, 0]}>
          {enableContactAo && (
            <ContactShadowDecal
              tex={floorTextures.rectShadow}
              position={[0, 0.004, 0]}
              width={1.85}
              depth={1.75}
              opacity={0.48}
            />
          )}
          <mesh position={[0, 0.82, 0]} castShadow={enableDynamicShadows}>
            <boxGeometry args={[1.52, 1.64, 1.42]} />
            <meshStandardMaterial ref={safeBodyMatRef} color="#065F46" roughness={0.34} metalness={0.45} />
          </mesh>
          <mesh position={[-0.77, 0.82, 0]}>
            <boxGeometry args={[0.06, 1.54, 1.3]} />
            <meshStandardMaterial color="#CBD5E1" roughness={0.22} metalness={0.72} />
          </mesh>
          <mesh position={[-0.81, 0.82, 0]}>
            <boxGeometry args={[0.08, 1.28, 1.06]} />
            <meshStandardMaterial ref={safeDoorMatRef} color="#047857" roughness={0.32} metalness={0.42} />
          </mesh>
          {[0.4, 1.24].map((hy, idx) => (
            <mesh key={idx} position={[-0.83, hy, -0.54]}>
              <cylinderGeometry args={[0.05, 0.05, 0.16, 10]} />
              <meshStandardMaterial color="#E2E8F0" roughness={0.2} metalness={0.75} />
            </mesh>
          ))}
          <group position={[-0.88, 0.84, 0.04]}>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <torusGeometry args={[0.24, 0.035, 8, 18]} />
              <meshStandardMaterial
                color="#F8FAFC"
                emissive="#E2E8F0"
                emissiveIntensity={0.12}
                roughness={0.18}
                metalness={0.78}
              />
            </mesh>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.08, 0.08, 0.09, 12]} />
              <meshStandardMaterial color="#FBBF24" roughness={0.22} metalness={0.72} />
            </mesh>
            <mesh>
              <boxGeometry args={[0.04, 0.48, 0.04]} />
              <meshStandardMaterial color="#F8FAFC" roughness={0.2} metalness={0.75} />
            </mesh>
            <mesh>
              <boxGeometry args={[0.04, 0.04, 0.48]} />
              <meshStandardMaterial color="#F8FAFC" roughness={0.2} metalness={0.75} />
            </mesh>
          </group>
          <mesh position={[-0.86, 1.12, 0.36]}>
            <boxGeometry args={[0.04, 0.22, 0.16]} />
            <meshStandardMaterial color="#1E293B" />
          </mesh>
          <mesh position={[-0.88, 1.18, 0.36]}>
            <boxGeometry args={[0.02, 0.06, 0.1]} />
            <meshStandardMaterial
              color="#6EE7B7"
              emissive="#10B981"
              emissiveIntensity={0.8 * lightCfg.screenEmissiveBoost}
            />
          </mesh>
        </group>

        {/* Gold Bullion Bar Pedestal inside Vault */}
        <group position={[props.bullionPedestal.x, 0.05, props.bullionPedestal.z]}>
          <mesh position={[0, 0.32, 0]}>
            <boxGeometry args={[0.72, 0.64, 0.72]} />
            <meshStandardMaterial color="#1E293B" />
          </mesh>
          <mesh position={[0, 0.66, 0]}>
            <boxGeometry args={[0.76, 0.05, 0.76]} />
            <meshStandardMaterial color="#10B981" />
          </mesh>
          {[-0.14, 0.14].map((gx, idx) => (
            <mesh key={idx} position={[gx, 0.74, 0]}>
              <boxGeometry args={[0.2, 0.1, 0.38]} />
              <meshStandardMaterial color="#FBBF24" emissive="#D97706" emissiveIntensity={0.22} roughness={0.3} />
            </mesh>
          ))}
          <mesh position={[0, 0.84, 0]}>
            <boxGeometry args={[0.2, 0.1, 0.38]} />
            <meshStandardMaterial color="#FDE047" emissive="#F59E0B" emissiveIntensity={0.25} roughness={0.25} />
          </mesh>
        </group>

        {/* Crystal Saving Goals Treasure Showcase inside Vault */}
        <group position={[props.goalShowcase.x, 0.05, props.goalShowcase.z]}>
          <mesh position={[0, 0.32, 0]}>
            <boxGeometry args={[0.76, 0.64, 0.76]} />
            <meshStandardMaterial color="#334155" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.67, 0]}>
            <boxGeometry args={[0.8, 0.06, 0.8]} />
            <meshStandardMaterial color="#059669" />
          </mesh>
          <mesh position={[0, 0.705, 0]}>
            <boxGeometry args={[0.62, 0.02, 0.62]} />
            <meshStandardMaterial
              color="#6EE7B7"
              emissive="#10B981"
              emissiveIntensity={lightCfg.fixturesLit ? 0.85 : 0.25}
            />
          </mesh>
          {/* Inner 3 Goal Progress Pillars */}
          {[-0.2, 0, 0.2].map((px, gIdx) => (
            <mesh
              key={`goal_bar_${gIdx}`}
              ref={(el) => {
                goalBarRefs.current[gIdx] = el;
              }}
              position={[px, 1.0, 0]}
              visible={false}
            >
              <cylinderGeometry args={[0.075, 0.085, 0.56, 10]} />
              <meshStandardMaterial color="#38BDF8" emissive="#0284C7" emissiveIntensity={0.3} />
            </mesh>
          ))}
          {/* Translucent Glass Display Case */}
          <mesh position={[0, 1.02, 0]}>
            <boxGeometry args={[0.68, 0.64, 0.68]} />
            <meshStandardMaterial
              color="#BAE6FD"
              transparent
              opacity={0.24}
              roughness={0.15}
            />
          </mesh>
          <mesh position={[0, 1.36, 0]}>
            <boxGeometry args={[0.72, 0.05, 0.72]} />
            <meshStandardMaterial color="#F59E0B" emissive="#D97706" emissiveIntensity={0.2} />
          </mesh>
          {/* Floating Crown on Top When Any Saving Goal Hits 100% */}
          <group ref={goalCrownRef} position={[0, 1.54, 0]} visible={false}>
            <mesh>
              <octahedronGeometry args={[0.14, 0]} />
              <meshStandardMaterial
                color="#FDE047"
                emissive="#F59E0B"
                emissiveIntensity={0.65 * lightCfg.lampEmissiveBoost}
              />
            </mesh>
          </group>
        </group>

        {/* 3-Tier Silver & Charcoal Vault Cash Shelf */}
        <group position={[props.vaultShelf.x, 0.05, props.vaultShelf.z]} ref={vaultShelfRef}>
          {[0.38, 0.84, 1.3].map((y, idx) => (
            <mesh key={`tier_${idx}`} position={[0, y, 0]}>
              <boxGeometry args={[1.08, 0.06, 2.08]} />
              <meshStandardMaterial color="#E2E8F0" roughness={0.4} />
            </mesh>
          ))}
          {[
            [-0.5, -1.0],
            [0.5, -1.0],
            [-0.5, 1.0],
            [0.5, 1.0],
          ].map(([px, pz], idx) => (
            <mesh key={`post_${idx}`} position={[px, 0.75, pz]}>
              <boxGeometry args={[0.08, 1.5, 0.08]} />
              <meshStandardMaterial color="#1E293B" />
            </mesh>
          ))}

          {CASH_SLOTS.map((slot, idx) => (
            <group
              key={`cash_${idx}`}
              ref={(el) => {
                cashSlotRefs.current[idx] = el;
              }}
              position={[slot.x, slot.y, slot.z]}
              visible={false}
            >
              <mesh>
                <boxGeometry args={[0.3, 0.14, 0.18]} />
                <meshStandardMaterial color="#16A34A" roughness={0.55} />
              </mesh>
              <mesh>
                <boxGeometry args={[0.1, 0.146, 0.186]} />
                <meshStandardMaterial color="#FFFFFF" roughness={0.45} />
              </mesh>
            </group>
          ))}
        </group>
      </group>

      {/* ================= CROSS-CORRIDOR REFRESHMENT ZONE & LUSH PLANTS ================= */}
      {/* Water Cooler with Hot/Cold Taps facing +Z */}
      <group position={[props.waterCooler.x, 0.05, props.waterCooler.z]}>
        <mesh position={[0, 0.45, 0]}>
          <boxGeometry args={[0.46, 0.9, 0.46]} />
          <meshStandardMaterial color="#FFFFFF" />
        </mesh>
        <mesh position={[0, 0.66, 0.24]}>
          <boxGeometry args={[0.32, 0.16, 0.04]} />
          <meshStandardMaterial color="#334155" />
        </mesh>
        <mesh position={[-0.07, 0.68, 0.27]}>
          <boxGeometry args={[0.05, 0.06, 0.04]} />
          <meshStandardMaterial color="#EF4444" />
        </mesh>
        <mesh position={[0.07, 0.68, 0.27]}>
          <boxGeometry args={[0.05, 0.06, 0.04]} />
          <meshStandardMaterial color="#3B82F6" />
        </mesh>
        <mesh position={[0, 1.12, 0]}>
          <cylinderGeometry args={[0.18, 0.18, 0.44, 14]} />
          <meshStandardMaterial color="#38BDF8" transparent opacity={0.78} roughness={0.2} />
        </mesh>
      </group>

      {/* Lush Multi-Shade Potted Plants tucked neatly into outer room corners */}
      <PottedPlant
        position={[-(halfWidth - 0.6), 0.05, halfDepth - 0.6]}
        potColor="#EA580C"
        phaseOffset={0}
        shadowTex={enableContactAo ? floorTextures.softShadow : null}
        castShadow={enableDynamicShadows}
      />
      <PottedPlant
        position={[-(halfWidth - 0.6), 0.05, -1.75]}
        potColor="#0284C7"
        phaseOffset={1.2}
        shadowTex={enableContactAo ? floorTextures.softShadow : null}
        castShadow={enableDynamicShadows}
      />
      <PottedPlant
        position={[halfWidth - 0.6, 0.05, -1.75]}
        potColor="#EA580C"
        phaseOffset={2.4}
        shadowTex={enableContactAo ? floorTextures.softShadow : null}
        castShadow={enableDynamicShadows}
      />
      <PottedPlant
        position={[halfWidth - 0.6, 0.05, halfDepth - 0.6]}
        potColor="#059669"
        phaseOffset={3.6}
        shadowTex={enableContactAo ? floorTextures.softShadow : null}
        castShadow={enableDynamicShadows}
      />

      {/* ================= SHOP-UNLOCKABLE 3D PROPS ================= */}
      {/* 1. Bonsai on North End of Reception Counter */}
      <group
        ref={(el) => {
          upgradeRefs.current['item_plant_bonsai'] = el;
        }}
        position={[props.receptionCounter.x, 1.0, props.receptionCounter.z - 0.85]}
        visible={false}
      >
        <mesh position={[0, 0.08, 0]}>
          <cylinderGeometry args={[0.15, 0.11, 0.16, 10]} />
          <meshStandardMaterial color="#92400E" />
        </mesh>
        <mesh position={[0, 0.28, 0]}>
          <dodecahedronGeometry args={[0.21, 0]} />
          <meshStandardMaterial color="#15803D" />
        </mesh>
      </group>

      {/* 2. Central Corridor Royal Runner Rug */}
      <group
        ref={(el) => {
          upgradeRefs.current['item_rug_pastel'] = el;
        }}
        visible={false}
      >
        <mesh position={[0, 0.052, 0]} receiveShadow={enableDynamicShadows}>
          <boxGeometry args={[1.55, 0.015, fullDepth - 4.2]} />
          <meshStandardMaterial
            map={floorTextures.rugPattern ?? undefined}
            color="#2563EB"
            roughness={0.9}
          />
        </mesh>
        <mesh position={[0, 0.054, 0]} receiveShadow={enableDynamicShadows}>
          <boxGeometry args={[1.18, 0.016, fullDepth - 4.6]} />
          <meshStandardMaterial
            map={floorTextures.rugPattern ?? undefined}
            color="#FEF3C7"
            roughness={0.9}
          />
        </mesh>
      </group>

      {/* 3. Framed Wall Art on North Wall */}
      <group
        ref={(el) => {
          upgradeRefs.current['item_wall_art'] = el;
        }}
        visible={false}
      >
        {[-1.9, 1.9].map((wx, idx) => (
          <group key={`art_${idx}`} position={[wx, 1.25, -halfDepth + 0.04]}>
            <mesh>
              <boxGeometry args={[1.0, 0.65, 0.05]} />
              <meshStandardMaterial color="#78350F" />
            </mesh>
            <mesh position={[0, 0, 0.02]}>
              <boxGeometry args={[0.84, 0.48, 0.03]} />
              <meshStandardMaterial color={idx === 0 ? '#FDA4AF' : '#7DD3FC'} />
            </mesh>
          </group>
        ))}
      </group>

      {/* 4. Seasonal Tet Apricot Blossom & Lanterns near Entrance */}
      <group
        ref={(el) => {
          upgradeRefs.current['item_seasonal_tet'] = el;
        }}
        position={[-1.12, 0.05, halfDepth - 0.75]}
        visible={false}
      >
        <mesh position={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.24, 0.18, 0.38, 10]} />
          <meshStandardMaterial color="#DC2626" />
        </mesh>
        <mesh position={[0, 0.6, 0]}>
          <cylinderGeometry args={[0.05, 0.07, 0.5, 8]} />
          <meshStandardMaterial color="#78350F" />
        </mesh>
        <mesh position={[0, 0.96, 0]}>
          <dodecahedronGeometry args={[0.4, 0]} />
          <meshStandardMaterial color="#FACC15" emissive="#F59E0B" emissiveIntensity={0.3} />
        </mesh>
        <mesh position={[2.24, 0.92, 0]}>
          <sphereGeometry args={[0.2, 10, 10]} />
          <meshStandardMaterial color="#EF4444" emissive="#DC2626" emissiveIntensity={0.4} />
        </mesh>
      </group>

      {/* 5. Espresso Coffee Machine Bar in Cross-Corridor */}
      <group
        ref={(el) => {
          upgradeRefs.current['item_coffee_machine'] = el;
        }}
        position={[props.coffeeMachine.x, 0.05, props.coffeeMachine.z]}
        visible={false}
      >
        <mesh position={[0, 0.42, 0]}>
          <boxGeometry args={[0.62, 0.84, 0.48]} />
          <meshStandardMaterial color="#78350F" />
        </mesh>
        <mesh position={[0, 1.02, 0]}>
          <boxGeometry args={[0.44, 0.38, 0.34]} />
          <meshStandardMaterial color="#1E293B" />
        </mesh>
        <mesh position={[0.14, 1.05, 0.18]}>
          <boxGeometry args={[0.08, 0.06, 0.02]} />
          <meshStandardMaterial
            color="#FDE047"
            emissive="#F59E0B"
            emissiveIntensity={0.6 * lightCfg.screenEmissiveBoost}
          />
        </mesh>
      </group>

      {/* 6. Vending Machine in Cross-Corridor (glass front facing +Z) */}
      <group
        ref={(el) => {
          upgradeRefs.current['item_vending_machine'] = el;
        }}
        position={[props.vendingMachine.x, 0.05, props.vendingMachine.z]}
        visible={false}
      >
        <mesh position={[0, 0.75, 0]}>
          <boxGeometry args={[0.68, 1.5, 0.56]} />
          <meshStandardMaterial color="#DC2626" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.86, 0.29]}>
          <boxGeometry args={[0.44, 0.84, 0.03]} />
          <meshStandardMaterial
            color="#E0F2FE"
            emissive="#38BDF8"
            emissiveIntensity={0.45 * lightCfg.lampEmissiveBoost}
          />
        </mesh>
      </group>

      {/* 7. CEO Executive Desk Corner (East Alcove) */}
      <group
        ref={(el) => {
          upgradeRefs.current['item_ceo_desk'] = el;
        }}
        position={[props.ceoDesk.x, 0.05, props.ceoDesk.z]}
        visible={false}
      >
        {/* Mahogany Desk + Gold Trim */}
        <mesh position={[0, 0.4, 0]}>
          <boxGeometry args={[1.46, 0.76, 0.86]} />
          <meshStandardMaterial color="#5C2D16" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.8, 0]}>
          <boxGeometry args={[1.54, 0.07, 0.92]} />
          <meshStandardMaterial color="#78350F" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.74, 0.44]}>
          <boxGeometry args={[1.48, 0.06, 0.03]} />
          <meshStandardMaterial color="#FBBF24" emissive="#D97706" emissiveIntensity={0.28} />
        </mesh>
        {/* CEO Nameplate */}
        <mesh position={[0, 0.9, 0.34]}>
          <boxGeometry args={[0.38, 0.11, 0.08]} />
          <meshStandardMaterial color="#FBBF24" emissive="#D97706" emissiveIntensity={0.35} />
        </mesh>
        {/* Golden Globe */}
        <mesh position={[0.5, 0.92, -0.14]}>
          <cylinderGeometry args={[0.08, 0.1, 0.08, 10]} />
          <meshStandardMaterial color="#1E293B" />
        </mesh>
        <mesh position={[0.5, 1.07, -0.14]}>
          <sphereGeometry args={[0.14, 12, 12]} />
          <meshStandardMaterial color="#FBBF24" emissive="#D97706" emissiveIntensity={0.25} />
        </mesh>
        {/* Emerald Banker Lamp */}
        <mesh position={[-0.52, 0.92, -0.16]}>
          <cylinderGeometry args={[0.03, 0.06, 0.22, 8]} />
          <meshStandardMaterial color="#F59E0B" />
        </mesh>
        <mesh position={[-0.52, 1.06, -0.16]}>
          <boxGeometry args={[0.24, 0.09, 0.12]} />
          <meshStandardMaterial
            color="#10B981"
            emissive="#059669"
            emissiveIntensity={0.6 * lightCfg.lampEmissiveBoost}
          />
        </mesh>
        <mesh position={[-0.52, 0.84, -0.12]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.26, 14]} />
          <meshBasicMaterial
            color="#FDE047"
            transparent
            opacity={lightCfg.fixturesLit ? 0.3 : 0.08}
          />
        </mesh>
        {/* Executive High-Back Chair behind Desk */}
        <mesh position={[0, 0.42, -0.62]}>
          <boxGeometry args={[0.48, 0.1, 0.48]} />
          <meshStandardMaterial color="#065F46" />
        </mesh>
        <mesh position={[0, 0.8, -0.82]}>
          <boxGeometry args={[0.46, 0.72, 0.1]} />
          <meshStandardMaterial color="#065F46" />
        </mesh>
      </group>

      {/* 8. Mid-Autumn Star Lantern & Tea Table */}
      <group
        ref={(el) => {
          upgradeRefs.current['item_mid_autumn'] = el;
        }}
        position={[props.midAutumnDecor.x, 0.05, props.midAutumnDecor.z]}
        visible={false}
      >
        {/* Low Wooden Tea Table */}
        <mesh position={[0, 0.26, 0]}>
          <boxGeometry args={[0.78, 0.5, 0.64]} />
          <meshStandardMaterial color="#92400E" roughness={0.65} />
        </mesh>
        {/* Mooncake Box & Teapot */}
        <mesh position={[-0.14, 0.55, 0]}>
          <boxGeometry args={[0.26, 0.08, 0.22]} />
          <meshStandardMaterial color="#DC2626" />
        </mesh>
        <mesh position={[0.16, 0.56, 0.04]}>
          <cylinderGeometry args={[0.09, 0.11, 0.12, 10]} />
          <meshStandardMaterial color="#F59E0B" />
        </mesh>
        {/* Lantern Bamboo Pole & Glowing Star/Moon Lanterns */}
        <mesh position={[0.26, 0.9, -0.2]}>
          <cylinderGeometry args={[0.03, 0.04, 1.35, 8]} />
          <meshStandardMaterial color="#78350F" />
        </mesh>
        <mesh position={[0.04, 1.48, -0.2]}>
          <octahedronGeometry args={[0.2, 0]} />
          <meshStandardMaterial
            color="#FACC15"
            emissive="#F59E0B"
            emissiveIntensity={0.75 * lightCfg.lampEmissiveBoost}
          />
        </mesh>
        <mesh position={[-0.22, 1.32, -0.18]}>
          <sphereGeometry args={[0.13, 10, 10]} />
          <meshStandardMaterial
            color="#EF4444"
            emissive="#DC2626"
            emissiveIntensity={0.65 * lightCfg.lampEmissiveBoost}
          />
        </mesh>
      </group>

      {/* 9. Glowing Christmas Pine Tree */}
      <group
        ref={(el) => {
          upgradeRefs.current['item_christmas_tree'] = el;
        }}
        position={[props.christmasTree.x, 0.05, props.christmasTree.z]}
        visible={false}
      >
        <mesh position={[0, 0.18, 0]}>
          <cylinderGeometry args={[0.22, 0.16, 0.34, 10]} />
          <meshStandardMaterial color="#DC2626" />
        </mesh>
        <mesh position={[0, 0.62, 0]}>
          <coneGeometry args={[0.42, 0.62, 10]} />
          <meshStandardMaterial color="#166534" roughness={0.75} />
        </mesh>
        <mesh position={[0, 0.98, 0]}>
          <coneGeometry args={[0.33, 0.54, 10]} />
          <meshStandardMaterial color="#15803D" roughness={0.72} />
        </mesh>
        <mesh position={[0, 1.3, 0]}>
          <coneGeometry args={[0.23, 0.42, 10]} />
          <meshStandardMaterial color="#22C55E" roughness={0.7} />
        </mesh>
        {/* Star Topper */}
        <mesh position={[0, 1.58, 0]}>
          <octahedronGeometry args={[0.13, 0]} />
          <meshStandardMaterial
            color="#FDE047"
            emissive="#FBBF24"
            emissiveIntensity={0.85 * lightCfg.lampEmissiveBoost}
          />
        </mesh>
        {/* Glowing Baubles */}
        {[
          [0.24, 0.6, 0.18, '#F43F5E'],
          [-0.22, 0.72, 0.16, '#FBBF24'],
          [0.18, 1.0, 0.16, '#38BDF8'],
          [-0.16, 1.12, -0.14, '#F43F5E'],
          [0.14, 0.92, -0.2, '#FBBF24'],
        ].map(([ox, oy, oz, col], idx) => (
          <mesh key={`bauble_${idx}`} position={[ox as number, oy as number, oz as number]}>
            <sphereGeometry args={[0.055, 8, 8]} />
            <meshStandardMaterial
              color={col as string}
              emissive={col as string}
              emissiveIntensity={0.55 * lightCfg.lampEmissiveBoost}
            />
          </mesh>
        ))}
      </group>

      {/* 10. VIP Honor Red & Gold Carpet from Entrance Canopy */}
      <group
        ref={(el) => {
          upgradeRefs.current['item_vip_red_carpet'] = el;
        }}
        visible={false}
      >
        <mesh position={[0, 0.055, (halfDepth + 1.65) / 2]}>
          <boxGeometry args={[1.64, 0.014, halfDepth - 1.85]} />
          <meshStandardMaterial color="#FBBF24" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.059, (halfDepth + 1.65) / 2]}>
          <boxGeometry args={[1.36, 0.014, halfDepth - 1.98]} />
          <meshStandardMaterial color="#B91C1C" roughness={0.88} />
        </mesh>
        <mesh position={[0, 0.066, halfDepth - 1.45]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
          <ringGeometry args={[0.16, 0.28, 4]} />
          <meshStandardMaterial color="#FDE047" emissive="#F59E0B" emissiveIntensity={0.25} />
        </mesh>
        {/* Golden Crown Crest on Entrance Canopy */}
        <mesh position={[0, 1.54, halfDepth + 0.16]}>
          <octahedronGeometry args={[0.14, 0]} />
          <meshStandardMaterial
            color="#FDE047"
            emissive="#F59E0B"
            emissiveIntensity={0.75 * lightCfg.lampEmissiveBoost}
          />
        </mesh>
      </group>

      {/* 11. Feng Shui Mini Koi Pond in West Cross-Corridor */}
      <group
        ref={(el) => {
          upgradeRefs.current['item_koi_pond'] = el;
        }}
        position={[props.koiPond.x, 0.05, props.koiPond.z]}
        visible={false}
      >
        <mesh position={[0, 0.12, 0]}>
          <boxGeometry args={[0.9, 0.24, 0.66]} />
          <meshStandardMaterial color="#57534E" roughness={0.72} />
        </mesh>
        <mesh position={[0, 0.21, 0]}>
          <boxGeometry args={[0.78, 0.1, 0.54]} />
          <meshStandardMaterial color="#78350F" roughness={0.68} />
        </mesh>
        {/* Glowing Pond Water */}
        <mesh position={[0, 0.255, 0]}>
          <boxGeometry args={[0.72, 0.03, 0.48]} />
          <meshStandardMaterial
            color="#38BDF8"
            emissive="#0284C7"
            emissiveIntensity={0.45 * lightCfg.lampEmissiveBoost}
            transparent
            opacity={0.85}
            roughness={0.2}
          />
        </mesh>
        {/* Corner Rocks & Lotus Leaf */}
        <mesh position={[-0.28, 0.28, -0.16]}>
          <dodecahedronGeometry args={[0.09, 0]} />
          <meshStandardMaterial color="#94A3B8" />
        </mesh>
        <mesh position={[0.26, 0.28, 0.14]}>
          <dodecahedronGeometry args={[0.08, 0]} />
          <meshStandardMaterial color="#64748B" />
        </mesh>
        <mesh position={[-0.08, 0.275, 0.06]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.11, 12]} />
          <meshStandardMaterial color="#16A34A" />
        </mesh>
        <mesh position={[-0.08, 0.31, 0.06]}>
          <sphereGeometry args={[0.045, 8, 8]} />
          <meshStandardMaterial color="#F472B6" emissive="#EC4899" emissiveIntensity={0.22} />
        </mesh>
        {/* Swimming Koi Fish Group */}
        <group ref={koiSwimRef} position={[0, 0.265, 0]}>
          <mesh position={[0.2, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <capsuleGeometry args={[0.028, 0.08, 4, 8]} />
            <meshStandardMaterial color="#F97316" emissive="#EA580C" emissiveIntensity={0.25} />
          </mesh>
          <mesh position={[-0.16, 0, 0.12]} rotation={[0, -0.6, 0]}>
            <capsuleGeometry args={[0.025, 0.075, 4, 8]} />
            <meshStandardMaterial color="#FBBF24" emissive="#D97706" emissiveIntensity={0.25} />
          </mesh>
          <mesh position={[-0.06, 0, -0.16]} rotation={[0, 2.2, 0]}>
            <capsuleGeometry args={[0.024, 0.07, 4, 8]} />
            <meshStandardMaterial color="#EF4444" emissive="#DC2626" emissiveIntensity={0.22} />
          </mesh>
        </group>
      </group>

      {/* 12. Financial Empire Golden Trophy Pedestal */}
      <group
        ref={(el) => {
          upgradeRefs.current['item_entrepreneur_trophy'] = el;
        }}
        position={[props.entrepreneurTrophy.x, 0.05, props.entrepreneurTrophy.z]}
        visible={false}
      >
        <mesh position={[0, 0.34, 0]}>
          <boxGeometry args={[0.68, 0.68, 0.62]} />
          <meshStandardMaterial color="#0F172A" roughness={0.42} />
        </mesh>
        <mesh position={[0, 0.7, 0]}>
          <boxGeometry args={[0.74, 0.06, 0.68]} />
          <meshStandardMaterial color="#FBBF24" emissive="#D97706" emissiveIntensity={0.25} />
        </mesh>
        {/* Golden Cup & Wings */}
        <mesh position={[0, 0.84, 0]}>
          <cylinderGeometry args={[0.14, 0.18, 0.18, 12]} />
          <meshStandardMaterial color="#D97706" metalness={0.35} roughness={0.3} />
        </mesh>
        <mesh position={[0, 1.06, 0]}>
          <cylinderGeometry args={[0.2, 0.1, 0.28, 12]} />
          <meshStandardMaterial color="#FBBF24" emissive="#F59E0B" emissiveIntensity={0.3} />
        </mesh>
        {[-0.22, 0.22].map((wx, idx) => (
          <mesh key={`wing_${idx}`} position={[wx, 1.08, 0]} rotation={[0, 0, idx === 0 ? 0.35 : -0.35]}>
            <boxGeometry args={[0.12, 0.26, 0.05]} />
            <meshStandardMaterial color="#FDE047" emissive="#F59E0B" emissiveIntensity={0.35} />
          </mesh>
        ))}
        <mesh position={[0, 1.32, 0]}>
          <octahedronGeometry args={[0.13, 0]} />
          <meshStandardMaterial
            color="#FDE047"
            emissive="#FBBF24"
            emissiveIntensity={0.85 * lightCfg.lampEmissiveBoost}
          />
        </mesh>
        {lightCfg.fixturesLit && (
          <mesh position={[0, 0.74, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.32, 16]} />
            <meshBasicMaterial color="#FDE047" transparent opacity={0.26} />
          </mesh>
        )}
      </group>

      {/* 13. Cyber Neon Treasury Lighting Strips */}
      <group
        ref={(el) => {
          upgradeRefs.current['item_cyber_neon_treasury'] = el;
        }}
        visible={false}
      >
        {/* Twin Neon Light Bars on Treasury North Wall */}
        <mesh position={[(activeLayout.spineHalfWidth + halfWidth) / 2, 1.82, -halfDepth + 0.05]}>
          <boxGeometry args={[halfWidth - activeLayout.spineHalfWidth - 0.6, 0.06, 0.06]} />
          <meshStandardMaterial
            color="#22D3EE"
            emissive="#06B6D4"
            emissiveIntensity={1.15 * lightCfg.screenEmissiveBoost}
          />
        </mesh>
        <mesh position={[(activeLayout.spineHalfWidth + halfWidth) / 2, 1.72, -halfDepth + 0.05]}>
          <boxGeometry args={[halfWidth - activeLayout.spineHalfWidth - 0.9, 0.045, 0.05]} />
          <meshStandardMaterial
            color="#F472B6"
            emissive="#EC4899"
            emissiveIntensity={1.0 * lightCfg.screenEmissiveBoost}
          />
        </mesh>
        {/* Floor Cyan Neon Track in front of Server Racks */}
        <mesh position={[4.35, 0.056, props.serverRacks[0].z + 0.46]}>
          <boxGeometry args={[3.7, 0.02, 0.08]} />
          <meshStandardMaterial
            color="#22D3EE"
            emissive="#06B6D4"
            emissiveIntensity={0.95 * lightCfg.screenEmissiveBoost}
          />
        </mesh>
        {/* Overhead Neon Crown Strip on Cable Bridge */}
        <mesh position={[4.35, 1.84, props.serverRacks[0].z + 0.1]}>
          <boxGeometry args={[3.5, 0.05, 0.05]} />
          <meshStandardMaterial
            color="#E879F9"
            emissive="#D946EF"
            emissiveIntensity={0.95 * lightCfg.screenEmissiveBoost}
          />
        </mesh>
      </group>

      {/* Keep reference consistency for counter top accent on Reception Counter when desk lamp unlocked */}
      {receptionWs && (
        <group
          ref={(el) => {
            lampRefs.current[receptionWs.staffIndex] = el;
          }}
          position={[props.receptionCounter.x - 0.15, 1.01, props.receptionCounter.z + 0.52]}
          visible={false}
        >
          <mesh position={[0, 0.16, 0]}>
            <cylinderGeometry args={[0.025, 0.05, 0.32, 8]} />
            <meshStandardMaterial color="#334155" />
          </mesh>
          <mesh position={[0, 0.34, -0.04]}>
            <coneGeometry args={[0.13, 0.15, 10]} />
            <meshStandardMaterial
              color="#FBBF24"
              emissive="#F59E0B"
              emissiveIntensity={0.75 * lightCfg.lampEmissiveBoost}
            />
          </mesh>
          <mesh position={[0, 0.015, -0.04]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.26, 14]} />
            <meshBasicMaterial
              color="#FDE047"
              transparent
              opacity={lightCfg.fixturesLit ? 0.3 : 0.08}
            />
          </mesh>
        </group>
      )}
    </group>
  );
});

function SwivelChair({
  position,
  rotationY,
  color,
  castShadow = false,
  headrestRef,
}: {
  position: [number, number, number];
  rotationY: number;
  color: string;
  castShadow?: boolean;
  headrestRef?: (el: THREE.Group | null) => void;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.24, 0.28, 0.05, 10]} />
        <meshStandardMaterial color="#1E293B" roughness={0.35} metalness={0.4} />
      </mesh>
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 0.24, 8]} />
        <meshStandardMaterial color="#475569" roughness={0.3} metalness={0.5} />
      </mesh>
      <mesh position={[0, 0.34, 0]} castShadow={castShadow}>
        <boxGeometry args={[0.42, 0.09, 0.42]} />
        <meshStandardMaterial color={color} roughness={0.65} />
      </mesh>
      <mesh position={[0, 0.62, 0.18]} castShadow={castShadow}>
        <boxGeometry args={[0.4, 0.48, 0.08]} />
        <meshStandardMaterial color={color} roughness={0.65} />
      </mesh>
      {/* Shop-unlockable Ergonomic Headrest */}
      <group ref={headrestRef} visible={false}>
        <mesh position={[0, 0.92, 0.2]}>
          <boxGeometry args={[0.3, 0.18, 0.08]} />
          <meshStandardMaterial color="#2563EB" />
        </mesh>
        <mesh position={[0, 0.85, 0.2]}>
          <boxGeometry args={[0.34, 0.05, 0.09]} />
          <meshStandardMaterial color="#F59E0B" />
        </mesh>
      </group>
    </group>
  );
}

function WalnutWorkDesk({
  position,
  accent,
  binderColor,
  dualMonitor = false,
  lampBoost = 1,
  screenBoost = 1,
  fixturesLit = false,
  screenBlueTex = null,
  screenEmeraldTex = null,
  contactShadowTex = null,
  castShadow = false,
  lampRef,
}: {
  position: [number, number, number];
  accent: string;
  binderColor: string;
  dualMonitor?: boolean;
  lampBoost?: number;
  screenBoost?: number;
  fixturesLit?: boolean;
  screenBlueTex?: THREE.CanvasTexture | null;
  screenEmeraldTex?: THREE.CanvasTexture | null;
  contactShadowTex?: THREE.CanvasTexture | null;
  castShadow?: boolean;
  lampRef?: (el: THREE.Group | null) => void;
}) {
  return (
    <group position={position}>
      {contactShadowTex && (
        <ContactShadowDecal
          tex={contactShadowTex}
          position={[0, 0.004, 0]}
          width={1.76}
          depth={1.08}
          opacity={0.42}
        />
      )}
      {/* Rich Walnut Tabletop */}
      <mesh position={[0, 0.72, 0]} castShadow={castShadow} receiveShadow={castShadow}>
        <boxGeometry args={[1.42, 0.08, 0.74]} />
        <meshStandardMaterial color="#6D3B1A" roughness={0.58} />
      </mesh>
      {/* Charcoal Steel Legs */}
      {[
        [-0.64, -0.31],
        [-0.64, 0.31],
      ].map(([lx, lz], idx) => (
        <mesh key={idx} position={[lx, 0.36, lz]} castShadow={castShadow}>
          <boxGeometry args={[0.07, 0.72, 0.07]} />
          <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.45} />
        </mesh>
      ))}
      {/* Right Side Drawer Pedestal */}
      <mesh position={[0.48, 0.35, 0]} castShadow={castShadow}>
        <boxGeometry args={[0.4, 0.68, 0.68]} />
        <meshStandardMaterial color="#475569" roughness={0.5} metalness={0.2} />
      </mesh>
      {[0.2, 0.48].map((dy, idx) => (
        <mesh key={idx} position={[0.48, dy, 0.35]}>
          <boxGeometry args={[0.18, 0.04, 0.03]} />
          <meshStandardMaterial color="#E2E8F0" roughness={0.25} metalness={0.65} />
        </mesh>
      ))}

      {dualMonitor ? (
        <>
          <mesh position={[-0.28, 0.94, -0.18]} rotation={[-0.1, 0.18, 0]} castShadow={castShadow}>
            <boxGeometry args={[0.44, 0.3, 0.04]} />
            <meshStandardMaterial color="#1E293B" roughness={0.4} metalness={0.25} />
          </mesh>
          <mesh position={[-0.28, 0.94, -0.155]} rotation={[-0.1, 0.18, 0]}>
            <boxGeometry args={[0.38, 0.24, 0.02]} />
            <meshStandardMaterial
              map={screenBlueTex ?? undefined}
              emissiveMap={screenBlueTex ?? undefined}
              color="#FFFFFF"
              emissive="#FFFFFF"
              emissiveIntensity={(fixturesLit ? 0.75 : 0.45) * screenBoost}
              roughness={0.25}
            />
          </mesh>
          <mesh position={[0.16, 0.94, -0.18]} rotation={[-0.1, -0.18, 0]} castShadow={castShadow}>
            <boxGeometry args={[0.44, 0.3, 0.04]} />
            <meshStandardMaterial color="#1E293B" roughness={0.4} metalness={0.25} />
          </mesh>
          <mesh position={[0.16, 0.94, -0.155]} rotation={[-0.1, -0.18, 0]}>
            <boxGeometry args={[0.38, 0.24, 0.02]} />
            <meshStandardMaterial
              map={screenEmeraldTex ?? undefined}
              emissiveMap={screenEmeraldTex ?? undefined}
              color="#FFFFFF"
              emissive="#FFFFFF"
              emissiveIntensity={(fixturesLit ? 0.75 : 0.45) * screenBoost}
              roughness={0.25}
            />
          </mesh>
          {fixturesLit && (
            <mesh position={[-0.06, 0.766, 0.04]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.38, 16]} />
              <meshBasicMaterial color="#38BDF8" transparent opacity={0.2} />
            </mesh>
          )}
        </>
      ) : (
        <>
          {/* Laptop centered in front of the seat (x = -0.08, screen facing +Z) */}
          <mesh position={[-0.08, 0.78, -0.02]}>
            <boxGeometry args={[0.44, 0.03, 0.28]} />
            <meshStandardMaterial
              color="#334155"
              emissive={fixturesLit ? '#1E3A8A' : '#000000'}
              emissiveIntensity={fixturesLit ? 0.35 : 0}
              roughness={0.4}
              metalness={0.35}
            />
          </mesh>
          <mesh position={[-0.08, 0.92, -0.16]} rotation={[-0.22, 0, 0]} castShadow={castShadow}>
            <boxGeometry args={[0.44, 0.28, 0.03]} />
            <meshStandardMaterial color="#1E293B" roughness={0.4} metalness={0.25} />
          </mesh>
          <mesh position={[-0.08, 0.92, -0.14]} rotation={[-0.22, 0, 0]}>
            <boxGeometry args={[0.38, 0.22, 0.02]} />
            <meshStandardMaterial
              map={screenBlueTex ?? undefined}
              emissiveMap={screenBlueTex ?? undefined}
              color="#FFFFFF"
              emissive="#FFFFFF"
              emissiveIntensity={(fixturesLit ? 0.75 : 0.45) * screenBoost}
              roughness={0.25}
            />
          </mesh>
          {fixturesLit && (
            <mesh position={[-0.08, 0.766, 0.08]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.3, 14]} />
              <meshBasicMaterial color="#60A5FA" transparent opacity={0.18} />
            </mesh>
          )}
        </>
      )}

      {/* Colorful File Binders */}
      <mesh position={[-0.54, 0.9, -0.14]}>
        <boxGeometry args={[0.1, 0.28, 0.22]} />
        <meshStandardMaterial color={binderColor} />
      </mesh>
      <mesh position={[-0.42, 0.88, -0.14]}>
        <boxGeometry args={[0.09, 0.24, 0.22]} />
        <meshStandardMaterial color="#FFFFFF" />
      </mesh>

      {/* Coffee Mug */}
      <mesh position={[0.48, 0.82, 0.14]}>
        <cylinderGeometry args={[0.065, 0.055, 0.12, 10]} />
        <meshStandardMaterial color={accent} />
      </mesh>

      {/* Shop-unlockable Warm LED Desk Lamp */}
      <group ref={lampRef} position={[-0.54, 0.76, 0.16]} visible={false}>
        <mesh position={[0, 0.16, 0]}>
          <cylinderGeometry args={[0.025, 0.05, 0.32, 8]} />
          <meshStandardMaterial color="#334155" />
        </mesh>
        <mesh position={[0, 0.34, -0.04]}>
          <coneGeometry args={[0.13, 0.15, 10]} />
          <meshStandardMaterial
            color="#FBBF24"
            emissive="#F59E0B"
            emissiveIntensity={0.75 * lampBoost}
          />
        </mesh>
        <mesh position={[0, 0.015, -0.04]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.26, 14]} />
          <meshBasicMaterial color="#FDE047" transparent opacity={fixturesLit ? 0.3 : 0.08} />
        </mesh>
      </group>
    </group>
  );
}

function WallSconce({
  position,
  rotationY = 0,
  lit,
}: {
  position: [number, number, number];
  rotationY?: number;
  lit: boolean;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[0.16, 0.08, 0.06]} />
        <meshStandardMaterial color="#B45309" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.06, 0.05]}>
        <cylinderGeometry args={[0.09, 0.12, 0.12, 10]} />
        <meshStandardMaterial
          color={lit ? '#FEF08A' : '#FFFBEB'}
          emissive={lit ? '#F59E0B' : '#000000'}
          emissiveIntensity={lit ? 1.65 : 0}
        />
      </mesh>
      {lit && (
        <mesh position={[0, 0.04, 0.02]}>
          <circleGeometry args={[0.36, 14]} />
          <meshBasicMaterial color="#FDE68A" transparent opacity={0.3} />
        </mesh>
      )}
    </group>
  );
}

function ContactShadowDecal({
  tex,
  position,
  width,
  depth,
  opacity = 0.4,
}: {
  tex: THREE.CanvasTexture | null;
  position: [number, number, number];
  width: number;
  depth: number;
  opacity?: number;
}) {
  if (!tex) return null;
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
      <planeGeometry args={[width, depth]} />
      <meshBasicMaterial map={tex} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

function PottedPlant({
  position,
  potColor,
  phaseOffset = 0,
  shadowTex = null,
  castShadow = false,
}: {
  position: [number, number, number];
  potColor: string;
  phaseOffset?: number;
  shadowTex?: THREE.CanvasTexture | null;
  castShadow?: boolean;
}) {
  const foliageRef = useRef<THREE.Group>(null);
  const clockRef = useRef(phaseOffset);

  useFrame((_, rawDt) => {
    if (!foliageRef.current) return;
    clockRef.current += Math.min(0.05, Math.max(0.001, rawDt));
    foliageRef.current.rotation.z = Math.sin(clockRef.current * 0.95) * 0.028;
    foliageRef.current.rotation.x = Math.cos(clockRef.current * 0.72) * 0.02;
  });

  return (
    <group position={position}>
      {shadowTex && (
        <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
          <planeGeometry args={[0.82, 0.82]} />
          <meshBasicMaterial map={shadowTex} transparent opacity={0.42} depthWrite={false} />
        </mesh>
      )}
      <mesh position={[0, 0.2, 0]} castShadow={castShadow}>
        <cylinderGeometry args={[0.25, 0.18, 0.4, 12]} />
        <meshStandardMaterial color={potColor} roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.39, 0]}>
        <cylinderGeometry args={[0.23, 0.23, 0.04, 12]} />
        <meshStandardMaterial color="#451A03" />
      </mesh>
      <group ref={foliageRef}>
        <mesh position={[0, 0.58, 0]} castShadow={castShadow}>
          <dodecahedronGeometry args={[0.34, 0]} />
          <meshStandardMaterial color="#15803D" roughness={0.72} />
        </mesh>
        <mesh position={[-0.14, 0.74, 0.08]} castShadow={castShadow}>
          <dodecahedronGeometry args={[0.22, 0]} />
          <meshStandardMaterial color="#22C55E" roughness={0.72} />
        </mesh>
        <mesh position={[0.14, 0.8, -0.05]} castShadow={castShadow}>
          <dodecahedronGeometry args={[0.2, 0]} />
          <meshStandardMaterial color="#4ADE80" roughness={0.72} />
        </mesh>
      </group>
    </group>
  );
}
