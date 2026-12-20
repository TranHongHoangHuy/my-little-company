import type { ISqliteDriver } from '../db/types';
import { t, type TranslationKey } from '../i18n';
import { STAFF_ROSTER, type DepartmentId } from '../simulation/officeWorld';
import { resolveLevelFromXp } from './companyProgressionService';
import type { OfficeJobEvent, StaffAccessory, StaffStatView } from './types';

export const VIP_STAFF_ACCESSORIES: readonly StaffAccessory[] = [
  'sunglasses',
  'bowtie',
  'crown',
];

export const ALL_STAFF_ACCESSORIES: readonly StaffAccessory[] = [
  'none',
  'headset',
  'hairclip',
  'sunglasses',
  'bowtie',
  'crown',
];

interface StaffCareerMeta {
  roleTitle: string;
  quote: string;
}

export const STAFF_CAREER_META: Readonly<Record<string, StaffCareerMeta>> = {
  staff_minh: {
    roleTitle: 'Trưởng quầy Lễ tân',
    quote: 'Chứng từ vừa gõ cửa là mình phân loại ngay!',
  },
  staff_lan: {
    roleTitle: 'Kế toán Tổng hợp',
    quote: 'Thu chi rõ ràng từng đồng, cuối tháng nhẹ tênh.',
  },
  staff_hung: {
    roleTitle: 'Kiểm soát Viên',
    quote: 'Đóng dấu chuẩn chỉnh, không sót một hóa đơn nào!',
  },
  staff_mai: {
    roleTitle: 'Chuyên viên Ngân quỹ',
    quote: 'Giao dịch ngân hàng & ví điện tử chạy mượt như bay.',
  },
  staff_tuan: {
    roleTitle: 'Thủ quỹ Kho tiền',
    quote: 'Tiền mặt vào két an toàn, từng xấp gọn gàng!',
  },
  staff_linh: {
    roleTitle: 'Điều phối Hồ sơ',
    quote: 'Hỗ trợ quầy lễ tân không để chứng từ ùn ứ.',
  },
  staff_nam: {
    roleTitle: 'Kế toán Chi phí',
    quote: 'Theo dõi sát ngân sách để cả công ty luôn an toàn.',
  },
  staff_thao: {
    roleTitle: 'Kỹ sư Dòng tiền Số',
    quote: 'Đồng bộ sao kê trực tuyến trong chớp mắt!',
  },
  staff_duc: {
    roleTitle: 'Trưởng ca Kho bạc',
    quote: 'Hũ mục tiêu đầy lên mỗi ngày là động lực lớn nhất.',
  },
  staff_trang: {
    roleTitle: 'Trợ lý Sảnh Đón',
    quote: 'Luôn mỉm cười chào đón mọi dòng tiền mới về công ty!',
  },
};

interface StaffStatRow {
  staff_id: string;
  handled_count: number;
  handled_volume: number;
  custom_accessory: string | null;
  custom_name?: string | null;
  custom_archetype?: string | null;
}

function parseAccessory(raw: string | null | undefined): StaffAccessory | null {
  if (!raw) return null;
  if ((ALL_STAFF_ACCESSORIES as readonly string[]).includes(raw)) {
    return raw as StaffAccessory;
  }
  return null;
}

export class StaffStatsService {
  constructor(private driver: ISqliteDriver) {}

  async listStaffStats(): Promise<StaffStatView[]> {
    const rows = await this.driver.query<StaffStatRow>(
      'SELECT staff_id, handled_count, handled_volume, custom_accessory, custom_name, custom_archetype FROM staff_stats'
    );
    const rowMap = new Map(rows.map((r) => [r.staff_id, r]));

    return STAFF_ROSTER.map((profile) => {
      const row = rowMap.get(profile.id);
      const hasMeta = Boolean(STAFF_CAREER_META[profile.id]);
      const roleTitle = hasMeta
        ? t(`staff.${profile.id}.role` as TranslationKey)
        : t('staff.default.role');
      const quote = hasMeta
        ? t(`staff.${profile.id}.quote` as TranslationKey)
        : t('staff.default.quote');
      const defaultAccessory: StaffAccessory = profile.accessory ?? 'none';
      const customAccessory = parseAccessory(row?.custom_accessory);
      const customName = row?.custom_name?.trim() || null;
      const customArchetype = row?.custom_archetype?.trim() || null;

      return {
        staffId: profile.id,
        name: customName ?? profile.name,
        customName,
        customArchetype,
        department: profile.department,
        roleTitle,
        quote,
        handledCount: Number(row?.handled_count ?? 0),
        handledVolume: Number(row?.handled_volume ?? 0),
        defaultAccessory,
        customAccessory,
        effectiveAccessory: customAccessory ?? defaultAccessory,
      };
    });
  }

  async updateStaffProfile(
    staffId: string,
    patch: { customName?: string | null; customArchetype?: string | null }
  ): Promise<StaffStatView> {
    if (!STAFF_ROSTER.some((s) => s.id === staffId)) {
      throw new Error(`Không tìm thấy nhân viên: ${staffId}`);
    }
    const cleanName =
      patch.customName === undefined
        ? undefined
        : patch.customName?.trim().slice(0, 20) || null;
    const cleanArch =
      patch.customArchetype === undefined
        ? undefined
        : patch.customArchetype?.trim() || null;

    const existing = await this.driver.query<StaffStatRow>(
      'SELECT staff_id, handled_count, handled_volume, custom_accessory, custom_name, custom_archetype FROM staff_stats WHERE staff_id = ?',
      [staffId]
    );
    const nextName = cleanName === undefined ? existing[0]?.custom_name ?? null : cleanName;
    const nextArch = cleanArch === undefined ? existing[0]?.custom_archetype ?? null : cleanArch;

    await this.driver.run(
      `INSERT INTO staff_stats (staff_id, handled_count, handled_volume, custom_accessory, custom_name, custom_archetype)
       VALUES (?, 0, 0, NULL, ?, ?)
       ON CONFLICT(staff_id) DO UPDATE SET
         custom_name = excluded.custom_name,
         custom_archetype = excluded.custom_archetype`,
      [staffId, nextName, nextArch]
    );

    const all = await this.listStaffStats();
    const updated = all.find((s) => s.staffId === staffId);
    if (!updated) throw new Error('Không thể đọc lại hồ sơ nhân viên');
    return updated;
  }

