import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Flame,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Volume2,
  VolumeX,
  RefreshCw,
  Users,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  BotIdentity,
  TankColorOption,
  TankState,
  WeaponDef,
} from '../types/game';
import {
  BEDROCK_Y,
  GRAVITY,
  MAX_LAUNCH_SPEED,
  TerrainEngine,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  generateHillTerrain,
} from '../engine/terrain';
import { angleDegToVector, chooseBotShot, vectorToAngleDeg } from '../engine/botAI';
import { WeaponIcon } from './WeaponIcon';
import { soundEngine } from '../audio/soundEngine';

interface BattleScreenProps {
  playerName: string;
  playerColor: TankColorOption;
  botIdentity: BotIdentity;
  initialPlayerWeapons: WeaponDef[];
  initialBotWeapons: WeaponDef[];
  muted: boolean;
  isMobileDevice: boolean;
  isExpandedMode: boolean;
  onToggleExpand: () => void;
  onToggleMute: () => void;
  onRematchSameBot: () => void;
  onChangeNewBot: () => void;
}

interface ActiveProjectile {
  id: number;
  weapon: WeaponDef;
  shooter: 'player' | 'bot';
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  bouncesLeft: number;
  hasSplit: boolean;
  isSub: boolean;
  drillRemaining: number;
  shovelRemaining: number;
  pierceRemaining: number;
  fuseTimer: number; // used for holy/mine/drill settle
  armedFuse: boolean;
  donkeySmashCount?: number;
  trailColor: string;
  trail: Array<{ x: number; y: number }>;
}

type ParticleKind =
  | 'fireball'
  | 'smoke'
  | 'spark'
  | 'debris'
  | 'ember'
  | 'firework'
  | 'crystal';

interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  growth: number;
  drag: number;
  color: string;
  secondaryColor?: string;
  gravity: number;
  rot: number;
  vRot: number;
  additive?: boolean;
  strobe?: boolean;
  subBurst?: boolean;
}

