// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StaffStatView } from '../../domain/types';
import { useAppStore } from '../../store/useAppStore';
import { StaffProfilePopover } from '../office3d/StaffProfilePopover';

const SAMPLE_STAFF: StaffStatView = {
  staffId: 'staff_tuan',
  name: 'Tuấn',
  department: 'VAULT',
  roleTitle: 'Thủ quỹ Kho tiền',
  quote: 'Tiền mặt vào két an toàn, từng xấp gọn gàng!',
  handledCount: 6,
  handledVolume: 428000,
  defaultAccessory: 'none',
  customAccessory: null,
  effectiveAccessory: 'none',
};

describe('v2.3 Compact StaffProfilePopover', () => {
  beforeEach(async () => {
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    cleanup();
    await useAppStore.getState().closeAppDb();
  });

  it('renders name, emoji-only mood, merged role/KPI meta, and removes slogan quote', () => {
    const { rerender } = render(
      <StaffProfilePopover
        staff={SAMPLE_STAFF}
        mood="ENERGETIC"
        hideBalance={false}
        vipUnlocked={false}
        hasAiKey={true}
        onAskStaff={vi.fn()}
        onOpenAiSettings={vi.fn()}
        onSelectAccessory={vi.fn().mockResolvedValue(undefined)}
        onOpenShop={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText('Tuấn')).toBeInTheDocument();
    expect(screen.getByTestId('staff-mood-emoji')).toHaveTextContent(/^🔥$/);
    expect(screen.getByText('Kho Tiền mặt')).toBeInTheDocument();

    const meta = screen.getByTestId('staff-compact-meta');
    expect(meta).toHaveTextContent('Thủ quỹ Kho tiền');
    expect(meta).toHaveTextContent('6 đơn');
    expect(meta).toHaveTextContent('428.000');

    expect(screen.queryByText(/Tiền mặt vào két an toàn/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('staff-setup-ai-btn')).not.toBeInTheDocument();

    rerender(
      <StaffProfilePopover
        staff={SAMPLE_STAFF}
        mood="SLACKING"
        hideBalance={false}
        vipUnlocked={false}
        hasAiKey={true}
        onAskStaff={vi.fn()}
        onOpenAiSettings={vi.fn()}
        onSelectAccessory={vi.fn().mockResolvedValue(undefined)}
        onOpenShop={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId('staff-mood-emoji')).toHaveTextContent(/^🥱$/);
  });

  it('hides accessories by default, toggles compact 1-row drawer, and selects accessory', () => {
    const onSelectAccessory = vi.fn().mockResolvedValue(undefined);
    const onOpenShop = vi.fn();

    render(
      <StaffProfilePopover
        staff={SAMPLE_STAFF}
        mood="NORMAL"
        hideBalance={false}
        vipUnlocked={false}
        hasAiKey={true}
        onAskStaff={vi.fn()}
        onOpenAiSettings={vi.fn()}
        onSelectAccessory={onSelectAccessory}
        onOpenShop={onOpenShop}
        onClose={vi.fn()}
      />
    );

    expect(screen.queryByTestId('staff-accessory-drawer')).not.toBeInTheDocument();
    const toggle = screen.getByTestId('staff-accessory-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('staff-accessory-drawer')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Tai nghe'));
    expect(onSelectAccessory).toHaveBeenCalledWith('staff_tuan', 'headset');

    fireEvent.click(screen.getByText('Kính VIP'));
    expect(onOpenShop).toHaveBeenCalledTimes(1);

    fireEvent.click(toggle);
    expect(screen.queryByTestId('staff-accessory-drawer')).not.toBeInTheDocument();
  });

  it('submits questions via input or quick chips and shows compact AI setup pill when key missing', () => {
    const onAskStaff = vi.fn();
    const onOpenAiSettings = vi.fn();

    render(
      <StaffProfilePopover
        staff={SAMPLE_STAFF}
        mood="CHEERFUL"
        hideBalance={false}
        vipUnlocked={true}
        hasAiKey={false}
        onAskStaff={onAskStaff}
        onOpenAiSettings={onOpenAiSettings}
        onSelectAccessory={vi.fn().mockResolvedValue(undefined)}
        onOpenShop={vi.fn()}
        onClose={vi.fn()}
      />
    );

    const setupBtn = screen.getByTestId('staff-setup-ai-btn');
    fireEvent.click(setupBtn);
    expect(onOpenAiSettings).toHaveBeenCalledTimes(1);

    const input = screen.getByTestId('staff-ask-input');
    fireEvent.change(input, { target: { value: 'mua trà sữa 35k ghi sổ' } });
    fireEvent.click(screen.getByTestId('staff-ask-send'));
    expect(onAskStaff).toHaveBeenCalledWith('mua trà sữa 35k ghi sổ');

    fireEvent.click(screen.getByText('Hôm nay tiêu bao nhiêu?'));
    expect(onAskStaff).toHaveBeenCalledWith('Hôm nay tiêu bao nhiêu?');
  });
});