  async recordHandledTransaction(staffId: string, amount: number): Promise<void> {
    if (!STAFF_ROSTER.some((s) => s.id === staffId)) {
      throw new Error(`Không tìm thấy nhân viên: ${staffId}`);
    }
    const safeAmount = Math.max(0, Math.round(amount));
    await this.driver.run(
      `INSERT INTO staff_stats (staff_id, handled_count, handled_volume, custom_accessory)
       VALUES (?, 1, ?, NULL)
       ON CONFLICT(staff_id) DO UPDATE SET
         handled_count = staff_stats.handled_count + 1,
         handled_volume = staff_stats.handled_volume + excluded.handled_volume`,
      [staffId, safeAmount]
    );
  }

  async recordForOfficeJob(job: OfficeJobEvent): Promise<string> {
    if (job.preferredStaffId && STAFF_ROSTER.some((s) => s.id === job.preferredStaffId)) {
      await this.recordHandledTransaction(job.preferredStaffId, job.amount);
      return job.preferredStaffId;
    }

    const [companyRows, staffShopRows, statRows] = await Promise.all([
      this.driver.query<{ xp: number }>('SELECT xp FROM company_state WHERE id = 1'),
      this.driver.query<{ item_id: string }>(
        "SELECT item_id FROM unlocked_items WHERE item_id = 'item_hire_specialist' AND equipped = 1"
      ),
      this.driver.query<{ staff_id: string; handled_count: number }>(
        'SELECT staff_id, handled_count FROM staff_stats'
      ),
    ]);

    const levelInfo = resolveLevelFromXp(Number(companyRows[0]?.xp ?? 0));
    const bonusStaff = staffShopRows.length > 0 ? 1 : 0;
    const activeCount = Math.max(
      1,
      Math.min(STAFF_ROSTER.length, levelInfo.maxStaff + bonusStaff)
    );
    const activeRoster = STAFF_ROSTER.slice(0, activeCount);

    const route = job.route.length > 0 ? job.route : ['RECEPTION', 'TREASURY'];
    const preferredDepts: DepartmentId[] = [];
    if (job.txType === 'TRANSFER') {
      preferredDepts.push('TREASURY', 'VAULT', 'ACCOUNTING');
    } else if (route.includes('VAULT')) {
      preferredDepts.push('VAULT', 'RECEPTION', 'ACCOUNTING');
    } else if (route.includes('TREASURY')) {
      preferredDepts.push('TREASURY', 'ACCOUNTING', 'RECEPTION');
    } else {
      preferredDepts.push('RECEPTION', 'ACCOUNTING');
    }

    const handledMap = new Map(statRows.map((r) => [r.staff_id, Number(r.handled_count ?? 0)]));
    let candidates = activeRoster.filter((s) => s.department === preferredDepts[0]);
    if (candidates.length === 0) {
      candidates = [...activeRoster];
    }

    // Balance within the primary department; for balanced growth every 3rd tx can tap partner room
    let chosen = candidates[0];
    let minCount = handledMap.get(chosen.id) ?? 0;
    for (const c of candidates) {
      const cnt = handledMap.get(c.id) ?? 0;
      if (cnt < minCount) {
        minCount = cnt;
        chosen = c;
      }
    }

    await this.recordHandledTransaction(chosen.id, job.amount);
    return chosen.id;
  }

  async setCustomAccessory(
    staffId: string,
    accessory: StaffAccessory | null
  ): Promise<StaffStatView> {
    if (!STAFF_ROSTER.some((s) => s.id === staffId)) {
      throw new Error(`Không tìm thấy nhân viên: ${staffId}`);
    }

    if (accessory !== null && !(ALL_STAFF_ACCESSORIES as readonly string[]).includes(accessory)) {
      throw new Error('Phụ kiện không hợp lệ');
    }

    if (accessory !== null && (VIP_STAFF_ACCESSORIES as readonly string[]).includes(accessory)) {
      const vipRows = await this.driver.query<{ item_id: string }>(
        "SELECT item_id FROM unlocked_items WHERE item_id = 'item_vip_accessories'"
      );
      if (vipRows.length === 0) {
        throw new Error(
          'Cần mua "Bộ Phụ Kiện Nhân Viên VIP" trong Cửa hàng 3D để mở khóa phụ kiện này'
        );
      }
    }

    await this.driver.run(
      `INSERT INTO staff_stats (staff_id, handled_count, handled_volume, custom_accessory)
       VALUES (?, 0, 0, ?)
       ON CONFLICT(staff_id) DO UPDATE SET
         custom_accessory = excluded.custom_accessory`,
      [staffId, accessory]
    );

    const all = await this.listStaffStats();
    const updated = all.find((s) => s.staffId === staffId);
    if (!updated) {
      throw new Error('Không thể đọc lại hồ sơ nhân viên');
    }
    return updated;
  }
}
