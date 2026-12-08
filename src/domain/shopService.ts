import type { ISqliteDriver } from '../db/types';
import { t, type TranslationKey } from '../i18n';
import type { CompanyProgressionService } from './companyProgressionService';
import type { CompanyState, OfficeModifiers, ShopCatalogItem, ShopItemView } from './types';

export const SHOP_CATALOG: readonly ShopCatalogItem[] = [
  {
    id: 'item_plant_bonsai',
    name: 'Cây Bonsai Tài Lộc',
    description: 'Đặt trên quầy Lễ tân tạo cảm giác tươi mát.',
    category: 'DECOR',
    cost: 40,
    requiredLevel: 1,
    speedBonus: 0,
    staffBonus: 0,
  },
  {
    id: 'item_rug_pastel',
    name: 'Thảm Sảnh Trung Tâm',
    description: 'Trải thảm hành lang trung tâm nối liền 4 phòng.',
    category: 'DECOR',
    cost: 60,
    requiredLevel: 1,
    speedBonus: 0,
    staffBonus: 0,
  },
  {
    id: 'item_wall_art',
    name: 'Bộ Tranh Tối Giản',
    description: 'Treo tranh nghệ thuật tại tường phòng Kế toán & Ngân quỹ.',
    category: 'DECOR',
    cost: 80,
    requiredLevel: 1,
    speedBonus: 0,
    staffBonus: 0,
  },
  {
    id: 'item_desk_lamp',
    name: 'Đèn Bàn LED Ấm Áp',
    description: 'Tăng +6% tốc độ duyệt hồ sơ cho nhân viên.',
    category: 'UPGRADE',
    cost: 90,
    requiredLevel: 2,
    speedBonus: 0.06,
    staffBonus: 0,
  },
  {
    id: 'item_ergonomic_chair',
    name: 'Ghế Công Thái Học',
    description: 'Tăng +8% tốc độ làm việc thoải mái suốt ngày dài.',
    category: 'UPGRADE',
    cost: 120,
    requiredLevel: 2,
    speedBonus: 0.08,
    staffBonus: 0,
  },
  {
    id: 'item_seasonal_tet',
    name: 'Mai Vàng & Đèn Lồng',
    description: 'Trang trí rực rỡ không khí lễ hội trước cửa chính.',
    category: 'DECOR',
    cost: 150,
    requiredLevel: 2,
    speedBonus: 0,
    staffBonus: 0,
  },
  {
    id: 'item_hire_specialist',
    name: 'Tuyển Chuyên Viên Mới',
    description: 'Bổ sung thêm 1 nhân viên Chibi xử lý giao dịch song song.',
    category: 'STAFF',
    cost: 180,
    requiredLevel: 2,
    speedBonus: 0,
    staffBonus: 1,
  },
  {
    id: 'item_coffee_machine',
    name: 'Máy Pha Cà Phê Espresso',
    description: 'Đặt tại sảnh nghỉ, tăng +8% tốc độ di chuyển nhân sự.',
    category: 'UPGRADE',
    cost: 160,
    requiredLevel: 3,
    speedBonus: 0.08,
    staffBonus: 0,
  },
  {
    id: 'item_uniform_exec',
    name: 'Đồng Phục Vest Chibi',
    description: 'Trang phục vest xanh thanh lịch cho toàn bộ nhân viên.',
    category: 'UNIFORM',
    cost: 170,
    requiredLevel: 3,
    speedBonus: 0,
    staffBonus: 0,
  },
  {
    id: 'item_vending_machine',
    name: 'Máy Bán Nước Tự Động',
    description: 'Tiện ích giải khát tăng +4% nhịp vận hành văn phòng.',
    category: 'DECOR',
    cost: 200,
    requiredLevel: 3,
    speedBonus: 0.04,
    staffBonus: 0,
  },
  {
    id: 'item_gold_safe',
    name: 'Két Sắt Hoàng Gia',
    description: 'Nâng cấp két sắt mạ vàng tại Kho tiền, tăng +8% tốc độ.',
    category: 'UPGRADE',
    cost: 260,
    requiredLevel: 4,
    speedBonus: 0.08,
    staffBonus: 0,
  },
  {
    id: 'item_server_turbo',
    name: 'Máy Chủ Quang Học Turbo',
    description: 'Dải đèn turbo tại phòng Ngân quỹ, tăng +10% tốc độ.',
    category: 'UPGRADE',
    cost: 320,
    requiredLevel: 5,
    speedBonus: 0.1,
    staffBonus: 0,
  },
  {
    id: 'item_mid_autumn',
    name: 'Đèn Lồng & Mâm Cỗ Trung Thu',
    description: 'Góc rước đèn sao & mâm bánh nướng ấm cúng tại hành lang.',
    category: 'DECOR',
    cost: 140,
    requiredLevel: 2,
    speedBonus: 0,
    staffBonus: 0,
  },
  {
    id: 'item_vip_accessories',
    name: 'Bộ Phụ Kiện Nhân Viên VIP',
    description: 'Mở khóa Kính mát, Nơ cổ & Vương miện vàng khi chạm vào nhân viên 3D.',
    category: 'UNIFORM',
    cost: 150,
    requiredLevel: 2,
    speedBonus: 0,
    staffBonus: 0,
  },
  {
    id: 'item_christmas_tree',
    name: 'Cây Thông Giáng Sinh Phát Sáng',
    description: 'Cây thông phủ châu vàng & đèn nhấp nháy ấm áp, tăng +4% tốc độ.',
    category: 'DECOR',
    cost: 190,
    requiredLevel: 2,
    speedBonus: 0.04,
    staffBonus: 0,
  },
  {
    id: 'item_ceo_desk',
    name: 'Bàn Điều Hành Giám Đốc',
    description: 'Góc bàn gỗ gụ mạ vàng & quả địa cầu uy nghi tại sảnh Đông, tăng +8% tốc độ.',
    category: 'UPGRADE',
    cost: 220,
    requiredLevel: 3,
    speedBonus: 0.08,
    staffBonus: 0,
  },
  {
    id: 'item_vip_red_carpet',
    name: 'Thảm Đỏ Danh Dự Cổng Chào',
    description: 'Thảm nhung đỏ viền vàng hoàng gia từ cổng chào dẫn vào sảnh chính, tăng +4% tốc độ.',
    category: 'DECOR',
    cost: 280,
    requiredLevel: 5,
    speedBonus: 0.04,
    staffBonus: 0,
  },
  {
    id: 'item_koi_pond',
    name: 'Hồ Cá Koi Phong Thủy Mini',
    description: 'Tiểu cảnh hồ đá gỗ bách cùng đàn cá Koi bơi lượn sinh động, tăng +6% tốc độ.',
    category: 'DECOR',
    cost: 380,
    requiredLevel: 6,
    speedBonus: 0.06,
    staffBonus: 0,
  },
  {
    id: 'item_entrepreneur_trophy',
    name: 'Cúp Vàng Đế Chế Tài Chính',
    description: 'Bệ đá cẩm thạch đen nâng cúp vàng đôi cánh danh giá, tăng +8% tốc độ.',
    category: 'UPGRADE',
    cost: 450,
    requiredLevel: 6,
    speedBonus: 0.08,
    staffBonus: 0,
  },
  {
    id: 'item_cyber_neon_treasury',
    name: 'Dải Đèn Neon Ngân Quỹ Tương Lai',
    description: 'Hệ thống đèn Neon Cyan & Magenta rực rỡ tại phòng Ngân quỹ, tăng +10% tốc độ.',
    category: 'UPGRADE',
    cost: 520,
    requiredLevel: 7,
    speedBonus: 0.1,
    staffBonus: 0,
  },
];

