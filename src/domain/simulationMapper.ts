import { formatActiveMoney, getActiveCurrencySpec, t } from '../i18n';
import type {
  AnimationTier,
  CarryVisual,
  OfficeJobEvent,
  RoomId,
  TransactionRecord,
} from './types';

export function getAnimationTier(amount: number): AnimationTier {
  const spec = getActiveCurrencySpec();
  if (amount < spec.tierMediumThreshold) return 'SMALL';
  if (amount < spec.tierLargeThreshold) return 'MEDIUM';
  return 'LARGE';
}

export function mapTransactionToOfficeJob(
  tx: TransactionRecord,
  preferredStaffId?: string
): OfficeJobEvent {
  const tier = getAnimationTier(tx.amount);

  let carryVisual: CarryVisual = 'DIGITAL_DOC';
  if (tx.type === 'TRANSFER') {
    const involvesCash = tx.accountType === 'CASH' || tx.toAccountType === 'CASH';
    if (involvesCash) {
      carryVisual = tier === 'LARGE' ? 'SUITCASE_CASH' : 'CASH_STACK';
    }
  } else if (tx.accountType === 'CASH') {
    carryVisual = tier === 'LARGE' ? 'SUITCASE_CASH' : 'CASH_STACK';
  }

  let route: RoomId[];
  if (tx.type === 'INCOME') {
    const destRoom: RoomId = tx.accountType === 'CASH' ? 'VAULT' : 'TREASURY';
    route =
      tier === 'SMALL'
        ? ['RECEPTION', destRoom]
        : ['RECEPTION', 'ACCOUNTING', destRoom];
  } else if (tx.type === 'EXPENSE') {
    const srcRoom: RoomId = tx.accountType === 'CASH' ? 'VAULT' : 'TREASURY';
    route =
      tier === 'SMALL'
        ? [srcRoom, 'EXIT']
        : [srcRoom, 'ACCOUNTING', 'RECEPTION', 'EXIT'];
  } else {
    const srcRoom: RoomId = tx.accountType === 'CASH' ? 'VAULT' : 'TREASURY';
    const dstRoom: RoomId = tx.toAccountType === 'CASH' ? 'VAULT' : 'TREASURY';
    route = srcRoom === dstRoom ? ['ACCOUNTING', 'TREASURY'] : [srcRoom, dstRoom];
  }

  let floatingText: OfficeJobEvent['floatingText'];
  if (tx.type === 'INCOME') {
    floatingText = { text: formatActiveMoney(tx.amount, { showPlus: true }), tone: 'INCOME' };
  } else if (tx.type === 'EXPENSE') {
    floatingText = { text: formatActiveMoney(-tx.amount), tone: 'EXPENSE' };
  } else {
    floatingText = {
      text: t('sim.transferFloating', { amount: formatActiveMoney(tx.amount) }),
      tone: 'TRANSFER',
    };
  }

  return {
    jobId: `job_${crypto.randomUUID()}`,
    transactionId: tx.id,
    txType: tx.type,
    amount: tx.amount,
    tier,
    carryVisual,
    route,
    floatingText,
    ...(tx.type === 'INCOME' ? { visitorKind: 'CLIENT' as const } : {}),
    ...(preferredStaffId ? { preferredStaffId } : {}),
    createdAt: Date.now(),
  };
}
