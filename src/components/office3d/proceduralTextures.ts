import * as THREE from 'three';

function createConfiguredCanvas(size = 256): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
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
}): THREE.CanvasTexture | null {
  const size = 256;
  const setup = createConfiguredCanvas(size);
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

  ctx.strokeStyle = options.line;
  ctx.lineWidth = 3;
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

  return finalizeTexture(canvas, options.repeatX ?? 4, options.repeatY ?? 4);
}

export function createWoodPlankTexture(options: {
  base: string;
  seam: string;
  grain: string;
  repeatX?: number;
  repeatY?: number;
}): THREE.CanvasTexture | null {
  const size = 256;
  const setup = createConfiguredCanvas(size);
  if (!setup) return null;

  const { canvas, ctx } = setup;
  ctx.fillStyle = options.base;
  ctx.fillRect(0, 0, size, size);

  const plankH = 32;
  ctx.strokeStyle = options.seam;
  ctx.lineWidth = 2;

  for (let y = 0; y < size; y += plankH) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    const offset = ((y / plankH) % 2) * (size / 2);
    ctx.beginPath();
    ctx.moveTo(offset + 64, y);
    ctx.lineTo(offset + 64, y + plankH);
    ctx.stroke();

    ctx.fillStyle = options.grain;
    ctx.fillRect(12, y + 10, 90, 2);
    ctx.fillRect(140, y + 20, 72, 2);
  }

  return finalizeTexture(canvas, options.repeatX ?? 3, options.repeatY ?? 3);
}

export interface OfficeFloorTextures {
  corridor: THREE.CanvasTexture | null;
  reception: THREE.CanvasTexture | null;
  accounting: THREE.CanvasTexture | null;
  treasury: THREE.CanvasTexture | null;
  vault: THREE.CanvasTexture | null;
}

export function buildOfficeFloorTextures(): OfficeFloorTextures {
  return {
    corridor: createTileTexture({
      bg: '#F8FAFC',
      accent: '#F1F5F9',
      line: '#CBD5E1',
      divisions: 4,
      repeatX: 6,
      repeatY: 7,
    }),
    reception: createTileTexture({
      bg: '#E0F2FE',
      accent: '#BAE6FD',
      line: '#93C5FD',
      divisions: 4,
      repeatX: 3,
      repeatY: 3,
    }),
    accounting: createWoodPlankTexture({
      base: '#FEF3C7',
      seam: '#F59E0B',
      grain: '#FDE68A',
      repeatX: 3,
      repeatY: 3,
    }),
    treasury: createTileTexture({
      bg: '#E0E7FF',
      accent: '#EEF2FF',
      line: '#A5B4FC',
      divisions: 4,
      repeatX: 3,
      repeatY: 3,
    }),
    vault: createTileTexture({
      bg: '#D1FAE5',
      accent: '#A7F3D0',
      line: '#6EE7B7',
      divisions: 4,
      repeatX: 3,
      repeatY: 3,
    }),
  };
}
