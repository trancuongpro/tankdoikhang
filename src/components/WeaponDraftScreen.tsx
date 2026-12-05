import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Shuffle, Swords, Volume2, VolumeX, ArrowLeft, Check, Sparkles } from 'lucide-react';
import { CATEGORY_LABELS, WEAPONS } from '../data/weapons';
import { BotIdentity, TankColorOption, WeaponDef } from '../types/game';
import { WeaponIcon } from './WeaponIcon';
import { soundEngine } from '../audio/soundEngine';

interface WeaponDraftScreenProps {
  playerName: string;
  playerColor: TankColorOption;
  botIdentity: BotIdentity;
  muted: boolean;
  onToggleMute: () => void;
  onBackToLobby: () => void;
  onStartBattle: (playerWeapons: WeaponDef[], botWeapons: WeaponDef[]) => void;
}

const MAX_WEAPONS_PER_SIDE = 20;
const MAX_REROLLS = 3;
const SCRAMBLE_DURATION_MS = 5000;

function pickRandomWeapons(count: number): WeaponDef[] {
  const pool = [...WEAPONS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

export const WeaponDraftScreen: React.FC<WeaponDraftScreenProps> = ({
  playerName,
  playerColor,
  botIdentity,
  muted,
  onToggleMute,
  onBackToLobby,
  onStartBattle,
}) => {
  const [playerPicks, setPlayerPicks] = useState<WeaponDef[]>([]);
  const [botPicks, setBotPicks] = useState<WeaponDef[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Random-only 5s scramble & max 3 re-rolls tracking
  const [hasInitialRoll, setHasInitialRoll] = useState(false);
  const [rerollsLeft, setRerollsLeft] = useState(MAX_REROLLS);
  const [isScrambling, setIsScrambling] = useState(false);
  const [scrambleProgress, setScrambleProgress] = useState(0); // 0..100
  const [scrambleSecondsLeft, setScrambleSecondsLeft] = useState(5.0);
  const [flashIds, setFlashIds] = useState<Set<number>>(new Set());
  const [previewStripWeapons, setPreviewStripWeapons] = useState<WeaponDef[]>([]);

  const scrambleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (scrambleTimerRef.current !== null) {
        window.clearInterval(scrambleTimerRef.current);
      }
    };
  }, []);

  const playerIds = useMemo(() => new Set(playerPicks.map((w) => w.id)), [playerPicks]);
  const botIds = useMemo(() => new Set(botPicks.map((w) => w.id)), [botPicks]);

  const filteredWeapons = useMemo(() => {
    if (categoryFilter === 'all') return WEAPONS;
    return WEAPONS.filter((w) => w.category === categoryFilter);
  }, [categoryFilter]);

  const handleRandomDraft = () => {
    if (isScrambling) return;
    if (hasInitialRoll && rerollsLeft <= 0) return;

    soundEngine.unlock();
    soundEngine.playUiClick();

    if (hasInitialRoll) {
      setRerollsLeft((r) => Math.max(0, r - 1));
    } else {
      setHasInitialRoll(true);
    }

    setPlayerPicks([]);
    setBotPicks([]);
    setIsScrambling(true);
    setScrambleProgress(0);
    setScrambleSecondsLeft(5.0);

    const startTime = performance.now();
    let stepCount = 0;

    if (scrambleTimerRef.current !== null) {
      window.clearInterval(scrambleTimerRef.current);
    }

    scrambleTimerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - startTime;
      const ratio = Math.min(1, elapsed / SCRAMBLE_DURATION_MS);
      setScrambleProgress(Math.round(ratio * 100));
      setScrambleSecondsLeft(Math.max(0, (SCRAMBLE_DURATION_MS - elapsed) / 1000));

      // Flash random chaotic weapon highlights across all 80 cards & bottom strip
      const nextFlash = new Set<number>();
      const sampleCount = 14;
      const previewBatch: WeaponDef[] = [];
      for (let i = 0; i < sampleCount; i++) {
        const w = WEAPONS[Math.floor(Math.random() * WEAPONS.length)];
        nextFlash.add(w.id);
        if (previewBatch.length < 10) {
          previewBatch.push(w);
        }
      }
      setFlashIds(nextFlash);
      setPreviewStripWeapons(previewBatch);

      if (stepCount % 2 === 0) {
        soundEngine.playRouletteTick(stepCount);
      }
      stepCount++;

      if (elapsed >= SCRAMBLE_DURATION_MS) {
        if (scrambleTimerRef.current !== null) {
          window.clearInterval(scrambleTimerRef.current);
          scrambleTimerRef.current = null;
        }
        const finalPlayer = pickRandomWeapons(MAX_WEAPONS_PER_SIDE);
        const finalBot = pickRandomWeapons(MAX_WEAPONS_PER_SIDE);
        setPlayerPicks(finalPlayer);
        setBotPicks(finalBot);
        setPreviewStripWeapons(finalPlayer);
        setFlashIds(new Set());
        setIsScrambling(false);
        setScrambleProgress(100);
        setScrambleSecondsLeft(0);
        soundEngine.playRouletteLock();
      }
    }, 80);
  };

  const isReady =
    !isScrambling &&
    playerPicks.length === MAX_WEAPONS_PER_SIDE &&
    botPicks.length === MAX_WEAPONS_PER_SIDE;

  const canRandom = !isScrambling && (!hasInitialRoll || rerollsLeft > 0);

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-slate-950 text-slate-100 flex flex-col p-2.5 sm:p-4 gap-2.5">
      {/* Header Status Bar */}
      <header className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            disabled={isScrambling}
            onClick={() => {
              soundEngine.playUiClick();
              onBackToLobby();
            }}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 transition-colors cursor-pointer"
            title="Quay lại chọn màu"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2">
            <span
              className="w-4 h-4 rounded border border-slate-950 shrink-0"
              style={{ backgroundColor: playerColor.primary }}
            />
            <span className="font-display font-bold text-sm sm:text-base text-white truncate max-w-[110px] sm:max-w-[160px]">
              {playerName.trim() || 'Chiến Binh'}
            </span>
            <span className="font-mono-num text-xs sm:text-sm font-bold text-amber-400">
              {playerPicks.length}/{MAX_WEAPONS_PER_SIDE}
            </span>
          </div>
        </div>

        {/* Center Status Prompt */}
        <div className="text-xs sm:text-sm font-semibold text-center px-2">
          {isScrambling ? (
            <span className="text-amber-300 flex items-center justify-center gap-1.5 animate-pulse">
              <Sparkles className="w-4 h-4 text-amber-400" />
              Đang quay ngẫu nhiên 20/80 loại đạn... ({scrambleSecondsLeft.toFixed(1)}s)
            </span>
          ) : isReady ? (
            <span className="text-emerald-400">
              Đã khóa 20 vũ khí mỗi bên — Sẵn sàng khai hỏa!
            </span>
          ) : (
            <span className="text-slate-300">
              Bấm <strong className="text-sky-400">Random 20 Vũ Khí</strong> để bốc ngẫu nhiên từ kho 80 loại đạn
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2">
            <span className="font-mono-num text-xs sm:text-sm font-bold text-sky-400">
              {botPicks.length}/{MAX_WEAPONS_PER_SIDE}
            </span>
            <span className="font-display font-bold text-sm sm:text-base text-amber-200 truncate max-w-[110px] sm:max-w-[160px]">
              {botIdentity.name}
            </span>
            <span
              className="w-4 h-4 rounded border border-slate-950 shrink-0"
              style={{ backgroundColor: botIdentity.color.primary }}
            />
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>
      </header>

      {/* Scramble Progress Bar (visible during 5s scramble) */}
      {isScrambling && (
        <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-800 shrink-0">
          <div
            className="h-full bg-gradient-to-r from-sky-400 via-amber-400 to-emerald-400 transition-all duration-75"
            style={{ width: `${scrambleProgress}%` }}
          />
        </div>
      )}

      {/* Category Filter + Random & Battle Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg border border-slate-800 overflow-x-auto max-w-full">
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setCategoryFilter(key);
              }}
              className={`px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                categoryFilter === key
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRandomDraft}
            disabled={!canRandom}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 sm:py-2 rounded-lg text-white text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer ${
              canRandom
                ? 'bg-sky-600 hover:bg-sky-500 shadow-lg shadow-sky-600/25'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
            }`}
          >
            <Shuffle className={`w-4 h-4 ${isScrambling ? 'animate-spin' : ''}`} />
            <span>
              {isScrambling
                ? `Đang Chọn... (${scrambleSecondsLeft.toFixed(1)}s)`
                : !hasInitialRoll
                ? 'Random 20 Vũ Khí'
                : rerollsLeft > 0
                ? `Random Lại (Còn ${rerollsLeft}/${MAX_REROLLS})`
                : 'Hết Lượt Chọn Lại (0/3)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isReady) return;
              soundEngine.playUiClick();
              onStartBattle(playerPicks, botPicks);
            }}
            disabled={!isReady}
            className={`flex items-center gap-1.5 px-4 py-1.5 sm:py-2 rounded-lg font-display font-bold text-xs sm:text-sm whitespace-nowrap transition-all cursor-pointer ${
              isReady
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/25'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
            }`}
          >
            <Swords className="w-4 h-4" />
            <span>VÀO TRẬN</span>
          </button>
        </div>
      </div>

      {/* 80-Weapon Browse & Scramble Highlight Grid */}
      <div className="flex-1 min-h-0 bg-slate-900/60 border border-slate-800 rounded-xl p-2 sm:p-3 overflow-y-auto weapon-scroll">
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-8 gap-2">
          {filteredWeapons.map((weapon) => {
            const pickedByPlayer = playerIds.has(weapon.id);
            const pickedByBot = botIds.has(weapon.id);
            const isFlashing = isScrambling && flashIds.has(weapon.id);
            const totalDmg = weapon.damage * (weapon.subProjectiles > 1 ? weapon.subProjectiles : 1);

            return (
              <div
                key={weapon.id}
                title={weapon.description}
                className={`relative flex flex-col justify-between p-2 rounded-lg border text-left transition-all select-none ${
                  isFlashing
                    ? 'bg-sky-500/25 border-sky-400 ring-2 ring-sky-400/70 scale-[1.03]'
                    : pickedByPlayer
                    ? 'bg-amber-500/15 border-amber-400 ring-1 ring-amber-400/50'
                    : 'bg-slate-900/90 border-slate-800/80'
                }`}
              >
                <div className="flex items-start justify-between gap-1.5 w-full">
                  <div className="w-8 h-8 rounded-md bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0">
                    <WeaponIcon weapon={weapon} size={24} />
                  </div>
                  <div className="flex items-center gap-1">
                    {pickedByPlayer && (
                      <span className="w-5 h-5 rounded bg-amber-400 text-slate-950 flex items-center justify-center">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </span>
                    )}
                    {pickedByBot && (
                      <span
                        className="w-3 h-3 rounded-sm border border-slate-950"
                        style={{ backgroundColor: botIdentity.color.primary }}
                        title={`${botIdentity.name} sở hữu`}
                      />
                    )}
                  </div>
                </div>

                <div className="mt-1.5 min-w-0">
                  <div className="text-xs font-bold text-slate-100 truncate">{weapon.name}</div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-num mt-0.5">
                    <span>
                      ST:{' '}
                      {weapon.damage === 0
                        ? '0'
                        : weapon.subProjectiles > 1
                        ? `${weapon.damage}×${weapon.subProjectiles}`
                        : totalDmg}
                    </span>
                    <span>R:{weapon.blastRadius}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Selected / Scrambling Strip Preview */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 flex items-center gap-2 shrink-0 overflow-x-auto weapon-scroll">
        <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap shrink-0">
          Kho đạn ({playerPicks.length}/20):
        </span>
        {isScrambling ? (
          <div className="flex items-center gap-1.5">
            {previewStripWeapons.map((w, idx) => (
              <div
                key={`scramble-${w.id}-${idx}`}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-950/70 border border-sky-500/60 shrink-0 animate-pulse"
              >
                <WeaponIcon weapon={w} size={16} />
                <span className="text-[11px] text-sky-200 hidden sm:inline whitespace-nowrap">{w.name}</span>
              </div>
            ))}
          </div>
        ) : playerPicks.length === 0 ? (
          <span className="text-xs text-slate-500">
            Bấm nút Random 20 Vũ Khí để hệ thống quay chọn ngẫu nhiên 20/80 loại đạn (tối đa 3 lần đổi lại)
          </span>
        ) : (
          <div className="flex items-center gap-1.5">
            {playerPicks.map((w, idx) => (
              <div
                key={`${w.id}-${idx}`}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 shrink-0"
                title={w.name}
              >
                <WeaponIcon weapon={w} size={16} />
                <span className="text-[11px] text-slate-300 hidden sm:inline whitespace-nowrap">{w.name}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
