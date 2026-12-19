import { Capacitor, registerPlugin } from '@capacitor/core';
import type { ReceiptSource } from '../domain/types';

export const DEFAULT_GEMINI_MODEL_ID = 'gemini-3.5-flash-lite';
export const DEFAULT_DEEPSEEK_MODEL_ID = 'deepseek-flash';
export type AiProviderId = 'gemini' | 'deepseek';
export type ReceiptCompressionMode = 'compact' | 'balanced';
export type GeminiModelId = string;

export interface SyncedGeminiModel {
  id: string;
  displayName: string;
}

export interface GeminiAiConfig {
  activeProvider: AiProviderId;
  crossProviderFallback: boolean;
  apiKey: string;
  model: GeminiModelId;
  compressionMode: ReceiptCompressionMode;
  autoFallback: boolean;
  autoScanOnAttach: boolean;
  syncedModels: SyncedGeminiModel[];
  modelCooldowns: Record<string, number>;
  deepseekApiKey: string;
  deepseekModel: string;
  deepseekSyncedModels: SyncedGeminiModel[];
  deepseekModelCooldowns: Record<string, number>;
}

export type ReceiptAiConfig = GeminiAiConfig;

export interface ReceiptCaptureResult {
  cancelled: boolean;
  permissionDenied?: boolean;
  permanentlyDenied?: boolean;
  uri?: string;
  source?: ReceiptSource;
  sizeBytes?: number;
  width?: number;
  height?: number;
  mimeType?: string;
  base64?: string;
  aiBase64?: string;
  aiMimeType?: string;
  aiSizeBytes?: number;
  prepMs?: number;
  persisted?: boolean;
}

export interface NativeHttpResponse {
  status?: number;
  ok?: boolean;
  body?: string;
  timedOut?: boolean;
  aborted?: boolean;
  networkError?: boolean;
  message?: string;
  latencyMs?: number;
}

export interface ReceiptImageData {
  missing: boolean;
  base64?: string;
  mimeType?: string;
  dataUrl?: string;
  sizeBytes?: number;
}

export interface ReceiptStorageStats {
  fileCount: number;
  totalBytes: number;
}

interface ReceiptMediaNativePlugin {
  checkCameraPermission(): Promise<{ state: string }>;
  openAppSettings(): Promise<void>;
  openExternalUrl(options: { url: string }): Promise<void>;
  captureReceipt(options: { quality: ReceiptCompressionMode }): Promise<ReceiptCaptureResult>;
  pickFromGallery(): Promise<ReceiptCaptureResult>;
  readReceiptImage(options: {
    uri: string;
    source: ReceiptSource;
    maxDim?: number;
  }): Promise<ReceiptImageData>;
  deleteReceiptFile(options: { uri: string; source: ReceiptSource }): Promise<{ deleted: boolean }>;
  getStorageStats(): Promise<ReceiptStorageStats>;
  cleanupOrphanReceipts(options: {
    activeUris: string[];
  }): Promise<{ deletedCount: number; freedBytes: number }>;
  geminiHttpRequest(options: {
    requestId: string;
    url: string;
    method: 'GET' | 'POST';
    apiKey: string;
    authMode?: 'gemini' | 'bearer';
    body?: string;
    connectTimeoutMs?: number;
    readTimeoutMs?: number;
  }): Promise<NativeHttpResponse>;
  cancelGeminiRequest(options: { requestId: string }): Promise<void>;
}

const ReceiptMediaNative = registerPlugin<ReceiptMediaNativePlugin>('ReceiptMedia');

const GEMINI_CONFIG_STORAGE_KEY = 'mlc_gemini_ai_config_v1';
const DEFAULT_GEMINI_CONFIG: GeminiAiConfig = {
  activeProvider: 'gemini',
  crossProviderFallback: false,
  apiKey: '',
  model: DEFAULT_GEMINI_MODEL_ID,
  compressionMode: 'compact',
  autoFallback: true,
  autoScanOnAttach: true,
  syncedModels: [],
  modelCooldowns: {},
  deepseekApiKey: '',
  deepseekModel: DEFAULT_DEEPSEEK_MODEL_ID,
  deepseekSyncedModels: [],
  deepseekModelCooldowns: {},
};

