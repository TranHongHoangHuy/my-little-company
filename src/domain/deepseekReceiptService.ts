import type { CurrencyCode, LanguageCode } from '../i18n';
import {
  DEFAULT_DEEPSEEK_MODEL_ID,
  getProviderApiKey,
  getProviderModel,
  type AiProviderId,
  type GeminiAiConfig,
  type SyncedGeminiModel,
} from '../utils/receiptMedia';
import {
  analyzeReceiptWithAutoFallback,
  buildReceiptPrompt,
  GeminiReceiptError,
  parseReceiptAiText,
  performAiHttpRequest,
  type AnalyzeReceiptParams,
  type AnalyzeReceiptWithFallbackParams,
  type GeminiErrorCode,
  type ReceiptAiFallbackResult,
  type ReceiptAiResult,
} from './geminiReceiptService';
import type { Category } from './types';

export const DEEPSEEK_PLATFORM_URL = 'https://platform.deepseek.com/api_keys';
export const DEEPSEEK_API_BASE_URL = 'https://api.deepseek.com';
export const DEFAULT_DEEPSEEK_TIMEOUT_MS = 25_000;

export type DeepSeekModelTier = 'fast' | 'accurate';

export interface DeepSeekModelOption {
  id: string;
  name: string;
  tier: DeepSeekModelTier;
  supportsVision: boolean;
  fallbackPriority: number;
  recommended?: boolean;
}

export const DEEPSEEK_MODEL_OPTIONS: DeepSeekModelOption[] = [
  {
    id: 'deepseek-flash',
    name: 'DeepSeek Flash (V4.1)',
    tier: 'fast',
    supportsVision: true,
    fallbackPriority: 1,
    recommended: true,
  },
  {
    id: 'deepseek-v4-pro',
    name: 'DeepSeek V4 Pro',
    tier: 'accurate',
    supportsVision: false,
    fallbackPriority: 99,
  },
];

interface DeepSeekModelsResponse {
  data?: Array<{
    id?: string;
    owned_by?: string;
  }>;
}

interface DeepSeekChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
    type?: string;
    code?: string | number;
  };
}

export function isDeepSeekVisionModel(modelId: string): boolean {
  const clean = modelId.trim().toLowerCase();
  if (!clean) return true;
  if (
    clean === 'deepseek-v4-pro' ||
    clean.startsWith('deepseek-v4-pro-') ||
    clean === 'deepseek-reasoner' ||
    clean === 'deepseek-chat'
  ) {
    return false;
  }
  return true;
}

export function getDeepSeekModelDisplayName(
  modelId: string,
  syncedModels: SyncedGeminiModel[] = []
): string {
  const clean = modelId.trim();
  if (!clean) return 'DeepSeek Flash (V4.1)';

  const curated = DEEPSEEK_MODEL_OPTIONS.find(
    (opt) => opt.id === clean || clean.startsWith(`${opt.id}-`)
  );
  if (curated) return curated.name;

  const synced = syncedModels.find((m) => m.id === clean);
  if (synced?.displayName) return synced.displayName;

  return clean;
}

export function mapDeepSeekHttpFailure(status: number, bodyText: string): GeminiReceiptError {
  const lower = bodyText.toLowerCase();
  if (status === 401 || status === 403 || lower.includes('invalid_api_key') || lower.includes('authentication')) {
    return new GeminiReceiptError('INVALID_KEY', 'DeepSeek API key is invalid or unauthorized');
  }
  if (
    status === 402 ||
    lower.includes('insufficient balance') ||
    lower.includes('insufficient_balance') ||
    lower.includes('balance is insufficient')
  ) {
    return new GeminiReceiptError('INSUFFICIENT_BALANCE', 'DeepSeek account balance is insufficient');
  }
  if (status === 404) {
    return new GeminiReceiptError('MODEL_UNAVAILABLE', 'Selected DeepSeek model is unavailable');
  }
  if (
    status === 400 &&
    (lower.includes('image_url') ||
      lower.includes('vision') ||
      lower.includes('multimodal') ||
      lower.includes('does not support image') ||
      lower.includes('not support image'))
  ) {
    return new GeminiReceiptError(
      'VISION_UNSUPPORTED',
      'Selected DeepSeek model does not support image inputs'
    );
  }
  if (status === 429 || lower.includes('rate_limit') || lower.includes('rate limit') || lower.includes('quota')) {
    return new GeminiReceiptError('QUOTA_EXCEEDED', 'DeepSeek API rate limit or quota exceeded');
  }
  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    lower.includes('overloaded') ||
    lower.includes('unavailable')
  ) {
    return new GeminiReceiptError(
      'SERVICE_OVERLOADED',
      'DeepSeek API service is temporarily overloaded'
    );
  }
  return new GeminiReceiptError('UNKNOWN', `DeepSeek API request failed (${status})`);
}

