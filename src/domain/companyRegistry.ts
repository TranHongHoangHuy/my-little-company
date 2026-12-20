import { DEFAULT_COMPANY_DB_NAME } from '../db/database';
import { isValidLanguageCode, type LanguageCode } from '../i18n';
import { removeVietnameseTones } from './formatters';
import type { GraphicsQuality, ThemeMode } from './types';

export const MAX_COMPANIES = 5;
export const DEFAULT_COMPANY_ID = 'default';

export const COMPANY_COLORS = [
  '#0f172a',
  '#2563eb',
  '#059669',
  '#d97706',
  '#e11d48',
  '#7c3aed',
] as const;

export interface CompanyProfile {
  id: string;
  name: string;
  color: string;
  dbName: string;
  createdAt: string;
}

export interface CompanyRegistryState {
  activeCompanyId: string;
  companies: CompanyProfile[];
}

export interface GlobalAppPreferences {
  language?: LanguageCode;
  sfxEnabled?: boolean;
  bgmEnabled?: boolean;
  batterySaver?: boolean;
  graphicsQuality?: GraphicsQuality;
  themeMode?: ThemeMode;
  biometricEnabled?: boolean;
  pinHash?: string | null;
  pinSalt?: string | null;
  pinLength?: number | null;
}

const REGISTRY_STORAGE_KEY = 'mlc_company_registry_v1';
const GLOBAL_PREFS_STORAGE_KEY = 'mlc_global_prefs_v1';

function createDefaultCompany(): CompanyProfile {
  return {
    id: DEFAULT_COMPANY_ID,
    name: '',
    color: COMPANY_COLORS[0],
    dbName: DEFAULT_COMPANY_DB_NAME,
    createdAt: new Date(0).toISOString(),
  };
}

function isValidColor(color: string | undefined): color is string {
  return Boolean(color && (COMPANY_COLORS as readonly string[]).includes(color));
}

function pickNextColor(existing: CompanyProfile[], preferred?: string): string {
  if (isValidColor(preferred)) return preferred;
  const used = new Set(existing.map((c) => c.color));
  return COMPANY_COLORS.find((c) => !used.has(c)) ?? COMPANY_COLORS[existing.length % COMPANY_COLORS.length];
}

export function getDisplayCompanyName(
  profile: Pick<CompanyProfile, 'name'>,
  defaultLabel: string
): string {
  const trimmed = profile.name.trim();
  return trimmed.length > 0 ? trimmed : defaultLabel;
}

export function sanitizeCompanySlug(name: string): string {
  const ascii = removeVietnameseTones(name.trim());
  const cleaned = ascii
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return cleaned || 'Company';
}

