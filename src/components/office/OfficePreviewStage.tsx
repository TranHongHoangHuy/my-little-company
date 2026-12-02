import { useEffect } from 'react';
import { FastForward, FileText, Landmark, ShieldCheck, SkipForward, Sparkles, UserCheck } from 'lucide-react';
import { formatVnd } from '../../domain/formatters';
import { useAppStore } from '../../store/useAppStore';

export function OfficePreviewStage() {
  const totalSummary = useAppStore((s) => s.totalSummary);
  const companyState = useAppStore((s) => s.companyState);
  const hideBalance = useAppStore((s) => s.settings.hideBalance);
  const simSpeed = useAppStore((s) => s.simSpeed);
  const setSimSpeed = useAppStore((s) => s.setSimSpeed);
  const floatingJobs = useAppStore((s) => s.floatingJobs);
  const dismissFloatingJob = useAppStore((s) => s.dismissFloatingJob);
  const skipAllJobs = useAppStore((s) => s.skipAllJobs);

  useEffect(() => {
    if (floatingJobs.length === 0) return;
    const ttl = simSpeed === '2x' ? 1800 : 3200;
    const timers = floatingJobs.map((job) =>
      window.setTimeout(() => dismissFloatingJob(job.jobId), ttl)
    );
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [floatingJobs, simSpeed, dismissFloatingJob]);

  const cashStacks = Math.min(
    8,
    Math.max(totalSummary.cashBalance > 0 ? 1 : 0, Math.ceil(totalSummary.cashBalance / 1_000_000))
  );
  const digitalActive = totalSummary.digitalBalance > 0;
  const activeRouteRooms = new Set(floatingJobs.flatMap((j) => j.route));

  return (
    <section className="relative flex flex-1 flex-col justify-between overflow-y-auto px-3 pb-4 pt-1">
      {/* Speed & Quest quick controls (right side) */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-slate-600 shadow-sm ring-1 ring-slate-200/80">
          <Sparkles className="h-3.5 w-3.5 text-amber-500" />
          <span>{companyState?.levelTitle ?? 'Small Office'}</span>
          <span className="text-slate-300">•</span>
          <span>{companyState?.maxStaff ?? 5} nhân viên</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSimSpeed(simSpeed === '1x' ? '2x' : '1x')}
            className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 transition active:scale-95"
          >
            <FastForward className="h-3.5 w-3.5 text-transfer" />
            <span>{simSpeed}</span>
          </button>
          {floatingJobs.length > 0 && (
            <button
              type="button"
              onClick={skipAllJobs}
              className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white shadow-sm transition active:scale-95"
            >
              <SkipForward className="h-3 w-3" />
              <span>Skip</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Floating Transaction Feedback */}
      {floatingJobs.length > 0 && (
        <div className="pointer-events-none my-2 flex flex-col gap-1.5">
          {floatingJobs.slice(-3).map((job) => {
            const toneClass =
              job.floatingText.tone === 'INCOME'
                ? 'bg-emerald-500 text-white'
                : job.floatingText.tone === 'EXPENSE'
                  ? 'bg-rose-500 text-white'
                  : 'bg-blue-600 text-white';
            return (
              <div
                key={job.jobId}
                className="flex items-center justify-between rounded-2xl bg-white/95 px-3 py-2 shadow-md ring-1 ring-slate-200"
              >
                <div className="text-xs font-medium text-slate-600">
                  Luồng xử lý: <span className="font-semibold text-slate-800">{job.route.join(' → ')}</span>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${toneClass}`}>
                  {job.floatingText.text}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* 4-Room Isometric Diorama Preview Grid (Phase 3 replaces with Three.js) */}
      <div className="my-auto grid grid-cols-2 gap-2.5 py-2">
        <RoomCard
          title="1. Lễ tân"
          subtitle="Reception"
          bg="bg-room-reception"
          border="ring-blue-200"
          active={activeRouteRooms.has('RECEPTION')}
          icon={<UserCheck className="h-5 w-5 text-blue-600" />}
          detail="Tiếp nhận chứng từ & điều phối hàng đợi"
        />
        <RoomCard
          title="2. Kế toán"
          subtitle="Accounting"
          bg="bg-room-accounting"
          border="ring-amber-200"
          active={activeRouteRooms.has('ACCOUNTING')}
          icon={<FileText className="h-5 w-5 text-amber-600" />}
          detail="Kiểm duyệt, đóng dấu & phân loại sổ sách"
        />
        <RoomCard
          title="3. Ngân quỹ"
          subtitle="Treasury"
          bg="bg-room-treasury"
          border="ring-orange-200"
          active={activeRouteRooms.has('TREASURY')}
          icon={<Landmark className="h-5 w-5 text-orange-600" />}
          detail={
            hideBalance
              ? 'Số dư điện tử: ****** đ'
              : `Số dư điện tử: ${formatVnd(totalSummary.digitalBalance)}`
          }
          extra={
            <div className="mt-2 flex items-center gap-1">
              {[0, 1, 2, 3, 4].map((led) => (
                <span
                  key={led}
                  className={`h-2 w-2 rounded-full ${
                    digitalActive ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                />
              ))}
              <span className="ml-1 text-[10px] font-medium text-orange-900/70">
                {digitalActive ? 'Máy chủ hoạt động' : 'Chờ nạp quỹ'}
              </span>
            </div>
          }
        />
        <RoomCard
          title="4. Kho tiền"
          subtitle="Vault"
          bg="bg-room-vault"
          border="ring-emerald-200"
          active={activeRouteRooms.has('VAULT')}
          icon={<ShieldCheck className="h-5 w-5 text-emerald-600" />}
          detail={
            hideBalance
              ? 'Tiền mặt: ****** đ'
              : `Tiền mặt: ${formatVnd(totalSummary.cashBalance)}`
          }
          extra={
            <div className="mt-2 flex h-4 items-end gap-1">
              {cashStacks === 0 ? (
                <span className="text-[10px] font-medium text-emerald-900/60">Kệ tiền đang trống</span>
              ) : (
                Array.from({ length: cashStacks }).map((_, idx) => (
                  <span
                    key={idx}
                    className="w-3 rounded-sm bg-emerald-500 ring-1 ring-emerald-700/20"
                    style={{ height: `${8 + (idx % 3) * 3}px` }}
                  />
                ))
              )}
            </div>
          }
        />
      </div>

      <p className="text-center text-[11px] text-slate-400">
        Bấm nút <span className="font-semibold text-slate-600">+</span> bên dưới để ghi nhận thu chi trong 3–5 giây
      </p>
    </section>
  );
}

interface RoomCardProps {
  title: string;
  subtitle: string;
  bg: string;
  border: string;
  active: boolean;
  icon: React.ReactNode;
  detail: string;
  extra?: React.ReactNode;
}

function RoomCard({ title, subtitle, bg, border, active, icon, detail, extra }: RoomCardProps) {
  return (
    <div
      className={`rounded-3xl ${bg} p-3.5 shadow-sm ring-1 ${border} transition-transform duration-200 ${
        active ? 'scale-[1.02] ring-2 ring-slate-900/30' : ''
      }`}
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            {subtitle}
          </p>
        </div>
        <div className="rounded-2xl bg-white/80 p-2 shadow-sm">{icon}</div>
      </div>
      <p className="mt-2 text-xs font-medium text-slate-700">{detail}</p>
      {extra}
    </div>
  );
}