const webMemoryStore = new Map<string, { dataUrl: string; mimeType: string; sizeBytes: number }>();

function normalizeProvider(val: unknown): AiProviderId {
  return val === 'deepseek' ? 'deepseek' : 'gemini';
}

function normalizeModelId(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim().replace(/^models\//i, '');
  return trimmed.length > 0 ? trimmed : null;
}

function isValidCompressionMode(val: unknown): val is ReceiptCompressionMode {
  return val === 'compact' || val === 'balanced';
}

function sanitizeSyncedModels(raw: unknown): SyncedGeminiModel[] {
  if (!Array.isArray(raw)) return [];
  const out: SyncedGeminiModel[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<SyncedGeminiModel>;
    const id = normalizeModelId(rec.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const displayName =
      typeof rec.displayName === 'string' && rec.displayName.trim().length > 0
        ? rec.displayName.trim()
        : id;
    out.push({ id, displayName });
  }
  return out;
}

function pruneCooldowns(raw: unknown, nowMs = Date.now()): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const id = normalizeModelId(k);
    if (id && typeof v === 'number' && Number.isFinite(v) && v > nowMs) {
      clean[id] = v;
    }
  }
  return clean;
}

function cloneDefaultConfig(): GeminiAiConfig {
  return {
    ...DEFAULT_GEMINI_CONFIG,
    syncedModels: [],
    modelCooldowns: {},
    deepseekSyncedModels: [],
    deepseekModelCooldowns: {},
  };
}

export function loadGeminiAiConfig(): GeminiAiConfig {
  try {
    if (typeof localStorage === 'undefined') {
      return cloneDefaultConfig();
    }
    const raw = localStorage.getItem(GEMINI_CONFIG_STORAGE_KEY);
    if (!raw) return cloneDefaultConfig();
    const parsed = JSON.parse(raw) as Partial<GeminiAiConfig>;
    return {
      activeProvider: normalizeProvider(parsed.activeProvider),
      crossProviderFallback:
        typeof parsed.crossProviderFallback === 'boolean' ? parsed.crossProviderFallback : false,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      model: normalizeModelId(parsed.model) ?? DEFAULT_GEMINI_MODEL_ID,
      compressionMode: isValidCompressionMode(parsed.compressionMode)
        ? parsed.compressionMode
        : DEFAULT_GEMINI_CONFIG.compressionMode,
      autoFallback: typeof parsed.autoFallback === 'boolean' ? parsed.autoFallback : true,
      autoScanOnAttach:
        typeof parsed.autoScanOnAttach === 'boolean' ? parsed.autoScanOnAttach : true,
      syncedModels: sanitizeSyncedModels(parsed.syncedModels),
      modelCooldowns: pruneCooldowns(parsed.modelCooldowns),
      deepseekApiKey:
        typeof parsed.deepseekApiKey === 'string' ? parsed.deepseekApiKey.trim() : '',
      deepseekModel: normalizeModelId(parsed.deepseekModel) ?? DEFAULT_DEEPSEEK_MODEL_ID,
      deepseekSyncedModels: sanitizeSyncedModels(parsed.deepseekSyncedModels),
      deepseekModelCooldowns: pruneCooldowns(parsed.deepseekModelCooldowns),
    };
  } catch {
    return cloneDefaultConfig();
  }
}

