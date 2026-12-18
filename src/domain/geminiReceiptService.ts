import { Capacitor } from '@capacitor/core';
import type { CurrencyCode, LanguageCode } from '../i18n';
import {
  DEFAULT_GEMINI_MODEL_ID,
  nativeGeminiHttpRequest,
  type GeminiModelId,
  type SyncedGeminiModel,
} from '../utils/receiptMedia';
import { isValidIsoDate } from './formatters';
import type { Category } from './types';

export const GEMINI_API_STUDIO_URL = 'https://aistudio.google.com/apikey';
export const DEFAULT_GEMINI_TIMEOUT_MS = 25_000;

export type GeminiModelTier = 'fast' | 'balanced' | 'accurate';

export interface GeminiModelOption {
  id: string;
  name: string;
  tier: GeminiModelTier;
  fallbackPriority: number;
  recommended?: boolean;
}

export const GEMINI_MODEL_OPTIONS: GeminiModelOption[] = [
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash Lite',
    tier: 'fast',
    fallbackPriority: 1,
    recommended: true,
  },
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    tier: 'accurate',
    fallbackPriority: 7,
  },
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    tier: 'accurate',
    fallbackPriority: 4,
  },
  {
    id: 'gemini-3.6-flash',
    name: 'Gemini 3.6 Flash',
    tier: 'balanced',
    fallbackPriority: 5,
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash Lite',
    tier: 'fast',
    fallbackPriority: 2,
  },
  {
    id: 'gemini-3-flash',
    name: 'Gemini 3 Flash',
    tier: 'balanced',
    fallbackPriority: 6,
  },
  {
    id: 'gemini-2.5-flash-lite',
    name: 'Gemini 2.5 Flash Lite',
    tier: 'fast',
    fallbackPriority: 3,
  },
];

export type GeminiErrorCode =
  | 'MISSING_KEY'
  | 'INVALID_KEY'
  | 'INSUFFICIENT_BALANCE'
  | 'QUOTA_EXCEEDED'
  | 'SERVICE_OVERLOADED'
  | 'NETWORK_ERROR'
  | 'MODEL_UNAVAILABLE'
  | 'VISION_UNSUPPORTED'
  | 'PARSE_ERROR'
  | 'ABORTED'
  | 'TIMEOUT'
  | 'UNKNOWN';

export class GeminiReceiptError extends Error {
  constructor(
    public readonly code: GeminiErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'GeminiReceiptError';
  }
}

export interface ReceiptAiResult {
  type: 'EXPENSE' | 'INCOME';
  amount: number | null;
  categoryId: string | null;
  txDate: string;
  merchant: string;
  summary: string;
  note: string;
  confidence: 'high' | 'medium' | 'low';
  aiMs?: number;
}

export interface AnalyzeReceiptParams {
  apiKey: string;
  model: GeminiModelId;
  imageBase64: string;
  mimeType: string;
  categories: Category[];
  currency: CurrencyCode;
  language: LanguageCode;
  todayIso: string;
}

export interface AnalyzeReceiptWithFallbackParams extends AnalyzeReceiptParams {
  autoFallback?: boolean;
  syncedModels?: SyncedGeminiModel[];
  modelCooldowns?: Record<string, number>;
  onModelCooldown?: (modelId: string, code: GeminiErrorCode) => void;
  onModelSwitch?: (fromModelId: string, toModelId: string) => void;
}

export interface ReceiptAiFallbackResult extends ReceiptAiResult {
  usedModel: string;
  switchedFromModel: string | null;
  attemptedModels: string[];
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: {
    code?: number;
    status?: string;
    message?: string;
  };
}

interface GeminiListModelsResponse {
  models?: Array<{
    name?: string;
    displayName?: string;
    supportedGenerationMethods?: string[];
  }>;
}

export interface HttpCallResult {
  status: number;
  ok: boolean;
  bodyText: string;
  latencyMs: number;
}

const EXCLUDED_MODEL_KEYWORDS = ['embedding', 'imagen', 'veo', 'tts', 'aqa'];

