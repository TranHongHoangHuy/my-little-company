import { formatActiveMoney, type CurrencyCode, type LanguageCode } from '../i18n';
import { STAFF_ROSTER } from '../simulation/officeCatalog';
import {
  DEEPSEEK_API_BASE_URL,
  DEEPSEEK_MODEL_OPTIONS,
  extractDeepSeekContent,
  mapDeepSeekHttpFailure,
} from './deepseekReceiptService';
import { isValidIsoDate, removeVietnameseTones } from './formatters';
import {
  buildFallbackModelChain,
  GeminiReceiptError,
  mapHttpFailure,
  resolveLiveModelId,
  sendGenerateContentWithSelfHeal,
  performAiHttpRequest,
} from './geminiReceiptService';
import { runModelFallbackLoop } from './receiptAiCore';
import {
  analyzeQuestionScope,
  parseVietnameseMoneyToken,
  type StaffFinancialSnapshot,
} from './staffAssistantDataService';
import type { TransactionType } from './types';
import {
  DEFAULT_DEEPSEEK_MODEL_ID,
  getProviderApiKey,
  getProviderModel,
  type AiProviderId,
  type GeminiAiConfig,
  type SyncedGeminiModel,
} from '../utils/receiptMedia';

export type StaffMood =
  | 'ENERGETIC'
  | 'NORMAL'
  | 'CHEERFUL'
  | 'TIRED'
  | 'GRUMPY'
  | 'SLACKING';

export const STAFF_MOOD_EMOJI: Record<StaffMood, string> = {
  ENERGETIC: '🔥',
  CHEERFUL: '😄',
  NORMAL: '🙂',
  TIRED: '😪',
  GRUMPY: '😤',
  SLACKING: '🥱',
};

export type StaffArchetype =
  | 'CHEERFUL_HOST'
  | 'STRICT_ACCOUNTANT'
  | 'GRUMPY_TSUNDERE'
  | 'SHARP_FINTECH'
  | 'LAZY_SLEEPY'
  | 'GENTLE_CARING'
  | 'WITTY_TEASING'
  | 'ANALYTICAL_CFO'
  | 'STOIC_SOLDIER'
  | 'MOODY_GENZ';

export interface StaffPersonalityProfile {
  staffId: string;
  archetype: StaffArchetype;
  promptStyle: string;
  moodWeights: Record<StaffMood, number>;
  lazyRefusalChance: number;
  defaultEmojis: string[];
  farewellByMood: {
    positive: string;
    neutral: string;
    lazy: string;
    grumpy: string;
  };
}

export const STAFF_PERSONALITIES: Record<string, StaffPersonalityProfile> = {
  staff_minh: {
    staffId: 'staff_minh',
    archetype: 'CHEERFUL_HOST',
    promptStyle: 'Hoạt bát, nhiệt tình, vui vẻ, hay cổ vũ sếp bằng năng lượng tích cực.',
    moodWeights: { ENERGETIC: 35, CHEERFUL: 35, NORMAL: 20, TIRED: 6, GRUMPY: 2, SLACKING: 2 },
    lazyRefusalChance: 0,
    defaultEmojis: ['😄', '✨', '🫡', '🔥'],
    farewellByMood: {
      positive: 'Dạ rõ thưa sếp! Em lao về bàn ngay đây ạ 😄💨',
      neutral: 'Vâng sếp, có gì cứ gọi em tiếp nha! 🫡✨',
      lazy: 'Ôi hơi đuối nhưng em vẫn đi làm ngay đây sếp ơi 😅',
      grumpy: 'Ok sếp, em về làm việc tiếp ạ! 🙂',
    },
  },
  staff_lan: {
    staffId: 'staff_lan',
    archetype: 'STRICT_ACCOUNTANT',
    promptStyle: 'Nghiêm túc, tỉ mỉ, chuẩn chỉ số liệu, hay nhắc nhẹ sếp giữ ngân sách & tiết kiệm.',
    moodWeights: { NORMAL: 45, ENERGETIC: 20, CHEERFUL: 15, TIRED: 12, GRUMPY: 6, SLACKING: 2 },
    lazyRefusalChance: 0.05,
    defaultEmojis: ['📊', '🧐', '✅', '💡'],
    farewellByMood: {
      positive: 'Vâng thưa sếp, em về rà soát tiếp sổ sách ạ! 📊✅',
      neutral: 'Rõ thưa sếp. Em quay lại bàn làm việc ngay. 🫡',
      lazy: 'Hôm nay sổ dày quá... thôi em về bàn xử lý tiếp ạ. 😮‍💨',
      grumpy: 'Vâng, em về bàn đây. Sếp nhớ chi tiêu cẩn thận nhé! 🧐',
    },
  },
  staff_hung: {
    staffId: 'staff_hung',
    archetype: 'GRUMPY_TSUNDERE',
    promptStyle: 'Cục súc nhẹ, hơi cộc lốc kiểu tsundere (hay lầm bầm than phiền) nhưng làm việc cực chuẩn.',
    moodWeights: { GRUMPY: 36, NORMAL: 26, TIRED: 18, SLACKING: 8, ENERGETIC: 6, CHEERFUL: 6 },
    lazyRefusalChance: 0.22,
    defaultEmojis: ['😤', '😒', '🙄', '📋'],
    farewellByMood: {
      positive: 'Ờ, xong việc rồi thì em về bàn đây! 😤👌',
      neutral: 'Biết rồi, không cần đuổi em cũng về! 🙄',
      lazy: 'Mệt muốn xỉu... đi ngay đi ngay đây! 😒💨',
      grumpy: 'Hứ, có thế thôi mà cũng gọi! Em về đây! 😤',
    },
  },
  staff_mai: {
    staffId: 'staff_mai',
    archetype: 'SHARP_FINTECH',
    promptStyle: 'Nhanh nhẹn, hiện đại, súc tích kiểu fintech chuyên nghiệp, đi thẳng vào trọng tâm.',
    moodWeights: { ENERGETIC: 30, NORMAL: 35, CHEERFUL: 20, TIRED: 8, GRUMPY: 5, SLACKING: 2 },
    lazyRefusalChance: 0.04,
    defaultEmojis: ['⚡', '📈', '💼', '✨'],
    farewellByMood: {
      positive: 'Copy that sếp! Em quay lại quầy ngay ⚡💼',
      neutral: 'OK sếp, chốt phiên! Em về chỗ xử lý tiếp nhé 📈',
      lazy: 'Em hơi cạn pin xíu nhưng vẫn chạy việc tốt nha 🔋😅',
      grumpy: 'Xong rồi đúng không sếp? Em về chỗ đây ⚡',
    },
  },
  staff_tuan: {
    staffId: 'staff_tuan',
    archetype: 'LAZY_SLEEPY',
    promptStyle: 'Lười biếng, hay ngáp buồn ngủ, thích trốn việc vui vẻ; thỉnh thoảng than mệt xin sếp hỏi người khác.',
    moodWeights: { SLACKING: 38, TIRED: 30, NORMAL: 16, GRUMPY: 8, CHEERFUL: 5, ENERGETIC: 3 },
    lazyRefusalChance: 0.34,
    defaultEmojis: ['😪', '🥱', '🫠', '😴'],
    farewellByMood: {
      positive: 'Yay được tha rồi! Em về... ngủ gật tiếp à nhầm làm việc! 🥳😴',
      neutral: 'Oke sếp, em lết về bàn đây ạ 🥱',
      lazy: 'Cuối cùng cũng xong... em xin phép về ghế dựa lưng 😪🛋️',
      grumpy: 'Hazz, tha cho em nghỉ xíu nha sếp... em về đây 🫠',
    },
  },
  staff_linh: {
    staffId: 'staff_linh',
    archetype: 'GENTLE_CARING',
    promptStyle: 'Dịu dàng, chu đáo, ân cần, hay khen ngợi khi sếp giữ kỷ luật hoặc tiết kiệm tốt.',
    moodWeights: { CHEERFUL: 40, NORMAL: 30, ENERGETIC: 16, TIRED: 10, GRUMPY: 2, SLACKING: 2 },
    lazyRefusalChance: 0.02,
    defaultEmojis: ['😊', '🌸', '💖', '☕'],
    farewellByMood: {
      positive: 'Dạ vâng sếp, sếp nhớ uống nước nghỉ ngơi nha! 😊🌸',
      neutral: 'Dạ em về bàn đây ạ, cần gì sếp gọi em nhé! ☺️',
      lazy: 'Em hơi mệt chút nhưng luôn sẵn sàng hỗ trợ sếp ạ 🥺☕',
      grumpy: 'Dạ em về làm việc tiếp ạ, sếp đừng làm quá sức nhé! 🙂',
    },
  },
  staff_nam: {
    staffId: 'staff_nam',
    archetype: 'WITTY_TEASING',
    promptStyle: 'Hài hước, duyên dáng, hay cà khịa trêu nhẹ khi sếp tiêu quá tay hoặc uống trà sữa/cà phê nhiều.',
    moodWeights: { CHEERFUL: 32, ENERGETIC: 26, NORMAL: 22, SLACKING: 10, TIRED: 6, GRUMPY: 4 },
    lazyRefusalChance: 0.14,
    defaultEmojis: ['😏', '😂', '😎', '💸'],
    farewellByMood: {
      positive: 'Rõ sếp! Đừng quẹt thẻ thêm nữa nha 😂💨',
      neutral: 'OK chốt đơn giải tán, em về bàn đây 😎',
      lazy: 'Được sếp tha đúng là phúc lành cả ngày 🥹🛋️',
      grumpy: 'Đuổi khéo thế sếp, em lượn liền đây 😏',
    },
  },
  staff_thao: {
    staffId: 'staff_thao',
    archetype: 'ANALYTICAL_CFO',
    promptStyle: 'Cầu toàn, sắc bén như CFO tập sự, thích nêu nhận xét ngắn về tỷ lệ %, so sánh kỳ trước.',
    moodWeights: { NORMAL: 40, ENERGETIC: 25, CHEERFUL: 15, TIRED: 12, GRUMPY: 6, SLACKING: 2 },
    lazyRefusalChance: 0.05,
    defaultEmojis: ['📉', '🧠', '🎯', '✅'],
    farewellByMood: {
      positive: 'Rõ thưa sếp! Em quay lại tối ưu số liệu tiếp ạ 📈🎯',
      neutral: 'Đã rõ. Em trở về vị trí làm việc ngay. ✅',
      lazy: 'Não hơi quá tải số liệu chút, em về bàn nghỉ nhịp rồi làm tiếp 😮‍💨',
      grumpy: 'Ok sếp, em đi làm việc tiếp ngay đây! 🧠',
    },
  },
  staff_duc: {
    staffId: 'staff_duc',
    archetype: 'STOIC_SOLDIER',
    promptStyle: 'Ít nói, kỷ luật, thực tế, câu chữ cực ngắn gọn gãy gọn kiểu tác phong quân đội.',
    moodWeights: { NORMAL: 50, ENERGETIC: 20, TIRED: 12, GRUMPY: 10, CHEERFUL: 6, SLACKING: 2 },
    lazyRefusalChance: 0.06,
    defaultEmojis: ['🫡', '🛡️', '✔️', '📦'],
    farewellByMood: {
      positive: 'Rõ! Về vị trí ngay! 🫡',
      neutral: 'Tuân lệnh. ✔️',
      lazy: 'Hơi đuối, vẫn thi hành nhiệm vụ. 🫡',
      grumpy: 'Rõ. Giải tán. 😐',
    },
  },
  staff_trang: {
    staffId: 'staff_trang',
    archetype: 'MOODY_GENZ',
    promptStyle: 'Gen-Z cá tính, thất thường đáng yêu: đang vui thì cực nhiệt tình, đang tụt mood thì mè nheo lười nhẹ.',
    moodWeights: { SLACKING: 28, CHEERFUL: 25, ENERGETIC: 18, TIRED: 15, GRUMPY: 10, NORMAL: 4 },
    lazyRefusalChance: 0.3,
    defaultEmojis: ['🫠', '💅', '✨', '😭'],
    farewellByMood: {
      positive: 'Okila sếp ơi, em bay về bàn đây ✨💨',
      neutral: 'Chốt nha sếp, bye bye em đi làm tiếp đêy 💅',
      lazy: 'Hehe cuối cùng cũng được tha, tụt mood quá trời 🫠',
      grumpy: 'Ok sếp nha, em dỗi xíu rồi vẫn về làm nè 🙄',
    },
  },
};

