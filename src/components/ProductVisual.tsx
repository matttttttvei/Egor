import React, { useState } from 'react';
import { MarketplacePlatform } from '../types';
import { IconPackage } from './Icons';

interface ProductVisualProps {
  src?: string;
  alt: string;
  platform: MarketplacePlatform;
  sku: string;
  customVisualType?: 'lace-maid';
  className?: string;
}

export const ProductVisual: React.FC<ProductVisualProps> = ({
  src,
  alt,
  platform,
  sku,
  customVisualType,
  className = 'w-full h-full',
}) => {
  const [failed, setFailed] = useState(false);

  if (customVisualType === 'lace-maid') {
    return (
      <div className={`${className} relative flex flex-col items-center justify-center bg-[#111114] overflow-hidden select-none`}>
        <svg
          viewBox="0 0 220 280"
          className="w-[74%] h-[74%] text-[#F5F5F7]"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.3}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Minimalist Swiss fashion flat-lay of a lace maid dress */}
          <path d="M84 42c6 10 46 10 52 0" strokeDasharray="3 3" opacity={0.55} />
          <path d="M72 48L54 68l14 14 12-10v38l-34 98h128l-34-98V72l12 10 14-14-18-20-16 8c-12 6-32 6-44 0l-16-8Z" fill="#18181D" />
          {/* Lace Collar */}
          <path d="M84 50c8 12 44 12 52 0l-10 18-16-6-16 6-10-18Z" fill="#F5F5F7" stroke="#F5F5F7" />
          {/* Apron */}
          <path d="M86 108h48l16 84c-20 8-60 8-80 0l16-84Z" fill="#F5F5F7" opacity={0.92} />
          {/* Scalloped lace hem */}
          <path d="M48 208q8 9 16 0t16 0 16 0 16 0 16 0 16 0 16 0 16 0" stroke="#F5F5F7" strokeWidth={1.6} />
          {/* Bow */}
          <path d="M110 112l-18-10v20l18-10Zm0 0l18-10v20l-18-10Z" fill="#0A0A0C" stroke="#0A0A0C" />
          <circle cx="110" cy="112" r="3" fill="#0A0A0C" />
        </svg>
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[10px] font-mono-tabular text-[#8E8E93]">
          <span>LACE EDITION</span>
          <span>{sku}</span>
        </div>
      </div>
    );
  }

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${className} object-cover bg-[#131316] transition-opacity duration-300`}
        loading="lazy"
      />
    );
  }

  const platformTag =
    platform === 'wildberries'
      ? 'WB'
      : platform === 'ozon'
        ? 'OZON'
        : platform === 'boutique'
          ? 'BOUTIQUE'
          : 'ARCHIVE';

  return (
    <div
      className={`${className} relative flex flex-col items-center justify-center bg-[#151519] text-[#8E8E93] overflow-hidden select-none p-4`}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 35%, rgba(245,245,247,0.12), transparent 65%)',
        }}
      />
      <IconPackage className="w-8 h-8 text-[#F5F5F7]/70 mb-2 relative z-10" />
      <span className="font-mono-tabular text-[11px] tracking-wider text-[#F5F5F7]/80 relative z-10">
        {platformTag} · {sku}
      </span>
      <span className="text-[11px] text-[#8E8E93] mt-1 text-center line-clamp-1 max-w-[85%] relative z-10">
        {alt}
      </span>
    </div>
  );
};
