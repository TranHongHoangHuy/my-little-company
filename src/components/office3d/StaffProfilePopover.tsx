import { Clock, Coffee, Lock, Mic, Pencil, Send, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  STAFF_ARCHETYPE_LIST,
  STAFF_MOOD_EMOJI,
  type StaffMood,
} from '../../domain/staffAssistantAiService';
import { ALL_STAFF_ACCESSORIES, VIP_STAFF_ACCESSORIES } from '../../domain/staffStatsService';
import type { StaffAccessory, StaffStatView } from '../../domain/types';
import type { TranslationKey } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { STAFF_ROSTER } from '../../simulation/officeWorld';
import { captureVoiceText, languageToSpeechLocale } from '../../utils/nativeBridges';
import { loadStaffChatHistory, type StaffChatEntry } from '../../utils/staffChatHistory';

interface StaffProfilePopoverProps {
  staff: StaffStatView;
  companyId?: string;
  mood: StaffMood;
  coins?: number;
  hideBalance: boolean;
  vipUnlocked: boolean;
  hasAiKey: boolean;
  keyboardOpen?: boolean;
  bottomOffsetPx?: number;
  onAskStaff: (question: string) => void;
  onOpenAiSettings: () => void;
  onSelectAccessory: (staffId: string, accessory: StaffAccessory | null) => Promise<void>;
  onUpdateProfile?: (
    staffId: string,
    patch: { customName?: string | null; customArchetype?: string | null }
  ) => Promise<void>;
  onBoostMood?: (staffId: string) => Promise<boolean>;
  onOpenShop: () => void;
  onClose: () => void;
}

type DrawerTab = 'NONE' | 'ACCESSORIES' | 'HISTORY' | 'EDIT';

