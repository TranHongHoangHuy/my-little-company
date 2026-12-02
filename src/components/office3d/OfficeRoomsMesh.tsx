import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { INTERIOR_WALLS, ROOM_ZONES } from '../../simulation/officeLayout';
import {
  computeTreasuryLedLevel,
  computeVaultStackCount,
  type OfficeSimulationWorld,
} from '../../simulation/officeWorld';

interface OfficeRoomsMeshProps {
  world: OfficeSimulationWorld;
}

const WALL_HEIGHT = 1.05;
const WALL_THICKNESS = 0.16;

const CASH_SLOTS: ReadonlyArray<{ x: number; y: number; z: number }> = (() => {
  const slots: Array<{ x: number; y: number; z: number }> = [];
  // 3 shelves (y), 4 columns (z), 2 stacks deep (x) = 24 stacks
  const ys = [0.46, 0.92, 1.38];
  const zs = [2.95, 3.38, 3.82, 4.25];
  const xs = [3.82, 4.22];
  for (const y of ys) {
    for (const z of zs) {
      for (const x of xs) {
        slots.push({ x, y, z });
      }
    }
  }
  return slots;
})();

export function OfficeRoomsMesh({ world }: OfficeRoomsMeshProps) {
  const vaultShelfRef = useRef<THREE.Group>(null);
  const cashSlotRefs = useRef<Array<THREE.Group | null>>([]);
  const ledMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const queueDocRefs = useRef<Array<THREE.Mesh | null>>([]);

  const wallSegments = useMemo(
    () =>
      INTERIOR_WALLS.map((w, idx) => {
        const dx = w.x2 - w.x1;
        const dz = w.z2 - w.z1;
        const len = Math.hypot(dx, dz);
        const cx = (w.x1 + w.x2) / 2;
        const cz = (w.z1 + w.z2) / 2;
        const isHorizontal = Math.abs(dx) > Math.abs(dz);
        return {
          key: `wall_${idx}`,
          cx,
          cz,
          sx: isHorizontal ? len : WALL_THICKNESS,
          sz: isHorizontal ? WALL_THICKNESS : len,
        };
      }),
    []
  );

  useFrame(() => {
    // 1. Update Vault Cash Shelf spring bounce + stack count visibility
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

    // 2. Update Treasury Server LEDs based on digitalBalance & active pulse
    const ledLevel = computeTreasuryLedLevel(world.digitalBalance);
    const pulse = world.treasuryPulse;
    for (let rack = 0; rack < 3; rack++) {
      for (let bar = 0; bar < 5; bar++) {
        const mesh = ledMeshRefs.current[rack * 5 + bar];
        if (!mesh) continue;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const isLit = bar < ledLevel;
        if (isLit) {
          mat.color.set(bar >= 3 ? '#34D399' : '#38BDF8');
          mat.emissive.set(bar >= 3 ? '#10B981' : '#0EA5E9');
          mat.emissiveIntensity = 0.75 + pulse * 1.1;
        } else {
          mat.color.set('#334155');
          mat.emissive.set('#0F172A');
          mat.emissiveIntensity = pulse * 0.3;
        }
      }
    }

    // 3. Reception tray pending document stack
    const pendingDocs = Math.min(6, world.queuedJobCount + world.activeJobCount);
    for (let i = 0; i < queueDocRefs.current.length; i++) {
      const doc = queueDocRefs.current[i];
      if (doc) doc.visible = i < pendingDocs;
    }
  });

  return (
    <group>
      {/* Diorama Base Plinth */}
      <mesh position={[0, -0.35, 0]}>
        <boxGeometry args={[14.2, 0.7, 16.0]} />
        <meshStandardMaterial color="#CBD5E1" roughness={0.85} />
      </mesh>
      <mesh position={[0, -0.02, 0]}>
        <boxGeometry args={[13.6, 0.08, 15.4]} />
        <meshStandardMaterial color="#F8FAFC" roughness={0.9} />
      </mesh>

      {/* 4 Functional Room Floor Zones */}
      {Object.entries(ROOM_ZONES).map(([id, zone]) => {
        const w = zone.maxX - zone.minX;
        const d = zone.maxZ - zone.minZ;
        const cx = (zone.minX + zone.maxX) / 2;
        const cz = (zone.minZ + zone.maxZ) / 2;
        return (
          <mesh key={id} position={[cx, 0.025, cz]}>
            <boxGeometry args={[w, 0.05, d]} />
            <meshStandardMaterial color={zone.color} roughness={0.88} />
          </mesh>
        );
      })}

      {/* Outer North & West Cutaway Backdrop Walls (never obscure isometric camera at +X, +Z) */}
      <mesh position={[0, 0.9, -7.35]}>
        <boxGeometry args={[13.5, 1.8, 0.24]} />
        <meshStandardMaterial color="#E2E8F0" roughness={0.8} />
      </mesh>
      <mesh position={[-6.72, 0.9, 0]}>
        <boxGeometry args={[0.24, 1.8, 14.94]} />
        <meshStandardMaterial color="#E2E8F0" roughness={0.8} />
      </mesh>

      {/* Interior Low Partition Walls */}
      {wallSegments.map((seg) => (
        <group key={seg.key} position={[seg.cx, WALL_HEIGHT / 2 + 0.04, seg.cz]}>
          <mesh>
            <boxGeometry args={[seg.sx, WALL_HEIGHT, seg.sz]} />
            <meshStandardMaterial color="#F1F5F9" roughness={0.75} />
          </mesh>
          <mesh position={[0, WALL_HEIGHT / 2 + 0.02, 0]}>
            <boxGeometry args={[seg.sx + 0.03, 0.05, seg.sz + 0.03]} />
            <meshStandardMaterial color="#CBD5E1" roughness={0.6} />
          </mesh>
        </group>
      ))}

      {/* Entrance Welcome Mat (EXIT) */}
      <mesh position={[0, 0.045, 7.15]}>
        <boxGeometry args={[1.6, 0.02, 0.85]} />
        <meshStandardMaterial color="#3B82F6" roughness={0.9} />
      </mesh>

      {/* ================= 1. RECEPTION (Lễ tân) ================= */}
      <group position={[-3.8, 0.05, 4.1]}>
        {/* Reception Counter */}
        <mesh position={[0.6, 0.45, -0.4]}>
          <boxGeometry args={[0.7, 0.9, 2.2]} />
          <meshStandardMaterial color="#FFFFFF" roughness={0.5} />
        </mesh>
        <mesh position={[0.6, 0.93, -0.4]}>
          <boxGeometry args={[0.8, 0.07, 2.3]} />
          <meshStandardMaterial color="#93C5FD" roughness={0.4} />
        </mesh>
        {/* Reception Computer */}
        <mesh position={[0.55, 1.15, -0.7]}>
          <boxGeometry args={[0.08, 0.36, 0.52]} />
          <meshStandardMaterial color="#1E293B" roughness={0.4} />
        </mesh>
        {/* Pending Queue Document Tray */}
        <mesh position={[0.65, 0.98, 0.15]}>
          <boxGeometry args={[0.38, 0.04, 0.46]} />
          <meshStandardMaterial color="#64748B" />
        </mesh>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <mesh
            key={`qdoc_${i}`}
            ref={(el) => {
              queueDocRefs.current[i] = el;
            }}
            position={[0.65, 1.02 + i * 0.035, 0.15]}
            visible={false}
          >
            <boxGeometry args={[0.28, 0.028, 0.36]} />
            <meshStandardMaterial color="#FFFFFF" />
          </mesh>
        ))}
        {/* Guest Waiting Sofa */}
        <mesh position={[-1.6, 0.25, 1.8]}>
          <boxGeometry args={[1.9, 0.42, 0.78]} />
          <meshStandardMaterial color="#60A5FA" roughness={0.85} />
        </mesh>
        <mesh position={[-1.6, 0.58, 2.08]}>
          <boxGeometry args={[1.9, 0.36, 0.22]} />
          <meshStandardMaterial color="#3B82F6" roughness={0.85} />
        </mesh>
      </group>

      {/* ================= 2. ACCOUNTING (Kế toán) ================= */}
      <group>
        <WorkDesk position={[-4.85, 0.05, -5.35]} accent="#FCD34D" />
        <WorkDesk position={[-2.9, 0.05, -5.35]} accent="#FCD34D" />

        {/* Approval Stamp Station */}
        <group position={[-3.1, 0.05, -2.1]}>
          <mesh position={[0, 0.4, 0]}>
            <boxGeometry args={[1.45, 0.8, 0.72]} />
            <meshStandardMaterial color="#FEF9C3" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.83, 0]}>
            <boxGeometry args={[1.5, 0.06, 0.78]} />
            <meshStandardMaterial color="#F59E0B" roughness={0.5} />
          </mesh>
          {/* Red Stamp Pad */}
          <mesh position={[0.25, 0.89, 0]}>
            <cylinderGeometry args={[0.1, 0.12, 0.1, 12]} />
            <meshStandardMaterial color="#EF4444" roughness={0.4} />
          </mesh>
        </group>

        {/* Filing Cabinets */}
        {[-5.9, -5.15].map((x, idx) => (
          <mesh key={`cab_${idx}`} position={[x, 0.68, -6.55]}>
            <boxGeometry args={[0.62, 1.32, 0.65]} />
            <meshStandardMaterial color="#94A3B8" roughness={0.5} metalness={0.2} />
          </mesh>
        ))}

        {/* Office Printer (Idle Destination) */}
        <group position={[-2.35, 0.05, -6.55]}>
          <mesh position={[0, 0.38, 0]}>
            <boxGeometry args={[0.75, 0.76, 0.6]} />
            <meshStandardMaterial color="#E2E8F0" />
          </mesh>
          <mesh position={[0, 0.9, 0]}>
            <boxGeometry args={[0.62, 0.34, 0.48]} />
            <meshStandardMaterial color="#F8FAFC" />
          </mesh>
          <mesh position={[0, 0.95, 0.25]}>
            <boxGeometry args={[0.38, 0.03, 0.14]} />
            <meshStandardMaterial color="#334155" />
          </mesh>
        </group>
      </group>

      {/* ================= 3. TREASURY (Ngân quỹ) ================= */}
      <group>
        <WorkDesk position={[3.15, 0.05, -2.4]} accent="#FB923C" />

        {/* 3 Server Racks with Dynamic LED Bars */}
        {[3.0, 4.35, 5.7].map((x, rackIdx) => (
          <group key={`rack_${rackIdx}`} position={[x, 0.05, -6.45]}>
            <mesh position={[0, 0.78, 0]}>
              <boxGeometry args={[0.92, 1.56, 0.7]} />
              <meshStandardMaterial color="#1E293B" roughness={0.45} metalness={0.35} />
            </mesh>
            {[0, 1, 2, 3, 4].map((barIdx) => (
              <mesh
                key={`led_${rackIdx}_${barIdx}`}
                ref={(el) => {
                  ledMeshRefs.current[rackIdx * 5 + barIdx] = el;
                }}
                position={[0, 0.32 + barIdx * 0.24, 0.36]}
              >
                <boxGeometry args={[0.56, 0.09, 0.04]} />
                <meshStandardMaterial color="#334155" emissive="#0F172A" emissiveIntensity={0.2} />
              </mesh>
            ))}
          </group>
        ))}
      </group>

      {/* ================= 4. VAULT (Kho tiền) ================= */}
      <group>
        {/* Heavy Steel Safe */}
        <group position={[5.45, 0.05, 5.8]}>
          <mesh position={[0, 0.78, 0]}>
            <boxGeometry args={[1.45, 1.56, 1.35]} />
            <meshStandardMaterial color="#475569" roughness={0.4} metalness={0.5} />
          </mesh>
          <mesh position={[-0.74, 0.82, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.3, 0.3, 0.08, 16]} />
            <meshStandardMaterial color="#CBD5E1" metalness={0.7} roughness={0.25} />
          </mesh>
        </group>

        {/* 3-Tier Cash Display Shelf with Dynamic Cash Bundles & Spring Bounce */}
        <group position={[4.02, 0.05, 3.6]} ref={vaultShelfRef}>
          {/* Shelf Frame */}
          {[0.38, 0.84, 1.3].map((y, idx) => (
            <mesh key={`tier_${idx}`} position={[0, y, 0]}>
              <boxGeometry args={[1.05, 0.06, 2.05]} />
              <meshStandardMaterial color="#94A3B8" metalness={0.3} roughness={0.5} />
            </mesh>
          ))}
          {[
            [-0.48, -0.98],
            [0.48, -0.98],
            [-0.48, 0.98],
            [0.48, 0.98],
          ].map(([px, pz], idx) => (
            <mesh key={`post_${idx}`} position={[px, 0.72, pz]}>
              <boxGeometry args={[0.07, 1.44, 0.07]} />
              <meshStandardMaterial color="#64748B" />
            </mesh>
          ))}

          {/* 24 Pre-allocated Green Cash Bundles */}
          {CASH_SLOTS.map((slot, idx) => (
            <group
              key={`cash_${idx}`}
              ref={(el) => {
                cashSlotRefs.current[idx] = el;
              }}
              position={[slot.x - 4.02, slot.y, slot.z - 3.6]}
              visible={false}
            >
              <mesh>
                <boxGeometry args={[0.3, 0.14, 0.18]} />
                <meshStandardMaterial color="#16A34A" roughness={0.6} />
              </mesh>
              <mesh>
                <boxGeometry args={[0.1, 0.145, 0.185]} />
                <meshStandardMaterial color="#F8FAFC" roughness={0.5} />
              </mesh>
            </group>
          ))}
        </group>
      </group>

      {/* ================= CORRIDOR PROPS & PLANTS ================= */}
      {/* Water Cooler */}
      <group position={[1.0, 0.05, 0.65]}>
        <mesh position={[0, 0.45, 0]}>
          <boxGeometry args={[0.45, 0.9, 0.45]} />
          <meshStandardMaterial color="#F8FAFC" />
        </mesh>
        <mesh position={[0, 1.12, 0]}>
          <cylinderGeometry args={[0.17, 0.17, 0.42, 12]} />
          <meshStandardMaterial color="#60A5FA" transparent opacity={0.75} roughness={0.2} />
        </mesh>
      </group>

      {/* Potted Plants */}
      <PottedPlant position={[-6.05, 0.05, 6.5]} />
      <PottedPlant position={[-6.05, 0.05, -1.6]} />
      <PottedPlant position={[6.05, 0.05, -1.6]} />
      <PottedPlant position={[6.05, 0.05, 1.65]} />
    </group>
  );
}

