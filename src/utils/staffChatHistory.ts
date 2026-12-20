import { getTodayIsoDate } from '../domain/formatters';

export interface StaffChatEntry {
  id: string;
  role: 'BOSS' | 'STAFF';
  text: string;
  timestamp: string;
  receiptTxId?: string;
}

const STORAGE_PREFIX = 'mlc_staff_chat_v1:';
const MAX_ENTRIES_PER_STAFF = 20;

function getKey(companyId: string, staffId: string, date = getTodayIsoDate()): string {
  return `${STORAGE_PREFIX}${companyId}:${date}:${staffId}`;
}

export function pruneOldStaffChatLogs(today = getTodayIsoDate()): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const toDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX) && !k.includes(`:${today}:`)) {
        toDelete.push(k);
      }
    }
    for (const k of toDelete) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadStaffChatHistory(
  companyId: string,
  staffId: string,
  date = getTodayIsoDate()
): StaffChatEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(getKey(companyId, staffId, date));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StaffChatEntry[]) : [];
  } catch {
    return [];
  }
}

export function appendStaffChatEntry(
  companyId: string,
  staffId: string,
  entry: Omit<StaffChatEntry, 'id' | 'timestamp'>,
  date = getTodayIsoDate()
): StaffChatEntry[] {
  const existing = loadStaffChatHistory(companyId, staffId, date);
  const nextItem: StaffChatEntry = {
    id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    role: entry.role,
    text: entry.text,
    timestamp: new Date().toTimeString().slice(0, 5),
    receiptTxId: entry.receiptTxId,
  };
  const updated = [...existing, nextItem].slice(-MAX_ENTRIES_PER_STAFF);
  try {
    if (typeof localStorage !== 'undefined') {
      pruneOldStaffChatLogs(date);
      localStorage.setItem(getKey(companyId, staffId, date), JSON.stringify(updated));
    }
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function clearStaffChatHistory(companyId: string, staffId: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(getKey(companyId, staffId));
  } catch {
    // Ignore
  }
}
