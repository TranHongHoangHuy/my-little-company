import { Lock, Send, Sparkles, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { STAFF_MOOD_EMOJI, type StaffMood } from '../../domain/staffAssistantAiService';
import { ALL_STAFF_ACCESSORIES, VIP_STAFF_ACCESSORIES } from '../../domain/staffStatsService';
import type { StaffAccessory, StaffStatView } from '../../domain/types';
import type { TranslationKey } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { STAFF_ROSTER } from '../../simulation/officeWorld';

interface StaffProfilePopoverProps {
  staff: StaffStatView;
  mood: StaffMood;
  hideBalance: boolean;
  vipUnlocked: boolean;
  hasAiKey: boolean;
  keyboardOpen?: boolean;
  bottomOffsetPx?: number;
  onAskStaff: (question: string) => void;
  onOpenAiSettings: () => void;
  onSelectAccessory: (staffId: string, accessory: StaffAccessory | null) => Promise<void>;
  onOpenShop: () => void;
  onClose: () => void;
}

export function StaffProfilePopover({
  staff,
  mood,
  hideBalance,
  vipUnlocked,
  hasAiKey,
  keyboardOpen = false,
  bottomOffsetPx,
  onAskStaff,
  onOpenAiSettings,
  onSelectAccessory,
  onOpenShop,
  onClose,
}: StaffProfilePopoverProps) {
  const { t, formatMoney } = useI18n();
  const [question, setQuestion] = useState('');
  const [showAccessories, setShowAccessories] = useState(false);
  const profile = STAFF_ROSTER.find((p) => p.id === staff.staffId);
  const avatarBg = profile?.vestColor ?? '#2563EB';
  const moodLabel = t(`staff.mood.${mood}` as TranslationKey);

  useEffect(() => {
    setShowAccessories(false);
  }, [staff.staffId]);

  const submitQuestion = (raw?: string) => {
    const clean = (raw ?? question).trim();
    if (!clean) return;
    setQuestion('');
    onAskStaff(clean);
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

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      style={containerStyle}
      className="pointer-events-auto absolute inset-x-3 bottom-4 z-20 rounded-2xl bg-white/95 p-2.5 shadow-xl ring-1 ring-slate-200"
    >
      {/* Compact Header: Avatar + Name + Mood Emoji + Dept + Merged Meta + Accessory Toggle + Close */}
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
              <h3 className="truncate text-sm font-extrabold leading-tight text-slate-900">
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
              <span className="shrink-0 rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold leading-none text-blue-700">
                {t(`staff.dept.${staff.department}` as TranslationKey)}
              </span>
            </div>
            <p
              data-testid="staff-compact-meta"
              className="mt-0.5 truncate text-[11px] font-semibold leading-tight text-slate-500"
            >
              {staff.roleTitle}
              <span className="mx-1 text-slate-300">•</span>
              <span className="font-bold text-slate-700">
                {t('staff.popover.ordersCount', { count: staff.handledCount })}
              </span>
              <span className="mx-1 text-slate-300">•</span>
              <span className="font-bold text-emerald-700">
                {formatMoney(staff.handledVolume, { hidden: hideBalance })}
              </span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setShowAccessories((prev) => !prev)}
            aria-expanded={showAccessories}
            aria-label={t('staff.popover.accessoryTitle')}
            title={t('staff.popover.accessoryTitle')}
            data-testid="staff-accessory-toggle"
            className={`relative rounded-full p-1.5 transition active:scale-95 ${
              showAccessories
                ? 'bg-amber-100 text-amber-700 ring-1 ring-amber-300'
                : 'bg-slate-100 text-slate-600'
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
            className="rounded-full bg-slate-100 p-1.5 text-slate-500 active:scale-95"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Compact Ask AI Staff / Quick Log Input */}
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
          className="min-w-0 flex-1 rounded-xl bg-indigo-50/70 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 ring-1 ring-indigo-200/80 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
        />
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

      <div className="mt-1.5 flex items-center gap-1 overflow-x-auto pb-0.5">
        {chips.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => submitQuestion(chip)}
            className="shrink-0 whitespace-nowrap rounded-full bg-indigo-50/90 px-2 py-0.5 text-[10px] font-bold text-indigo-700 ring-1 ring-indigo-200/70 active:scale-95"
          >
            {chip}
          </button>
        ))}
        {!hasAiKey && (
          <button
            type="button"
            onClick={onOpenAiSettings}
            data-testid="staff-setup-ai-btn"
            className="shrink-0 whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200/80 active:scale-95"
          >
            {t('staff.ask.setupKey')}
          </button>
        )}
      </div>

      {/* Collapsible 1-Row Accessories Drawer */}
      {showAccessories && (
        <div
          data-testid="staff-accessory-drawer"
          className="mt-2 border-t border-slate-100 pt-1.5"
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
                      ? 'bg-slate-900 text-white'
                      : locked
                        ? 'bg-slate-100 text-slate-400'
                        : 'bg-slate-100 text-slate-700'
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
                className="shrink-0 whitespace-nowrap rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 ring-1 ring-indigo-200 active:scale-95"
              >
                {t('staff.popover.openShop')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
