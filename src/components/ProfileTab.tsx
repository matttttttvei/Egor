import React, { useState } from 'react';
import { AVATAR_IMAGE, PROMO_CODES } from '../data/initialData';
import { AppSettings, Transaction, UserProfile } from '../types';
import { IconCheck, IconSnow, IconTrash } from './Icons';

interface ProfileTabProps {
  profile: UserProfile;
  settings: AppSettings;
  topUpHistory: Transaction[];
  onUpdateNickname: (name: string) => void;
  onTopUp: (amount: number, method: string) => void;
  onApplyPromo: (code: string) => { ok: boolean; message: string };
  onUpdateSettings: (next: Partial<AppSettings>) => void;
  onClearCatalog: () => void;
  onResetAll: () => void;
  onUiClick: () => void;
}

type ProfileSubTab = 'topup' | 'promo' | 'settings';

const PAYMENT_METHODS = [
  { id: 'sbp', label: 'СБП · Мгновенно' },
  { id: 'card', label: 'Карта · 4409' },
  { id: 'tushkan', label: 'Фонд Тушканчика' },
];

export const ProfileTab: React.FC<ProfileTabProps> = ({
  profile,
  settings,
  topUpHistory,
  onUpdateNickname,
  onTopUp,
  onApplyPromo,
  onUpdateSettings,
  onClearCatalog,
  onResetAll,
  onUiClick,
}) => {
  const [subTab, setSubTab] = useState<ProfileSubTab>('topup');
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(profile.nickname);

  // Top-up state
  const [selectedPreset, setSelectedPreset] = useState<number>(5000);
  const [customSum, setCustomSum] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0].label);

  // Promo state
  const [promoInput, setPromoInput] = useState('');
  const [promoMessage, setPromoMessage] = useState<string | null>(null);

  // Inline confirmation states (zero window.confirm)
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const subTabs: { id: ProfileSubTab; label: string }[] = [
    { id: 'topup', label: 'Пополнения' },
    { id: 'promo', label: 'Промокоды' },
    { id: 'settings', label: 'Настройки' },
  ];

  const activeIndex = subTabs.findIndex((t) => t.id === subTab);

  const handleDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    onUiClick();
    const amt = customSum.trim() ? Math.max(100, Number(customSum) || 0) : selectedPreset;
    if (amt > 0) {
      onTopUp(amt, paymentMethod);
      setCustomSum('');
    }
  };

  const handlePromoSubmit = (codeRaw: string) => {
    const clean = codeRaw.trim().toUpperCase();
    if (!clean) return;
    onUiClick();
    const res = onApplyPromo(clean);
    setPromoMessage(res.message);
    if (res.ok) setPromoInput('');
  };

  return (
    <div className="space-y-6">
      {/* User Identity Header */}
      <section className="animate-stagger bg-[#131316] border border-white/[0.08] rounded-2xl p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 rounded-2xl overflow-hidden border border-white/[0.12] bg-[#0A0A0C] shrink-0">
            <img
              src={AVATAR_IMAGE}
              alt={profile.nickname}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0">
            {editingName ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onUiClick();
                  onUpdateNickname(nameInput.trim() || profile.nickname);
                  setEditingName(false);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="h-9 px-2.5 rounded-lg bg-[#0A0A0C] border border-white/25 text-sm text-[#F5F5F7] w-40 sm:w-52 focus:outline-none"
                  autoFocus
                />
                <button
                  type="submit"
                  className="tactile-btn w-9 h-9 rounded-lg bg-[#F5F5F7] text-[#0A0A0C] flex items-center justify-center"
                >
                  <IconCheck className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onUiClick();
                  setNameInput(profile.nickname);
                  setEditingName(true);
                }}
                className="text-left group"
              >
                <h1 className="text-lg font-semibold text-[#F5F5F7] truncate group-hover:underline underline-offset-4">
                  {profile.nickname}
                </h1>
              </button>
            )}
            <div className="flex items-center gap-2 text-xs text-[#8E8E93] font-mono-tabular mt-1">
              <span>{profile.userId}</span>
              <span aria-hidden="true">·</span>
              <span>Скидка {profile.activeDiscountPct}%</span>
            </div>
          </div>
        </div>
      </section>

      {/* Smoothly Sliding Inner Panel */}
      <section
        style={{ animationDelay: '60ms' }}
        className="animate-stagger bg-[#131316] border border-white/[0.08] rounded-2xl p-4 sm:p-5"
      >
        {/* Sliding Segmented Control */}
        <div className="relative grid grid-cols-3 p-1 rounded-xl bg-[#0A0A0C] border border-white/[0.08]">
          <div
            aria-hidden="true"
            className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-lg bg-[#F5F5F7] transition-transform duration-300"
            style={{
              transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
              transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
          {subTabs.map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  onUiClick();
                  setSubTab(tab.id);
                }}
                className={`relative z-10 h-10 text-xs sm:text-sm font-medium transition-colors duration-200 whitespace-nowrap ${
                  active ? 'text-[#0A0A0C]' : 'text-[#8E8E93] hover:text-[#F5F5F7]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Stable minimum height container prevents layout jump when switching sub-tabs */}
        <div className="mt-5 min-h-[340px] relative overflow-hidden">
          {subTab === 'topup' && (
            <div key="topup" className="animate-tab-right space-y-5">
              <form onSubmit={handleDeposit} className="space-y-4">
                <div>
                  <div className="text-xs text-[#8E8E93] mb-2">Сумма пополнения</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[1000, 5000, 15000, 50000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => {
                          onUiClick();
                          setSelectedPreset(amt);
                          setCustomSum('');
                        }}
                        className={`tactile-btn h-11 rounded-xl font-mono-tabular text-xs font-medium border transition-colors ${
                          !customSum && selectedPreset === amt
                            ? 'bg-[#F5F5F7] text-[#0A0A0C] border-[#F5F5F7]'
                            : 'bg-[#1B1B1F] text-[#F5F5F7] border-white/[0.08] hover:border-white/25'
                        }`}
                      >
                        {amt.toLocaleString('ru-RU')} ₽
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#8E8E93] mb-1.5">Своя сумма</label>
                    <input
                      type="number"
                      min={100}
                      value={customSum}
                      onChange={(e) => setCustomSum(e.target.value)}
                      placeholder="Например, 7777"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#0A0A0C] border border-white/[0.08] font-mono-tabular text-sm text-[#F5F5F7] focus:outline-none focus:border-white/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#8E8E93] mb-1.5">Способ оплаты</label>
                    <div className="flex gap-1.5">
                      {PAYMENT_METHODS.map((pm) => (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => {
                            onUiClick();
                            setPaymentMethod(pm.label);
                          }}
                          className={`tactile-btn flex-1 h-11 px-2 rounded-xl text-[11px] font-medium border truncate ${
                            paymentMethod === pm.label
                              ? 'bg-[#1B1B1F] border-white/40 text-[#F5F5F7]'
                              : 'bg-[#0A0A0C] border-white/[0.08] text-[#8E8E93]'
                          }`}
                        >
                          {pm.label.split(' · ')[0]}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="tactile-btn w-full h-12 rounded-xl bg-[#F5F5F7] text-[#0A0A0C] font-semibold text-sm hover:bg-white"
                >
                  Пополнить на {(customSum.trim() ? Number(customSum) || 0 : selectedPreset).toLocaleString('ru-RU')} ₽
                </button>
              </form>

              <div className="pt-4 border-t border-white/[0.08]">
                <div className="text-xs text-[#8E8E93] mb-2.5">Последние пополнения</div>
                {topUpHistory.length === 0 ? (
                  <div className="text-xs text-[#8E8E93]/70">Пополнений пока не было</div>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {topUpHistory.slice(0, 4).map((tx) => (
                      <div key={tx.id} className="py-2.5 flex items-center justify-between text-xs">
                        <span className="text-[#8E8E93] truncate">{tx.subtitle}</span>
                        <span className="font-mono-tabular text-[#F5F5F7] font-medium">
                          +{tx.amount.toLocaleString('ru-RU')} ₽
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {subTab === 'promo' && (
            <div key="promo" className="animate-tab-right space-y-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handlePromoSubmit(promoInput);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  placeholder="Введите промокод (например, EGOR)"
                  className="flex-1 h-12 px-3.5 rounded-xl bg-[#0A0A0C] border border-white/[0.08] font-mono-tabular text-sm uppercase text-[#F5F5F7] placeholder:normal-case focus:outline-none focus:border-white/30"
                />
                <button
                  type="submit"
                  className="tactile-btn h-12 px-5 rounded-xl bg-[#F5F5F7] text-[#0A0A0C] font-semibold text-sm whitespace-nowrap"
                >
                  Применить
                </button>
              </form>

              {promoMessage && (
                <div className="p-3.5 rounded-xl bg-[#1B1B1F] border border-white/[0.1] text-xs text-[#F5F5F7]">
                  {promoMessage}
                </div>
              )}

              <div className="space-y-2.5">
                <div className="text-xs text-[#8E8E93]">Доступные коды (нажмите для активации)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {Object.entries(PROMO_CODES).map(([code, data]) => {
                    const used = profile.usedPromos.includes(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        disabled={used}
                        onClick={() => handlePromoSubmit(code)}
                        className={`tactile-btn text-left p-3.5 rounded-xl border transition-colors ${
                          used
                            ? 'bg-[#0A0A0C]/60 border-white/[0.05] opacity-55'
                            : 'bg-[#1B1B1F] border-white/[0.08] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono-tabular text-sm font-semibold text-[#F5F5F7]">
                            {code}
                          </span>
                          <span className="font-mono-tabular text-xs text-[#8E8E93]">
                            {used ? 'Активирован' : `+${data.bonus.toLocaleString('ru-RU')} ₽`}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#8E8E93] mt-1">{data.label}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {subTab === 'settings' && (
            <div key="settings" className="animate-tab-right space-y-3">
              {/* Snow toggle */}
              <div className="p-4 rounded-xl bg-[#0A0A0C] border border-white/[0.08] flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <IconSnow className="w-4 h-4 text-[#F5F5F7]" />
                  <div>
                    <div className="text-sm font-medium text-[#F5F5F7]">Снег на фоне</div>
                    <div className="text-xs text-[#8E8E93]">Canvas-анимация 60 FPS</div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.snowEnabled}
                  onClick={() => {
                    onUiClick();
                    onUpdateSettings({ snowEnabled: !settings.snowEnabled });
                  }}
                  className={`tactile-btn w-12 h-7 rounded-full p-1 transition-colors ${
                    settings.snowEnabled ? 'bg-[#F5F5F7]' : 'bg-[#1B1B1F] border border-white/15'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full transition-transform duration-200 ${
                      settings.snowEnabled ? 'translate-x-5 bg-[#0A0A0C]' : 'translate-x-0 bg-[#8E8E93]'
                    }`}
                  />
                </button>
              </div>

              {/* Sound toggle */}
              <div className="p-4 rounded-xl bg-[#0A0A0C] border border-white/[0.08] flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-[#F5F5F7]">Тактильный звук</div>
                  <div className="text-xs text-[#8E8E93]">Механический отклик при нажатиях</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.soundEnabled}
                  onClick={() => {
                    onUpdateSettings({ soundEnabled: !settings.soundEnabled });
                  }}
                  className={`tactile-btn w-12 h-7 rounded-full p-1 transition-colors ${
                    settings.soundEnabled ? 'bg-[#F5F5F7]' : 'bg-[#1B1B1F] border border-white/15'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full transition-transform duration-200 ${
                      settings.soundEnabled ? 'translate-x-5 bg-[#0A0A0C]' : 'translate-x-0 bg-[#8E8E93]'
                    }`}
                  />
                </button>
              </div>

              {/* Compact grid toggle */}
              <div className="p-4 rounded-xl bg-[#0A0A0C] border border-white/[0.08] flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-[#F5F5F7]">Компактная сетка</div>
                  <div className="text-xs text-[#8E8E93]">Больше карточек в одном ряду</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.compactCards}
                  onClick={() => {
                    onUiClick();
                    onUpdateSettings({ compactCards: !settings.compactCards });
                  }}
                  className={`tactile-btn w-12 h-7 rounded-full p-1 transition-colors ${
                    settings.compactCards ? 'bg-[#F5F5F7]' : 'bg-[#1B1B1F] border border-white/15'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full transition-transform duration-200 ${
                      settings.compactCards ? 'translate-x-5 bg-[#0A0A0C]' : 'translate-x-0 bg-[#8E8E93]'
                    }`}
                  />
                </button>
              </div>

              {/* Clear Catalog */}
              <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => {
                      onUiClick();
                      setConfirmClear(true);
                    }}
                    className="tactile-btn flex-1 h-11 px-4 rounded-xl bg-[#1B1B1F] border border-white/[0.08] text-xs font-medium text-[#F5F5F7] flex items-center justify-center gap-2 hover:border-white/25"
                  >
                    <IconTrash className="w-3.5 h-3.5" />
                    <span>Очистить каталог</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onUiClick();
                      onClearCatalog();
                      setConfirmClear(false);
                    }}
                    className="tactile-btn flex-1 h-11 px-4 rounded-xl bg-[#F5F5F7] text-[#0A0A0C] text-xs font-semibold"
                  >
                    Подтвердить очистку
                  </button>
                )}

                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => {
                      onUiClick();
                      setConfirmReset(true);
                    }}
                    className="tactile-btn flex-1 h-11 px-4 rounded-xl bg-[#1B1B1F] border border-white/[0.08] text-xs font-medium text-[#8E8E93] hover:text-[#F5F5F7]"
                  >
                    Сбросить всё в демо
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onUiClick();
                      onResetAll();
                      setConfirmReset(false);
                    }}
                    className="tactile-btn flex-1 h-11 px-4 rounded-xl bg-[#F5F5F7] text-[#0A0A0C] text-xs font-semibold"
                  >
                    Да, сбросить профиль
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
