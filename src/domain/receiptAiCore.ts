import type { CurrencyCode, LanguageCode } from '../i18n';
import { isValidIsoDate } from './formatters';
import type { Category } from './types';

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

export interface ReceiptAiFallbackResult extends ReceiptAiResult {
  usedModel: string;
  switchedFromModel: string | null;
  attemptedModels: string[];
}

export const RETRIABLE_MODEL_ERROR_CODES = new Set<GeminiErrorCode>([
  'QUOTA_EXCEEDED',
  'MODEL_UNAVAILABLE',
  'SERVICE_OVERLOADED',
  'TIMEOUT',
]);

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
  params: { categories: Category[]; todayIso: string },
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

export async function runModelFallbackLoop(params: {
  candidates: string[];
  unknownErrorMessage: string;
  exhaustedErrorMessage: string;
  runCandidate: (modelId: string) => Promise<ReceiptAiResult>;
  onModelCooldown?: (modelId: string, code: GeminiErrorCode) => void;
  onModelSwitch?: (fromModelId: string, toModelId: string) => void;
}): Promise<ReceiptAiFallbackResult> {
  const attemptedModels: string[] = [];
  let lastError: GeminiReceiptError | null = null;

  for (let idx = 0; idx < params.candidates.length; idx += 1) {
    const candidate = params.candidates[idx];
    attemptedModels.push(candidate);
    try {
      const result = await params.runCandidate(candidate);
      return {
        ...result,
        usedModel: candidate,
        switchedFromModel: attemptedModels.length > 1 ? attemptedModels[0] : null,
        attemptedModels,
      };
    } catch (err) {
      const aiErr =
        err instanceof GeminiReceiptError
          ? err
          : new GeminiReceiptError('UNKNOWN', params.unknownErrorMessage);
      lastError = aiErr;

      if (!RETRIABLE_MODEL_ERROR_CODES.has(aiErr.code)) {
        throw aiErr;
      }

      params.onModelCooldown?.(candidate, aiErr.code);

      const nextCandidate = params.candidates[idx + 1];
      if (!nextCandidate) {
        throw aiErr;
      }
      params.onModelSwitch?.(candidate, nextCandidate);
    }
  }

  throw (
    lastError ??
    new GeminiReceiptError('QUOTA_EXCEEDED', params.exhaustedErrorMessage)
  );
}
