import React from 'react';
import { Volume2, VolumeX, Crosshair, Swords, Shield } from 'lucide-react';
import { TANK_COLORS } from '../data/tankColors';
import { BotIdentity, TankColorOption } from '../types/game';
import { soundEngine } from '../audio/soundEngine';

interface LobbyScreenProps {
  playerName: string;
  onChangePlayerName: (name: string) => void;
  selectedColor: TankColorOption;
  onSelectColor: (color: TankColorOption) => void;
  botIdentity: BotIdentity;
  muted: boolean;
  onToggleMute: () => void;
  onContinue: () => void;
}

const TankPreviewSvg: React.FC<{ color: TankColorOption; flip?: boolean; barrelAngle?: number }> = ({
  color,
  flip = false,
  barrelAngle = 35,
}) => {
  return (
    <svg
      viewBox="0 0 200 124"
      className={`w-full max-w-[205px] h-auto drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)] ${
        flip ? '-scale-x-100' : ''
      }`}
      aria-hidden="true"
    >
      {/* Ground shadow */}
      <ellipse cx="100" cy="107" rx="68" ry="8" fill="rgba(0,0,0,0.5)" />

      {/* Radio antenna whip */}
      <path d="M72 44 L64 14" stroke="#94a3b8" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="64" cy="14" r="1.8" fill="#fbbf24" />

      {/* Cannon barrel with fume extractor & slotted muzzle brake */}
      <g transform={`translate(106, 52) rotate(${-barrelAngle})`}>
        {/* Gun mantlet */}
        <rect x="-4" y="-8" width="14" height="16" rx="3" fill={color.secondary} stroke="#0f172a" strokeWidth="2.2" />
        {/* Main barrel tube */}
        <rect x="8" y="-4.5" width="60" height="9" rx="2" fill={color.barrel} stroke="#0f172a" strokeWidth="2" />
        {/* Bore evacuator (fume extractor bulge) */}
        <rect x="28" y="-6.2" width="14" height="12.4" rx="2.5" fill={color.primary} stroke="#0f172a" strokeWidth="1.8" />
        {/* Barrel shadow stripe */}
        <line x1="10" y1="2" x2="66" y2="2" stroke="#0f172a" strokeWidth="1.5" opacity="0.35" />
        {/* Slotted muzzle brake */}
        <rect x="65" y="-6.5" width="12" height="13" rx="2" fill="#334155" stroke="#0f172a" strokeWidth="2" />
        <line x1="69" y1="-4" x2="69" y2="4" stroke="#0f172a" strokeWidth="1.8" />
        <line x1="73" y1="-4" x2="73" y2="4" stroke="#0f172a" strokeWidth="1.8" />
      </g>

      {/* Commander hatch cupola */}
      <rect x="74" y="36" width="18" height="7" rx="2" fill={color.secondary} stroke="#0f172a" strokeWidth="2" />
      <rect x="78" y="33" width="10" height="4" rx="1" fill="#475569" stroke="#0f172a" strokeWidth="1.5" />

      {/* Main armored sloped turret */}
      <path
        d="M58 62 L68 42 L116 42 L134 54 L128 62 Z"
        fill={color.primary}
        stroke="#0f172a"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      {/* Turret reactive armor side plate & specular highlight */}
      <polygon points="71,45 113,45 126,53 66,53" fill={color.highlight} opacity="0.28" />
      <rect x="66" y="54" width="18" height="5" rx="1" fill={color.dark} opacity="0.55" />

      {/* Sloped hull glacis & rear engine deck */}
      <path
        d="M30 76 L42 62 L152 62 L166 76 Z"
        fill={color.secondary}
        stroke="#0f172a"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      {/* Rear engine louvers */}
      <g stroke="#0f172a" strokeWidth="1.6" opacity="0.65">
        <line x1="44" y1="66" x2="54" y2="66" />
        <line x1="43" y1="70" x2="55" y2="70" />
      </g>
      {/* Front composite reactive armor blocks */}
      <rect x="128" y="65" width="10" height="6" rx="1" fill={color.primary} stroke="#0f172a" strokeWidth="1.2" />
      <rect x="140" y="65" width="10" height="6" rx="1" fill={color.primary} stroke="#0f172a" strokeWidth="1.2" />

      {/* Mudguard side skirt */}
      <path
        d="M27 77 L169 77 L164 84 L32 84 Z"
        fill={color.dark}
        stroke="#0f172a"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {[42, 66, 90, 114, 138, 156].map((bx) => (
        <circle key={bx} cx={bx} cy="80.5" r="1.2" fill={color.highlight} opacity="0.7" />
      ))}

      {/* Caterpillar track assembly */}
      <rect x="28" y="81" width="140" height="22" rx="11" fill="#18181b" stroke="#09090b" strokeWidth="2.8" />
      {/* Track cleats */}
      {[38, 50, 62, 74, 86, 98, 110, 122, 134, 146, 158].map((tx) => (
        <rect key={tx} x={tx} y="100" width="5" height="4" rx="1" fill="#3f3f46" />
      ))}
      {/* Drive sprocket & idler wheels */}
      <circle cx="40" cy="91" r="7.5" fill="#334155" stroke="#0f172a" strokeWidth="2" />
      <circle cx="40" cy="91" r="2.8" fill={color.highlight} />
      <circle cx="156" cy="91" r="7.5" fill="#334155" stroke="#0f172a" strokeWidth="2" />
      <circle cx="156" cy="91" r="2.8" fill={color.highlight} />
      {/* 5 Road wheels */}
      {[60, 79, 98, 117, 136].map((wx) => (
        <g key={wx}>
          <circle cx={wx} cy="93" r="6.8" fill="#475569" stroke="#0f172a" strokeWidth="2" />
          <circle cx={wx} cy="93" r="2.6" fill={color.primary} stroke="#0f172a" strokeWidth="1" />
        </g>
      ))}
    </svg>
  );
};

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  playerName,
  onChangePlayerName,
  selectedColor,
  onSelectColor,
  botIdentity,
  muted,
  onToggleMute,
  onContinue,
}) => {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    soundEngine.unlock();
    soundEngine.playUiClick();
    onContinue();
  };

  return (
    <div
      className="h-[100dvh] w-full overflow-hidden bg-slate-950 text-slate-100 flex flex-col justify-between p-3 sm:p-5 lg:p-6"
      onPointerDown={() => {
        soundEngine.unlock();
        soundEngine.startMenuMusic();
      }}
    >
      {/* Top Bar */}
      <header className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 border-b border-slate-800/80 pb-2.5 sm:pb-3 shrink-0">
        {/* Modern War Neon Board */}
        <div
          className="war-neon-board relative flex items-center gap-2 sm:gap-2.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border-2 shrink-0 overflow-hidden"
          style={{
            clipPath:
              'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
          }}
        >
          {/* Subtle tactical diagonal hazard accent */}
          <div
            className="pointer-events-none absolute inset-0 opacity-15"
            style={{
              backgroundImage:
                'repeating-linear-gradient(-45deg, transparent, transparent 8px, rgba(251, 191, 36, 0.45) 8px, rgba(251, 191, 36, 0.45) 10px)',
            }}
          />
          <div className="relative w-7 h-7 sm:w-8 sm:h-8 rounded bg-red-500/15 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0 shadow-[0_0_10px_rgba(251,191,36,0.35)]">
            <Crosshair className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <h1 className="war-neon-text relative font-display text-base sm:text-xl lg:text-2xl font-black tracking-widest uppercase whitespace-nowrap">
            TANK ĐỐI KHÁNG
          </h1>
        </div>

        {/* Centered Designer Credit */}
        <div className="order-3 sm:order-2 w-full sm:w-auto flex-1 flex items-center justify-center px-2">
          <span className="text-[11px] sm:text-xs font-medium tracking-wide text-amber-200/85 bg-slate-900/75 border border-slate-800/90 px-3 py-1 rounded-md text-center whitespace-nowrap">
            Thiết Kế Trần Cường - Zalo 0907860662
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            soundEngine.unlock();
            onToggleMute();
          }}
          className="order-2 sm:order-3 flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-500 text-xs sm:text-sm font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
        >
          {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          <span className="hidden sm:inline">{muted ? 'Đang Tắt Nhạc' : 'Âm Thanh Bật'}</span>
        </button>
      </header>

      {/* Main Content Area — fits inside 100dvh without scroll on PC & Mobile Landscape */}
      <main className="flex-1 min-h-0 flex items-center justify-center py-1.5 sm:py-3">
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-5xl h-full max-h-[540px] grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:gap-4 items-stretch"
        >
          {/* Left Stage: Live Tank Preview + Matchup */}
          <section className="sm:col-span-6 bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 sm:p-4 flex flex-col justify-between relative overflow-hidden">
            {/* Subtle mountain horizon line inside hangar */}
            <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-400 shrink-0">
              <span>Đội hình xuất trận</span>
              <span>20 lượt đấu · Đồi núi ngẫu nhiên</span>
            </div>

            <div className="flex-1 min-h-0 flex items-center justify-around gap-2 py-1">
              {/* Player Tank */}
              <div className="flex flex-col items-center justify-center flex-1 min-w-0">
                <span
                  className="font-display text-xs sm:text-base font-bold text-white truncate max-w-full px-2 mb-0.5"
                  style={{ textShadow: '0 2px 6px rgba(0,0,0,0.8)' }}
                >
                  {playerName.trim() || 'Chiến Binh'}
                </span>
                <div className="w-full max-w-[140px] md:max-w-[190px]">
                  <TankPreviewSvg color={selectedColor} barrelAngle={30} />
                </div>
                <span className="text-[11px] sm:text-xs text-slate-400 mt-0.5">{selectedColor.name}</span>
              </div>

              <div className="flex flex-col items-center justify-center shrink-0 px-1">
                <Swords className="w-5 h-5 sm:w-7 sm:h-7 text-amber-400" />
                <span className="font-display text-[11px] font-bold text-amber-400 mt-0.5">VS</span>
              </div>

              {/* Bot Tank */}
              <div className="flex flex-col items-center justify-center flex-1 min-w-0">
                <span
                  className="font-display text-xs sm:text-base font-bold text-amber-300 truncate max-w-full px-2 mb-0.5"
                  style={{ textShadow: '0 2px 6px rgba(0,0,0,0.8)' }}
                >
                  {botIdentity.name}
                </span>
                <div className="w-full max-w-[140px] md:max-w-[190px]">
                  <TankPreviewSvg color={botIdentity.color} flip barrelAngle={32} />
                </div>
                <span className="text-[11px] sm:text-xs text-slate-400 mt-0.5">{botIdentity.color.name}</span>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-2 flex items-center justify-between text-[11px] sm:text-xs text-slate-400 shrink-0">
              <div className="flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-slate-400" />
                <span>Cấp độ đối thủ tự động ngẫu nhiên mỗi trận</span>
              </div>
            </div>
          </section>

          {/* Right Panel: Name Input & Color Picker */}
          <section className="sm:col-span-6 bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 sm:p-4 flex flex-col justify-between gap-2">
            <div className="space-y-2 sm:space-y-3">
              <div>
                <label htmlFor="player-name" className="block text-xs sm:text-sm font-semibold text-slate-200 mb-1">
                  Tên Chiến Xa Của Bạn
                </label>
                <input
                  id="player-name"
                  type="text"
                  maxLength={18}
                  value={playerName}
                  onChange={(e) => onChangePlayerName(e.target.value)}
                  placeholder="Nhập tên xe tank..."
                  className="w-full px-3 py-1.5 sm:py-2.5 rounded-lg bg-slate-950 border border-slate-700 focus:border-amber-400 focus:outline-none text-sm sm:text-base font-semibold text-white placeholder:text-slate-500 transition-colors"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs sm:text-sm font-semibold text-slate-200">
                    Chọn Màu Xe Tank (Cố định suốt trận)
                  </span>
                  <span className="text-xs text-amber-400 font-medium">{selectedColor.name}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                  {TANK_COLORS.map((color) => {
                    const active = color.id === selectedColor.id;
                    return (
                      <button
                        key={color.id}
                        type="button"
                        onClick={() => {
                          soundEngine.unlock();
                          soundEngine.playUiClick();
                          onSelectColor(color);
                        }}
                        className={`group flex flex-col items-center justify-center gap-1 p-1.5 sm:p-2 rounded-lg border transition-all cursor-pointer ${
                          active
                            ? 'bg-slate-800 border-amber-400 ring-2 ring-amber-400/30'
                            : 'bg-slate-950/70 border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <span
                          className="w-6 h-6 sm:w-8 sm:h-8 rounded-md border border-slate-950 shadow-inner block"
                          style={{
                            background: `linear-gradient(135deg, ${color.highlight} 0%, ${color.primary} 50%, ${color.secondary} 100%)`,
                          }}
                        />
                        <span className="text-[10px] sm:text-[11px] font-medium text-slate-300 truncate max-w-full">
                          {color.name.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-1 flex flex-col gap-2">
              <button
                type="submit"
                className="w-full py-2.5 sm:py-3 px-6 rounded-lg bg-amber-500 hover:bg-amber-400 active:translate-y-0.5 text-slate-950 font-display font-bold text-sm sm:text-lg tracking-wide shadow-lg shadow-amber-500/20 transition-all cursor-pointer whitespace-nowrap"
              >
                TIẾP TỤC CHỌN VŨ KHÍ
              </button>
            </div>
          </section>
        </form>
      </main>
    </div>
  );
};