export async function fetchAvailableDeepSeekModels(
  apiKey: string,
  fetchImpl?: typeof fetch
): Promise<SyncedGeminiModel[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new GeminiReceiptError('MISSING_KEY', 'DeepSeek API key is missing');
  }

  const res = await performAiHttpRequest(
    {
      url: `${DEEPSEEK_API_BASE_URL}/models`,
      method: 'GET',
      apiKey: trimmedKey,
      authMode: 'bearer',
      timeoutMs: 15_000,
      providerLabel: 'DeepSeek API',
    },
    fetchImpl
  );

  if (!res.ok) {
    throw mapDeepSeekHttpFailure(res.status, res.bodyText);
  }

  let payload: DeepSeekModelsResponse;
  try {
    payload = JSON.parse(res.bodyText || '{}') as DeepSeekModelsResponse;
  } catch {
    throw new GeminiReceiptError('PARSE_ERROR', 'Invalid models JSON response from DeepSeek API');
  }

  const out: SyncedGeminiModel[] = [];
  const seen = new Set<string>();
  for (const item of payload.data ?? []) {
    const id = (item.id ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const curated = DEEPSEEK_MODEL_OPTIONS.find((m) => m.id === id);
    out.push({
      id,
      displayName: curated?.name ?? id,
    });
  }
  return out;
}

export async function testDeepSeekConnection(
  apiKey: string,
  model: string = DEFAULT_DEEPSEEK_MODEL_ID,
  fetchImpl?: typeof fetch
): Promise<{ ok: true; latencyMs: number }> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new GeminiReceiptError('MISSING_KEY', 'DeepSeek API key is missing');
  }

  const targetModel = model.trim() || DEFAULT_DEEPSEEK_MODEL_ID;
  const res = await performAiHttpRequest(
    {
      url: `${DEEPSEEK_API_BASE_URL}/chat/completions`,
      method: 'POST',
      apiKey: trimmedKey,
      authMode: 'bearer',
      body: JSON.stringify({
        model: targetModel,
        messages: [{ role: 'user', content: 'Reply OK' }],
        max_tokens: 8,
        temperature: 0,
      }),
      timeoutMs: 15_000,
      providerLabel: 'DeepSeek API',
    },
    fetchImpl
  );

  if (!res.ok) {
    throw mapDeepSeekHttpFailure(res.status, res.bodyText);
  }

  return {
    ok: true,
    latencyMs: res.latencyMs,
  };
}

function buildDeepSeekReceiptBody(params: AnalyzeReceiptParams, includeJsonFormat: boolean): string {
  const mime = params.mimeType || 'image/jpeg';
  const payload: Record<string, unknown> = {
    model: params.model.trim() || DEFAULT_DEEPSEEK_MODEL_ID,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: buildReceiptPrompt(params) },
          {
            type: 'image_url',
            image_url: {
              url: `data:${mime};base64,${params.imageBase64}`,
              detail: 'auto',
            },
          },
        ],
      },
    ],
    temperature: 0.1,
    max_tokens: 350,
  };

  if (includeJsonFormat) {
    payload.response_format = { type: 'json_object' };
  }

  return JSON.stringify(payload);
}

function extractDeepSeekContent(bodyText: string): string {
  let payload: DeepSeekChatCompletionResponse;
  try {
    payload = JSON.parse(bodyText || '{}') as DeepSeekChatCompletionResponse;
  } catch {
    throw new GeminiReceiptError('PARSE_ERROR', 'Invalid JSON envelope from DeepSeek API');
  }
  const content = payload.choices?.[0]?.message?.content;
  return typeof content === 'string' ? content.trim() : '';
}

