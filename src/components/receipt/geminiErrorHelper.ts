import type { GeminiErrorCode } from '../../domain/geminiReceiptService';
import type { TranslationKey } from '../../i18n';

export function getGeminiErrorTranslationKey(code: GeminiErrorCode): TranslationKey {
  switch (code) {
    case 'MISSING_KEY':
      return 'receipt.errMissingKey';
    case 'INVALID_KEY':
      return 'receipt.errInvalidKey';
    case 'QUOTA_EXCEEDED':
    case 'SERVICE_OVERLOADED':
      return 'receipt.errQuotaExceeded';
    case 'NETWORK_ERROR':
      return 'receipt.errNetwork';
    case 'MODEL_UNAVAILABLE':
      return 'receipt.errModelUnavailable';
    case 'PARSE_ERROR':
      return 'receipt.errParse';
    case 'ABORTED':
      return 'receipt.errAborted';
    case 'TIMEOUT':
      return 'receipt.errTimeout';
    default:
      return 'receipt.errGeneric';
  }
}
