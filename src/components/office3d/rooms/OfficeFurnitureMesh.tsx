import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';

export function SwivelChair({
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

export function WalnutWorkDesk({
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

export function WallSconce({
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

export function ContactShadowDecal({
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

export function PottedPlant({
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
