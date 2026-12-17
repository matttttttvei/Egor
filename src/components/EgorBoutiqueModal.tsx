import React, { useState } from 'react';
import { EGOR_BOUTIQUE_ITEMS } from '../data/initialData';
import { EgorBoutiqueItem } from '../types';
import { IconClose, IconPlus } from './Icons';
import { ProductVisual } from './ProductVisual';

interface EgorBoutiqueModalProps {
  isOpen: boolean;
  balance: number;
  onClose: () => void;
  onAddToCatalog: (item: EgorBoutiqueItem, size: string) => void;
  onBuyForEgor: (item: EgorBoutiqueItem, size: string) => void;
  onUiClick: () => void;
}

export const EgorBoutiqueModal: React.FC<EgorBoutiqueModalProps> = ({
  isOpen,
  balance,
  onClose,
  onAddToCatalog,
  onBuyForEgor,
  onUiClick,
}) => {
  const [selectedSizes, setSelectedSizes] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    EGOR_BOUTIQUE_ITEMS.forEach((item) => {
      initial[item.id] = item.sizes[1] || item.sizes[0];
    });
    return initial;
  });

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-5"
      onClick={() => {
        onUiClick();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Одежда для Егора Кишиченко"
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-in w-full sm:max-w-5xl max-h-[92vh] bg-[#0A0A0C] border border-white/[0.1] rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col"
      >
        {/* Boutique Header */}
        <header className="px-5 sm:px-7 py-4 sm:py-5 border-b border-white/[0.08] bg-[#131316] flex items-center justify-between gap-4 shrink-0">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#F472B6]">
              <span>Частный бутик · AW26</span>
              <span aria-hidden="true" className="text-[#8E8E93]">·</span>
              <span className="font-mono-tabular text-[#8E8E93]">
                Баланс: {balance.toLocaleString('ru-RU')} ₽
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-semibold text-[#F5F5F7] mt-0.5">
              Одежда для Егора Кишиченко
            </h2>
          </div>

          <button
            type="button"
            aria-label="Закрыть бутик"
            onClick={() => {
              onUiClick();
              onClose();
            }}
            className="tactile-btn w-11 h-11 rounded-2xl bg-[#1B1B1F] border border-white/[0.08] flex items-center justify-center text-[#F5F5F7] hover:bg-white/[0.08] shrink-0"
          >
            <IconClose className="w-5 h-5" />
          </button>
        </header>

        {/* Wardrobe Grid */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {EGOR_BOUTIQUE_ITEMS.map((item, idx) => {
              const size = selectedSizes[item.id] || item.sizes[0];
              const isPinkSuit = item.id === 'egor-pink-suit';
              const canAfford = balance >= item.price;

              return (
                <article
                  key={item.id}
                  style={{ animationDelay: `${idx * 45}ms` }}
                  className={`animate-stagger rounded-2xl border overflow-hidden flex flex-col bg-[#131316] ${
                    isPinkSuit ? 'border-[#F472B6]/45' : 'border-white/[0.08]'
                  }`}
                >
                  <div className="aspect-[4/5] w-full bg-[#0A0A0C] border-b border-white/[0.06] overflow-hidden">
                    <ProductVisual
                      src={item.image}
                      alt={item.title}
                      platform="boutique"
                      sku={item.sku}
                      customVisualType={item.customVisualType}
                      className="w-full h-full"
                    />
                  </div>

                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-[#8E8E93]">
                        <span>{item.category}</span>
                        <span className="font-mono-tabular">{item.sku}</span>
                      </div>
                      <h3 className="text-base font-semibold text-[#F5F5F7] mt-1 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-xs text-[#8E8E93] leading-relaxed mt-2">
                        {item.description}
                      </p>

                      {/* Specs */}
                      <div className="mt-4 pt-3 border-t border-white/[0.06] space-y-1.5">
                        {item.specs.map((sp, i) => (
                          <div key={i} className="flex items-center justify-between text-[11px]">
                            <span className="text-[#8E8E93]">{sp.label}</span>
                            <span className="font-mono-tabular text-[#F5F5F7]">{sp.value}</span>
                          </div>
                        ))}
                      </div>

                      {/* Size Selector */}
                      <div className="mt-4">
                        <span className="block text-[11px] text-[#8E8E93] mb-1.5">Размер для Егора</span>
                        <div className="flex flex-wrap gap-1.5">
                          {item.sizes.map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => {
                                onUiClick();
                                setSelectedSizes((prev) => ({ ...prev, [item.id]: s }));
                              }}
                              className={`tactile-btn px-2.5 py-1.5 rounded-lg text-[11px] font-mono-tabular border transition-colors ${
                                size === s
                                  ? 'bg-[#F5F5F7] text-[#0A0A0C] border-[#F5F5F7]'
                                  : 'bg-[#1B1B1F] text-[#8E8E93] border-white/[0.06] hover:text-[#F5F5F7]'
                              }`}
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-white/[0.08] space-y-2.5">
                      <div className="flex items-baseline justify-between">
                        <span className="font-mono-tabular text-lg font-semibold text-[#F5F5F7]">
                          {item.price.toLocaleString('ru-RU')} ₽
                        </span>
                        <span className="text-[11px] text-[#8E8E93] italic truncate max-w-[60%]">
                          {item.roflNote}
                        </span>
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onUiClick();
                            onAddToCatalog(item, size);
                          }}
                          className="tactile-btn h-11 px-3 rounded-xl bg-[#1B1B1F] border border-white/[0.08] text-xs font-medium text-[#F5F5F7] flex items-center justify-center gap-1 hover:border-white/25 whitespace-nowrap"
                        >
                          <IconPlus className="w-3.5 h-3.5" />
                          <span>В каталог</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onUiClick();
                            onBuyForEgor(item, size);
                          }}
                          className={`tactile-btn flex-1 h-11 px-3 rounded-xl text-xs font-semibold whitespace-nowrap ${
                            isPinkSuit
                              ? 'bg-[#F472B6] text-[#0A0A0C] hover:bg-[#f98ac2]'
                              : canAfford
                                ? 'bg-[#F5F5F7] text-[#0A0A0C] hover:bg-white'
                                : 'bg-[#1B1B1F] text-[#8E8E93] border border-white/[0.08]'
                          }`}
                        >
                          Купить для Егора
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