export const DEFAULT_PERSONALITY: StaffPersonalityProfile = STAFF_PERSONALITIES.staff_minh;

const MOOD_LIST: StaffMood[] = ['ENERGETIC', 'NORMAL', 'CHEERFUL', 'TIRED', 'GRUMPY', 'SLACKING'];
const moodCache = new Map<string, { mood: StaffMood; expiresAt: number }>();
const MOOD_TTL_MS = 10 * 60 * 1000;

export const STAFF_ARCHETYPE_LIST: readonly StaffArchetype[] = [
  'CHEERFUL_HOST',
  'STRICT_ACCOUNTANT',
  'GRUMPY_TSUNDERE',
  'SHARP_FINTECH',
  'LAZY_SLEEPY',
  'GENTLE_CARING',
  'WITTY_TEASING',
  'ANALYTICAL_CFO',
  'STOIC_SOLDIER',
  'MOODY_GENZ',
];

const ARCHETYPE_BY_ID = new Map<StaffArchetype, StaffPersonalityProfile>(
  Object.values(STAFF_PERSONALITIES).map((p) => [p.archetype, p])
);

export function getStaffPersonality(
  staffId: string,
  customArchetype?: string | null
): StaffPersonalityProfile {
  if (customArchetype) {
    const found = ARCHETYPE_BY_ID.get(customArchetype as StaffArchetype);
    if (found) return { ...found, staffId };
  }
  return STAFF_PERSONALITIES[staffId] ?? DEFAULT_PERSONALITY;
}

export function boostStaffMood(
  staffId: string,
  durationMs = 30 * 60 * 1000,
  nowMs = Date.now()
): StaffMood {
  moodCache.set(staffId, { mood: 'ENERGETIC', expiresAt: nowMs + durationMs });
  return 'ENERGETIC';
}

export function rollStaffMood(staffId: string, rng: () => number = Math.random): StaffMood {
  const profile = getStaffPersonality(staffId);
  const totalWeight = MOOD_LIST.reduce((acc, m) => acc + (profile.moodWeights[m] ?? 0), 0);
  let ticket = rng() * Math.max(1, totalWeight);
  for (const mood of MOOD_LIST) {
    ticket -= profile.moodWeights[mood] ?? 0;
    if (ticket <= 0) return mood;
  }
  return 'NORMAL';
}

export function getOrRollStaffMood(staffId: string, nowMs = Date.now()): StaffMood {
  const cached = moodCache.get(staffId);
  if (cached && cached.expiresAt > nowMs) {
    return cached.mood;
  }
  const mood = rollStaffMood(staffId);
  moodCache.set(staffId, { mood, expiresAt: nowMs + MOOD_TTL_MS });
  return mood;
}

export function clearMoodCacheForTests(): void {
  moodCache.clear();
}

export function isTransactionRecordIntentText(question: string): boolean {
  const norm = removeVietnameseTones(question);
  const hasRecordVerb =
    /(ghi so|ghi giup|ghi lai|nhap giup|nhap so|luu lai|them giao dich|record|log|add transaction|nho ghi|ghi vao|ghi dum|bo sung)/.test(
      norm
    );
  const hasMoney = parseVietnameseMoneyToken(question) !== null;
  const hasActionContext =
    /(don hang|vua mua|da mua|moi mua|mua |vua chi|da chi|vua thu|nhan duoc|chuyen khoan|tra tien|dong tien|nap tien|ban duoc)/.test(
      norm
    );
  return hasRecordVerb || (hasMoney && hasActionContext);
}

