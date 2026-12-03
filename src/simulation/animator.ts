export type AnimState =
  | 'IDLE'
  | 'WALK'
  | 'CARRY_WALK'
  | 'SIT'
  | 'WORK'
  | 'STAMP'
  | 'PICK_UP'
  | 'DEPOSIT'
  | 'WITHDRAW'
  | 'CELEBRATE'
  | 'REST';

export interface CharacterPose {
  rootY: number;
  bodyTiltX: number;
  bodyTiltZ: number;
  headPitch: number;
  headYaw: number;
  leftArmX: number;
  leftArmZ: number;
  rightArmX: number;
  rightArmZ: number;
  leftLegX: number;
  rightLegX: number;
}

export function sampleCharacterPose(
  state: AnimState,
  timeSec: number,
  carryStacks = 0
): CharacterPose {
  const t = timeSec;
  switch (state) {
    case 'IDLE':
      return {
        rootY: Math.sin(t * 2.2) * 0.015,
        bodyTiltX: 0,
        bodyTiltZ: 0,
        headPitch: Math.sin(t * 1.4) * 0.04,
        headYaw: Math.sin(t * 0.85) * 0.14,
        leftArmX: Math.sin(t * 1.6) * 0.05,
        leftArmZ: 0.14,
        rightArmX: -Math.sin(t * 1.6) * 0.05,
        rightArmZ: -0.14,
        leftLegX: 0,
        rightLegX: 0,
      };

    case 'WALK': {
      const stride = Math.sin(t * 10.5);
      return {
        rootY: Math.abs(Math.sin(t * 10.5)) * 0.055,
        bodyTiltX: 0.08,
        bodyTiltZ: stride * 0.04,
        headPitch: 0.04,
        headYaw: 0,
        leftArmX: -stride * 0.65,
        leftArmZ: 0.14,
        rightArmX: stride * 0.65,
        rightArmZ: -0.14,
        leftLegX: stride * 0.72,
        rightLegX: -stride * 0.72,
      };
    }

    case 'CARRY_WALK': {
      const stride = Math.sin(t * 9.5);
      const loadLean = Math.min(0.14, carryStacks * 0.018);
      return {
        rootY: Math.abs(Math.sin(t * 9.5)) * 0.045,
        bodyTiltX: -0.04 - loadLean,
        bodyTiltZ: stride * 0.03,
        headPitch: -0.04,
        headYaw: 0,
        leftArmX: -1.18,
        leftArmZ: -0.22,
        rightArmX: -1.18,
        rightArmZ: 0.22,
        leftLegX: stride * 0.65,
        rightLegX: -stride * 0.65,
      };
    }

    case 'SIT':
      return {
        rootY: -0.15,
        bodyTiltX: 0.04,
        bodyTiltZ: 0,
        headPitch: 0.08,
        headYaw: Math.sin(t * 0.9) * 0.1,
        leftArmX: -0.65,
        leftArmZ: 0.12,
        rightArmX: -0.65,
        rightArmZ: -0.12,
        leftLegX: -1.32,
        rightLegX: -1.32,
      };

    case 'WORK': {
      const typeL = Math.sin(t * 14) * 0.16;
      const typeR = Math.cos(t * 14) * 0.16;
      return {
        rootY: -0.15,
        bodyTiltX: 0.1,
        bodyTiltZ: 0,
        headPitch: 0.14 + Math.sin(t * 2.5) * 0.04,
        headYaw: Math.sin(t * 1.1) * 0.06,
        leftArmX: -0.94 + typeL,
        leftArmZ: -0.15,
        rightArmX: -0.94 + typeR,
        rightArmZ: 0.15,
        leftLegX: -1.32,
        rightLegX: -1.32,
      };
    }

    case 'STAMP': {
      const press = Math.max(0, Math.sin(t * 7.5));
      return {
        rootY: -0.015 * press,
        bodyTiltX: 0.14 + 0.06 * press,
        bodyTiltZ: 0,
        headPitch: 0.22,
        headYaw: Math.sin(t * 2.0) * 0.08,
        leftArmX: -0.85,
        leftArmZ: -0.14,
        rightArmX: -1.05 + 0.38 * press,
        rightArmZ: 0.12,
        leftLegX: 0.04,
        rightLegX: -0.04,
      };
    }

    case 'PICK_UP': {
      const reach = 0.5 + 0.5 * Math.sin(t * 6.5);
      return {
        rootY: -0.05 * reach,
        bodyTiltX: 0.28 * reach,
        bodyTiltZ: 0,
        headPitch: 0.16,
        headYaw: 0,
        leftArmX: -0.7 - 0.55 * reach,
        leftArmZ: -0.16,
        rightArmX: -0.7 - 0.55 * reach,
        rightArmZ: 0.16,
        leftLegX: 0.1,
        rightLegX: -0.1,
      };
    }

    case 'DEPOSIT': {
      const push = 0.5 + 0.5 * Math.sin(t * 7.0);
      return {
        rootY: 0.02 * push,
        bodyTiltX: 0.16 * push,
        bodyTiltZ: 0,
        headPitch: -0.04,
        headYaw: 0,
        leftArmX: -1.25 - 0.35 * push,
        leftArmZ: -0.18,
        rightArmX: -1.25 - 0.35 * push,
        rightArmZ: 0.18,
        leftLegX: 0,
        rightLegX: 0,
      };
    }

    case 'WITHDRAW': {
      const pull = 0.5 + 0.5 * Math.sin(t * 7.0);
      return {
        rootY: 0.01,
        bodyTiltX: -0.08 * pull,
        bodyTiltZ: 0,
        headPitch: 0.05,
        headYaw: 0,
        leftArmX: -1.45 + 0.4 * pull,
        leftArmZ: -0.18,
        rightArmX: -1.45 + 0.4 * pull,
        rightArmZ: 0.18,
        leftLegX: -0.08,
        rightLegX: 0.08,
      };
    }

    case 'CELEBRATE': {
      const jump = Math.abs(Math.sin(t * 7.5));
      return {
        rootY: jump * 0.24,
        bodyTiltX: -0.08,
        bodyTiltZ: Math.sin(t * 5) * 0.08,
        headPitch: -0.14,
        headYaw: Math.sin(t * 4) * 0.18,
        leftArmX: -2.55 + Math.sin(t * 12) * 0.22,
        leftArmZ: 0.35,
        rightArmX: -2.55 + Math.cos(t * 12) * 0.22,
        rightArmZ: -0.35,
        leftLegX: jump * 0.35,
        rightLegX: -jump * 0.25,
      };
    }

    case 'REST': {
      const sip = Math.sin(t * 2.4);
      return {
        rootY: Math.sin(t * 2.0) * 0.015,
        bodyTiltX: -0.03,
        bodyTiltZ: Math.sin(t * 1.2) * 0.03,
        headPitch: -0.06,
        headYaw: Math.sin(t * 1.3) * 0.22,
        leftArmX: 0.05,
        leftArmZ: 0.18,
        rightArmX: -0.95 - sip * 0.28,
        rightArmZ: -0.18,
        leftLegX: 0,
        rightLegX: 0,
      };
    }
  }
}