export function saveGeminiAiConfig(patch: Partial<GeminiAiConfig>): GeminiAiConfig {
  const current = loadGeminiAiConfig();
  const next: GeminiAiConfig = {
    activeProvider:
      patch.activeProvider !== undefined
        ? normalizeProvider(patch.activeProvider)
        : current.activeProvider,
    crossProviderFallback:
      typeof patch.crossProviderFallback === 'boolean'
        ? patch.crossProviderFallback
        : current.crossProviderFallback,
    apiKey: patch.apiKey !== undefined ? patch.apiKey.trim() : current.apiKey,
    model: normalizeModelId(patch.model) ?? current.model,
    compressionMode: isValidCompressionMode(patch.compressionMode)
      ? patch.compressionMode
      : current.compressionMode,
    autoFallback:
      typeof patch.autoFallback === 'boolean' ? patch.autoFallback : current.autoFallback,
    autoScanOnAttach:
      typeof patch.autoScanOnAttach === 'boolean'
        ? patch.autoScanOnAttach
        : current.autoScanOnAttach,
    syncedModels:
      patch.syncedModels !== undefined
        ? sanitizeSyncedModels(patch.syncedModels)
        : current.syncedModels,
    modelCooldowns:
      patch.modelCooldowns !== undefined
        ? pruneCooldowns(patch.modelCooldowns)
        : current.modelCooldowns,
    deepseekApiKey:
      patch.deepseekApiKey !== undefined
        ? patch.deepseekApiKey.trim()
        : current.deepseekApiKey,
    deepseekModel: normalizeModelId(patch.deepseekModel) ?? current.deepseekModel,
    deepseekSyncedModels:
      patch.deepseekSyncedModels !== undefined
        ? sanitizeSyncedModels(patch.deepseekSyncedModels)
        : current.deepseekSyncedModels,
    deepseekModelCooldowns:
      patch.deepseekModelCooldowns !== undefined
        ? pruneCooldowns(patch.deepseekModelCooldowns)
        : current.deepseekModelCooldowns,
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(GEMINI_CONFIG_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage errors in restricted environments
  }
  return next;
}

export function clearGeminiApiKey(): GeminiAiConfig {
  return saveGeminiAiConfig({ apiKey: '' });
}

export function clearDeepSeekApiKey(): GeminiAiConfig {
  return saveGeminiAiConfig({ deepseekApiKey: '' });
}

export function getProviderApiKey(
  config: GeminiAiConfig,
  provider: AiProviderId = config.activeProvider
): string {
  return provider === 'deepseek' ? config.deepseekApiKey.trim() : config.apiKey.trim();
}

export function getProviderModel(
  config: GeminiAiConfig,
  provider: AiProviderId = config.activeProvider
): string {
  return provider === 'deepseek'
    ? config.deepseekModel || DEFAULT_DEEPSEEK_MODEL_ID
    : config.model || DEFAULT_GEMINI_MODEL_ID;
}

function getCooldownMapKey(provider: AiProviderId): 'modelCooldowns' | 'deepseekModelCooldowns' {
  return provider === 'deepseek' ? 'deepseekModelCooldowns' : 'modelCooldowns';
}

export function markProviderModelCooldown(
  provider: AiProviderId,
  modelId: string,
  durationMs = 15 * 60 * 1000
): GeminiAiConfig {
  const cleanId = normalizeModelId(modelId);
  if (!cleanId) return loadGeminiAiConfig();
  const current = loadGeminiAiConfig();
  const mapKey = getCooldownMapKey(provider);
  return saveGeminiAiConfig({
    [mapKey]: {
      ...current[mapKey],
      [cleanId]: Date.now() + Math.max(1000, durationMs),
    },
  });
}

export function clearProviderModelCooldowns(provider: AiProviderId): GeminiAiConfig {
  return saveGeminiAiConfig({ [getCooldownMapKey(provider)]: {} });
}

export function isProviderModelOnCooldown(
  provider: AiProviderId,
  config: GeminiAiConfig,
  modelId: string,
  nowMs = Date.now()
): boolean {
  const exp = config[getCooldownMapKey(provider)][modelId];
  return typeof exp === 'number' && exp > nowMs;
}

export function markModelCooldown(
  modelId: string,
  durationMs = 15 * 60 * 1000
): GeminiAiConfig {
  return markProviderModelCooldown('gemini', modelId, durationMs);
}

export function clearModelCooldowns(): GeminiAiConfig {
  return clearProviderModelCooldowns('gemini');
}

export function isModelOnCooldown(
  config: GeminiAiConfig,
  modelId: string,
  nowMs = Date.now()
): boolean {
  return isProviderModelOnCooldown('gemini', config, modelId, nowMs);
}

export function markDeepSeekModelCooldown(
  modelId: string,
  durationMs = 15 * 60 * 1000
): GeminiAiConfig {
  return markProviderModelCooldown('deepseek', modelId, durationMs);
}

export function clearDeepSeekModelCooldowns(): GeminiAiConfig {
  return clearProviderModelCooldowns('deepseek');
}

export function isDeepSeekModelOnCooldown(
  config: GeminiAiConfig,
  modelId: string,
  nowMs = Date.now()
): boolean {
  return isProviderModelOnCooldown('deepseek', config, modelId, nowMs);
}

export async function checkCameraPermission(): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const res = await ReceiptMediaNative.checkCameraPermission();
    return res.state;
  }
  return 'granted';
}