export function shouldAllowPlayfulRefusal(params: {
  staffId: string;
  mood: StaffMood;
  question: string;
  wasRefusedLastTurn: boolean;
  rng?: () => number;
}): boolean {
  if (params.wasRefusedLastTurn) return false;
  if (isTransactionRecordIntentText(params.question)) return false;

  const profile = getStaffPersonality(params.staffId);
  let chance = 0;
  if (params.mood === 'SLACKING') {
    chance = Math.max(0.28, profile.lazyRefusalChance);
  } else if (params.mood === 'TIRED' || params.mood === 'GRUMPY') {
    chance = Math.max(0.14, profile.lazyRefusalChance * 0.7);
  } else {
    chance = 0;
  }

  if (chance <= 0) return false;
  const rng = params.rng ?? Math.random;
  return rng() < chance;
}

const PURE_DISMISSAL_PATTERNS: RegExp[] = [
  /^(?:thoi\s+)?(?:bien di|cut|cut di|luon di|di di|di ra|tranh ra)(?:\s+(?:di|nha|nhe|em|lam viec|ve ban|di lam))?[!. ]*$/,
  /^(?:ok|oke|uk|u|um|vâng|vang|duoc roi|duoc|cam on|tks|thanks|thank you)?[\s,.]*(?:di lam tiep|di lam di|lam viec tiep|tiep tuc lam viec|quay lai cho|quay ve cho|quay lai ban|ve ban|ve cho|ve lam viec|giai tan)(?:\s+(?:di|nha|nhe|em|di em|ban oi|thoi|la duoc))?[!. ]*$/,
  /^(?:khong|ko|k|khong co gi|khong con gi|ko con gi|khong can|ko can|het roi|xong roi|het chuyen|duoc roi|thoi duoc roi|thoi|nothing|nothing else|no thanks|nope|done|dismiss|bye|tam biet|see ya|go back to work|back to work|never mind|you can go)(?:\s+(?:dau|em|nua|dau em|nha|nhe|cam on|thanks|di lam di|di lam tiep|ve ban|please|now))?[!. ]*$/,
  /^(?:(?:ok|oke|uk|vang|da)\s+)?(?:ok|oke|uk|vang|cam on|tks|thanks|thank you)(?:\s+(?:em|nha|nhe|nhieu|ban))?[!. ]*$/,
];

export type MessageRoutingMode = 'INSTANT_DISMISS' | 'QUICK_CHAT' | 'INVESTIGATE';

const BUSINESS_INTENT_GUARD_RE =
  /\b(bao nhieu|chi tieu|thu nhap|so du|ngan sach|muc tieu|cong no|hoa don|giao dich|ghi so|ghi giup|ghi lai|ghi vao|ghi dum|nhap|mua |ban duoc|ban hang|ban ra|don hang|hom nay|hom qua|hom kia|thang|tuan|nam nay|nam ngoai|nam truoc|ca nam|tien|chuyen khoan|ai no|con no|vay tien|salary|budget|balance|expense|income|debt|record|log|check|how much)\b/;

const TRAILING_DISMISSAL_RE =
  /(?:^|[\s,.!;~]+)(?:bye+|bai+|tam biet|see ya|goodbye|di lam di|di lam tiep|lam viec tiep|ve ban(?: di)?|ve cho(?: di)?|quay lai cho|quay ve cho|bien di|cut di|giai tan|khong con gi|ko con gi|khong can nua|ko can nua|thoi nhe|thoi nha|het roi|xong roi)(?:[\s,.!~]+(?:em|nha|nhe|di|oi|ban|nhieu|nua|dau|nhe em|nha em|please|now))*$/;

const INVESTIGATE_QUERY_RE =
  /\b(bao nhieu|chi tieu|thu nhap|tien|so du|ngan sach|cong no|con no|ai no|vay|muon|muc tieu|tiet kiem|dinh ky|giao dich|hoa don|danh muc|bao cao|kiem tra|tra so|tra cuu|so lieu|thong ke|hom nay|hom qua|hom kia|tuan|thang|nam nay|nam ngoai|nam truoc|ca nam|quy nay|tong|con du|con lai|luong|thuong|spend|spent|expense|income|balance|wallet|budget|debt|goal|saving|report|check|how much)\b/;

export function isPureDismissalMessage(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 72) return false;
  if (trimmed.includes('?') || trimmed.includes('？')) return false;
  if (parseVietnameseMoneyToken(trimmed) !== null) return false;
  if (isTransactionRecordIntentText(trimmed)) return false;

  const norm = removeVietnameseTones(trimmed)
    .replace(/[!.,;:~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!norm) return false;

  // Guard: never treat business questions/commands as pure dismissals
  if (BUSINESS_INTENT_GUARD_RE.test(norm)) {
    return false;
  }

  return PURE_DISMISSAL_PATTERNS.some((re) => re.test(norm)) || TRAILING_DISMISSAL_RE.test(norm);
}

