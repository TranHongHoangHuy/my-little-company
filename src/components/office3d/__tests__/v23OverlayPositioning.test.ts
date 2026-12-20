// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  bindOverlayElementRef,
  formatOverlayTransform,
  HIDDEN_OVERLAY_TRANSFORM,
} from '../Office3DStage';

describe('v2.3 Zero-Flash 3D Overlay Positioning', () => {
  it('formats overlay transform with translate3d and centered anchor offset', () => {
    expect(formatOverlayTransform(123.45, 240.04)).toBe(
      'translate3d(123.5px, 240.0px, 0) translate(-50%, -100%)'
    );
  });

  it('immediately places newly mounted bubble at pre-projected coordinates (no top-left flash)', () => {
    const elMap = new Map<string, HTMLDivElement>();
    const posMap = new Map<string, { x: number; y: number }>([
      ['bub_staff_lan', { x: 184.2, y: 312.8 }],
    ]);
    const el = document.createElement('div');

    bindOverlayElementRef('bub_staff_lan', el, elMap, posMap);

    expect(elMap.get('bub_staff_lan')).toBe(el);
    expect(el.style.transform).toBe('translate3d(184.2px, 312.8px, 0) translate(-50%, -100%)');
    expect(el.dataset.positioned).toBe('1');
  });

  it('hides newly mounted overlay off-screen when projected coordinates are not ready yet', () => {
    const elMap = new Map<string, HTMLDivElement>();
    const posMap = new Map<string, { x: number; y: number }>();
    const el = document.createElement('div');

    bindOverlayElementRef('bub_staff_minh', el, elMap, posMap);

    expect(elMap.get('bub_staff_minh')).toBe(el);
    expect(el.style.transform).toBe(HIDDEN_OVERLAY_TRANSFORM);
    expect(el.dataset.positioned).toBe('0');
  });

  it('cleans up element ref map entry on unmount', () => {
    const elMap = new Map<string, HTMLDivElement>();
    const posMap = new Map<string, { x: number; y: number }>([
      ['lbl_1', { x: 50, y: 100 }],
    ]);
    const el = document.createElement('div');

    bindOverlayElementRef('lbl_1', el, elMap, posMap);
    expect(elMap.has('lbl_1')).toBe(true);

    bindOverlayElementRef('lbl_1', null, elMap, posMap);
    expect(elMap.has('lbl_1')).toBe(false);
  });
});