function WorkDesk({ position, accent }: { position: [number, number, number]; accent: string }) {
  return (
    <group position={position}>
      {/* Tabletop */}
      <mesh position={[0, 0.72, 0]}>
        <boxGeometry args={[1.35, 0.07, 0.72]} />
        <meshStandardMaterial color="#F1D6B8" roughness={0.65} />
      </mesh>
      {/* Legs */}
      {[
        [-0.6, -0.3],
        [0.6, -0.3],
        [-0.6, 0.3],
        [0.6, 0.3],
      ].map(([lx, lz], idx) => (
        <mesh key={idx} position={[lx, 0.36, lz]}>
          <boxGeometry args={[0.07, 0.72, 0.07]} />
          <meshStandardMaterial color="#94A3B8" />
        </mesh>
      ))}
      {/* Laptop */}
      <mesh position={[0, 0.77, -0.05]}>
        <boxGeometry args={[0.42, 0.03, 0.28]} />
        <meshStandardMaterial color="#475569" />
      </mesh>
      <mesh position={[0, 0.91, -0.18]} rotation={[-0.25, 0, 0]}>
        <boxGeometry args={[0.42, 0.28, 0.03]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
      {/* Coffee Mug */}
      <mesh position={[0.45, 0.81, 0.1]}>
        <cylinderGeometry args={[0.06, 0.055, 0.11, 10]} />
        <meshStandardMaterial color={accent} />
      </mesh>
    </group>
  );
}

function PottedPlant({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.24, 0.18, 0.4, 10]} />
        <meshStandardMaterial color="#F97316" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.56, 0]}>
        <dodecahedronGeometry args={[0.32, 0]} />
        <meshStandardMaterial color="#22C55E" roughness={0.75} />
      </mesh>
      <mesh position={[0.12, 0.76, -0.05]}>
        <dodecahedronGeometry args={[0.2, 0]} />
        <meshStandardMaterial color="#4ADE80" roughness={0.75} />
      </mesh>
    </group>
  );
}
