import { useFrame } from '@react-three/fiber';
import { memo, useRef } from 'react';
import * as THREE from 'three';
import type { StaffAccessory } from '../../domain/types';
import { sampleCharacterPose } from '../../simulation/animator';
import type { AgentSnapshot } from '../../simulation/officeWorld';

interface ChibiCharacterMeshProps {
  agent: AgentSnapshot;
  uniformExec?: boolean;
  customAccessory?: StaffAccessory | null;
  selected?: boolean;
  softShadowTex?: THREE.CanvasTexture | null;
  castShadow?: boolean;
  onSelect?: (staffId: string) => void;
}

const CASH_INDICES = [0, 1, 2, 3, 4, 5];

/**
 * Interpolates between two yaw angles along the shortest circular arc [-PI, PI].
 */
export function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  const clamped = Math.min(1, Math.max(0, alpha));
  return current + diff * clamped;
}

/**
 * Computes vertical eye scale for a natural periodic blink cycle.
 */
export function computeBlinkScale(elapsedSec: number, seedOffset = 0): number {
  const interval = 4.1 + (Math.abs(seedOffset) % 1.9);
  const t = ((elapsedSec + Math.abs(seedOffset) * 0.73) % interval + interval) % interval;
  const blinkDuration = 0.13;
  if (t > blinkDuration) return 1;
  const wave = Math.sin((t / blinkDuration) * Math.PI);
  return 1 - wave * 0.88;
}

function hashAgentSeed(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) % 997;
  }
  return hash / 100;
}