interface FloatingDamage {
  id: number;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface VisualEffect {
  kind:
    | 'beam'
    | 'lightning'
    | 'shockwave'
    | 'flash'
    | 'muzzle'
    | 'crater_glow'
    | 'mushroom'
    | 'smiley'
    | 'warp';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  radius: number;
  color: string;
  secondaryColor?: string;
  life: number;
  maxLife: number;
}

type FireworkStyle = 'chrysanthemum' | 'peony' | 'willow' | 'palm' | 'strobe';

interface FireworkRocket {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  secondaryColor: string;
  style: FireworkStyle;
}

interface SkyAircraft {
  type: 'fighter' | 'helicopter';
  dir: 1 | -1; // 1 = left->right, -1 = right->left
  x: number;
  y: number;
  vx: number;
  bobPhase: number;
  rotorPhase: number;
  scale: number;
  bannerText?: string;
}

const BANNER_MESSAGES = [
  'Tank Trần Cường',
  'Chúc Chơi Vui Vẻ',
  'Không Cay Cú Nhé',
  'Nhắm Cho Chuẩn Vào',
] as const;

const TOTAL_TURNS_PER_SIDE = 20;
const TOTAL_MOVES_PER_MATCH = 6;
const MOVE_STEP_DISTANCE = 42;
const MAX_PARTICLES = 680;

export const BattleScreen: React.FC<BattleScreenProps> = ({
  playerName,
  playerColor,
  botIdentity,
  initialPlayerWeapons,
  initialBotWeapons,
  muted,
  isMobileDevice,
  isExpandedMode,
  onToggleExpand,
  onToggleMute,
  onRematchSameBot,
  onChangeNewBot,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const terrainRef = useRef<TerrainEngine | null>(null);

  // Mutable simulation state inside refs for 60fps zero-stutter loop
  const playerTankRef = useRef<TankState | null>(null);
  const botTankRef = useRef<TankState | null>(null);
  const projectilesRef = useRef<ActiveProjectile[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const damagesRef = useRef<FloatingDamage[]>([]);
  const visualFxRef = useRef<VisualEffect[]>([]);
  const fireworksRef = useRef<FireworkRocket[]>([]);
  const skyAircraftRef = useRef<SkyAircraft[]>([]);
  const shakeRef = useRef<number>(0);
  const nextIdRef = useRef<number>(1);
  const queuedShotsRef = useRef<Array<{ fireAt: number; fn: () => void }>>([]);

  // React UI state synced cleanly when turns/inputs change
  const [activeTurn, setActiveTurn] = useState<'player' | 'bot'>('player');
  const [turnPhase, setTurnPhase] = useState<'aiming' | 'firing' | 'bot_thinking' | 'game_over'>('aiming');
  const [playerShotsTaken, setPlayerShotsTaken] = useState(0);
  const [botShotsTaken, setBotShotsTaken] = useState(0);
  const [playerScore, setPlayerScore] = useState(0);
  const [botScore, setBotScore] = useState(0);
  const [playerMovesLeft, setPlayerMovesLeft] = useState(TOTAL_MOVES_PER_MATCH);
  const [botMovesLeft, setBotMovesLeft] = useState(TOTAL_MOVES_PER_MATCH);
  const [isPlayerMoving, setIsPlayerMoving] = useState(false);

  const moveTargetRef = useRef<{ player: number | null; bot: number | null }>({
    player: null,
    bot: null,
  });
  const wheelPhaseRef = useRef<{ player: number; bot: number }>({
    player: 0,
    bot: 0,
  });

  const [power, setPower] = useState(62);
  const [lastPlayerPower, setLastPlayerPower] = useState<number | null>(null);
  const [angleDeg, setAngleDeg] = useState(45);
  const [playerWeapons, setPlayerWeapons] = useState<WeaponDef[]>(initialPlayerWeapons);
  const [botWeapons, setBotWeapons] = useState<WeaponDef[]>(initialBotWeapons);
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponDef>(initialPlayerWeapons[0]);
  const [weaponDrawerOpen, setWeaponDrawerOpen] = useState(false);

  const [winnerInfo, setWinnerInfo] = useState<{
    winner: 'player' | 'bot' | 'tie';
    title: string;
  } | null>(null);

  const dialRef = useRef<HTMLDivElement | null>(null);
  const isDraggingDialRef = useRef(false);
  const isDraggingCanvasRef = useRef(false);

  // Synced refs so the 60fps RAF loop never tears down on slider/dial drags
  const activeTurnRef = useRef(activeTurn);
  const turnPhaseRef = useRef(turnPhase);
  const angleRef = useRef(angleDeg);
  const powerRef = useRef(power);
  const winnerInfoRef = useRef(winnerInfo);

  useEffect(() => {
    activeTurnRef.current = activeTurn;
  }, [activeTurn]);
  useEffect(() => {
    turnPhaseRef.current = turnPhase;
  }, [turnPhase]);
  useEffect(() => {
    angleRef.current = angleDeg;
  }, [angleDeg]);
  useEffect(() => {
    powerRef.current = power;
  }, [power]);
  useEffect(() => {
    winnerInfoRef.current = winnerInfo;
  }, [winnerInfo]);

  const displayPlayerName = useMemo(() => playerName.trim() || 'Chiến Binh', [playerName]);

  // Pre-render sky & layered mountain silhouettes once for ultra-fast mobile/PC rendering
  const buildStaticBackdrop = useCallback(() => {
    const bg = document.createElement('canvas');
    bg.width = WORLD_WIDTH;
    bg.height = WORLD_HEIGHT;
    const ctx = bg.getContext('2d')!;

    // Deep atmospheric mountain sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
    sky.addColorStop(0, '#091124');
    sky.addColorStop(0.32, '#162d4c');
    sky.addColorStop(0.68, '#2d587f');
    sky.addColorStop(1, '#78a5be');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Subtle stars high in twilight sky
    ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
    for (let i = 0; i < 42; i++) {
      const sx = (i * 197 + 43) % WORLD_WIDTH;
      const sy = (i * 89 + 19) % 160;
      const sr = i % 3 === 0 ? 1.4 : 0.85;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm alpine sun glow behind distant peaks
    const sunGrad = ctx.createRadialGradient(980, 128, 10, 980, 128, 130);
    sunGrad.addColorStop(0, 'rgba(254, 243, 199, 0.85)');
    sunGrad.addColorStop(0.3, 'rgba(253, 224, 71, 0.24)');
    sunGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(980, 128, 130, 0, Math.PI * 2);
    ctx.fill();

    // Distant jagged alpine mountain range (Layer 1)
    ctx.fillStyle = 'rgba(23, 39, 64, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, WORLD_HEIGHT);
    for (let x = 0; x <= WORLD_WIDTH; x += 16) {
      const ridge = 1 - Math.abs(Math.sin(x * 0.0048 + 0.6));
      const y = 268 - ridge * 68 + Math.sin(x * 0.014) * 18 + Math.cos(x * 0.032) * 6;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(WORLD_WIDTH, WORLD_HEIGHT);
    ctx.closePath();
    ctx.fill();

    // Soft valley mist between Layer 1 and Layer 2
    const mist1 = ctx.createLinearGradient(0, 250, 0, 390);
    mist1.addColorStop(0, 'rgba(186, 230, 253, 0)');
    mist1.addColorStop(0.55, 'rgba(186, 230, 253, 0.14)');
    mist1.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = mist1;
    ctx.fillRect(0, 250, WORLD_WIDTH, 140);

    // Mid-distance rugged mountain ridge (Layer 2)
    ctx.fillStyle = 'rgba(17, 29, 48, 0.68)';
    ctx.beginPath();
    ctx.moveTo(0, WORLD_HEIGHT);
    for (let x = 0; x <= WORLD_WIDTH; x += 14) {
      const ridge = 1 - Math.abs(Math.sin(x * 0.0072 + 2.5));
      const y = 335 - ridge * 54 + Math.cos(x * 0.019) * 15 + Math.sin(x * 0.045) * 5;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(WORLD_WIDTH, WORLD_HEIGHT);
    ctx.closePath();
    ctx.fill();

    // Closer pine-shadowed foothills (Layer 3)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
    ctx.beginPath();
    ctx.moveTo(0, WORLD_HEIGHT);
    for (let x = 0; x <= WORLD_WIDTH; x += 14) {
      const y = 392 + Math.sin(x * 0.009 + 4.1) * 32 + Math.cos(x * 0.025) * 12;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(WORLD_WIDTH, WORLD_HEIGHT);
    ctx.closePath();
    ctx.fill();

    // Soft layered clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
    const cloudCoords = [
      [180, 92, 68],
      [228, 86, 48],
      [530, 74, 78],
      [588, 80, 54],
      [840, 142, 62],
    ];
    for (const [cx, cy, cr] of cloudCoords) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, cr, cr * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    bgCanvasRef.current = bg;
  }, []);

  // Initialize Match: stop menu music, build random terrain, place tanks
  useEffect(() => {
    soundEngine.stopMenuMusic();
    soundEngine.stopVictoryMusic();
    buildStaticBackdrop();

    const terrain = generateHillTerrain();
    terrainRef.current = terrain;

    const pX = 135 + Math.random() * 145;
    const bX = WORLD_WIDTH - (135 + Math.random() * 145);
    const pY = terrain.getSurfaceY(pX);
    const bY = terrain.getSurfaceY(bX);

    playerTankRef.current = {
      owner: 'player',
      name: displayPlayerName,
      color: playerColor,
      x: pX,
      y: pY,
      vx: 0,
      vy: 0,
      slopeAngle: terrain.getSurfaceSlope(pX, pY),
      barrelAngle: 45,
      power: 62,
      score: 0,
      movesLeft: TOTAL_MOVES_PER_MATCH,
      remainingWeapons: [...initialPlayerWeapons],
      recoil: 0,
    };

    botTankRef.current = {
      owner: 'bot',
      name: botIdentity.name,
      color: botIdentity.color,
      x: bX,
      y: bY,
      vx: 0,
      vy: 0,
      slopeAngle: terrain.getSurfaceSlope(bX, bY),
      barrelAngle: -45,
      power: 60,
      score: 0,
      movesLeft: TOTAL_MOVES_PER_MATCH,
      remainingWeapons: [...initialBotWeapons],
      recoil: 0,
    };

    return () => {
      soundEngine.stopVictoryMusic();
    };
  }, [
    botIdentity,
    buildStaticBackdrop,
    displayPlayerName,
    initialBotWeapons,
    initialPlayerWeapons,
    playerColor,
  ]);

  // Keep player tank barrelAngle/power synced to user UI sliders
  useEffect(() => {
    if (playerTankRef.current && activeTurn === 'player' && turnPhase === 'aiming') {
      playerTankRef.current.barrelAngle = angleDeg;
      playerTankRef.current.power = power;
    }
  }, [angleDeg, power, activeTurn, turnPhase]);

  const pushParticle = useCallback((p: Particle) => {
    const arr = particlesRef.current;
    if (arr.length >= MAX_PARTICLES) {
      arr.shift();
    }
    arr.push(p);
  }, []);

  const spawnParticles = useCallback(
    (
      x: number,
      y: number,
      count: number,
      color: string,
      speedMax = 220,
      gravity = 280,
      sizeMax = 5,
      kind: ParticleKind = 'spark'
    ) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 25 + Math.random() * speedMax;
        const maxLife =
          kind === 'smoke' ? 0.65 + Math.random() * 0.6 : 0.28 + Math.random() * 0.42;
        pushParticle({
          kind,
          x,
          y,
          prevX: x,
          prevY: y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - (kind === 'smoke' ? 24 : 30),
          life: maxLife,
          maxLife,
          size: (kind === 'smoke' ? 3.5 : 1.6) + Math.random() * sizeMax,
          growth: kind === 'smoke' ? 14 : 0,
          drag: kind === 'smoke' ? 2.2 : 1.8,
          color,
          gravity,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 8,
          additive: kind === 'fireball' || kind === 'spark' || kind === 'ember',
        });
      }
    },
    [pushParticle]
  );

  const spawnMuzzleBlast = useCallback(
    (x: number, y: number, dx: number, dy: number, tankGroundX: number, tankGroundY: number, weapon: WeaponDef) => {
      const heavy = weapon.blastRadius >= 40 || weapon.category === 'rocket';
      const muzzleScale = heavy ? 1.25 : 0.85;

      // Bright directional cannon flash + ambient illumination bloom
      visualFxRef.current.push({
        kind: 'muzzle',
        x1: x,
        y1: y,
        x2: x + dx * 38 * muzzleScale,
        y2: y + dy * 38 * muzzleScale,
        radius: 15 * muzzleScale,
        color: '#fef08a',
        secondaryColor: weapon.primaryColor,
        life: 0.13,
        maxLife: 0.13,
      });
      visualFxRef.current.push({
        kind: 'flash',
        x1: x,
        y1: y,
        x2: x,
        y2: y,
        radius: 44 * muzzleScale,
        color: '#fde68a',
        life: 0.11,
        maxLife: 0.11,
      });

      // Hot muzzle sparks & gunsmoke jetting forward + side muzzle brake vents
      const baseAng = Math.atan2(dy, dx);
      const sparkCount = heavy ? 14 : 8;
      for (let i = 0; i < sparkCount; i++) {
        const isVent = i < 4;
        const ventSign = i % 2 === 0 ? 1 : -1;
        const ang = isVent
          ? baseAng + ventSign * (Math.PI * 0.48 + Math.random() * 0.25)
          : baseAng + (Math.random() - 0.5) * 0.42;
        const spd = (isVent ? 160 : 250) + Math.random() * 240;
        const maxLife = 0.16 + Math.random() * 0.22;
        pushParticle({
          kind: 'spark',
          x,
          y,
          prevX: x,
          prevY: y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: maxLife,
          maxLife,
          size: 1.8 + Math.random() * 1.8,
          growth: 0,
          drag: 4.5,
          color: Math.random() < 0.45 ? '#ffffff' : '#fbbf24',
          secondaryColor: weapon.primaryColor,
          gravity: 160,
          rot: 0,
          vRot: 0,
          additive: true,
        });
      }

      // High-pressure cordite gunsmoke
      const smokeCount = heavy ? 8 : 4;
      for (let i = 0; i < smokeCount; i++) {
        const ang = baseAng + (Math.random() - 0.5) * 0.85;
        const spd = 45 + Math.random() * 115;
        const maxLife = 0.55 + Math.random() * 0.55;
        const shade = 145 + Math.floor(Math.random() * 55);
        pushParticle({
          kind: 'smoke',
          x: x + dx * 4,
          y: y + dy * 4,
          prevX: x,
          prevY: y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 15,
          life: maxLife,
          maxLife,
          size: 5 + Math.random() * 6,
          growth: 18,
          drag: 3.4,
          color: `rgb(${shade}, ${shade - 4}, ${shade - 8})`,
          gravity: -28,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 2,
        });
      }

      // Ground concussion dust kick-up under tank treads for heavy cannons
      if (heavy) {
        for (let i = 0; i < 6; i++) {
          const side = i < 3 ? -1 : 1;
          const maxLife = 0.45 + Math.random() * 0.35;
          pushParticle({
            kind: 'smoke',
            x: tankGroundX + side * (10 + Math.random() * 16),
            y: tankGroundY - 2,
            prevX: tankGroundX,
            prevY: tankGroundY - 2,
            vx: side * (35 + Math.random() * 55),
            vy: -12 - Math.random() * 28,
            life: maxLife,
            maxLife,
            size: 4.5 + Math.random() * 4.5,
            growth: 14,
            drag: 3.2,
            color: 'rgba(148, 134, 114, 0.72)',
            gravity: -14,
            rot: 0,
            vRot: 0,
          });
        }
      }
    },
    [pushParticle]
  );

  const applyExplosion = useCallback(
    (x: number, y: number, weapon: WeaponDef, shooter: 'player' | 'bot', radiusOverride?: number, dmgOverride?: number) => {
      const terrain = terrainRef.current;
      const pTank = playerTankRef.current;
      const bTank = botTankRef.current;
      if (!terrain || !pTank || !bTank) return;

      const blastR = radiusOverride ?? weapon.blastRadius;
      const baseDmg = dmgOverride ?? weapon.damage;
      const theme = weapon.explosionTheme;
      const scale = Math.max(0.55, blastR / 42);

      const scorchMap: Record<WeaponDef['explosionTheme'], string> = {
        fire: 'rgba(12, 8, 6, 0.85)',
        holy: 'rgba(217, 119, 6, 0.72)',
        ice: 'rgba(56, 189, 248, 0.72)',
        toxic: 'rgba(77, 124, 15, 0.82)',
        void: 'rgba(76, 29, 149, 0.88)',
        electric: 'rgba(14, 116, 144, 0.82)',
        nuke: 'rgba(10, 10, 8, 0.94)',
        confetti: 'rgba(190, 24, 93, 0.65)',
        earth: 'rgba(24, 16, 10, 0.86)',
      };

      const terrainAction = weapon.terrainAction ?? 'carve';
      const isAddingDirt =
        terrainAction === 'add_small' ||
        terrainAction === 'add_medium' ||
        terrainAction === 'add_large';

      if (isAddingDirt) {
        terrain.addDirtMound(x, y, blastR, weapon.primaryColor, weapon.secondaryColor);
        // Lift any tank overlapped by newly raised mound cleanly to its crest
        for (const t of [pTank, bTank]) {
          if (Math.abs(t.x - x) <= blastR + 18) {
            const topY = terrain.getSurfaceY(t.x, 0);
            if (topY < t.y) {
              t.y = topY;
              t.vy = 0;
            }
          }
        }
      } else {
        terrain.carveCrater(x, y, blastR, scorchMap[theme]);
      }

      soundEngine.playWeaponExplosion(weapon);

      // Screen shake scaled realistically to warhead yield
      shakeRef.current = Math.min(18, Math.max(shakeRef.current, blastR * 0.22));

      // 1. Instant Blinding Detonation Flash
      const flashColor =
        theme === 'ice'
          ? '#e0f2fe'
          : theme === 'toxic'
          ? '#d9f99d'
          : theme === 'electric'
          ? '#bae6fd'
          : theme === 'void'
          ? '#e879f9'
          : theme === 'holy'
          ? '#fef9c3'
          : '#fffbeb';

      visualFxRef.current.push({
        kind: 'flash',
        x1: x,
        y1: y,
        x2: x,
        y2: y,
        radius: blastR * 2.55,
        color: flashColor,
        secondaryColor: weapon.primaryColor,
        life: 0.22,
        maxLife: 0.22,
      });

      // 2. Cooling Molten Crater Rim Glow
      if (theme === 'fire' || theme === 'earth' || theme === 'nuke' || theme === 'holy') {
        visualFxRef.current.push({
          kind: 'crater_glow',
          x1: x,
          y1: y,
          x2: x,
          y2: y,
          radius: blastR * 1.05,
          color: theme === 'holy' ? '#fde047' : '#f97316',
          life: 1.5,
          maxLife: 1.5,
        });
      }

      // 3. Double Supersonic Air Pressure Shockwaves
      visualFxRef.current.push({
        kind: 'shockwave',
        x1: x,
        y1: y,
        x2: x,
        y2: y,
        radius: blastR * 2.15,
        color: 'rgba(248, 250, 252, 0.9)',
        life: 0.36,
        maxLife: 0.36,
      });
      visualFxRef.current.push({
        kind: 'shockwave',
        x1: x,
        y1: y,
        x2: x,
        y2: y,
        radius: blastR * 1.45,
        color: weapon.primaryColor,
        life: 0.28,
        maxLife: 0.28,
      });

      // 4. Rising Tactical Mushroom Column for heavy ordnance (nuke, holy, dynamite, quake, meteor)
      if (blastR >= 58 || theme === 'nuke') {
        visualFxRef.current.push({
          kind: 'mushroom',
          x1: x,
          y1: y,
          x2: x,
          y2: y - blastR * 2.1,
          radius: blastR * 0.92,
          color: theme === 'holy' ? '#fef08a' : theme === 'nuke' ? '#f97316' : '#fb923c',
          secondaryColor: theme === 'nuke' ? '#3f3f46' : '#27272a',
          life: 1.65,
          maxLife: 1.65,
        });
      }

      // 5. Electric jagged discharge tendrils for electric/void impacts
      if (theme === 'electric' || theme === 'void') {
        const boltCount = Math.min(8, Math.max(4, Math.round(scale * 5)));
        for (let i = 0; i < boltCount; i++) {
          const ang = (i / boltCount) * Math.PI * 2 + Math.random() * 0.5;
          const len = blastR * (1.1 + Math.random() * 0.95);
          visualFxRef.current.push({
            kind: 'lightning',
            x1: x,
            y1: y,
            x2: x + Math.cos(ang) * len,
            y2: y + Math.sin(ang) * len,
            radius: 2.8,
            color: theme === 'void' ? '#e879f9' : '#bae6fd',
            life: 0.24,
            maxLife: 0.24,
          });
        }
      }

      // 6. Multi-Stage Combat Particles: Fireballs + Shrapnel Sparks + Tumbling Debris + Billowing Smoke + Embers
      const fireballCount = Math.min(24, Math.max(7, Math.round(blastR * 0.34)));
      for (let i = 0; i < fireballCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (20 + Math.random() * blastR * 2.5) * 0.9;
        const maxLife = 0.28 + Math.random() * 0.34;
        const coreColor =
          theme === 'ice'
            ? '#cffafe'
            : theme === 'toxic'
            ? '#bef264'
            : theme === 'void'
            ? '#c084fc'
            : theme === 'electric'
            ? '#7dd3fc'
            : i % 3 === 0
            ? '#fff7ed'
            : i % 3 === 1
            ? '#fbbf24'
            : '#f97316';
        const coolColor =
          theme === 'ice'
            ? '#0284c7'
            : theme === 'toxic'
            ? '#4d7c0f'
            : theme === 'void'
            ? '#581c87'
            : theme === 'electric'
            ? '#0369a1'
            : '#b91c1c';
        pushParticle({
          kind: 'fireball',
          x: x + (Math.random() - 0.5) * blastR * 0.4,
          y: y + (Math.random() - 0.5) * blastR * 0.4,
          prevX: x,
          prevY: y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 35,
          life: maxLife,
          maxLife,
          size: (7 + Math.random() * 10) * Math.min(1.5, scale),
          growth: 26 * scale,
          drag: 3.8,
          color: coreColor,
          secondaryColor: coolColor,
          gravity: -40,
          rot: 0,
          vRot: 0,
          additive: true,
        });
      }

      // Incandescent velocity-streaked shrapnel sparks
      const sparkCount = Math.min(34, Math.max(10, Math.round(blastR * 0.58)));
      const confettiPalette = ['#f43f5e', '#fde047', '#38bdf8', '#4ade80', '#c084fc', '#fb923c'];
      for (let i = 0; i < sparkCount; i++) {
        const upBias = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.45;
        const spd = (140 + Math.random() * 340) * Math.min(1.45, Math.max(0.7, scale));
        const maxLife = 0.35 + Math.random() * 0.48;
        const sparkCol =
          theme === 'confetti'
            ? confettiPalette[i % confettiPalette.length]
            : theme === 'ice'
            ? '#e0f2fe'
            : theme === 'toxic'
            ? '#d9f99d'
            : theme === 'electric'
            ? '#7dd3fc'
            : theme === 'void'
            ? '#f472b6'
            : i % 2 === 0
            ? '#fef08a'
            : '#fb923c';
        pushParticle({
          kind: theme === 'ice' ? 'crystal' : 'spark',
          x,
          y,
          prevX: x,
          prevY: y,
          vx: Math.cos(upBias) * spd,
          vy: Math.sin(upBias) * spd,
          life: maxLife,
          maxLife,
          size: 1.6 + Math.random() * 2.2,
          growth: 0,
          drag: 2.3,
          color: sparkCol,
          secondaryColor: weapon.primaryColor,
          gravity: theme === 'ice' ? 420 : 390,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 14,
          additive: theme !== 'ice',
        });
      }

      // Jagged flying rock, soil clods & hot metal fragments
      const debrisCount = Math.min(18, Math.max(5, Math.round(blastR * 0.28)));
      for (let i = 0; i < debrisCount; i++) {
        const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.15;
        const spd = (110 + Math.random() * 250) * Math.min(1.4, Math.max(0.7, scale));
        const maxLife = 0.65 + Math.random() * 0.65;
        const col =
          theme === 'ice'
            ? '#7dd3fc'
            : theme === 'toxic'
            ? '#3f6212'
            : i % 3 === 0
            ? '#57534e'
            : i % 3 === 1
            ? '#44403c'
            : '#78350f';
        pushParticle({
          kind: 'debris',
          x: x + (Math.random() - 0.5) * blastR * 0.3,
          y: y + (Math.random() - 0.5) * blastR * 0.2,
          prevX: x,
          prevY: y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 45,
          life: maxLife,
          maxLife,
          size: 2.5 + Math.random() * 4.2,
          growth: 0,
          drag: 0.7,
          color: col,
          gravity: 560,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 16,
        });
      }

      // Billowing dark battlefield smoke plume (rises and expands)
      const smokeCount = Math.min(20, Math.max(6, Math.round(blastR * 0.3)));
      for (let i = 0; i < smokeCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 25 + Math.random() * blastR * 1.45;
        const maxLife = 0.9 + Math.random() * 1.05;
        const gray = 28 + Math.floor(Math.random() * 42);
        const smokeCol =
          theme === 'toxic'
            ? 'rgba(101, 163, 13, 0.78)'
            : theme === 'ice'
            ? 'rgba(186, 230, 253, 0.65)'
            : theme === 'holy'
            ? 'rgba(254, 240, 138, 0.5)'
            : theme === 'void'
            ? 'rgba(59, 7, 100, 0.78)'
            : `rgba(${gray}, ${gray}, ${gray + 4}, 0.82)`;
        pushParticle({
          kind: 'smoke',
          x: x + (Math.random() - 0.5) * blastR * 0.55,
          y: y + (Math.random() - 0.5) * blastR * 0.4,
          prevX: x,
          prevY: y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd * 0.6 - 35,
          life: maxLife,
          maxLife,
          size: (7 + Math.random() * 8) * Math.min(1.45, scale),
          growth: 22 * Math.min(1.4, scale),
          drag: 2.4,
          color: smokeCol,
          gravity: -42,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 1.5,
        });
      }

      // Rising hot embers inside the smoke column
      const emberCount = Math.min(14, Math.max(4, Math.round(blastR * 0.2)));
      for (let i = 0; i < emberCount; i++) {
        const maxLife = 0.9 + Math.random() * 0.9;
        pushParticle({
          kind: 'ember',
          x: x + (Math.random() - 0.5) * blastR * 0.7,
          y: y + (Math.random() - 0.5) * blastR * 0.35,
          prevX: x,
          prevY: y,
          vx: (Math.random() - 0.5) * 65,
          vy: -45 - Math.random() * 85,
          life: maxLife,
          maxLife,
          size: 1.5 + Math.random() * 2,
          growth: 0,
          drag: 1.2,
          color: theme === 'ice' ? '#bae6fd' : theme === 'toxic' ? '#bef264' : '#fb923c',
          gravity: -22,
          rot: 0,
          vRot: 0,
          additive: true,
        });
      }

      // Special Tank Teleport / Leap-Attack movement to impact coordinate
      const kbMode = weapon.knockbackMode ?? 'none';
      if (kbMode === 'teleport_self' || kbMode === 'leap_self') {
        const mover = shooter === 'player' ? pTank : bTank;
        const clampedX = Math.max(36, Math.min(WORLD_WIDTH - 36, x));
        const destY = terrain.getSurfaceY(clampedX, Math.max(0, y - 28));
        visualFxRef.current.push({
          kind: 'warp',
          x1: mover.x,
          y1: mover.y - 14,
          x2: clampedX,
          y2: Math.min(destY, WORLD_HEIGHT - 8) - 14,
          radius: 22,
          color: weapon.secondaryColor,
          secondaryColor: weapon.primaryColor,
          life: 0.45,
          maxLife: 0.45,
        });
        spawnParticles(mover.x, mover.y - 12, 12, weapon.secondaryColor, 180, 80, 3, 'spark');
        mover.x = clampedX;
        mover.y = destY < WORLD_HEIGHT ? destY : Math.min(y, WORLD_HEIGHT - 6);
        mover.vx = 0;
        mover.vy = 0;
        spawnParticles(mover.x, mover.y - 12, 16, weapon.secondaryColor, 210, 110, 3.5, 'spark');
      }

      // Check splash damage & knockback impulses on BOTH tanks
      const tanks: TankState[] = [pTank, bTank];
      const hitRadius = blastR + 24;
      const kbRadius = blastR + 48;

      for (const tank of tanks) {
        const tankCenterY = tank.y - 12;
        const dist = Math.hypot(tank.x - x, tankCenterY - y);

        // Apply knockback / launch / pull impulse
        if (
          (kbMode === 'push_away' || kbMode === 'pull_in' || kbMode === 'launch_up') &&
          dist <= kbRadius
        ) {
          const kbFalloff = Math.max(0.35, 1 - (dist / kbRadius) * 0.65);
          const kbForce = (weapon.knockbackForce ?? 300) * kbFalloff;
          const dirX = Math.sign(tank.x - x) || (tank.owner === 'player' ? -1 : 1);
          if (kbMode === 'pull_in') {
            tank.vx += -dirX * kbForce * 0.92;
            tank.vy -= kbForce * 0.44;
            tank.y -= 3;
          } else if (kbMode === 'push_away') {
            tank.vx += dirX * kbForce * 0.95;
            tank.vy -= kbForce * 0.48;
            tank.y -= 3;
          } else if (kbMode === 'launch_up') {
            tank.vx += dirX * kbForce * 0.72;
            tank.vy -= kbForce * 0.95;
            tank.y -= 4;
          }
        }

        if (baseDmg > 0 && dist <= hitRadius) {
          const falloff = Math.max(0.28, 1 - (dist / hitRadius) * 0.72);
          const dmg = Math.max(3, Math.round(baseDmg * falloff));

          const isOpponent = tank.owner !== shooter;
          if (isOpponent) {
            if (shooter === 'player') {
              pTank.score += dmg;
              setPlayerScore(pTank.score);
            } else {
              bTank.score += dmg;
              setBotScore(bTank.score);
            }
            soundEngine.playDamageHit(dmg);
            damagesRef.current.push({
              id: nextIdRef.current++,
              x: tank.x + (Math.random() * 14 - 7),
              y: tank.y - 42,
              vy: -52,
              text: `+${dmg}`,
              color: '#fde047',
              life: 1.55,
              maxLife: 1.55,
            });
          } else {
            // Self-hit penalty: hitting yourself deducts points directly from your own score!
            if (shooter === 'player') {
              pTank.score -= dmg;
              setPlayerScore(pTank.score);
            } else {
              bTank.score -= dmg;
              setBotScore(bTank.score);
            }
            soundEngine.playSelfHitPenalty();
            damagesRef.current.push({
              id: nextIdRef.current++,
              x: tank.x + (Math.random() * 14 - 7),
              y: tank.y - 42,
              vy: -46,
              text: `-${dmg}`,
              color: '#f87171',
              life: 1.45,
              maxLife: 1.45,
            });
          }
        }
      }
    },
    [pushParticle, spawnParticles]
  );

  // Fire a weapon (used by both Player and Bot)
  const fireWeaponFromTank = useCallback(
    (tank: TankState, weapon: WeaponDef, deg: number, pwr: number) => {
      const terrain = terrainRef.current;
      const pTank = playerTankRef.current;
      const bTank = botTankRef.current;
      if (!terrain || !pTank || !bTank) return;

      const enemy = tank.owner === 'player' ? bTank : pTank;
      const { dx, dy } = angleDegToVector(deg);
      const originX = tank.x + dx * 32;
      const originY = tank.y - 19 + dy * 32;
      // Uniform launch velocity strictly controlled by user/bot power (0..100)
      const baseSpeed = (Math.max(5, pwr) / 100) * MAX_LAUNCH_SPEED;

      tank.recoil = 1;
      soundEngine.playWeaponFire(weapon.soundProfile, weapon.id);
      spawnMuzzleBlast(originX, originY, dx, dy, tank.x, tank.y, weapon);

      // Instant Laser Beam weapon
      if (weapon.behavior === 'laser') {
        let rx = originX;
        let ry = originY;
        let pierceLeft = 75;
        let hitX = originX + dx * 1200;
        let hitY = originY + dy * 1200;

        for (let step = 0; step < 300; step++) {
          rx += dx * 5;
          ry += dy * 5;
          if (rx < 0 || rx >= WORLD_WIDTH || ry < -200 || ry >= WORLD_HEIGHT) {
            hitX = rx;
            hitY = ry;
            break;
          }
          if (Math.hypot(rx - enemy.x, ry - (enemy.y - 12)) < 22) {
            hitX = rx;
            hitY = ry;
            applyExplosion(hitX, hitY, weapon, tank.owner);
            break;
          }
          if (terrain.isSolid(rx, ry)) {
            terrain.carveCrater(rx, ry, 10, 'rgba(34,211,238,0.75)');
            if (Math.random() < 0.45) {
              spawnParticles(rx, ry, 2, '#7dd3fc', 180, 260, 2.5, 'spark');
            }
            pierceLeft -= 5;
            if (pierceLeft <= 0) {
              hitX = rx;
              hitY = ry;
              applyExplosion(hitX, hitY, weapon, tank.owner);
              break;
            }
          }
        }

        visualFxRef.current.push({
          kind: 'beam',
          x1: originX,
          y1: originY,
          x2: hitX,
          y2: hitY,
          radius: 10,
          color: weapon.primaryColor,
          secondaryColor: '#ffffff',
          life: 0.42,
          maxLife: 0.42,
        });
        return;
      }

      // Rapid burst multi-shot firearms, boomerangs, dual-homing & missile swarms
      if (
        weapon.behavior === 'dualpistol' ||
        weapon.behavior === 'uziburst' ||
        weapon.behavior === 'minigun' ||
        weapon.behavior === 'flamethrower' ||
        weapon.behavior === 'boomerang' ||
        weapon.behavior === 'dualhoming' ||
        weapon.behavior === 'swarm'
      ) {
        const count = weapon.subProjectiles;
        const interval =
          weapon.behavior === 'dualpistol'
            ? 110
            : weapon.behavior === 'dualhoming'
            ? 145
            : weapon.behavior === 'boomerang'
            ? 120
            : weapon.behavior === 'uziburst' || weapon.behavior === 'swarm'
            ? 60
            : weapon.behavior === 'minigun'
            ? 55
            : 75;
        const now = performance.now();

        for (let i = 0; i < count; i++) {
          const spawnOne = () => {
            const spreadDeg =
              weapon.behavior === 'dualpistol'
                ? (Math.random() - 0.5) * 1.4
                : weapon.behavior === 'dualhoming'
                ? (i === 0 ? -4 : 4)
                : weapon.behavior === 'boomerang'
                ? (i - 1) * 3.2
                : weapon.behavior === 'flamethrower' || weapon.behavior === 'swarm'
                ? (Math.random() - 0.5) * 8.5
                : (Math.random() - 0.5) * 4.5;
            const vec = angleDegToVector(deg + spreadDeg);
            const curOriginX = tank.x + vec.dx * 32;
            const curOriginY = tank.y - 19 + vec.dy * 32;
            const spd = baseSpeed;
            if (i > 0) {
              soundEngine.playWeaponFire(weapon.soundProfile, weapon.id);
              tank.recoil = 0.7;
              spawnMuzzleBlast(curOriginX, curOriginY, vec.dx, vec.dy, tank.x, tank.y, weapon);
            }
            projectilesRef.current.push({
              id: nextIdRef.current++,
              weapon,
              shooter: tank.owner,
              x: curOriginX,
              y: curOriginY,
              vx: vec.dx * spd,
              vy: vec.dy * spd,
              age: 0,
              bouncesLeft: 0,
              hasSplit: true,
              isSub: true,
              drillRemaining: 0,
              shovelRemaining: 0,
              pierceRemaining: 0,
              fuseTimer: 0,
              armedFuse: false,
              trailColor: weapon.primaryColor,
              trail: [{ x: curOriginX, y: curOriginY }],
            });
          };

          if (i === 0) {
            spawnOne();
          } else {
            queuedShotsRef.current.push({
              fireAt: now + i * interval,
              fn: spawnOne,
            });
          }
        }
        return;
      }

      // Shotgun spread (4 pellets) & Tri-Cannon spread (3 artillery shells)
      if (weapon.behavior === 'shotgun' || weapon.behavior === 'tricannon') {
        const offsets = weapon.behavior === 'tricannon' ? [-5.5, 0, 5.5] : [-4.2, -1.4, 1.4, 4.2];
        for (const off of offsets) {
          const vec = angleDegToVector(deg + off);
          projectilesRef.current.push({
            id: nextIdRef.current++,
            weapon,
            shooter: tank.owner,
            x: originX,
            y: originY,
            vx: vec.dx * baseSpeed * (0.97 + Math.random() * 0.06),
            vy: vec.dy * baseSpeed * (0.97 + Math.random() * 0.06),
            age: 0,
            bouncesLeft: 0,
            hasSplit: true,
            isSub: true,
            drillRemaining: 0,
            shovelRemaining: 0,
            pierceRemaining: 0,
            fuseTimer: 0,
            armedFuse: false,
            trailColor: weapon.secondaryColor,
            trail: [{ x: originX, y: originY }],
          });
        }
        return;
      }

      // Single projectile launch (many split or bounce on flight / impact)
      const bounces =
        weapon.behavior === 'grenade' || weapon.behavior === 'slingshot' || weapon.behavior === 'magma'
          ? 2
          : weapon.behavior === 'bouncyball' || weapon.behavior === 'zigzag'
          ? 4
          : weapon.behavior === 'sheep' || weapon.behavior === 'iceglider'
          ? 3
          : weapon.behavior === 'banana' ||
            weapon.behavior === 'brick' ||
            weapon.behavior === 'bouncingmortar' ||
            weapon.behavior === 'mine'
          ? 1
          : weapon.behavior === 'oldwoman' || weapon.behavior === 'cow'
          ? 2
          : 0;

      projectilesRef.current.push({
        id: nextIdRef.current++,
        weapon,
        shooter: tank.owner,
        x: originX,
        y: originY,
        vx: dx * baseSpeed,
        vy: dy * baseSpeed,
        age: 0,
        bouncesLeft: bounces,
        hasSplit: false,
        isSub: false,
        drillRemaining: weapon.behavior === 'drill' ? 0.65 : 0,
        shovelRemaining: weapon.behavior === 'shovel' ? 0.85 : 0,
        pierceRemaining: weapon.behavior === 'piercer' ? 34 : 0,
        fuseTimer: 0,
        armedFuse: false,
        trailColor: weapon.primaryColor,
        trail: [{ x: originX, y: originY }],
      });
    },
    [applyExplosion, spawnMuzzleBlast, spawnParticles]
  );

  // Smooth Tank Movement along terrain slopes (6 moves total per match)
  const handleMoveTank = useCallback(
    (dir: -1 | 1) => {
      if (activeTurn !== 'player' || turnPhase !== 'aiming') return;
      if (moveTargetRef.current.player !== null) return;
      const pTank = playerTankRef.current;
      const bTank = botTankRef.current;
      const terrain = terrainRef.current;
      if (!pTank || !bTank || !terrain || pTank.movesLeft <= 0) return;

      soundEngine.unlock();
      const res = terrain.stepMoveTank(pTank.x, pTank.y, dir, MOVE_STEP_DISTANCE, bTank.x);
      if (res.movedPixels < 4) {
        soundEngine.playBlockedBump();
        return;
      }

      pTank.movesLeft -= 1;
      setPlayerMovesLeft(pTank.movesLeft);
      setIsPlayerMoving(true);
      moveTargetRef.current.player = res.x;

      soundEngine.playTankMove();
    },
    [activeTurn, turnPhase]
  );

  // Trigger Player Shot
  const handlePlayerFire = useCallback(() => {
    if (activeTurn !== 'player' || turnPhase !== 'aiming') return;
    if (moveTargetRef.current.player !== null) return;
    const pTank = playerTankRef.current;
    if (!pTank || playerWeapons.length === 0) return;

    const weaponToFire = selectedWeapon;
    setWeaponDrawerOpen(false);
    setTurnPhase('firing');
    setLastPlayerPower(power);

    // Consume the selected weapon (1-time use per match!)
    const remaining = playerWeapons.filter((w) => w.id !== weaponToFire.id);
    pTank.remainingWeapons = remaining;
    setPlayerWeapons(remaining);
    if (remaining.length > 0) {
      setSelectedWeapon(remaining[0]);
    }
    setPlayerShotsTaken((c) => c + 1);

    fireWeaponFromTank(pTank, weaponToFire, angleDeg, power);
  }, [activeTurn, angleDeg, fireWeaponFromTank, playerWeapons, power, selectedWeapon, turnPhase]);

  // Bot Turn AI Handler (may reposition with 1 of its 6 moves if blocked, then aim & fire)
  useEffect(() => {
    if (activeTurn !== 'bot' || turnPhase !== 'bot_thinking') return;
    const bTank = botTankRef.current;
    const pTank = playerTankRef.current;
    const terrain = terrainRef.current;
    if (!bTank || !pTank || !terrain || bTank.remainingWeapons.length === 0) return;

    // Bot occasionally uses 1 of its 6 match moves smoothly if in a deep crater or adjusting position
    if (bTank.movesLeft > 0) {
      const localLeft = terrain.getSurfaceY(bTank.x - 16, Math.max(0, bTank.y - 20));
      const localRight = terrain.getSurfaceY(bTank.x + 16, Math.max(0, bTank.y - 20));
      const stuckInPit = localLeft < bTank.y - 12 && localRight < bTank.y - 12;
      const wantsReposition =
        (stuckInPit && botIdentity.difficulty !== 'easy') ||
        (botIdentity.difficulty === 'hard' && Math.random() < 0.25);
      if (wantsReposition) {
        const dir: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
        const moveRes = terrain.stepMoveTank(bTank.x, bTank.y, dir, MOVE_STEP_DISTANCE, pTank.x);
        if (moveRes.movedPixels >= 6) {
          bTank.movesLeft -= 1;
          setBotMovesLeft(bTank.movesLeft);
          moveTargetRef.current.bot = moveRes.x;
          soundEngine.playTankMove();
        }
      }
    }

    // Plan shot from Bot's final destination X/Y after smooth roll completes
    const plannedBotX = moveTargetRef.current.bot ?? bTank.x;
    const plannedBotY = terrain.getSurfaceY(plannedBotX, Math.max(0, bTank.y - 14));
    const plan = chooseBotShot(
      { ...bTank, x: plannedBotX, y: plannedBotY },
      pTank,
      terrain,
      botIdentity.difficulty
    );

    // Smoothly rotate Bot barrel toward planned angle during thinking delay
    const startAngle = bTank.barrelAngle;
    const targetAngle = plan.angleDeg;
    const startTime = performance.now();
    const animDuration = 650;

    let rafId = 0;
    const animateAim = (now: number) => {
      const t = Math.min(1, (now - startTime) / animDuration);
      const ease = 1 - Math.pow(1 - t, 3);
      bTank.barrelAngle = startAngle + (targetAngle - startAngle) * ease;
      bTank.power = plan.power;
      if (t < 1) {
        rafId = requestAnimationFrame(animateAim);
      }
    };
    rafId = requestAnimationFrame(animateAim);

    const fireTimer = window.setTimeout(() => {
      cancelAnimationFrame(rafId);
      bTank.barrelAngle = plan.angleDeg;
      bTank.power = plan.power;

      // Consume bot weapon
      const remaining = bTank.remainingWeapons.filter((w) => w.id !== plan.weapon.id);
      bTank.remainingWeapons = remaining;
      setBotWeapons(remaining);
      setBotShotsTaken((c) => c + 1);
      setTurnPhase('firing');

      fireWeaponFromTank(bTank, plan.weapon, plan.angleDeg, plan.power);
    }, 850);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(fireTimer);
    };
  }, [activeTurn, botIdentity.difficulty, fireWeaponFromTank, turnPhase]);

  // Keyboard shortcuts on PC for quick precision aiming
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeTurn !== 'player' || turnPhase !== 'aiming') return;
      const step = e.shiftKey ? 5 : 1;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setAngleDeg((prev) => {
          const next = prev - step;
          return next < -180 ? next + 360 : next;
        });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setAngleDeg((prev) => {
          const next = prev + step;
          return next > 180 ? next - 360 : next;
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setPower((prev) => Math.min(100, prev + step));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setPower((prev) => Math.max(0, prev - step));
      } else if (e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        handleMoveTank(-1);
      } else if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        handleMoveTank(1);
      } else if (e.key === ' ') {
        e.preventDefault();
        handlePlayerFire();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTurn, handleMoveTank, handlePlayerFire, turnPhase]);

  // Main 60fps Game Physics & Rendering Loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let fireworkTimer = 0;
    let bannerTimer = 58 + Math.random() * 5; // ~1 minute into battle
    let victoryAircraftTimer = 0.15;
    let victoryAircraftAlt = false;

    const spawnSkyAircraft = (withBanner: boolean) => {
      const type: 'fighter' | 'helicopter' = withBanner
        ? Math.random() < 0.5
          ? 'fighter'
          : 'helicopter'
        : victoryAircraftAlt
        ? 'helicopter'
        : 'fighter';
      victoryAircraftAlt = !victoryAircraftAlt;

      const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
      const baseSpeed = withBanner
        ? type === 'fighter'
          ? 162
          : 118
        : type === 'fighter'
        ? 255 + Math.random() * 75
        : 132 + Math.random() * 42;
      const y = withBanner ? 64 + Math.random() * 46 : 52 + Math.random() * 118;
      const x = dir === 1 ? -115 : WORLD_WIDTH + 115;
      const bannerText = withBanner
        ? BANNER_MESSAGES[Math.floor(Math.random() * BANNER_MESSAGES.length)]
        : undefined;

      skyAircraftRef.current.push({
        type,
        dir,
        x,
        y,
        vx: dir * baseSpeed,
        bobPhase: Math.random() * Math.PI * 2,
        rotorPhase: Math.random() * Math.PI * 2,
        scale: withBanner ? 1.0 : 0.88 + Math.random() * 0.28,
        bannerText,
      });

      if (type === 'fighter') {
        soundEngine.playJetFlyby();
      } else {
        soundEngine.playHelicopterPass();
      }
    };

    const advanceTurnIfIdle = () => {
      if (turnPhaseRef.current !== 'firing') return;
      if (projectilesRef.current.length > 0 || queuedShotsRef.current.length > 0) return;

      const pTank = playerTankRef.current;
      const bTank = botTankRef.current;
      if (!pTank || !bTank) return;

      const pDone = pTank.remainingWeapons.length === 0;
      const bDone = bTank.remainingWeapons.length === 0;

      if (pDone && bDone) {
        turnPhaseRef.current = 'game_over';
        setTurnPhase('game_over');
        const winner =
          pTank.score > bTank.score ? 'player' : bTank.score > pTank.score ? 'bot' : 'tie';
        const title =
          winner === 'player'
            ? `${pTank.name} Chiến Thắng!`
            : winner === 'bot'
            ? `${bTank.name} Chiến Thắng!`
            : 'Trận Đấu Hòa Nhau!';
        const info = { winner, title } as const;
        winnerInfoRef.current = info;
        setWinnerInfo(info);
        soundEngine.startVictoryMusic();
        return;
      }

      if (activeTurnRef.current === 'player') {
        if (!bDone) {
          activeTurnRef.current = 'bot';
          turnPhaseRef.current = 'bot_thinking';
          setActiveTurn('bot');
          setTurnPhase('bot_thinking');
        } else {
          activeTurnRef.current = 'player';
          turnPhaseRef.current = 'aiming';
          setActiveTurn('player');
          setTurnPhase('aiming');
        }
      } else {
        if (!pDone) {
          activeTurnRef.current = 'player';
          turnPhaseRef.current = 'aiming';
          setActiveTurn('player');
          setTurnPhase('aiming');
        } else {
          activeTurnRef.current = 'bot';
          turnPhaseRef.current = 'bot_thinking';
          setActiveTurn('bot');
          setTurnPhase('bot_thinking');
        }
      }
    };

    const spawnSplitChildren = (p: ActiveProjectile) => {
      const w = p.weapon;
      soundEngine.playSplitSound(w.soundProfile);
      spawnParticles(p.x, p.y, 12, '#fef08a', 170, 120, 3, 'spark');
      spawnParticles(p.x, p.y, 6, 'rgba(148,163,184,0.65)', 70, -25, 6, 'smoke');

      const pushChild = (
        vx: number,
        vy: number,
        trailColor: string,
        bouncesLeft = 0,
        yOff = 0
      ) => {
        projectilesRef.current.push({
          id: nextIdRef.current++,
          weapon: w,
          shooter: p.shooter,
          x: p.x,
          y: p.y + yOff,
          vx,
          vy,
          age: 0,
          bouncesLeft,
          hasSplit: true,
          isSub: true,
          drillRemaining: 0,
          shovelRemaining: 0,
          pierceRemaining: 0,
          fuseTimer: 0,
          armedFuse: false,
          trailColor,
          trail: [{ x: p.x, y: p.y + yOff }],
        });
      };

      if (w.behavior === 'cluster' || w.behavior === 'banana') {
        for (let i = 0; i < 5; i++) {
          const fan = (i - 2) * 85;
          pushChild(p.vx * 0.45 + fan, -170 - Math.random() * 120, w.secondaryColor, 0, -6);
        }
      } else if (w.behavior === 'hopper' || w.behavior === 'spider') {
        const count = w.behavior === 'spider' ? 5 : 4;
        for (let i = 0; i < count; i++) {
          const fan = (i - (count - 1) / 2) * 95;
          pushChild(p.vx * 0.35 + fan, -185 - Math.random() * 90, w.primaryColor, 2, -6);
        }
      } else if (w.behavior === 'nailbomb') {
        for (let i = 0; i < 6; i++) {
          const ang = -Math.PI + ((i + 0.5) / 6) * Math.PI;
          pushChild(Math.cos(ang) * 260, Math.sin(ang) * 260 - 40, w.secondaryColor, 0, -6);
        }
      } else if (
        w.behavior === 'mirv' ||
        w.behavior === 'mortar' ||
        w.behavior === 'bouncingmortar' ||
        w.behavior === 'rainbarrage'
      ) {
        const count = w.behavior === 'rainbarrage' ? 5 : w.behavior === 'mirv' ? 4 : 3;
        const rainbow = ['#f43f5e', '#fbbf24', '#4ade80', '#38bdf8', '#c084fc'];
        for (let i = 0; i < count; i++) {
          const offset = (i - (count - 1) / 2) * 75;
          const col = w.behavior === 'rainbarrage' ? rainbow[i % rainbow.length] : w.secondaryColor;
          pushChild(p.vx * 0.9 + offset, Math.max(40, p.vy + 45), col, 0, 0);
        }
      } else if (w.behavior === 'firework' || w.behavior === 'starburst') {
        const colors = ['#f43f5e', '#fde047', '#38bdf8', '#4ade80', '#c084fc', '#fb923c'];
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          pushChild(Math.cos(ang) * 210, Math.sin(ang) * 210 - 40, colors[i], 0, 0);
        }
      } else if (w.behavior === 'petrol' || w.behavior === 'biotoxin') {
        const count = w.behavior === 'petrol' ? 5 : 4;
        for (let i = 0; i < count; i++) {
          pushChild(
            (i - (count - 1) / 2) * 72 + (Math.random() - 0.5) * 30,
            -120 - Math.random() * 90,
            w.primaryColor,
            0,
            -6
          );
        }
      }
    };

    const triggerAirCaller = (p: ActiveProjectile) => {
      const w = p.weapon;
      const targetX = p.x;
      const now = performance.now();

      if (w.behavior === 'lightning') {
        soundEngine.playWeaponFire('lightning');
        const hitY = terrainRef.current?.getSurfaceY(targetX, 0) ?? p.y;
        visualFxRef.current.push({
          kind: 'flash',
          x1: targetX,
          y1: 30,
          x2: targetX,
          y2: hitY,
          radius: 190,
          color: '#e0f2fe',
          life: 0.2,
          maxLife: 0.2,
        });
        visualFxRef.current.push({
          kind: 'lightning',
          x1: targetX,
          y1: 0,
          x2: targetX,
          y2: hitY,
          radius: 16,
          color: '#fef08a',
          life: 0.44,
          maxLife: 0.44,
        });
        // Secondary side forks
        visualFxRef.current.push({
          kind: 'lightning',
          x1: targetX + (Math.random() - 0.5) * 35,
          y1: hitY * 0.25,
          x2: targetX + (Math.random() - 0.5) * 90,
          y2: hitY * 0.72,
          radius: 9,
          color: '#7dd3fc',
          life: 0.34,
          maxLife: 0.34,
        });
        applyExplosion(targetX, hitY, w, p.shooter);
        return;
      }

      if (w.behavior === 'donkey') {
        soundEngine.playWeaponFire('donkey', w.id);
        projectilesRef.current.push({
          id: nextIdRef.current++,
          weapon: w,
          shooter: p.shooter,
          x: targetX,
          y: -40,
          vx: 0,
          vy: 560,
          age: 0,
          bouncesLeft: 0,
          hasSplit: true,
          isSub: true,
          drillRemaining: 0,
          shovelRemaining: 0,
          pierceRemaining: 0,
          fuseTimer: 0,
          armedFuse: false,
          donkeySmashCount: 3,
          trailColor: '#94a3b8',
          trail: [{ x: targetX, y: -40 }],
        });
        return;
      }

      // Airstrike / Napalm / Meteor
      const count = w.subProjectiles;
      const spread = w.behavior === 'meteor' ? 42 : 34;
      for (let i = 0; i < count; i++) {
        const spawnStrike = () => {
          const offsetX = (i - (count - 1) / 2) * spread;
          const startX = targetX + offsetX - 180;
          const startY = -25 - i * 18;
          soundEngine.playWeaponFire(w.soundProfile);
          projectilesRef.current.push({
            id: nextIdRef.current++,
            weapon: w,
            shooter: p.shooter,
            x: startX,
            y: startY,
            vx: 260,
            vy: 420,
            age: 0,
            bouncesLeft: w.behavior === 'napalm' ? 1 : 0,
            hasSplit: true,
            isSub: true,
            drillRemaining: 0,
            shovelRemaining: 0,
            pierceRemaining: 0,
            fuseTimer: 0,
            armedFuse: false,
            trailColor: w.primaryColor,
            trail: [{ x: startX, y: startY }],
          });
        };
        queuedShotsRef.current.push({ fireAt: now + i * 130, fn: spawnStrike });
      }
    };

    const drawTank = (ctx: CanvasRenderingContext2D, tank: TankState, isActive: boolean) => {
      ctx.save();
      ctx.translate(tank.x, tank.y);

      // Name label above tank (upright, never tilted)
      ctx.save();
      ctx.font = 'bold 13px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      const nameW = ctx.measureText(tank.name).width + 14;
      ctx.beginPath();
      ctx.roundRect(-nameW / 2, -56, nameW, 20, 5);
      ctx.fill();
      ctx.fillStyle = tank.owner === 'player' ? '#f8fafc' : '#fde68a';
      ctx.fillText(tank.name, 0, -42);

      // Active turn indicator arrow
      if (isActive && turnPhaseRef.current !== 'game_over') {
        const bob = Math.sin(performance.now() * 0.008) * 4;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(0, -63 + bob);
        ctx.lineTo(-6, -73 + bob);
        ctx.lineTo(6, -73 + bob);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Rotate tank body to match terrain slope
      ctx.rotate(tank.slopeAngle);

      const facing = tank.owner === 'player' ? 1 : -1;
      ctx.save();
      ctx.scale(facing, 1);

      // Ground contact shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 1, 27, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Caterpillar track belt
      ctx.fillStyle = '#18181b';
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-25, -10, 50, 11, 5.5);
      ctx.fill();
      ctx.stroke();

      // Track cleats animated with rolling wheel phase
      const phase = wheelPhaseRef.current[tank.owner];
      ctx.fillStyle = '#3f3f46';
      const cleatOffset = ((phase * 3) % 6 + 6) % 6;
      for (let tx = -20 + cleatOffset; tx <= 18; tx += 6) {
        ctx.fillRect(tx, -1, 3, 2);
      }

      // Drive sprocket & idler wheels
      for (const sx of [-19, 19]) {
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sx, -4.8, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = tank.color.highlight;
        ctx.beginPath();
        ctx.arc(sx, -4.8, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4 Road wheels with rotating bolt hub
      for (const wx of [-11, -3.5, 4, 11.5]) {
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(wx, -4.3, 3.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = tank.color.primary;
        ctx.beginPath();
        ctx.arc(wx + Math.cos(phase) * 0.8, -4.3 + Math.sin(phase) * 0.8, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Armored mudguard side skirt with rivets
      ctx.fillStyle = tank.color.dark;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-26, -9.5);
      ctx.lineTo(26, -9.5);
      ctx.lineTo(24, -6.5);
      ctx.lineTo(-24, -6.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sloped armored chassis hull
      ctx.fillStyle = tank.color.secondary;
      ctx.beginPath();
      ctx.moveTo(-24, -9.5);
      ctx.lineTo(-19, -18);
      ctx.lineTo(18, -18);
      ctx.lineTo(25, -9.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Front reactive armor blocks & rear engine grille
      ctx.fillStyle = tank.color.primary;
      ctx.fillRect(8, -16, 6, 4);
      ctx.fillRect(15, -16, 5, 4);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-17, -15);
      ctx.lineTo(-10, -15);
      ctx.moveTo(-17, -12.5);
      ctx.lineTo(-10, -12.5);
      ctx.stroke();

      // Radio antenna whip
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-12, -26);
      ctx.lineTo(-16, -38);
      ctx.stroke();

      // Commander cupola hatch
      ctx.fillStyle = tank.color.secondary;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.fillRect(-10, -29.5, 8, 3.5);
      ctx.strokeRect(-10, -29.5, 8, 3.5);

      // Sloped modern battle turret
      ctx.fillStyle = tank.color.primary;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-14, -18);
      ctx.lineTo(-10, -26.5);
      ctx.lineTo(9, -26.5);
      ctx.lineTo(16, -21);
      ctx.lineTo(13, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Turret highlight facet
      ctx.fillStyle = tank.color.highlight;
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.moveTo(-9, -25);
      ctx.lineTo(8, -25);
      ctx.lineTo(13, -21);
      ctx.lineTo(-11, -21);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.restore();

      // Undo slope tilt for world-referenced 360-degree barrel angle!
      ctx.restore();
      ctx.save();
      ctx.translate(tank.x, tank.y - 20);
      const { dx, dy } = angleDegToVector(tank.barrelAngle);
      const barrelLen = 30 - tank.recoil * 6;
      const angleRad = Math.atan2(dy, dx);
      ctx.rotate(angleRad);

      // Gun mantlet collar
      ctx.fillStyle = tank.color.secondary;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-2, -4.5, 9, 9, 2);
      ctx.fill();
      ctx.stroke();

      // Rifled cannon barrel
      ctx.fillStyle = tank.color.barrel;
      ctx.beginPath();
      ctx.roundRect(6, -3, barrelLen - 6, 6, 1.5);
      ctx.fill();
      ctx.stroke();

      // Bore evacuator (fume extractor bulge)
      ctx.fillStyle = tank.color.primary;
      ctx.beginPath();
      ctx.roundRect(14, -4, 7, 8, 1.5);
      ctx.fill();
      ctx.stroke();

      // Slotted muzzle brake
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(barrelLen - 4, -4.5, 7, 9, 1.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const drawProjectileTrail = (ctx: CanvasRenderingContext2D, p: ActiveProjectile) => {
      const pts = p.trail;
      if (pts.length < 2) return;
      const b = p.weapon.behavior;
      const isBullet =
        b === 'dualpistol' ||
        b === 'shotgun' ||
        b === 'uziburst' ||
        b === 'minigun' ||
        b === 'piercer' ||
        b === 'boomerang';
      const isRocket =
        b === 'bazooka' ||
        b === 'homing' ||
        b === 'dualhoming' ||
        b === 'mirv' ||
        b === 'airstrike' ||
        b === 'firework' ||
        b === 'armageddon' ||
        b === 'tricannon' ||
        b === 'swarm' ||
        b === 'tectonic';
      const isFire =
        b === 'flamethrower' ||
        b === 'napalm' ||
        b === 'petrol' ||
        b === 'meteor' ||
        b === 'darkfire' ||
        b === 'magma' ||
        b === 'leapjet';

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (isBullet) {
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 1; i < pts.length; i++) {
          const t = i / pts.length;
          ctx.strokeStyle = i > pts.length - 4 ? '#fef9c3' : p.weapon.secondaryColor;
          ctx.globalAlpha = t * 0.85;
          ctx.lineWidth = (p.isSub ? 1.8 : 2.6) * t;
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();
        }
      } else if (isRocket || isFire) {
        // Outer smoky vapor wake
        for (let i = 1; i < pts.length; i++) {
          const t = i / pts.length;
          ctx.strokeStyle = isFire ? 'rgba(68, 64, 60, 0.55)' : 'rgba(203, 213, 225, 0.42)';
          ctx.globalAlpha = t * 0.55;
          ctx.lineWidth = (1 - t * 0.45) * (p.isSub ? 5.5 : 8.5);
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();
        }
        // Hot thruster core ribbon near warhead
        ctx.globalCompositeOperation = 'lighter';
        const hotStart = Math.max(1, pts.length - 7);
        for (let i = hotStart; i < pts.length; i++) {
          const t = (i - hotStart + 1) / (pts.length - hotStart + 1);
          ctx.strokeStyle = i >= pts.length - 2 ? '#fef08a' : p.trailColor;
          ctx.globalAlpha = t * 0.9;
          ctx.lineWidth = t * (p.isSub ? 3.5 : 5);
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();
        }
      } else {
        // Subtle aerodynamic Mach / vapor wake for shells & grenades
        for (let i = 1; i < pts.length; i++) {
          const t = i / pts.length;
          ctx.strokeStyle =
            p.weapon.explosionTheme === 'ice'
              ? '#bae6fd'
              : b === 'teleport'
              ? '#38bdf8'
              : '#cbd5e1';
          ctx.globalAlpha = t * 0.38;
          ctx.lineWidth = t * (p.isSub ? 2.5 : 4);
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    const drawProjectile = (ctx: CanvasRenderingContext2D, p: ActiveProjectile) => {
      drawProjectileTrail(ctx, p);
      const b = p.weapon.behavior;
      const rot = Math.atan2(p.vy, p.vx);

      ctx.save();
      ctx.translate(p.x, p.y);

      if (b === 'teleport') {
        // Sleek folded Gunny paper airplane
        ctx.rotate(rot);
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(13, 0);
        ctx.lineTo(-10, -7);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-10, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-10, 5.5);
        ctx.closePath();
        ctx.fill();
      } else if (b === 'boomerang') {
        // Spinning 4-blade Gunny steel shuriken
        ctx.rotate(p.age * 20);
        ctx.fillStyle = '#e2e8f0';
        ctx.strokeStyle = '#0ea5e9';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2;
          ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9);
          ctx.lineTo(Math.cos(a + 0.45) * 3, Math.sin(a + 0.45) * 3);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b === 'brick') {
        // Heavy Gunny Brick / Worms Baseball Bat spinning
        ctx.rotate(p.age * 11);
        ctx.fillStyle = p.weapon.primaryColor;
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(-8, -4.5, 16, 9, 1.5);
        ctx.fill();
        ctx.stroke();
      } else if (b === 'appliance') {
        // Tumbling Gunny Fridge / CRT TV
        ctx.rotate(p.age * 7);
        ctx.fillStyle = p.weapon.primaryColor;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-8, -10, 16, 20, 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = p.weapon.secondaryColor;
        ctx.fillRect(-5, -6, 10, 6);
      } else if (b === 'shovel') {
        // Gleaming Excavator Auger / Shovel head
        ctx.rotate(rot);
        ctx.fillStyle = '#94a3b8';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-4, -6);
        ctx.lineTo(-8, 0);
        ctx.lineTo(-4, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b === 'excavator') {
        // Heavy Terrain Crusher Warhead
        ctx.rotate(rot);
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (b === 'dirtball') {
        // Earthy clod ball
        ctx.rotate(p.age * 8);
        ctx.fillStyle = p.weapon.primaryColor;
        ctx.strokeStyle = '#292524';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = p.weapon.secondaryColor;
        ctx.beginPath();
        ctx.arc(-2, -3, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (b === 'shockwave' || b === 'sonic' || b === 'vortex') {
        // Pulsing sonic / black-hole energy orb
        const pulse = 1 + Math.sin(p.age * 24) * 0.18;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = p.weapon.secondaryColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 10 * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = p.weapon.primaryColor;
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (b === 'spider') {
        // Red mechanical spider orb
        ctx.rotate(p.age * 10);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.6;
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + 0.4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 3, Math.sin(a) * 3);
          ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9);
          ctx.stroke();
        }
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(0, 0, 4.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (b === 'sheep' || b === 'supersheep') {
        if (b === 'supersheep') {
          ctx.save();
          ctx.rotate(rot);
          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          ctx.moveTo(-11, -2);
          ctx.lineTo(6, -8);
          ctx.lineTo(4, 4);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(-3, 0, 5.8, 0, Math.PI * 2);
        ctx.arc(3, 0, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(7, -1.5, 3.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (b === 'banana') {
        ctx.rotate(p.age * 13);
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#713f12';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0.25, Math.PI + 0.25);
        ctx.fill();
        ctx.stroke();
      } else if (b === 'holy') {
        // Shaded brass & gold holy orb with radiant aura
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(253, 224, 71, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const g = ctx.createRadialGradient(-2, -2, 1, 0, 0, 8);
        g.addColorStop(0, '#fef9c3');
        g.addColorStop(0.55, '#eab308');
        g.addColorStop(1, '#92400e');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-1, -11, 2, 5);
        ctx.fillRect(-3, -9.5, 6, 1.6);
      } else if (b === 'donkey' && p.isSub) {
        ctx.fillStyle = '#64748b';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-20, -24, 40, 44, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-16, -20, 14, 34);
        ctx.fillStyle = '#334155';
        ctx.fillRect(-12, -32, 6, 10);
        ctx.fillRect(6, -32, 6, 10);
      } else if (b === 'ufo') {
        ctx.fillStyle = '#a7f3d0';
        ctx.beginPath();
        ctx.arc(0, -2, 5, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = '#059669';
        ctx.beginPath();
        ctx.ellipse(0, 1, 11.5, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (b === 'mjolnir') {
        ctx.rotate(p.age * 16);
        const mg = ctx.createLinearGradient(-8, -5, 8, 5);
        mg.addColorStop(0, '#e2e8f0');
        mg.addColorStop(1, '#475569');
        ctx.fillStyle = mg;
        ctx.fillRect(-8.5, -5.5, 17, 10);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(-2, 4.5, 4, 9);
      } else if (b === 'pigeon') {
        const wing = Math.sin(p.age * 24) * 5;
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.ellipse(0, 0, 7, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-3, 0);
        ctx.lineTo(-9, -6 + wing);
        ctx.lineTo(2, -2);
        ctx.fill();
      } else if (
        b === 'dualpistol' ||
        b === 'shotgun' ||
        b === 'uziburst' ||
        b === 'minigun' ||
        b === 'piercer' ||
        (b === 'nailbomb' && p.isSub)
      ) {
        // Incandescent supersonic tracer round / sharp nail
        ctx.rotate(rot);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = b === 'piercer' ? 'rgba(56, 189, 248, 0.55)' : 'rgba(251, 191, 36, 0.55)';
        ctx.beginPath();
        ctx.ellipse(-4, 0, 11, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = b === 'piercer' ? '#e0f2fe' : b === 'nailbomb' ? '#e2e8f0' : '#fef08a';
        ctx.beginPath();
        ctx.roundRect(-7, -1.7, 14, 3.4, 1.7);
        ctx.fill();
      } else if (b === 'firearrow') {
        ctx.rotate(rot);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(-11, -1.2, 18, 2.4);
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.moveTo(7, -3.5);
        ctx.lineTo(14, 0);
        ctx.lineTo(7, 3.5);
        ctx.closePath();
        ctx.fill();
      } else if (
        b === 'bazooka' ||
        b === 'homing' ||
        b === 'dualhoming' ||
        b === 'mirv' ||
        b === 'airstrike' ||
        b === 'firework' ||
        b === 'armageddon' ||
        b === 'tricannon' ||
        b === 'swarm' ||
        b === 'tectonic' ||
        b === 'leapjet'
      ) {
        // Realistic Military Missile / Rocket with Thruster Flame & Tail Fins
        ctx.rotate(rot);
        const flicker = 8 + Math.random() * 7;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.moveTo(-9, -3);
        ctx.lineTo(-9 - flicker, 0);
        ctx.lineTo(-9, 3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.moveTo(-9, -1.6);
        ctx.lineTo(-9 - flicker * 0.55, 0);
        ctx.lineTo(-9, 1.6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Stabilizer fins
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.moveTo(-9, -3);
        ctx.lineTo(-12, -6.5);
        ctx.lineTo(-5, -3);
        ctx.moveTo(-9, 3);
        ctx.lineTo(-12, 6.5);
        ctx.lineTo(-5, 3);
        ctx.fill();

        // Metallic warhead body
        const bodyGrad = ctx.createLinearGradient(0, -3.5, 0, 3.5);
        bodyGrad.addColorStop(0, '#cbd5e1');
        bodyGrad.addColorStop(0.5, '#64748b');
        bodyGrad.addColorStop(1, '#1e293b');
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.roundRect(-9, -3.2, 16, 6.4, 1.5);
        ctx.fill();

        // Warhead band & nose cone
        ctx.fillStyle = p.weapon.primaryColor;
        ctx.fillRect(2, -3.2, 4.5, 6.4);
        ctx.fillStyle = p.weapon.secondaryColor;
        ctx.beginPath();
        ctx.moveTo(6.5, -3.2);
        ctx.lineTo(13.5, 0);
        ctx.lineTo(6.5, 3.2);
        ctx.closePath();
        ctx.fill();
      } else if (
        b === 'mortar' ||
        b === 'bouncingmortar' ||
        b === 'earthquake' ||
        b === 'drill' ||
        b === 'mininuke'
      ) {
        // Heavy Shaded Artillery Shell / Tungsten Drill / Tactical Warhead
        ctx.rotate(rot);
        const sg = ctx.createLinearGradient(0, -5, 0, 5);
        sg.addColorStop(0, b === 'mininuke' ? '#fde047' : '#94a3b8');
        sg.addColorStop(0.55, b === 'mininuke' ? '#4d7c0f' : '#334155');
        sg.addColorStop(1, '#09090b');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.ellipse(0, 0, 10, 4.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b === 'drill' ? '#fbbf24' : '#ef4444';
        ctx.beginPath();
        ctx.moveTo(6, -3.5);
        ctx.lineTo(13, 0);
        ctx.lineTo(6, 3.5);
        ctx.closePath();
        ctx.fill();
      } else if (b === 'dynamite') {
        // Bundled Red TNT Sticks with sizzling fuse
        ctx.rotate(p.age * 10);
        ctx.fillStyle = '#b91c1c';
        ctx.fillRect(-7, -5, 14, 10);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(-7, -2.5, 14, 5);
        ctx.fillStyle = '#09090b';
        ctx.fillRect(-3.5, -5.5, 2.2, 11);
        ctx.fillRect(1.5, -5.5, 2.2, 11);
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(8, -5, 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (b === 'mine' || b === 'nailbomb') {
        // Spiked steel mine / nail bomb
        ctx.rotate(p.age * 5);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 5, Math.sin(a) * 5);
          ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9);
          ctx.stroke();
        }
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
        ctx.fill();
        if (Math.sin(p.age * 24) > 0) {
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (b === 'grenade' || b === 'cluster') {
        // Olive-drab fragmentation grenade
        ctx.rotate(p.age * 9);
        const gg = ctx.createRadialGradient(-2, -2, 1, 0, 0, 7);
        gg.addColorStop(0, b === 'cluster' ? '#fb923c' : '#65a30d');
        gg.addColorStop(1, b === 'cluster' ? '#7c2d12' : '#1a2e05');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.ellipse(0, 0.5, 5.8, 6.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-2.5, -8, 5, 2.5);
      } else if (
        b === 'meteor' ||
        b === 'flamethrower' ||
        b === 'napalm' ||
        b === 'petrol' ||
        b === 'darkfire' ||
        b === 'magma'
      ) {
        // Roaring incandescent fireball / molten meteorite
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fg = ctx.createRadialGradient(0, 0, 1, 0, 0, p.isSub ? 9 : 13);
        fg.addColorStop(0, '#ffffff');
        fg.addColorStop(0.45, p.weapon.secondaryColor);
        fg.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(0, 0, p.isSub ? 9 : 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // Shaded spherical ordnance (frost, biotoxin, bouncyball, slingshot, hopper, zigzag, iceglider, starburst, rainbarrage)
        const r = p.isSub ? 4.5 : 6.5;
        const og = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r);
        og.addColorStop(0, '#ffffff');
        og.addColorStop(0.35, p.trailColor);
        og.addColorStop(1, '#0f172a');
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    const step = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const canvas = canvasRef.current;
      const terrain = terrainRef.current;
      const pTank = playerTankRef.current;
      const bTank = botTankRef.current;
      if (!canvas || !terrain || !pTank || !bTank) {
        rafId = requestAnimationFrame(step);
        return;
      }

      // Draw helper for realistic Military Fighter Jets, Attack Helicopters & Flowing Cloth Banners
      const drawSkyAircraft = (craft: SkyAircraft, curCtx: CanvasRenderingContext2D) => {
        const bobY = Math.sin(craft.bobPhase) * (craft.type === 'helicopter' ? 3.5 : 1.6);
        const drawY = craft.y + bobY;

        // 1. Towed Flowing White Cloth Banner (completely decorative, reads left-to-right)
        if (craft.bannerText) {
          const tailX = craft.x - craft.dir * 38 * craft.scale;
          const tailY = drawY + (craft.type === 'helicopter' ? 4 : 2);
          const ropeLen = 50;
          const bannerStartX = tailX - craft.dir * ropeLen;
          const bannerLen = 228;
          const halfH = 17;
          const segs = 20;

          const waveOffset = (t: number) =>
            Math.sin(now * 0.0085 - t * 6.5 + craft.bobPhase) * (1.8 + t * 6.5);

          // Dual tow cables + vertical spreader bar
          const frontWave = waveOffset(0);
          curCtx.save();
          curCtx.strokeStyle = 'rgba(226, 232, 240, 0.78)';
          curCtx.lineWidth = 1.2;
          curCtx.beginPath();
          curCtx.moveTo(tailX, tailY);
          curCtx.lineTo(bannerStartX, tailY + frontWave - halfH + 3);
          curCtx.moveTo(tailX, tailY);
          curCtx.lineTo(bannerStartX, tailY + frontWave + halfH - 3);
          curCtx.stroke();

          // Compute upper & lower flowing edges
          const topPts: Array<{ x: number; y: number }> = [];
          const botPts: Array<{ x: number; y: number }> = [];
          for (let i = 0; i <= segs; i++) {
            const t = i / segs;
            const px = bannerStartX - craft.dir * t * bannerLen;
            const wy = waveOffset(t);
            const flutter = Math.cos(now * 0.011 - t * 8) * (t * 1.4);
            topPts.push({ x: px, y: tailY + wy - halfH + flutter });
            botPts.push({ x: px, y: tailY + wy + halfH + flutter });
          }

          // Swallowtail V-notch tip
          const notchX = bannerStartX - craft.dir * (bannerLen - 16);
          const notchY = tailY + waveOffset(0.93);

          // Banner drop shadow
          curCtx.fillStyle = 'rgba(15, 23, 42, 0.25)';
          curCtx.beginPath();
          curCtx.moveTo(topPts[0].x, topPts[0].y + 4);
          for (let i = 1; i <= segs; i++) curCtx.lineTo(topPts[i].x, topPts[i].y + 4);
          curCtx.lineTo(notchX, notchY + 4);
          for (let i = segs; i >= 0; i--) curCtx.lineTo(botPts[i].x, botPts[i].y + 4);
          curCtx.closePath();
          curCtx.fill();

          // Crisp White Cloth Body with slight wave crease shading
          const clothGrad = curCtx.createLinearGradient(
            bannerStartX,
            tailY - halfH,
            bannerStartX - craft.dir * bannerLen,
            tailY + halfH
          );
          clothGrad.addColorStop(0, '#ffffff');
          clothGrad.addColorStop(0.35, '#f8fafc');
          clothGrad.addColorStop(0.65, '#e2e8f0');
          clothGrad.addColorStop(1, '#ffffff');

          curCtx.fillStyle = clothGrad;
          curCtx.strokeStyle = '#94a3b8';
          curCtx.lineWidth = 1.2;
          curCtx.beginPath();
          curCtx.moveTo(topPts[0].x, topPts[0].y);
          for (let i = 1; i <= segs; i++) curCtx.lineTo(topPts[i].x, topPts[i].y);
          curCtx.lineTo(notchX, notchY);
          for (let i = segs; i >= 0; i--) curCtx.lineTo(botPts[i].x, botPts[i].y);
          curCtx.closePath();
          curCtx.fill();
          curCtx.stroke();

          // Red leading trim & wooden spreader bar
          curCtx.strokeStyle = '#dc2626';
          curCtx.lineWidth = 3;
          curCtx.beginPath();
          curCtx.moveTo(topPts[0].x, topPts[0].y);
          curCtx.lineTo(botPts[0].x, botPts[0].y);
          curCtx.stroke();

          // Subtle fabric ripple fold lines
          curCtx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
          curCtx.lineWidth = 1;
          for (const idx of [5, 10, 15]) {
            curCtx.beginPath();
            curCtx.moveTo(topPts[idx].x, topPts[idx].y + 2);
            curCtx.lineTo(botPts[idx].x, botPts[idx].y - 2);
            curCtx.stroke();
          }

          // Red Banner Slogan Text (always upright & left-to-right, swaying smoothly with cloth!)
          const midX = bannerStartX - craft.dir * (bannerLen * 0.48);
          const midWave = waveOffset(0.48);
          const visualTilt =
            (-craft.dir * (waveOffset(0.68) - waveOffset(0.28))) / (bannerLen * 0.4);
          curCtx.save();
          curCtx.translate(midX, tailY + midWave + 5);
          curCtx.rotate(Math.max(-0.1, Math.min(0.1, visualTilt)));
          curCtx.font = 'bold 16px "Chakra Petch", sans-serif';
          curCtx.textAlign = 'center';
          curCtx.lineWidth = 2.5;
          curCtx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
          curCtx.strokeText(craft.bannerText, 0, 0);
          curCtx.fillStyle = '#dc2626';
          curCtx.fillText(craft.bannerText, 0, 0);
          curCtx.restore();
          curCtx.restore();
        }

        // 2. Realistic Military Aircraft Silhouette
        curCtx.save();
        curCtx.translate(craft.x, drawY);
        curCtx.scale(craft.dir * craft.scale, craft.scale);

        if (craft.type === 'fighter') {
          // Wingtip vapor contrails
          curCtx.strokeStyle = 'rgba(226, 232, 240, 0.32)';
          curCtx.lineWidth = 1.4;
          curCtx.beginPath();
          curCtx.moveTo(-22, -4);
          curCtx.lineTo(-92, -4);
          curCtx.moveTo(-22, 4);
          curCtx.lineTo(-92, 4);
          curCtx.stroke();

          // Glowing jet afterburner exhaust plume
          const burnLen = 16 + Math.random() * 10;
          curCtx.save();
          curCtx.globalCompositeOperation = 'lighter';
          curCtx.fillStyle = '#fb923c';
          curCtx.beginPath();
          curCtx.moveTo(-36, -3.5);
          curCtx.lineTo(-36 - burnLen, 0);
          curCtx.lineTo(-36, 3.5);
          curCtx.closePath();
          curCtx.fill();
          curCtx.fillStyle = '#bae6fd';
          curCtx.beginPath();
          curCtx.moveTo(-36, -1.8);
          curCtx.lineTo(-36 - burnLen * 0.6, 0);
          curCtx.lineTo(-36, 1.8);
          curCtx.closePath();
          curCtx.fill();
          curCtx.restore();

          // Far swept vertical stabilizer fin
          curCtx.fillStyle = '#1e293b';
          curCtx.beginPath();
          curCtx.moveTo(-24, -4);
          curCtx.lineTo(-38, -20);
          curCtx.lineTo(-27, -20);
          curCtx.lineTo(-10, -4);
          curCtx.closePath();
          curCtx.fill();

          // Underwing tactical missile
          curCtx.fillStyle = '#e2e8f0';
          curCtx.fillRect(-6, 7, 16, 2.2);
          curCtx.fillStyle = '#ef4444';
          curCtx.fillRect(10, 7, 4, 2.2);

          // Main tactical fuselage (dark slate-gunmetal stealth profile)
          const jetGrad = curCtx.createLinearGradient(0, -10, 0, 10);
          jetGrad.addColorStop(0, '#94a3b8');
          jetGrad.addColorStop(0.45, '#475569');
          jetGrad.addColorStop(1, '#1e293b');
          curCtx.fillStyle = jetGrad;
          curCtx.strokeStyle = '#0f172a';
          curCtx.lineWidth = 1.4;
          curCtx.beginPath();
          curCtx.moveTo(46, 1); // nose radome tip
          curCtx.lineTo(24, -4.5);
          curCtx.lineTo(6, -7.5);
          curCtx.lineTo(-28, -5.5);
          curCtx.lineTo(-37, -3.5);
          curCtx.lineTo(-37, 4);
          curCtx.lineTo(-20, 5.5);
          curCtx.lineTo(22, 4.5);
          curCtx.closePath();
          curCtx.fill();
          curCtx.stroke();

          // Near vertical tail fin with military star emblem
          curCtx.fillStyle = '#334155';
          curCtx.beginPath();
          curCtx.moveTo(-18, -5);
          curCtx.lineTo(-34, -22);
          curCtx.lineTo(-22, -22);
          curCtx.lineTo(-4, -5);
          curCtx.closePath();
          curCtx.fill();
          curCtx.stroke();

          // Swept delta wing
          curCtx.fillStyle = '#64748b';
          curCtx.beginPath();
          curCtx.moveTo(10, 1);
          curCtx.lineTo(-22, 9);
          curCtx.lineTo(-29, 7);
          curCtx.lineTo(-14, -1);
          curCtx.closePath();
          curCtx.fill();
          curCtx.stroke();

          // Tinted golden-cyan armored fighter canopy
          const glassGrad = curCtx.createLinearGradient(8, -10, 24, -2);
          glassGrad.addColorStop(0, '#fef08a');
          glassGrad.addColorStop(0.5, '#38bdf8');
          glassGrad.addColorStop(1, '#0c4a6e');
          curCtx.fillStyle = glassGrad;
          curCtx.beginPath();
          curCtx.moveTo(26, -3);
          curCtx.quadraticCurveTo(15, -11.5, 4, -5);
          curCtx.closePath();
          curCtx.fill();
          curCtx.stroke();

          // Military emblem stripe & red star on tail
          curCtx.fillStyle = '#dc2626';
          curCtx.beginPath();
          curCtx.arc(-23, -15, 2.4, 0, Math.PI * 2);
          curCtx.fill();
          curCtx.fillStyle = '#facc15';
          curCtx.beginPath();
          curCtx.arc(-23, -15, 1.1, 0, Math.PI * 2);
          curCtx.fill();
        } else {
          // Military Attack Helicopter (Armored Gunship)
          // Rotor mast
          curCtx.fillStyle = '#1e293b';
          curCtx.fillRect(-3, -18, 6, 8);

          // Spinning main rotor blur disk + oscillating blades
          curCtx.fillStyle = 'rgba(226, 232, 240, 0.22)';
          curCtx.beginPath();
          curCtx.ellipse(0, -18, 48, 3.2, 0, 0, Math.PI * 2);
          curCtx.fill();
          const bladeSpan = Math.abs(Math.cos(craft.rotorPhase)) * 48;
          curCtx.strokeStyle = '#0f172a';
          curCtx.lineWidth = 2.6;
          curCtx.beginPath();
          curCtx.moveTo(-bladeSpan, -18);
          curCtx.lineTo(bladeSpan, -18);
          curCtx.stroke();

          // Tail boom & tail horizontal fin
          curCtx.fillStyle = '#364133';
          curCtx.strokeStyle = '#0f172a';
          curCtx.lineWidth = 1.4;
          curCtx.beginPath();
          curCtx.moveTo(-14, -5);
          curCtx.lineTo(-48, -7);
          curCtx.lineTo(-55, -18);
          curCtx.lineTo(-47, -18);
          curCtx.lineTo(-42, -2);
          curCtx.lineTo(-14, 4);
          curCtx.closePath();
          curCtx.fill();
          curCtx.stroke();

          // Spinning tail rotor
          curCtx.save();
          curCtx.translate(-51, -13);
          curCtx.rotate(craft.rotorPhase * 1.4);
          curCtx.strokeStyle = '#cbd5e1';
          curCtx.lineWidth = 1.8;
          curCtx.beginPath();
          curCtx.moveTo(-7, 0);
          curCtx.lineTo(7, 0);
          curCtx.moveTo(0, -7);
          curCtx.lineTo(0, 7);
          curCtx.stroke();
          curCtx.restore();

          // Landing gear / tactical skids
          curCtx.strokeStyle = '#1e293b';
          curCtx.lineWidth = 2.2;
          curCtx.beginPath();
          curCtx.moveTo(-10, 9);
          curCtx.lineTo(-14, 15);
          curCtx.moveTo(12, 9);
          curCtx.lineTo(16, 15);
          curCtx.moveTo(-20, 15);
          curCtx.lineTo(22, 15);
          curCtx.stroke();

          // Armored Gunship Fuselage (olive camo gradient)
          const heliGrad = curCtx.createLinearGradient(0, -12, 0, 10);
          heliGrad.addColorStop(0, '#62715c');
          heliGrad.addColorStop(0.5, '#3f4a3c');
          heliGrad.addColorStop(1, '#222820');
          curCtx.fillStyle = heliGrad;
          curCtx.beginPath();
          curCtx.moveTo(32, 3); // nose sensor
          curCtx.lineTo(24, -5);
          curCtx.lineTo(8, -11);
          curCtx.lineTo(-16, -11);
          curCtx.lineTo(-22, 2);
          curCtx.lineTo(-12, 9);
          curCtx.lineTo(24, 9);
          curCtx.closePath();
          curCtx.fill();
          curCtx.stroke();

          // Turbine intake housing
          curCtx.fillStyle = '#293127';
          curCtx.beginPath();
          curCtx.roundRect(-14, -14, 20, 6, 2);
          curCtx.fill();
          curCtx.stroke();

          // Dual stepped armored tandem cockpit windows
          curCtx.fillStyle = '#0ea5e9';
          curCtx.beginPath();
          curCtx.moveTo(25, 1);
          curCtx.lineTo(19, -6);
          curCtx.lineTo(5, -9);
          curCtx.lineTo(3, 1);
          curCtx.closePath();
          curCtx.fill();
          curCtx.stroke();

          // Side stub wing + rocket launcher pod
          curCtx.fillStyle = '#334155';
          curCtx.fillRect(-6, 1, 14, 5.5);
          curCtx.strokeRect(-6, 1, 14, 5.5);
          curCtx.fillStyle = '#dc2626';
          curCtx.fillRect(8, 2, 2.5, 3.5);

          // Nose chin 30mm autocannon turret
          curCtx.fillStyle = '#1e293b';
          curCtx.fillRect(20, 8, 6, 3.5);
          curCtx.fillRect(26, 9, 10, 1.8);

          // Red star insignia
          curCtx.fillStyle = '#dc2626';
          curCtx.beginPath();
          curCtx.arc(-11, 2, 2.6, 0, Math.PI * 2);
          curCtx.fill();
        }

        curCtx.restore();
      };

      // Process scheduled burst shots
      if (queuedShotsRef.current.length > 0) {
        const remainingQueue: Array<{ fireAt: number; fn: () => void }> = [];
        for (const item of queuedShotsRef.current) {
          if (now >= item.fireAt) item.fn();
          else remainingQueue.push(item);
        }
        queuedShotsRef.current = remainingQueue;
      }

      // Smooth Tank Rolling Interpolation & Terrain Gravity Grounding
      const rollSpeed = 115; // px/s smooth armored roll
      for (const key of ['player', 'bot'] as const) {
        const tank = key === 'player' ? pTank : bTank;
        const targetX = moveTargetRef.current[key];
        if (targetX !== null) {
          const diff = targetX - tank.x;
          const stepPx = Math.min(Math.abs(diff), rollSpeed * dt);
          const dirSign = Math.sign(diff);
          tank.x += dirSign * stepPx;
          wheelPhaseRef.current[key] += dirSign * stepPx * 0.25;
          if (Math.random() < 0.35) {
            spawnParticles(tank.x - dirSign * 18, tank.y - 1, 1, 'rgba(168, 162, 158, 0.72)', 35, 40, 3.2, 'smoke');
          }
          if (Math.abs(targetX - tank.x) <= 0.4) {
            tank.x = targetX;
            moveTargetRef.current[key] = null;
            if (key === 'player') {
              setIsPlayerMoving(false);
            }
          }
        }
      }

      for (const tank of [pTank, bTank]) {
        tank.recoil = Math.max(0, tank.recoil - dt * 4.5);
        const groundY = terrain.getSurfaceY(tank.x, Math.max(0, tank.y - 14));

        // Horizontal knockback / launch / pull impulse integration
        if (Math.abs(tank.vx) > 2) {
          const nextX = Math.max(20, Math.min(WORLD_WIDTH - 20, tank.x + tank.vx * dt));
          const checkGround = terrain.getSurfaceY(nextX, Math.max(0, tank.y - 24));
          if (checkGround < tank.y - 26 && tank.vy >= -25) {
            tank.vx = -tank.vx * 0.25;
          } else {
            tank.x = nextX;
          }
          const airborne = tank.y < groundY - 2;
          tank.vx *= Math.exp(-(airborne ? 0.65 : 5.5) * dt);
        } else {
          tank.vx = 0;
        }

        const updatedGroundY = terrain.getSurfaceY(tank.x, Math.max(0, tank.y - 14));
        if (tank.y < updatedGroundY - 1) {
          tank.vy += GRAVITY * dt;
          tank.y = Math.min(updatedGroundY, tank.y + tank.vy * dt);
        } else {
          tank.y = updatedGroundY;
          tank.vy = 0;
        }
        tank.slopeAngle = terrain.getSurfaceSlope(tank.x, tank.y);

        // Open Abyss Fall Detection: tank falls beneath broken mountain -> Smiley Face win!
        if (tank.y > WORLD_HEIGHT + 18 && turnPhaseRef.current !== 'game_over') {
          soundEngine.playAbyssFallSound();
          visualFxRef.current.push({
            kind: 'smiley',
            x1: tank.x,
            y1: WORLD_HEIGHT - 68,
            x2: tank.x,
            y2: WORLD_HEIGHT - 140,
            radius: 42,
            color: '#fde047',
            secondaryColor: '#fb923c',
            life: 2.8,
            maxLife: 2.8,
          });
          spawnParticles(tank.x, WORLD_HEIGHT - 16, 28, '#fde047', 260, 110, 4, 'spark');

          const winner: 'player' | 'bot' = tank.owner === 'player' ? 'bot' : 'player';
          const winnerTank = winner === 'player' ? pTank : bTank;
          const info = {
            winner,
            title: `${winnerTank.name} Chiến Thắng!`,
          } as const;
          turnPhaseRef.current = 'game_over';
          setTurnPhase('game_over');
          winnerInfoRef.current = info;
          setWinnerInfo(info);
          soundEngine.startVictoryMusic();
        }
      }

      // Update Projectiles
      const nextProjectiles: ActiveProjectile[] = [];
      for (const p of projectilesRef.current) {
        p.age += dt;
        const b = p.weapon.behavior;
        const enemy = p.shooter === 'player' ? bTank : pTank;

        // Safety lifetime cutoff so nothing can ever soft-lock a turn
        if (p.age > 9) continue;

        // Delayed fuse detonation (Holy Hand Grenade, Mine, Drill completion)
        if (p.armedFuse) {
          p.fuseTimer -= dt;
          if (Math.random() < 0.55) {
            spawnParticles(p.x, p.y, 1, p.weapon.secondaryColor, 65, 90, 2.2, 'spark');
          }
          if (p.fuseTimer <= 0) {
            applyExplosion(p.x, p.y, p.weapon, p.shooter);
            continue;
          }
          nextProjectiles.push(p);
          continue;
        }

        // Mid-air splits (MIRV, Mortar, Cluster, Firework, Rainbarrage, Hopper, Starburst)
        if (!p.isSub && !p.hasSplit) {
          if (
            (b === 'mirv' || b === 'firework' || b === 'rainbarrage' || b === 'starburst') &&
            p.age > 0.25 &&
            p.vy > 10
          ) {
            p.hasSplit = true;
            spawnSplitChildren(p);
            continue;
          }
          if (b === 'mortar' && p.age > 0.35 && p.vy > 120) {
            p.hasSplit = true;
            spawnSplitChildren(p);
            continue;
          }
          if ((b === 'cluster' || b === 'hopper') && p.age > 0.32 && p.vy > 60) {
            p.hasSplit = true;
            spawnSplitChildren(p);
            continue;
          }
        }

        // Homing / DualHoming / SuperSheep / Pigeon steering
        if (
          (b === 'homing' || b === 'dualhoming' || b === 'supersheep' || b === 'pigeon') &&
          p.age > 0.24
        ) {
          const tx = enemy.x - p.x;
          const ty = enemy.y - 12 - p.y;
          const dist = Math.hypot(tx, ty) || 1;
          const turnForce =
            b === 'supersheep' ? 880 : b === 'pigeon' ? 620 : b === 'dualhoming' ? 720 : 690;
          const spd = Math.hypot(p.vx, p.vy) || 420;
          p.vx += (tx / dist) * turnForce * dt;
          p.vy += (ty / dist) * turnForce * dt;
          const newSpd = Math.hypot(p.vx, p.vy) || 1;
          p.vx = (p.vx / newSpd) * spd;
          p.vy = (p.vy / newSpd) * spd;
        }

        // UFO wavy sine motion
        if (b === 'ufo') {
          p.vy += Math.sin(p.age * 13) * 520 * dt;
        }

        // Apply uniform gravity (except straight-line beam weapons like laser)
        const grav = p.weapon.behavior === 'laser' ? 0 : GRAVITY;
        p.vy += grav * dt;

        // Sub-step movement to avoid tunneling through thin terrain ridges
        const steps = 3;
        const subDt = dt / steps;
        let destroyed = false;

        for (let s = 0; s < steps; s++) {
          p.x += p.vx * subDt;
          p.y += p.vy * subDt;

          if (p.x < -30 || p.x > WORLD_WIDTH + 30 || p.y > WORLD_HEIGHT + 30) {
            destroyed = true;
            break;
          }

          // Direct hit on enemy tank (skip flare callers' dummy trigger if flying over, unless direct impact)
          const hitEnemy = Math.hypot(p.x - enemy.x, p.y - (enemy.y - 12)) < 21;
          const hitTerrain = terrain.isSolid(p.x, p.y);

          if (hitEnemy || hitTerrain) {
            // Air-caller flare triggers sky strike!
            if (
              !p.isSub &&
              (b === 'airstrike' || b === 'napalm' || b === 'meteor' || b === 'lightning' || b === 'donkey')
            ) {
              triggerAirCaller(p);
              destroyed = true;
              break;
            }

            // Concrete Donkey smashing downward 3 times
            if (b === 'donkey' && p.isSub && (p.donkeySmashCount ?? 0) > 1 && p.y < BEDROCK_Y - 12) {
              applyExplosion(p.x, p.y, p.weapon, p.shooter);
              p.donkeySmashCount = (p.donkeySmashCount ?? 1) - 1;
              p.y += 18;
              continue;
            }

            // Drill & Shovel tunneling underground!
            if (b === 'drill' && hitTerrain && !hitEnemy && p.drillRemaining > 0) {
              p.drillRemaining -= subDt;
              terrain.carveCrater(p.x, p.y, 11, 'rgba(20, 14, 10, 0.78)');
              if (Math.random() < 0.4) {
                spawnParticles(p.x, p.y, 1, '#78716c', 90, 320, 2.5, 'debris');
              }
              if (Math.random() < 0.25) soundEngine.playDrillSound();
              continue;
            }

            if (b === 'shovel' && hitTerrain && !hitEnemy && p.shovelRemaining > 0) {
              p.shovelRemaining -= subDt;
              terrain.carveCrater(p.x, p.y, 16, 'rgba(24, 16, 10, 0.8)');
              if (Math.random() < 0.45) {
                spawnParticles(p.x, p.y, 2, '#78716c', 110, 340, 3.2, 'debris');
              }
              if (Math.random() < 0.25) soundEngine.playDrillSound();
              continue;
            }

            // Armor piercer punching through thin hills
            if (b === 'piercer' && hitTerrain && !hitEnemy && p.pierceRemaining > 0) {
              const stepDist = Math.hypot(p.vx, p.vy) * subDt;
              p.pierceRemaining -= stepDist;
              terrain.carveCrater(p.x, p.y, 8, 'rgba(30, 41, 59, 0.75)');
              spawnParticles(p.x, p.y, 2, '#7dd3fc', 140, 220, 2, 'spark');
              continue;
            }

            // Bouncing weapons
            if (p.bouncesLeft > 0 && !hitEnemy) {
              p.bouncesLeft--;
              soundEngine.playBounceSound(p.weapon.soundProfile);
              spawnParticles(p.x, p.y, 4, '#a8a29e', 80, 260, 2.5, 'debris');
              p.vy =
                -Math.abs(p.vy) *
                (b === 'bouncyball' || b === 'zigzag'
                  ? 0.85
                  : b === 'sheep' || b === 'iceglider'
                  ? 0.78
                  : 0.62);
              p.vx *= b === 'zigzag' ? -0.82 : b === 'iceglider' ? 0.92 : 0.82;
              p.y -= 5;
              if (b === 'mine' && p.bouncesLeft === 0) {
                p.armedFuse = true;
                p.fuseTimer = 0.45;
              }
              break;
            }

            // Impact splitters: banana, petrol, biotoxin, spider, nailbomb, bouncingmortar
            if (
              (b === 'banana' ||
                b === 'petrol' ||
                b === 'biotoxin' ||
                b === 'spider' ||
                b === 'nailbomb' ||
                b === 'bouncingmortar') &&
              !p.isSub &&
              !p.hasSplit
            ) {
              p.hasSplit = true;
              spawnSplitChildren(p);
              destroyed = true;
              break;
            }

            // Holy Hand Grenade chimes/pauses briefly before massive explosion!
            if (b === 'holy' && !p.armedFuse && !hitEnemy) {
              p.armedFuse = true;
              p.fuseTimer = 0.55;
              p.vx = 0;
              p.vy = 0;
              break;
            }

            // Standard or Sub explosion
            applyExplosion(p.x, p.y, p.weapon, p.shooter);
            destroyed = true;
            break;
          }
        }

        if (!destroyed) {
          // Record continuous position ribbon trail
          p.trail.push({ x: p.x, y: p.y });
          if (p.trail.length > 15) {
            p.trail.shift();
          }

          // Realistic warfare exhaust smoke & burning sparks in flight
          const isRocket =
            b === 'bazooka' ||
            b === 'homing' ||
            b === 'dualhoming' ||
            b === 'mirv' ||
            b === 'airstrike' ||
            b === 'firework' ||
            b === 'armageddon' ||
            b === 'tricannon' ||
            b === 'swarm' ||
            b === 'tectonic';
          const isBurning =
            b === 'flamethrower' ||
            b === 'napalm' ||
            b === 'petrol' ||
            b === 'meteor' ||
            b === 'darkfire' ||
            b === 'magma' ||
            b === 'leapjet';

          if (isRocket) {
            if (Math.random() < 0.75) {
              pushParticle({
                kind: 'smoke',
                x: p.x + (Math.random() - 0.5) * 3,
                y: p.y + (Math.random() - 0.5) * 3,
                prevX: p.x,
                prevY: p.y,
                vx: -p.vx * 0.05 + (Math.random() - 0.5) * 18,
                vy: -p.vy * 0.05 - 12 + (Math.random() - 0.5) * 14,
                life: 0.52 + Math.random() * 0.35,
                maxLife: 0.87,
                size: p.isSub ? 3.2 : 4.6,
                growth: 13,
                drag: 3.2,
                color: 'rgba(203, 213, 225, 0.52)',
                gravity: -22,
                rot: Math.random() * Math.PI * 2,
                vRot: (Math.random() - 0.5) * 3,
              });
            }
            if (Math.random() < 0.55) {
              pushParticle({
                kind: 'spark',
                x: p.x,
                y: p.y,
                prevX: p.x,
                prevY: p.y,
                vx: -p.vx * 0.14 + (Math.random() - 0.5) * 45,
                vy: -p.vy * 0.14 + (Math.random() - 0.5) * 45,
                life: 0.14 + Math.random() * 0.12,
                maxLife: 0.26,
                size: 1.5,
                growth: 0,
                drag: 4,
                color: '#fde047',
                gravity: 80,
                rot: 0,
                vRot: 0,
                additive: true,
              });
            }
          } else if (isBurning) {
            if (Math.random() < 0.7) {
              pushParticle({
                kind: 'fireball',
                x: p.x,
                y: p.y,
                prevX: p.x,
                prevY: p.y,
                vx: (Math.random() - 0.5) * 30,
                vy: -25 - Math.random() * 25,
                life: 0.26,
                maxLife: 0.26,
                size: p.isSub ? 4.2 : 5.8,
                growth: 8,
                drag: 3.5,
                color: p.weapon.secondaryColor,
                secondaryColor: '#991b1b',
                gravity: -35,
                rot: 0,
                vRot: 0,
                additive: true,
              });
            }
            if (Math.random() < 0.45) {
              pushParticle({
                kind: 'smoke',
                x: p.x,
                y: p.y,
                prevX: p.x,
                prevY: p.y,
                vx: (Math.random() - 0.5) * 20,
                vy: -28,
                life: 0.6,
                maxLife: 0.6,
                size: 5.5,
                growth: 14,
                drag: 2.5,
                color: 'rgba(41, 37, 36, 0.65)',
                gravity: -28,
                rot: 0,
                vRot: 0,
              });
            }
          } else if (b === 'dynamite' || b === 'grenade' || b === 'mine') {
            if (Math.random() < 0.45) {
              pushParticle({
                kind: 'spark',
                x: p.x,
                y: p.y - 3,
                prevX: p.x,
                prevY: p.y - 3,
                vx: (Math.random() - 0.5) * 75,
                vy: -40 + (Math.random() - 0.5) * 60,
                life: 0.16,
                maxLife: 0.16,
                size: 1.5,
                growth: 0,
                drag: 4,
                color: '#fef08a',
                gravity: 160,
                rot: 0,
                vRot: 0,
                additive: true,
              });
            }
          }

          nextProjectiles.push(p);
        }
      }
      projectilesRef.current = nextProjectiles;

      // 1-Minute In-Match Banner Flyby & Victory Sky Air Patrol (purely visual, no collisions)
      if (turnPhaseRef.current !== 'game_over') {
        bannerTimer -= dt;
        if (bannerTimer <= 0) {
          bannerTimer = 58 + Math.random() * 8;
          spawnSkyAircraft(true);
        }
      } else if (winnerInfoRef.current) {
        victoryAircraftTimer -= dt;
        if (victoryAircraftTimer <= 0) {
          if (skyAircraftRef.current.length < 4) {
            spawnSkyAircraft(false);
          }
          victoryAircraftTimer = 2.1 + Math.random() * 1.2;
        }
      }

      if (skyAircraftRef.current.length > 0) {
        const nextAircraft: SkyAircraft[] = [];
        for (const craft of skyAircraftRef.current) {
          craft.x += craft.vx * dt;
          craft.bobPhase += dt * (craft.type === 'helicopter' ? 3.2 : 1.8);
          craft.rotorPhase += dt * 42;
          if (craft.x >= -460 && craft.x <= WORLD_WIDTH + 460) {
            nextAircraft.push(craft);
          }
        }
        skyAircraftRef.current = nextAircraft;
      }

      // Realistic Multi-Style Victory Fireworks over winning tank (runs before particle step for immediate streak tails!)
      if (turnPhaseRef.current === 'game_over' && winnerInfoRef.current) {
        const curWinner = winnerInfoRef.current;
        fireworkTimer -= dt;
        if (fireworkTimer <= 0) {
          fireworkTimer = 0.34 + Math.random() * 0.36;
          const palettes: Array<[string, string]> = [
            ['#fde047', '#f97316'],
            ['#f43f5e', '#fef08a'],
            ['#38bdf8', '#e0f2fe'],
            ['#4ade80', '#fde047'],
            ['#c084fc', '#f472b6'],
            ['#fb923c', '#ffffff'],
          ];
          const styles: FireworkStyle[] = ['chrysanthemum', 'peony', 'willow', 'palm', 'strobe'];
          const anchorTank =
            curWinner.winner === 'bot'
              ? bTank
              : curWinner.winner === 'player'
              ? pTank
              : Math.random() > 0.5
              ? pTank
              : bTank;

          const launchCount = Math.random() < 0.42 ? 2 : 1;
          for (let l = 0; l < launchCount; l++) {
            const pair = palettes[Math.floor(Math.random() * palettes.length)];
            const style = styles[Math.floor(Math.random() * styles.length)];
            const lx = anchorTank.x + (Math.random() * 340 - 170);
            const clampedX = Math.max(90, Math.min(WORLD_WIDTH - 90, lx));
            const ly = terrain.getSurfaceY(clampedX, 0) - 6;
            fireworksRef.current.push({
              x: clampedX,
              y: ly,
              prevX: clampedX,
              prevY: ly,
              vx: (Math.random() - 0.5) * 85,
              vy: -430 - Math.random() * 115,
              targetY: Math.max(62, Math.min(255, anchorTank.y - (165 + Math.random() * 145))),
              color: pair[0],
              secondaryColor: pair[1],
              style,
            });
          }
          soundEngine.playFireworkSound();
        }

        const nextFw: FireworkRocket[] = [];
        for (const fw of fireworksRef.current) {
          fw.prevX = fw.x;
          fw.prevY = fw.y;
          fw.x += fw.vx * dt;
          fw.y += fw.vy * dt;
          fw.vy += 170 * dt;

          if (Math.random() < 0.85) {
            pushParticle({
              kind: 'spark',
              x: fw.x + (Math.random() - 0.5) * 2,
              y: fw.y + 3,
              prevX: fw.x,
              prevY: fw.y,
              vx: (Math.random() - 0.5) * 28,
              vy: 45 + Math.random() * 45,
              life: 0.24 + Math.random() * 0.16,
              maxLife: 0.4,
              size: 1.5,
              growth: 0,
              drag: 3.5,
              color: '#fde68a',
              gravity: 120,
              rot: 0,
              vRot: 0,
              additive: true,
            });
          }

          if (fw.y <= fw.targetY || fw.vy >= -25) {
            visualFxRef.current.push({
              kind: 'flash',
              x1: fw.x,
              y1: fw.y,
              x2: fw.x,
              y2: fw.y,
              radius: 145,
              color: '#ffffff',
              secondaryColor: fw.color,
              life: 0.26,
              maxLife: 0.26,
            });

            if (fw.style === 'chrysanthemum') {
              const count = 52;
              for (let i = 0; i < count; i++) {
                const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
                const spd = 165 + Math.random() * 125;
                const life = 0.85 + Math.random() * 0.5;
                pushParticle({
                  kind: 'firework',
                  x: fw.x,
                  y: fw.y,
                  prevX: fw.x,
                  prevY: fw.y,
                  vx: Math.cos(ang) * spd,
                  vy: Math.sin(ang) * spd,
                  life,
                  maxLife: life,
                  size: 2.4,
                  growth: 0,
                  drag: 2.35,
                  color: fw.color,
                  secondaryColor: fw.secondaryColor,
                  gravity: 115,
                  rot: 0,
                  vRot: 0,
                  additive: true,
                });
              }
            } else if (fw.style === 'peony') {
              for (let i = 0; i < 40; i++) {
                const ang = (i / 40) * Math.PI * 2;
                const spd = 215 + (Math.random() - 0.5) * 20;
                const life = 0.85 + Math.random() * 0.35;
                pushParticle({
                  kind: 'firework',
                  x: fw.x,
                  y: fw.y,
                  prevX: fw.x,
                  prevY: fw.y,
                  vx: Math.cos(ang) * spd,
                  vy: Math.sin(ang) * spd,
                  life,
                  maxLife: life,
                  size: 2.6,
                  growth: 0,
                  drag: 2.5,
                  color: fw.color,
                  secondaryColor: '#ffffff',
                  gravity: 105,
                  rot: 0,
                  vRot: 0,
                  additive: true,
                });
              }
              for (let i = 0; i < 20; i++) {
                const ang = (i / 20) * Math.PI * 2;
                const spd = 110 + (Math.random() - 0.5) * 14;
                const life = 0.72 + Math.random() * 0.28;
                pushParticle({
                  kind: 'firework',
                  x: fw.x,
                  y: fw.y,
                  prevX: fw.x,
                  prevY: fw.y,
                  vx: Math.cos(ang) * spd,
                  vy: Math.sin(ang) * spd,
                  life,
                  maxLife: life,
                  size: 2.3,
                  growth: 0,
                  drag: 2.6,
                  color: fw.secondaryColor,
                  gravity: 105,
                  rot: 0,
                  vRot: 0,
                  additive: true,
                });
              }
            } else if (fw.style === 'willow') {
              for (let i = 0; i < 38; i++) {
                const ang = Math.random() * Math.PI * 2;
                const spd = 95 + Math.random() * 145;
                const life = 1.25 + Math.random() * 0.65;
                pushParticle({
                  kind: 'firework',
                  x: fw.x,
                  y: fw.y,
                  prevX: fw.x,
                  prevY: fw.y,
                  vx: Math.cos(ang) * spd,
                  vy: Math.sin(ang) * spd - 20,
                  life,
                  maxLife: life,
                  size: 2.2,
                  growth: 0,
                  drag: 2.9,
                  color: '#fde68a',
                  secondaryColor: '#d97706',
                  gravity: 155,
                  rot: 0,
                  vRot: 0,
                  additive: true,
                });
              }
            } else if (fw.style === 'palm') {
              for (let i = 0; i < 9; i++) {
                const ang = (i / 9) * Math.PI * 2 + Math.random() * 0.2;
                const spd = 190 + Math.random() * 55;
                const life = 0.68 + Math.random() * 0.16;
                pushParticle({
                  kind: 'firework',
                  x: fw.x,
                  y: fw.y,
                  prevX: fw.x,
                  prevY: fw.y,
                  vx: Math.cos(ang) * spd,
                  vy: Math.sin(ang) * spd,
                  life,
                  maxLife: life,
                  size: 3.4,
                  growth: 0,
                  drag: 1.9,
                  color: fw.color,
                  secondaryColor: fw.secondaryColor,
                  gravity: 100,
                  rot: 0,
                  vRot: 0,
                  additive: true,
                  subBurst: true,
                });
              }
            } else {
              for (let i = 0; i < 48; i++) {
                const ang = Math.random() * Math.PI * 2;
                const spd = 75 + Math.random() * 210;
                const life = 0.9 + Math.random() * 0.55;
                pushParticle({
                  kind: 'firework',
                  x: fw.x,
                  y: fw.y,
                  prevX: fw.x,
                  prevY: fw.y,
                  vx: Math.cos(ang) * spd,
                  vy: Math.sin(ang) * spd,
                  life,
                  maxLife: life,
                  size: 2.4,
                  growth: 0,
                  drag: 2.4,
                  color: i % 2 === 0 ? fw.color : fw.secondaryColor,
                  secondaryColor: '#ffffff',
                  gravity: 95,
                  rot: 0,
                  vRot: 0,
                  additive: true,
                  strobe: true,
                });
              }
            }

            spawnParticles(fw.x, fw.y, 4, 'rgba(203, 213, 225, 0.25)', 50, -10, 9, 'smoke');
          } else {
            nextFw.push(fw);
          }
        }
        fireworksRef.current = nextFw;
      }

      // Update Particles with realistic aerodynamic drag, debris ground bounce & size expansion
      const nextParticles: Particle[] = [];
      for (const pt of particlesRef.current) {
        pt.life -= dt;
        if (pt.life <= 0) continue;

        pt.prevX = pt.x;
        pt.prevY = pt.y;

        // Mid-air secondary firework cluster bursts (Palm / Crossette style)
        if (pt.subBurst && pt.life < pt.maxLife * 0.38) {
          pt.subBurst = false;
          for (let k = 0; k < 10; k++) {
            const ang = (k / 10) * Math.PI * 2 + Math.random() * 0.4;
            const spd = 65 + Math.random() * 75;
            const subLife = 0.45 + Math.random() * 0.35;
            nextParticles.push({
              kind: 'firework',
              x: pt.x,
              y: pt.y,
              prevX: pt.x,
              prevY: pt.y,
              vx: pt.vx * 0.25 + Math.cos(ang) * spd,
              vy: pt.vy * 0.25 + Math.sin(ang) * spd,
              life: subLife,
              maxLife: subLife,
              size: 2.2,
              growth: 0,
              drag: 2.6,
              color: pt.secondaryColor || '#ffffff',
              secondaryColor: pt.color,
              gravity: 115,
              rot: 0,
              vRot: 0,
              additive: true,
              strobe: true,
            });
          }
          continue;
        }

        const dragFactor = Math.exp(-pt.drag * dt);
        pt.vx *= dragFactor;
        pt.vy *= dragFactor;
        pt.vy += pt.gravity * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.size = Math.max(0.5, pt.size + pt.growth * dt);
        pt.rot += pt.vRot * dt;

        // Debris rock chunks bounce realistically off hills instead of clipping through terrain
        if (pt.kind === 'debris' && pt.vy > 0 && terrain.isSolid(pt.x, pt.y)) {
          pt.y -= pt.vy * dt;
          pt.vy = -pt.vy * 0.34;
          pt.vx *= 0.55;
          pt.vRot *= 0.45;
          if (Math.abs(pt.vy) < 35) {
            pt.life = Math.min(pt.life, 0.12);
          }
        }

        // Firework stars shed delicate trailing embers on long willow falls
        if (pt.kind === 'firework' && !pt.strobe && Math.random() < 0.08 && nextParticles.length < MAX_PARTICLES - 20) {
          nextParticles.push({
            kind: 'ember',
            x: pt.x,
            y: pt.y,
            prevX: pt.x,
            prevY: pt.y,
            vx: (Math.random() - 0.5) * 18,
            vy: 20 + Math.random() * 25,
            life: 0.25,
            maxLife: 0.25,
            size: 1.2,
            growth: 0,
            drag: 4,
            color: pt.secondaryColor || pt.color,
            gravity: 65,
            rot: 0,
            vRot: 0,
            additive: true,
          });
        }

        nextParticles.push(pt);
      }
      particlesRef.current = nextParticles;

      // Update Floating Damage Numbers
      const nextDamages: FloatingDamage[] = [];
      for (const dmg of damagesRef.current) {
        dmg.life -= dt;
        if (dmg.life <= 0) continue;
        dmg.y += dmg.vy * dt;
        dmg.vy *= 0.96;
        nextDamages.push(dmg);
      }
      damagesRef.current = nextDamages;

      // Update Visual FX (beams, lightning, shockwaves, flashes, muzzle, crater glow, mushroom)
      const nextFx: VisualEffect[] = [];
      for (const fx of visualFxRef.current) {
        fx.life -= dt;
        if (fx.life <= 0) continue;
        nextFx.push(fx);
      }
      visualFxRef.current = nextFx;



      // Check turn transition after projectiles settle
      advanceTurnIfIdle();

      // =====================================================================
      // RENDER FRAME
      // =====================================================================
      const ctx = canvas.getContext('2d')!;
      ctx.save();

      // Screen shake decay
      if (shakeRef.current > 0.2) {
        const sx = (Math.random() - 0.5) * shakeRef.current * 2;
        const sy = (Math.random() - 0.5) * shakeRef.current * 2;
        ctx.translate(sx, sy);
        shakeRef.current *= 0.85;
      } else {
        shakeRef.current = 0;
      }

      // 1. Static Sky & Mountains
      if (bgCanvasRef.current) {
        ctx.drawImage(bgCanvasRef.current, 0, 0);
      } else {
        ctx.fillStyle = '#1e3a5f';
        ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      }

      // 2. Destructible Hill Terrain
      ctx.drawImage(terrain.canvas, 0, 0);

      // 2.5 Decorative Sky Military Jets, Helicopters & Flowing Cloth Banners (no collision!)
      for (const craft of skyAircraftRef.current) {
        drawSkyAircraft(craft, ctx);
      }

      // 3. Player Aim Sightline Guide (dotted Gunny trajectory hint)
      if (activeTurnRef.current === 'player' && turnPhaseRef.current === 'aiming') {
        const { dx, dy } = angleDegToVector(angleRef.current);
        const guideLen = 36 + powerRef.current * 0.95;
        ctx.save();
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.72)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(pTank.x + dx * 32, pTank.y - 20 + dy * 32);
        ctx.lineTo(pTank.x + dx * (32 + guideLen), pTank.y - 20 + dy * (32 + guideLen));
        ctx.stroke();
        ctx.restore();
      }

      // 4. Tanks
      drawTank(ctx, pTank, activeTurnRef.current === 'player');
      drawTank(ctx, bTank, activeTurnRef.current === 'bot');

      // 5. Projectiles & Ascending Fireworks
      for (const p of projectilesRef.current) {
        drawProjectile(ctx, p);
      }
      if (fireworksRef.current.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const fw of fireworksRef.current) {
          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(fw.prevX, fw.prevY);
          ctx.lineTo(fw.x, fw.y);
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(fw.x, fw.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 6. Visual FX (Crater Glow, Mushroom Columns, Beams, Lightning, Shockwaves, Flashes, Muzzle)
      for (const fx of visualFxRef.current) {
        const t = Math.max(0, fx.life / fx.maxLife);
        const progress = 1 - t;
        ctx.save();

        if (fx.kind === 'crater_glow') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = t * 0.48;
          const rg = ctx.createRadialGradient(fx.x1, fx.y1, fx.radius * 0.2, fx.x1, fx.y1, fx.radius * 1.15);
          rg.addColorStop(0, 'rgba(251, 146, 60, 0.55)');
          rg.addColorStop(0.65, fx.color);
          rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(fx.x1, fx.y1, fx.radius * 1.15, 0, Math.PI * 2);
          ctx.fill();
        } else if (fx.kind === 'mushroom') {
          const riseY = fx.y1 + (fx.y2 - fx.y1) * Math.min(1, progress * 1.35);
          const capR = fx.radius * (0.45 + progress * 0.75);
          // Rising smoky stem
          ctx.globalAlpha = t * 0.72;
          const stemGrad = ctx.createLinearGradient(fx.x1 - capR * 0.35, 0, fx.x1 + capR * 0.35, 0);
          stemGrad.addColorStop(0, 'rgba(24, 24, 27, 0.15)');
          stemGrad.addColorStop(0.5, fx.secondaryColor || '#3f3f46');
          stemGrad.addColorStop(1, 'rgba(24, 24, 27, 0.15)');
          ctx.fillStyle = stemGrad;
          ctx.fillRect(fx.x1 - capR * 0.28, riseY, capR * 0.56, Math.max(8, fx.y1 - riseY));

          // Toroidal mushroom cap
          ctx.fillStyle = fx.secondaryColor || '#27272a';
          ctx.beginPath();
          ctx.ellipse(fx.x1, riseY, capR, capR * 0.52, 0, 0, Math.PI * 2);
          ctx.fill();

          // Glowing internal fire core inside mushroom cap
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = t * t * 0.65;
          ctx.fillStyle = fx.color;
          ctx.beginPath();
          ctx.ellipse(fx.x1, riseY + 4, capR * 0.68, capR * 0.3, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (fx.kind === 'flash') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = t * t * 0.92;
          const r = fx.radius * (0.4 + progress * 0.65);
          const fg = ctx.createRadialGradient(fx.x1, fx.y1, 1, fx.x1, fx.y1, r);
          fg.addColorStop(0, '#ffffff');
          fg.addColorStop(0.28, fx.color);
          fg.addColorStop(0.65, fx.secondaryColor || fx.color);
          fg.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(fx.x1, fx.y1, r, 0, Math.PI * 2);
          ctx.fill();
        } else if (fx.kind === 'muzzle') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = t;
          const ang = Math.atan2(fx.y2 - fx.y1, fx.x2 - fx.x1);
          const len = Math.hypot(fx.x2 - fx.x1, fx.y2 - fx.y1) * (0.65 + t * 0.45);
          ctx.translate(fx.x1, fx.y1);
          ctx.rotate(ang);
          // Main forward muzzle blast spike
          ctx.fillStyle = fx.secondaryColor || '#f97316';
          ctx.beginPath();
          ctx.moveTo(0, -fx.radius * 0.35);
          ctx.lineTo(len, 0);
          ctx.lineTo(0, fx.radius * 0.35);
          ctx.closePath();
          ctx.fill();
          // Muzzle-brake side vents
          ctx.beginPath();
          ctx.moveTo(2, 0);
          ctx.lineTo(-4, -fx.radius * 0.95);
          ctx.lineTo(7, -fx.radius * 0.25);
          ctx.moveTo(2, 0);
          ctx.lineTo(-4, fx.radius * 0.95);
          ctx.lineTo(7, fx.radius * 0.25);
          ctx.fill();
          // White-hot core
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.moveTo(0, -fx.radius * 0.16);
          ctx.lineTo(len * 0.68, 0);
          ctx.lineTo(0, fx.radius * 0.16);
          ctx.closePath();
          ctx.fill();
        } else if (fx.kind === 'shockwave') {
          const r = fx.radius * (0.14 + Math.pow(progress, 0.62) * 0.86);
          ctx.globalAlpha = t * 0.85;
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = Math.max(1.2, 5.5 * t);
          ctx.beginPath();
          ctx.arc(fx.x1, fx.y1, r, 0, Math.PI * 2);
          ctx.stroke();
        } else if (fx.kind === 'beam') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = t;
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = fx.radius * t * 2.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(fx.x1, fx.y1);
          ctx.lineTo(fx.x2, fx.y2);
          ctx.stroke();

          // Electric crackle zig-zag wrapping beam
          ctx.strokeStyle = '#bae6fd';
          ctx.lineWidth = 1.8 * t;
          ctx.beginPath();
          ctx.moveTo(fx.x1, fx.y1);
          const bSegs = 12;
          for (let i = 1; i < bSegs; i++) {
            const bt = i / bSegs;
            ctx.lineTo(
              fx.x1 + (fx.x2 - fx.x1) * bt + (Math.random() - 0.5) * 18 * t,
              fx.y1 + (fx.y2 - fx.y1) * bt + (Math.random() - 0.5) * 18 * t
            );
          }
          ctx.lineTo(fx.x2, fx.y2);
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1.5, 3.5 * t);
          ctx.beginPath();
          ctx.moveTo(fx.x1, fx.y1);
          ctx.lineTo(fx.x2, fx.y2);
          ctx.stroke();
        } else if (fx.kind === 'lightning') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = t;
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = Math.max(1.5, fx.radius * 0.35 * t);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(fx.x1, fx.y1);
          const segs = 9;
          for (let i = 1; i < segs; i++) {
            const lt = i / segs;
            const lx = fx.x1 + (fx.x2 - fx.x1) * lt + (Math.random() - 0.5) * 28;
            const ly = fx.y1 + (fx.y2 - fx.y1) * lt + (Math.random() - 0.5) * 14;
            ctx.lineTo(lx, ly);
          }
          ctx.lineTo(fx.x2, fx.y2);
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(0.9, 1.8 * t);
          ctx.stroke();
        } else if (fx.kind === 'warp') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = t * 0.85;
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = Math.max(2, 14 * t);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(fx.x1, fx.y1);
          ctx.lineTo(fx.x2, fx.y2);
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1, 4 * t);
          ctx.stroke();
        } else if (fx.kind === 'smiley') {
          // Animated golden Smiley Face rising from abyss when a tank plunges down!
          const curY = fx.y1 + (fx.y2 - fx.y1) * Math.min(1, progress * 1.4);
          const bounce = Math.sin(progress * Math.PI * 6) * 5;
          const r = fx.radius * (0.75 + Math.sin(Math.min(1, progress * 4) * Math.PI * 0.5) * 0.28);
          ctx.globalAlpha = Math.min(1, t * 2.2);

          // Outer celebratory halo
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = 'rgba(253, 224, 71, 0.35)';
          ctx.beginPath();
          ctx.arc(fx.x1, curY + bounce, r * 1.38, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Face disk
          const sg = ctx.createRadialGradient(fx.x1 - r * 0.25, curY + bounce - r * 0.25, 4, fx.x1, curY + bounce, r);
          sg.addColorStop(0, '#fef08a');
          sg.addColorStop(0.7, '#facc15');
          sg.addColorStop(1, '#ea580c');
          ctx.fillStyle = sg;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(fx.x1, curY + bounce, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Happy winking/arcing eyes & big cheerful grin
          ctx.strokeStyle = '#0f172a';
          ctx.fillStyle = '#0f172a';
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          // Left eye arch
          ctx.beginPath();
          ctx.arc(fx.x1 - r * 0.33, curY + bounce - r * 0.16, r * 0.16, Math.PI * 1.08, Math.PI * 1.92);
          ctx.stroke();
          // Right eye arch
          ctx.beginPath();
          ctx.arc(fx.x1 + r * 0.33, curY + bounce - r * 0.16, r * 0.16, Math.PI * 1.08, Math.PI * 1.92);
          ctx.stroke();

          // Big happy grin
          ctx.fillStyle = '#991b1b';
          ctx.beginPath();
          ctx.arc(fx.x1, curY + bounce + r * 0.08, r * 0.52, 0.12 * Math.PI, 0.88 * Math.PI);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Playful "HIHI!" banner above smiley
          ctx.font = 'bold 20px "Chakra Petch", sans-serif';
          ctx.textAlign = 'center';
          ctx.lineWidth = 4;
          ctx.strokeStyle = '#0f172a';
          ctx.strokeText('HIHI! TỤT HỐ!', fx.x1, curY + bounce - r - 12);
          ctx.fillStyle = '#fef08a';
          ctx.fillText('HIHI! TỤT HỐ!', fx.x1, curY + bounce - r - 12);
        }
        ctx.restore();
      }

      // 7. Layered Realistic Particles (Smoke & Debris first, then Additive Fireballs, Sparks & Fireworks)
      // Pass A: Non-additive (smoke, tumbling rock debris, ice crystals)
      for (const pt of particlesRef.current) {
        if (pt.additive) continue;
        const alpha = Math.max(0, pt.life / pt.maxLife);
        ctx.save();
        ctx.globalAlpha = pt.kind === 'smoke' ? alpha * 0.65 : alpha;
        if (pt.kind === 'debris') {
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot);
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.moveTo(-pt.size, -pt.size * 0.5);
          ctx.lineTo(pt.size * 0.4, -pt.size);
          ctx.lineTo(pt.size, pt.size * 0.4);
          ctx.lineTo(-pt.size * 0.3, pt.size * 0.8);
          ctx.closePath();
          ctx.fill();
        } else if (pt.kind === 'crystal') {
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot);
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.moveTo(0, -pt.size * 1.8);
          ctx.lineTo(pt.size * 0.85, 0);
          ctx.lineTo(0, pt.size * 1.8);
          ctx.lineTo(-pt.size * 0.85, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          // Volumetric two-layer battlefield smoke cloud (soft outer feather + inner core)
          ctx.fillStyle = pt.color;
          ctx.globalAlpha = alpha * 0.28;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size * 1.28, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = alpha * 0.52;
          ctx.beginPath();
          ctx.arc(pt.x - pt.size * 0.14, pt.y - pt.size * 0.14, pt.size * 0.78, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Pass B: Additive incandescent fireballs, shrapnel spark streaks, embers & fireworks
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const pt of particlesRef.current) {
        if (!pt.additive) continue;
        const alpha = Math.max(0, pt.life / pt.maxLife);

        if (pt.kind === 'fireball') {
          ctx.globalAlpha = alpha * 0.82;
          const r = pt.size;
          const fg = ctx.createRadialGradient(pt.x, pt.y, 0.5, pt.x, pt.y, r);
          fg.addColorStop(0, pt.color);
          fg.addColorStop(0.55, pt.secondaryColor || pt.color);
          fg.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          ctx.fill();
        } else if (pt.kind === 'spark' || pt.kind === 'firework') {
          const strobeAlpha =
            pt.strobe && Math.sin(pt.life * 45 + pt.x) < -0.2 ? alpha * 0.15 : alpha;
          ctx.globalAlpha = strobeAlpha;

          // Velocity-aligned motion streak tail
          const tailDx = pt.x - pt.prevX;
          const tailDy = pt.y - pt.prevY;
          const streakScale = pt.kind === 'firework' ? 3.1 : 2.3;
          ctx.strokeStyle =
            pt.kind === 'firework' && alpha < 0.55 && pt.secondaryColor
              ? pt.secondaryColor
              : pt.color;
          ctx.lineWidth = pt.size * (0.45 + alpha * 0.55);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pt.x - tailDx * streakScale, pt.y - tailDy * streakScale);
          ctx.lineTo(pt.x, pt.y);
          ctx.stroke();

          // Bright star head on fireworks
          if (pt.kind === 'firework') {
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size * 0.52, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // Floating hot embers
          ctx.globalAlpha = alpha * (0.6 + 0.4 * Math.sin(pt.life * 20));
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      ctx.globalAlpha = 1;

      // 8. Floating Damage Numbers rising from hit tanks
      for (const dmg of damagesRef.current) {
        const alpha = Math.min(1, (dmg.life / dmg.maxLife) * 1.4);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = 'bold 22px "Chakra Petch", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#0f172a';
        ctx.strokeText(dmg.text, dmg.x, dmg.y);
        ctx.fillStyle = dmg.color;
        ctx.fillText(dmg.text, dmg.x, dmg.y);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [applyExplosion, pushParticle, spawnParticles]);

  // 360° Rotary Angle Dial Drag Interaction
  const updateAngleFromDialPointer = (clientX: number, clientY: number) => {
    if (!dialRef.current || activeTurn !== 'player' || turnPhase !== 'aiming') return;
    const rect = dialRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const deg = Math.round(vectorToAngleDeg(clientX - cx, clientY - cy));
    setAngleDeg(deg);
  };

  // Direct Canvas Pointer Aiming (convenient for both PC mouse and touch!)
  const updateAimFromCanvasPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const pTank = playerTankRef.current;
    if (!canvas || !pTank || activeTurn !== 'player' || turnPhase !== 'aiming') return;

    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / WORLD_WIDTH, rect.height / WORLD_HEIGHT);
    const drawnW = WORLD_WIDTH * scale;
    const drawnH = WORLD_HEIGHT * scale;
    const offsetX = rect.left + (rect.width - drawnW) / 2;
    const offsetY = rect.top + (rect.height - drawnH) / 2;

    const worldX = (clientX - offsetX) / scale;
    const worldY = (clientY - offsetY) / scale;
    const dx = worldX - pTank.x;
    const dy = worldY - (pTank.y - 16);

    const deg = Math.round(vectorToAngleDeg(dx, dy));
    setAngleDeg(deg);
  };

  const adjustAngle = (delta: number) => {
    if (activeTurn !== 'player' || turnPhase !== 'aiming') return;
    setAngleDeg((prev) => {
      let next = prev + delta;
      if (next > 180) next -= 360;
      if (next < -180) next += 360;
      return next;
    });
  };

  const currentRoundDisplay = Math.min(
    TOTAL_TURNS_PER_SIDE,
    Math.max(1, activeTurn === 'player' ? playerShotsTaken + 1 : botShotsTaken + 1)
  );
  const canPlayerAct =
    activeTurn === 'player' &&
    turnPhase === 'aiming' &&
    !isPlayerMoving &&
    playerWeapons.length > 0;
  const { dx: dialDx, dy: dialDy } = angleDegToVector(angleDeg);

  return (
    <div
      className={
        isExpandedMode
          ? 'fixed inset-0 z-50 h-[100dvh] w-screen overflow-hidden bg-slate-950 text-slate-100 flex flex-col select-none'
          : 'h-[100dvh] w-full overflow-hidden bg-slate-950 text-slate-100 flex flex-col select-none'
      }
    >
      {/* TOP SCOREBOARD HUD */}
      <header
        className={`bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0 z-20 ${
          isExpandedMode && isMobileDevice ? 'px-2 py-1' : 'px-2.5 sm:px-4 py-1.5'
        }`}
      >
        {/* Player Side */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <span
            className="w-4 h-4 sm:w-5 sm:h-5 rounded border border-slate-950 shrink-0 shadow"
            style={{ backgroundColor: playerColor.primary }}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`font-display font-bold text-xs sm:text-sm truncate max-w-[100px] sm:max-w-[170px] ${
                  activeTurn === 'player' && turnPhase !== 'game_over'
                    ? 'text-amber-300 animate-turn-blink drop-shadow-[0_0_8px_rgba(252,211,77,0.75)]'
                    : 'text-slate-200'
                }`}
              >
                {displayPlayerName}
              </span>
              <span className="font-mono-num text-xs sm:text-sm font-bold text-amber-400">
                {playerScore} đ
              </span>
            </div>
            <div className="text-[10px] sm:text-[11px] text-slate-400 font-mono-num">
              Đạn: {playerWeapons.length}/{TOTAL_TURNS_PER_SIDE} · {playerMovesLeft}/{TOTAL_MOVES_PER_MATCH}
            </div>
          </div>
        </div>

        {/* Center Round Indicator + Single Zoom/Fullscreen Toggle */}
        <div className="flex items-center justify-center gap-1.5 sm:gap-2 shrink-0 px-1.5">
          <div className="text-xs sm:text-sm font-mono-num font-bold text-slate-200 whitespace-nowrap">
            {turnPhase === 'game_over' ? 'Kết Thúc!' : `Lượt ${currentRoundDisplay}/${TOTAL_TURNS_PER_SIDE}`}
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onToggleExpand();
            }}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700/80 text-slate-200 cursor-pointer transition-colors"
            title={isExpandedMode ? 'Thu nhỏ màn hình' : 'Phóng to toàn màn hình'}
            aria-label={isExpandedMode ? 'Thu nhỏ màn hình' : 'Phóng to toàn màn hình'}
          >
            {isExpandedMode ? (
              <Minimize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400" />
            )}
          </button>
        </div>

        {/* Bot Side + Mute */}
        <div className="flex items-center justify-end gap-2 sm:gap-3 min-w-0 flex-1">
          <div className="min-w-0 text-right">
            <div className="flex items-center justify-end gap-2">
              <span className="font-mono-num text-xs sm:text-sm font-bold text-sky-400">
                {botScore} đ
              </span>
              <span
                className={`font-display font-bold text-xs sm:text-sm truncate max-w-[100px] sm:max-w-[170px] ${
                  activeTurn === 'bot' && turnPhase !== 'game_over'
                    ? 'text-sky-300 animate-turn-blink drop-shadow-[0_0_8px_rgba(125,211,252,0.75)]'
                    : 'text-amber-200'
                }`}
              >
                {botIdentity.name}
              </span>
            </div>
            <div className="text-[10px] sm:text-[11px] text-slate-400 font-mono-num">
              Đạn: {botWeapons.length}/{TOTAL_TURNS_PER_SIDE} · {botMovesLeft}/{TOTAL_MOVES_PER_MATCH}
            </div>
          </div>
          <span
            className="w-4 h-4 sm:w-5 sm:h-5 rounded border border-slate-950 shrink-0 shadow"
            style={{ backgroundColor: botIdentity.color.primary }}
          />
          <button
            type="button"
            onClick={onToggleMute}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer shrink-0"
            aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>
      </header>

      {/* MAIN DESTRUCTIBLE ARENA CANVAS */}
      <main className="flex-1 min-h-0 relative bg-[#0f172a] flex items-center justify-center overflow-hidden">
        <canvas
          ref={canvasRef}
          width={WORLD_WIDTH}
          height={WORLD_HEIGHT}
          onPointerDown={(e) => {
            soundEngine.unlock();
            if (!canPlayerAct) return;
            isDraggingCanvasRef.current = true;
            updateAimFromCanvasPointer(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!isDraggingCanvasRef.current) return;
            updateAimFromCanvasPointer(e.clientX, e.clientY);
          }}
          onPointerUp={() => {
            isDraggingCanvasRef.current = false;
          }}
          onPointerLeave={() => {
            isDraggingCanvasRef.current = false;
          }}
          className="w-full h-full object-contain touch-none cursor-crosshair"
        />

        {/* Weapon Popover List (opens upward cleanly above control dock) */}
        {weaponDrawerOpen && canPlayerAct && (
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-[96%] max-w-3xl bg-slate-900/95 backdrop-blur-md border border-amber-500/50 rounded-xl shadow-2xl p-2.5 sm:p-3 z-30">
            <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 mb-2">
              <span className="font-display font-bold text-xs sm:text-sm text-amber-300">
                Chọn Vũ Khí Bắn (Còn {playerWeapons.length}/20 — Dùng 1 lần sẽ mất)
              </span>
              <button
                type="button"
                onClick={() => setWeaponDrawerOpen(false)}
                className="text-xs text-slate-400 hover:text-white px-2 py-0.5 rounded bg-slate-800 cursor-pointer"
              >
                Đóng
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-1.5 max-h-[38dvh] overflow-y-auto weapon-scroll pr-1">
              {playerWeapons.map((w) => {
                const isSelected = w.id === selectedWeapon?.id;
                const dmgLabel =
                  w.damage === 0
                    ? '0'
                    : w.subProjectiles > 1
                    ? `${w.damage}×${w.subProjectiles}`
                    : `${w.damage}`;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      setSelectedWeapon(w);
                      setWeaponDrawerOpen(false);
                    }}
                    className={`flex items-center gap-2 p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-amber-500/20 border-amber-400'
                        : 'bg-slate-950/75 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <WeaponIcon weapon={w} size={22} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold text-slate-100 truncate">{w.name}</div>
                      <div className="text-[10px] text-slate-400 font-mono-num">
                        ST:{dmgLabel} · R:{w.blastRadius}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* VICTORY OVERLAY (Compact so fireworks stay visible above tank!) */}
        {turnPhase === 'game_over' && winnerInfo && (
          <div className="absolute inset-x-0 top-3 sm:top-6 flex justify-center px-3 z-40 pointer-events-none">
            <div className="pointer-events-auto w-full max-w-md bg-slate-900/92 backdrop-blur-md border-2 border-amber-400 rounded-2xl p-4 sm:p-5 shadow-2xl text-center">
              <div className="text-xs font-semibold text-amber-300 mb-1">
                {playerShotsTaken >= TOTAL_TURNS_PER_SIDE && botShotsTaken >= TOTAL_TURNS_PER_SIDE
                  ? 'Kết thúc 20 lượt đấu'
                  : 'Xe tank rơi xuống vực thẳm!'}
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white mb-3">
                {winnerInfo.title}
              </h2>

              <div className="grid grid-cols-2 gap-2 bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 mb-4">
                <div className="flex flex-col items-center">
                  <span className="text-xs text-slate-400 truncate max-w-full">{displayPlayerName}</span>
                  <span className="font-mono-num text-lg sm:text-xl font-bold text-amber-400">
                    {playerScore} điểm
                  </span>
                </div>
                <div className="flex flex-col items-center border-l border-slate-800">
                  <span className="text-xs text-slate-400 truncate max-w-full">{botIdentity.name}</span>
                  <span className="font-mono-num text-lg sm:text-xl font-bold text-sky-400">
                    {botScore} điểm
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.stopVictoryMusic();
                    soundEngine.playUiClick();
                    onRematchSameBot();
                  }}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm sm:text-base transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Tái Đấu</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.stopVictoryMusic();
                    soundEngine.playUiClick();
                    onChangeNewBot();
                  }}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-display font-bold text-sm sm:text-base transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Users className="w-4 h-4" />
                  <span>Bot Khác</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* BOTTOM GUNNY-STYLE CONTROL DOCK */}
      <footer className="bg-slate-900 border-t border-slate-800 px-2 sm:px-3 py-1.5 sm:py-2 shrink-0 z-20">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-1.5 sm:gap-3">
          {/* 0. COMPACT TANK MOVE ARROWS + COUNT (No text label) */}
          <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-1.5 sm:px-2 py-1.5 flex flex-col items-center gap-1 shrink-0">
            <span className="font-mono-num text-[11px] font-bold text-emerald-400 leading-none">
              {playerMovesLeft}/{TOTAL_MOVES_PER_MATCH}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!canPlayerAct || playerMovesLeft <= 0}
                onClick={() => handleMoveTank(-1)}
                className="w-8 h-7 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center text-slate-100 cursor-pointer transition-colors"
                aria-label="Lùi trái"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!canPlayerAct || playerMovesLeft <= 0}
                onClick={() => handleMoveTank(1)}
                className="w-8 h-7 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center text-slate-100 cursor-pointer transition-colors"
                aria-label="Tới phải"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 1. WIDE PRIMARY POWER SLIDER (0 - 100) */}
          <div className="flex-1 min-w-[165px] sm:min-w-[260px] bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 sm:px-3.5 py-1.5 flex flex-col gap-0.5">
            <div className="flex items-center justify-between text-[11px] sm:text-xs">
              <span className="font-semibold text-slate-300">Lực Bắn</span>
              <span className="font-mono-num font-bold text-amber-400 text-xs sm:text-sm">
                {power} / 100
              </span>
            </div>
            <div className="relative w-full flex items-center">
              {lastPlayerPower !== null && (
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-0.5 h-4 bg-white/85 pointer-events-none z-10"
                  style={{ left: `${lastPlayerPower}%` }}
                  title={`Lực phát trước: ${lastPlayerPower}`}
                />
              )}
              <input
                type="range"
                min={0}
                max={100}
                value={power}
                disabled={!canPlayerAct}
                onChange={(e) => setPower(Number(e.target.value))}
                className="arcade-slider w-full rounded-full"
                style={{
                  background: `linear-gradient(90deg, #10b981 0%, #f59e0b ${power}%, #1e293b ${power}%, #1e293b 100%)`,
                }}
                aria-label="Thanh kéo lực bắn"
              />
            </div>
          </div>

          {/* 2. COMPACT 360° BARREL ANGLE CONTROL (Dial + -1 / +1 only) */}
          <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-2 py-1.5 flex items-center gap-1.5 shrink-0">
            {/* Interactive 360° Rotary Dial */}
            <div
              ref={dialRef}
              onPointerDown={(e) => {
                if (!canPlayerAct) return;
                isDraggingDialRef.current = true;
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                updateAngleFromDialPointer(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!isDraggingDialRef.current) return;
                updateAngleFromDialPointer(e.clientX, e.clientY);
              }}
              onPointerUp={() => {
                isDraggingDialRef.current = false;
              }}
              className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-slate-900 border-2 border-slate-700 flex items-center justify-center cursor-pointer touch-none shrink-0"
              title="Xoay 360° hướng nòng súng"
            >
              {/* 0° North reference tick */}
              <div className="absolute top-0.5 left-1/2 -translate-x-1/2 w-0.5 h-1.5 bg-amber-400/70" />
              {/* Barrel direction needle */}
              <div
                className="absolute left-1/2 top-1/2 w-1 h-4 origin-bottom rounded-full bg-amber-400"
                style={{
                  transform: `translate(-50%, -100%) rotate(${angleDeg}deg)`,
                }}
              />
              <div className="w-2 h-2 rounded-full bg-slate-200 border border-slate-950 z-10" />
              {/* Indicator dot on rim */}
              <div
                className="absolute w-1.5 h-1.5 rounded-full bg-rose-400 pointer-events-none"
                style={{
                  left: `calc(50% + ${dialDx * 15}px - 3px)`,
                  top: `calc(50% + ${dialDy * 15}px - 3px)`,
                }}
              />
            </div>

            <div className="flex flex-col items-center gap-1">
              <span className="font-mono-num text-xs font-bold text-sky-300 leading-none">
                {angleDeg > 0 ? `+${angleDeg}°` : `${angleDeg}°`}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!canPlayerAct}
                  onClick={() => adjustAngle(-1)}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-[11px] font-mono-num font-bold text-slate-200 cursor-pointer"
                >
                  -1
                </button>
                <button
                  type="button"
                  disabled={!canPlayerAct}
                  onClick={() => adjustAngle(1)}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-[11px] font-mono-num font-bold text-slate-200 cursor-pointer"
                >
                  +1
                </button>
              </div>
            </div>
          </div>

          {/* 3. WEAPON SELECTOR DROPDOWN BUTTON */}
          <button
            type="button"
            disabled={!canPlayerAct || playerWeapons.length === 0}
            onClick={() => {
              soundEngine.playUiClick();
              setWeaponDrawerOpen((o) => !o);
            }}
            className="bg-slate-950/90 hover:bg-slate-800 disabled:opacity-45 border border-slate-700 hover:border-amber-400 rounded-xl px-2 sm:px-3 py-1.5 flex items-center gap-1.5 sm:gap-2 min-w-[105px] sm:min-w-[185px] max-w-[220px] transition-colors cursor-pointer shrink-0"
          >
            {selectedWeapon ? (
              <>
                <WeaponIcon weapon={selectedWeapon} size={26} />
                <div className="min-w-0 flex-1 text-left">
                  <div className="text-xs font-bold text-white truncate">{selectedWeapon.name}</div>
                  <div className="text-[10px] text-amber-400 font-mono-num">
                    ST:{selectedWeapon.damage === 0 ? '0' : selectedWeapon.damage}
                    {selectedWeapon.damage > 0 && selectedWeapon.subProjectiles > 1
                      ? `×${selectedWeapon.subProjectiles}`
                      : ''}{' '}
                    · Còn {playerWeapons.length}
                  </div>
                </div>
              </>
            ) : (
              <span className="text-xs text-slate-400">Hết đạn</span>
            )}
            {weaponDrawerOpen ? (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          {/* 4. FIRE BUTTON */}
          <button
            type="button"
            disabled={!canPlayerAct}
            onClick={handlePlayerFire}
            className="h-12 px-4 sm:px-7 rounded-xl bg-gradient-to-b from-rose-500 to-red-600 hover:from-rose-400 hover:to-red-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white font-display font-bold text-sm sm:text-lg tracking-wider shadow-lg shadow-red-600/25 active:translate-y-0.5 transition-all flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Flame className="w-4 h-4 sm:w-5 sm:h-5" />
            <span>BẮN!</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
