import React from 'react';
import { WeaponDef } from '../types/game';

interface WeaponIconProps {
  weapon: WeaponDef;
  size?: number;
  className?: string;
}

export const WeaponIcon: React.FC<WeaponIconProps> = ({ weapon, size = 28, className = '' }) => {
  const c1 = weapon.primaryColor;
  const c2 = weapon.secondaryColor;

  const renderGlyph = () => {
    switch (weapon.behavior) {
      case 'bazooka':
      case 'homing':
      case 'mirv':
      case 'armageddon':
        return (
          <g transform="rotate(-35 16 16)">
            <rect x="6" y="13" width="14" height="6" rx="2" fill={c1} stroke="#0f172a" strokeWidth="1.5" />
            <polygon points="20,12 27,16 20,20" fill={c2} stroke="#0f172a" strokeWidth="1.5" />
            <polygon points="5,11 9,13 9,19 5,21" fill="#94a3b8" />
          </g>
        );
      case 'grenade':
      case 'holy':
        return (
          <g>
            <circle cx="16" cy="18" r="8.5" fill={c1} stroke="#0f172a" strokeWidth="1.5" />
            <rect x="13" y="6" width="6" height="4" rx="1" fill={c2} stroke="#0f172a" strokeWidth="1.2" />
            {weapon.behavior === 'holy' ? (
              <path d="M16 13v10M12 17h8" stroke="#fef9c3" strokeWidth="2.2" strokeLinecap="round" />
            ) : (
              <path d="M12 15h8M12 20h8" stroke="#0f172a" strokeWidth="1.2" opacity="0.5" />
            )}
          </g>
        );
      case 'cluster':
      case 'mortar':
        return (
          <g>
            <circle cx="11" cy="19" r="5" fill={c1} stroke="#0f172a" strokeWidth="1.4" />
            <circle cx="21" cy="19" r="5" fill={c1} stroke="#0f172a" strokeWidth="1.4" />
            <circle cx="16" cy="11" r="5" fill={c2} stroke="#0f172a" strokeWidth="1.4" />
          </g>
        );
      case 'sheep':
      case 'supersheep':
        return (
          <g>
            {weapon.behavior === 'supersheep' && (
              <path d="M6 12 L25 9 L21 19 Z" fill="#dc2626" opacity="0.9" />
            )}
            <circle cx="13" cy="17" r="6" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.4" />
            <circle cx="19" cy="17" r="5.5" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.4" />
            <circle cx="22" cy="13" r="4" fill="#334155" />
            <circle cx="23" cy="12.5" r="1" fill="#fff" />
            <line x1="12" y1="22" x2="12" y2="26" stroke="#334155" strokeWidth="2" />
            <line x1="19" y1="22" x2="19" y2="26" stroke="#334155" strokeWidth="2" />
          </g>
        );
      case 'banana':
        return (
          <path
            d="M8 22 C14 25, 24 19, 24 8 C21 13, 15 17, 8 22 Z"
            fill={c1}
            stroke="#0f172a"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        );
      case 'pigeon':
        return (
          <g>
            <ellipse cx="15" cy="17" rx="7" ry="5" fill={c1} stroke="#0f172a" strokeWidth="1.4" />
            <circle cx="21" cy="13" r="3.5" fill={c1} stroke="#0f172a" strokeWidth="1.3" />
            <polygon points="24,12 28,14 24,15" fill="#f59e0b" />
            <path d="M10 15 L6 8 L16 13" fill={c2} stroke="#0f172a" strokeWidth="1.2" />
          </g>
        );
      case 'oldwoman':
      case 'cow':
      case 'donkey':
        return (
          <g>
            <rect x="8" y="11" width="16" height="12" rx="4" fill={c1} stroke="#0f172a" strokeWidth="1.5" />
            <circle cx="13" cy="16" r="1.5" fill={c2} />
            <circle cx="19" cy="16" r="1.5" fill={c2} />
            <path d="M10 11 L7 7 M22 11 L25 7" stroke={c2} strokeWidth="2.2" strokeLinecap="round" />
          </g>
        );
      case 'airstrike':
      case 'napalm':
      case 'meteor':
        return (
          <g>
            <path d="M9 6 L14 14 M17 5 L22 13 M12 15 L17 24" stroke={c2} strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="14" cy="15" r="3" fill={c1} />
            <circle cx="22" cy="14" r="3" fill={c1} />
            <circle cx="18" cy="24" r="3.5" fill={c1} />
          </g>
        );
      case 'drill':
      case 'earthquake':
        return (
          <g transform="rotate(35 16 16)">
            <polygon points="16,4 23,18 9,18" fill={c1} stroke="#0f172a" strokeWidth="1.5" />
            <rect x="11" y="18" width="10" height="8" rx="1.5" fill={c2} stroke="#0f172a" strokeWidth="1.5" />
          </g>
        );
      case 'mine':
      case 'dynamite':
        return weapon.behavior === 'dynamite' ? (
          <g transform="rotate(-20 16 16)">
            <rect x="8" y="10" width="5" height="15" rx="1" fill={c1} stroke="#0f172a" strokeWidth="1.3" />
            <rect x="13.5" y="10" width="5" height="15" rx="1" fill={c1} stroke="#0f172a" strokeWidth="1.3" />
            <rect x="19" y="10" width="5" height="15" rx="1" fill={c1} stroke="#0f172a" strokeWidth="1.3" />
            <path d="M16 10 Q18 5 23 6" stroke={c2} strokeWidth="2" fill="none" />
          </g>
        ) : (
          <g>
            <path d="M7 22 A9 9 0 0 1 25 22 Z" fill={c2} stroke="#0f172a" strokeWidth="1.5" />
            <circle cx="16" cy="14" r="2.5" fill={c1} />
            <rect x="6" y="22" width="20" height="3" rx="1" fill="#475569" />
          </g>
        );
      case 'dualpistol':
      case 'shotgun':
      case 'uziburst':
      case 'minigun':
      case 'piercer':
        return (
          <g>
            <rect x="5" y="11" width="19" height="5.5" rx="1.5" fill={c1} stroke="#0f172a" strokeWidth="1.5" />
            <rect x="8" y="16" width="5" height="8" rx="1" fill={c2} stroke="#0f172a" strokeWidth="1.4" />
            <circle cx="26" cy="13.5" r="2" fill={c2} />
          </g>
        );
      case 'firearrow':
        return (
          <g transform="rotate(-35 16 16)">
            <line x1="6" y1="16" x2="24" y2="16" stroke={c2} strokeWidth="2.5" strokeLinecap="round" />
            <polygon points="26,16 20,12 20,20" fill={c1} />
          </g>
        );
      case 'flamethrower':
      case 'petrol':
      case 'darkfire':
        return (
          <path
            d="M16 5 C20 11, 24 14, 23 20 C22 24, 19 26, 16 26 C12 26, 9 23, 9 19 C9 14, 13 11, 16 5 Z"
            fill={c1}
            stroke={c2}
            strokeWidth="1.8"
          />
        );
      case 'bouncyball':
        return (
          <g>
            <circle cx="16" cy="16" r="8.5" fill={c1} stroke="#0f172a" strokeWidth="1.5" />
            <circle cx="13" cy="13" r="2.5" fill={c2} />
          </g>
        );
      case 'laser':
      case 'lightning':
        return (
          <polygon
            points="18,4 9,17 15,17 13,28 23,14 17,14"
            fill={c2}
            stroke={c1}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        );
      case 'frost':
        return (
          <g stroke={c1} strokeWidth="2.2" strokeLinecap="round">
            <line x1="16" y1="5" x2="16" y2="27" />
            <line x1="6" y1="11" x2="26" y2="21" />
            <line x1="26" y1="11" x2="6" y2="21" />
          </g>
        );
      case 'biotoxin':
        return (
          <g>
            <circle cx="16" cy="16" r="9" fill={c1} stroke="#0f172a" strokeWidth="1.5" />
            <circle cx="16" cy="12" r="2.2" fill="#0f172a" />
            <circle cx="12.5" cy="18.5" r="2.2" fill="#0f172a" />
            <circle cx="19.5" cy="18.5" r="2.2" fill="#0f172a" />
          </g>
        );
      case 'ufo':
        return (
          <g>
            <path d="M11 15 A5 5 0 0 1 21 15" fill={c2} stroke="#0f172a" strokeWidth="1.4" />
            <ellipse cx="16" cy="17" rx="10" ry="4" fill={c1} stroke="#0f172a" strokeWidth="1.5" />
          </g>
        );
      case 'mjolnir':
        return (
          <g transform="rotate(-25 16 16)">
            <rect x="8" y="7" width="16" height="9" rx="2" fill={c1} stroke="#0f172a" strokeWidth="1.5" />
            <rect x="14" y="16" width="4" height="11" rx="1" fill="#78350f" stroke="#0f172a" strokeWidth="1.2" />
          </g>
        );
      case 'firework':
        return (
          <g>
            <line x1="16" y1="16" x2="16" y2="6" stroke={c1} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="16" y1="16" x2="25" y2="11" stroke={c2} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="16" y1="16" x2="7" y2="11" stroke={c2} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="16" y1="16" x2="24" y2="22" stroke={c1} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="16" y1="16" x2="8" y2="22" stroke={c1} strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="16" cy="16" r="3" fill="#fff" />
          </g>
        );
      case 'mininuke':
      case 'tectonic':
        return (
          <g>
            <circle cx="16" cy="16" r="9.5" fill={c1} stroke="#0f172a" strokeWidth="1.6" />
            <path d="M16 16 L11 9 A7 7 0 0 1 21 9 Z" fill="#0f172a" />
            <path d="M16 16 L24 19 A7 7 0 0 1 18 24 Z" fill="#0f172a" />
            <path d="M16 16 L8 19 A7 7 0 0 0 14 24 Z" fill="#0f172a" />
            <circle cx="16" cy="16" r="2.3" fill={c2} />
          </g>
        );
      case 'teleport':
        return (
          <g>
            <polygon points="5,17 27,8 17,26 14,19" fill={c1} stroke={c2} strokeWidth="1.5" strokeLinejoin="round" />
            <line x1="14" y1="19" x2="27" y2="8" stroke={c2} strokeWidth="1.4" />
          </g>
        );
      case 'leapjet':
        return (
          <g>
            <path d="M7 22 Q16 5 25 20" fill="none" stroke={c2} strokeWidth="2.2" strokeDasharray="3 2" />
            <circle cx="25" cy="20" r="4" fill={c1} stroke="#0f172a" strokeWidth="1.3" />
            <polygon points="15,6 19,9 14,11" fill={c1} />
          </g>
        );
      case 'shovel':
        return (
          <g transform="rotate(-35 16 16)">
            <rect x="14.5" y="4" width="3" height="13" rx="1" fill={c2} stroke="#0f172a" strokeWidth="1.2" />
            <path d="M10 17 H22 L20 27 L16 29 L12 27 Z" fill={c1} stroke="#0f172a" strokeWidth="1.4" />
          </g>
        );
      case 'excavator':
        return (
          <g>
            <circle cx="16" cy="16" r="9.5" fill={c1} stroke={c2} strokeWidth="2" strokeDasharray="4 2" />
            <path d="M10 16 H22 M16 10 V22" stroke={c2} strokeWidth="2" strokeLinecap="round" />
          </g>
        );
      case 'dirtball':
        return (
          <g>
            <path d="M5 24 Q16 7 27 24 Z" fill={c1} stroke="#0f172a" strokeWidth="1.4" />
            <path d="M8 20 Q16 10 24 20" fill="none" stroke={c2} strokeWidth="2.6" strokeLinecap="round" />
          </g>
        );
      case 'shockwave':
      case 'sonic':
        return (
          <g fill="none" strokeLinecap="round">
            <circle cx="16" cy="16" r="4" fill={c2} />
            <circle cx="16" cy="16" r="7.5" stroke={c1} strokeWidth="2" />
            <circle cx="16" cy="16" r="11.5" stroke={c2} strokeWidth="1.5" strokeDasharray="4 3" />
          </g>
        );
      case 'vortex':
        return (
          <g fill="none" strokeLinecap="round">
            <circle cx="16" cy="16" r="3.5" fill="#0f172a" stroke={c2} strokeWidth="1.8" />
            <path d="M7 16 A9 9 0 0 1 22 9 M25 16 A9 9 0 0 1 10 23" stroke={c1} strokeWidth="2.2" />
          </g>
        );
      case 'brick':
        return (
          <g transform="rotate(-15 16 16)">
            <rect x="6" y="10" width="20" height="12" rx="2" fill={c1} stroke="#0f172a" strokeWidth="1.5" />
            <line x1="16" y1="10" x2="16" y2="22" stroke={c2} strokeWidth="1.2" opacity="0.7" />
          </g>
        );
      case 'boomerang':
        return (
          <g>
            <polygon points="16,4 19,13 28,16 19,19 16,28 13,19 4,16 13,13" fill={c1} stroke={c2} strokeWidth="1.4" />
            <circle cx="16" cy="16" r="2.5" fill="#0f172a" />
          </g>
        );
      case 'appliance':
        return (
          <g>
            <rect x="8" y="6" width="16" height="20" rx="2" fill={c1} stroke="#0f172a" strokeWidth="1.5" />
            <line x1="8" y1="14" x2="24" y2="14" stroke="#0f172a" strokeWidth="1.4" />
            <rect x="19" y="9" width="2" height="3" fill={c2} />
            <rect x="19" y="16" width="2" height="5" fill={c2} />
          </g>
        );
      case 'tricannon':
      case 'dualhoming':
      case 'swarm':
        return (
          <g>
            <path d="M6 21 L14 11 L17 14 L9 24 Z" fill={c1} />
            <path d="M12 16 L21 7 L24 10 L15 19 Z" fill={c2} />
            <path d="M16 23 L25 14 L28 17 L19 26 Z" fill={c1} />
          </g>
        );
      case 'slingshot':
      case 'zigzag':
        return (
          <g>
            <path d="M7 22 L14 11 L20 19 L26 8" fill="none" stroke={c2} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="26" cy="8" r="3.5" fill={c1} stroke="#0f172a" strokeWidth="1.2" />
          </g>
        );
      case 'rainbarrage':
      case 'starburst':
        return (
          <g>
            <circle cx="16" cy="9" r="3" fill={c1} />
            <circle cx="9" cy="17" r="2.8" fill={c2} />
            <circle cx="23" cy="17" r="2.8" fill={c2} />
            <circle cx="13" cy="24" r="2.8" fill={c1} />
            <circle cx="20" cy="24" r="2.8" fill={c1} />
          </g>
        );
      case 'hopper':
      case 'bouncingmortar':
        return (
          <g>
            <path d="M5 23 Q10 11 16 22 Q21 12 27 21" fill="none" stroke={c2} strokeWidth="2" strokeLinecap="round" />
            <circle cx="16" cy="14" r="4.5" fill={c1} stroke="#0f172a" strokeWidth="1.4" />
          </g>
        );
      case 'spider':
        return (
          <g>
            <circle cx="16" cy="16" r="5" fill={c1} stroke="#0f172a" strokeWidth="1.4" />
            <path d="M11 14 L5 9 M11 18 L5 23 M21 14 L27 9 M21 18 L27 23" stroke={c2} strokeWidth="2" strokeLinecap="round" />
          </g>
        );
      case 'nailbomb':
        return (
          <g>
            <polygon points="16,4 18,13 27,10 20,16 27,22 18,19 16,28 14,19 5,22 12,16 5,10 14,13" fill={c1} stroke={c2} strokeWidth="1.2" />
          </g>
        );
      case 'magma':
      case 'iceglider':
        return (
          <g>
            <circle cx="16" cy="16" r="8.5" fill={c1} stroke={c2} strokeWidth="2" />
            <path d="M12 13 L18 11 L20 18 L14 21 Z" fill={c2} opacity="0.85" />
          </g>
        );
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {renderGlyph()}
    </svg>
  );
};
