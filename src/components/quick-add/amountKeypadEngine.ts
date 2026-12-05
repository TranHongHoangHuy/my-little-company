import { formatNumberInputDots } from '../../domain/formatters';

export const MAX_KEYPAD_VND = 999_999_999_999;

export type KeypadOperator = '+' | '-';

export interface KeypadCalcState {
  leftOperand: number | null;
  operator: KeypadOperator | null;
  currentInput: number;
  hasTypedRight: boolean;
}

export type KeypadAction =
  | { type: 'DIGIT'; digit: string }
  | { type: 'TRIPLE_ZERO' }
  | { type: 'QUICK_ADD'; amount: number }
  | { type: 'OPERATOR'; operator: KeypadOperator }
  | { type: 'EVALUATE' }
  | { type: 'BACKSPACE' }
  | { type: 'CLEAR' };

export function createInitialKeypadState(initialAmount = 0): KeypadCalcState {
  const safe = Math.max(0, Math.min(MAX_KEYPAD_VND, Math.trunc(initialAmount)));
  return {
    leftOperand: null,
    operator: null,
    currentInput: safe,
    hasTypedRight: false,
  };
}

export function hasPendingOperator(state: KeypadCalcState): boolean {
  return state.operator !== null && state.leftOperand !== null;
}

function computeBinaryResult(left: number, op: KeypadOperator, right: number): number {
  const raw = op === '+' ? left + right : left - right;
  return Math.max(0, Math.min(MAX_KEYPAD_VND, raw));
}

export function getEffectiveAmount(state: KeypadCalcState): number {
  if (state.operator === null || state.leftOperand === null) {
    return state.currentInput;
  }
  if (!state.hasTypedRight) {
    return state.leftOperand;
  }
  return computeBinaryResult(state.leftOperand, state.operator, state.currentInput);
}

export function getDisplayAmount(state: KeypadCalcState): number {
  if (state.operator !== null && state.leftOperand !== null && state.hasTypedRight) {
    return state.currentInput;
  }
  return getEffectiveAmount(state);
}

export function getExpressionPreview(state: KeypadCalcState): string | null {
  if (state.operator === null || state.leftOperand === null) {
    return null;
  }
  const opGlyph = state.operator === '+' ? '+' : '−';
  const leftStr = formatNumberInputDots(state.leftOperand);
  if (!state.hasTypedRight) {
    return `${leftStr} ${opGlyph}`;
  }
  const rightStr = formatNumberInputDots(state.currentInput);
  const resultStr = formatNumberInputDots(getEffectiveAmount(state));
  return `${leftStr} ${opGlyph} ${rightStr} = ${resultStr} đ`;
}

export function applyKeypadAction(
  state: KeypadCalcState,
  action: KeypadAction
): KeypadCalcState {
  switch (action.type) {
    case 'CLEAR':
      return createInitialKeypadState(0);

    case 'BACKSPACE': {
      if (state.operator !== null && state.leftOperand !== null && !state.hasTypedRight) {
        return {
          leftOperand: null,
          operator: null,
          currentInput: state.leftOperand,
          hasTypedRight: false,
        };
      }
      const nextInput = Math.floor(state.currentInput / 10);
      return {
        ...state,
        currentInput: nextInput,
        hasTypedRight: state.operator !== null ? nextInput > 0 : false,
      };
    }

    case 'DIGIT': {
      if (!/^\d$/.test(action.digit)) return state;
      const next = Number(`${state.currentInput}${action.digit}`);
      if (!Number.isSafeInteger(next) || next > MAX_KEYPAD_VND) {
        return state;
      }
      return {
        ...state,
        currentInput: next,
        hasTypedRight: state.operator !== null ? true : false,
      };
    }

    case 'TRIPLE_ZERO': {
      if (state.currentInput === 0) return state;
      const next = state.currentInput * 1000;
      if (!Number.isSafeInteger(next) || next > MAX_KEYPAD_VND) {
        return state;
      }
      return {
        ...state,
        currentInput: next,
        hasTypedRight: state.operator !== null ? true : false,
      };
    }

    case 'QUICK_ADD': {
      const addVal = Math.max(0, Math.trunc(action.amount));
      const base =
        state.operator !== null && !state.hasTypedRight ? 0 : state.currentInput;
      const next = base + addVal;
      if (!Number.isSafeInteger(next) || next > MAX_KEYPAD_VND) {
        return state;
      }
      return {
        ...state,
        currentInput: next,
        hasTypedRight: state.operator !== null ? true : false,
      };
    }

    case 'OPERATOR': {
      if (state.operator !== null && state.leftOperand !== null && state.hasTypedRight) {
        const intermediate = computeBinaryResult(
          state.leftOperand,
          state.operator,
          state.currentInput
        );
        return {
          leftOperand: intermediate,
          operator: action.operator,
          currentInput: 0,
          hasTypedRight: false,
        };
      }
      const left =
        state.operator !== null && state.leftOperand !== null
          ? state.leftOperand
          : state.currentInput;
      return {
        leftOperand: left,
        operator: action.operator,
        currentInput: 0,
        hasTypedRight: false,
      };
    }

    case 'EVALUATE': {
      if (state.operator === null || state.leftOperand === null) {
        return state;
      }
      const result = state.hasTypedRight
        ? computeBinaryResult(state.leftOperand, state.operator, state.currentInput)
        : state.leftOperand;
      return createInitialKeypadState(result);
    }
  }
}
