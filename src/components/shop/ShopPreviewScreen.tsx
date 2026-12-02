import { ArrowLeft, Award, Coins, Flame, Lock, CheckCircle2 } from 'lucide-react';
import { COMPANY_LEVELS, DAILY_TX_REWARD_CAP } from '../../domain/companyProgressionService';
import { useAppStore } from '../../store/useAppStore';

export function ShopPreviewScreen() {
  const companyState = useAppStore((s) => s.companyState);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const currentLevel = companyState?.level ?? 1;
  const xp = companyState?.xp ?? 0;

  return (
    <section className="flex flex-1 flex-col overflow-hidden px-3 pb-3">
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

      <div className="flex-1 space-y-3 overflow-y-auto pb-4">
        {/* Progress Summary */}
        <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-400">Cấp độ hiện tại</p>
              <h3 className="text-base font-bold text-slate-900">
                Cấp {currentLevel} — {companyState?.levelTitle ?? 'Small Office'}
              </h3>
            </div>
            <div className="rounded-2xl bg-amber-50 p-2.5 text-amber-600">
              <Award className="h-6 w-6" />
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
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
              <p className="text-[10px] font-semibold text-slate-400">Thưởng hôm nay</p>
              <p className="text-xs font-bold text-slate-900">
                {companyState?.dailyTxRewardCount ?? 0}/{DAILY_TX_REWARD_CAP}
              </p>
            </div>
          </div>
        </div>

        {/* 5-Level Roadmap */}
        <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
          <h4 className="mb-2.5 text-sm font-bold text-slate-900">Lộ trình 5 Cấp độ Công ty</h4>
          <div className="space-y-2">
            {COMPANY_LEVELS.map((lvl) => {
              const unlocked = currentLevel >= lvl.level;
              return (
                <div
                  key={lvl.level}
                  className={`flex items-center justify-between rounded-2xl p-3 ring-1 ${
                    unlocked
                      ? 'bg-emerald-50/60 ring-emerald-200'
                      : 'bg-slate-50 ring-slate-200/70'
                  }`}
                >
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Cấp {lvl.level}: {lvl.title}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Mốc {lvl.minXp} XP • Tối đa {lvl.maxStaff} nhân viên
                    </p>
                  </div>
                  {unlocked ? (
                    <CheckCircle2 className="h-5 w-5 text-income" />
                  ) : (
                    <Lock className="h-4 w-4 text-slate-400" />
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[11px] text-slate-400">
            Cửa hàng nội thất 3D, trang phục &amp; nhiệm vụ ngày/tuần sẽ mở khóa đầy đủ ở Phase 5.
          </p>
        </div>
      </div>
    </section>
  );
}
