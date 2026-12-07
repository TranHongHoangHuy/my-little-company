import * as THREE from 'three';

function createConfiguredCanvas(
  width = 512,
  height = width
): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  options?: {
    anisotropy?: number;
    linear?: boolean;
    clamp?: boolean;
  }
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options?.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = options?.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = options?.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (!options?.clamp) {
    tex.repeat.set(repeatX, repeatY);
  }
  tex.anisotropy = Math.max(1, options?.anisotropy ?? 4);
  tex.needsUpdate = true;
  return tex;
}

export function createTileTexture(options: {
  bg: string;
  line: string;
  accent?: string;
  divisions?: number;
  repeatX?: number;
  repeatY?: number;
  size?: number;
  anisotropy?: number;
}): THREE.CanvasTexture | null {
  const size = options.size ?? 512;
  const setup = createConfiguredCanvas(size, size);
  if (!setup) return null;

  const { canvas, ctx } = setup;
  const divs = options.divisions ?? 4;
  const step = size / divs;

  ctx.fillStyle = options.bg;
  ctx.fillRect(0, 0, size, size);

  if (options.accent) {
    ctx.fillStyle = options.accent;
    for (let r = 0; r < divs; r++) {
      for (let c = 0; c < divs; c++) {
        if ((r + c) % 2 === 0) {
          ctx.fillRect(c * step, r * step, step, step);
        }
      }
    }
  }

  // Subtle inner shadow edge per tile without bleaching pastel colors toward white
  ctx.fillStyle = 'rgba(15, 23, 42, 0.045)';
  for (let r = 0; r < divs; r++) {
    for (let c = 0; c < divs; c++) {
      const tx = c * step;
      const ty = r * step;
      ctx.fillRect(tx + 3, ty + step - 5, step - 6, 2);
      ctx.fillRect(tx + step - 5, ty + 3, 2, step - 6);
    }
  }

  ctx.strokeStyle = options.line;
  ctx.lineWidth = size >= 512 ? 4 : 3;
  for (let i = 0; i <= divs; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  return finalizeTexture(canvas, options.repeatX ?? 4, options.repeatY ?? 4, {
    anisotropy: options.anisotropy,
  });
}

export function createWoodPlankTexture(options: {
  base: string;
  seam: string;
  grain: string;
  repeatX?: number;
  repeatY?: number;
  size?: number;
  anisotropy?: number;
}): THREE.CanvasTexture | null {
  const size = options.size ?? 512;
  const setup = createConfiguredCanvas(size, size);
  if (!setup) return null;

  const { canvas, ctx } = setup;
  ctx.fillStyle = options.base;
  ctx.fillRect(0, 0, size, size);

  const plankH = size / 8;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    // Slight alternating plank warmth
    if (row % 2 === 1) {
      ctx.fillStyle = 'rgba(217, 119, 6, 0.045)';
      ctx.fillRect(0, y, size, plankH);
    }

    // Layered wood grain lines
    ctx.fillStyle = options.grain;
    ctx.fillRect(24, y + plankH * 0.28, size * 0.36, 3);
    ctx.fillRect(size * 0.54, y + plankH * 0.62, size * 0.3, 3);
    ctx.fillStyle = 'rgba(180, 83, 9, 0.08)';
    ctx.fillRect(size * 0.14, y + plankH * 0.72, size * 0.25, 2);
    ctx.fillRect(size * 0.68, y + plankH * 0.22, size * 0.22, 2);
  }

  ctx.strokeStyle = options.seam;
  ctx.lineWidth = size >= 512 ? 3 : 2;
  for (let row = 0; row <= 8; row++) {
    const y = row * plankH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    if (row < 8) {
      const offset = (row % 2) * (size / 2);
      ctx.beginPath();
      ctx.moveTo(offset + size * 0.25, y);
      ctx.lineTo(offset + size * 0.25, y + plankH);
      ctx.stroke();
    }
  }

  return finalizeTexture(canvas, options.repeatX ?? 3, options.repeatY ?? 3, {
    anisotropy: options.anisotropy,
  });
}

