import React, { useCallback, useEffect, useState } from 'react';
import { CatalogTab } from './components/CatalogTab';
import { EgorBoutiqueModal } from './components/EgorBoutiqueModal';
import {
  IconGift,
  IconGrid,
  IconMenuHub,
  IconUser,
  IconWallet,
} from './components/Icons';
import { JerboaGameModal } from './components/JerboaGameModal';
import { MenuTab } from './components/MenuTab';
import { PrizeTab } from './components/PrizeTab';
import { ProductDetailSheet } from './components/ProductDetailSheet';
import { ProfileTab } from './components/ProfileTab';
import { SnowCanvas } from './components/SnowCanvas';
import { WalletTab } from './components/WalletTab';
import {
  INITIAL_CATALOG_ITEMS,
  INITIAL_TRANSACTIONS,
  LEGACY_IMAGE_URL_MAP,
  PROMO_CODES,
  SEED_COVER_MAP,
} from './data/initialData';
import {
  AppSettings,
  DailyPrizeState,
  EgorBoutiqueItem,
  ProductItem,
  TabId,
  ToastItem,
  Transaction,
  UserProfile,
} from './types';
import { playCoinPing, playSuccessChime, playUiClick } from './utils/audio';
import { prefetchCustomModels } from './utils/modelAssetLoader';

const STORAGE_KEYS = {
  catalog: 'archive_mp_catalog_v1',
  balance: 'archive_mp_balance_v1',
  tx: 'archive_mp_tx_v1',
  prize: 'archive_mp_prize_v1',
  settings: 'archive_mp_settings_v1',
  profile: 'archive_mp_profile_v1',
  jerboaRecord: 'archive_mp_jerboa_record_v1',
};

const TAB_ORDER: TabId[] = ['catalog', 'prize', 'wallet', 'menu', 'profile'];

const DEFAULT_SETTINGS: AppSettings = {
  snowEnabled: true,
  soundEnabled: true,
  compactCards: false,
};

const DEFAULT_PROFILE: UserProfile = {
  nickname: 'Егор Кишиченко',
  userId: 'ID-8841-MSK',
  activePromo: null,
  activeDiscountPct: 0,
  usedPromos: [],
  egorWardrobeCount: 0,
};

