import React, { useState } from 'react';
import { Transaction } from '../types';
import { IconArrowDownLeft, IconArrowUpRight, IconPlus } from './Icons';

interface WalletTabProps {
  balance: number;
  transactions: Transaction[];
  onTopUp: (amount: number, method: string) => void;
  onWithdrawAttempt: (amount: number, target: string) => void;
  onUiClick: () => void;
}

type WalletMode = 'overview' | 'topup' | 'withdraw';

const WITHDRAW_TARGETS = [
  { id: 'egor', label: 'На розовый пиджак Егору', note: 'Без комиссии · Моментальное одобрение' },
  { id: 'tushkan', label: 'На корм 3D-тушканчику', note: 'Премия за пробег по пустыне' },
  { id: 'void', label: 'Вывести в никуда (философски)', note: 'Деньги уйдут в цифровой дзен' },
];

export const WalletTab: React.FC<WalletTabProps> = ({
  balance,
  transactions,
  onTopUp,
  onWithdrawAttempt,
  onUiClick,
}) => {
  const [mode, setMode] = useState<WalletMode>('overview');
  const [customAmount, setCustomAmount] = useState('2500');
  const [withdrawAmount, setWithdrawAmount] = useState('1000');
  const [withdrawTarget, setWithdrawTarget] = useState(WITHDRAW_TARGETS[0].id);

  const handleQuickTopUp = (amount: number) => {
    onUiClick();
    onTopUp(amount, 'Быстрое пополнение');
    setMode('overview');
  };

  const handleWithdraw = (e: React.FormEvent) => {
    e.preventDefault();
    onUiClick();
    const num = Math.max(100, Number(withdrawAmount) || 0);
    const targetObj = WITHDRAW_TARGETS.find((t) => t.id === withdrawTarget) || WITHDRAW_TARGETS[0];
    onWithdrawAttempt(num, targetObj.label);
    setMode('overview');
  };

  const formatDate = (ts: number) => {
    const d = new Date(ts);
    return d.toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="space-y-6">
      {/* Balance Hero Card */}
      <section className="bg-[#131316] border border-white/[0.08] rounded-2xl p-5 sm:p-7">
        <div className="flex items-center justify-between text-xs text-[#8E8E93]">
          <span>Личный баланс</span>
          <span className="font-mono-tabular">RUB · АКТИВЕН</span>
        </div>

        <div className="font-mono-tabular text-4xl sm:text-5xl font-semibold text-[#F5F5F7] tracking-tight mt-3">
          {balance.toLocaleString('ru-RU')} ₽
        </div>

        <div className="grid grid-cols-3 gap-2.5 mt-6">
          <button
            type="button"
            onClick={() => {
              onUiClick();
              setMode(mode === 'topup' ? 'overview' : 'topup');
            }}
            className={`tactile-btn h-12 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 ${
              mode === 'topup'
                ? 'bg-[#F5F5F7] text-[#0A0A0C]'
                : 'bg-[#F5F5F7] text-[#0A0A0C] hover:bg-white'
            }`}
          >
            <IconPlus className="w-4 h-4" />
            <span>Пополнить</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onUiClick();
              setMode(mode === 'withdraw' ? 'overview' : 'withdraw');
            }}
            className={`tactile-btn h-12 rounded-xl text-xs sm:text-sm font-medium border flex items-center justify-center gap-1.5 ${
              mode === 'withdraw'
                ? 'bg-white/15 border-white/30 text-[#F5F5F7]'
                : 'bg-[#1B1B1F] border-white/[0.08] text-[#F5F5F7] hover:bg-white/[0.08]'
            }`}
          >
            <IconArrowUpRight className="w-4 h-4" />
            <span>Вывести</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onUiClick();
              setMode('overview');
            }}
            className={`tactile-btn h-12 rounded-xl text-xs sm:text-sm font-medium border flex items-center justify-center gap-1.5 ${
              mode === 'overview'
                ? 'bg-white/10 border-white/25 text-[#F5F5F7]'
                : 'bg-[#1B1B1F] border-white/[0.08] text-[#8E8E93] hover:text-[#F5F5F7]'
            }`}
          >
            <IconArrowDownLeft className="w-4 h-4" />
            <span>История</span>
          </button>
        </div>

        {/* Inline Top-Up Panel */}
        {mode === 'topup' && (
          <div className="animate-stagger mt-5 pt-5 border-t border-white/[0.08] space-y-3">
            <div className="text-xs text-[#8E8E93]">Быстрый депозит</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[1000, 3000, 10000, 25000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => handleQuickTopUp(amt)}
                  className="tactile-btn h-11 rounded-xl bg-[#1B1B1F] border border-white/[0.08] font-mono-tabular text-xs font-medium text-[#F5F5F7] hover:border-white/25"
                >
                  +{amt.toLocaleString('ru-RU')} ₽
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = Math.max(100, Number(customAmount) || 0);
                if (val > 0) handleQuickTopUp(val);
              }}
              className="flex gap-2"
            >
              <input
                type="number"
                min={100}
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                className="flex-1 h-11 px-3.5 rounded-xl bg-[#0A0A0C] border border-white/[0.08] font-mono-tabular text-sm text-[#F5F5F7] focus:outline-none focus:border-white/30"
                placeholder="Своя сумма"
              />
              <button
                type="submit"
                className="tactile-btn h-11 px-5 rounded-xl bg-[#F5F5F7] text-[#0A0A0C] text-xs font-semibold whitespace-nowrap"
              >
                Зачислить
              </button>
            </form>
          </div>
        )}

        {/* Inline Withdraw Panel */}
        {mode === 'withdraw' && (
          <form onSubmit={handleWithdraw} className="animate-stagger mt-5 pt-5 border-t border-white/[0.08] space-y-3">
            <div className="text-xs text-[#8E8E93]">Направление вывода</div>
            <div className="space-y-2">
              {WITHDRAW_TARGETS.map((target) => (
                <button
                  key={target.id}
                  type="button"
                  onClick={() => {
                    onUiClick();
                    setWithdrawTarget(target.id);
                  }}
                  className={`tactile-btn w-full text-left p-3 rounded-xl border transition-colors ${
                    withdrawTarget === target.id
                      ? 'bg-[#1B1B1F] border-[#F5F5F7]/40'
                      : 'bg-[#0A0A0C] border-white/[0.08]'
                  }`}
                >
                  <div className="text-xs font-medium text-[#F5F5F7]">{target.label}</div>
                  <div className="text-[11px] text-[#8E8E93] mt-0.5">{target.note}</div>
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                min={100}
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                className="flex-1 h-11 px-3.5 rounded-xl bg-[#0A0A0C] border border-white/[0.08] font-mono-tabular text-sm text-[#F5F5F7] focus:outline-none focus:border-white/30"
              />
              <button
                type="submit"
                className="tactile-btn h-11 px-5 rounded-xl bg-[#F5F5F7] text-[#0A0A0C] text-xs font-semibold whitespace-nowrap"
              >
                Вывести
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Transaction History */}
      <section className="bg-[#131316] border border-white/[0.08] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#F5F5F7]">История операций</h2>
          <span className="font-mono-tabular text-xs text-[#8E8E93]">{transactions.length}</span>
        </div>

        {transactions.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#8E8E93]">Операций пока нет</div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {transactions.slice(0, 20).map((tx, idx) => (
              <div
                key={tx.id}
                style={{ animationDelay: `${Math.min(idx, 8) * 30}ms` }}
                className="animate-stagger px-5 py-3.5 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F5F5F7] truncate">{tx.title}</div>
                  <div className="text-xs text-[#8E8E93] mt-0.5 truncate">
                    {tx.subtitle} · <span className="font-mono-tabular">{formatDate(tx.createdAt)}</span>
                  </div>
                </div>
                <div
                  className={`font-mono-tabular text-sm font-semibold whitespace-nowrap shrink-0 ${
                    tx.amount >= 0 ? 'text-[#F5F5F7]' : 'text-[#8E8E93]'
                  }`}
                >
                  {tx.amount >= 0 ? '+' : '−'}
                  {Math.abs(tx.amount).toLocaleString('ru-RU')} ₽
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
