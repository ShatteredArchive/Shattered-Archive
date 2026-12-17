// apps/game-client/src/features/worldmap/route/mappedTales.ts
//
// The tales of the tales guide (the site's "Wicked Odie's Tales" book) and which of them have their places written down, so the route can lead through
// them. One entry per page of the guide. To map a tale: give it its steps in order and set `status` to 'mapped' (or 'partial' when only the first ones
// are known). `areaName` is the area as the game or the map calls it; `roomTitle` narrows a step to the rooms of that title. The shape is checked by
// mappedTales.test.ts.

export type TaleStatus = 'mapped' | 'partial' | 'not-mapped';

export interface TaleStep {
  /** What the player does here, in a few words. */
  label: string;
  areaName: string;
  roomTitle?: string;
}

export interface Tale {
  id: string;
  title: string;
  /** Where the guide says the tale happens, when its page names a place. */
  place?: string;
  status: TaleStatus;
  steps: readonly TaleStep[];
}

export const MAPPED_TALES: readonly Tale[] = [
  { id: 'around-the-arena', title: 'Around the Arena (The ACFL Fan)', status: 'not-mapped', steps: [] },
  { id: 'bramwells-rant', title: "Bramwell's Rant", status: 'not-mapped', steps: [] },
  { id: 'unfiled-soul', title: 'The Unfiled Soul', place: 'Hell', status: 'not-mapped', steps: [] },
  { id: 'brashs-big-question', title: "Brash's Big Question", place: 'Arkane', status: 'not-mapped', steps: [] },
  { id: 'honest-name', title: 'The Weight of an Honest Name', place: 'Althainia', status: 'not-mapped', steps: [] },
  { id: 'courtin-gunn', title: "The Courtin' o' Breanainn Gunn", place: 'Nordmaar', status: 'not-mapped', steps: [] },
  { id: 'lamb-to-the-sultan', title: 'Lamb to the Sultan', place: 'New Thalos', status: 'not-mapped', steps: [] },
  { id: 'nest-egg-job', title: 'Da Nest Egg Job', place: 'Darkonin', status: 'not-mapped', steps: [] },
  { id: 'mother-seam', title: 'The Mother Seam', place: 'Thaxanos', status: 'not-mapped', steps: [] },
  { id: 'unremembered-king', title: 'The Unremembered King', place: 'Shalonesti', status: 'not-mapped', steps: [] },
  { id: 'unransomed-horn', title: 'The Unransomed Horn', place: 'Ganth', status: 'not-mapped', steps: [] },
  { id: 'weeping-face', title: 'The Weeping Face', place: 'Abaddon', status: 'not-mapped', steps: [] },
  { id: 'house-collects', title: 'The House Always Collects', place: 'Verminasia', status: 'not-mapped', steps: [] },
  {
    id: 'measure-of-the-code',
    title: 'The Measure of the Code',
    place: 'Fort Ironclad',
    status: 'not-mapped',
    steps: [],
  },
];
