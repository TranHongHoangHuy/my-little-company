import type { MutableRefObject } from 'react';
import type * as THREE from 'three';
import type { OfficeTierLayout } from '../../../simulation/officeLayout';
import type { LightingPresetConfig } from '../lightingPresets';
import type { OfficeVisualTextures } from '../proceduralTextures';

export interface OfficeShopDecorMeshProps {
  activeLayout: OfficeTierLayout;
  lightCfg: LightingPresetConfig;
  floorTextures: OfficeVisualTextures;
  enableDynamicShadows: boolean;
  upgradeRefs: MutableRefObject<Record<string, THREE.Group | null>>;
  koiSwimRef: MutableRefObject<THREE.Group | null>;
  lampRefs: MutableRefObject<Array<THREE.Group | null>>;
}

export function OfficeShopDecorMesh({
  activeLayout,
  lightCfg,
  floorTextures,
  enableDynamicShadows,
  upgradeRefs,
  koiSwimRef,
  lampRefs,
}: OfficeShopDecorMeshProps) {
  const { props, halfWidth, halfDepth, workstations } = activeLayout;
  const fullDepth = activeLayout.halfDepth * 2;
  const receptionWs = workstations.find((w) => w.kind === 'RECEPTION_COUNTER');
  return (
    <>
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
    </>
  );
}