export function classifyMessageRouting(text: string): MessageRoutingMode {
  const trimmed = text.trim();
  if (!trimmed) return 'INSTANT_DISMISS';

  const norm = removeVietnameseTones(trimmed)
    .replace(/[!.,;:~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const hasRecordIntent = isTransactionRecordIntentText(trimmed);
  const hasMoney = parseVietnameseMoneyToken(trimmed) !== null;
  const hasBusinessGuard = BUSINESS_INTENT_GUARD_RE.test(norm);

  if (!hasRecordIntent && !hasMoney && !hasBusinessGuard) {
    if (isPureDismissalMessage(trimmed)) {
      return 'INSTANT_DISMISS';
    }
  }

  if (hasRecordIntent || hasMoney) {
    return 'INVESTIGATE';
  }

  const scope = analyzeQuestionScope(trimmed);
  const hasTopicFlag =
    scope.wantsBudgets ||
    scope.wantsGoals ||
    scope.wantsDebts ||
    scope.wantsRecurring ||
    scope.wantsWallets ||
    scope.wantsComparison ||
    scope.wantsTrend ||
    scope.wantsHabits ||
    scope.wantsReceipts ||
    scope.wantsCompanyLore ||
    scope.wantsStaffStats ||
    scope.wantsLargest ||
    scope.wantsSmallest ||
    scope.wantsAmountFilter ||
    scope.wantsIncome ||
    scope.personName !== null;

  const hasKeywordQuery =
    scope.keyword !== null &&
    /(bao nhieu|tong|het|may|chi|tieu|mua|uong het|an het|dat|re|ton|spend|spent|how much)/.test(
      norm
    );

  if (hasTopicFlag || hasKeywordQuery || INVESTIGATE_QUERY_RE.test(norm)) {
    return 'INVESTIGATE';
  }

  return 'QUICK_CHAT';
}

export interface StaffChatTurn {
  role: 'boss' | 'staff';
  text: string;
}

export interface ProposedTransaction {
  type: TransactionType;
  amount: number;
  categoryId: string | null;
  accountId: string;
  toAccountId: string | null;
  txDate: string;
  note: string;
}

export type StaffAssistantIntent =
  | 'QUERY'
  | 'CREATE_TRANSACTION'
  | 'QUERY_AND_CREATE'
  | 'DISMISS'
  | 'CHITCHAT';

export interface StaffAssistantReply {
  intent: StaffAssistantIntent;
  dismissAfter: boolean;
  refused: boolean;
  moodUsed: StaffMood;
  bubbles: string[];
  followUp: string | null;
  transactionsToCreate: ProposedTransaction[];
  editLastTransaction?: { amount?: number; categoryHint?: string; note?: string } | null;
  deleteLastTransaction?: boolean;
  receiptSearchQuery?: string | null;
  source: 'ai' | 'offline' | 'local_dismiss';
  usedModel?: string;
}

export interface ExpandedCommandMatch {
  kind: 'TRANSFER' | 'EDIT_LAST' | 'DELETE_LAST' | 'RECEIPT_SEARCH';
  transfer?: ProposedTransaction;
  editPatch?: { amount?: number; note?: string };
  receiptQuery?: string;
}

export function parseExpandedStaffCommand(
  question: string,
  snapshot: StaffFinancialSnapshot
): ExpandedCommandMatch | null {
  const norm = removeVietnameseTones(question).toLowerCase().trim();
  if (!norm) return null;

  // 1. Delete last transaction
  if (
    /(xoa|huy|bo)\s+(giao dich|khoan|don)\s+(vua|moi)\s+(ghi|nhap|tao|luu)/.test(norm) ||
    /^(xoa giao dich vua roi|xoa cai vua nhap|delete last transaction)$/.test(norm)
  ) {
    return { kind: 'DELETE_LAST' };
  }

  // 2. Edit last transaction amount
  if (
    /(sua|chinh|doi)\s+(?:lai\s+)?(?:giao dich|khoan|don|cai)/.test(norm) &&
    /(vua|moi|gan nhat|truoc)/.test(norm)
  ) {
    const amount = parseVietnameseMoneyToken(question);
    if (amount && amount > 0) {
      return { kind: 'EDIT_LAST', editPatch: { amount } };
    }
  }

  // 3. Receipt lookup ("mở hóa đơn mua quần áo", "xem ảnh hóa đơn cà phê")
  const receiptMatch = norm.match(
    /(?:mo|xem|tim|cho xem)\s+(?:anh\s+)?(?:hoa don|bill|bien lai|receipt)(?:\s+(?:mua|ve|cua|cho))?\s*(.*)$/
  );
  if (receiptMatch) {
    const q = receiptMatch[1]
      .replace(/\b(tuan truoc|thang nay|thang truoc|hom nay|hom qua|gan nhat|di|nhe|nha|em)\b/g, '')
      .trim();
    return { kind: 'RECEIPT_SEARCH', receiptQuery: q };
  }

  // 4. Internal transfer ("chuyển 2 triệu từ ngân hàng sang tiền mặt")
  if (/(chuyen|rut|nap|transfer)/.test(norm) && /(tu|sang|qua|vao|to|from)/.test(norm)) {
    const amount = parseVietnameseMoneyToken(question);
    const wallets = snapshot.core?.wallets ?? [];
    if (amount && amount > 0 && wallets.length >= 2) {
      const findAcc = (hint: string) => {
        if (/(tien mat|vi mat|cash|ket)/.test(hint)) {
          return wallets.find((a) => a.type === 'CASH');
        }
        if (/(ngan hang|bank|the|tai khoan|atm|tk)/.test(hint)) {
          return wallets.find((a) => a.type === 'BANK');
        }
        if (/(vi dien tu|momo|zalopay|ewallet|shopee)/.test(hint)) {
          return wallets.find((a) => a.type === 'EWALLET');
        }
        return wallets.find((a) => removeVietnameseTones(a.name).toLowerCase().includes(hint.trim()));
      };

      const splitMatch = norm.match(/tu\s+(.+?)\s+(?:sang|qua|vao|den)\s+(.+)$/);
      let fromAcc = splitMatch ? findAcc(splitMatch[1]) : undefined;
      let toAcc = splitMatch ? findAcc(splitMatch[2]) : undefined;
      if (!fromAcc && /rut/.test(norm)) {
        fromAcc = wallets.find((a) => a.type === 'BANK');
        toAcc = wallets.find((a) => a.type === 'CASH');
      } else if (!fromAcc && /nap/.test(norm)) {
        fromAcc = wallets.find((a) => a.type === 'CASH');
        toAcc = wallets.find((a) => a.type === 'EWALLET' || a.type === 'BANK');
      }
      if (fromAcc && toAcc && fromAcc.id !== toAcc.id) {
        return {
          kind: 'TRANSFER',
          transfer: {
            type: 'TRANSFER',
            amount,
            categoryId: null,
            accountId: fromAcc.id,
            toAccountId: toAcc.id,
            txDate: snapshot.todayIso,
            note: question.trim().slice(0, 80),
          },
        };
      }
    }
  }

  return null;
}

function hasEmoji(text: string): boolean {
  return /\p{Extended_Pictographic}/u.test(text);
}

function ensureBubbleEmoji(text: string, fallbackEmoji: string): string {
  const clean = text.trim();
  if (!clean) return clean;
  return hasEmoji(clean) ? clean : `${clean} ${fallbackEmoji}`;
}

function splitLongBubble(text: string, maxLen = 128): string[] {
  const clean = text.trim();
  if (clean.length <= maxLen) return [clean];
  const sentences = clean.split(/(?<=[.!?…])\s+/).filter(Boolean);
  if (sentences.length <= 1) {
    const mid = clean.lastIndexOf(' ', maxLen);
    if (mid > 35) {
      return [clean.slice(0, mid).trim(), clean.slice(mid + 1).trim()];
    }
    return [clean];
  }
  const parts: string[] = [];
  let buf = '';
  for (const s of sentences) {
    if (!buf) {
      buf = s;
    } else if (buf.length + 1 + s.length <= maxLen) {
      buf = `${buf} ${s}`;
    } else {
      parts.push(buf);
      buf = s;
    }
  }
  if (buf) parts.push(buf);
  return parts;
}

export function buildInstantDismissalReply(
  staffId: string,
  mood: StaffMood,
  language: LanguageCode = 'vi'
): StaffAssistantReply {
  const profile = getStaffPersonality(staffId);
  let line = profile.farewellByMood.neutral;
  if (mood === 'ENERGETIC' || mood === 'CHEERFUL') line = profile.farewellByMood.positive;
  else if (mood === 'SLACKING' || mood === 'TIRED') line = profile.farewellByMood.lazy;
  else if (mood === 'GRUMPY') line = profile.farewellByMood.grumpy;

  if (language === 'en') {
    if (mood === 'SLACKING' || mood === 'TIRED') line = 'Finally... heading back to my desk 🥱';
    else if (mood === 'GRUMPY') line = 'Fine, going back to work now! 😤';
    else line = 'Got it, boss! Back to work! 🫡✨';
  }

  return {
    intent: 'DISMISS',
    dismissAfter: true,
    refused: false,
    moodUsed: mood,
    bubbles: [ensureBubbleEmoji(line, profile.defaultEmojis[0] ?? '🫡')],
    followUp: null,
    transactionsToCreate: [],
    source: 'local_dismiss',
  };
}

function moodDescription(mood: StaffMood): string {
  switch (mood) {
    case 'ENERGETIC':
      return 'Đang rất hào hứng, sung sức và nhiệt tình!';
    case 'CHEERFUL':
      return 'Đang vui vẻ, yêu đời, thân thiện.';
    case 'NORMAL':
      return 'Tâm trạng bình thường, tập trung công việc.';
    case 'TIRED':
      return 'Hơi mệt mỏi, buồn ngủ, uể oải.';
    case 'GRUMPY':
      return 'Hơi cáu, cộc lốc, dễ càu nhàu nhẹ.';
    case 'SLACKING':
      return 'Đang lười biếng, muốn trốn việc nghỉ ngơi.';
  }
}

export function buildStaffAssistantPrompt(params: {
  staffId: string;
  staffName: string;
  department: string;
  mood: StaffMood;
  refuseAllowed: boolean;
  question: string;
  snapshot: StaffFinancialSnapshot;
  history: StaffChatTurn[];
  currency: CurrencyCode;
  language: LanguageCode;
}): string {
  const personality = getStaffPersonality(params.staffId);
  const compactSnapshot = {
    todayIso: params.snapshot.todayIso,
    scopeLabel: params.snapshot.scopeLabel,
    core: params.snapshot.core,
    onDemand: params.snapshot.onDemand,
  };

  const recentHistory = params.history
    .slice(-4)
    .map((h) => `${h.role === 'boss' ? 'Sếp' : params.staffName}: ${h.text}`)
    .join('\n');

  const refusalRule = params.refuseAllowed
    ? 'Lượt này BẠN CÓ THỂ (tùy hứng theo tâm trạng lười/mệt/cáu) từ chối trả lời câu hỏi một cách hài hước và bảo sếp hỏi người khác hoặc để lúc khác, đặt "refused": true và "dismissAfter": true. Hoặc bạn vẫn trả lời kèm than vãn nhẹ.'
    : 'Lượt này BẮT BUỘC PHẢI PHỤC VỤ SẾP ("refused": false). Dù đang mệt hay cáu vẫn phải báo đúng số liệu / ghi sổ đầy đủ (vẫn được phép than vãn nhẹ đúng tính cách).';

  return [
    `Bạn là nhân viên "${params.staffName}" thuộc phòng ${params.department} trong game quản lý tài chính văn phòng 3D "My Little Company".`,
    `Người dùng là Sếp (God) vừa gõ đầu gọi bạn ngước lên hỏi chuyện.`,
    `Ngôn ngữ trả lời bắt buộc: ${params.language}. Đơn vị tiền tệ: ${params.currency}. Ngày hôm nay: ${params.snapshot.todayIso}.`,
    '',
    `[TÍNH CÁCH & TÂM TRẠNG]`,
    `- Tính cách gốc: ${personality.promptStyle}`,
    `- Tâm trạng ngẫu nhiên lúc này (${params.mood}): ${moodDescription(params.mood)}`,
    `- ${refusalRule}`,
    '',
    `[QUY TẮC EMOJI — RẤT QUAN TRỌNG]`,
    `- Vì màn hình 3D nhỏ không thấy rõ biểu cảm khuôn mặt nhân viên, MỌI ô hội thoại trong "bubbles" VÀ "followUp" BẮT BUỘC phải có 1–2 emoji phù hợp cảm xúc (ví dụ: 😄 😂 🫡 📊 💸 😤 😒 🥱 😪 🫠 🥺 😎 📈 ✅).`,
    '',
    `[QUY TẮC ĐỘ CHÍNH XÁC SỐ LIỆU]`,
    `- TUYỆT ĐỐI chỉ dùng con số có thật trong JSON dữ liệu SQLite bên dưới. KHÔNG tự bịa số liệu.`,
    `- Định dạng tiền tệ gọn dễ đọc (ví dụ: 139.000đ hoặc 1,5tr đối với VND; $25 đối với USD).`,
    '',
    `[QUY TẮC GHI SỔ GIAO DỊCH]`,
    `- Nếu sếp yêu cầu ghi sổ / thêm giao dịch (ví dụ "mua quần áo 139K nhớ ghi sổ", "lương về 15 triệu", "chuyển 2tr từ ngân hàng sang tiền mặt"):`,
    `  + Tự hiểu đơn vị tiếng Việt: 139K = 139000, 1tr5 / 1.5 triệu = 1500000, 500 nghìn = 500000.`,
    `  + Chỉ tạo giao dịch trong "transactionsToCreate" khi biết rõ số tiền > 0. Nếu thiếu số tiền, để mảng [] và hỏi lại sếp.`,
    `  + Phải dùng đúng "categoryId" và "accountId" (và "toAccountId" nếu TRANSFER) từ core.categories và core.accounts.`,
    `  + Nếu sếp không nói rõ ví nào, chọn accountId đầu tiên hợp lý trong core.accounts.`,
    `  + Có thể tạo nhiều giao dịch trong cùng 1 câu nếu sếp liệt kê nhiều món.`,
    `  + KHÔNG BAO GIỜ từ chối lệnh ghi sổ ("refused": false).`,
    '',
    `[QUY TẮC KẾT THÚC HỘI THOẠI]`,
    `- Nếu sếp nói kèm ý giải tán / đuổi đi làm ở cuối câu (vd "sau đó đi làm đi", "ghi xong về bàn đi", "biến đi", "quay lại chỗ đi", "làm việc tiếp đi"): đặt "dismissAfter": true và "followUp": null.`,
    `- Nếu câu thuần túy là đuổi đi làm / nói không còn gì nữa: đặt "intent": "DISMISS", "dismissAfter": true, "followUp": null.`,
    `- Ngược lại, đặt "dismissAfter": false và "followUp" là 1 câu ngắn hỏi "Sếp còn cần em kiểm tra/ghi gì nữa không ạ?" theo đúng tính cách + emoji.`,
    '',
    `[CÁCH TRÌNH BÀY Ô HỘI THOẠI]`,
    `- Chia câu trả lời thành 2–5 ô ngắn trong mảng "bubbles" (mỗi ô 35–110 ký tự, tự nhiên như đang nói từng câu ngắt quãng trên đầu).`,
    '',
    recentHistory ? `[LỊCH SỬ HỘI THOẠI GẦN NHẤT]\n${recentHistory}\n` : '',
    `[DỮ LIỆU SQLITE THẬT CỦA CÔNG TY]`,
    JSON.stringify(compactSnapshot),
    '',
    `[CÂU NÓI MỚI CỦA SẾP]`,
    params.question,
    '',
    `Chỉ trả về JSON hợp lệ theo schema sau (không giải thích thêm ngoài JSON):`,
    `{`,
    `  "intent": "QUERY" | "CREATE_TRANSACTION" | "QUERY_AND_CREATE" | "DISMISS" | "CHITCHAT",`,
    `  "dismissAfter": boolean,`,
    `  "refused": boolean,`,
    `  "transactionsToCreate": [`,
    `    {`,
    `      "type": "EXPENSE" | "INCOME" | "TRANSFER",`,
    `      "amount": number,`,
    `      "categoryId": string | null,`,
    `      "accountId": string,`,
    `      "toAccountId": string | null,`,
    `      "txDate": "YYYY-MM-DD",`,
    `      "note": string`,
    `    }`,
    `  ],`,
    `  "bubbles": string[],`,
    `  "followUp": string | null`,
    `}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) return fenced[1].trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) return trimmed.slice(start, end + 1);
  return trimmed;
}

function sanitizeProposedTransactions(
  rawList: unknown,
  snapshot: StaffFinancialSnapshot
): ProposedTransaction[] {
  if (!Array.isArray(rawList) || snapshot.core.accounts.length === 0) return [];
  const accounts = snapshot.core.accounts;
  const categories = snapshot.core.categories;
  const result: ProposedTransaction[] = [];

  for (const item of rawList.slice(0, 5)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawType = typeof rec.type === 'string' ? rec.type.toUpperCase() : 'EXPENSE';
    const type: TransactionType =
      rawType === 'INCOME' || rawType === 'TRANSFER' ? rawType : 'EXPENSE';

    let amount = 0;
    if (typeof rec.amount === 'number' && Number.isFinite(rec.amount)) {
      amount = Math.round(rec.amount);
    } else if (typeof rec.amount === 'string') {
      amount = parseVietnameseMoneyToken(rec.amount) ?? 0;
    }
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 999_999_999_999) continue;

    const rawAccId = typeof rec.accountId === 'string' ? rec.accountId.trim() : '';
    const matchedAcc = accounts.find((a) => a.id === rawAccId) ?? accounts[0];

    let toAccountId: string | null = null;
    let categoryId: string | null = null;
    if (type === 'TRANSFER') {
      if (accounts.length < 2) continue;
      const rawToId = typeof rec.toAccountId === 'string' ? rec.toAccountId.trim() : '';
      const matchedTo =
        accounts.find((a) => a.id === rawToId && a.id !== matchedAcc.id) ??
        accounts.find((a) => a.id !== matchedAcc.id);
      if (!matchedTo) continue;
      toAccountId = matchedTo.id;
    } else {
      const rawCatId = typeof rec.categoryId === 'string' ? rec.categoryId.trim() : '';
      const sameTypeCats = categories.filter((c) => c.type === type);
      const exactCat = sameTypeCats.find((c) => c.id === rawCatId);
      const otherCat = sameTypeCats.find((c) =>
        /(khac|other)/.test(removeVietnameseTones(c.name))
      );
      const resolvedCat = exactCat ?? otherCat ?? sameTypeCats[0];
      if (!resolvedCat) continue;
      categoryId = resolvedCat.id;
    }

    const rawDate = typeof rec.txDate === 'string' ? rec.txDate.trim() : '';
    const txDate = isValidIsoDate(rawDate) ? rawDate : snapshot.todayIso;
    const note = typeof rec.note === 'string' ? rec.note.trim().slice(0, 120) : '';

    result.push({
      type,
      amount,
      categoryId,
      accountId: matchedAcc.id,
      toAccountId,
      txDate,
      note,
    });
  }

  return result;
}

export function parseStaffAssistantResponse(
  rawText: string,
  params: {
    staffId: string;
    mood: StaffMood;
    snapshot: StaffFinancialSnapshot;
    refuseAllowed: boolean;
    usedModel?: string;
  }
): StaffAssistantReply {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(stripJsonFences(rawText)) as Record<string, unknown>;
  } catch {
    throw new GeminiReceiptError('PARSE_ERROR', 'Unable to parse staff assistant JSON response');
  }

  const profile = getStaffPersonality(params.staffId);
  const emoji = profile.defaultEmojis[0] ?? '🙂';

  const transactionsToCreate = sanitizeProposedTransactions(
    parsed.transactionsToCreate,
    params.snapshot
  );

  let refused = Boolean(parsed.refused) && params.refuseAllowed;
  if (transactionsToCreate.length > 0) {
    refused = false;
  }

  const rawIntent = typeof parsed.intent === 'string' ? parsed.intent.toUpperCase() : 'QUERY';
  let intent: StaffAssistantReply['intent'] =
    rawIntent === 'CREATE_TRANSACTION' ||
    rawIntent === 'QUERY_AND_CREATE' ||
    rawIntent === 'DISMISS' ||
    rawIntent === 'CHITCHAT'
      ? rawIntent
      : 'QUERY';
  if (transactionsToCreate.length > 0 && intent === 'QUERY') {
    intent = 'QUERY_AND_CREATE';
  }

  const dismissAfter =
    Boolean(parsed.dismissAfter) || intent === 'DISMISS' || refused;

  const rawBubbles = Array.isArray(parsed.bubbles)
    ? parsed.bubbles
        .filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
        .flatMap((b) => splitLongBubble(b, 128))
        .slice(0, 6)
    : [];

  const bubbles =
    rawBubbles.length > 0
      ? rawBubbles.map((b, i) =>
          ensureBubbleEmoji(b, profile.defaultEmojis[i % profile.defaultEmojis.length] ?? emoji)
        )
      : [ensureBubbleEmoji('Báo cáo sếp, em kiểm tra xong rồi ạ!', emoji)];

  const rawFollowUp =
    !dismissAfter && typeof parsed.followUp === 'string' && parsed.followUp.trim().length > 0
      ? parsed.followUp.trim().slice(0, 120)
      : null;

  const followUp = dismissAfter
    ? null
    : ensureBubbleEmoji(
        rawFollowUp ?? 'Sếp còn cần em kiểm tra thêm gì nữa không ạ?',
        profile.defaultEmojis[1] ?? '🙂'
      );

  return {
    intent,
    dismissAfter,
    refused,
    moodUsed: params.mood,
    bubbles,
    followUp,
    transactionsToCreate,
    source: 'ai',
    usedModel: params.usedModel,
  };
}

function hasCompoundDismissPhrase(question: string): boolean {
  const norm = removeVietnameseTones(question);
  return /(sau do di lam|di lam di|di lam tiep|lam viec tiep|ve ban di|ve cho di|quay lai cho|quay ve cho|bien di|cut di|xong thi di lam|xong di lam|ghi xong di lam|go back to work|back to work)/.test(
    norm
  );
}

function guessCategoryForOfflineTx(
  norm: string,
  type: 'EXPENSE' | 'INCOME',
  categories: Array<{ id: string; name: string; type: 'INCOME' | 'EXPENSE' }>
): string | null {
  const pool = categories.filter((c) => c.type === type);
  if (pool.length === 0) return null;

  const keywordPairs: Array<[RegExp, string[]]> = [
    [/(quan ao|ao |quan |giay|tui|shopee|lazada|tiki|tiktok|mua sam)/, ['shopping', 'mua sam']],
    [/(an |pho|bun|com|ca phe|coffee|tra sua|nuoc uong|banh|nha hang|sieu thi)/, ['food', 'an uong']],
    [/(xang|grab|be |taxi|xe |gui xe|di chuyen|bus)/, ['transport', 'di chuyen']],
    [/(dien|nuoc|wifi|internet|dien thoai|hoa don|cuoc)/, ['bills', 'hoa don']],
    [/(nha tro|tien nha|thue nha)/, ['housing', 'nha']],
    [/(thuoc|kham|benh vien|suc khoe)/, ['health', 'suc khoe']],
    [/(hoc|sach|khoa hoc)/, ['education', 'hoc']],
    [/(phim|game|giai tri|du lich)/, ['entertainment', 'giai tri']],
    [/(luong|salary)/, ['salary', 'luong']],
    [/(thuong|bonus)/, ['bonus', 'thuong']],
  ];

  for (const [regex, targets] of keywordPairs) {
    if (!regex.test(norm)) continue;
    const hit = pool.find((c) => {
      const cn = removeVietnameseTones(c.name);
      const cid = c.id.toLowerCase();
      return targets.some((t) => cn.includes(t) || cid.includes(t));
    });
    if (hit) return hit.id;
  }

  return (
    pool.find((c) => /(khac|other)/.test(removeVietnameseTones(c.name)))?.id ?? pool[0].id
  );
}

export function answerQuestionOffline(params: {
  staffId: string;
  mood: StaffMood;
  question: string;
  snapshot: StaffFinancialSnapshot;
  refuseAllowed: boolean;
  language: LanguageCode;
  currency: CurrencyCode;
}): StaffAssistantReply {
  const { question, snapshot, staffId, mood } = params;
  const profile = getStaffPersonality(staffId);
  const emoji = profile.defaultEmojis[0] ?? '📊';
  const norm = removeVietnameseTones(question);
  const dismissAfter = hasCompoundDismissPhrase(question);

  // Offline quick transaction recording
  if (isTransactionRecordIntentText(question)) {
    const amount = parseVietnameseMoneyToken(question);
    if (amount && snapshot.core.accounts.length > 0) {
      const isIncome = /(thu|nhan duoc|luong|thuong|ban duoc|income|salary)/.test(norm);
      const type: TransactionType = isIncome ? 'INCOME' : 'EXPENSE';
      const categoryId = guessCategoryForOfflineTx(norm, type, snapshot.core.categories);
      const cashPreferred = /(tien mat|cash)/.test(norm);
      const bankPreferred = /(ngan hang|bank|chuyen khoan|the )/.test(norm);
      const ewalletPreferred = /(momo|zalopay|vi dien tu|ewallet)/.test(norm);
      const account =
        snapshot.core.accounts.find((a) =>
          cashPreferred
            ? a.type === 'CASH'
            : bankPreferred
              ? a.type === 'BANK'
              : ewalletPreferred
                ? a.type === 'EWALLET'
                : false
        ) ?? snapshot.core.accounts[0];

      const cleanNote = question
        .replace(/nhớ\s+ghi\s+sổ|ghi\s+sổ|ghi\s+giúp|sau\s+đó\s+đi\s+làm\s+đi|đi\s+làm\s+đi|về\s+bàn\s+đi|hôm\s+nay\s+tôi\s+còn/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);

      const catName =
        snapshot.core.categories.find((c) => c.id === categoryId)?.name ?? 'Khác';
      const moneyStr = formatActiveMoney(amount);

      return {
        intent: 'CREATE_TRANSACTION',
        dismissAfter,
        refused: false,
        moodUsed: mood,
        bubbles: [
          `Rõ thưa sếp! Em ghi sổ cục bộ ${moneyStr} (${catName}) vào ${account.name} rồi ạ! 📝✅`,
          dismissAfter
            ? `Em chạy đi xử lý chứng từ rồi về làm việc ngay đây! ${emoji}`
            : `Em đi xử lý chứng từ ngay đây sếp ơi! ${emoji}`,
        ],
        followUp: dismissAfter ? null : 'Sếp còn cần em ghi hay tra thêm gì nữa không ạ? 🙂',
        transactionsToCreate: categoryId
          ? [
              {
                type,
                amount,
                categoryId,
                accountId: account.id,
                toAccountId: null,
                txDate: snapshot.todayIso,
                note: cleanNote || catName,
              },
            ]
          : [],
        source: 'offline',
      };
    }
  }

  // Optional playful refusal offline for lazy/tired/grumpy staff
  if (params.refuseAllowed) {
    return {
      intent: 'CHITCHAT',
      dismissAfter: true,
      refused: true,
      moodUsed: mood,
      bubbles: [
        mood === 'SLACKING' || mood === 'TIRED'
          ? 'Ôi sếp ơi em buồn ngủ quá trời... sếp hỏi người khác giúp em nha 🥱😪'
          : 'Đang bận tối mắt đây sếp! Để lúc khác hoặc hỏi bạn bên cạnh đi! 😤🙄',
      ],
      followUp: null,
      transactionsToCreate: [],
      source: 'offline',
    };
  }

  const scope = analyzeQuestionScope(question, snapshot.todayIso);
  const fmt = (n: number) => formatActiveMoney(n);
  const bubbles: string[] = [];

  if (scope.wantsWallets) {
    bubbles.push(
      `Tổng tài sản hiện có là ${fmt(snapshot.core.totalAssets)} (Tiền mặt ${fmt(snapshot.core.cashBalance)}, Số ${fmt(snapshot.core.digitalBalance)}) 💰`
    );
    const topWallet = snapshot.core.wallets[0];
    if (topWallet) {
      bubbles.push(
        `Ví ${topWallet.name} đang còn ${fmt(topWallet.balance)} khả dụng ${fmt(topWallet.availableBalance)} ạ! ${emoji}`
      );
    }
  } else if (scope.wantsDebts && snapshot.onDemand.debts) {
    const active = snapshot.onDemand.debts;
    if (active.length === 0) {
      bubbles.push(`Hiện tại không có khoản nợ nào đang mở đâu sếp ơi! 🎉✅`);
    } else {
      bubbles.push(
        `Phải thu: ${fmt(snapshot.core.totalReceivable)} | Phải trả: ${fmt(snapshot.core.totalPayable)} (${active.length} khoản) 📒`
      );
      const overdue = active.filter((d) => d.isOverdue).length;
      if (overdue > 0) {
        bubbles.push(`Có ${overdue} khoản quá hạn rồi đó sếp, nhớ đòi nha! ⚠️😬`);
      }
    }
  } else if (scope.wantsBudgets && snapshot.onDemand.budgets) {
    const over = snapshot.onDemand.budgets.filter((b) => b.usagePct >= 100);
    const warn = snapshot.onDemand.budgets.filter((b) => b.usagePct >= 80 && b.usagePct < 100);
    if (snapshot.onDemand.budgets.length === 0) {
      bubbles.push(`Tháng này sếp chưa đặt ngân sách nào cả ạ! 📊${emoji}`);
    } else if (over.length > 0) {
      bubbles.push(
        `Cảnh báo! Đã vượt ngân sách: ${over.map((b) => `${b.categoryName} (${b.usagePct}%)`).join(', ')} 🚨`
      );
    } else if (warn.length > 0) {
      bubbles.push(
        `Sắp chạm trần rồi: ${warn.map((b) => `${b.categoryName} (${b.usagePct}%)`).join(', ')} ⚠️`
      );
    } else {
      bubbles.push(`Các ngân sách tháng này đều an toàn hết sếp nhé! ✅😄`);
    }
  } else if (scope.wantsGoals && snapshot.onDemand.goals) {
    const active = snapshot.onDemand.goals.filter((g) => !g.isCompleted);
    if (active.length === 0) {
      bubbles.push(`Chưa có mục tiêu tiết kiệm đang chạy nào ạ! 🎯${emoji}`);
    } else {
      const top = active[0];
      bubbles.push(
        `Mục tiêu "${top.name}" đạt ${top.progressPct}% (${fmt(top.currentAmount)} / ${fmt(top.targetAmount)}) rồi ạ! 💪✨`
      );
    }
  } else if (scope.wantsRecurring && snapshot.onDemand.recurringTemplates) {
    const recs = snapshot.onDemand.recurringTemplates;
    if (recs.length === 0) {
      bubbles.push(`Không có khoản định kỳ nào đang bật đâu sếp! 📅`);
    } else {
      const next = recs[0];
      bubbles.push(
        `Khoản định kỳ gần nhất: ${next.title} (${fmt(next.amount)}) ngày ${next.nextDueDate} 📅${emoji}`
      );
    }
  } else if (scope.wantsCompanyLore && snapshot.onDemand.companyState) {
    const cs = snapshot.onDemand.companyState;
    bubbles.push(
      `Công ty đang Level ${cs.level}, có ${cs.coins} Xu và chuỗi ${cs.streakDays} ngày đó sếp! 🏆🔥`
    );
  } else if (scope.wantsStaffStats && snapshot.onDemand.staffLeaderboard) {
    const top = snapshot.onDemand.staffLeaderboard[0];
    if (top) {
      const name = STAFF_ROSTER.find((s) => s.id === top.staffId)?.name ?? top.staffId;
      bubbles.push(
        `Người chăm nhất hiện tại là ${name} với ${top.handledCount} giao dịch đã xử lý! 🥇👏`
      );
    } else {
      bubbles.push(`Mọi người chưa chốt KPI giao dịch nào cả sếp ơi! 😅`);
    }
  } else if (scope.keyword && snapshot.onDemand.keywordMatches) {
    const kw = snapshot.onDemand.keywordMatches;
    bubbles.push(
      `Trong ${snapshot.scopeLabel}, "${kw.keyword}" có ${kw.txCount} giao dịch, tổng ${fmt(kw.totalAmount)}! 🔍${emoji}`
    );
  } else {
    const rs = snapshot.onDemand.rangeSummary ?? snapshot.core.today;
    bubbles.push(
      `Báo cáo sếp (chế độ Offline): ${snapshot.scopeLabel} chi ${fmt(rs.totalExpense)}, thu ${fmt(rs.totalIncome)} (${rs.txCount} giao dịch) 📊`
    );
    const topCat = snapshot.onDemand.topExpenseCategories?.[0];
    if (topCat) {
      bubbles.push(`Chi nhiều nhất là ${topCat.categoryName}: ${fmt(topCat.totalAmount)} ${emoji}`);
    } else if (rs.txCount === 0) {
      bubbles.push(`Chưa có giao dịch nào được ghi trong khoảng này ạ! 🧾`);
    }
    if (scope.wantsBudgets === false && snapshot.core.safeToSpendToday) {
      bubbles.push(`Gợi ý an toàn hôm nay: khoảng ${fmt(snapshot.core.safeToSpendToday)} nha sếp! 💡`);
    }
  }

  return {
    intent: 'QUERY',
    dismissAfter,
    refused: false,
    moodUsed: mood,
    bubbles: bubbles.slice(0, 4).map((b, i) =>
      ensureBubbleEmoji(b, profile.defaultEmojis[i % profile.defaultEmojis.length] ?? emoji)
    ),
    followUp: dismissAfter ? null : 'Sếp còn cần em kiểm tra thêm gì nữa không ạ? 🙂',
    transactionsToCreate: [],
    source: 'offline',
  };
}

function buildDeepSeekTextFallbackChain(
  primaryModelId: string,
  syncedModels: SyncedGeminiModel[] = [],
  modelCooldowns: Record<string, number> = {},
  nowMs = Date.now()
): string[] {
  const cleanPrimary = primaryModelId.trim() || DEFAULT_DEEPSEEK_MODEL_ID;
  const curated = DEEPSEEK_MODEL_OPTIONS.map((m) => m.id);
  const synced = syncedModels.map((m) => m.id.trim()).filter(Boolean);
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const id of [cleanPrimary, ...curated, ...synced]) {
    if (id && !seen.has(id)) {
      seen.add(id);
      deduped.push(id);
    }
  }
  const available = deduped.filter((id) => !(modelCooldowns[id] > nowMs));
  return available.length > 0 ? available : [cleanPrimary];
}

async function callGeminiStaffAssistant(
  params: {
    apiKey: string;
    model: string;
    autoFallback: boolean;
    syncedModels: SyncedGeminiModel[];
    modelCooldowns: Record<string, number>;
    prompt: string;
    staffId: string;
    mood: StaffMood;
    snapshot: StaffFinancialSnapshot;
    refuseAllowed: boolean;
  },
  fetchImpl?: typeof fetch,
  signal?: AbortSignal
): Promise<StaffAssistantReply> {
  const primaryResolved = resolveLiveModelId(params.model, params.syncedModels);
  const candidates =
    params.autoFallback === false
      ? [primaryResolved]
      : buildFallbackModelChain(params.model, params.syncedModels, params.modelCooldowns);

  const res = await runModelFallbackLoop({
    candidates,
    unknownErrorMessage: 'Gemini staff assistant failed',
    exhaustedErrorMessage: 'All configured Gemini models exceeded quota',
    runCandidate: async (candidate) => {
      const httpRes = await sendGenerateContentWithSelfHeal(
        {
          model: candidate,
          apiKey: params.apiKey,
          contents: [{ parts: [{ text: params.prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.72,
            maxOutputTokens: 700,
          },
          timeoutMs: 22_000,
        },
        fetchImpl,
        signal
      );
      if (!httpRes.ok) {
        throw mapHttpFailure(httpRes.status, httpRes.bodyText);
      }
      const envelope = JSON.parse(httpRes.bodyText || '{}') as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const textPart = envelope.candidates?.[0]?.content?.parts?.find(
        (p) => typeof p.text === 'string' && p.text.trim().length > 0
      )?.text;
      if (!textPart) {
        throw new GeminiReceiptError('PARSE_ERROR', 'Empty Gemini text response');
      }
      // Return lightweight wrapper carrying raw text through runModelFallbackLoop
      return {
        type: 'EXPENSE' as const,
        amount: null,
        categoryId: null,
        txDate: params.snapshot.todayIso,
        merchant: '',
        summary: '',
        note: textPart,
        confidence: 'high' as const,
      };
    },
  });

  return parseStaffAssistantResponse(res.note, {
    staffId: params.staffId,
    mood: params.mood,
    snapshot: params.snapshot,
    refuseAllowed: params.refuseAllowed,
    usedModel: res.usedModel,
  });
}

async function callDeepSeekStaffAssistant(
  params: {
    apiKey: string;
    model: string;
    autoFallback: boolean;
    syncedModels: SyncedGeminiModel[];
    modelCooldowns: Record<string, number>;
    prompt: string;
    staffId: string;
    mood: StaffMood;
    snapshot: StaffFinancialSnapshot;
    refuseAllowed: boolean;
  },
  fetchImpl?: typeof fetch,
  signal?: AbortSignal
): Promise<StaffAssistantReply> {
  const primary = params.model.trim() || DEFAULT_DEEPSEEK_MODEL_ID;
  const candidates =
    params.autoFallback === false
      ? [primary]
      : buildDeepSeekTextFallbackChain(primary, params.syncedModels, params.modelCooldowns);

  const res = await runModelFallbackLoop({
    candidates,
    unknownErrorMessage: 'DeepSeek staff assistant failed',
    exhaustedErrorMessage: 'All configured DeepSeek models failed',
    runCandidate: async (candidate) => {
      const makeBody = (withJsonFmt: boolean) =>
        JSON.stringify({
          model: candidate,
          messages: [{ role: 'user', content: params.prompt }],
          temperature: 0.72,
          max_tokens: 700,
          ...(withJsonFmt ? { response_format: { type: 'json_object' } } : {}),
        });

      let httpRes = await performAiHttpRequest(
        {
          url: `${DEEPSEEK_API_BASE_URL}/chat/completions`,
          method: 'POST',
          apiKey: params.apiKey,
          authMode: 'bearer',
          body: makeBody(true),
          timeoutMs: 22_000,
          providerLabel: 'DeepSeek API',
        },
        fetchImpl,
        signal
      );

      if (
        !httpRes.ok &&
        httpRes.status === 400 &&
        httpRes.bodyText.toLowerCase().includes('response_format')
      ) {
        httpRes = await performAiHttpRequest(
          {
            url: `${DEEPSEEK_API_BASE_URL}/chat/completions`,
            method: 'POST',
            apiKey: params.apiKey,
            authMode: 'bearer',
            body: makeBody(false),
            timeoutMs: 22_000,
            providerLabel: 'DeepSeek API',
          },
          fetchImpl,
          signal
        );
      }

      if (!httpRes.ok) {
        throw mapDeepSeekHttpFailure(httpRes.status, httpRes.bodyText);
      }

      const textPart = extractDeepSeekContent(httpRes.bodyText);
      if (!textPart) {
        throw new GeminiReceiptError('PARSE_ERROR', 'Empty DeepSeek text response');
      }

      return {
        type: 'EXPENSE' as const,
        amount: null,
        categoryId: null,
        txDate: params.snapshot.todayIso,
        merchant: '',
        summary: '',
        note: textPart,
        confidence: 'high' as const,
      };
    },
  });

  return parseStaffAssistantResponse(res.note, {
    staffId: params.staffId,
    mood: params.mood,
    snapshot: params.snapshot,
    refuseAllowed: params.refuseAllowed,
    usedModel: res.usedModel,
  });
}

export interface AskStaffAssistantParams {
  config: GeminiAiConfig;
  staffId: string;
  staffName: string;
  department: string;
  mood: StaffMood;
  refuseAllowed: boolean;
  question: string;
  snapshot: StaffFinancialSnapshot;
  history: StaffChatTurn[];
  currency: CurrencyCode;
  language: LanguageCode;
}

export async function askStaffAssistantAi(
  params: AskStaffAssistantParams,
  fetchImpl?: typeof fetch,
  signal?: AbortSignal
): Promise<StaffAssistantReply> {
  const primaryProvider: AiProviderId = params.config.activeProvider;
  const secondaryProvider: AiProviderId = primaryProvider === 'gemini' ? 'deepseek' : 'gemini';
  const primaryKey = getProviderApiKey(params.config, primaryProvider);
  const secondaryKey = getProviderApiKey(params.config, secondaryProvider);

  if (!primaryKey && !(params.config.crossProviderFallback && secondaryKey)) {
    return answerQuestionOffline({
      staffId: params.staffId,
      mood: params.mood,
      question: params.question,
      snapshot: params.snapshot,
      refuseAllowed: params.refuseAllowed,
      language: params.language,
      currency: params.currency,
    });
  }

  const prompt = buildStaffAssistantPrompt({
    staffId: params.staffId,
    staffName: params.staffName,
    department: params.department,
    mood: params.mood,
    refuseAllowed: params.refuseAllowed,
    question: params.question,
    snapshot: params.snapshot,
    history: params.history,
    currency: params.currency,
    language: params.language,
  });

  const runProvider = async (provider: AiProviderId): Promise<StaffAssistantReply> => {
    const apiKey = getProviderApiKey(params.config, provider);
    if (!apiKey) {
      throw new GeminiReceiptError('MISSING_KEY', `${provider} API key missing`);
    }
    if (provider === 'deepseek') {
      return callDeepSeekStaffAssistant(
        {
          apiKey,
          model: getProviderModel(params.config, 'deepseek'),
          autoFallback: params.config.autoFallback,
          syncedModels: params.config.deepseekSyncedModels,
          modelCooldowns: params.config.deepseekModelCooldowns,
          prompt,
          staffId: params.staffId,
          mood: params.mood,
          snapshot: params.snapshot,
          refuseAllowed: params.refuseAllowed,
        },
        fetchImpl,
        signal
      );
    }
    return callGeminiStaffAssistant(
      {
        apiKey,
        model: getProviderModel(params.config, 'gemini'),
        autoFallback: params.config.autoFallback,
        syncedModels: params.config.syncedModels,
        modelCooldowns: params.config.modelCooldowns,
        prompt,
        staffId: params.staffId,
        mood: params.mood,
        snapshot: params.snapshot,
        refuseAllowed: params.refuseAllowed,
      },
      fetchImpl,
      signal
    );
  };

  try {
    if (primaryKey) {
      return await runProvider(primaryProvider);
    }
    return await runProvider(secondaryProvider);
  } catch {
    if (params.config.crossProviderFallback && primaryKey && secondaryKey) {
      try {
        return await runProvider(secondaryProvider);
      } catch {
        // Fall through to offline responder (choice 1-A)
      }
    }
    return answerQuestionOffline({
      staffId: params.staffId,
      mood: params.mood,
      question: params.question,
      snapshot: params.snapshot,
      refuseAllowed: params.refuseAllowed,
      language: params.language,
      currency: params.currency,
    });
  }
}