function safeReadLocalStorage(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteLocalStorage(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export class CompanyRegistryStorage {
  private readonly inMemory: boolean;
  private memRegistry: CompanyRegistryState | null = null;
  private memGlobalPrefs: GlobalAppPreferences | null = null;

  constructor(inMemory = false) {
    this.inMemory = inMemory;
  }

  loadRegistry(): CompanyRegistryState {
    if (this.inMemory) {
      if (!this.memRegistry) {
        const def = createDefaultCompany();
        this.memRegistry = { activeCompanyId: def.id, companies: [def] };
      }
      return this.memRegistry;
    }

    const raw = safeReadLocalStorage(REGISTRY_STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<CompanyRegistryState>;
        if (Array.isArray(parsed.companies) && parsed.companies.length > 0) {
          const validCompanies: CompanyProfile[] = parsed.companies
            .filter(
              (c): c is CompanyProfile =>
                Boolean(
                  c &&
                    typeof c.id === 'string' &&
                    c.id.length > 0 &&
                    typeof c.dbName === 'string' &&
                    c.dbName.length > 0
                )
            )
            .slice(0, MAX_COMPANIES)
            .map((c, idx) => ({
              id: c.id,
              name: typeof c.name === 'string' ? c.name : '',
              color: isValidColor(c.color) ? c.color : COMPANY_COLORS[idx % COMPANY_COLORS.length],
              dbName: c.dbName,
              createdAt: typeof c.createdAt === 'string' ? c.createdAt : new Date().toISOString(),
            }));

          if (validCompanies.length > 0) {
            const activeExists = validCompanies.some((c) => c.id === parsed.activeCompanyId);
            return {
              activeCompanyId: activeExists
                ? (parsed.activeCompanyId as string)
                : validCompanies[0].id,
              companies: validCompanies,
            };
          }
        }
      } catch {
        // Fallback to default registry if malformed
      }
    }

    const def = createDefaultCompany();
    const initial: CompanyRegistryState = { activeCompanyId: def.id, companies: [def] };
    this.saveRegistry(initial);
    return initial;
  }

  saveRegistry(state: CompanyRegistryState): void {
    const normalized: CompanyRegistryState = {
      activeCompanyId: state.companies.some((c) => c.id === state.activeCompanyId)
        ? state.activeCompanyId
        : state.companies[0]?.id ?? DEFAULT_COMPANY_ID,
      companies: state.companies.map((c) => ({ ...c })),
    };

    if (this.inMemory) {
      this.memRegistry = normalized;
      return;
    }
    safeWriteLocalStorage(REGISTRY_STORAGE_KEY, JSON.stringify(normalized));
  }

  loadGlobalPrefs(): GlobalAppPreferences | null {
    if (this.inMemory) {
      return this.memGlobalPrefs ? { ...this.memGlobalPrefs } : null;
    }
    const raw = safeReadLocalStorage(GLOBAL_PREFS_STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as GlobalAppPreferences;
      const out: GlobalAppPreferences = {};
      if (isValidLanguageCode(parsed.language)) out.language = parsed.language;
      if (typeof parsed.sfxEnabled === 'boolean') out.sfxEnabled = parsed.sfxEnabled;
      if (typeof parsed.bgmEnabled === 'boolean') out.bgmEnabled = parsed.bgmEnabled;
      if (typeof parsed.batterySaver === 'boolean') out.batterySaver = parsed.batterySaver;
      if (
        parsed.graphicsQuality === 'LOW' ||
        parsed.graphicsQuality === 'BALANCED' ||
        parsed.graphicsQuality === 'HIGH'
      ) {
        out.graphicsQuality = parsed.graphicsQuality;
      }
      if (parsed.pinHash === null || typeof parsed.pinHash === 'string') out.pinHash = parsed.pinHash;
      if (parsed.pinSalt === null || typeof parsed.pinSalt === 'string') out.pinSalt = parsed.pinSalt;
      if (parsed.pinLength === null || typeof parsed.pinLength === 'number') {
        out.pinLength = parsed.pinLength;
      }
      return out;
    } catch {
      return null;
    }
  }

  saveGlobalPrefs(prefs: GlobalAppPreferences): void {
    const copy: GlobalAppPreferences = { ...prefs };
    if (this.inMemory) {
      this.memGlobalPrefs = copy;
      return;
    }
    safeWriteLocalStorage(GLOBAL_PREFS_STORAGE_KEY, JSON.stringify(copy));
  }

  createCompanyRecord(
    registry: CompanyRegistryState,
    input: { name: string; color?: string }
  ): { next: CompanyRegistryState; created: CompanyProfile } {
    const trimmed = input.name.trim();
    if (!trimmed) {
      throw new Error('COMPANY_NAME_REQUIRED');
    }
    if (trimmed.length > 40) {
      throw new Error('COMPANY_NAME_TOO_LONG');
    }
    if (registry.companies.length >= MAX_COMPANIES) {
      throw new Error('MAX_COMPANIES_REACHED');
    }

    const id = `co_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const created: CompanyProfile = {
      id,
      name: trimmed,
      color: pickNextColor(registry.companies, input.color),
      dbName: `${DEFAULT_COMPANY_DB_NAME}_${id}`,
      createdAt: new Date().toISOString(),
    };

    const next: CompanyRegistryState = {
      activeCompanyId: created.id,
      companies: [...registry.companies, created],
    };
    return { next, created };
  }

  updateCompanyRecord(
    registry: CompanyRegistryState,
    companyId: string,
    input: { name: string; color?: string }
  ): CompanyRegistryState {
    const trimmed = input.name.trim();
    if (!trimmed) {
      throw new Error('COMPANY_NAME_REQUIRED');
    }
    if (trimmed.length > 40) {
      throw new Error('COMPANY_NAME_TOO_LONG');
    }
    const idx = registry.companies.findIndex((c) => c.id === companyId);
    if (idx === -1) {
      throw new Error('COMPANY_NOT_FOUND');
    }

    const updatedCompanies = registry.companies.map((c) =>
      c.id === companyId
        ? {
            ...c,
            name: trimmed,
            color: isValidColor(input.color) ? input.color : c.color,
          }
        : c
    );

    return {
      ...registry,
      companies: updatedCompanies,
    };
  }

  removeCompanyRecord(
    registry: CompanyRegistryState,
    companyId: string
  ): { next: CompanyRegistryState; removed: CompanyProfile; nextActiveId: string } {
    if (registry.companies.length <= 1) {
      throw new Error('CANNOT_DELETE_LAST_COMPANY');
    }
    const removed = registry.companies.find((c) => c.id === companyId);
    if (!removed) {
      throw new Error('COMPANY_NOT_FOUND');
    }

    const remaining = registry.companies.filter((c) => c.id !== companyId);
    const nextActiveId =
      registry.activeCompanyId === companyId ? remaining[0].id : registry.activeCompanyId;

    return {
      next: {
        activeCompanyId: nextActiveId,
        companies: remaining,
      },
      removed,
      nextActiveId,
    };
  }
}
