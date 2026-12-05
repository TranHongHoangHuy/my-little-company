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
import { useAppStore } from '../../store/useAppStore';

const CATEGORY_LABELS: Record<ShopCategory, string> = {
  DECOR: 'Trang trí',
  UPGRADE: 'Nâng cấp',
  UNIFORM: 'Trang phục',
  STAFF: 'Nhân sự',
};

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
          ? `Nhận +${outcome.awardedXp} XP & +${outcome.awardedCoins} Xu! Chúc mừng lên Cấp ${outcome.newLevel}!`
          : `Đã nhận +${outcome.awardedXp} XP và +${outcome.awardedCoins} Xu Công Ty!`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Không thể nhận thưởng');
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
          ? `Mở huy hiệu +${outcome.awardedXp} XP & +${outcome.awardedCoins} Xu! Chúc mừng lên Cấp ${outcome.newLevel}!`
          : `Đã nhận thưởng thành tựu: +${outcome.awardedXp} XP & +${outcome.awardedCoins} Xu Công Ty!`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Không thể nhận thưởng thành tựu');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePurchase = async (itemId: string) => {
    setBusyKey(itemId);
    setFeedback(null);
    try {
      const bought = await purchaseShopItem(itemId);
      setFeedback(`Đã mua & lắp đặt "${bought.name}" vào văn phòng!`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Không thể mua vật phẩm');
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
      setFeedback(err instanceof Error ? err.message : 'Không thể thay đổi trạng thái');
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
          <span>Văn phòng</span>
        </button>
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700 ring-1 ring-amber-200">
          <Coins className="h-3.5 w-3.5 text-coin" />
          <span>{companyState?.coins ?? 100} Xu Công Ty</span>
        </span>
      </div>

      {/* Sub-Tabs: Nhiệm vụ | Thành tựu | Cửa hàng */}
      <div className="mb-2.5 flex gap-1 rounded-2xl bg-white p-1 ring-1 ring-slate-200">
        <button
          type="button"
          onClick={() => setShopSubTab('QUESTS')}
          className={`relative flex flex-1 items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-bold transition ${
            shopSubTab === 'QUESTS' ? 'bg-slate-900 text-white' : 'text-slate-600'
          }`}
        >
          <Gift className="h-3.5 w-3.5" />
          <span>Nhiệm vụ</span>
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
          <span>Thành tựu</span>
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
          <span>Cửa hàng</span>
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
                  <p className="text-[11px] font-semibold text-slate-400">Cấp độ Công ty</p>
                  <h3 className="text-sm font-bold text-slate-900">
                    Cấp {currentLevel} — {companyState?.levelTitle ?? 'Small Office'}
                  </h3>
                </div>
                <div className="rounded-2xl bg-amber-50 p-2 text-amber-600">
                  <Award className="h-5 w-5" />
                </div>
              </div>

              <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl bg-slate-50 p-2">
                  <p className="text-[10px] font-semibold text-slate-400">Điểm XP</p>
                  <p className="text-xs font-bold text-slate-900">{xp} XP</p>
                </div>
                <div className="rounded-2xl bg-slate-50 p-2">
                  <p className="text-[10px] font-semibold text-slate-400">Chuỗi ngày</p>
                  <p className="inline-flex items-center gap-1 text-xs font-bold text-orange-600">
                    <Flame className="h-3.5 w-3.5" />
                    {companyState?.streakDays ?? 0}
                  </p>
                </div>
                <div className="rounded-2xl bg-slate-50 p-2">
                  <p className="text-[10px] font-semibold text-slate-400">Thưởng giao dịch</p>
                  <p className="text-xs font-bold text-slate-900">
                    {companyState?.dailyTxRewardCount ?? 0}/{DAILY_TX_REWARD_CAP}
                  </p>
                </div>
              </div>
            </div>

            {/* Daily Quests */}
            <QuestGroup
              title="Nhiệm vụ Hàng ngày"
              quests={dailyQuests}
              busyKey={busyKey}
              onClaim={(k) => void handleClaim(k)}
            />

            {/* Weekly Quests */}
            <QuestGroup
              title="Nhiệm vụ Tuần này"
              quests={weeklyQuests}
              busyKey={busyKey}
              onClaim={(k) => void handleClaim(k)}
            />

            {/* Company Level Roadmap */}
            <div className="rounded-3xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                Lộ trình {COMPANY_LEVELS.length} Cấp độ Công ty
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
                          Cấp {lvl.level}: {lvl.title}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          Mốc {lvl.minXp} XP • Tối đa {lvl.maxStaff} nhân viên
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
                  <p className="text-[11px] font-semibold text-slate-400">Huy hiệu Công ty</p>
                  <h3 className="text-sm font-bold text-slate-900">
                    Đã mở khóa {unlockedAchCount}/{achievements.length} Thành tựu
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
                            +{ach.rewardXp} XP • +{ach.rewardCoins} Xu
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
                              Đã nhận
                            </span>
                          ) : ach.claimable ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleClaimAchievement(ach.id)}
                              className="rounded-xl bg-amber-500 px-3 py-1 text-[11px] font-bold text-white shadow-sm active:scale-95"
                            >
                              Nhận thưởng
                            </button>
                          ) : (
                            <span className="rounded-xl bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-400">
                              Chưa đạt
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
                          {CATEGORY_LABELS[item.category]}
                        </span>
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                          Cấp {item.requiredLevel}+
                        </span>
                        {item.speedBonus > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-income">
                            <Sparkles className="h-2.5 w-2.5" />+{Math.round(item.speedBonus * 100)}% tốc độ
                          </span>
                        )}
                        {item.staffBonus > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-transfer">
                            <UserPlus className="h-2.5 w-2.5" />+{item.staffBonus} NV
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
                        {item.equipped ? 'Đang trưng bày (Tắt)' : 'Bật trang bị'}
                      </button>
                    ) : !item.unlockedByLevel ? (
                      <span className="inline-flex items-center gap-1 rounded-2xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-400">
                        <Lock className="h-3.5 w-3.5" />
                        <span>Mở khóa ở Cấp {item.requiredLevel}</span>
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
                        <span>{canAfford ? `Mua ${item.cost} Xu` : `Thiếu Xu (${item.cost})`}</span>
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
  onClaim,
}: {
  title: string;
  quests: ReturnType<typeof useAppStore.getState>['quests'];
  busyKey: string | null;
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
                  +{q.rewardXp} XP • +{q.rewardCoins} Xu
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
                    Đã nhận
                  </span>
                ) : q.claimable ? (
                  <button
                    type="button"
                    disabled={busyKey === q.key}
                    onClick={() => onClaim(q.key)}
                    className="rounded-xl bg-amber-500 px-3 py-1 text-[11px] font-bold text-white shadow-sm active:scale-95"
                  >
                    Nhận thưởng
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
