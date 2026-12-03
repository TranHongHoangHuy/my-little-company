import { useState } from 'react';
import { Award, CheckCircle2, Download, X } from 'lucide-react';
import { formatVnd } from '../../domain/formatters';
import type { CeoGrade, CeoReportCard } from '../../domain/types';
import { exportTextFile } from '../../utils/fileExport';

interface CeoReportCardModalProps {
  card: CeoReportCard;
  companyTitle: string;
  hideBalance: boolean;
  onClose: () => void;
}

const GRADE_HEADER_CLASS: Record<CeoGrade, string> = {
  S: 'from-amber-400 via-orange-500 to-emerald-600',
  A: 'from-emerald-500 via-teal-500 to-blue-600',
  B: 'from-blue-500 to-indigo-600',
  C: 'from-amber-500 to-orange-600',
};

export function CeoReportCardModal({
  card,
  companyTitle,
  hideBalance,
  onClose,
}: CeoReportCardModalProps) {
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [year, month] = card.monthKey.split('-');

  const handleExportSummary = async () => {
    const lines = [
      `MY LITTLE COMPANY — THIỆP TỔNG KẾT CEO THÁNG ${Number(month)}/${year}`,
      `Quy mô: ${companyTitle}`,
      `Xếp hạng điều hành: HẠNG ${card.grade} (${card.score}/100 điểm)`,
      `Nhận định: ${card.headline}`,
      '',
      `- Tổng Thu nhập: ${hideBalance ? '****** đ' : formatVnd(card.totalIncome)}`,
      `- Tổng Chi tiêu: ${hideBalance ? '****** đ' : formatVnd(card.totalExpense)}`,
      `- Tiết kiệm ròng: ${hideBalance ? '****** đ' : formatVnd(card.netSavings)} (${card.savingsRatePct}%)`,
      `- Ngân sách đạt chuẩn: ${card.budgetsWithinLimit}/${card.budgetsTotal}`,
      `- Nhịp ghi sổ: ${card.txCount} giao dịch / ${card.activeDaysCount} ngày hoạt động`,
      `- Tổng tích lũy Hũ tiết kiệm: ${hideBalance ? '****** đ' : formatVnd(card.totalSavedInGoals)} (${card.completedGoalsCount}/${card.activeGoalsCount} hoàn thành)`,
      '',
      'Điểm nổi bật:',
      ...card.highlights.map((h) => `* ${h}`),
    ];
    try {
      await exportTextFile(
        `MyLittleCompany-CEO-${card.monthKey}.txt`,
        lines.join('\r\n'),
        'text/plain;charset=utf-8'
      );
      setExportStatus('Đã xuất Thiệp Tổng Kết CEO thành công!');
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Không thể xuất thiệp tổng kết');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Đóng Thiệp CEO"
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px]"
      />
      <div className="relative z-10 w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-2xl">
        {/* Graded Header */}
        <div className={`bg-gradient-to-br ${GRADE_HEADER_CLASS[card.grade]} p-4 text-white`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/85">
                Báo cáo HĐQT • Tháng {Number(month)}/{year}
              </p>
              <h4 className="mt-0.5 text-base font-bold">{companyTitle}</h4>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="rounded-full bg-white/20 p-1.5 text-white active:scale-95"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex items-center gap-3">
            <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-white/20 ring-2 ring-white/40 backdrop-blur-sm">
              <span className="text-[10px] font-bold uppercase text-white/80">HẠNG</span>
              <span className="text-3xl font-extrabold leading-none">{card.grade}</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white/90">{card.score}/100 điểm</p>
              <p className="mt-0.5 text-xs font-medium leading-snug text-white">
                {card.headline}
              </p>
            </div>
          </div>
        </div>

        {/* 4 Key Metrics */}
        <div className="space-y-3 p-4">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-slate-50 p-2.5 ring-1 ring-slate-200/70">
              <p className="text-[10px] font-semibold text-slate-400">Tiết kiệm ròng</p>
              <p
                className={`mt-0.5 truncate text-xs font-bold ${
                  card.netSavings >= 0 ? 'text-income' : 'text-expense'
                }`}
              >
                {hideBalance ? '****** đ' : formatVnd(card.netSavings)}
              </p>
              <p className="text-[10px] font-medium text-slate-500">
                Tỷ lệ: {card.savingsRatePct}%
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 p-2.5 ring-1 ring-slate-200/70">
              <p className="text-[10px] font-semibold text-slate-400">Kỷ luật ngân sách</p>
              <p className="mt-0.5 text-xs font-bold text-slate-900">
                {card.budgetsTotal === 0
                  ? 'Chưa đặt'
                  : `${card.budgetsWithinLimit}/${card.budgetsTotal} đạt chuẩn`}
              </p>
              <p className="text-[10px] font-medium text-slate-500">
                {card.activeDaysCount} ngày • {card.txCount} GD
              </p>
            </div>

            <div className="col-span-2 flex items-center justify-between rounded-2xl bg-amber-50/80 px-3 py-2 ring-1 ring-amber-200/80">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-amber-600" />
                <div>
                  <p className="text-[10px] font-semibold text-amber-800">Tích lũy Hũ Tiết Kiệm</p>
                  <p className="text-xs font-bold text-slate-900">
                    {hideBalance ? '****** đ' : formatVnd(card.totalSavedInGoals)}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-200">
                {card.completedGoalsCount}/{card.activeGoalsCount} hoàn thành
              </span>
            </div>
          </div>

          <div className="space-y-1.5 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
            <p className="text-[11px] font-bold text-slate-700">Điểm nhấn tháng này</p>
            {card.highlights.map((line, idx) => (
              <div key={idx} className="flex items-start gap-1.5 text-xs text-slate-600">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-income" />
                <span>{line}</span>
              </div>
            ))}
          </div>

          {exportStatus && (
            <p className="rounded-xl bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-income">
              {exportStatus}
            </p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleExportSummary()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white active:scale-95"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Xuất Thiệp Tổng Kết (.txt)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 active:scale-95"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