function mapHttpFailure(status: number, bodyText: string): GeminiReceiptError {
  const lower = bodyText.toLowerCase();
  if (
    status === 401 ||
    status === 403 ||
    (status === 400 &&
      (lower.includes('api_key_invalid') ||
        lower.includes('api key not valid') ||
        lower.includes('permission_denied')))
  ) {
    return new GeminiReceiptError('INVALID_KEY', 'Gemini API key is invalid or unauthorized');
  }
  if (status === 404) {
    return new GeminiReceiptError('MODEL_UNAVAILABLE', 'Selected Gemini model is unavailable');
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return new GeminiReceiptError('QUOTA_EXCEEDED', 'Gemini API quota or rate limit exceeded');
  }
  if (status === 503 || lower.includes('unavailable') || lower.includes('overloaded')) {
    return new GeminiReceiptError(
      'SERVICE_OVERLOADED',
      'Selected Gemini model is temporarily overloaded'
    );
  }
  return new GeminiReceiptError('UNKNOWN', `Gemini API request failed (${status})`);
}

function buildGeminiUrl(model: GeminiModelId): string {
  const cleanId = model.trim().replace(/^models\//i, '') || DEFAULT_GEMINI_MODEL_ID;
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanId)}:generateContent`;
}

function normalizeToken(val: string): string {
  return val.toLowerCase().replace(/[^a-z0-9.]/g, '');
}

export function getThinkingConfigForModel(
  modelId: string
): Record<string, unknown> | undefined {
  const clean = modelId.trim().replace(/^models\//i, '').toLowerCase();
  if (clean.startsWith('gemini-4')) {
    return { thinkingLevel: 'LOW' };
  }
  if (clean.startsWith('gemini-3')) {
    return { thinkingLevel: 'MINIMAL' };
  }
  if (clean.startsWith('gemini-2.5')) {
    return { thinkingBudget: 0 };
  }
  return undefined;
}

export async function performAiHttpRequest(
  params: {
    url: string;
    method: 'GET' | 'POST';
    apiKey: string;
    authMode?: 'gemini' | 'bearer';
    body?: string;
    timeoutMs?: number;
    providerLabel?: string;
  },
  fetchImpl?: typeof fetch,
  signal?: AbortSignal
): Promise<HttpCallResult> {
  const timeoutMs = params.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS;
  const authMode = params.authMode ?? 'gemini';
  const providerLabel = params.providerLabel ?? (authMode === 'bearer' ? 'DeepSeek API' : 'Gemini API');
  const startedAt = Date.now();

  if (signal?.aborted) {
    throw new GeminiReceiptError('ABORTED', 'Request cancelled');
  }

  if (!fetchImpl && Capacitor.isNativePlatform()) {
    const res = await nativeGeminiHttpRequest(
      {
        url: params.url,
        method: params.method,
        apiKey: params.apiKey,
        authMode,
        body: params.body,
        connectTimeoutMs: Math.min(10_000, timeoutMs),
        readTimeoutMs: timeoutMs,
      },
      signal
    );

    const latencyMs = Math.max(1, res.latencyMs ?? Date.now() - startedAt);
    if (res.aborted) {
      throw new GeminiReceiptError('ABORTED', 'Receipt scan cancelled');
    }
    if (res.timedOut) {
      throw new GeminiReceiptError('TIMEOUT', `${providerLabel} request timed out`);
    }
    if (res.networkError) {
      throw new GeminiReceiptError('NETWORK_ERROR', res.message || 'Network connection failed');
    }

    return {
      status: Number(res.status ?? 0),
      ok: Boolean(res.ok),
      bodyText: res.body ?? '',
      latencyMs,
    };
  }

  const resolvedFetch = fetchImpl ?? fetch;
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const forwardAbort = () => {
    controller.abort();
  };
  signal?.addEventListener('abort', forwardAbort, { once: true });

  try {
    const headers: Record<string, string> =
      authMode === 'bearer'
        ? { Authorization: `Bearer ${params.apiKey}` }
        : { 'x-goog-api-key': params.apiKey };
    if (params.method === 'POST') {
      headers['Content-Type'] = 'application/json';
    }

    const response = await resolvedFetch(params.url, {
      method: params.method,
      signal: controller.signal,
      headers,
      body: params.method === 'POST' ? params.body : undefined,
    });

    const latencyMs = Math.max(1, Date.now() - startedAt);
    let bodyText = '';
    if (typeof response.text === 'function') {
      bodyText = await response.text().catch(() => '');
    } else if (typeof response.json === 'function') {
      const jsonObj = await response.json().catch(() => null);
      bodyText = jsonObj ? JSON.stringify(jsonObj) : '';
    }

    return {
      status: response.status,
      ok: response.ok,
      bodyText,
      latencyMs,
    };
  } catch (err) {
    if (timedOut) {
      throw new GeminiReceiptError('TIMEOUT', `${providerLabel} request timed out`);
    }
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw new GeminiReceiptError('ABORTED', 'Receipt scan cancelled');
    }
    throw new GeminiReceiptError(
      'NETWORK_ERROR',
      err instanceof Error ? err.message : 'Network connection failed'
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

function performGeminiRequest(
  params: {
    url: string;
    method: 'GET' | 'POST';
    apiKey: string;
    body?: string;
    timeoutMs?: number;
  },
  fetchImpl?: typeof fetch,
  signal?: AbortSignal
): Promise<HttpCallResult> {
  return performAiHttpRequest(
    { ...params, authMode: 'gemini', providerLabel: 'Gemini API' },
    fetchImpl,
    signal
  );
}

async function sendGenerateContentWithSelfHeal(
  params: {
    model: GeminiModelId;
    apiKey: string;
    contents: unknown[];
    generationConfig: Record<string, unknown>;
    timeoutMs?: number;
  },
  fetchImpl?: typeof fetch,
  signal?: AbortSignal
): Promise<HttpCallResult> {
  const url = buildGeminiUrl(params.model);
  const thinkingConfig = getThinkingConfigForModel(params.model);

  const firstGenConfig: Record<string, unknown> = thinkingConfig
    ? { ...params.generationConfig, thinkingConfig }
    : { ...params.generationConfig };

  const first = await performGeminiRequest(
    {
      url,
      method: 'POST',
      apiKey: params.apiKey,
      body: JSON.stringify({
        contents: params.contents,
        generationConfig: firstGenConfig,
      }),
      timeoutMs: params.timeoutMs,
    },
    fetchImpl,
    signal
  );

  if (
    !first.ok &&
    first.status === 400 &&
    thinkingConfig &&
    first.bodyText.toLowerCase().includes('thinking')
  ) {
    return performGeminiRequest(
      {
        url,
        method: 'POST',
        apiKey: params.apiKey,
        body: JSON.stringify({
          contents: params.contents,
          generationConfig: params.generationConfig,
        }),
        timeoutMs: params.timeoutMs,
      },
      fetchImpl,
      signal
    );
  }

  return first;
}

export async function fetchAvailableGeminiModels(
  apiKey: string,
  fetchImpl?: typeof fetch
): Promise<SyncedGeminiModel[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new GeminiReceiptError('MISSING_KEY', 'Gemini API key is missing');
  }

  const res = await performGeminiRequest(
    {
      url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
      method: 'GET',
      apiKey: trimmedKey,
      timeoutMs: 15_000,
    },
    fetchImpl
  );

  if (!res.ok) {
    throw mapHttpFailure(res.status, res.bodyText);
  }

  let payload: GeminiListModelsResponse;
  try {
    payload = JSON.parse(res.bodyText || '{}') as GeminiListModelsResponse;
  } catch {
    throw new GeminiReceiptError('PARSE_ERROR', 'Invalid models JSON response from Gemini API');
  }

  const out: SyncedGeminiModel[] = [];
  const seen = new Set<string>();
  for (const item of payload.models ?? []) {
    const rawName = (item.name ?? '').trim();
    const id = rawName.replace(/^models\//i, '');
    if (!id || seen.has(id)) continue;
    const lower = id.toLowerCase();
    if (!lower.includes('gemini')) continue;
    if (EXCLUDED_MODEL_KEYWORDS.some((kw) => lower.includes(kw))) continue;
    const methods = item.supportedGenerationMethods ?? [];
    if (methods.length > 0 && !methods.includes('generateContent')) continue;
    seen.add(id);
    out.push({
      id,
      displayName: (item.displayName ?? '').trim() || id,
    });
  }
  return out;
}

export function resolveLiveModelId(
  preferredId: string,
  syncedModels: SyncedGeminiModel[] = []
): string {
  const clean = preferredId.trim().replace(/^models\//i, '') || DEFAULT_GEMINI_MODEL_ID;
  if (syncedModels.length === 0) return clean;

  const exact = syncedModels.find((m) => m.id === clean);
  if (exact) return exact.id;

  const prefix = syncedModels.find((m) => m.id.startsWith(`${clean}-`));
  if (prefix) return prefix.id;

  const cleanToken = normalizeToken(clean);
  const byDisplay = syncedModels.find(
    (m) => normalizeToken(m.displayName) === cleanToken || normalizeToken(m.id) === cleanToken
  );
  if (byDisplay) return byDisplay.id;

  return clean;
}

export function getGeminiModelDisplayName(
  modelId: string,
  syncedModels: SyncedGeminiModel[] = []
): string {
  const clean = modelId.trim().replace(/^models\//i, '');
  if (!clean) return 'Gemini 3.5 Flash Lite';

  const curated = GEMINI_MODEL_OPTIONS.find(
    (opt) => opt.id === clean || clean.startsWith(`${opt.id}-`)
  );
  if (curated) return curated.name;

  const synced = syncedModels.find((m) => m.id === clean);
  if (synced?.displayName) return synced.displayName;

  return clean;
}

export function buildFallbackModelChain(
  primaryModelId: string,
  syncedModels: SyncedGeminiModel[] = [],
  modelCooldowns: Record<string, number> = {},
  nowMs = Date.now()
): string[] {
  const primaryResolved = resolveLiveModelId(primaryModelId, syncedModels);
  const sortedCurated = [...GEMINI_MODEL_OPTIONS]
    .sort((a, b) => a.fallbackPriority - b.fallbackPriority)
    .map((m) => resolveLiveModelId(m.id, syncedModels));

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const id of [primaryResolved, ...sortedCurated]) {
    if (id && !seen.has(id)) {
      seen.add(id);
      deduped.push(id);
    }
  }

  const available = deduped.filter((id) => !(modelCooldowns[id] > nowMs));
  return available.length > 0 ? available : [primaryResolved];
}

export async function testGeminiConnection(
  apiKey: string,
  model: GeminiModelId = DEFAULT_GEMINI_MODEL_ID,
  fetchImpl?: typeof fetch
): Promise<{ ok: true; latencyMs: number }> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new GeminiReceiptError('MISSING_KEY', 'Gemini API key is missing');
  }

  const res = await sendGenerateContentWithSelfHeal(
    {
      model,
      apiKey: trimmedKey,
      contents: [{ parts: [{ text: 'Reply OK' }] }],
      generationConfig: {
        maxOutputTokens: 8,
        temperature: 0,
      },
      timeoutMs: 15_000,
    },
    fetchImpl
  );

  if (!res.ok) {
    throw mapHttpFailure(res.status, res.bodyText);
  }

  return {
    ok: true,
    latencyMs: res.latencyMs,
  };
}

export function buildReceiptPrompt(params: {
  categories: Category[];
  currency: CurrencyCode;
  language: LanguageCode;
  todayIso: string;
}): string {
  const activeCategories = params.categories.filter((c) => !c.isArchived);
  const categoryLines = activeCategories
    .map((c) => `- id: "${c.id}" | type: ${c.type} | name: "${c.name}"`)
    .join('\n');

  const currencyHint =
    params.currency === 'VND' || params.currency === 'JPY' || params.currency === 'KRW'
      ? `Currency is ${params.currency} (zero-decimal integer). For example "150.000", "150,000", or "150k" in VND means integer 150000.`
      : `Currency is ${params.currency}. Return integer amount rounded appropriately for the ledger.`;

  return [
    'You are a precise receipt and bank-transfer screenshot analyzer for a personal finance app.',
    `Today ISO date: ${params.todayIso}.`,
    `User UI language: ${params.language}.`,
    currencyHint,
    '',
    'Available categories (MUST pick one matching categoryId from this list when clear, otherwise null):',
    categoryLines,
    '',
    'Rules:',
    '1. Determine "type": use "INCOME" ONLY if this is clearly an incoming transfer/credit/salary receipt; otherwise use "EXPENSE".',
    '2. Extract "amount": the final paid total amount as a positive integer number (ignore phone numbers, invoice IDs, tax codes, tendered cash, and change returned). If unreadable, return null.',
    '3. Pick "categoryId": exact "id" from the available categories whose "type" matches the transaction "type".',
    `4. Extract "txDate": transaction date in "YYYY-MM-DD" format. If missing or uncertain, use "${params.todayIso}".`,
    '5. Extract "merchant": short store/restaurant/bank sender name (<= 40 chars).',
    '6. Extract "summary": concise 2-6 word summary of items/purpose in the user UI language (<= 60 chars).',
    '7. Set "confidence": "high", "medium", or "low".',
    '',
    'Respond ONLY with valid JSON matching this schema:',
    '{',
    '  "type": "EXPENSE" | "INCOME",',
    '  "amount": number | null,',
    '  "categoryId": string | null,',
    '  "txDate": "YYYY-MM-DD",',
    '  "merchant": string,',
    '  "summary": string,',
    '  "confidence": "high" | "medium" | "low"',
    '}',
  ].join('\n');
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch) {
    return fencedMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function parseRawAmount(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const rounded = Math.round(raw);
    return rounded > 0 && rounded <= 999_999_999_999 ? rounded : null;
  }
  if (typeof raw === 'string') {
    const digits = raw.replace(/[^\d]/g, '');
    if (!digits) return null;
    const parsed = Number(digits);
    return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 999_999_999_999
      ? parsed
      : null;
  }
  return null;
}

export function parseReceiptAiText(
  textPart: string,
  params: Pick<AnalyzeReceiptParams, 'categories' | 'todayIso'>,
  startedAt: number
): ReceiptAiResult {
  let parsed: Record<string, unknown>;
  try {
    const cleanJson = stripJsonCodeFences(textPart);
    parsed = JSON.parse(cleanJson) as Record<string, unknown>;
  } catch {
    throw new GeminiReceiptError('PARSE_ERROR', 'Unable to parse AI JSON output');
  }

  const txType: 'EXPENSE' | 'INCOME' = parsed.type === 'INCOME' ? 'INCOME' : 'EXPENSE';
  const amount = parseRawAmount(parsed.amount);

  const requestedCatId = typeof parsed.categoryId === 'string' ? parsed.categoryId.trim() : '';
  const validCat = params.categories.find(
    (c) => !c.isArchived && c.id === requestedCatId && c.type === txType
  );
  const categoryId = validCat ? validCat.id : null;

  const rawDate = typeof parsed.txDate === 'string' ? parsed.txDate.trim() : '';
  const txDate = isValidIsoDate(rawDate) ? rawDate : params.todayIso;

  const merchant =
    typeof parsed.merchant === 'string' ? parsed.merchant.trim().slice(0, 48) : '';
  const summary =
    typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 70) : '';

  let note = '';
  if (merchant && summary && !summary.toLowerCase().includes(merchant.toLowerCase())) {
    note = `${merchant} - ${summary}`;
  } else {
    note = merchant || summary;
  }
  note = note.slice(0, 120).trim();

  const confidence: 'high' | 'medium' | 'low' =
    parsed.confidence === 'high' || parsed.confidence === 'low' ? parsed.confidence : 'medium';

  return {
    type: txType,
    amount,
    categoryId,
    txDate,
    merchant,
    summary,
    note,
    confidence,
    aiMs: Math.max(1, Date.now() - startedAt),
  };
}

export async function analyzeReceiptWithGemini(
  params: AnalyzeReceiptParams,
  fetchImpl?: typeof fetch,
  signal?: AbortSignal
): Promise<ReceiptAiResult> {
  const trimmedKey = params.apiKey.trim();
  if (!trimmedKey) {
    throw new GeminiReceiptError('MISSING_KEY', 'Gemini API key is missing');
  }
  if (!params.imageBase64) {
    throw new GeminiReceiptError('PARSE_ERROR', 'Missing receipt image payload');
  }

  const startedAt = Date.now();
  const res = await sendGenerateContentWithSelfHeal(
    {
      model: params.model,
      apiKey: trimmedKey,
      contents: [
        {
          parts: [
            { text: buildReceiptPrompt(params) },
            {
              inlineData: {
                mimeType: params.mimeType || 'image/jpeg',
                data: params.imageBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
        maxOutputTokens: 300,
      },
      timeoutMs: DEFAULT_GEMINI_TIMEOUT_MS,
    },
    fetchImpl,
    signal
  );

  if (!res.ok) {
    throw mapHttpFailure(res.status, res.bodyText);
  }

  let payload: GeminiGenerateResponse;
  try {
    payload = JSON.parse(res.bodyText || '{}') as GeminiGenerateResponse;
  } catch {
    throw new GeminiReceiptError('PARSE_ERROR', 'Invalid JSON envelope from Gemini API');
  }

  const textPart = payload.candidates?.[0]?.content?.parts?.find(
    (p) => typeof p.text === 'string' && p.text.trim().length > 0
  )?.text;

  if (!textPart) {
    throw new GeminiReceiptError('PARSE_ERROR', 'Gemini returned an empty response');
  }

  return parseReceiptAiText(textPart, params, startedAt);
}

const RETRIABLE_MODEL_ERROR_CODES = new Set<GeminiErrorCode>([
  'QUOTA_EXCEEDED',
  'MODEL_UNAVAILABLE',
  'SERVICE_OVERLOADED',
  'TIMEOUT',
]);

export async function analyzeReceiptWithAutoFallback(
  params: AnalyzeReceiptWithFallbackParams,
  fetchImpl?: typeof fetch,
  signal?: AbortSignal
): Promise<ReceiptAiFallbackResult> {
  const syncedModels = params.syncedModels ?? [];
  const primaryResolved = resolveLiveModelId(params.model, syncedModels);
  const candidates =
    params.autoFallback === false
      ? [primaryResolved]
      : buildFallbackModelChain(
          params.model,
          syncedModels,
          params.modelCooldowns ?? {}
        );

  const attemptedModels: string[] = [];
  let lastError: GeminiReceiptError | null = null;

  for (let idx = 0; idx < candidates.length; idx++) {
    const candidate = candidates[idx];
    attemptedModels.push(candidate);
    try {
      const result = await analyzeReceiptWithGemini(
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
        switchedFromModel:
          attemptedModels.length > 1 ? attemptedModels[0] : null,
        attemptedModels,
      };
    } catch (err) {
      const geminiErr =
        err instanceof GeminiReceiptError
          ? err
          : new GeminiReceiptError('UNKNOWN', 'Gemini request failed');
      lastError = geminiErr;

      if (!RETRIABLE_MODEL_ERROR_CODES.has(geminiErr.code)) {
        throw geminiErr;
      }

      params.onModelCooldown?.(candidate, geminiErr.code);

      const nextCandidate = candidates[idx + 1];
      if (!nextCandidate) {
        throw geminiErr;
      }
      params.onModelSwitch?.(candidate, nextCandidate);
    }
  }

  throw (
    lastError ??
    new GeminiReceiptError('QUOTA_EXCEEDED', 'All configured Gemini models exceeded quota')
  );
}
