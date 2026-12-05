export type GamePhase = 'LOBBY' | 'WEAPON_SELECT' | 'BATTLE';

export type BotDifficulty = 'easy' | 'medium' | 'hard';

export type WeaponCategory = 'rocket' | 'bomb' | 'firearm' | 'airstrike' | 'terrain' | 'special';

export type KnockbackMode =
  | 'none'
  | 'push_away'
  | 'pull_in'
  | 'launch_up'
  | 'teleport_self'
  | 'leap_self';

export type TerrainAction =
  | 'carve'
  | 'add_small'
  | 'add_medium'
  | 'add_large'
  | 'shovel_tunnel'
  | 'mega_excavate';

export type WeaponBehavior =
  | 'bazooka'
  | 'grenade'
  | 'cluster'
  | 'homing'
  | 'sheep'
  | 'supersheep'
  | 'banana'
  | 'holy'
  | 'pigeon'
  | 'oldwoman'
  | 'cow'
  | 'donkey'
  | 'airstrike'
  | 'napalm'
  | 'meteor'
  | 'drill'
  | 'mine'
  | 'dynamite'
  | 'dualpistol'
  | 'shotgun'
  | 'uziburst'
  | 'minigun'
  | 'firearrow'
  | 'piercer'
  | 'flamethrower'
  | 'petrol'
  | 'mortar'
  | 'bouncyball'
  | 'darkfire'
  | 'laser'
  | 'lightning'
  | 'frost'
  | 'biotoxin'
  | 'earthquake'
  | 'mirv'
  | 'ufo'
  | 'mjolnir'
  | 'firework'
  | 'mininuke'
  | 'armageddon'
  // 40 New Gunny / Worms / Pocket Tanks behaviors (41..80)
  | 'teleport'
  | 'leapjet'
  | 'shovel'
  | 'excavator'
  | 'dirtball'
  | 'shockwave'
  | 'vortex'
  | 'brick'
  | 'boomerang'
  | 'appliance'
  | 'tricannon'
  | 'slingshot'
  | 'rainbarrage'
  | 'hopper'
  | 'spider'
  | 'nailbomb'
  | 'zigzag'
  | 'sonic'
  | 'dualhoming'
  | 'starburst'
  | 'bouncingmortar'
  | 'magma'
  | 'iceglider'
  | 'swarm'
  | 'tectonic';

export type SoundProfile =
  | 'rocket'
  | 'grenade'
  | 'cluster'
  | 'homing'
  | 'sheep'
  | 'supersheep'
  | 'banana'
  | 'holy'
  | 'pigeon'
  | 'oldwoman'
  | 'cow'
  | 'donkey'
  | 'flare'
  | 'napalm'
  | 'meteor'
  | 'drill'
  | 'mine'
  | 'dynamite'
  | 'pistol'
  | 'shotgun'
  | 'uzi'
  | 'minigun'
  | 'bow'
  | 'piercer'
  | 'flame'
  | 'petrol'
  | 'mortar'
  | 'bouncy'
  | 'darkorb'
  | 'laser'
  | 'lightning'
  | 'frost'
  | 'toxin'
  | 'quake'
  | 'mirv'
  | 'ufo'
  | 'hammer'
  | 'firework'
  | 'nuke'
  | 'star'
  | 'teleport'
  | 'leap'
  | 'shovel'
  | 'excavate'
  | 'dirt'
  | 'knockback'
  | 'pull'
  | 'brick'
  | 'boomerang'
  | 'appliance'
  | 'slingshot'
  | 'spider'
  | 'nail'
  | 'sonic'
  | 'swarm'
  | 'magma'
  | 'tectonic';

export interface WeaponDef {
  id: number;
  name: string;
  category: WeaponCategory;
  behavior: WeaponBehavior;
  damage: number;
  subProjectiles: number;
  blastRadius: number;
  speedMultiplier: number;
  gravityScale: number;
  primaryColor: string;
  secondaryColor: string;
  explosionTheme: 'fire' | 'holy' | 'ice' | 'toxic' | 'void' | 'electric' | 'nuke' | 'confetti' | 'earth';
  soundProfile: SoundProfile;
  description: string;
  knockbackMode?: KnockbackMode;
  knockbackForce?: number;
  terrainAction?: TerrainAction;
}

export interface TankColorOption {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  highlight: string;
  dark: string;
  barrel: string;
}

export interface BotIdentity {
  name: string;
  color: TankColorOption;
  difficulty: BotDifficulty;
}

export interface TankState {
  owner: 'player' | 'bot';
  name: string;
  color: TankColorOption;
  x: number;
  y: number;
  vx: number;
  vy: number;
  slopeAngle: number;
  barrelAngle: number; // -180 to +180 (0 is straight up)
  power: number; // 0 to 100
  score: number;
  movesLeft: number;
  remainingWeapons: WeaponDef[];
  recoil: number;
}