export function createFloorRoughnessTexture(options: {
  mode: 'TILE' | 'WOOD';
  repeatX: number;
  repeatY: number;
  anisotropy?: number;
}): THREE.CanvasTexture | null {
  const size = 256;
  const setup = createConfiguredCanvas(size, size);
  if (!setup) return null;
  const { canvas, ctx } = setup;

  if (options.mode === 'TILE') {
    // Semi-gloss ceramic tile center (~0.70 roughness), rougher grout lines (~0.94)
    ctx.fillStyle = '#B4B4B4';
    ctx.fillRect(0, 0, size, size);
    const divs = 4;
    const step = size / divs;
    ctx.strokeStyle = '#F0F0F0';
    ctx.lineWidth = 4;
    for (let i = 0; i <= divs; i++) {
      const p = i * step;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  } else {
    // Satin-matte wood grain roughness (~0.82-0.90)
    ctx.fillStyle = '#D4D4D4';
    ctx.fillRect(0, 0, size, size);
    const plankH = size / 8;
    for (let r = 0; r < 8; r++) {
      const y = r * plankH;
      ctx.fillStyle = r % 2 === 0 ? '#CECECE' : '#DADADA';
      ctx.fillRect(0, y, size, plankH - 2);
      ctx.fillStyle = '#EAEAEA';
      ctx.fillRect(0, y + plankH - 2, size, 2);
    }
  }

  return finalizeTexture(canvas, options.repeatX, options.repeatY, {
    anisotropy: options.anisotropy,
    linear: true,
  });
}

export function createSoftShadowTexture(): THREE.CanvasTexture | null {
  const size = 128;
  const setup = createConfiguredCanvas(size, size);
  if (!setup) return null;
  const { canvas, ctx } = setup;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 4, half, half, half - 2);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.54)');
  grad.addColorStop(0.52, 'rgba(15, 23, 42, 0.24)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  return finalizeTexture(canvas, 1, 1, { clamp: true });
}

export function createRectContactShadowTexture(): THREE.CanvasTexture | null {
  const size = 128;
  const setup = createConfiguredCanvas(size, size);
  if (!setup) return null;
  const { canvas, ctx } = setup;

  ctx.clearRect(0, 0, size, size);
  const layers = [
    { inset: 6, alpha: 0.06 },
    { inset: 12, alpha: 0.08 },
    { inset: 18, alpha: 0.1 },
    { inset: 24, alpha: 0.12 },
  ];
  for (const layer of layers) {
    const s = size - layer.inset * 2;
    ctx.fillStyle = `rgba(15, 23, 42, ${layer.alpha})`;
    ctx.beginPath();
    ctx.roundRect(layer.inset, layer.inset, s, s, 14);
    ctx.fill();
  }

  return finalizeTexture(canvas, 1, 1, { clamp: true });
}

export function createMonitorScreenTexture(
  variant: 'BLUE' | 'EMERALD'
): THREE.CanvasTexture | null {
  const w = 256;
  const h = 160;
  const setup = createConfiguredCanvas(w, h);
  if (!setup) return null;
  const { canvas, ctx } = setup;

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, w, h);

  // Mini left navigation rail
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(0, 0, 44, h);
  ctx.fillStyle = variant === 'EMERALD' ? '#10B981' : '#38BDF8';
  ctx.fillRect(10, 14, 24, 10);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i === 0 ? '#475569' : '#334155';
    ctx.fillRect(10, 36 + i * 20, 24, 8);
  }

  // Two KPI summary cards
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(56, 14, 88, 36);
  ctx.fillRect(154, 14, 88, 36);

  ctx.fillStyle = variant === 'EMERALD' ? '#34D399' : '#38BDF8';
  ctx.fillRect(64, 24, 54, 7);
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(64, 37, 38, 5);

  ctx.fillStyle = '#FBBF24';
  ctx.fillRect(162, 24, 48, 7);
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(162, 37, 44, 5);

  // Ascending bar chart panel
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(56, 60, 186, 86);

  const barColors =
    variant === 'EMERALD'
      ? ['#059669', '#10B981', '#34D399', '#6EE7B7', '#38BDF8', '#A7F3D0']
      : ['#2563EB', '#0EA5E9', '#38BDF8', '#34D399', '#60A5FA', '#7DD3FC'];
  const heights = [26, 38, 32, 48, 56, 66];
  for (let i = 0; i < heights.length; i++) {
    ctx.fillStyle = barColors[i];
    ctx.fillRect(70 + i * 26, 134 - heights[i], 14, heights[i]);
  }

  // Crisp glowing growth line
  ctx.strokeStyle = variant === 'EMERALD' ? '#FDE047' : '#34D399';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(77, 108);
  ctx.lineTo(103, 96);
  ctx.lineTo(129, 100);
  ctx.lineTo(155, 84);
  ctx.lineTo(181, 76);
  ctx.lineTo(207, 68);
  ctx.stroke();

  return finalizeTexture(canvas, 1, 1, { clamp: true });
}

