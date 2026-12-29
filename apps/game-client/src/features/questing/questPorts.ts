// apps/game-client/src/features/questing/questPorts.ts
//
// Where each port of a quest route comes out. A port with an entry here is walked by the map (through the published portal) to that room; one without keeps its
// hand-written path in questHomes.ts. Empty until the portals are published and each arrival room is confirmed in game: a wrong room sends the bot walking
// somewhere else, so none is guessed.

import type { CharacterPaths } from './questHomes';

export type PortKey = Extract<keyof CharacterPaths, 'justice_bind' | 'icewall_port' | 'alth_port' | 'alth_arena' | 'tropica_port'>;

/** The room a port comes out in, by the area and title the map knows it by. */
export interface PortArrival {
  area: string;
  room: string;
}

export const PORT_ARRIVALS: Partial<Record<keyof CharacterPaths, PortArrival>> = {};
