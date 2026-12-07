// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OfficeSimulationWorld } from '../../../simulation/officeWorld';
import { useAppStore } from '../../../store/useAppStore';
import { SettingsScreen } from '../../settings/SettingsScreen';
import { computeBlinkScale, lerpAngle } from '../ChibiCharacterMesh';
import { GRAPHICS_QUALITY_PRESETS, LIGHTING_PRESETS } from '../lightingPresets';

describe('v1.7 3D Visual Polish & Graphics Quality Presets', () => {
  beforeEach(async () => {
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    cleanup();
    await useAppStore.getState().closeAppDb();
  });

  it('defines consistent 3-tier graphics presets and positive ACES exposures', () => {
    expect(GRAPHICS_QUALITY_PRESETS.LOW.targetFps).toBe(24);
    expect(GRAPHICS_QUALITY_PRESETS.LOW.enableEnvMap).toBe(false);
    expect(GRAPHICS_QUALITY_PRESETS.LOW.enableDynamicShadows).toBe(false);

    expect(GRAPHICS_QUALITY_PRESETS.BALANCED.targetFps).toBe(60);
    expect(GRAPHICS_QUALITY_PRESETS.BALANCED.enableEnvMap).toBe(true);
    expect(GRAPHICS_QUALITY_PRESETS.BALANCED.enableContactAo).toBe(true);
    expect(GRAPHICS_QUALITY_PRESETS.BALANCED.enableDynamicShadows).toBe(false);

    expect(GRAPHICS_QUALITY_PRESETS.HIGH.targetFps).toBe(60);
    expect(GRAPHICS_QUALITY_PRESETS.HIGH.enableEnvMap).toBe(true);
    expect(GRAPHICS_QUALITY_PRESETS.HIGH.enableDynamicShadows).toBe(true);
    expect(GRAPHICS_QUALITY_PRESETS.HIGH.shadowMapSize).toBe(512);
    expect(GRAPHICS_QUALITY_PRESETS.HIGH.dpr).toEqual([1, 1.75]);

    // Constant anisotropy prevents rebuilding all floor/screen textures when switching presets
    expect(GRAPHICS_QUALITY_PRESETS.LOW.maxAnisotropy).toBe(4);
    expect(GRAPHICS_QUALITY_PRESETS.BALANCED.maxAnisotropy).toBe(4);
    expect(GRAPHICS_QUALITY_PRESETS.HIGH.maxAnisotropy).toBe(4);

    for (const preset of Object.values(LIGHTING_PRESETS)) {
      expect(preset.toneMappingExposure).toBeGreaterThan(0.9);
      expect(preset.toneMappingExposure).toBeLessThan(1.3);
    }
  });

  it('uses distinct neutral chair colors that do not clash with staff vest colors', () => {
    const world = new OfficeSimulationWorld(10, 7);
    for (const ws of world.layout.workstations) {
      const staff = world.agents.find((a) => a.profile.homeStation === ws.stationId);
      expect(staff).toBeDefined();
      expect(ws.chairColor).not.toBe(staff!.profile.vestColor);
    }
  });

  it('interpolates yaw angles smoothly across +/-PI seam and animates Chibi blinking', () => {
    // Shortest arc across PI / -PI wrap
    const from = Math.PI - 0.1;
    const to = -Math.PI + 0.1;
    const mid = lerpAngle(from, to, 0.5);
    expect(Math.abs(Math.abs(mid) - Math.PI)).toBeLessThan(0.01);

    // Blink open most of the cycle, dips sharply around blink window
    expect(computeBlinkScale(1.0, 0)).toBe(1);
    expect(computeBlinkScale(0.065, 0)).toBeLessThan(0.3);
    expect(computeBlinkScale(0.25, 0)).toBe(1);
  });

  it('defaults to BALANCED graphics quality, syncs batterySaver on LOW, and shares globally across companies', async () => {
    expect(useAppStore.getState().settings.graphicsQuality).toBe('BALANCED');
    expect(useAppStore.getState().settings.batterySaver).toBe(false);

    await useAppStore.getState().setGraphicsQuality('HIGH');
    expect(useAppStore.getState().settings.graphicsQuality).toBe('HIGH');
    expect(useAppStore.getState().settings.batterySaver).toBe(false);

    await useAppStore.getState().setGraphicsQuality('LOW');
    expect(useAppStore.getState().settings.graphicsQuality).toBe('LOW');
    expect(useAppStore.getState().settings.batterySaver).toBe(true);

    // Switch back to HIGH and create a 2nd company -> global graphicsQuality carries over
    await useAppStore.getState().setGraphicsQuality('HIGH');
    await useAppStore.getState().createCompany({ name: 'Second Studio', currency: 'USD' });
    expect(useAppStore.getState().settings.graphicsQuality).toBe('HIGH');
  });

  it('renders unified 3-level Graphics Quality picker in SettingsScreen without duplicate battery-saver toggle', async () => {
    render(<SettingsScreen />);

    expect(screen.queryByText('Chế độ tiết kiệm pin (24 FPS)')).not.toBeInTheDocument();
    const trigger = screen.getByTestId('graphics-picker-trigger');
    expect(trigger).toHaveTextContent('Cân bằng (Khuyên dùng)');

    fireEvent.click(trigger);
    expect(screen.getByTestId('graphics-btn-LOW')).toBeInTheDocument();
    expect(screen.getByTestId('graphics-btn-BALANCED')).toBeInTheDocument();
    expect(screen.getByTestId('graphics-btn-HIGH')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('graphics-btn-HIGH'));
    await waitFor(() => {
      expect(screen.getByTestId('graphics-picker-trigger')).toHaveTextContent(
        'Cao (Đổ bóng thật)'
      );
    });
    expect(screen.queryByTestId('graphics-btn-HIGH')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('graphics-picker-trigger'));
    fireEvent.click(screen.getByTestId('graphics-btn-LOW'));
    await waitFor(() => {
      expect(screen.getByTestId('graphics-picker-trigger')).toHaveTextContent(
        'Tiết kiệm pin (24 FPS)'
      );
    });
  });
});
