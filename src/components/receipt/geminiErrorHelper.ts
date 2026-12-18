import type { GeminiErrorCode } from '../../domain/geminiReceiptService';
import type { TranslationKey } from '../../i18n';

export function getGeminiErrorTranslationKey(code: GeminiErrorCode): TranslationKey {
  switch (code) {
    case 'MISSING_KEY':
      return 'receipt.errMissingKey';
    case 'INVALID_KEY':
      return 'receipt.errInvalidKey';
    case 'INSUFFICIENT_BALANCE':
      return 'receipt.errInsufficientBalance';
    case 'QUOTA_EXCEEDED':
    case 'SERVICE_OVERLOADED':
      return 'receipt.errQuotaExceeded';
    case 'NETWORK_ERROR':
      return 'receipt.errNetwork';
    case 'MODEL_UNAVAILABLE':
      return 'receipt.errModelUnavailable';
    case 'VISION_UNSUPPORTED':
      return 'receipt.errVisionUnsupported';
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
