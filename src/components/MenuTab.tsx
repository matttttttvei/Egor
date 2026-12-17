import React, { useState } from 'react';
import { ROFL_QUOTES } from '../data/initialData';
import { ProductItem } from '../types';
import { IconChevronRight, IconGamepad, IconHanger } from './Icons';
import { ProductVisual } from './ProductVisual';

interface MenuTabProps {
  recentProducts: ProductItem[];
  balance: number;
  jerboaHighScore: number;
  egorWardrobeCount: number;
  onOpenJerboaGame: () => void;
  onOpenEgorBoutique: () => void;
  onSelectProduct: (item: ProductItem) => void;
  onGoToCatalog: () => void;
  onUiClick: () => void;
}

export const MenuTab: React.FC<MenuTabProps> = ({
  recentProducts,
  balance,
  jerboaHighScore,
  egorWardrobeCount,
  onOpenJerboaGame,
  onOpenEgorBoutique,
  onSelectProduct,
  onGoToCatalog,
  onUiClick,
}) => {
  const [quoteIdx, setQuoteIdx] = useState(0);

  return (
    <div className="space-y-6">
      {/* Compact Dashboard Summary */}
      <section className="grid grid-cols-3 gap-3">
        <div className="animate-stagger bg-[#131316] border border-white/[0.08] rounded-2xl p-4">
          <div className="text-[11px] text-[#8E8E93]">Каталог</div>
          <div className="font-mono-tabular text-lg sm:text-xl font-semibold text-[#F5F5F7] mt-1">
            {recentProducts.length}
          </div>
        </div>
        <div
          style={{ animationDelay: '35ms' }}
          className="animate-stagger bg-[#131316] border border-white/[0.08] rounded-2xl p-4"
        >
          <div className="text-[11px] text-[#8E8E93]">Рекорд 3D</div>
          <div className="font-mono-tabular text-lg sm:text-xl font-semibold text-[#F5F5F7] mt-1">
            {jerboaHighScore} м
          </div>
        </div>
        <div
          style={{ animationDelay: '70ms' }}
          className="animate-stagger bg-[#131316] border border-white/[0.08] rounded-2xl p-4"
        >
          <div className="text-[11px] text-[#8E8E93]">Гардероб Егора</div>
          <div className="font-mono-tabular text-lg sm:text-xl font-semibold text-[#F5F5F7] mt-1">
            {egorWardrobeCount} шт.
          </div>
        </div>
      </section>

      {/* Two Special Interactive Rofl-Windows */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#F5F5F7]">Спецразделы</h2>
          <span className="font-mono-tabular text-xs text-[#8E8E93]">Баланс: {balance.toLocaleString('ru-RU')} ₽</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Rofl-Window 1: Jerboa 3D */}
          <button
            type="button"
            onClick={() => {
              onUiClick();
              onOpenJerboaGame();
            }}
            style={{ animationDelay: '90ms' }}
            className="animate-stagger tactile-btn text-left bg-[#131316] border border-white/[0.08] hover:border-white/25 rounded-2xl p-5 flex flex-col justify-between min-h-[188px] group transition-colors"
          >
            <div className="flex items-start justify-between gap-3 w-full">
              <div className="w-11 h-11 rounded-xl bg-[#F5F5F7] text-[#0A0A0C] flex items-center justify-center shrink-0">
                <IconGamepad className="w-5 h-5" />
              </div>
              <span className="font-mono-tabular text-xs text-[#8E8E93] group-hover:text-[#F5F5F7] transition-colors flex items-center gap-1">
                <span>Three.js 3D</span>
                <IconChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>

            <div className="mt-6">
              <h3 className="text-lg font-semibold text-[#F5F5F7]">Тушканчик-Гонки 3D</h3>
              <p className="text-xs text-[#8E8E93] leading-relaxed mt-1.5">
                Управляйте длинноухим тушканчиком на трассе. Свайпы, прыжки, монеты с конвертацией в рубли.
              </p>
              <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs">
                <span className="text-[#8E8E93]">Личный рекорд</span>
                <span className="font-mono-tabular text-[#F5F5F7] font-semibold">{jerboaHighScore} м</span>
              </div>
            </div>
          </button>

          {/* Rofl-Window 2: Egor Kishichenko Boutique */}
          <button
            type="button"
            onClick={() => {
              onUiClick();
              onOpenEgorBoutique();
            }}
            style={{ animationDelay: '130ms' }}
            className="animate-stagger tactile-btn text-left bg-[#131316] border border-white/[0.08] hover:border-[#F472B6]/50 rounded-2xl p-5 flex flex-col justify-between min-h-[188px] group transition-colors"
          >
            <div className="flex items-start justify-between gap-3 w-full">
              <div className="w-11 h-11 rounded-xl bg-[#1B1B1F] border border-white/[0.1] text-[#F472B6] flex items-center justify-center shrink-0">
                <IconHanger className="w-5 h-5" />
              </div>
              <span className="font-mono-tabular text-xs text-[#8E8E93] group-hover:text-[#F5F5F7] transition-colors flex items-center gap-1">
                <span>Бутик · 6 позиций</span>
                <IconChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>

            <div className="mt-6">
              <h3 className="text-lg font-semibold text-[#F5F5F7]">Одежда для Егора Кишиченко</h3>
              <p className="text-xs text-[#8E8E93] leading-relaxed mt-1.5">
                Закрытая коллекция: тактические костюмы горничной, розовый бархат и ушки из титана.
              </p>
              <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs">
                <span className="text-[#8E8E93]">Куплено Егору</span>
                <span className="font-mono-tabular text-[#F5F5F7] font-semibold">{egorWardrobeCount} поз.</span>
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Latest Catalog Items */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#F5F5F7]">Недавнее в каталоге</h2>
          <button
            type="button"
            onClick={() => {
              onUiClick();
              onGoToCatalog();
            }}
            className="text-xs text-[#8E8E93] hover:text-[#F5F5F7] transition-colors"
          >
            Все товары
          </button>
        </div>

        {recentProducts.length === 0 ? (
          <div className="bg-[#131316] border border-white/[0.08] rounded-2xl p-6 text-center text-xs text-[#8E8E93]">
            Каталог пуст — добавьте ссылку WB/Ozon или вещь из бутика.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {recentProducts.slice(0, 3).map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onUiClick();
                  onSelectProduct(item);
                }}
                style={{ animationDelay: `${160 + idx * 35}ms` }}
                className="animate-stagger tactile-btn text-left bg-[#131316] border border-white/[0.08] hover:border-white/20 rounded-2xl p-3 flex items-center gap-3.5 transition-colors"
              >
                <div className="w-16 h-20 rounded-xl overflow-hidden bg-[#0A0A0C] border border-white/[0.06] shrink-0">
                  <ProductVisual
                    src={item.images[0]}
                    alt={item.title}
                    platform={item.platform}
                    sku={item.sku}
                    customVisualType={item.customVisualType}
                    className="w-full h-full"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-mono-tabular text-[#8E8E93] truncate">
                    {item.brand} · {item.sku}
                  </div>
                  <div className="text-sm font-medium text-[#F5F5F7] line-clamp-1 mt-0.5">
                    {item.title}
                  </div>
                  <div className="font-mono-tabular text-sm font-semibold text-[#F5F5F7] mt-1.5">
                    {item.price.toLocaleString('ru-RU')} ₽
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Subtle Rofl Quote Footer Card */}
      <section className="bg-[#131316] border border-white/[0.08] rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[11px] text-[#8E8E93]">Наблюдение редакции</div>
          <p className="text-xs sm:text-sm text-[#F5F5F7]/90 leading-relaxed mt-1">
            «{ROFL_QUOTES[quoteIdx]}»
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            onUiClick();
            setQuoteIdx((prev) => (prev + 1) % ROFL_QUOTES.length);
          }}
          className="tactile-btn h-10 px-3.5 rounded-xl bg-[#1B1B1F] border border-white/[0.08] text-xs font-medium text-[#F5F5F7] whitespace-nowrap shrink-0 hover:bg-white/[0.08]"
        >
          Ещё факт
        </button>
      </section>
    </div>
  );
};