export async function openAndroidAppSettings(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await ReceiptMediaNative.openAppSettings();
  }
}

export async function openExternalLink(url: string): Promise<void> {
  if (!url.startsWith('https://')) return;
  if (Capacitor.isNativePlatform()) {
    await ReceiptMediaNative.openExternalUrl({ url });
    return;
  }
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

async function pickWebImageFile(
  source: ReceiptSource,
  qualityMode: ReceiptCompressionMode
): Promise<ReceiptCaptureResult> {
  if (typeof document === 'undefined') {
    return { cancelled: true };
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (source === 'CAMERA') {
      input.setAttribute('capture', 'environment');
    }

    let settled = false;
    const finish = (res: ReceiptCaptureResult) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(res);
    };

    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        finish({ cancelled: true });
        return;
      }
      try {
        const processed = await compressWebImage(file, source === 'CAMERA' ? qualityMode : 'compact');
        const uri =
          source === 'CAMERA'
            ? `receipts/web_${Date.now()}.webp`
            : `web-gallery://${encodeURIComponent(file.name)}_${file.size}`;
        webMemoryStore.set(uri, {
          dataUrl: processed.dataUrl,
          mimeType: processed.mimeType,
          sizeBytes: source === 'CAMERA' ? processed.sizeBytes : 0,
        });
        finish({
          cancelled: false,
          uri,
          source,
          sizeBytes: source === 'CAMERA' ? processed.sizeBytes : 0,
          width: processed.width,
          height: processed.height,
          mimeType: processed.mimeType,
          base64: processed.base64,
          persisted: true,
        });
      } catch {
        finish({ cancelled: true });
      }
    };

    input.addEventListener('cancel', () => finish({ cancelled: true }), { once: true });
    input.style.display = 'none';
    document.body.appendChild(input);
    input.click();
  });
}

async function compressWebImage(
  file: File,
  mode: ReceiptCompressionMode
): Promise<{
  base64: string;
  dataUrl: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
}> {
  const maxDim = mode === 'balanced' ? 1600 : 1280;
  const quality = mode === 'balanced' ? 0.82 : 0.72;
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('File read failed'));
    reader.readAsDataURL(file);
  });

  if (typeof Image === 'undefined') {
    const [, b64 = ''] = rawDataUrl.split(',');
    return {
      base64: b64,
      dataUrl: rawDataUrl,
      mimeType: file.type || 'image/jpeg',
      sizeBytes: file.size,
      width: 0,
      height: 0,
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const longest = Math.max(img.width, img.height);
      const scale = longest > maxDim ? maxDim / longest : 1;
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        const [, b64 = ''] = rawDataUrl.split(',');
        resolve({
          base64: b64,
          dataUrl: rawDataUrl,
          mimeType: file.type || 'image/jpeg',
          sizeBytes: file.size,
          width: w,
          height: h,
        });
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      let dataUrl = canvas.toDataURL('image/webp', quality);
      let mimeType = 'image/webp';
      if (!dataUrl.startsWith('data:image/webp')) {
        dataUrl = canvas.toDataURL('image/jpeg', quality);
        mimeType = 'image/jpeg';
      }
      const [, base64 = ''] = dataUrl.split(',');
      const approxBytes = Math.round((base64.length * 3) / 4);
      resolve({
        base64,
        dataUrl,
        mimeType,
        sizeBytes: approxBytes,
        width: w,
        height: h,
      });
    };
    img.onerror = () => {
      const [, b64 = ''] = rawDataUrl.split(',');
      resolve({
        base64: b64,
        dataUrl: rawDataUrl,
        mimeType: file.type || 'image/jpeg',
        sizeBytes: file.size,
        width: 0,
        height: 0,
      });
    };
    img.src = rawDataUrl;
  });
}

