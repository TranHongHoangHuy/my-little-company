import type { GraphicsQuality, LightingMode } from '../../domain/types';
import { t, type TranslationKey } from '../../i18n';

export type EffectiveLightingPreset = 'DAY' | 'SUNSET' | 'NIGHT';

export interface GraphicsQualitySpec {
  id: GraphicsQuality;
  targetFps: number;
  dpr: [number, number];
  enableEnvMap: boolean;
  envIntensity: number;
  enableDynamicShadows: boolean;
  shadowMapSize: number;
  enableContactAo: boolean;
  dustMoteCount: number;
  maxAnisotropy: number;
}

export const GRAPHICS_QUALITY_PRESETS: Readonly<Record<GraphicsQuality, GraphicsQualitySpec>> = {
  LOW: {
    id: 'LOW',
    targetFps: 24,
    dpr: [1, 1.25],
    enableEnvMap: false,
    envIntensity: 0,
    enableDynamicShadows: false,
    shadowMapSize: 512,
    enableContactAo: true,
    dustMoteCount: 0,
    maxAnisotropy: 4,
  },
  BALANCED: {
    id: 'BALANCED',
    targetFps: 60,
    dpr: [1, 1.75],
    enableEnvMap: true,
    envIntensity: 0.35,
    enableDynamicShadows: false,
    shadowMapSize: 512,
    enableContactAo: true,
    dustMoteCount: 16,
    maxAnisotropy: 4,
  },
  HIGH: {
    id: 'HIGH',
    targetFps: 60,
    dpr: [1, 1.75],
    enableEnvMap: true,
    envIntensity: 0.45,
    enableDynamicShadows: true,
    shadowMapSize: 512,
    enableContactAo: true,
    dustMoteCount: 20,
    maxAnisotropy: 4,
  },
};

export interface LightingPresetConfig {
  id: EffectiveLightingPreset;
  label: string;
  stageBgClass: string;
  toneMappingExposure: number;
  ambientColor: string;
  ambientIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  rimColor: string;
  rimIntensity: number;
  indoorCeilingColor: string;
  indoorCeilingIntensity: number;
  indoorCorridorIntensity: number;
  windowColor: string;
  windowEmissive: string;
  windowEmissiveIntensity: number;
  lampEmissiveBoost: number;
  screenEmissiveBoost: number;
  fixturesLit: boolean;
  isDarkTheme: boolean;
}

export const LIGHTING_MODE_LABELS: Record<LightingMode, string> = {
  AUTO: 'Tự động',
  DAY: 'Ngày',
  SUNSET: 'Hoàng hôn',
  NIGHT: 'Đêm',
};

export function getLightingModeLabel(mode: LightingMode): string {
  return t(`office.lightingMode.${mode}` as TranslationKey);
}

export function resolveEffectiveLighting(
  mode: LightingMode,
  now: Date = new Date()
): EffectiveLightingPreset {
  if (mode !== 'AUTO') {
    return mode;
  }
  const hour = now.getHours();
  if (hour >= 6 && hour <= 16) return 'DAY';
  if (hour >= 17 && hour <= 18) return 'SUNSET';
  return 'NIGHT';
}

export const LIGHTING_PRESETS: Record<EffectiveLightingPreset, LightingPresetConfig> = {
  DAY: {
    id: 'DAY',
    label: 'Ban ngày',
    stageBgClass: 'from-sky-200 via-blue-50 to-amber-50/90',
    toneMappingExposure: 1.0,
    ambientColor: '#FFFDF9',
    ambientIntensity: 0.48,
    hemiSky: '#E0F2FE',
    hemiGround: '#92400E',
    hemiIntensity: 0.3,
    keyColor: '#FFF7ED',
    keyIntensity: 1.35,
    rimColor: '#BAE6FD',
    rimIntensity: 0.38,
    indoorCeilingColor: '#FFF4D6',
    indoorCeilingIntensity: 0,
    indoorCorridorIntensity: 0,
    windowColor: '#BAE6FD',
    windowEmissive: '#38BDF8',
    windowEmissiveIntensity: 0.35,
    lampEmissiveBoost: 1.0,
    screenEmissiveBoost: 1.0,
    fixturesLit: false,
    isDarkTheme: false,
  },
  SUNSET: {
    id: 'SUNSET',
    label: 'Hoàng hôn',
    stageBgClass: 'from-orange-300 via-rose-200 to-indigo-200/95',
    toneMappingExposure: 1.02,
    ambientColor: '#FFF5EB',
    ambientIntensity: 0.52,
    hemiSky: '#FDBA74',
    hemiGround: '#7C2D12',
    hemiIntensity: 0.34,
    keyColor: '#FED7AA',
    keyIntensity: 1.08,
    rimColor: '#F472B6',
    rimIntensity: 0.42,
    indoorCeilingColor: '#FFE8B6',
    indoorCeilingIntensity: 0.55,
    indoorCorridorIntensity: 0.45,
    windowColor: '#FDBA74',
    windowEmissive: '#F97316',
    windowEmissiveIntensity: 0.72,
    lampEmissiveBoost: 1.5,
    screenEmissiveBoost: 1.45,
    fixturesLit: true,
    isDarkTheme: false,
  },
  NIGHT: {
    id: 'NIGHT',
    label: 'Ban đêm',
    stageBgClass: 'from-slate-950 via-indigo-950 to-slate-900',
    toneMappingExposure: 1.0,
    ambientColor: '#FFF8EB',
    ambientIntensity: 0.58,
    hemiSky: '#FEF3C7',
    hemiGround: '#451A03',
    hemiIntensity: 0.36,
    keyColor: '#FFFBEB',
    keyIntensity: 0.96,
    rimColor: '#60A5FA',
    rimIntensity: 0.42,
    indoorCeilingColor: '#FFE4A3',
    indoorCeilingIntensity: 0.95,
    indoorCorridorIntensity: 0.8,
    windowColor: '#0F172A',
    windowEmissive: '#1D4ED8',
    windowEmissiveIntensity: 0.28,
    lampEmissiveBoost: 2.2,
    screenEmissiveBoost: 2.1,
    fixturesLit: true,
    isDarkTheme: true,
  },
};
