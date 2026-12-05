import { useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Download,
  FileSpreadsheet,
  KeyRound,
  Pencil,
  Plus,
  RotateCcw,
  Shield,
  Upload,
  X,
} from 'lucide-react';
import { formatVnd, getTodayIsoDate } from '../../domain/formatters';
import type { AccountType, AccountWithBalance } from '../../domain/types';
import { useAppStore } from '../../store/useAppStore';
import { exportTextFile } from '../../utils/fileExport';
import { CategoryIcon } from '../common/CategoryIcon';
import { RecurringManagerCard } from '../recurring/RecurringBannerAndModal';
import { CategoryManagerCard } from './CategoryManagerCard';

type PinModalMode = 'SETUP' | 'CHANGE' | 'DISABLE' | null;

export function SettingsScreen() {
  const allAccounts = useAppStore((s) => s.allAccounts);
  const settings = useAppStore((s) => s.settings);
  const pinEnabled = useAppStore((s) => s.pinEnabled);
  const setBooleanSetting = useAppStore((s) => s.setBooleanSetting);
  const createWallet = useAppStore((s) => s.createWallet);
  const updateWallet = useAppStore((s) => s.updateWallet);
  const toggleArchiveWallet = useAppStore((s) => s.toggleArchiveWallet);
  const exportBackupJson = useAppStore((s) => s.exportBackupJson);
  const restoreBackupJson = useAppStore((s) => s.restoreBackupJson);
  const exportTransactionsCsv = useAppStore((s) => s.exportTransactionsCsv);
  const setupPin = useAppStore((s) => s.setupPin);
  const changePin = useAppStore((s) => s.changePin);
  const disablePin = useAppStore((s) => s.disablePin);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  // Add / Edit Wallet state
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('EWALLET');
  const [initialBalanceText, setInitialBalanceText] = useState('0');
  const [editingWallet, setEditingWallet] = useState<AccountWithBalance | null>(null);
  const [editWalletName, setEditWalletName] = useState('');
  const [editWalletInitial, setEditWalletInitial] = useState('0');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Backup & Restore state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingRestoreJson, setPendingRestoreJson] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    text: string;
    tone: 'ok' | 'err';
  } | null>(null);

  // PIN Modal state
  const [pinMode, setPinMode] = useState<PinModalMode>(null);
  const [pinOld, setPinOld] = useState('');
  const [pinNew, setPinNew] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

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

  const openEditWallet = (acc: AccountWithBalance) => {
    setEditingWallet(acc);
    setEditWalletName(acc.name);
    setEditWalletInitial(String(acc.initialBalance));
    setErrorMsg(null);
  };

  const handleUpdateWallet = async () => {
    if (!editingWallet) return;
    const parsed = Number(editWalletInitial.replace(/[^\d-]/g, '') || '0');
    try {
      await updateWallet(editingWallet.id, {
        name: editWalletName,
        initialBalance: Number.isSafeInteger(parsed) ? parsed : 0,
      });
      setEditingWallet(null);
      setStatusMessage({ text: 'Đã cập nhật thông tin ví thành công.', tone: 'ok' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể cập nhật ví');
    }
  };

  const handleExportJson = async () => {
    try {
      const json = await exportBackupJson();
      const today = getTodayIsoDate();
      await exportTextFile(
        `MyLittleCompany-Backup-${today}.json`,
        json,
        'application/json;charset=utf-8'
      );
      setStatusMessage({ text: 'Đã tạo tệp sao lưu JSON thành công!', tone: 'ok' });
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Không thể xuất tệp sao lưu',
        tone: 'err',
      });
    }
  };

  const handleExportCsv = async () => {
    try {
      const csv = await exportTransactionsCsv();
      const today = getTodayIsoDate();
      await exportTextFile(
        `MyLittleCompany-SoThuChi-${today}.csv`,
        csv,
        'text/csv;charset=utf-8'
      );
      setStatusMessage({ text: 'Đã xuất bảng tính CSV chuẩn Excel Tiếng Việt!', tone: 'ok' });
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Không thể xuất CSV',
        tone: 'err',
      });
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    setPendingRestoreJson(text);
  };

  const confirmRestore = async () => {
    if (!pendingRestoreJson) return;
    try {
      const res = await restoreBackupJson(pendingRestoreJson);
      setPendingRestoreJson(null);
      setStatusMessage({
        text: `Đã khôi phục ${res.accountCount} ví và ${res.transactionCount} giao dịch!`,
        tone: 'ok',
      });
    } catch (err) {
      setPendingRestoreJson(null);
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Tệp sao lưu không hợp lệ',
        tone: 'err',
      });
    }
  };

  const openPinModal = (mode: PinModalMode) => {
    setPinMode(mode);
    setPinOld('');
    setPinNew('');
    setPinConfirm('');
    setPinError(null);
  };

  const handlePinSubmit = async () => {
    setPinError(null);
    try {
      if (pinMode === 'SETUP') {
        if (pinNew !== pinConfirm) {
          setPinError('Mã PIN nhập lại không khớp');
          return;
        }
        await setupPin(pinNew);
        setStatusMessage({ text: 'Đã bật khóa ứng dụng bằng mã PIN.', tone: 'ok' });
      } else if (pinMode === 'CHANGE') {
        if (pinNew !== pinConfirm) {
          setPinError('Mã PIN mới nhập lại không khớp');
          return;
        }
        await changePin(pinOld, pinNew);
        setStatusMessage({ text: 'Đã đổi mã PIN thành công.', tone: 'ok' });
      } else if (pinMode === 'DISABLE') {
        await disablePin(pinOld);
        setStatusMessage({ text: 'Đã tắt khóa mã PIN.', tone: 'ok' });
      }
      setPinMode(null);
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Thao tác mã PIN thất bại');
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
        <h2 className="text-sm font-bold text-slate-800">Cài đặt &amp; Bảo mật</h2>
      </div>

      {statusMessage && (
        <div
          className={`mb-2 rounded-2xl px-3 py-2 text-xs font-semibold ring-1 ${
            statusMessage.tone === 'ok'
              ? 'bg-emerald-50 text-income ring-emerald-200'
              : 'bg-rose-50 text-expense ring-rose-200'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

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
                    {(acc.allocatedGoalAmount ?? 0) > 0 && (
                      <p className="text-[10px] font-medium text-amber-700">
                        Khả dụng:{' '}
                        {settings.hideBalance
                          ? '****** đ'
                          : formatVnd(acc.availableBalance ?? acc.balance)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditWallet(acc)}
                    aria-label="Sửa ví"
                    className="rounded-xl bg-white p-2 text-slate-500 ring-1 ring-slate-200 active:scale-95"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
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
              </div>
            ))}
          </div>
        </div>

        <RecurringManagerCard />

        <CategoryManagerCard />

        {/* Backup & CSV Export */}
        <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
          <h3 className="mb-2.5 text-sm font-bold text-slate-900">Sao lưu &amp; Xuất dữ liệu</h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleExportJson()}
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white active:scale-95"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Sao lưu JSON</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-slate-100 py-2.5 text-xs font-bold text-slate-800 ring-1 ring-slate-200 active:scale-95"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Khôi phục JSON</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="col-span-2 flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-50 py-2.5 text-xs font-bold text-income ring-1 ring-emerald-200 active:scale-95"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Xuất bảng tính CSV (Excel Tiếng Việt)</span>
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleSelectRestoreFile(e)}
            className="hidden"
          />
        </div>

        {/* PIN Security */}
        <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-transfer" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">Bảo mật Mã PIN</h3>
                <p className="text-[11px] text-slate-500">
                  {pinEnabled ? 'Đang bật khóa ứng dụng' : 'Chưa thiết lập mã PIN'}
                </p>
              </div>
            </div>

            {pinEnabled ? (
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => openPinModal('CHANGE')}
                  className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 ring-1 ring-slate-200"
                >
                  Đổi PIN
                </button>
                <button
                  type="button"
                  onClick={() => openPinModal('DISABLE')}
                  className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-bold text-expense ring-1 ring-rose-200"
                >
                  Tắt
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openPinModal('SETUP')}
                className="inline-flex items-center gap-1 rounded-xl bg-transfer px-3 py-1.5 text-xs font-bold text-white"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Bật mã PIN</span>
              </button>
            )}
          </div>
        </div>

        {/* Experience Switches */}
        <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
          <h3 className="mb-2.5 text-sm font-bold text-slate-900">Âm thanh &amp; Trải nghiệm</h3>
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
              label="Nhạc nền văn phòng Lofi (BGM)"
              checked={settings.bgmEnabled}
              onToggle={(val) => void setBooleanSetting('bgm_enabled', val)}
            />
            <ToggleRow
              label="Chế độ tiết kiệm pin (24 FPS)"
              checked={settings.batterySaver}
              onToggle={(val) => void setBooleanSetting('battery_saver', val)}
            />
          </div>
        </div>

        <p className="pt-1 text-center text-[11px] font-medium text-slate-400">
          My Little Company v1.5.0 • Hoạt động 100% Offline
        </p>
      </div>

      {/* Edit Wallet Modal */}
      {editingWallet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Đóng"
            onClick={() => setEditingWallet(null)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">Chỉnh sửa ví</h4>
              <button type="button" onClick={() => setEditingWallet(null)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5">
              <div>
                <label className="text-[11px] font-semibold text-slate-500">Tên ví</label>
                <input
                  type="text"
                  value={editWalletName}
                  onChange={(e) => setEditWalletName(e.target.value)}
                  className="mt-1 w-full rounded-2xl bg-slate-50 px-3 py-2 text-xs font-semibold ring-1 ring-slate-200"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-500">
                  Số dư ban đầu (VNĐ)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={editWalletInitial}
                  onChange={(e) => setEditWalletInitial(e.target.value.replace(/[^\d-]/g, ''))}
                  className="mt-1 w-full rounded-2xl bg-slate-50 px-3 py-2 text-xs font-semibold ring-1 ring-slate-200"
                />
              </div>
              {errorMsg && <p className="text-xs text-expense">{errorMsg}</p>}
              <button
                type="button"
                onClick={() => void handleUpdateWallet()}
                className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white"
              >
                Lưu thay đổi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Confirmation Modal */}
      {pendingRestoreJson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Hủy"
            onClick={() => setPendingRestoreJson(null)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
            <h4 className="text-sm font-bold text-slate-900">Xác nhận khôi phục sao lưu?</h4>
            <p className="mt-2 text-xs text-slate-600">
              Toàn bộ sổ thu chi và tiến trình công ty hiện tại sẽ được thay thế bằng dữ liệu trong
              tệp sao lưu. Mã PIN khóa máy hiện tại vẫn được giữ nguyên.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setPendingRestoreJson(null)}
                className="flex-1 rounded-2xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={() => void confirmRestore()}
                className="flex-1 rounded-2xl bg-expense py-2.5 text-xs font-bold text-white"
              >
                Ghi đè &amp; Khôi phục
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PIN Setup / Change / Disable Modal */}
      {pinMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Đóng"
            onClick={() => setPinMode(null)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {pinMode === 'SETUP'
                  ? 'Thiết lập Mã PIN (4–6 số)'
                  : pinMode === 'CHANGE'
                    ? 'Đổi Mã PIN'
                    : 'Tắt khóa Mã PIN'}
              </h4>
              <button type="button" onClick={() => setPinMode(null)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>

            <div className="mt-3 space-y-2.5">
              {(pinMode === 'CHANGE' || pinMode === 'DISABLE') && (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinOld}
                  onChange={(e) => setPinOld(e.target.value.replace(/\D/g, ''))}
                  placeholder="Mã PIN hiện tại"
                  className="w-full rounded-2xl bg-slate-50 px-3 py-2.5 text-sm font-bold tracking-widest ring-1 ring-slate-200"
                />
              )}

              {(pinMode === 'SETUP' || pinMode === 'CHANGE') && (
                <>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinNew}
                    onChange={(e) => setPinNew(e.target.value.replace(/\D/g, ''))}
                    placeholder="Mã PIN mới (4–6 chữ số)"
                    className="w-full rounded-2xl bg-slate-50 px-3 py-2.5 text-sm font-bold tracking-widest ring-1 ring-slate-200"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinConfirm}
                    onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))}
                    placeholder="Nhập lại mã PIN mới"
                    className="w-full rounded-2xl bg-slate-50 px-3 py-2.5 text-sm font-bold tracking-widest ring-1 ring-slate-200"
                  />
                </>
              )}

              {pinError && <p className="text-xs font-medium text-expense">{pinError}</p>}

              <button
                type="button"
                onClick={() => void handlePinSubmit()}
                className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white"
              >
                Xác nhận
              </button>
            </div>
          </div>
        </div>
      )}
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
          checked ? 'justify-end bg-income' : 'justify-start bg-slate-300'
        }`}
      >
        <span className="h-4 w-4 rounded-full bg-white shadow-sm" />
      </span>
    </button>
  );
}
