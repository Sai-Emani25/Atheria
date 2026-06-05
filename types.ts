
export type CharacterClass = 'Warrior' | 'Mage' | 'Rogue' | 'Cleric' | 'Ranger';

export interface Player {
  id: string;
  name: string;
  charClass: CharacterClass;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  level: number;
  isBot?: boolean;
}

export interface GameState {
  id: string;
  createdAt: number;
  updatedAt: number;
  party: Player[];
  activePlayerId: string;
  location: string;
  currentImageUrl: string | null;
  narrativeHistory: NarrativeEvent[];
  nextOptions: string[];
  gold: number;
  lastDiceRoll: number | null;
  campaignStyle?: string;
  lastImagePrompt?: string;
}

export interface NarrativeEvent {
  type: 'system' | 'player' | 'ai';
  playerName?: string;
  text: string;
  roll?: number;
  timestamp: number;
}

export type GameUpdate = {
  narrative: string;
  imagePrompt: string;
  partyUpdate?: Partial<Player>[]; // Updates for specific players by ID match (simulated)
  statsUpdate?: Record<string, Partial<Player>>; // Mapping player ID to their stat updates
  goldChange?: number;
  newLocation?: string;
  nextOptions: string[];
};
