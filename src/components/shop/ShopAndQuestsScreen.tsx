import { useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Coins,
  Flame,
  Gift,
  Lock,
  ShoppingBag,
  Sparkles,
  Trophy,
  UserPlus,
} from 'lucide-react';
import { COMPANY_LEVELS, DAILY_TX_REWARD_CAP } from '../../domain/companyProgressionService';
import type { ShopCategory } from '../../domain/types';
import type { TranslationKey } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { useAppStore } from '../../store/useAppStore';

const CATEGORY_STYLES: Record<
  ShopCategory,
  { badge: string; iconBg: string; iconText: string }
> = {
  DECOR: {
    badge: 'bg-emerald-50 text-emerald-700',
    iconBg: 'bg-emerald-500 text-white',
    iconText: '🌿',
  },
  UPGRADE: {
    badge: 'bg-amber-50 text-amber-700',
    iconBg: 'bg-amber-500 text-white',
    iconText: '⚡',
  },
  UNIFORM: {
    badge: 'bg-indigo-50 text-indigo-700',
    iconBg: 'bg-indigo-600 text-white',
    iconText: '👔',
  },
  STAFF: {
    badge: 'bg-sky-50 text-sky-700',
    iconBg: 'bg-sky-600 text-white',
    iconText: '🧑‍💼',
  },
};