export async function captureReceiptPhoto(
  quality: ReceiptCompressionMode = 'compact'
): Promise<ReceiptCaptureResult> {
  if (Capacitor.isNativePlatform()) {
    return ReceiptMediaNative.captureReceipt({ quality });
  }
  return pickWebImageFile('CAMERA', quality);
}

export async function pickReceiptFromGallery(): Promise<ReceiptCaptureResult> {
  if (Capacitor.isNativePlatform()) {
    return ReceiptMediaNative.pickFromGallery();
  }
  return pickWebImageFile('GALLERY', 'compact');
}

export async function readReceiptImage(
  uri: string,
  source: ReceiptSource,
  maxDim = 1600
): Promise<ReceiptImageData> {
  if (!uri) return { missing: true };
  if (Capacitor.isNativePlatform()) {
    return ReceiptMediaNative.readReceiptImage({ uri, source, maxDim });
  }
  const hit = webMemoryStore.get(uri);
  if (!hit) {
    return { missing: true };
  }
  const [, base64 = ''] = hit.dataUrl.split(',');
  return {
    missing: false,
    base64,
    mimeType: hit.mimeType,
    dataUrl: hit.dataUrl,
    sizeBytes: hit.sizeBytes,
  };
}

export async function deleteReceiptFile(uri: string, source: ReceiptSource): Promise<boolean> {
  if (!uri || source !== 'CAMERA') return false;
  if (Capacitor.isNativePlatform()) {
    const res = await ReceiptMediaNative.deleteReceiptFile({ uri, source });
    return res.deleted;
  }
  return webMemoryStore.delete(uri);
}

export async function getReceiptStorageStats(): Promise<ReceiptStorageStats> {
  if (Capacitor.isNativePlatform()) {
    return ReceiptMediaNative.getStorageStats();
  }
  let fileCount = 0;
  let totalBytes = 0;
  for (const [k, v] of webMemoryStore.entries()) {
    if (k.startsWith('receipts/')) {
      fileCount += 1;
      totalBytes += v.sizeBytes;
    }
  }
  return { fileCount, totalBytes };
}

export async function cleanupOrphanReceiptFiles(
  activeUris: string[]
): Promise<{ deletedCount: number; freedBytes: number }> {
  if (Capacitor.isNativePlatform()) {
    return ReceiptMediaNative.cleanupOrphanReceipts({ activeUris });
  }
  const activeSet = new Set(activeUris);
  let deletedCount = 0;
  let freedBytes = 0;
  for (const [k, v] of webMemoryStore.entries()) {
    if (k.startsWith('receipts/') && !activeSet.has(k)) {
      webMemoryStore.delete(k);
      deletedCount += 1;
      freedBytes += v.sizeBytes;
    }
  }
  return { deletedCount, freedBytes };
}

export async function nativeGeminiHttpRequest(
  options: {
    url: string;
    method: 'GET' | 'POST';
    apiKey: string;
    authMode?: 'gemini' | 'bearer';
    body?: string;
    connectTimeoutMs?: number;
    readTimeoutMs?: number;
  },
  signal?: AbortSignal
): Promise<NativeHttpResponse> {
  if (signal?.aborted) {
    return { aborted: true, latencyMs: 1 };
  }
  const requestId = `gem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const onAbort = () => {
    void ReceiptMediaNative.cancelGeminiRequest({ requestId }).catch(() => undefined);
  };
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    return await ReceiptMediaNative.geminiHttpRequest({
      requestId,
      ...options,
    });
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

export function formatStorageBytes(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