export function StaffProfilePopover({
  staff,
  companyId = 'default',
  mood,
  coins = 0,
  hideBalance,
  vipUnlocked,
  hasAiKey,
  keyboardOpen = false,
  bottomOffsetPx,
  onAskStaff,
  onOpenAiSettings,
  onSelectAccessory,
  onUpdateProfile,
  onBoostMood,
  onOpenShop,
  onClose,
}: StaffProfilePopoverProps) {
  const { t, language, formatMoney } = useI18n();
  const [question, setQuestion] = useState('');
  const [activeDrawer, setActiveDrawer] = useState<DrawerTab>('NONE');
  const [draftName, setDraftName] = useState(staff.customName ?? staff.name);
  const [draftArch, setDraftArch] = useState(staff.customArchetype ?? '');
  const [chatHistory, setChatHistory] = useState<StaffChatEntry[]>([]);
  const [listening, setListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<{ tone: 'info' | 'error'; text: string } | null>(
    null
  );
  const voiceStatusTimerRef = useRef<number | null>(null);

  const profile = STAFF_ROSTER.find((p) => p.id === staff.staffId);
  const avatarBg = profile?.vestColor ?? '#2563EB';
  const moodLabel = t(`staff.mood.${mood}` as TranslationKey);
  const canBoostMood = mood === 'TIRED' || mood === 'GRUMPY' || mood === 'SLACKING';

  useEffect(() => {
    setActiveDrawer('NONE');
    setDraftName(staff.customName ?? staff.name);
    setDraftArch(staff.customArchetype ?? '');
  }, [staff.staffId, staff.customName, staff.name, staff.customArchetype]);

  useEffect(() => {
    if (activeDrawer === 'HISTORY') {
      setChatHistory(loadStaffChatHistory(companyId, staff.staffId));
    }
  }, [activeDrawer, companyId, staff.staffId]);

  const submitQuestion = (raw?: string) => {
    const clean = (raw ?? question).trim();
    if (!clean) return;
    setQuestion('');
    onAskStaff(clean);
  };

  useEffect(() => {
    return () => {
      if (voiceStatusTimerRef.current !== null) {
        window.clearTimeout(voiceStatusTimerRef.current);
      }
    };
  }, []);

  const showVoiceError = (text: string) => {
    if (voiceStatusTimerRef.current !== null) {
      window.clearTimeout(voiceStatusTimerRef.current);
    }
    setVoiceStatus({ tone: 'error', text });
    voiceStatusTimerRef.current = window.setTimeout(() => {
      setVoiceStatus(null);
      voiceStatusTimerRef.current = null;
    }, 3000);
  };

  const handleVoice = async () => {
    if (voiceStatusTimerRef.current !== null) {
      window.clearTimeout(voiceStatusTimerRef.current);
      voiceStatusTimerRef.current = null;
    }
    setListening(true);
    setVoiceStatus({ tone: 'info', text: t('voice.listening') });
    try {
      const spoken = await captureVoiceText({
        locale: languageToSpeechLocale(language),
        prompt: t('voice.staffPrompt'),
      });
      setVoiceStatus(null);
      if (spoken) {
        submitQuestion(spoken);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      showVoiceError(
        msg.includes('PERMISSION_DENIED') ? t('voice.permDenied') : t('voice.unavailable')
      );
    } finally {
      setListening(false);
    }
  };

  const chips = [
    t('staff.ask.chipToday'),
    t('staff.ask.chipBalance'),
    t('staff.ask.chipBudget'),
  ];

  const containerStyle =
    bottomOffsetPx !== undefined
      ? { bottom: `${bottomOffsetPx}px` }
      : keyboardOpen
        ? { bottom: 'calc(var(--mlc-ime-bottom, 0px) + 8px)' }
        : undefined;

  const toggleDrawer = (tab: DrawerTab) => {
    setActiveDrawer((prev) => (prev === tab ? 'NONE' : tab));
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      style={containerStyle}
      className="pointer-events-auto absolute inset-x-3 bottom-4 z-20 rounded-2xl bg-white/95 p-2.5 shadow-xl ring-1 ring-slate-200 dark:bg-slate-900/95 dark:ring-slate-700"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold text-white shadow-sm"
            style={{ backgroundColor: avatarBg }}
          >
            {staff.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <h3 className="truncate text-sm font-extrabold leading-tight text-slate-900 dark:text-slate-100">
                {staff.name}
              </h3>
              <span
                role="img"
                aria-label={moodLabel}
                title={moodLabel}
                data-testid="staff-mood-emoji"
                className="shrink-0 text-sm leading-none"
              >
                {STAFF_MOOD_EMOJI[mood]}
              </span>
              <span className="shrink-0 rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold leading-none text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
                {t(`staff.dept.${staff.department}` as TranslationKey)}
              </span>
            </div>
            <p
              data-testid="staff-compact-meta"
              className="mt-0.5 truncate text-[11px] font-semibold leading-tight text-slate-500 dark:text-slate-400"
            >
              {staff.roleTitle}
              <span className="mx-1 text-slate-300 dark:text-slate-600">•</span>
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {t('staff.popover.ordersCount', { count: staff.handledCount })}
              </span>
              <span className="mx-1 text-slate-300 dark:text-slate-600">•</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                {formatMoney(staff.handledVolume, { hidden: hideBalance })}
              </span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => toggleDrawer('HISTORY')}
            aria-label={t('staff.chatHistory.title')}
            title={t('staff.chatHistory.title')}
            data-testid="staff-history-toggle"
            className={`rounded-full p-1.5 transition active:scale-95 ${
              activeDrawer === 'HISTORY'
                ? 'bg-indigo-100 text-indigo-700 ring-1 ring-indigo-300 dark:bg-indigo-950 dark:text-indigo-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => toggleDrawer('EDIT')}
            aria-label={t('staff.edit.title')}
            title={t('staff.edit.title')}
            data-testid="staff-edit-toggle"
            className={`rounded-full p-1.5 transition active:scale-95 ${
              activeDrawer === 'EDIT'
                ? 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => toggleDrawer('ACCESSORIES')}
            aria-expanded={activeDrawer === 'ACCESSORIES'}
            aria-label={t('staff.popover.accessoryTitle')}
            title={t('staff.popover.accessoryTitle')}
            data-testid="staff-accessory-toggle"
            className={`relative rounded-full p-1.5 transition active:scale-95 ${
              activeDrawer === 'ACCESSORIES'
                ? 'bg-amber-100 text-amber-700 ring-1 ring-amber-300 dark:bg-amber-950 dark:text-amber-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {staff.effectiveAccessory !== 'none' && (
              <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-amber-500" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('app.close')}
            className="rounded-full bg-slate-100 p-1.5 text-slate-500 active:scale-95 dark:bg-slate-800 dark:text-slate-300"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Compact Ask AI Staff / Quick Log Input + Voice */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion();
        }}
        className="mt-2 flex items-center gap-1.5"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={t('staff.ask.placeholder')}
          data-testid="staff-ask-input"
          className="min-w-0 flex-1 rounded-xl bg-indigo-50/70 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 ring-1 ring-indigo-200/80 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700 dark:focus:bg-slate-800"
        />
        <button
          type="button"
          disabled={listening}
          onClick={() => void handleVoice()}
          aria-label={t('voice.tapToSpeak')}
          data-testid="staff-ask-voice"
          className={`inline-flex shrink-0 items-center justify-center rounded-xl p-1.5 transition active:scale-95 ${
            listening
              ? 'bg-rose-500 text-white'
              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          <Mic className="h-3.5 w-3.5" />
        </button>
        <button
          type="submit"
          disabled={!question.trim()}
          aria-label={t('staff.ask.send')}
          data-testid="staff-ask-send"
          className="inline-flex shrink-0 items-center justify-center rounded-xl bg-indigo-600 px-2.5 py-1.5 text-xs font-bold text-white shadow-sm transition active:scale-95 disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>

      {voiceStatus && (
        <p
          data-testid="staff-voice-status"
          className={`mt-1 text-[10px] font-semibold leading-tight ${
            voiceStatus.tone === 'error'
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-indigo-600 dark:text-indigo-300'
          }`}
        >
          {voiceStatus.text}
        </p>
      )}

      <div className="mt-1.5 flex items-center gap-1 overflow-x-auto pb-0.5">
        {canBoostMood && onBoostMood && (
          <button
            type="button"
            disabled={coins < 15}
            data-testid="staff-mood-boost-btn"
            onClick={() => void onBoostMood(staff.staffId)}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-300 active:scale-95 disabled:opacity-45 dark:bg-amber-950/70 dark:text-amber-200 dark:ring-amber-700"
          >
            <Coffee className="h-3 w-3" />
            <span>{t('staff.mood.boostBtn')}</span>
          </button>
        )}
        {chips.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => submitQuestion(chip)}
            className="shrink-0 whitespace-nowrap rounded-full bg-indigo-50/90 px-2 py-0.5 text-[10px] font-bold text-indigo-700 ring-1 ring-indigo-200/70 active:scale-95 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800"
          >
            {chip}
          </button>
        ))}
        {!hasAiKey && (
          <button
            type="button"
            onClick={onOpenAiSettings}
            data-testid="staff-setup-ai-btn"
            className="shrink-0 whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200/80 active:scale-95 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800"
          >
            {t('staff.ask.setupKey')}
          </button>
        )}
      </div>

      {/* Collapsible 1-Row Accessories Drawer */}
      {activeDrawer === 'ACCESSORIES' && (
        <div
          data-testid="staff-accessory-drawer"
          className="mt-2 border-t border-slate-100 pt-1.5 dark:border-slate-800"
        >
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {ALL_STAFF_ACCESSORIES.map((acc) => {
              const isVip = (VIP_STAFF_ACCESSORIES as readonly string[]).includes(acc);
              const locked = isVip && !vipUnlocked;
              const active = staff.effectiveAccessory === acc;

              return (
                <button
                  key={acc}
                  type="button"
                  onClick={() => {
                    if (locked) {
                      onOpenShop();
                      return;
                    }
                    void onSelectAccessory(staff.staffId, acc);
                  }}
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold transition active:scale-95 ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : locked
                        ? 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {locked && <Lock className="h-2.5 w-2.5" />}
                  <span>{t(`staff.accessory.${acc}` as TranslationKey)}</span>
                </button>
              );
            })}
            {!vipUnlocked && (
              <button
                type="button"
                onClick={onOpenShop}
                className="shrink-0 whitespace-nowrap rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 ring-1 ring-indigo-200 active:scale-95 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800"
              >
                {t('staff.popover.openShop')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Collapsible Daily Chat History Drawer */}
      {activeDrawer === 'HISTORY' && (
        <div
          data-testid="staff-history-drawer"
          className="mt-2 max-h-36 space-y-1 overflow-y-auto border-t border-slate-100 pt-1.5 dark:border-slate-800"
        >
          {chatHistory.length === 0 ? (
            <p className="py-1 text-center text-[10px] text-slate-400">
              {t('staff.chatHistory.empty')}
            </p>
          ) : (
            chatHistory.slice(-10).map((entry) => (
              <div
                key={entry.id}
                className={`rounded-xl px-2 py-1 text-[10px] leading-snug ${
                  entry.role === 'BOSS'
                    ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200'
                    : 'bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <span className="mr-1 font-bold opacity-65">{entry.timestamp}</span>
                <span>{entry.text}</span>
              </div>
            ))
          )}
        </div>
      )}

      {/* Collapsible Edit Name & Personality Drawer */}
      {activeDrawer === 'EDIT' && (
        <div
          data-testid="staff-edit-drawer"
          className="mt-2 flex items-center gap-1.5 border-t border-slate-100 pt-1.5 dark:border-slate-800"
        >
          <input
            type="text"
            value={draftName}
            maxLength={20}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder={t('staff.edit.namePlaceholder')}
            className="w-24 rounded-lg bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-900 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700"
          />
          <select
            value={draftArch}
            onChange={(e) => setDraftArch(e.target.value)}
            className="min-w-0 flex-1 rounded-lg bg-slate-50 px-1.5 py-1 text-[10px] font-semibold text-slate-800 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700"
          >
            <option value="">{t('staff.edit.defaultPersonality')}</option>
            {STAFF_ARCHETYPE_LIST.map((arch) => (
              <option key={arch} value={arch}>
                {t(`staff.archetype.${arch}` as TranslationKey)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={async () => {
              if (onUpdateProfile) {
                await onUpdateProfile(staff.staffId, {
                  customName: draftName.trim() || null,
                  customArchetype: draftArch || null,
                });
              }
              setActiveDrawer('NONE');
            }}
            className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white active:scale-95"
          >
            {t('app.save')}
          </button>
        </div>
      )}
    </div>
  );
}