export async function analyzeReceiptWithDeepSeek(
  params: AnalyzeReceiptParams,
  fetchImpl?: typeof fetch,
  signal?: AbortSignal
): Promise<ReceiptAiResult> {
  const trimmedKey = params.apiKey.trim();
  if (!trimmedKey) {
    throw new GeminiReceiptError('MISSING_KEY', 'DeepSeek API key is missing');
  }
  if (!params.imageBase64) {
    throw new GeminiReceiptError('PARSE_ERROR', 'Missing receipt image payload');
  }

  const startedAt = Date.now();
  const url = `${DEEPSEEK_API_BASE_URL}/chat/completions`;

  let res = await performAiHttpRequest(
    {
      url,
      method: 'POST',
      apiKey: trimmedKey,
      authMode: 'bearer',
      body: buildDeepSeekReceiptBody(params, true),
      timeoutMs: DEFAULT_DEEPSEEK_TIMEOUT_MS,
      providerLabel: 'DeepSeek API',
    },
    fetchImpl,
    signal
  );

  // Retry once without response_format if the API rejects json_object or emits blank content
  if (
    !res.ok &&
    res.status === 400 &&
    res.bodyText.toLowerCase().includes('response_format')
  ) {
    res = await performAiHttpRequest(
      {
        url,
        method: 'POST',
        apiKey: trimmedKey,
        authMode: 'bearer',
        body: buildDeepSeekReceiptBody(params, false),
        timeoutMs: DEFAULT_DEEPSEEK_TIMEOUT_MS,
        providerLabel: 'DeepSeek API',
      },
      fetchImpl,
      signal
    );
  }

  if (!res.ok) {
    throw mapDeepSeekHttpFailure(res.status, res.bodyText);
  }

  let textPart = extractDeepSeekContent(res.bodyText);
  if (!textPart) {
    const retryRes = await performAiHttpRequest(
      {
        url,
        method: 'POST',
        apiKey: trimmedKey,
        authMode: 'bearer',
        body: buildDeepSeekReceiptBody(params, false),
        timeoutMs: DEFAULT_DEEPSEEK_TIMEOUT_MS,
        providerLabel: 'DeepSeek API',
      },
      fetchImpl,
      signal
    );
    if (!retryRes.ok) {
      throw mapDeepSeekHttpFailure(retryRes.status, retryRes.bodyText);
    }
    textPart = extractDeepSeekContent(retryRes.bodyText);
  }

  if (!textPart) {
    throw new GeminiReceiptError('PARSE_ERROR', 'DeepSeek returned an empty response');
  }

  return parseReceiptAiText(textPart, params, startedAt);
}

export function buildDeepSeekFallbackChain(
  primaryModelId: string,
  syncedModels: SyncedGeminiModel[] = [],
  modelCooldowns: Record<string, number> = {},
  nowMs = Date.now()
): string[] {
  const cleanPrimary = primaryModelId.trim() || DEFAULT_DEEPSEEK_MODEL_ID;
  const visionCurated = DEEPSEEK_MODEL_OPTIONS.filter((m) => m.supportsVision)
    .sort((a, b) => a.fallbackPriority - b.fallbackPriority)
    .map((m) => m.id);
  const visionSynced = syncedModels
    .map((m) => m.id.trim())
    .filter((id) => id && isDeepSeekVisionModel(id));

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const id of [cleanPrimary, ...visionCurated, ...visionSynced]) {
    if (id && !seen.has(id)) {
      seen.add(id);
      deduped.push(id);
    }
  }

  const available = deduped.filter((id) => !(modelCooldowns[id] > nowMs));
  return available.length > 0 ? available : [cleanPrimary];
}

const RETRIABLE_DEEPSEEK_ERRORS = new Set<GeminiErrorCode>([
  'QUOTA_EXCEEDED',
  'MODEL_UNAVAILABLE',
  'SERVICE_OVERLOADED',
  'TIMEOUT',
]);

export async function analyzeReceiptWithDeepSeekFallback(
  params: AnalyzeReceiptWithFallbackParams,
  fetchImpl?: typeof fetch,
  signal?: AbortSignal
): Promise<ReceiptAiFallbackResult> {
  const syncedModels = params.syncedModels ?? [];
  const primary = params.model.trim() || DEFAULT_DEEPSEEK_MODEL_ID;
  const candidates =
    params.autoFallback === false
      ? [primary]
      : buildDeepSeekFallbackChain(primary, syncedModels, params.modelCooldowns ?? {});

  const attemptedModels: string[] = [];
  let lastError: GeminiReceiptError | null = null;

  for (let idx = 0; idx < candidates.length; idx++) {
    const candidate = candidates[idx];
    attemptedModels.push(candidate);
    try {
      const result = await analyzeReceiptWithDeepSeek(
        {
          ...params,
          model: candidate,
        },
        fetchImpl,
        signal
      );
      return {
        ...result,
        usedModel: candidate,
        switchedFromModel: attemptedModels.length > 1 ? attemptedModels[0] : null,
        attemptedModels,
      };
    } catch (err) {
      const dsErr =
        err instanceof GeminiReceiptError
          ? err
          : new GeminiReceiptError('UNKNOWN', 'DeepSeek request failed');
      lastError = dsErr;

      if (!RETRIABLE_DEEPSEEK_ERRORS.has(dsErr.code)) {
        throw dsErr;
      }

      params.onModelCooldown?.(candidate, dsErr.code);

      const nextCandidate = candidates[idx + 1];
      if (!nextCandidate) {
        throw dsErr;
      }
      params.onModelSwitch?.(candidate, nextCandidate);
    }
  }

  throw (
    lastError ??
    new GeminiReceiptError('QUOTA_EXCEEDED', 'All configured DeepSeek models failed')
  );
}

