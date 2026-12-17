import React, { useState } from 'react';
import { MarketplacePlatform, ProductItem } from '../types';
import { parseMarketplaceLink } from '../utils/marketplaceParser';
import { IconLink, IconPlus } from './Icons';
import { ProductVisual } from './ProductVisual';

interface CatalogTabProps {
  items: ProductItem[];
  compactCards: boolean;
  discountPct: number;
  onAddProduct: (item: ProductItem, statusNote: string) => void;
  onSelectProduct: (item: ProductItem) => void;
  onUiClick: () => void;
}

type FilterPlatform = 'all' | MarketplacePlatform;

const SAMPLE_LINKS = [
  { label: 'WB · 192837465', url: 'https://www.wildberries.ru/catalog/192837465/detail.aspx' },
  { label: 'Ozon · Механическая клавиатура', url: 'https://www.ozon.ru/product/klaviatura-mehanicheskaya-low-profile-884120311/' },
];

export const CatalogTab: React.FC<CatalogTabProps> = ({
  items,
  compactCards,
  discountPct,
  onAddProduct,
  onSelectProduct,
  onUiClick,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterPlatform>('all');

  const handleLoadUrl = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || loading) return;
    onUiClick();
    setLoading(true);
    setStatusNote(null);

    try {
      const result = await parseMarketplaceLink(trimmed);
      onAddProduct(result.product, result.statusNote);
      setUrlInput('');
      setStatusNote(result.statusNote);
    } finally {
      setLoading(false);
    }
  };

  const filteredItems = items.filter((item) => (filter === 'all' ? true : item.platform === filter));

  const formatPlatform = (p: MarketplacePlatform) =>
    p === 'wildberries' ? 'Wildberries' : p === 'ozon' ? 'Ozon' : p === 'boutique' ? 'Бутик Егора' : 'Архив';

  return (
    <div className="space-y-6">
      {/* Link Importer Card */}
      <section className="bg-[#131316] border border-white/[0.08] rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#F5F5F7]">
              Каталог маркетплейса
            </h1>
            <p className="text-xs text-[#8E8E93] mt-0.5">
              Вставьте ссылку или артикул Wildberries / Ozon для мгновенного добавления
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-[#8E8E93] whitespace-nowrap">
            Позиций: {items.length}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleLoadUrl(urlInput);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <IconLink className="w-4 h-4 text-[#8E8E93] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Добавить товар по ссылке Wildberries / Ozon"
              aria-label="Добавить товар по ссылке Wildberries / Ozon"
              className="w-full h-12 pl-10 pr-3.5 rounded-xl bg-[#0A0A0C] border border-white/[0.08] text-sm text-[#F5F5F7] placeholder:text-[#8E8E93]/70 focus:outline-none focus:border-white/30 transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !urlInput.trim()}
            className="tactile-btn h-12 px-5 rounded-xl bg-[#F5F5F7] text-[#0A0A0C] font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <IconPlus className="w-4 h-4" />
            <span>{loading ? 'Загрузка...' : 'Загрузить'}</span>
          </button>
        </form>

        {/* Quick-test sample links */}
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <span className="text-[11px] text-[#8E8E93]">Быстрый тест:</span>
          {SAMPLE_LINKS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => handleLoadUrl(sample.url)}
              className="tactile-btn text-[11px] font-mono-tabular px-2.5 py-1.5 rounded-lg bg-[#1B1B1F] border border-white/[0.06] text-[#8E8E93] hover:text-[#F5F5F7] hover:border-white/20 transition-colors"
            >
              {sample.label}
            </button>
          ))}
        </div>

        {statusNote && (
          <div className="mt-3 pt-3 border-t border-white/[0.06] text-xs text-[#F5F5F7]/85">
            {statusNote}
          </div>
        )}
      </section>

      {/* Interactive Filter Segmented Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#131316] border border-white/[0.08] overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'Все' },
              { id: 'wildberries', label: 'Wildberries' },
              { id: 'ozon', label: 'Ozon' },
              { id: 'boutique', label: 'Бутик' },
            ] as { id: FilterPlatform; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                onUiClick();
                setFilter(tab.id);
              }}
              className={`tactile-btn px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                filter === tab.id
                  ? 'bg-[#F5F5F7] text-[#0A0A0C]'
                  : 'text-[#8E8E93] hover:text-[#F5F5F7]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Product Grid */}
      {filteredItems.length === 0 ? (
        <div className="bg-[#131316] border border-white/[0.08] rounded-2xl p-10 text-center">
          <p className="text-sm text-[#F5F5F7] font-medium">В этом разделе пока пусто</p>
          <p className="text-xs text-[#8E8E93] mt-1.5">
            Вставьте ссылку на товар Wildberries или Ozon выше, либо загляните в бутик Егора из Меню.
          </p>
        </div>
      ) : (
        <div
          className={`grid ${
            compactCards ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3' : 'grid-cols-2 lg:grid-cols-3 gap-4'
          }`}
        >
          {filteredItems.map((item, idx) => {
            const finalPrice =
              discountPct > 0 ? Math.max(1, Math.round(item.price * (1 - discountPct / 100))) : item.price;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onUiClick();
                  onSelectProduct(item);
                }}
                style={{ animationDelay: `${Math.min(idx, 10) * 38}ms` }}
                className="animate-stagger tactile-btn group text-left bg-[#131316] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col hover:border-white/20 transition-colors"
              >
                <div className="aspect-[4/5] w-full bg-[#0A0A0C] overflow-hidden border-b border-white/[0.06]">
                  <ProductVisual
                    src={item.images[0]}
                    alt={item.title}
                    platform={item.platform}
                    sku={item.sku}
                    customVisualType={item.customVisualType}
                    className="w-full h-full group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
                <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between w-full">
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#8E8E93] truncate">
                      <span>{formatPlatform(item.platform)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{item.sku}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-[#F5F5F7] leading-snug mt-1 line-clamp-2">
                      {item.title}
                    </h3>
                  </div>

                  <div className="flex items-baseline gap-2 mt-3 pt-2.5 border-t border-white/[0.06]">
                    <span className="font-mono-tabular text-sm sm:text-base font-semibold text-[#F5F5F7]">
                      {finalPrice.toLocaleString('ru-RU')} ₽
                    </span>
                    {(item.oldPrice || discountPct > 0) && (
                      <span className="font-mono-tabular text-xs text-[#8E8E93] line-through">
                        {(item.oldPrice || item.price).toLocaleString('ru-RU')} ₽
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
