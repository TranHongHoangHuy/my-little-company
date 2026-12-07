import { Lock, Sparkles, X } from 'lucide-react';
import { ALL_STAFF_ACCESSORIES, VIP_STAFF_ACCESSORIES } from '../../domain/staffStatsService';
import type { StaffAccessory, StaffStatView } from '../../domain/types';
import type { TranslationKey } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { STAFF_ROSTER } from '../../simulation/officeWorld';

interface StaffProfilePopoverProps {
  staff: StaffStatView;
  hideBalance: boolean;
  vipUnlocked: boolean;
  onSelectAccessory: (staffId: string, accessory: StaffAccessory | null) => Promise<void>;
  onOpenShop: () => void;
  onClose: () => void;
}

export function StaffProfilePopover({
  staff,
  hideBalance,
  vipUnlocked,
  onSelectAccessory,
  onOpenShop,
  onClose,
}: StaffProfilePopoverProps) {
  const { t, formatMoney } = useI18n();
  const profile = STAFF_ROSTER.find((p) => p.id === staff.staffId);
  const avatarBg = profile?.vestColor ?? '#2563EB';

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute inset-x-3 bottom-7 z-20 rounded-3xl bg-white/95 p-3.5 shadow-xl ring-1 ring-slate-200 backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-sm font-extrabold text-white shadow-sm"
            style={{ backgroundColor: avatarBg }}
          >
            {staff.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-sm font-extrabold text-slate-900">{staff.name}</h3>
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                {t(`staff.dept.${staff.department}` as TranslationKey)}
              </span>
            </div>
            <p className="text-[11px] font-semibold text-slate-500">{staff.roleTitle}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={t('app.close')}
          className="rounded-full bg-slate-100 p-1.5 text-slate-500 active:scale-95"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <p className="mt-2 rounded-2xl bg-amber-50/80 px-2.5 py-1.5 text-[11px] italic text-amber-900 ring-1 ring-amber-200/70">
        “{staff.quote}”
      </p>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-slate-50 px-2.5 py-1.5 ring-1 ring-slate-200/70">
          <p className="text-[10px] font-semibold text-slate-400">
            {t('staff.popover.handledCount')}
          </p>
          <p className="text-xs font-extrabold text-slate-900">{staff.handledCount}</p>
        </div>
        <div className="rounded-2xl bg-slate-50 px-2.5 py-1.5 ring-1 ring-slate-200/70">
          <p className="text-[10px] font-semibold text-slate-400">
            {t('staff.popover.handledVolume')}
          </p>
          <p className="truncate text-xs font-extrabold text-emerald-700">
            {formatMoney(staff.handledVolume, { hidden: hideBalance })}
          </p>
        </div>
      </div>

      <div className="mt-2.5">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            <Sparkles className="h-3 w-3 text-amber-500" />
            {t('staff.popover.accessoryTitle')}
          </span>
          {!vipUnlocked && (
            <button
              type="button"
              onClick={onOpenShop}
              className="truncate text-[10px] font-bold text-indigo-600 underline"
            >
              {t('staff.popover.openShop')}
            </button>
          )}
        </div>
        {!vipUnlocked && (
          <p className="mb-1.5 text-[10px] text-slate-500">{t('staff.popover.vipLocked')}</p>
        )}
        <div className="flex flex-wrap gap-1">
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
                className={`inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[11px] font-bold transition active:scale-95 ${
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
        </div>
      </div>
    </div>
  );
}
