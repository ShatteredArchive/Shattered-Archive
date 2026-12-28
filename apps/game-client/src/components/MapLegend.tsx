// apps/game-client/src/components/MapLegend.tsx
//
// What the map's marks mean: lines, the chips and arrows on a tile's edge, stairs, doors, the player's marks and the terrain colours. The
// pictures here copy the shared renderer's (shattered-maps-core render.ts, dark theme): change them together.
//
// Only what is on the shown floor is listed. A row names the renderer mark it explains (the picture's data-marks, read by the window) or, for the
// marks the window draws itself on top of the picture, an overlay name. A group with no row left is not drawn, and only the terrains the picture
// uses are listed. With nothing to explain the panel keeps its title and close button.

import { TERRAIN, type MarkId } from '@shatteredarchive/shattered-maps-core';
import React from 'react';
import styles from '../styles/WorldMapWindow.module.scss';

const Mark: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg width="26" height="14" viewBox="0 0 26 14" aria-hidden="true">
    {children}
  </svg>
);

const line = (stroke: string, dash?: string): React.ReactNode => (
  <line x1="1" y1="7" x2="25" y2="7" stroke={stroke} strokeWidth="2" strokeDasharray={dash} />
);

/** The marks the window draws on the picture itself: the route line, the goal ring, the dimming, the player's dots and the selected room's ring. */
export type Overlay = 'route' | 'goal' | 'dim' | 'you' | 'selected';

interface KeyRow {
  meaning: string;
  picture: React.ReactNode;
  /** shown when the picture has this renderer mark */
  mark?: MarkId;
  /** shown when the window has drawn this overlay */
  overlay?: Overlay;
}

const KEYS: { title: string; rows: KeyRow[] }[] = [
  {
    title: 'Lines',
    rows: [
      { meaning: 'Walked both ways', mark: 'walked', picture: line('#6fbf7f') },
      { meaning: 'On the map, not confirmed', mark: 'candidate', picture: line('#98a1b3', '5 3') },
      { meaning: 'Seen to lead two places', mark: 'conflict', picture: line('#ff6b5b', '2 2') },
    ],
  },
  {
    title: 'Exits',
    rows: [
      {
        meaning: 'Does not lead straight on',
        mark: 'twist',
        picture: <circle key="m" cx="13" cy="7" r="5.5" fill="#8e44ad" stroke="#fff" strokeWidth="1.5" />,
      },
      {
        meaning: 'Lands far away',
        mark: 'teleport',
        picture: <rect key="m" x="7.5" y="1.5" width="11" height="11" rx="2" fill="#d35400" stroke="#fff" strokeWidth="1.5" />,
      },
      {
        meaning: 'Nobody has followed it',
        mark: 'gap',
        picture: (
          <g key="m">
            <circle cx="13" cy="7" r="6.5" fill="#262a31" stroke="#98a1b3" />
            <text x="13" y="10.5" textAnchor="middle" fontSize="10" fontWeight="700" fill="#98a1b3">
              ?
            </text>
          </g>
        ),
      },
      {
        meaning: 'Leaves the area (the arrow points the way)',
        mark: 'offpage',
        picture: (
          <g key="m">
            <circle cx="13" cy="7" r="6.5" fill="#262a31" stroke="#98a1b3" />
            <text x="13" y="10.5" textAnchor="middle" fontSize="10" fontWeight="700" fill="#98a1b3">
              →
            </text>
          </g>
        ),
      },
      {
        meaning: 'Stairs up and down',
        mark: 'stairs',
        picture: (
          <g key="m">
            <polygon points="8,2 3,12 13,12" fill="#2e7d32" stroke="#fff" />
            <polygon points="19,12 14,2 24,2" fill="#b45309" stroke="#fff" />
          </g>
        ),
      },
      {
        meaning: 'Door',
        mark: 'door',
        picture: (
          <g key="m">
            <rect x="9" y="1.5" width="8" height="11" rx="1" fill="#8d5a2b" stroke="#fff" />
            <circle cx="14.5" cy="7" r="1.2" fill="#fff" />
          </g>
        ),
      },
      {
        meaning: 'Locked door',
        mark: 'locked',
        picture: (
          <g key="m">
            <path d="M10.5 6v-2a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="#c62828" strokeWidth="1.8" />
            <rect x="8.5" y="6" width="9" height="7" rx="1.2" fill="#c62828" stroke="#fff" />
          </g>
        ),
      },
    ],
  },
  {
    title: 'Route',
    rows: [
      { meaning: 'The way to your destination', overlay: 'route', picture: line('#ff9f1c') },
      {
        meaning: 'Your destination, ringed',
        overlay: 'goal',
        picture: <rect key="m" x="7" y="1" width="12" height="12" rx="3" fill="none" stroke="#ff4081" strokeWidth="2.5" />,
      },
      {
        meaning: 'A room off the route is dimmed while a route is shown',
        overlay: 'dim',
        picture: <circle key="m" cx="13" cy="7" r="5" fill="#3a3f4b" fillOpacity="0.45" />,
      },
    ],
  },
  {
    title: 'You',
    rows: [
      {
        meaning: 'Where you are (smaller is surer)',
        overlay: 'you',
        picture: <circle key="m" cx="13" cy="7" r="5" fill="#e5252a" stroke="#fff" strokeWidth="1.5" />,
      },
      {
        meaning: 'Your room, outlined',
        overlay: 'selected',
        picture: <rect key="m" x="7" y="1" width="12" height="12" rx="3" fill="none" stroke="#e0a94a" strokeWidth="2" />,
      },
    ],
  },
];

const MapLegend: React.FC<{
  onClose: () => void;
  /** the renderer marks on the shown floor (the picture's data-marks) */
  marks: ReadonlySet<MarkId>;
  /** the terrains the picture uses (its data-sectors) */
  sectors: readonly string[];
  /** the marks the window has drawn on the picture */
  overlays: readonly Overlay[];
}> = ({ onClose, marks, sectors, overlays }) => {
  const groups = KEYS.map((key) => ({
    title: key.title,
    rows: key.rows.filter((row) => (row.mark !== undefined ? marks.has(row.mark) : overlays.includes(row.overlay as Overlay))),
  })).filter((group) => group.rows.length > 0);
  const terrains = TERRAIN.filter((terrain) => sectors.includes(terrain.sector));
  return (
    <div className={styles.panel} data-ui role="group" aria-label="Map legend">
      <div className={styles.panelHead}>
        <strong>Legend</strong>
        <button type="button" className={styles.iconButton} aria-label="Close the legend" onClick={onClose}>
          ×
        </button>
      </div>
      <div className={styles.panelList}>
        {groups.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h4>{group.title}</h4>
            <dl>
              {group.rows.map((row) => (
                <div key={row.meaning} className={styles.keyRow}>
                  <dt>
                    <Mark>{row.picture}</Mark>
                  </dt>
                  <dd>{row.meaning}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        {terrains.length > 0 && (
          <section aria-label="Terrain">
            <h4>Terrain</h4>
            <dl>
              {terrains.map((terrain) => (
                <div key={terrain.sector} className={styles.keyRow}>
                  <dt>
                    <Mark>
                      <rect x="6" y="1" width="14" height="12" rx="2" fill={terrain.fill} stroke="#a8b0c0" />
                    </Mark>
                  </dt>
                  <dd>{terrain.label}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
    </div>
  );
};

export default MapLegend;
