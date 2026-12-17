import React, { useEffect, useState } from 'react';
import { DAILY_PRIZES } from '../data/initialData';
import { DailyPrizeState } from '../types';
import { IconCheck, IconGift } from './Icons';

interface PrizeTabProps {
  prizeState: DailyPrizeState;
  onClaimPrize: (day: number, reward: number) => void;
  onFastForwardCooldown: () => void;
  onUiClick: () => void;
}

const COOLDOWN_MS = 24 * 60 * 60 * 1000;

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const PrizeTab: React.FC<PrizeTabProps> = ({
  prizeState,
  onClaimPrize,
  onFastForwardCooldown,
  onUiClick,
}) => {
  const [now, setNow] = useState(Date.now());
  const [floatingReward, setFloatingReward] = useState<number | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const nextAvailableAt = prizeState.lastClaimAt ? prizeState.lastClaimAt + COOLDOWN_MS : 0;
  const remainingMs = Math.max(0, nextAvailableAt - now);
  const canClaim = remainingMs === 0;

  const currentTier = DAILY_PRIZES[(prizeState.currentDay - 1) % DAILY_PRIZES.length];

  const handleClaim = () => {
    if (!canClaim) return;
    onUiClick();
    setFloatingReward(currentTier.reward);
    onClaimPrize(currentTier.day, currentTier.reward);
    window.setTimeout(() => setFloatingReward(null), 1600);
  };

  return (
    <div className="space-y-6">
      {/* Main Hero Claim Card */}
      <section className="relative bg-[#131316] border border-white/[0.08] rounded-2xl p-5 sm:p-7 overflow-hidden">
        {floatingReward !== null && (
          <div className="animate-float-credit pointer-events-none absolute right-6 top-6 font-mono-tabular text-xl font-bold text-[#F5F5F7]">
            +{floatingReward.toLocaleString('ru-RU')} ₽
          </div>
        )}

        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs text-[#8E8E93]">Ежедневное начисление</p>
            <h1 className="text-xl sm:text-2xl font-semibold text-[#F5F5F7] mt-1">
              День {currentTier.day} из 7 — {currentTier.label}
            </h1>
          </div>
          <div className="w-11 h-11 rounded-xl bg-[#1B1B1F] border border-white/[0.08] flex items-center justify-center text-[#F5F5F7] shrink-0">
            <IconGift className="w-5 h-5" />
          </div>
        </div>

        <div className="mt-6 flex flex-col sm:flex-row sm:items-end justify-between gap-5 pt-5 border-t border-white/[0.08]">
          <div>
            <span className="block text-xs text-[#8E8E93]">
              {canClaim ? 'Доступно к получению сейчас' : 'Следующая выплата через'}
            </span>
            <div className="font-mono-tabular text-3xl sm:text-4xl font-semibold text-[#F5F5F7] mt-1">
              {canClaim ? `+${currentTier.reward.toLocaleString('ru-RU')} ₽` : formatCountdown(remainingMs)}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={!canClaim}
              onClick={handleClaim}
              className={`tactile-btn h-12 px-7 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 whitespace-nowrap ${
                canClaim
                  ? 'bg-[#F5F5F7] text-[#0A0A0C] hover:bg-white'
                  : 'bg-[#1B1B1F] text-[#8E8E93] border border-white/[0.08] cursor-not-allowed'
              }`}
            >
              <span>{canClaim ? 'Забрать награду' : 'Ожидание'}</span>
            </button>

            {!canClaim && (
              <button
                type="button"
                onClick={() => {
                  onUiClick();
                  onFastForwardCooldown();
                }}
                className="tactile-btn h-12 px-4 rounded-xl bg-[#1B1B1F] border border-white/[0.08] text-xs font-medium text-[#8E8E93] hover:text-[#F5F5F7] whitespace-nowrap"
              >
                Ускорить 24ч
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 7-Day Progression Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#F5F5F7]">Шкала наград</h2>
          <span className="font-mono-tabular text-xs text-[#8E8E93]">
            Цикл: {prizeState.currentDay} / 7
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {DAILY_PRIZES.map((tier, idx) => {
            const isPast = tier.day < prizeState.currentDay;
            const isCurrent = tier.day === prizeState.currentDay;
            const isGrand = tier.day === 7;

            return (
              <div
                key={tier.day}
                style={{ animationDelay: `${idx * 35}ms` }}
                className={`animate-stagger rounded-2xl p-4 border flex flex-col justify-between min-h-[124px] transition-colors ${
                  isCurrent
                    ? 'bg-[#1B1B1F] border-[#F5F5F7]/50'
                    : isPast
                      ? 'bg-[#131316]/60 border-white/[0.06] opacity-60'
                      : 'bg-[#131316] border-white/[0.08]'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono-tabular text-[#8E8E93]">День {tier.day}</span>
                  {isPast && <IconCheck className="w-3.5 h-3.5 text-[#F5F5F7]" />}
                </div>

                <div className="mt-4">
                  <div
                    className={`font-mono-tabular font-semibold ${
                      isGrand ? 'text-lg text-[#F5F5F7]' : 'text-base text-[#F5F5F7]'
                    }`}
                  >
                    {tier.reward.toLocaleString('ru-RU')} ₽
                  </div>
                  <p className="text-[11px] text-[#8E8E93] mt-1 leading-snug">{tier.label}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