interface UnlockedRow {
  item_id: string;
  equipped: number;
}

export function computeOfficeModifiersFromItems(
  baseMaxStaff: number,
  items: Pick<ShopItemView, 'id' | 'equipped' | 'staffBonus' | 'speedBonus'>[]
): OfficeModifiers {
  const equippedItemIds: string[] = [];
  let extraStaff = 0;
  let speedSum = 0;

  for (const item of items) {
    if (item.equipped) {
      equippedItemIds.push(item.id);
      extraStaff += item.staffBonus;
      speedSum += item.speedBonus;
    }
  }

  return {
    equippedItemIds,
    effectiveMaxStaff: Math.min(10, baseMaxStaff + extraStaff),
    equipmentSpeedFactor: 1 + Math.min(0.55, speedSum),
  };
}

export class ShopService {
  constructor(
    private driver: ISqliteDriver,
    private progression: CompanyProgressionService
  ) {}

  async listItems(preloadedCompany?: CompanyState): Promise<ShopItemView[]> {
    const [company, unlockedRows] = await Promise.all([
      preloadedCompany ? Promise.resolve(preloadedCompany) : this.progression.getState(),
      this.driver.query<UnlockedRow>('SELECT item_id, equipped FROM unlocked_items'),
    ]);

    const unlockedMap = new Map(unlockedRows.map((r) => [r.item_id, Number(r.equipped) === 1]));

    return SHOP_CATALOG.map((item) => {
      const owned = unlockedMap.has(item.id);
      return {
        ...item,
        name: t(`shop.${item.id}.name` as TranslationKey),
        description: t(`shop.${item.id}.desc` as TranslationKey),
        owned,
        equipped: unlockedMap.get(item.id) ?? false,
        unlockedByLevel: company.level >= item.requiredLevel,
      };
    });
  }