const DEFAULT_PRIZE: DailyPrizeState = {
  currentDay: 1,
  lastClaimAt: null,
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('catalog');
  const [tabDirection, setTabDirection] = useState<'left' | 'right'>('right');

  const [catalog, setCatalog] = useState<ProductItem[]>(() => {
    const saved = readStorage(STORAGE_KEYS.catalog, INITIAL_CATALOG_ITEMS);
    return saved.map((item) => {
      if ((!item.images || item.images.length === 0) && SEED_COVER_MAP[item.id]) {
        return { ...item, images: SEED_COVER_MAP[item.id] };
      }
      if (item.images && item.images.length > 0) {
        const mapped = item.images.map((u) => LEGACY_IMAGE_URL_MAP[u] ?? u);
        if (mapped.some((u, idx) => u !== item.images[idx])) {
          return { ...item, images: mapped };
        }
      }
      return item;
    });
  });
  const [balance, setBalance] = useState<number>(() =>
    readStorage(STORAGE_KEYS.balance, 26200)
  );
  const [transactions, setTransactions] = useState<Transaction[]>(() =>
    readStorage(STORAGE_KEYS.tx, INITIAL_TRANSACTIONS)
  );
  const [prizeState, setPrizeState] = useState<DailyPrizeState>(() =>
    readStorage(STORAGE_KEYS.prize, DEFAULT_PRIZE)
  );
  const [settings, setSettings] = useState<AppSettings>(() =>
    readStorage(STORAGE_KEYS.settings, DEFAULT_SETTINGS)
  );
  const [profile, setProfile] = useState<UserProfile>(() =>
    readStorage(STORAGE_KEYS.profile, DEFAULT_PROFILE)
  );
  const [jerboaHighScore, setJerboaHighScore] = useState<number>(() =>
    readStorage(STORAGE_KEYS.jerboaRecord, 140)
  );

  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(null);
  const [jerboaOpen, setJerboaOpen] = useState(false);
  const [boutiqueOpen, setBoutiqueOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      prefetchCustomModels();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.catalog, JSON.stringify(catalog));
    } catch { /* ignore quota */ }
  }, [catalog]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.balance, JSON.stringify(balance));
    } catch { /* ignore */ }
  }, [balance]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.tx, JSON.stringify(transactions));
    } catch { /* ignore */ }
  }, [transactions]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.prize, JSON.stringify(prizeState));
    } catch { /* ignore */ }
  }, [prizeState]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch { /* ignore */ }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
    } catch { /* ignore */ }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.jerboaRecord, JSON.stringify(jerboaHighScore));
    } catch { /* ignore */ }
  }, [jerboaHighScore]);

  const showToast = useCallback((title: string, detail?: string, tone: ToastItem['tone'] = 'neutral') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, title, detail, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const triggerClick = useCallback(() => {
    playUiClick(settings.soundEnabled);
  }, [settings.soundEnabled]);

  const switchTab = useCallback(
    (nextTab: TabId) => {
      if (nextTab === activeTab) return;
      triggerClick();
      const prevIdx = TAB_ORDER.indexOf(activeTab);
      const nextIdx = TAB_ORDER.indexOf(nextTab);
      setTabDirection(nextIdx > prevIdx ? 'right' : 'left');
      setActiveTab(nextTab);
    },
    [activeTab, triggerClick]
  );

  const pushTransaction = useCallback(
    (tx: Omit<Transaction, 'id' | 'createdAt'>) => {
      setTransactions((prev) => [
        {
          ...tx,
          id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: Date.now(),
        },
        ...prev,
      ]);
    },
    []
  );

  // Catalog actions
  const handleAddProduct = (item: ProductItem, statusNote: string) => {
    setCatalog((prev) => [item, ...prev]);
    playSuccessChime(settings.soundEnabled);
    showToast('Товар добавлен в каталог', statusNote);
  };

  const handleUpdateProduct = (updated: ProductItem) => {
    setCatalog((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setSelectedProduct(updated);
    showToast('Карточка обновлена', updated.title);
  };

  const handleDeleteProduct = (id: string) => {
    setCatalog((prev) => prev.filter((p) => p.id !== id));
    setSelectedProduct(null);
    showToast('Позиция удалена из каталога');
  };

  const handleBuyProduct = (product: ProductItem) => {
    const finalPrice =
      profile.activeDiscountPct > 0
        ? Math.max(1, Math.round(product.price * (1 - profile.activeDiscountPct / 100)))
        : product.price;

    if (balance < finalPrice) {
      showToast('Недостаточно средств', 'Пополните баланс в Кошельке или Профиле', 'warn');
      return;
    }

    setBalance((b) => b - finalPrice);
    pushTransaction({
      type: 'purchase',
      title: product.title,
      subtitle: `${product.brand} · арт. ${product.sku}`,
      amount: -finalPrice,
    });
    playSuccessChime(settings.soundEnabled);
    setSelectedProduct(null);
    showToast('Покупка оформлена', `Списано ${finalPrice.toLocaleString('ru-RU')} ₽`);
  };

  // Daily Prize actions
  const handleClaimPrize = (day: number, reward: number) => {
    setBalance((b) => b + reward);
    setPrizeState({
      currentDay: day >= 7 ? 1 : day + 1,
      lastClaimAt: Date.now(),
    });
    pushTransaction({
      type: 'prize',
      title: `Ежедневный приз · День ${day}`,
      subtitle: 'Бонус за посещение',
      amount: reward,
    });
    playSuccessChime(settings.soundEnabled);
    showToast(`+${reward.toLocaleString('ru-RU')} ₽ на баланс`, `Награда за день ${day} получена`);
  };

  const handleFastForwardCooldown = () => {
    setPrizeState((prev) => ({ ...prev, lastClaimAt: null }));
    showToast('Таймер ускорен', 'Следующая награда снова доступна');
  };

  // Wallet & Profile actions
  const handleTopUp = (amount: number, method: string) => {
    setBalance((b) => b + amount);
    pushTransaction({
      type: 'topup',
      title: 'Пополнение кошелька',
      subtitle: method,
      amount,
    });
    playSuccessChime(settings.soundEnabled);
    showToast(`+${amount.toLocaleString('ru-RU')} ₽`, method);
  };

  const handleWithdrawAttempt = (amount: number, target: string) => {
    if (balance < amount) {
      showToast('Недостаточно средств на балансе', 'Сначала заработайте в 3D-тушканчике', 'warn');
      return;
    }
    setBalance((b) => b - amount);
    pushTransaction({
      type: 'withdraw',
      title: 'Вывод средств',
      subtitle: target,
      amount: -amount,
    });
    playSuccessChime(settings.soundEnabled);
    showToast(`Переведено ${amount.toLocaleString('ru-RU')} ₽`, target);
  };

  const handleApplyPromo = (code: string): { ok: boolean; message: string } => {
    if (profile.usedPromos.includes(code)) {
      return { ok: false, message: `Промокод ${code} уже был активирован ранее.` };
    }
    const promo = PROMO_CODES[code];
    if (!promo) {
      return {
        ok: false,
        message: 'Такого промокода нет. Попробуйте EGOR, TUSHKAN, MAID или PINK.',
      };
    }

    setBalance((b) => b + promo.bonus);
    setProfile((prev) => ({
      ...prev,
      activePromo: code,
      activeDiscountPct: Math.max(prev.activeDiscountPct, promo.discountPct),
      usedPromos: [...prev.usedPromos, code],
    }));
    pushTransaction({
      type: 'promo',
      title: `Промокод ${code}`,
      subtitle: promo.label,
      amount: promo.bonus,
    });
    playSuccessChime(settings.soundEnabled);
    showToast(`Промокод ${code} активирован`, promo.label);
    return { ok: true, message: promo.label };
  };

  // Jerboa 3D callbacks
  const handleJerboaRunFinished = useCallback(
    (distance: number, coinsCollected: number) => {
      if (distance > jerboaHighScore) {
        setJerboaHighScore(distance);
      }
      const rewardRub = coinsCollected * 50;
      if (rewardRub > 0) {
        setBalance((b) => b + rewardRub);
        pushTransaction({
          type: 'game',
          title: 'Тушканчик-Гонки 3D',
          subtitle: `Забег ${distance} м · собрано монет: ${coinsCollected}`,
          amount: rewardRub,
        });
        showToast(`Тушканчик принёс +${rewardRub} ₽`, `Дистанция: ${distance} м`);
      }
    },
    [jerboaHighScore, pushTransaction, showToast]
  );

  // Egor Boutique callbacks
  const handleAddBoutiqueToCatalog = (item: EgorBoutiqueItem, size: string) => {
    const newProduct: ProductItem = {
      id: `boutique-${item.id}-${Date.now()}`,
      sku: item.sku,
      platform: 'boutique',
      title: `${item.title} (${size})`,
      brand: 'Бутик Егора',
      price: item.price,
      images: item.image ? [item.image] : [],
      customVisualType: item.customVisualType,
      description: `${item.description} Примечание бутика: ${item.roflNote}`,
      specs: [{ label: 'Размер для Егора', value: size }, ...item.specs],
      sourceUrl: '',
      addedAt: Date.now(),
    };
    setCatalog((prev) => [newProduct, ...prev]);
    playSuccessChime(settings.soundEnabled);
    showToast('Добавлено в каталог', `${item.title} · ${size}`, 'pink');
  };

  const handleBuyForEgor = (item: EgorBoutiqueItem, size: string) => {
    if (balance < item.price) {
      showToast(
        'Егор остался без обновки',
        `Не хватает ${(item.price - balance).toLocaleString('ru-RU')} ₽`,
        'warn'
      );
      return;
    }

    setBalance((b) => b - item.price);
    setProfile((prev) => ({
      ...prev,
      egorWardrobeCount: prev.egorWardrobeCount + 1,
    }));
    pushTransaction({
      type: 'purchase',
      title: `Для Егора: ${item.title}`,
      subtitle: `Размер ${size} · ${item.roflNote}`,
      amount: -item.price,
    });
    playSuccessChime(settings.soundEnabled);
    showToast(
      `Егор получил: ${item.title}`,
      `Размер ${size} отправлен в личный гардероб`,
      'pink'
    );
  };

  const handleClearCatalog = () => {
    setCatalog([]);
    showToast('Каталог очищен');
  };

  const handleResetAll = () => {
    setCatalog(INITIAL_CATALOG_ITEMS);
    setBalance(26200);
    setTransactions(INITIAL_TRANSACTIONS);
    setPrizeState(DEFAULT_PRIZE);
    setSettings(DEFAULT_SETTINGS);
    setProfile(DEFAULT_PROFILE);
    setJerboaHighScore(140);
    showToast('Профиль сброшен', 'Восстановлены стартовые данные');
  };

  const navItems: { id: TabId; label: string }[] = [
    { id: 'catalog', label: 'Каталог' },
    { id: 'prize', label: 'Приз' },
    { id: 'wallet', label: 'Кошелёк' },
    { id: 'menu', label: 'Меню' },
    { id: 'profile', label: 'Профиль' },
  ];

  const renderNavIcon = (id: TabId, isCenter: boolean) => {
    const cls = isCenter ? 'w-6 h-6' : 'w-5 h-5';
    switch (id) {
      case 'catalog':
        return <IconGrid className={cls} />;
      case 'prize':
        return <IconGift className={cls} />;
      case 'wallet':
        return <IconWallet className={cls} />;
      case 'menu':
        return <IconMenuHub className={cls} />;
      case 'profile':
        return <IconUser className={cls} />;
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F5F5F7] relative overflow-x-hidden">
      {/* 60 FPS Snowfall Background */}
      <SnowCanvas enabled={settings.snowEnabled} />

      {/* Top Toast Notifications */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-32px)] max-w-md space-y-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`animate-modal-in px-4 py-3 rounded-2xl border bg-[#131316]/95 shadow-2xl ${
              t.tone === 'pink'
                ? 'border-[#F472B6]/45'
                : t.tone === 'warn'
                  ? 'border-white/25'
                  : 'border-white/[0.12]'
            }`}
          >
            <div className="text-xs sm:text-sm font-semibold text-[#F5F5F7]">{t.title}</div>
            {t.detail && <div className="text-[11px] text-[#8E8E93] mt-0.5">{t.detail}</div>}
          </div>
        ))}
      </div>

      {/* Main Content Container (non-sticky header keeps mobile sticky footprint < 12%) */}
      <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-28 sm:pb-32">
        {/* Clean Swiss Top Header */}
        <header className="flex items-center justify-between gap-4 pb-5 mb-6 border-b border-white/[0.08]">
          <button
            type="button"
            onClick={() => switchTab('catalog')}
            className="text-left whitespace-nowrap shrink-0"
          >
            <span className="text-base sm:text-lg font-bold tracking-[0.14em] text-[#F5F5F7]">
              ARCHIVE
            </span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('wallet')}
            className="tactile-btn h-10 px-3.5 rounded-xl bg-[#131316] border border-white/[0.08] hover:border-white/25 flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <span className="text-xs text-[#8E8E93]">Баланс</span>
            <span className="font-mono-tabular text-xs sm:text-sm font-semibold text-[#F5F5F7]">
              {balance.toLocaleString('ru-RU')} ₽
            </span>
          </button>
        </header>

        {/* Directional Tab Stage */}
        <main
          key={activeTab}
          className={tabDirection === 'right' ? 'animate-tab-right' : 'animate-tab-left'}
        >
          {activeTab === 'catalog' && (
            <CatalogTab
              items={catalog}
              compactCards={settings.compactCards}
              discountPct={profile.activeDiscountPct}
              onAddProduct={handleAddProduct}
              onSelectProduct={setSelectedProduct}
              onUiClick={triggerClick}
            />
          )}

          {activeTab === 'prize' && (
            <PrizeTab
              prizeState={prizeState}
              onClaimPrize={handleClaimPrize}
              onFastForwardCooldown={handleFastForwardCooldown}
              onUiClick={triggerClick}
            />
          )}

          {activeTab === 'wallet' && (
            <WalletTab
              balance={balance}
              transactions={transactions}
              onTopUp={handleTopUp}
              onWithdrawAttempt={handleWithdrawAttempt}
              onUiClick={triggerClick}
            />
          )}

          {activeTab === 'menu' && (
            <MenuTab
              recentProducts={catalog}
              balance={balance}
              jerboaHighScore={jerboaHighScore}
              egorWardrobeCount={profile.egorWardrobeCount}
              onOpenJerboaGame={() => setJerboaOpen(true)}
              onOpenEgorBoutique={() => setBoutiqueOpen(true)}
              onSelectProduct={setSelectedProduct}
              onGoToCatalog={() => switchTab('catalog')}
              onUiClick={triggerClick}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileTab
              profile={profile}
              settings={settings}
              topUpHistory={transactions.filter((t) => t.type === 'topup')}
              onUpdateNickname={(nickname) => setProfile((p) => ({ ...p, nickname }))}
              onTopUp={handleTopUp}
              onApplyPromo={handleApplyPromo}
              onUpdateSettings={(next) => setSettings((s) => ({ ...s, ...next }))}
              onClearCatalog={handleClearCatalog}
              onResetAll={handleResetAll}
              onUiClick={triggerClick}
            />
          )}
        </main>
      </div>

      {/* Fixed Bottom Navigation (Strictly 5 Tabs: Каталог | Приз | Кошелёк | Меню | Профиль) */}
      <nav
        aria-label="Основная навигация"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/[0.08] bg-[#0A0A0C]/92 backdrop-blur-md"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="max-w-xl mx-auto grid grid-cols-5 items-end h-16 px-2">
          {navItems.map((item) => {
            const isCenter = item.id === 'wallet';
            const isActive = activeTab === item.id;

            if (isCenter) {
              return (
                <div key={item.id} className="flex flex-col items-center justify-end pb-1.5">
                  <button
                    type="button"
                    aria-label="Кошелёк"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => switchTab('wallet')}
                    className={`tactile-btn -mt-5 w-14 h-14 rounded-2xl flex items-center justify-center border transition-transform ${
                      isActive
                        ? 'bg-[#FFFFFF] text-[#0A0A0C] border-white scale-105'
                        : 'bg-[#F5F5F7] text-[#0A0A0C] border-white/60 hover:bg-white'
                    }`}
                  >
                    {renderNavIcon(item.id, true)}
                  </button>
                  <span
                    className={`text-[10px] font-medium mt-1 whitespace-nowrap ${
                      isActive ? 'text-[#F5F5F7]' : 'text-[#8E8E93]'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => switchTab(item.id)}
                className={`tactile-btn min-h-[52px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  isActive ? 'text-[#F5F5F7]' : 'text-[#8E8E93] hover:text-[#F5F5F7]/80'
                }`}
              >
                {renderNavIcon(item.id, false)}
                <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Product Detail Sheet */}
      <ProductDetailSheet
        product={selectedProduct}
        balance={balance}
        discountPct={profile.activeDiscountPct}
        onClose={() => setSelectedProduct(null)}
        onBuy={handleBuyProduct}
        onDelete={handleDeleteProduct}
        onUpdate={handleUpdateProduct}
        onUiClick={triggerClick}
      />

      {/* Rofl-Window 1: 3D Jerboa Game */}
      <JerboaGameModal
        isOpen={jerboaOpen}
        highScore={jerboaHighScore}
        onClose={() => setJerboaOpen(false)}
        onRunFinished={handleJerboaRunFinished}
        onCoinPickupSound={() => playCoinPing(settings.soundEnabled)}
        onUiClick={triggerClick}
      />

      {/* Rofl-Window 2: Egor Kishichenko Boutique */}
      <EgorBoutiqueModal
        isOpen={boutiqueOpen}
        balance={balance}
        onClose={() => setBoutiqueOpen(false)}
        onAddToCatalog={handleAddBoutiqueToCatalog}
        onBuyForEgor={handleBuyForEgor}
        onUiClick={triggerClick}
      />
    </div>
  );
}
