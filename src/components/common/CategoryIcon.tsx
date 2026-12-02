import {
  ArrowLeftRight,
  Banknote,
  Briefcase,
  Car,
  Ellipsis,
  Gamepad2,
  Gift,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  Home,
  Landmark,
  PlusCircle,
  Receipt,
  ShoppingBag,
  Smartphone,
  Store,
  TrendingUp,
  Utensils,
  Wallet,
} from 'lucide-react';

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
    default:
      return <Wallet className={className} />;
  }
}
