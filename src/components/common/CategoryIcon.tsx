import {
  ArrowLeftRight,
  Banknote,
  Briefcase,
  Car,
  Coffee,
  Ellipsis,
  Gamepad2,
  Gift,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  PiggyBank,
  Plane,
  PlusCircle,
  Receipt,
  Repeat,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  Target,
  TrendingUp,
  Utensils,
  Wallet,
} from 'lucide-react';

export const CUSTOM_ICON_OPTIONS = [
  'piggy-bank',
  'target',
  'laptop',
  'plane',
  'home',
  'car',
  'shopping-bag',
  'utensils',
  'coffee',
  'gift',
  'heart-pulse',
  'graduation-cap',
  'gamepad-2',
  'sparkles',
] as const;

export const CUSTOM_COLOR_OPTIONS = [
  '#F59E0B',
  '#10B981',
  '#2563EB',
  '#E11D48',
  '#8B5CF6',
  '#EC4899',
  '#0EA5E9',
  '#EA580C',
] as const;

interface CategoryIconProps {
  name?: string | null;
  className?: string;
}

export function CategoryIcon({ name, className = 'h-5 w-5' }: CategoryIconProps) {
  switch (name) {
    case 'banknote':
      return <Banknote className={className} />;
    case 'landmark':
      return <Landmark className={className} />;
    case 'smartphone':
      return <Smartphone className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'gift':
      return <Gift className={className} />;
    case 'store':
      return <Store className={className} />;
    case 'trending-up':
      return <TrendingUp className={className} />;
    case 'heart-handshake':
      return <HeartHandshake className={className} />;
    case 'plus-circle':
      return <PlusCircle className={className} />;
    case 'utensils':
      return <Utensils className={className} />;
    case 'shopping-bag':
      return <ShoppingBag className={className} />;
    case 'car':
      return <Car className={className} />;
    case 'receipt':
      return <Receipt className={className} />;
    case 'gamepad-2':
      return <Gamepad2 className={className} />;
    case 'home':
      return <Home className={className} />;
    case 'graduation-cap':
      return <GraduationCap className={className} />;
    case 'heart-pulse':
      return <HeartPulse className={className} />;
    case 'ellipsis':
      return <Ellipsis className={className} />;
    case 'transfer':
      return <ArrowLeftRight className={className} />;
    case 'piggy-bank':
      return <PiggyBank className={className} />;
    case 'target':
      return <Target className={className} />;
    case 'plane':
      return <Plane className={className} />;
    case 'laptop':
      return <Laptop className={className} />;
    case 'coffee':
      return <Coffee className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'repeat':
      return <Repeat className={className} />;
    default:
      return <Wallet className={className} />;
  }
}
