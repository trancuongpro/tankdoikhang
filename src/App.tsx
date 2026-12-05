import { useCallback, useEffect, useMemo, useState } from 'react';
import { TANK_COLORS, pickContrastingBotColor } from './data/tankColors';
import { pickRandomBotName } from './data/botNames';
import { BotDifficulty, BotIdentity, GamePhase, TankColorOption, WeaponDef } from './types/game';
import { LobbyScreen } from './components/LobbyScreen';
import { WeaponDraftScreen } from './components/WeaponDraftScreen';
import { BattleScreen } from './components/BattleScreen';
import { soundEngine } from './audio/soundEngine';

const DIFFICULTIES: readonly BotDifficulty[] = ['easy', 'medium', 'hard'];

function detectMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return true;
  }
  // iPadOS Safari reports MacIntel with multi-touch points
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

async function enterFullscreenLandscape(lockLandscape: boolean) {
  try {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (!document.fullscreenElement) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen();
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen();
      }
    }
  } catch {
    // Expected on iOS Safari or iframe sandboxes; CSS full-bleed viewport handles zoom smoothly
  }

  if (lockLandscape) {
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // Orientation lock unsupported on iOS Safari or desktop browsers
    }
  }
}

async function exitFullscreenSafely() {
  try {
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void>;
    };
    if (document.fullscreenElement) {
      if (doc.exitFullscreen) {
        await doc.exitFullscreen();
      } else if (doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      }
    }
  } catch {
    // Ignore errors when exiting fullscreen
  }

  try {
    if (screen.orientation && typeof screen.orientation.unlock === 'function') {
      screen.orientation.unlock();
    }
  } catch {
    // Ignore unlock failures
  }
}

function createRandomBot(playerColorId: string, excludeName?: string): BotIdentity {
  return {
    name: pickRandomBotName(excludeName),
    color: pickContrastingBotColor(playerColorId),
    difficulty: DIFFICULTIES[Math.floor(Math.random() * DIFFICULTIES.length)],
  };
}

export default function App() {
  const isMobileDevice = useMemo(() => detectMobileDevice(), []);
  const [phase, setPhase] = useState<GamePhase>('LOBBY');
  const [playerName, setPlayerName] = useState('Chiến Binh');
  const [playerColor, setPlayerColor] = useState<TankColorOption>(TANK_COLORS[0]);
  const [botIdentity, setBotIdentity] = useState<BotIdentity>(() =>
    createRandomBot(TANK_COLORS[0].id)
  );
  const [playerWeapons, setPlayerWeapons] = useState<WeaponDef[]>([]);
  const [botWeapons, setBotWeapons] = useState<WeaponDef[]>([]);
  const [matchNonce, setMatchNonce] = useState(1);
  const [muted, setMuted] = useState(false);
  const [isExpandedMode, setIsExpandedMode] = useState(false);

  // Keep PC / native fullscreen state synced if user presses Esc
  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement && !isMobileDevice) {
        setIsExpandedMode(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, [isMobileDevice]);

  // Sync Bot color so it never matches player's selected tank color
  const handleSelectColor = useCallback((color: TankColorOption) => {
    setPlayerColor(color);
    setBotIdentity((prev) =>
      prev.color.id === color.id
        ? { ...prev, color: pickContrastingBotColor(color.id) }
        : prev
    );
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  // Manage background music strictly by game phase:
  // Plays ONLY on Lobby & Weapon Select; NEVER during Battle!
  useEffect(() => {
    if (phase === 'LOBBY' || phase === 'WEAPON_SELECT') {
      soundEngine.startMenuMusic();
    } else {
      soundEngine.stopMenuMusic();
    }
  }, [phase]);

  const handleStartBattle = useCallback(
    (pWeapons: WeaponDef[], bWeapons: WeaponDef[]) => {
      soundEngine.stopMenuMusic();
      setPlayerWeapons(pWeapons);
      setBotWeapons(bWeapons);
      setMatchNonce((n) => n + 1);
      setPhase('BATTLE');

      // On Android / iOS mobile: auto-zoom full edge-to-edge & request landscape fullscreen on battle start
      if (isMobileDevice) {
        setIsExpandedMode(true);
        void enterFullscreenLandscape(true);
      } else {
        setIsExpandedMode(Boolean(document.fullscreenElement));
      }
    },
    [isMobileDevice]
  );

  const handleToggleExpand = useCallback(() => {
    setIsExpandedMode((prev) => {
      const next = !prev;
      if (next) {
        void enterFullscreenLandscape(isMobileDevice);
      } else {
        void exitFullscreenSafely();
      }
      return next;
    });
  }, [isMobileDevice]);

  // "Tái Đấu": Same Bot, exit mobile zoom/fullscreen back to normal Weapon Select
  const handleRematchSameBot = useCallback(() => {
    setIsExpandedMode(false);
    void exitFullscreenSafely();
    setBotIdentity((prev) => ({
      ...prev,
      difficulty: DIFFICULTIES[Math.floor(Math.random() * DIFFICULTIES.length)],
    }));
    setPhase('WEAPON_SELECT');
  }, []);

  // "Bot Khác": New random Vietnamese Bot + contrasting color, exit mobile zoom/fullscreen back to Weapon Select
  const handleChangeNewBot = useCallback(() => {
    setIsExpandedMode(false);
    void exitFullscreenSafely();
    setBotIdentity((prev) => createRandomBot(playerColor.id, prev.name));
    setPhase('WEAPON_SELECT');
  }, [playerColor.id]);

  if (phase === 'LOBBY') {
    return (
      <LobbyScreen
        playerName={playerName}
        onChangePlayerName={setPlayerName}
        selectedColor={playerColor}
        onSelectColor={handleSelectColor}
        botIdentity={botIdentity}
        muted={muted}
        onToggleMute={handleToggleMute}
        onContinue={() => setPhase('WEAPON_SELECT')}
      />
    );
  }

  if (phase === 'WEAPON_SELECT') {
    return (
      <WeaponDraftScreen
        key={`draft-${botIdentity.name}-${matchNonce}`}
        playerName={playerName}
        playerColor={playerColor}
        botIdentity={botIdentity}
        muted={muted}
        onToggleMute={handleToggleMute}
        onBackToLobby={() => setPhase('LOBBY')}
        onStartBattle={handleStartBattle}
      />
    );
  }

  return (
    <BattleScreen
      key={`battle-${matchNonce}`}
      playerName={playerName}
      playerColor={playerColor}
      botIdentity={botIdentity}
      initialPlayerWeapons={playerWeapons}
      initialBotWeapons={botWeapons}
      muted={muted}
      isMobileDevice={isMobileDevice}
      isExpandedMode={isExpandedMode}
      onToggleExpand={handleToggleExpand}
      onToggleMute={handleToggleMute}
      onRematchSameBot={handleRematchSameBot}
      onChangeNewBot={handleChangeNewBot}
    />
  );
}