export const ChibiCharacterMesh = memo(function ChibiCharacterMesh({
  agent,
  uniformExec = false,
  customAccessory = null,
  selected = false,
  softShadowTex = null,
  castShadow = false,
  onSelect,
}: ChibiCharacterMeshProps) {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const eyesGroupRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);

  const carryGroupRef = useRef<THREE.Group>(null);
  const cashStackRefs = useRef<Array<THREE.Group | null>>([]);
  const docGroupRef = useRef<THREE.Group>(null);
  const suitcaseRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  const currentYawRef = useRef(agent.rotationY);
  const blinkElapsedRef = useRef(0);
  const blinkSeed = hashAgentSeed(agent.profile.id);

  useFrame((_, rawDt) => {
    const root = rootRef.current;
    if (!root) return;

    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    blinkElapsedRef.current += dt;
    currentYawRef.current = lerpAngle(
      currentYawRef.current,
      agent.rotationY,
      1 - Math.exp(-14 * dt)
    );

    root.position.set(agent.x, 0.05, agent.z);
    root.rotation.y = currentYawRef.current;

    const pose = sampleCharacterPose(agent.animState, agent.animPhase, agent.carryStacks);

    if (bodyRef.current) {
      bodyRef.current.position.y = pose.rootY;
      bodyRef.current.rotation.x = pose.bodyTiltX;
      bodyRef.current.rotation.z = pose.bodyTiltZ;
      if (agent.boopTimer && agent.boopTimer > 0) {
        const p = Math.min(1, agent.boopTimer / 0.28);
        const squash = Math.sin(p * Math.PI * 2) * 0.14 * p;
        bodyRef.current.scale.set(1 + squash, 1 - squash * 1.15, 1 + squash);
      } else if (bodyRef.current.scale.y !== 1) {
        bodyRef.current.scale.set(1, 1, 1);
      }
    }
    if (headRef.current) {
      headRef.current.rotation.x = pose.headPitch;
      headRef.current.rotation.y = pose.headYaw;
    }
    if (eyesGroupRef.current) {
      eyesGroupRef.current.scale.y = computeBlinkScale(blinkElapsedRef.current, blinkSeed);
    }
    if (leftArmRef.current) {
      leftArmRef.current.rotation.x = pose.leftArmX;
      leftArmRef.current.rotation.z = pose.leftArmZ;
    }
    if (rightArmRef.current) {
      rightArmRef.current.rotation.x = pose.rightArmX;
      rightArmRef.current.rotation.z = pose.rightArmZ;
    }
    if (leftLegRef.current) {
      leftLegRef.current.rotation.x = pose.leftLegX;
    }
    if (rightLegRef.current) {
      rightLegRef.current.rotation.x = pose.rightLegX;
    }

    // Carried Money / Documents / Suitcase
    if (carryGroupRef.current) {
      const hasCarry = agent.carriedItem !== null;
      carryGroupRef.current.visible = hasCarry;
      if (hasCarry) {
        const isSuitcase = agent.carriedItem === 'SUITCASE_CASH';
        const isDoc = agent.carriedItem === 'DIGITAL_DOC';
        if (suitcaseRef.current) suitcaseRef.current.visible = isSuitcase;
        if (docGroupRef.current) docGroupRef.current.visible = isDoc;

        for (let i = 0; i < CASH_INDICES.length; i++) {
          const stack = cashStackRefs.current[i];
          if (stack) {
            stack.visible = !isSuitcase && !isDoc && i < agent.carryStacks;
          }
        }
      }
    }

    // Overhead Accounting Approval Ring
    if (ringRef.current) {
      const progress = agent.approvalProgress;
      ringRef.current.visible = progress !== null;
      if (progress !== null) {
        const scale = 0.65 + progress * 0.5;
        ringRef.current.scale.set(scale, scale, 1);
        ringRef.current.rotation.z = progress * Math.PI * 2;
      }
    }
  });

  const { profile } = agent;
  const activeAccessory: StaffAccessory = customAccessory ?? profile.accessory ?? 'none';
  const bottomColor = uniformExec ? '#0F172A' : profile.bottomColor;
  const vestColor = uniformExec ? '#1E3A8A' : profile.vestColor;
  const sleeveColor = uniformExec ? '#1E3A8A' : profile.shirtColor;
  const tieColor = uniformExec ? '#E11D48' : profile.tieColor;
  const badgeRibbonColor = uniformExec ? '#F59E0B' : '#2563EB';

  return (
    <group
      ref={rootRef}
      position={[agent.x, 0.05, agent.z]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.(profile.id);
      }}
    >
      {/* Selected Floor Halo Ring */}
      {selected && (
        <group position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <mesh>
            <ringGeometry args={[0.38, 0.48, 24]} />
            <meshBasicMaterial color="#38BDF8" transparent opacity={0.95} />
          </mesh>
          <mesh position={[0, 0, -0.005]}>
            <ringGeometry args={[0.33, 0.38, 24]} />
            <meshBasicMaterial color="#FBBF24" transparent opacity={0.9} />
          </mesh>
        </group>
      )}

      {/* Soft Ground Contact Shadow */}
      {softShadowTex ? (
        <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
          <planeGeometry args={[0.74, 0.74]} />
          <meshBasicMaterial
            map={softShadowTex}
            transparent
            opacity={0.48}
            depthWrite={false}
          />
        </mesh>
      ) : (
        <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.32, 16]} />
          <meshBasicMaterial color="#0F172A" transparent opacity={0.18} />
        </mesh>
      )}

      <group ref={bodyRef}>
        {/* Legs */}
        <group ref={leftLegRef} position={[-0.1, 0.34, 0]}>
          <mesh position={[0, -0.15, 0]} castShadow={castShadow}>
            <capsuleGeometry args={[0.065, 0.14, 4, 8]} />
            <meshStandardMaterial color={profile.isFemale ? '#FDE2C8' : bottomColor} />
          </mesh>
          <mesh position={[0, -0.29, 0.03]} castShadow={castShadow}>
            <boxGeometry args={[0.11, 0.07, 0.17]} />
            <meshStandardMaterial color="#3F2E26" />
          </mesh>
        </group>
        <group ref={rightLegRef} position={[0.1, 0.34, 0]}>
          <mesh position={[0, -0.15, 0]} castShadow={castShadow}>
            <capsuleGeometry args={[0.065, 0.14, 4, 8]} />
            <meshStandardMaterial color={profile.isFemale ? '#FDE2C8' : bottomColor} />
          </mesh>
          <mesh position={[0, -0.29, 0.03]} castShadow={castShadow}>
            <boxGeometry args={[0.11, 0.07, 0.17]} />
            <meshStandardMaterial color="#3F2E26" />
          </mesh>
        </group>

        {/* Skirt (for female office look) or belt */}
        {profile.isFemale ? (
          <mesh position={[0, 0.38, 0]}>
            <cylinderGeometry args={[0.17, 0.21, 0.2, 12]} />
            <meshStandardMaterial color={bottomColor} />
          </mesh>
        ) : (
          <mesh position={[0, 0.39, 0]}>
            <cylinderGeometry args={[0.17, 0.17, 0.06, 12]} />
            <meshStandardMaterial color="#1E293B" />
          </mesh>
        )}

        {/* Blazer / Vest Torso */}
        <mesh position={[0, 0.6, 0]} castShadow={castShadow}>
          <capsuleGeometry args={[0.185, 0.2, 6, 12]} />
          <meshStandardMaterial color={vestColor} roughness={0.68} />
        </mesh>

        {/* Crisp White Shirt V-Collar & Colorful Tie */}
        <mesh position={[-0.06, 0.77, 0.13]} rotation={[0.25, 0.2, -0.35]}>
          <boxGeometry args={[0.09, 0.07, 0.04]} />
          <meshStandardMaterial color="#FFFFFF" />
        </mesh>
        <mesh position={[0.06, 0.77, 0.13]} rotation={[0.25, -0.2, 0.35]}>
          <boxGeometry args={[0.09, 0.07, 0.04]} />
          <meshStandardMaterial color="#FFFFFF" />
        </mesh>
        {activeAccessory === 'bowtie' ? (
          <group position={[0, 0.77, 0.175]}>
            <mesh position={[-0.045, 0, 0]} rotation={[0, 0, 0.25]}>
              <boxGeometry args={[0.08, 0.055, 0.035]} />
              <meshStandardMaterial color="#E11D48" />
            </mesh>
            <mesh position={[0.045, 0, 0]} rotation={[0, 0, -0.25]}>
              <boxGeometry args={[0.08, 0.055, 0.035]} />
              <meshStandardMaterial color="#E11D48" />
            </mesh>
            <mesh position={[0, 0, 0.01]}>
              <sphereGeometry args={[0.026, 8, 8]} />
              <meshStandardMaterial color="#FBBF24" emissive="#D97706" emissiveIntensity={0.2} />
            </mesh>
          </group>
        ) : (
          <mesh position={[0, 0.68, 0.17]}>
            <boxGeometry args={[0.055, 0.18, 0.03]} />
            <meshStandardMaterial color={tieColor} />
          </mesh>
        )}

        {/* Blue/Gold Lanyard & White ID Badge */}
        <mesh position={[0.08, 0.69, 0.14]} rotation={[0.25, 0, -0.2]}>
          <boxGeometry args={[0.045, 0.14, 0.02]} />
          <meshStandardMaterial color={badgeRibbonColor} />
        </mesh>
        <mesh position={[0.09, 0.56, 0.185]}>
          <boxGeometry args={[0.085, 0.11, 0.025]} />
          <meshStandardMaterial color="#FFFFFF" />
        </mesh>

        {/* Left & Right Rolled Shirt Sleeves */}
        <group ref={leftArmRef} position={[-0.22, 0.72, 0]}>
          <mesh position={[0, -0.13, 0]}>
            <capsuleGeometry args={[0.054, 0.16, 4, 8]} />
            <meshStandardMaterial color={sleeveColor} roughness={0.7} />
          </mesh>
          <mesh position={[0, -0.24, 0]}>
            <sphereGeometry args={[0.055, 8, 8]} />
            <meshStandardMaterial color="#FDE2C8" />
          </mesh>
        </group>
        <group ref={rightArmRef} position={[0.22, 0.72, 0]}>
          <mesh position={[0, -0.13, 0]}>
            <capsuleGeometry args={[0.054, 0.16, 4, 8]} />
            <meshStandardMaterial color={sleeveColor} roughness={0.7} />
          </mesh>
          <mesh position={[0, -0.24, 0]}>
            <sphereGeometry args={[0.055, 8, 8]} />
            <meshStandardMaterial color="#FDE2C8" />
          </mesh>
        </group>

        {/* Carried Items Container */}
        <group ref={carryGroupRef} position={[0, 0.62, 0.3]} visible={false}>
          {CASH_INDICES.map((idx) => (
            <group
              key={`carry_cash_${idx}`}
              ref={(el) => {
                cashStackRefs.current[idx] = el;
              }}
              position={[0, idx * 0.075, 0]}
            >
              <mesh>
                <boxGeometry args={[0.28, 0.065, 0.17]} />
                <meshStandardMaterial color="#16A34A" />
              </mesh>
              <mesh>
                <boxGeometry args={[0.08, 0.068, 0.175]} />
                <meshStandardMaterial color="#F8FAFC" />
              </mesh>
            </group>
          ))}

          <group ref={docGroupRef} visible={false}>
            {[0, 1, 2].map((idx) => (
              <mesh key={`doc_${idx}`} position={[0, idx * 0.06, 0]}>
                <boxGeometry args={[0.26, 0.045, 0.22]} />
                <meshStandardMaterial color={idx % 2 === 0 ? '#DBEAFE' : '#3B82F6'} />
              </mesh>
            ))}
          </group>

          <group ref={suitcaseRef} visible={false}>
            <mesh position={[0, 0.08, 0]}>
              <boxGeometry args={[0.36, 0.22, 0.14]} />
              <meshStandardMaterial color="#059669" roughness={0.4} metalness={0.08} />
            </mesh>
            <mesh position={[0, 0.21, 0]}>
              <boxGeometry args={[0.14, 0.04, 0.04]} />
              <meshStandardMaterial color="#FBBF24" emissive="#D97706" emissiveIntensity={0.2} />
            </mesh>
          </group>
        </group>

        {/* Chibi Oversized Head */}
        <group ref={headRef} position={[0, 1.07, 0]}>
          {/* Face Sphere */}
          <mesh castShadow={castShadow}>
            <sphereGeometry args={[0.28, 24, 20]} />
            <meshStandardMaterial color="#FDE2C8" roughness={0.75} />
          </mesh>

          {/* Chibi Side Ears */}
          <mesh position={[-0.27, -0.02, 0]}>
            <sphereGeometry args={[0.06, 10, 10]} />
            <meshStandardMaterial color="#FCD5B5" roughness={0.75} />
          </mesh>
          <mesh position={[0.27, -0.02, 0]}>
            <sphereGeometry args={[0.06, 10, 10]} />
            <meshStandardMaterial color="#FCD5B5" roughness={0.75} />
          </mesh>

          {/* Eyes + Specular Dots (animated blink group) */}
          <group ref={eyesGroupRef} position={[0, -0.01, 0]}>
            <mesh position={[-0.095, 0, 0.25]}>
              <sphereGeometry args={[0.038, 10, 10]} />
              <meshStandardMaterial color="#1E1B18" roughness={0.18} />
            </mesh>
            <mesh position={[0.095, 0, 0.25]}>
              <sphereGeometry args={[0.038, 10, 10]} />
              <meshStandardMaterial color="#1E1B18" roughness={0.18} />
            </mesh>
            <mesh position={[-0.084, 0.016, 0.28]}>
              <sphereGeometry args={[0.013, 6, 6]} />
              <meshBasicMaterial color="#FFFFFF" />
            </mesh>
            <mesh position={[0.106, 0.016, 0.28]}>
              <sphereGeometry args={[0.013, 6, 6]} />
              <meshBasicMaterial color="#FFFFFF" />
            </mesh>
          </group>

          {/* Expressive Eyebrows & Smile */}
          <mesh position={[-0.095, 0.06, 0.255]} rotation={[0, 0, 0.08]}>
            <boxGeometry args={[0.07, 0.018, 0.02]} />
            <meshStandardMaterial color={profile.hairColor} />
          </mesh>
          <mesh position={[0.095, 0.06, 0.255]} rotation={[0, 0, -0.08]}>
            <boxGeometry args={[0.07, 0.018, 0.02]} />
            <meshStandardMaterial color={profile.hairColor} />
          </mesh>
          <mesh position={[0, -0.095, 0.262]}>
            <boxGeometry args={[0.065, 0.018, 0.015]} />
            <meshBasicMaterial color="#E11D48" />
          </mesh>

          {/* Warm Blush Cheeks */}
          <mesh position={[-0.16, -0.06, 0.21]}>
            <sphereGeometry args={[0.038, 8, 8]} />
            <meshBasicMaterial color="#FDA4AF" transparent opacity={0.72} />
          </mesh>
          <mesh position={[0.16, -0.06, 0.21]}>
            <sphereGeometry args={[0.038, 8, 8]} />
            <meshBasicMaterial color="#FDA4AF" transparent opacity={0.72} />
          </mesh>

          {/* Solid Thick Glasses Frames (hidden when wearing VIP sunglasses) */}
          {profile.hasGlasses && activeAccessory !== 'sunglasses' && (
            <group position={[0, -0.01, 0.275]}>
              {[-0.095, 0.095].map((gx, idx) => (
                <group key={idx} position={[gx, 0, 0]}>
                  <mesh position={[0, 0.04, 0]}>
                    <boxGeometry args={[0.115, 0.016, 0.018]} />
                    <meshBasicMaterial color="#0F172A" />
                  </mesh>
                  <mesh position={[0, -0.04, 0]}>
                    <boxGeometry args={[0.115, 0.016, 0.018]} />
                    <meshBasicMaterial color="#0F172A" />
                  </mesh>
                  <mesh position={[-0.052, 0, 0]}>
                    <boxGeometry args={[0.016, 0.085, 0.018]} />
                    <meshBasicMaterial color="#0F172A" />
                  </mesh>
                  <mesh position={[0.052, 0, 0]}>
                    <boxGeometry args={[0.016, 0.085, 0.018]} />
                    <meshBasicMaterial color="#0F172A" />
                  </mesh>
                </group>
              ))}
              <mesh position={[0, 0.012, 0]}>
                <boxGeometry args={[0.06, 0.018, 0.018]} />
                <meshBasicMaterial color="#0F172A" />
              </mesh>
            </group>
          )}

          {/* Optional Accessory: Headset, Hairclip, VIP Sunglasses or VIP Crown */}
          {activeAccessory === 'headset' && (
            <group>
              <mesh position={[0.285, 0, 0.02]}>
                <sphereGeometry args={[0.065, 8, 8]} />
                <meshStandardMaterial color="#1E293B" />
              </mesh>
              <mesh position={[0.23, -0.06, 0.14]} rotation={[0, -0.4, 0]}>
                <boxGeometry args={[0.02, 0.02, 0.18]} />
                <meshStandardMaterial color="#334155" />
              </mesh>
            </group>
          )}
          {activeAccessory === 'hairclip' && (
            <mesh position={[0.16, 0.14, 0.21]} rotation={[0, 0.3, -0.35]}>
              <boxGeometry args={[0.09, 0.032, 0.03]} />
              <meshStandardMaterial color="#F59E0B" emissive="#D97706" emissiveIntensity={0.25} />
            </mesh>
          )}
          {activeAccessory === 'sunglasses' && (
            <group position={[0, -0.005, 0.28]}>
              <mesh position={[-0.095, 0, 0]}>
                <boxGeometry args={[0.125, 0.075, 0.022]} />
                <meshStandardMaterial color="#0F172A" roughness={0.18} metalness={0.4} />
              </mesh>
              <mesh position={[0.095, 0, 0]}>
                <boxGeometry args={[0.125, 0.075, 0.022]} />
                <meshStandardMaterial color="#0F172A" roughness={0.18} metalness={0.4} />
              </mesh>
              <mesh position={[0, 0.022, 0.004]}>
                <boxGeometry args={[0.31, 0.018, 0.024]} />
                <meshStandardMaterial color="#FBBF24" emissive="#D97706" emissiveIntensity={0.2} />
              </mesh>
            </group>
          )}
          {activeAccessory === 'crown' && (
            <group position={[0, 0.39, 0.02]}>
              <mesh position={[0, 0, 0]}>
                <cylinderGeometry args={[0.13, 0.11, 0.09, 8]} />
                <meshStandardMaterial color="#FBBF24" emissive="#D97706" emissiveIntensity={0.42} />
              </mesh>
              {[-0.09, 0, 0.09].map((cx, cIdx) => (
                <mesh key={cIdx} position={[cx, 0.07, 0.06]}>
                  <coneGeometry args={[0.03, 0.08, 6]} />
                  <meshStandardMaterial color="#FDE047" emissive="#F59E0B" emissiveIntensity={0.5} />
                </mesh>
              ))}
            </group>
          )}

          {/* Hair Style */}
          <mesh position={[0, 0.08, -0.03]}>
            <sphereGeometry args={[0.295, 14, 14]} />
            <meshStandardMaterial color={profile.hairColor} roughness={0.8} />
          </mesh>
          {profile.hairStyle === 'wavy' && (
            <>
              <mesh position={[-0.08, 0.27, 0.14]}>
                <sphereGeometry args={[0.12, 10, 10]} />
                <meshStandardMaterial color={profile.hairColor} roughness={0.8} />
              </mesh>
              <mesh position={[0.09, 0.26, 0.13]}>
                <sphereGeometry args={[0.11, 10, 10]} />
                <meshStandardMaterial color={profile.hairColor} roughness={0.8} />
              </mesh>
            </>
          )}
          {profile.hairStyle === 'bob' && (
            <>
              <mesh position={[-0.22, -0.08, -0.02]}>
                <capsuleGeometry args={[0.09, 0.16, 6, 8]} />
                <meshStandardMaterial color={profile.hairColor} roughness={0.8} />
              </mesh>
              <mesh position={[0.22, -0.08, -0.02]}>
                <capsuleGeometry args={[0.09, 0.16, 6, 8]} />
                <meshStandardMaterial color={profile.hairColor} roughness={0.8} />
              </mesh>
            </>
          )}
        </group>

        {/* Overhead Accounting Approval Progress Ring */}
        <mesh ref={ringRef} position={[0, 1.56, 0]} visible={false}>
          <torusGeometry args={[0.18, 0.035, 8, 20]} />
          <meshBasicMaterial color="#10B981" />
        </mesh>
      </group>
    </group>
  );
});
