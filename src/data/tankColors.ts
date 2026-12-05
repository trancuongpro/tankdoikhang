import { TankColorOption } from '../types/game';

export const TANK_COLORS: readonly TankColorOption[] = [
  {
    id: 'crimson',
    name: 'Đỏ Hỏa Lực',
    primary: '#dc2626',
    secondary: '#991b1b',
    highlight: '#fca5a5',
    dark: '#450a0a',
    barrel: '#f87171',
  },
  {
    id: 'cobalt',
    name: 'Xanh Bão Tố',
    primary: '#2563eb',
    secondary: '#1e40af',
    highlight: '#93c5fd',
    dark: '#172554',
    barrel: '#60a5fa',
  },
  {
    id: 'emerald',
    name: 'Lục Rừng Rậm',
    primary: '#16a34a',
    secondary: '#166534',
    highlight: '#86efac',
    dark: '#052e16',
    barrel: '#4ade80',
  },
  {
    id: 'amber',
    name: 'Vàng Hoàng Kim',
    primary: '#d97706',
    secondary: '#92400e',
    highlight: '#fde68a',
    dark: '#451a03',
    barrel: '#fbbf24',
  },
  {
    id: 'violet',
    name: 'Tím Huyền Bí',
    primary: '#7c3aed',
    secondary: '#5b21b6',
    highlight: '#c4b5fd',
    dark: '#2e1065',
    barrel: '#a78bfa',
  },
  {
    id: 'teal',
    name: 'Ngọc Lam',
    primary: '#0d9488',
    secondary: '#115e59',
    highlight: '#5eead4',
    dark: '#042f2e',
    barrel: '#2dd4bf',
  },
  {
    id: 'orange',
    name: 'Cam Pháo Kích',
    primary: '#ea580c',
    secondary: '#9a3412',
    highlight: '#fdba74',
    dark: '#431407',
    barrel: '#fb923c',
  },
  {
    id: 'steel',
    name: 'Bạc Thiết Giáp',
    primary: '#64748b',
    secondary: '#334155',
    highlight: '#cbd5e1',
    dark: '#0f172a',
    barrel: '#94a3b8',
  },
];

export function pickContrastingBotColor(playerColorId: string): TankColorOption {
  const others = TANK_COLORS.filter((c) => c.id !== playerColorId);
  return others[Math.floor(Math.random() * others.length)];
}
