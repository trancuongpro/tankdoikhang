export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 620;
export const GRAVITY = 520; // px / s^2
export const MAX_LAUNCH_SPEED = 940; // px / s at power = 100
export const BEDROCK_Y = WORLD_HEIGHT; // Open void/abyss below terrain!

export interface TankMoveResult {
  x: number;
  y: number;
  movedPixels: number;
  blocked: boolean;
}

export interface TerrainEngine {
  width: number;
  height: number;
  mask: Uint8Array;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  isSolid: (x: number, y: number) => boolean;
  carveCrater: (cx: number, cy: number, radius: number, scorchColor?: string) => void;
  addDirtMound: (
    cx: number,
    cy: number,
    radius: number,
    bodyColor?: string,
    crustColor?: string
  ) => void;
  getSurfaceY: (x: number, startY?: number) => number;
  getSurfaceSlope: (x: number, y: number) => number;
  getHighestYBetween: (x1: number, x2: number) => number;
  stepMoveTank: (
    startX: number,
    startY: number,
    dir: -1 | 1,
    maxDistance: number,
    otherTankX: number
  ) => TankMoveResult;
}

export function generateHillTerrain(): TerrainEngine {
  const width = WORLD_WIDTH;
  const height = WORLD_HEIGHT;
  const mask = new Uint8Array(width * height);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Randomized realistic mountain & valley relief parameters (unique every match)
  const baseHeight = 365 + Math.random() * 48; // 365..413
  const amp1 = 44 + Math.random() * 58;
  const freq1 = 0.003 + Math.random() * 0.0025;
  const phase1 = Math.random() * Math.PI * 2;

  const amp2 = 22 + Math.random() * 34;
  const freq2 = 0.0078 + Math.random() * 0.0045;
  const phase2 = Math.random() * Math.PI * 2;

  const ridgeAmp = 18 + Math.random() * 24;
  const ridgeFreq = 0.011 + Math.random() * 0.008;
  const ridgePhase = Math.random() * Math.PI * 2;

  const microAmp = 4 + Math.random() * 6;
  const microFreq = 0.042 + Math.random() * 0.025;
  const microPhase = Math.random() * Math.PI * 2;

  const peakCount = 2 + Math.floor(Math.random() * 3);
  const peaks = Array.from({ length: peakCount }, () => ({
    center: 180 + Math.random() * (width - 360),
    height: (Math.random() > 0.22 ? -1 : 1) * (50 + Math.random() * 95),
    spread: 58 + Math.random() * 95,
  }));

  const topHeights = new Float32Array(width);

  for (let x = 0; x < width; x++) {
    const ridged = (1 - Math.abs(Math.sin(x * ridgeFreq + ridgePhase))) * 2 - 1;
    let y =
      baseHeight +
      Math.sin(x * freq1 + phase1) * amp1 +
      Math.sin(x * freq2 + phase2) * amp2 -
      ridged * ridgeAmp +
      Math.sin(x * microFreq + microPhase) * microAmp;

    for (const p of peaks) {
      const dist = x - p.center;
      y += p.height * Math.exp(-(dist * dist) / (2 * p.spread * p.spread));
    }

    y = Math.max(185, Math.min(height - 76, y));
    topHeights[x] = y;

    const startY = Math.floor(y);
    for (let py = startY; py < height; py++) {
      mask[py * width + x] = 1;
    }
  }

  // 1. Deep granite & mountain earth body
  const rockGrad = ctx.createLinearGradient(0, 180, 0, height);
  rockGrad.addColorStop(0, '#635347');
  rockGrad.addColorStop(0.22, '#4b3d34');
  rockGrad.addColorStop(0.55, '#332924');
  rockGrad.addColorStop(0.85, '#211c19');
  rockGrad.addColorStop(1, '#141110');

  ctx.beginPath();
  ctx.moveTo(0, height);
  for (let x = 0; x < width; x++) {
    ctx.lineTo(x, topHeights[x]);
  }
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fillStyle = rockGrad;
  ctx.fill();

  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';

  // 2. Diagonal sedimentary rock strata & mineral veins
  for (let i = 0; i < 9; i++) {
    const bandY = 215 + i * 48;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.032)' : 'rgba(0, 0, 0, 0.12)';
    ctx.beginPath();
    ctx.moveTo(0, bandY);
    for (let x = 0; x <= width; x += 24) {
      ctx.lineTo(x, bandY + Math.sin(x * 0.009 + i * 1.3) * 18 + x * 0.03);
    }
    ctx.lineTo(width, bandY + 26 + width * 0.03);
    ctx.lineTo(0, bandY + 26);
    ctx.closePath();
    ctx.fill();
  }

  // 3. Scattered embedded rocks & boulders inside soil
  for (let i = 0; i < 160; i++) {
    const rx = (i * 173 + 37) % width;
    const minY = topHeights[rx] + 22;
    if (minY >= height - 18) continue;
    const ry = minY + ((i * 97 + 19) % Math.max(12, Math.floor(height - 14 - minY)));
    const rw = 4 + (i % 7) * 1.8;
    const rh = 2.5 + (i % 5) * 1.2;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(168, 162, 158, 0.16)' : 'rgba(12, 10, 9, 0.28)';
    ctx.beginPath();
    ctx.ellipse(rx, ry, rw, rh, (i % 6) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Vertical cliff shadow shading on steep east-facing slopes
  for (let x = 2; x < width - 2; x += 3) {
    const slope = (topHeights[x + 2] - topHeights[x - 2]) / 4;
    if (slope > 0.35) {
      ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.28, slope * 0.16)})`;
      ctx.fillRect(x, topHeights[x], 3, height - topHeights[x]);
    } else if (slope < -0.35) {
      ctx.fillStyle = `rgba(255, 245, 225, ${Math.min(0.11, Math.abs(slope) * 0.06)})`;
      ctx.fillRect(x, topHeights[x], 3, 28);
    }
  }

  // 5. Realistic slope-dependent surface crust
  for (let x = 0; x < width - 1; x++) {
    const xNext = Math.min(width - 1, x + 2);
    const slope = Math.abs(topHeights[xNext] - topHeights[x]) / 2;
    const y0 = topHeights[x];
    const y1 = topHeights[x + 1];

    if (slope > 0.92) {
      ctx.strokeStyle = '#57534e';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(x, y0 + 4);
      ctx.lineTo(x + 1, y1 + 4);
      ctx.stroke();

      ctx.strokeStyle = '#a8a29e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y0 + 1);
      ctx.lineTo(x + 1, y1 + 1);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(x, y0 + 9);
      ctx.lineTo(x + 1, y1 + 9);
      ctx.stroke();

      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(x, y0 + 5);
      ctx.lineTo(x + 1, y1 + 5);
      ctx.stroke();

      ctx.strokeStyle = '#16a34a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x, y0 + 2.5);
      ctx.lineTo(x + 1, y1 + 2.5);
      ctx.stroke();

      ctx.strokeStyle = '#84cc16';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y0 + 0.5);
      ctx.lineTo(x + 1, y1 + 0.5);
      ctx.stroke();

      if (x % 9 === 0 && slope < 0.6) {
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x, y0 + 1);
        ctx.lineTo(x + (x % 18 === 0 ? 2 : -2), y0 - 3.5);
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // Open Void/Abyss below WORLD_HEIGHT: iy >= height returns false!
  const isSolid = (x: number, y: number): boolean => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= width) return false;
    if (iy < 0 || iy >= height) return false;
    return mask[iy * width + ix] === 1;
  };

  const carveCrater = (cx: number, cy: number, radius: number, scorchColor = 'rgba(15, 10, 8, 0.72)') => {
    const r = Math.max(4, Math.round(radius));
    const rSq = r * r;
    const minX = Math.max(0, Math.floor(cx - r));
    const maxX = Math.min(width - 1, Math.ceil(cx + r));
    const minY = Math.max(0, Math.floor(cy - r));
    const maxY = Math.min(height - 1, Math.ceil(cy + r));

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const dySq = dy * dy;
      const rowOffset = y * width;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        if (dx * dx + dySq <= rSq) {
          mask[rowOffset + x] = 0;
        }
      }
    }

    // Visual scorched crater rim + transparent inner cutout all the way down into the abyss
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.strokeStyle = scorchColor;
    ctx.lineWidth = Math.max(3, Math.min(10, r * 0.18));
    ctx.beginPath();
    ctx.arc(cx, cy, r + 1.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Build raised earthen hill/mound on impact (small / medium / large)
  const addDirtMound = (
    cx: number,
    cy: number,
    radius: number,
    bodyColor = '#5c493b',
    crustColor = '#65a30d'
  ) => {
    const r = Math.max(12, Math.round(radius));
    const rSq = r * r;
    const minX = Math.max(0, Math.floor(cx - r));
    const maxX = Math.min(width - 1, Math.ceil(cx + r));
    const minY = Math.max(60, Math.floor(cy - r * 0.92));
    const maxY = Math.min(height - 1, Math.ceil(cy + r * 0.55));

    for (let y = minY; y <= maxY; y++) {
      const dy = (y - cy) / 0.92;
      const dySq = dy * dy;
      const rowOffset = y * width;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        if (dx * dx + dySq <= rSq) {
          mask[rowOffset + x] = 1;
        }
      }
    }

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    const grad = ctx.createRadialGradient(cx, cy - r * 0.35, r * 0.12, cx, cy, r);
    grad.addColorStop(0, bodyColor);
    grad.addColorStop(0.72, '#3b2e26');
    grad.addColorStop(1, '#261d18');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy - r * 0.1, r, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    // Top turf / sand cap highlight
    ctx.strokeStyle = crustColor;
    ctx.lineWidth = Math.max(4, Math.min(8, r * 0.14));
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(cx, cy - r * 0.1, r - 2, r * 0.7 - 1, 0, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();

    // Embedded pebble details on mound
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const dist = (0.25 + (i % 3) * 0.22) * r;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist * 0.55, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  // Returns WORLD_HEIGHT + 120 when open abyss (no terrain below x from startY)!
  const getSurfaceY = (x: number, startY = 0): number => {
    const ix = Math.max(0, Math.min(width - 1, Math.round(x)));
    const beginY = Math.max(0, Math.floor(startY));
    for (let y = beginY; y < height; y++) {
      if (mask[y * width + ix] === 1) {
        return y;
      }
    }
    return height + 120;
  };

  const getSurfaceSlope = (x: number, y: number): number => {
    const leftX = Math.max(0, x - 12);
    const rightX = Math.min(width - 1, x + 12);
    const leftY = Math.min(height, getSurfaceY(leftX, Math.max(0, y - 30)));
    const rightY = Math.min(height, getSurfaceY(rightX, Math.max(0, y - 30)));
    const angle = Math.atan2(rightY - leftY, rightX - leftX);
    return Math.max(-0.52, Math.min(0.52, angle));
  };

  const getHighestYBetween = (x1: number, x2: number): number => {
    const start = Math.max(0, Math.floor(Math.min(x1, x2)));
    const end = Math.min(width - 1, Math.ceil(Math.max(x1, x2)));
    let highest = height;
    for (let x = start; x <= end; x += 4) {
      const sy = getSurfaceY(x, 0);
      if (sy < highest) highest = sy;
    }
    return highest;
  };

  // Realistic obstacle-aware tank movement along terrain slopes (stops safely at abyss drop-offs)
  const stepMoveTank = (
    startX: number,
    startY: number,
    dir: -1 | 1,
    maxDistance: number,
    otherTankX: number
  ): TankMoveResult => {
    let curX = startX;
    let curY = startY;
    let movedPixels = 0;
    let blocked = false;

    const stepPx = 2;
    const steps = Math.floor(maxDistance / stepPx);
    const maxClimbPerStep = 5.5;

    for (let i = 0; i < steps; i++) {
      const nx = curX + dir * stepPx;

      if (nx < 32 || nx > width - 32) {
        blocked = true;
        break;
      }

      if (Math.abs(nx - otherTankX) < 48) {
        blocked = true;
        break;
      }

      const probeStartY = Math.max(0, curY - 11);
      const nextGroundY = getSurfaceY(nx, probeStartY);

      // Don't drive straight off an open abyss chasm during manual stepping
      if (nextGroundY >= height - 4) {
        blocked = true;
        break;
      }

      if (nextGroundY <= probeStartY + 1) {
        blocked = true;
        break;
      }

      const climbDelta = curY - nextGroundY;
      if (climbDelta > maxClimbPerStep) {
        blocked = true;
        break;
      }

      if (isSolid(nx + dir * 10, nextGroundY - 12) || isSolid(nx, nextGroundY - 20)) {
        blocked = true;
        break;
      }

      curX = nx;
      curY = Math.min(nextGroundY, curY + 6);
      movedPixels += stepPx;
    }

    curY = getSurfaceY(curX, Math.max(0, curY - 10));
    return { x: curX, y: curY, movedPixels, blocked };
  };

  return {
    width,
    height,
    mask,
    canvas,
    ctx,
    isSolid,
    carveCrater,
    addDirtMound,
    getSurfaceY,
    getSurfaceSlope,
    getHighestYBetween,
    stepMoveTank,
  };
}