export interface AnalyzeReceiptWithProviderParams {
  config: GeminiAiConfig;
  imageBase64: string;
  mimeType: string;
  categories: Category[];
  currency: CurrencyCode;
  language: LanguageCode;
  todayIso: string;
  onGeminiModelCooldown?: (modelId: string, code: GeminiErrorCode) => void;
  onDeepSeekModelCooldown?: (modelId: string, code: GeminiErrorCode) => void;
  onModelSwitch?: (fromModelId: string, toModelId: string, toProvider: AiProviderId) => void;
  onProviderSwitch?: (fromProvider: AiProviderId, toProvider: AiProviderId) => void;
}

export interface ReceiptProviderResult extends ReceiptAiFallbackResult {
  usedProvider: AiProviderId;
  switchedFromProvider: AiProviderId | null;
}

const CROSS_PROVIDER_RETRY_ERRORS = new Set<GeminiErrorCode>([
  'QUOTA_EXCEEDED',
  'INSUFFICIENT_BALANCE',
  'SERVICE_OVERLOADED',
  'MODEL_UNAVAILABLE',
  'TIMEOUT',
]);

async function runSingleProviderScan(
  provider: AiProviderId,
  params: AnalyzeReceiptWithProviderParams,
  fetchImpl?: typeof fetch,
  signal?: AbortSignal
): Promise<ReceiptAiFallbackResult> {
  const { config } = params;
  const apiKey = getProviderApiKey(config, provider);
  const model = getProviderModel(config, provider);

  if (provider === 'deepseek') {
    return analyzeReceiptWithDeepSeekFallback(
      {
        apiKey,
        model,
        imageBase64: params.imageBase64,
        mimeType: params.mimeType,
        categories: params.categories,
        currency: params.currency,
        language: params.language,
        todayIso: params.todayIso,
        autoFallback: config.autoFallback,
        syncedModels: config.deepseekSyncedModels,
        modelCooldowns: config.deepseekModelCooldowns,
        onModelCooldown: params.onDeepSeekModelCooldown,
        onModelSwitch: (fromId, toId) => params.onModelSwitch?.(fromId, toId, 'deepseek'),
      },
      fetchImpl,
      signal
    );
  }

  return analyzeReceiptWithAutoFallback(
    {
      apiKey,
      model,
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
      categories: params.categories,
      currency: params.currency,
      language: params.language,
      todayIso: params.todayIso,
      autoFallback: config.autoFallback,
      syncedModels: config.syncedModels,
      modelCooldowns: config.modelCooldowns,
      onModelCooldown: params.onGeminiModelCooldown,
      onModelSwitch: (fromId, toId) => params.onModelSwitch?.(fromId, toId, 'gemini'),
    },
    fetchImpl,
    signal
  );
}

export async function analyzeReceiptWithProvider(
  params: AnalyzeReceiptWithProviderParams,
  fetchImpl?: typeof fetch,
  signal?: AbortSignal
): Promise<ReceiptProviderResult> {
  const primaryProvider: AiProviderId = params.config.activeProvider;
  const secondaryProvider: AiProviderId = primaryProvider === 'gemini' ? 'deepseek' : 'gemini';

  try {
    const res = await runSingleProviderScan(primaryProvider, params, fetchImpl, signal);
    return {
      ...res,
      usedProvider: primaryProvider,
      switchedFromProvider: null,
    };
  } catch (err) {
    const aiErr =
      err instanceof GeminiReceiptError
        ? err
        : new GeminiReceiptError('UNKNOWN', 'AI request failed');

    const secondaryKey = getProviderApiKey(params.config, secondaryProvider);
    const canCrossFallback =
      params.config.crossProviderFallback === true &&
      secondaryKey.length > 0 &&
      CROSS_PROVIDER_RETRY_ERRORS.has(aiErr.code);

    if (!canCrossFallback) {
      throw aiErr;
    }

    params.onProviderSwitch?.(primaryProvider, secondaryProvider);
    params.onModelSwitch?.(
      getProviderModel(params.config, primaryProvider),
      getProviderModel(params.config, secondaryProvider),
      secondaryProvider
    );

    const fallbackRes = await runSingleProviderScan(secondaryProvider, params, fetchImpl, signal);
    return {
      ...fallbackRes,
      usedProvider: secondaryProvider,
      switchedFromProvider: primaryProvider,
      switchedFromModel:
        fallbackRes.switchedFromModel ?? getProviderModel(params.config, primaryProvider),
    };
  }
}
