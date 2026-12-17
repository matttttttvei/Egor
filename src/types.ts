export type TabId = 'catalog' | 'prize' | 'wallet' | 'menu' | 'profile';

export type MarketplacePlatform = 'wildberries' | 'ozon' | 'boutique' | 'custom';

export interface ProductSpec {
  label: string;
  value: string;
}

export interface ProductItem {
  id: string;
  sku: string;
  platform: MarketplacePlatform;
  title: string;
  brand: string;
  price: number;
  oldPrice?: number;
  images: string[];
  description: string;
  specs: ProductSpec[];
  sourceUrl: string;
  addedAt: number;
  isFallback?: boolean;
  customVisualType?: 'lace-maid';
}

export interface Transaction {
  id: string;
  type: 'topup' | 'purchase' | 'prize' | 'withdraw' | 'game' | 'promo';
  title: string;
  subtitle: string;
  amount: number;
  createdAt: number;
}

export interface DailyPrizeState {
  currentDay: number; // 1..7
  lastClaimAt: number | null; // timestamp ms
}

export interface AppSettings {
  snowEnabled: boolean;
  soundEnabled: boolean;
  compactCards: boolean;
}

export interface UserProfile {
  nickname: string;
  userId: string;
  activePromo: string | null;
  activeDiscountPct: number;
  usedPromos: string[];
  egorWardrobeCount: number;
}

export interface EgorBoutiqueItem {
  id: string;
  sku: string;
  title: string;
  category: string;
  price: number;
  image?: string;
  customVisualType?: 'lace-maid';
  sizes: string[];
  description: string;
  specs: ProductSpec[];
  roflNote: string;
}

export interface ToastItem {
  id: string;
  title: string;
  detail?: string;
  tone?: 'neutral' | 'pink' | 'warn';
}