export function createWhiteboardTexture(): THREE.CanvasTexture | null {
  const w = 256;
  const h = 160;
  const setup = createConfiguredCanvas(w, h);
  if (!setup) return null;
  const { canvas, ctx } = setup;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);

  // Faint chart grid
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  for (let y = 28; y < h - 14; y += 22) {
    ctx.beginPath();
    ctx.moveTo(16, y);
    ctx.lineTo(w - 16, y);
    ctx.stroke();
  }

  // Header accent strip
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(16, 14, 72, 8);
  ctx.fillStyle = '#10B981';
  ctx.fillRect(94, 14, 34, 8);

  // Rising financial bars
  const bars = [
    { x: 26, h: 36, color: '#60A5FA' },
    { x: 64, h: 52, color: '#F59E0B' },
    { x: 102, h: 72, color: '#34D399' },
    { x: 140, h: 92, color: '#10B981' },
  ];
  for (const bar of bars) {
    ctx.fillStyle = bar.color;
    ctx.fillRect(bar.x, 138 - bar.h, 24, bar.h);
  }

  // Growth trend arrow
  ctx.strokeStyle = '#059669';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(32, 98);
  ctx.lineTo(76, 80);
  ctx.lineTo(114, 60);
  ctx.lineTo(154, 40);
  ctx.stroke();

  // Right-side KPI summary bullets
  ctx.fillStyle = '#334155';
  ctx.fillRect(184, 46, 52, 8);
  ctx.fillStyle = '#10B981';
  ctx.fillRect(184, 68, 44, 7);
  ctx.fillStyle = '#3B82F6';
  ctx.fillRect(184, 88, 48, 7);
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(184, 108, 38, 7);

  return finalizeTexture(canvas, 1, 1, { clamp: true });
}

export function createRugPatternTexture(): THREE.CanvasTexture | null {
  const size = 256;
  const setup = createConfiguredCanvas(size, size);
  if (!setup) return null;
  const { canvas, ctx } = setup;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  // Subtle woven stripes
  ctx.fillStyle = 'rgba(15, 23, 42, 0.035)';
  for (let y = 0; y < size; y += 8) {
    ctx.fillRect(0, y, size, 2);
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, size - 28, size - 28);

  return finalizeTexture(canvas, 1, 1, { clamp: true });
}

export interface OfficeFloorTextures {
  corridor: THREE.CanvasTexture | null;
  reception: THREE.CanvasTexture | null;
  accounting: THREE.CanvasTexture | null;
  treasury: THREE.CanvasTexture | null;
  vault: THREE.CanvasTexture | null;
}

export interface OfficeVisualTextures extends OfficeFloorTextures {
  tileRoughness: THREE.CanvasTexture | null;
  woodRoughness: THREE.CanvasTexture | null;
  softShadow: THREE.CanvasTexture | null;
  rectShadow: THREE.CanvasTexture | null;
  monitorScreenBlue: THREE.CanvasTexture | null;
  monitorScreenEmerald: THREE.CanvasTexture | null;
  whiteboard: THREE.CanvasTexture | null;
  rugPattern: THREE.CanvasTexture | null;
}

export function buildOfficeFloorTextures(anisotropy = 4): OfficeFloorTextures {
  return {
    corridor: createTileTexture({
      bg: '#EDF2F7',
      accent: '#E2E8F0',
      line: '#CBD5E1',
      divisions: 4,
      repeatX: 6,
      repeatY: 7,
      anisotropy,
    }),
    reception: createTileTexture({
      bg: '#DBEAFE',
      accent: '#BFDBFE',
      line: '#93C5FD',
      divisions: 4,
      repeatX: 3,
      repeatY: 3,
      anisotropy,
    }),
    accounting: createWoodPlankTexture({
      base: '#FDE68A',
      seam: '#D97706',
      grain: '#F59E0B',
      repeatX: 3,
      repeatY: 3,
      anisotropy,
    }),
    treasury: createTileTexture({
      bg: '#E0E7FF',
      accent: '#C7D2FE',
      line: '#818CF8',
      divisions: 4,
      repeatX: 3,
      repeatY: 3,
      anisotropy,
    }),
    vault: createTileTexture({
      bg: '#D1FAE5',
      accent: '#A7F3D0',
      line: '#34D399',
      divisions: 4,
      repeatX: 3,
      repeatY: 3,
      anisotropy,
    }),
  };
}

export function buildOfficeVisualTextures(anisotropy = 4): OfficeVisualTextures {
  return {
    ...buildOfficeFloorTextures(anisotropy),
    tileRoughness: createFloorRoughnessTexture({
      mode: 'TILE',
      repeatX: 4,
      repeatY: 4,
      anisotropy,
    }),
    woodRoughness: createFloorRoughnessTexture({
      mode: 'WOOD',
      repeatX: 3,
      repeatY: 3,
      anisotropy,
    }),
    softShadow: createSoftShadowTexture(),
    rectShadow: createRectContactShadowTexture(),
    monitorScreenBlue: createMonitorScreenTexture('BLUE'),
    monitorScreenEmerald: createMonitorScreenTexture('EMERALD'),
    whiteboard: createWhiteboardTexture(),
    rugPattern: createRugPatternTexture(),
  };
}

export function disposeOfficeVisualTextures(bundle: OfficeVisualTextures): void {
  Object.values(bundle).forEach((tex) => tex?.dispose());
}
