import { useState } from 'react';
import { Archive, ArrowLeft, Plus, RotateCcw } from 'lucide-react';
import { formatVnd } from '../../domain/formatters';
import type { AccountType } from '../../domain/types';
import { useAppStore } from '../../store/useAppStore';
import { CategoryIcon } from '../common/CategoryIcon';

export function SettingsScreen() {
  const allAccounts = useAppStore((s) => s.allAccounts);
  const settings = useAppStore((s) => s.settings);
  const setBooleanSetting = useAppStore((s) => s.setBooleanSetting);
  const createWallet = useAppStore((s) => s.createWallet);
  const toggleArchiveWallet = useAppStore((s) => s.toggleArchiveWallet);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('EWALLET');
  const [initialBalanceText, setInitialBalanceText] = useState('0');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCreateWallet = async () => {
    setErrorMsg(null);
    const parsed = Number(initialBalanceText.replace(/\D/g, '') || '0');
    try {
      await createWallet({ name, type, initialBalance: parsed });
      setName('');
      setInitialBalanceText('0');
      setShowAddForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể thêm ví');
    }
  };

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
        <h2 className="text-sm font-bold text-slate-800">Cài đặt &amp; Tài khoản</h2>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto pb-4">
        {/* Wallet Management */}
        <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Quản lý Ví / Nguồn tiền</h3>
            <button
              type="button"
              onClick={() => setShowAddForm(!showAddForm)}
              className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm ví</span>
            </button>
          </div>

          {showAddForm && (
            <div className="mb-3 space-y-2 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tên ví (VD: Ví MoMo, Thẻ Techcombank)"
                className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-transfer"
              />
              <div className="flex gap-1.5">
                {(['CASH', 'BANK', 'EWALLET'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={`flex-1 rounded-xl py-1.5 text-[11px] font-semibold ${
                      type === t
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200'
                    }`}
                  >
                    {t === 'CASH' ? 'Tiền mặt' : t === 'BANK' ? 'Ngân hàng' : 'Ví điện tử'}
                  </button>
                ))}
              </div>
              <input
                type="text"
                inputMode="numeric"
                value={initialBalanceText}
                onChange={(e) => setInitialBalanceText(e.target.value.replace(/\D/g, ''))}
                placeholder="Số dư ban đầu (VNĐ)"
                className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900 ring-1 ring-slate-200"
              />
              {errorMsg && <p className="text-[11px] font-medium text-expense">{errorMsg}</p>}
              <button
                type="button"
                onClick={() => void handleCreateWallet()}
                className="w-full rounded-xl bg-transfer py-2 text-xs font-bold text-white"
              >
                Tạo ví mới
              </button>
            </div>
          )}

          <div className="space-y-2">
            {allAccounts.map((acc) => (
              <div
                key={acc.id}
                className={`flex items-center justify-between rounded-2xl p-2.5 ring-1 ${
                  acc.isArchived
                    ? 'bg-slate-100 opacity-60 ring-slate-200'
                    : 'bg-slate-50 ring-slate-200/80'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: acc.color }}
                  >
                    <CategoryIcon name={acc.icon} className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-slate-900">{acc.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {settings.hideBalance ? '****** đ' : formatVnd(acc.balance)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void toggleArchiveWallet(acc.id, !acc.isArchived)}
                  aria-label={acc.isArchived ? 'Khôi phục ví' : 'Lưu trữ ví'}
                  className="rounded-xl bg-white p-2 text-slate-500 ring-1 ring-slate-200 active:scale-95"
                >
                  {acc.isArchived ? (
                    <RotateCcw className="h-3.5 w-3.5" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Experience Switches */}
        <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
          <h3 className="mb-2.5 text-sm font-bold text-slate-900">Tùy chỉnh trải nghiệm</h3>
          <div className="space-y-2">
            <ToggleRow
              label="Ẩn số dư mặc định"
              checked={settings.hideBalance}
              onToggle={(val) => void setBooleanSetting('hide_balance', val)}
            />
            <ToggleRow
              label="Âm thanh hiệu ứng (SFX)"
              checked={settings.sfxEnabled}
              onToggle={(val) => void setBooleanSetting('sfx_enabled', val)}
            />
            <ToggleRow
              label="Nhạc nền văn phòng (BGM)"
              checked={settings.bgmEnabled}
              onToggle={(val) => void setBooleanSetting('bgm_enabled', val)}
            />
            <ToggleRow
              label="Chế độ tiết kiệm pin"
              checked={settings.batterySaver}
              onToggle={(val) => void setBooleanSetting('battery_saver', val)}
            />
          </div>
          <p className="mt-3 text-[11px] text-slate-400">
            Sao lưu JSON, xuất báo cáo CSV Tiếng Việt &amp; khóa mã PIN sẽ bổ sung ở Phase 6.
          </p>
        </div>
      </div>
    </section>
  );
}

function ToggleRow({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onToggle(!checked)}
      className="flex w-full items-center justify-between rounded-2xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70"
    >
      <span className="text-xs font-semibold text-slate-800">{label}</span>
      <span
        className={`flex h-5 w-9 items-center rounded-full p-0.5 transition ${
          checked ? 'bg-income justify-end' : 'bg-slate-300 justify-start'
        }`}
      >
        <span className="h-4 w-4 rounded-full bg-white shadow-sm" />
      </span>
    </button>
  );
}