export function ShopAndQuestsScreen() {
  const companyState = useAppStore((s) => s.companyState);
  const shopSubTab = useAppStore((s) => s.shopSubTab);
  const setShopSubTab = useAppStore((s) => s.setShopSubTab);
  const quests = useAppStore((s) => s.quests);
  const achievements = useAppStore((s) => s.achievements);
  const shopItems = useAppStore((s) => s.shopItems);
  const claimQuest = useAppStore((s) => s.claimQuest);
  const claimAchievement = useAppStore((s) => s.claimAchievement);
  const purchaseShopItem = useAppStore((s) => s.purchaseShopItem);
  const toggleEquipShopItem = useAppStore((s) => s.toggleEquipShopItem);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const { t, localizeLevelTitle } = useI18n();

  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const currentLevel = companyState?.level ?? 1;
  const xp = companyState?.xp ?? 0;

  const dailyQuests = quests.filter((q) => q.frequency === 'DAILY');
  const weeklyQuests = quests.filter((q) => q.frequency === 'WEEKLY');
  const claimableCount = quests.filter((q) => q.claimable).length;
  const claimableAchCount = achievements.filter((a) => a.claimable).length;
  const unlockedAchCount = achievements.filter((a) => a.unlocked).length;

  const handleClaim = async (questKey: string) => {
    setBusyKey(questKey);
    setFeedback(null);
    try {
      const outcome = await claimQuest(questKey);
      setFeedback(
        outcome.leveledUp
          ? `${t('shop.claimQuestToast', { xp: outcome.awardedXp, coins: outcome.awardedCoins })} • ${t('hud.levelShort', { level: outcome.newLevel })}!`
          : t('shop.claimQuestToast', { xp: outcome.awardedXp, coins: outcome.awardedCoins })
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : t('quickAdd.errSaveFailed'));
    } finally {
      setBusyKey(null);
    }
  };

  const handleClaimAchievement = async (achievementId: string) => {
    setBusyKey(achievementId);
    setFeedback(null);
    try {
      const outcome = await claimAchievement(achievementId);
      setFeedback(
        outcome.leveledUp
          ? `${t('shop.claimAchToast', { xp: outcome.awardedXp, coins: outcome.awardedCoins })} • ${t('hud.levelShort', { level: outcome.newLevel })}!`
          : t('shop.claimAchToast', { xp: outcome.awardedXp, coins: outcome.awardedCoins })
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : t('quickAdd.errSaveFailed'));
    } finally {
      setBusyKey(null);
    }
  };

  const handlePurchase = async (itemId: string) => {
    setBusyKey(itemId);
    setFeedback(null);
    try {
      const bought = await purchaseShopItem(itemId);
      setFeedback(t('shop.purchasedToast', { name: bought.name }));
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : t('quickAdd.errSaveFailed'));
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleEquip = async (itemId: string, nextEquipped: boolean) => {
    setBusyKey(itemId);
    setFeedback(null);
    try {
      await toggleEquipShopItem(itemId, nextEquipped);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : t('quickAdd.errSaveFailed'));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section className="flex flex-1 flex-col overflow-hidden px-3 pb-3">
      {/* Top Row: Back + Coins */}
      <div className="flex items-center justify-between pb-2">
        <button
          type="button"
          onClick={() => void setActiveTab('OFFICE')}
          className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200 active:scale-95"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{t('app.backToOffice')}</span>
        </button>
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700 ring-1 ring-amber-200">
          <Coins className="h-3.5 w-3.5 text-coin" />
          <span>
            {companyState?.coins ?? 100} {t('shop.companyCoins')}
          </span>
        </span>
      </div>

      {/* Sub-Tabs */}
      <div className="mb-2.5 flex gap-1 rounded-2xl bg-white p-1 ring-1 ring-slate-200">
        <button
          type="button"
          onClick={() => setShopSubTab('QUESTS')}
          className={`relative flex flex-1 items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-bold transition ${
            shopSubTab === 'QUESTS' ? 'bg-slate-900 text-white' : 'text-slate-600'
          }`}
        >
          <Gift className="h-3.5 w-3.5" />
          <span className="truncate">{t('shop.tabQuests')}</span>
          {claimableCount > 0 && (
            <span className="rounded-full bg-expense px-1.5 py-0.5 text-[10px] leading-none text-white">
              {claimableCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setShopSubTab('ACHIEVEMENTS')}
          className={`relative flex flex-1 items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-bold transition ${
            shopSubTab === 'ACHIEVEMENTS' ? 'bg-slate-900 text-white' : 'text-slate-600'
          }`}
        >
          <Trophy className="h-3.5 w-3.5" />
          <span className="truncate">{t('shop.tabAchievements')}</span>
          {claimableAchCount > 0 && (
            <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] leading-none text-white">
              {claimableAchCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setShopSubTab('SHOP')}
          className={`flex flex-1 items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-bold transition ${
            shopSubTab === 'SHOP' ? 'bg-slate-900 text-white' : 'text-slate-600'
          }`}
        >
          <ShoppingBag className="h-3.5 w-3.5" />
          <span className="truncate">{t('shop.tabShop')}</span>
        </button>
      </div>

      {feedback && (
        <div className="mb-2 rounded-2xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-income ring-1 ring-emerald-200">
          {feedback}
        </div>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto pb-4">
        {shopSubTab === 'QUESTS' ? (
          <>
            {/* Compact Company Progress Card */}
            <div className="rounded-3xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold text-slate-400">
                    {t('shop.companyLevel', { level: currentLevel })}
                  </p>
                  <h3 className="text-sm font-bold text-slate-900">
                    {t('hud.levelShort', { level: currentLevel })} —{' '}
                    {localizeLevelTitle(currentLevel, companyState?.levelTitle ?? 'Small Office')}
                  </h3>
                </div>
                <div className="rounded-2xl bg-amber-50 p-2 text-amber-600">
                  <Award className="h-5 w-5" />
                </div>
              </div>

              <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl bg-slate-50 p-2">
                  <p className="text-[10px] font-semibold text-slate-400">{t('shop.xpLabel')}</p>
                  <p className="text-xs font-bold text-slate-900">{xp} XP</p>
                </div>
                <div className="rounded-2xl bg-slate-50 p-2">
                  <p className="text-[10px] font-semibold text-slate-400">
                    {t('shop.streakLabel')}
                  </p>
                  <p className="inline-flex items-center gap-1 text-xs font-bold text-orange-600">
                    <Flame className="h-3.5 w-3.5" />
                    {companyState?.streakDays ?? 0}
                  </p>
                </div>
                <div className="rounded-2xl bg-slate-50 p-2">
                  <p className="text-[10px] font-semibold text-slate-400">
                    {t('shop.dailyTxLabel')}
                  </p>
                  <p className="text-xs font-bold text-slate-900">
                    {companyState?.dailyTxRewardCount ?? 0}/{DAILY_TX_REWARD_CAP}
                  </p>
                </div>
              </div>
            </div>

            {/* Daily Quests */}
            <QuestGroup
              title={t('shop.dailyQuests')}
              quests={dailyQuests}
              busyKey={busyKey}
              claimLabel={t('shop.claim')}
              claimedLabel={t('shop.claimed')}
              onClaim={(k) => void handleClaim(k)}
            />

            {/* Weekly Quests */}
            <QuestGroup
              title={t('shop.weeklyQuests')}
              quests={weeklyQuests}
              busyKey={busyKey}
              claimLabel={t('shop.claim')}
              claimedLabel={t('shop.claimed')}
              onClaim={(k) => void handleClaim(k)}
            />

            {/* Company Level Roadmap */}
            <div className="rounded-3xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                {t('shop.roadmapTitle', { count: COMPANY_LEVELS.length })}
              </h4>
              <div className="space-y-1.5">
                {COMPANY_LEVELS.map((lvl) => {
                  const unlocked = currentLevel >= lvl.level;
                  return (
                    <div
                      key={lvl.level}
                      className={`flex items-center justify-between rounded-2xl px-3 py-2 ring-1 ${
                        unlocked
                          ? 'bg-emerald-50/60 ring-emerald-200'
                          : 'bg-slate-50 ring-slate-200/70'
                      }`}
                    >
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          {t('hud.levelShort', { level: lvl.level })}:{' '}
                          {localizeLevelTitle(lvl.level, lvl.title)}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {t('shop.levelMeta', { xp: lvl.minXp, staff: lvl.maxStaff })}
                        </p>
                      </div>
                      {unlocked ? (
                        <CheckCircle2 className="h-4 w-4 text-income" />
                      ) : (
                        <Lock className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        ) : shopSubTab === 'ACHIEVEMENTS' ? (
          /* Company Milestone Achievements */
          <>
            <div className="rounded-3xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold text-slate-400">
                    {t('shop.tabAchievements')}
                  </p>
                  <h3 className="text-sm font-bold text-slate-900">
                    {t('shop.achievementsCount', {
                      unlocked: unlockedAchCount,
                      total: achievements.length,
                    })}
                  </h3>
                </div>
                <div className="rounded-2xl bg-amber-50 p-2 text-amber-600">
                  <Trophy className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all"
                  style={{
                    width: `${
                      achievements.length > 0
                        ? Math.round((unlockedAchCount / achievements.length) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            <div className="space-y-2.5">
              {achievements.map((ach) => {
                const pct = Math.min(100, Math.round((ach.progress / ach.target) * 100));
                const isBusy = busyKey === ach.id;
                return (
                  <div
                    key={ach.id}
                    className={`rounded-3xl bg-white p-3.5 shadow-sm ring-1 ${
                      ach.unlocked ? 'ring-amber-200' : 'ring-slate-200/80'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-xl shadow-sm ${
                          ach.unlocked
                            ? 'bg-gradient-to-br from-amber-400 to-orange-500 text-white'
                            : 'bg-slate-100 text-slate-400 grayscale'
                        }`}
                      >
                        {ach.badgeIcon}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-sm font-bold text-slate-900">{ach.title}</h4>
                          <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
                            +{ach.rewardXp} XP • +{ach.rewardCoins}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">{ach.description}</p>

                        <div className="mt-2.5 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full rounded-full transition-all ${
                                ach.unlocked ? 'bg-amber-500' : 'bg-transfer'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-bold text-slate-600">
                            {ach.progress}/{ach.target}
                          </span>

                          {ach.claimed ? (
                            <span className="rounded-xl bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-income">
                              {t('shop.claimed')}
                            </span>
                          ) : ach.claimable ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleClaimAchievement(ach.id)}
                              className="rounded-xl bg-amber-500 px-3 py-1 text-[11px] font-bold text-white shadow-sm active:scale-95"
                            >
                              {t('shop.claim')}
                            </button>
                          ) : (
                            <span className="rounded-xl bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-400">
                              {t('shop.inProgress')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          /* Shop Catalog */
          <div className="space-y-2.5">
            {shopItems.map((item) => {
              const canAfford = (companyState?.coins ?? 0) >= item.cost;
              const isBusy = busyKey === item.id;
              return (
                <div
                  key={item.id}
                  className="rounded-3xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-lg shadow-sm ${
                        CATEGORY_STYLES[item.category].iconBg
                      }`}
                    >
                      {CATEGORY_STYLES[item.category].iconText}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            CATEGORY_STYLES[item.category].badge
                          }`}
                        >
                          {t(`shop.category.${item.category}` as TranslationKey)}
                        </span>
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                          {t('shop.lockedLevel', { level: item.requiredLevel })}+
                        </span>
                        {item.speedBonus > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-income">
                            <Sparkles className="h-2.5 w-2.5" />
                            {t('shop.speedBonus', { pct: Math.round(item.speedBonus * 100) })}
                          </span>
                        )}
                        {item.staffBonus > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-transfer">
                            <UserPlus className="h-2.5 w-2.5" />
                            {t('shop.staffBonus', { count: item.staffBonus })}
                          </span>
                        )}
                      </div>
                      <h4 className="mt-1.5 text-sm font-bold text-slate-900">{item.name}</h4>
                      <p className="mt-0.5 text-xs text-slate-500">{item.description}</p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-end gap-2">
                    {item.owned ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleEquip(item.id, !item.equipped)}
                        className={`rounded-2xl border-b-2 px-4 py-2 text-xs font-bold transition active:scale-95 ${
                          item.equipped
                            ? 'border-emerald-300 bg-emerald-50 text-income ring-1 ring-emerald-200'
                            : 'border-slate-300 bg-slate-100 text-slate-700 ring-1 ring-slate-200'
                        }`}
                      >
                        {item.equipped ? `${t('shop.equipped')} (${t('shop.unequip')})` : t('shop.equip')}
                      </button>
                    ) : !item.unlockedByLevel ? (
                      <span className="inline-flex items-center gap-1 rounded-2xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-400">
                        <Lock className="h-3.5 w-3.5" />
                        <span>{t('shop.lockedLevel', { level: item.requiredLevel })}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy || !canAfford}
                        onClick={() => void handlePurchase(item.id)}
                        className={`inline-flex items-center gap-1.5 rounded-2xl border-b-2 px-4 py-2 text-xs font-bold transition active:scale-95 ${
                          canAfford
                            ? 'border-amber-700 bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm'
                            : 'border-slate-200 bg-slate-100 text-slate-400'
                        }`}
                      >
                        <Coins className="h-3.5 w-3.5 text-yellow-100" />
                        <span>
                          {canAfford
                            ? t('shop.buyCoins', { cost: item.cost })
                            : t('shop.lowCoinsCost', { cost: item.cost })}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

function QuestGroup({
  title,
  quests,
  busyKey,
  claimLabel,
  claimedLabel,
  onClaim,
}: {
  title: string;
  quests: ReturnType<typeof useAppStore.getState>['quests'];
  busyKey: string | null;
  claimLabel: string;
  claimedLabel: string;
  onClaim: (questKey: string) => void;
}) {
  return (
    <div className="rounded-3xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
      <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">{title}</h4>
      <div className="space-y-2.5">
        {quests.map((q) => {
          const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
          return (
            <div key={q.key} className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-900">{q.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{q.description}</p>
                </div>
                <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
                  +{q.rewardXp} XP • +{q.rewardCoins}
                </span>
              </div>

              <div className="mt-2 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full transition-all ${
                      q.completed ? 'bg-income' : 'bg-transfer'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="text-[10px] font-bold text-slate-600">
                  {q.progress}/{q.target}
                </span>

                {q.claimed ? (
                  <span className="rounded-xl bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-income">
                    {claimedLabel}
                  </span>
                ) : q.claimable ? (
                  <button
                    type="button"
                    disabled={busyKey === q.key}
                    onClick={() => onClaim(q.key)}
                    className="rounded-xl bg-amber-500 px-3 py-1 text-[11px] font-bold text-white shadow-sm active:scale-95"
                  >
                    {claimLabel}
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
