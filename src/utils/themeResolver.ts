import type { LightingMode, ThemeMode } from '../domain/types';
import { resolveEffectiveLighting } from '../components/office3d/lightingPresets';

export function resolveIsDarkTheme(
  themeMode: ThemeMode,
  lightingMode: LightingMode,
  systemPrefersDark: boolean
): boolean {
  if (themeMode === 'DARK') return true;
  if (themeMode === 'LIGHT') return false;
  if (themeMode === 'OFFICE_SYNC') {
    return resolveEffectiveLighting(lightingMode) === 'NIGHT';
  }
  return systemPrefersDark;
}