  async purchaseItem(itemId: string): Promise<ShopItemView> {
    const catalogItem = SHOP_CATALOG.find((i) => i.id === itemId);
    if (!catalogItem) {
      throw new Error('Không tìm thấy vật phẩm trong cửa hàng');
    }

    const company = await this.progression.getState();
    if (company.level < catalogItem.requiredLevel) {
      throw new Error(`Cần đạt Công ty Cấp ${catalogItem.requiredLevel} để mở khóa`);
    }

    const existing = await this.driver.query<UnlockedRow>(
      'SELECT item_id, equipped FROM unlocked_items WHERE item_id = ?',
      [itemId]
    );
    if (existing.length > 0) {
      throw new Error('Bạn đã sở hữu vật phẩm này rồi');
    }

    await this.driver.transaction(async () => {
      await this.progression.spendCoins(catalogItem.cost);
      await this.driver.run(
        'INSERT INTO unlocked_items (item_id, unlocked_at, equipped) VALUES (?, ?, 1)',
        [itemId, new Date().toISOString()]
      );
    });

    return {
      ...catalogItem,
      name: t(`shop.${catalogItem.id}.name` as TranslationKey),
      description: t(`shop.${catalogItem.id}.desc` as TranslationKey),
      owned: true,
      equipped: true,
      unlockedByLevel: true,
    };
  }

  async toggleEquip(itemId: string, equipped: boolean): Promise<void> {
    const res = await this.driver.run(
      'UPDATE unlocked_items SET equipped = ? WHERE item_id = ?',
      [equipped ? 1 : 0, itemId]
    );
    if (res.changes === 0) {
      throw new Error('Bạn chưa sở hữu vật phẩm này');
    }
  }

  async getOfficeModifiers(baseMaxStaff: number): Promise<OfficeModifiers> {
    const rows = await this.driver.query<UnlockedRow>(
      'SELECT item_id, equipped FROM unlocked_items WHERE equipped = 1'
    );
    const equippedItemIds = rows.map((r) => r.item_id);
    const equippedSet = new Set(equippedItemIds);

    let extraStaff = 0;
    let speedSum = 0;
    for (const item of SHOP_CATALOG) {
      if (equippedSet.has(item.id)) {
        extraStaff += item.staffBonus;
        speedSum += item.speedBonus;
      }
    }

    return {
      equippedItemIds,
      effectiveMaxStaff: Math.min(10, baseMaxStaff + extraStaff),
      equipmentSpeedFactor: 1 + Math.min(0.55, speedSum),
    };
  }
}
