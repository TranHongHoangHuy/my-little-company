import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Pencil, PiggyBank, Plus, Trash2, Trophy, X } from 'lucide-react';
import { GOAL_COMPLETE_COINS, GOAL_COMPLETE_XP } from '../../domain/savingGoalService';
import type { SavingGoalView } from '../../domain/types';
import { useI18n } from '../../i18n/useI18n';
import { useAppStore } from '../../store/useAppStore';
import { useModalBackHandler } from '../../utils/backNavigation';
import {
  CategoryIcon,
  CUSTOM_COLOR_OPTIONS,
  CUSTOM_ICON_OPTIONS,
} from '../common/CategoryIcon';

type GoalFormMode = { kind: 'CREATE' } | { kind: 'EDIT'; goal: SavingGoalView } | null;
type CashMoveMode =
  | { kind: 'ALLOCATE'; goal: SavingGoalView }
  | { kind: 'WITHDRAW'; goal: SavingGoalView }
  | null;

export function SavingGoalsSection() {
  const savingGoals = useAppStore((s) => s.savingGoals);
  const accounts = useAppStore((s) => s.accounts);
  const hideBalance = useAppStore((s) => s.settings.hideBalance);
  const createSavingGoal = useAppStore((s) => s.createSavingGoal);
  const updateSavingGoal = useAppStore((s) => s.updateSavingGoal);
  const allocateToSavingGoal = useAppStore((s) => s.allocateToSavingGoal);
  const withdrawFromSavingGoal = useAppStore((s) => s.withdrawFromSavingGoal);
  const removeSavingGoal = useAppStore((s) => s.removeSavingGoal);

  const { t, currencySpec, formatMoney, localizeAccountName } = useI18n();

  const [formMode, setFormMode] = useState<GoalFormMode>(null);
  const [goalName, setGoalName] = useState('');
  const [targetText, setTargetText] = useState('5000000');
  const [goalAccountId, setGoalAccountId] = useState(accounts[0]?.id ?? 'acc_bank');
  const [goalColor, setGoalColor] = useState<string>(CUSTOM_COLOR_OPTIONS[0]);
  const [goalIcon, setGoalIcon] = useState<string>('piggy-bank');

  const [moveMode, setMoveMode] = useState<CashMoveMode>(null);
  const [moveAmountText, setMoveAmountText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [celebrationMsg, setCelebrationMsg] = useState<string | null>(null);

  useModalBackHandler(confirmDeleteId !== null, () => setConfirmDeleteId(null));
  useModalBackHandler(formMode !== null, () => setFormMode(null));
  useModalBackHandler(moveMode !== null, () => setMoveMode(null));

  const totalSaved = savingGoals.reduce((sum, g) => sum + g.currentAmount, 0);

  const openCreateModal = () => {
    setErrorMsg(null);
    setGoalName('');
    setTargetText(
      String(currencySpec.code === 'VND' ? 5_000_000 : currencySpec.tierLargeThreshold * 10)
    );
    setGoalAccountId(
      accounts.find((a) => a.type === 'BANK')?.id ?? accounts[0]?.id ?? 'acc_bank'
    );
    setGoalColor(CUSTOM_COLOR_OPTIONS[0]);
    setGoalIcon('piggy-bank');
    setFormMode({ kind: 'CREATE' });
  };

  const openEditModal = (goal: SavingGoalView) => {
    setErrorMsg(null);
    setGoalName(goal.name);
    setTargetText(String(goal.targetAmount));
    setGoalAccountId(goal.accountId);
    setGoalColor(goal.color);
    setGoalIcon(goal.icon);
    setFormMode({ kind: 'EDIT', goal });
  };

  const openMoveModal = (kind: 'ALLOCATE' | 'WITHDRAW', goal: SavingGoalView) => {
    setErrorMsg(null);
    setMoveAmountText('');
    setMoveMode({ kind, goal });
  };

  const handleSaveForm = async () => {
    setErrorMsg(null);
    const parsedTarget = Number(targetText.replace(/\D/g, ''));
    if (!Number.isSafeInteger(parsedTarget) || parsedTarget <= 0) {
      setErrorMsg(t('quickAdd.errAmount'));
      return;
    }
    try {
      if (formMode?.kind === 'EDIT') {
        await updateSavingGoal(formMode.goal.id, {
          name: goalName,
          targetAmount: parsedTarget,
          accountId: goalAccountId,
          color: goalColor,
          icon: goalIcon,
        });
      } else {
        await createSavingGoal({
          name: goalName,
          targetAmount: parsedTarget,
          accountId: goalAccountId,
          color: goalColor,
          icon: goalIcon,
        });
      }
      setFormMode(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('quickAdd.errSaveFailed'));
    }
  };

  const handleConfirmMove = async () => {
    if (!moveMode) return;
    setErrorMsg(null);
    const amt = Number(moveAmountText.replace(/\D/g, ''));
    if (!Number.isSafeInteger(amt) || amt <= 0) {
      setErrorMsg(t('quickAdd.errAmount'));
      return;
    }
    try {
      if (moveMode.kind === 'ALLOCATE') {
        const res = await allocateToSavingGoal(moveMode.goal.id, amt);
        if (res.justCompleted) {
          setCelebrationMsg(
            t('goals.completedToast', {
              name: res.goal.name,
              xp: GOAL_COMPLETE_XP,
              coins: GOAL_COMPLETE_COINS,
            })
          );
        }
      } else {
        await withdrawFromSavingGoal(moveMode.goal.id, amt);
      }
      setMoveMode(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('quickAdd.errSaveFailed'));
    }
  };

  const handleDelete = async (goalId: string) => {
    if (confirmDeleteId !== goalId) {
      setConfirmDeleteId(goalId);
      return;
    }
    setConfirmDeleteId(null);
    await removeSavingGoal(goalId);
  };

  const linkedAccountForMove = moveMode
    ? accounts.find((a) => a.id === moveMode.goal.accountId)
    : undefined;
  const maxMoveAvailable = moveMode
    ? moveMode.kind === 'ALLOCATE'
      ? Math.max(0, linkedAccountForMove?.availableBalance ?? linkedAccountForMove?.balance ?? 0)
      : moveMode.goal.currentAmount
    : 0;

  return (
    <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <PiggyBank className="h-4 w-4 text-amber-500" />
            <h3 className="text-sm font-bold text-slate-900">{t('goals.sectionTitle')}</h3>
          </div>
          <p className="text-[11px] font-medium text-slate-500">
            {t('goals.totalSavedLabel')}{' '}
            <span className="font-bold text-amber-600">
              {formatMoney(totalSaved, { hidden: hideBalance })}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border-b-2 border-amber-600 bg-gradient-to-r from-amber-400 to-orange-500 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm active:translate-y-0.5 active:scale-95"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t('goals.addBtn')}</span>
        </button>
      </div>

      {celebrationMsg && (
        <div className="mb-2.5 flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 px-3 py-2 text-xs font-bold text-income ring-1 ring-emerald-200">
          <span>{celebrationMsg}</span>
          <button type="button" onClick={() => setCelebrationMsg(null)} aria-label={t('app.close')}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {savingGoals.length === 0 ? (
        <div className="rounded-2xl bg-slate-50 px-3 py-3 text-center ring-1 ring-slate-200/70">
          <p className="text-xs font-semibold text-slate-600">{t('goals.emptyGoals')}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">{t('goals.emptyHint')}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {savingGoals.map((goal) => (
            <div
              key={goal.id}
              className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200/80"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm"
                    style={{ backgroundColor: goal.color }}
                  >
                    <CategoryIcon name={goal.icon} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-xs font-bold text-slate-900">{goal.name}</p>
                      {goal.completed && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          <Trophy className="h-3 w-3 text-amber-600" />
                          <span>{t('goals.completedBadge')}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {t('debts.walletLabel')}:{' '}
                      <span className="font-semibold text-slate-700">
                        {localizeAccountName(goal.accountId, goal.accountName)}
                      </span>
                      {' • '}
                      <span className="font-bold text-slate-800">{goal.progressPct}%</span>
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(goal)}
                    aria-label={t('app.edit')}
                    className="rounded-xl bg-white p-1.5 text-slate-500 ring-1 ring-slate-200 active:scale-95"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(goal.id)}
                    aria-label={t('app.delete')}
                    className={`rounded-xl px-2 py-1.5 text-[10px] font-bold ring-1 active:scale-95 ${
                      confirmDeleteId === goal.id
                        ? 'bg-expense text-white ring-expense'
                        : 'bg-white text-rose-500 ring-slate-200'
                    }`}
                  >
                    {confirmDeleteId === goal.id ? t('app.confirm') : <Trash2 className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div className="mt-2.5">
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${goal.progressPct}%`,
                      backgroundColor: goal.color,
                    }}
                  />
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                  <span>{formatMoney(goal.currentAmount, { hidden: hideBalance })}</span>
                  <span>
                    {t('goals.targetLabel')}:{' '}
                    {formatMoney(goal.targetAmount, { hidden: hideBalance })}
                  </span>
                </div>
              </div>

              <div className="mt-2.5 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => openMoveModal('ALLOCATE', goal)}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border-b-2 border-emerald-700 bg-emerald-600 py-1.5 text-[11px] font-bold text-white active:translate-y-0.5 active:scale-95"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  <span>{t('goals.allocateBtn')}</span>
                </button>
                {goal.currentAmount > 0 && (
                  <button
                    type="button"
                    onClick={() => openMoveModal('WITHDRAW', goal)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-white py-1.5 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200 active:scale-95"
                  >
                    <ArrowDownLeft className="h-3.5 w-3.5" />
                    <span>{t('goals.withdrawBtn')}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Goal Modal */}
      {formMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setFormMode(null)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {formMode.kind === 'EDIT' ? t('goals.editGoalTitle') : t('goals.createSubmit')}
              </h4>
              <button
                type="button"
                onClick={() => setFormMode(null)}
                className="rounded-full p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-2.5">
              <div>
                <label className="text-[11px] font-semibold text-slate-500">
                  {t('goals.goalNameLabel')}
                </label>
                <input
                  type="text"
                  value={goalName}
                  onChange={(e) => setGoalName(e.target.value)}
                  placeholder={t('goals.namePlaceholder')}
                  maxLength={50}
                  className="mt-1 w-full rounded-2xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 ring-1 ring-slate-200"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-500">
                  {t('goals.targetPlaceholder')} ({currencySpec.symbol})
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={targetText}
                  onChange={(e) => setTargetText(e.target.value.replace(/\D/g, ''))}
                  className="mt-1 w-full rounded-2xl bg-slate-50 px-3 py-2 text-sm font-bold text-slate-900 ring-1 ring-slate-200"
                />
                <p className="mt-0.5 text-[11px] font-semibold text-amber-600">
                  {formatMoney(targetText ? Number(targetText) : 0)}
                </p>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-500">
                  {t('goals.goalAccountLabel')}
                </label>
                <select
                  value={goalAccountId}
                  onChange={(e) => setGoalAccountId(e.target.value)}
                  className="mt-1 w-full rounded-2xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 ring-1 ring-slate-200"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {localizeAccountName(acc.id, acc.name)} ({t('goals.availableLabel')}:{' '}
                      {formatMoney(acc.availableBalance ?? acc.balance, { hidden: hideBalance })})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {CUSTOM_COLOR_OPTIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setGoalColor(c)}
                    aria-label={`Color ${c}`}
                    className={`h-6 w-6 rounded-full ${
                      goalColor === c ? 'ring-2 ring-slate-900 ring-offset-2' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CUSTOM_ICON_OPTIONS.slice(0, 8).map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setGoalIcon(ic)}
                    aria-label={`Icon ${ic}`}
                    className={`flex h-7 w-7 items-center justify-center rounded-xl ring-1 ${
                      goalIcon === ic
                        ? 'bg-slate-900 text-white ring-slate-900'
                        : 'bg-slate-50 text-slate-600 ring-slate-200'
                    }`}
                  >
                    <CategoryIcon name={ic} className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>

              {errorMsg && <p className="text-xs font-medium text-expense">{errorMsg}</p>}

              <button
                type="button"
                onClick={() => void handleSaveForm()}
                className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white"
              >
                {formMode.kind === 'EDIT' ? t('app.saveChanges') : t('goals.createSubmit')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Allocate / Withdraw Modal */}
      {moveMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setMoveMode(null)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {moveMode.kind === 'ALLOCATE'
                  ? t('goals.allocateTitle', { name: moveMode.goal.name })
                  : t('goals.withdrawTitle', { name: moveMode.goal.name })}
              </h4>
              <button
                type="button"
                onClick={() => setMoveMode(null)}
                className="rounded-full p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-1.5 text-[11px] font-medium text-slate-500">
              {moveMode.kind === 'ALLOCATE'
                ? `${t('goals.availableLabel')} (${localizeAccountName(moveMode.goal.accountId, moveMode.goal.accountName)}): `
                : `${t('goals.jarBalance')} `}
              <span className="font-bold text-slate-900">
                {formatMoney(maxMoveAvailable, { hidden: hideBalance })}
              </span>
            </p>

            <div className="mt-2.5">
              <input
                type="text"
                inputMode="numeric"
                value={moveAmountText}
                onChange={(e) => setMoveAmountText(e.target.value.replace(/\D/g, ''))}
                placeholder={t('goals.amountPlaceholder')}
                className="w-full rounded-2xl bg-slate-50 px-3 py-2.5 text-base font-bold text-slate-900 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-transfer"
              />
              <p className="mt-1 text-xs font-semibold text-income">
                {formatMoney(moveAmountText ? Number(moveAmountText) : 0)}
              </p>
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {currencySpec.quickChips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => {
                    const cur = Number(moveAmountText.replace(/\D/g, '') || '0');
                    setMoveAmountText(String(cur + chip.amount));
                  }}
                  className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200 active:scale-95"
                >
                  {chip.label}
                </button>
              ))}
              {maxMoveAvailable > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const fillVal =
                      moveMode.kind === 'ALLOCATE'
                        ? Math.min(maxMoveAvailable, Math.max(0, moveMode.goal.remainingAmount)) ||
                          maxMoveAvailable
                        : maxMoveAvailable;
                    setMoveAmountText(String(fillVal));
                  }}
                  className="rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200 active:scale-95"
                >
                  {moveMode.kind === 'ALLOCATE' ? t('goals.fillMax') : t('goals.withdrawAll')}
                </button>
              )}
            </div>

            {errorMsg && <p className="mt-2 text-xs font-medium text-expense">{errorMsg}</p>}

            <button
              type="button"
              onClick={() => void handleConfirmMove()}
              className="mt-3 w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white"
            >
              {moveMode.kind === 'ALLOCATE'
                ? t('goals.confirmAllocate')
                : t('goals.confirmWithdraw')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
