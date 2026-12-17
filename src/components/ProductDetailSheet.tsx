import React, { useEffect, useState } from 'react';
import { ProductItem, ProductSpec } from '../types';
import { IconCheck, IconClose, IconEdit, IconTrash } from './Icons';
import { ProductVisual } from './ProductVisual';

interface ProductDetailSheetProps {
  product: ProductItem | null;
  balance: number;
  discountPct: number;
  onClose: () => void;
  onBuy: (product: ProductItem) => void;
  onDelete: (id: string) => void;
  onUpdate: (updated: ProductItem) => void;
  onUiClick: () => void;
}

export const ProductDetailSheet: React.FC<ProductDetailSheetProps> = ({
  product,
  balance,
  discountPct,
  onClose,
  onBuy,
  onDelete,
  onUpdate,
  onUiClick,
}) => {
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editImage, setEditImage] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editSpecs, setEditSpecs] = useState<ProductSpec[]>([]);

  useEffect(() => {
    if (product) {
      setActivePhotoIdx(0);
      setIsEditing(false);
      setEditTitle(product.title);
      setEditPrice(String(product.price));
      setEditImage(product.images[0] || '');
      setEditDesc(product.description);
      setEditSpecs(product.specs);
    }
  }, [product]);

  if (!product) return null;

  const finalPrice =
    discountPct > 0 ? Math.max(1, Math.round(product.price * (1 - discountPct / 100))) : product.price;
  const canAfford = balance >= finalPrice;

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    onUiClick();
    const parsedPrice = Math.max(1, Number(editPrice) || product.price);
    const cleanedImages = editImage.trim()
      ? [editImage.trim(), ...product.images.filter((img) => img !== editImage.trim())]
      : product.images;

    onUpdate({
      ...product,
      title: editTitle.trim() || product.title,
      price: parsedPrice,
      images: cleanedImages,
      description: editDesc.trim() || product.description,
      specs: editSpecs,
      isFallback: false,
    });
    setIsEditing(false);
  };

  const platformName =
    product.platform === 'wildberries'
      ? 'Wildberries'
      : product.platform === 'ozon'
        ? 'Ozon'
        : product.platform === 'boutique'
          ? 'Бутик Егора'
          : 'Маркетплейс';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/75 p-0 md:p-6"
      onClick={() => {
        onUiClick();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={product.title}
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full md:max-w-3xl max-h-[90vh] flex flex-col bg-[#131316] border border-white/[0.08] rounded-t-3xl md:rounded-3xl overflow-hidden"
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2 text-xs text-[#8E8E93] font-mono-tabular truncate">
            <span>{platformName}</span>
            <span aria-hidden="true">·</span>
            <span>Арт. {product.sku}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onUiClick();
                setIsEditing((v) => !v);
              }}
              className="tactile-btn min-h-[40px] px-3 rounded-xl bg-[#1B1B1F] border border-white/[0.08] text-xs font-medium text-[#F5F5F7] flex items-center gap-1.5 hover:bg-white/[0.08]"
            >
              <IconEdit className="w-3.5 h-3.5" />
              <span>{isEditing ? 'Отмена' : 'Редактировать'}</span>
            </button>
            <button
              type="button"
              aria-label="Закрыть карточку товара"
              onClick={() => {
                onUiClick();
                onClose();
              }}
              className="tactile-btn w-10 h-10 rounded-xl bg-[#1B1B1F] border border-white/[0.08] flex items-center justify-center text-[#F5F5F7] hover:bg-white/[0.08]"
            >
              <IconClose className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 md:p-6">
          {isEditing ? (
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-xs text-[#8E8E93] mb-1.5">Название товара</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0A0C] border border-white/[0.1] text-sm text-[#F5F5F7] focus:outline-none focus:border-white/40"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#8E8E93] mb-1.5">Цена (₽)</label>
                  <input
                    type="number"
                    min={1}
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0A0C] border border-white/[0.1] text-sm font-mono-tabular text-[#F5F5F7] focus:outline-none focus:border-white/40"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#8E8E93] mb-1.5">URL фотографии (опционально)</label>
                  <input
                    type="url"
                    value={editImage}
                    onChange={(e) => setEditImage(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0A0C] border border-white/[0.1] text-sm text-[#F5F5F7] focus:outline-none focus:border-white/40"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#8E8E93] mb-1.5">Описание</label>
                <textarea
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0A0C] border border-white/[0.1] text-sm text-[#F5F5F7] focus:outline-none focus:border-white/40"
                />
              </div>
              <div className="space-y-2">
                <span className="block text-xs text-[#8E8E93]">Характеристики</span>
                {editSpecs.map((sp, idx) => (
                  <div key={idx} className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={sp.label}
                      onChange={(e) => {
                        const copy = [...editSpecs];
                        copy[idx] = { ...copy[idx], label: e.target.value };
                        setEditSpecs(copy);
                      }}
                      className="px-3 py-2 rounded-lg bg-[#0A0A0C] border border-white/[0.08] text-xs text-[#8E8E93]"
                    />
                    <input
                      type="text"
                      value={sp.value}
                      onChange={(e) => {
                        const copy = [...editSpecs];
                        copy[idx] = { ...copy[idx], value: e.target.value };
                        setEditSpecs(copy);
                      }}
                      className="px-3 py-2 rounded-lg bg-[#0A0A0C] border border-white/[0.08] text-xs text-[#F5F5F7]"
                    />
                  </div>
                ))}
              </div>
              <button
                type="submit"
                className="tactile-btn w-full h-12 rounded-xl bg-[#F5F5F7] text-[#0A0A0C] font-semibold text-sm flex items-center justify-center gap-2"
              >
                <IconCheck className="w-4 h-4" />
                <span>Сохранить изменения</span>
              </button>
            </form>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Gallery */}
              <div>
                <div className="aspect-[4/5] w-full rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0A0A0C]">
                  <ProductVisual
                    src={product.images[activePhotoIdx]}
                    alt={product.title}
                    platform={product.platform}
                    sku={product.sku}
                    customVisualType={product.customVisualType}
                    className="w-full h-full"
                  />
                </div>
                {product.images.length > 1 && (
                  <div className="flex items-center gap-2 mt-3 overflow-x-auto no-scrollbar">
                    {product.images.map((img, i) => (
                      <button
                        key={img + i}
                        type="button"
                        onClick={() => {
                          onUiClick();
                          setActivePhotoIdx(i);
                        }}
                        className={`tactile-btn w-14 h-16 rounded-xl overflow-hidden border shrink-0 ${
                          activePhotoIdx === i ? 'border-[#F5F5F7]' : 'border-white/[0.08] opacity-55'
                        }`}
                      >
                        <ProductVisual
                          src={img}
                          alt={`${product.title} ${i + 1}`}
                          platform={product.platform}
                          sku={product.sku}
                          className="w-full h-full"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Info & Specs */}
              <div className="flex flex-col">
                <div className="text-xs text-[#8E8E93] mb-1.5">
                  {product.brand}
                  {product.isFallback && ' · Резервный импорт'}
                </div>
                <h2 className="text-xl font-semibold text-[#F5F5F7] leading-snug mb-3">
                  {product.title}
                </h2>

                <div className="flex items-baseline gap-3 mb-5">
                  <span className="font-mono-tabular text-2xl font-semibold text-[#F5F5F7]">
                    {finalPrice.toLocaleString('ru-RU')} ₽
                  </span>
                  {(product.oldPrice || discountPct > 0) && (
                    <span className="font-mono-tabular text-sm text-[#8E8E93] line-through">
                      {(product.oldPrice || product.price).toLocaleString('ru-RU')} ₽
                    </span>
                  )}
                  {discountPct > 0 && (
                    <span className="text-xs font-mono-tabular text-[#F5F5F7]">
                      −{discountPct}% по промокоду
                    </span>
                  )}
                </div>

                <p className="text-sm text-[#8E8E93] leading-relaxed mb-6">{product.description}</p>

                {/* Characteristics Table */}
                <div className="border-t border-white/[0.08] pt-4">
                  <h3 className="text-xs font-medium text-[#F5F5F7] mb-3">Характеристики</h3>
                  <div className="divide-y divide-white/[0.06]">
                    {product.specs.map((spec, idx) => (
                      <div key={idx} className="py-2.5 flex items-baseline justify-between gap-4 text-xs">
                        <span className="text-[#8E8E93]">{spec.label}</span>
                        <span className="font-mono-tabular text-[#F5F5F7] text-right">{spec.value}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {product.sourceUrl && (
                  <a
                    href={product.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-5 text-xs text-[#8E8E93] hover:text-[#F5F5F7] underline underline-offset-4 transition-colors self-start"
                  >
                    Открыть источник ({platformName})
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer CTA */}
        {!isEditing && (
          <div className="px-5 py-4 border-t border-white/[0.08] bg-[#131316] flex items-center gap-3 shrink-0">
            <button
              type="button"
              aria-label="Удалить из каталога"
              onClick={() => {
                onUiClick();
                onDelete(product.id);
              }}
              className="tactile-btn w-12 h-12 rounded-xl bg-[#1B1B1F] border border-white/[0.08] flex items-center justify-center text-[#8E8E93] hover:text-[#F5F5F7] shrink-0"
            >
              <IconTrash className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onUiClick();
                onBuy(product);
              }}
              className={`tactile-btn flex-1 h-12 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 ${
                canAfford
                  ? 'bg-[#F5F5F7] text-[#0A0A0C] hover:bg-white'
                  : 'bg-[#1B1B1F] text-[#8E8E93] border border-white/[0.08]'
              }`}
            >
              <span>
                {canAfford
                  ? `Купить за ${finalPrice.toLocaleString('ru-RU')} ₽`
                  : `Не хватает ${(finalPrice - balance).toLocaleString('ru-RU')} ₽`}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
