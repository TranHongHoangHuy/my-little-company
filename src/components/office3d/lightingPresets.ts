import type { LightingMode } from '../../domain/types';

export type EffectiveLightingPreset = 'DAY' | 'SUNSET' | 'NIGHT';

export interface LightingPresetConfig {
  id: EffectiveLightingPreset;
  label: string;
  stageBgClass: string;
  ambientColor: string;
  ambientIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  rimColor: string;
  rimIntensity: number;
  windowColor: string;
  windowEmissive: string;
  windowEmissiveIntensity: number;
  lampEmissiveBoost: number;
  isDarkTheme: boolean;
}

export const LIGHTING_MODE_LABELS: Record<LightingMode, string> = {
  AUTO: 'Tự động',
  DAY: 'Ngày',
  SUNSET: 'Hoàng hôn',
  NIGHT: 'Đêm',
};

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
    ambientColor: '#FFFDF9',
    ambientIntensity: 0.45,
    hemiSky: '#E0F2FE',
    hemiGround: '#92400E',
    hemiIntensity: 0.3,
    keyColor: '#FFF7ED',
    keyIntensity: 1.35,
    rimColor: '#BAE6FD',
    rimIntensity: 0.38,
    windowColor: '#BAE6FD',
    windowEmissive: '#38BDF8',
    windowEmissiveIntensity: 0.35,
    lampEmissiveBoost: 1.0,
    isDarkTheme: false,
  },
  SUNSET: {
    id: 'SUNSET',
    label: 'Hoàng hôn',
    stageBgClass: 'from-orange-200 via-rose-100 to-amber-100/95',
    ambientColor: '#FFE4C4',
    ambientIntensity: 0.42,
    hemiSky: '#FDBA74',
    hemiGround: '#7C2D12',
    hemiIntensity: 0.32,
    keyColor: '#FB923C',
    keyIntensity: 1.15,
    rimColor: '#F472B6',
    rimIntensity: 0.42,
    windowColor: '#FED7AA',
    windowEmissive: '#F97316',
    windowEmissiveIntensity: 0.68,
    lampEmissiveBoost: 1.35,
    isDarkTheme: false,
  },
  NIGHT: {
    id: 'NIGHT',
    label: 'Ban đêm',
    stageBgClass: 'from-slate-900 via-indigo-950 to-slate-800',
    ambientColor: '#CBD5E1',
    ambientIntensity: 0.32,
    hemiSky: '#6366F1',
    hemiGround: '#1E293B',
    hemiIntensity: 0.28,
    keyColor: '#93C5FD',
    keyIntensity: 0.72,
    rimColor: '#FBBF24',
    rimIntensity: 0.45,
    windowColor: '#1E293B',
    windowEmissive: '#38BDF8',
    windowEmissiveIntensity: 0.14,
    lampEmissiveBoost: 1.9,
    isDarkTheme: true,
  },
};
