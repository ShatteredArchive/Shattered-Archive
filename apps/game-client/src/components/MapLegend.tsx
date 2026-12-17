// apps/game-client/src/components/MapLegend.tsx
//
// What the map's marks mean: lines, the chips and arrows on a tile's edge, stairs, doors, the player's marks and the terrain colours. The
// pictures here copy the shared renderer's (shattered-maps-core render.ts, dark theme): change them together.

import { TERRAIN } from '@shatteredarchive/shattered-maps-core';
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

const KEYS: { title: string; rows: [string, React.ReactNode][] }[] = [
  {
    title: 'Lines',
    rows: [
      ['Walked both ways', line('#6fbf7f')],
      ['On the map, not confirmed', line('#98a1b3', '5 3')],
      ['Seen to lead two places', line('#ff6b5b', '2 2')],
    ],
  },
  {
    title: 'Exits',
    rows: [
      ['Does not lead straight on', <circle key="m" cx="13" cy="7" r="5.5" fill="#8e44ad" stroke="#fff" strokeWidth="1.5" />],
      ['Lands far away', <rect key="m" x="7.5" y="1.5" width="11" height="11" rx="2" fill="#d35400" stroke="#fff" strokeWidth="1.5" />],
      [
        'Nobody has followed it',
        <g key="m">
          <circle cx="13" cy="7" r="6.5" fill="#262a31" stroke="#98a1b3" />
          <text x="13" y="10.5" textAnchor="middle" fontSize="10" fontWeight="700" fill="#98a1b3">
            ?
          </text>
        </g>,
      ],
      [
        'Leaves the area (the arrow points the way)',
        <g key="m">
          <circle cx="13" cy="7" r="6.5" fill="#262a31" stroke="#98a1b3" />
          <text x="13" y="10.5" textAnchor="middle" fontSize="10" fontWeight="700" fill="#98a1b3">
            →
          </text>
        </g>,
      ],
      ['Stairs up and down', <g key="m"><polygon points="8,2 3,12 13,12" fill="#2e7d32" stroke="#fff" /><polygon points="19,12 14,2 24,2" fill="#b45309" stroke="#fff" /></g>],
      ['Door', <g key="m"><rect x="9" y="1.5" width="8" height="11" rx="1" fill="#8d5a2b" stroke="#fff" /><circle cx="14.5" cy="7" r="1.2" fill="#fff" /></g>],
      [
        'Locked door',
        <g key="m">
          <path d="M10.5 6v-2a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="#c62828" strokeWidth="1.8" />
          <rect x="8.5" y="6" width="9" height="7" rx="1.2" fill="#c62828" stroke="#fff" />
        </g>,
      ],
    ],
  },
  {
    title: 'Route',
    rows: [
      ['The way to your destination', line('#ff9f1c')],
      ['Your destination, ringed', <rect key="m" x="7" y="1" width="12" height="12" rx="3" fill="none" stroke="#ff4081" strokeWidth="2.5" />],
      ['A room off the route is dimmed while a route is shown', <circle key="m" cx="13" cy="7" r="5" fill="#3a3f4b" fillOpacity="0.45" />],
    ],
  },
  {
    title: 'You',
    rows: [
      ['Where you are (smaller is surer)', <circle key="m" cx="13" cy="7" r="5" fill="#e5252a" stroke="#fff" strokeWidth="1.5" />],
      ['Your room, outlined', <rect key="m" x="7" y="1" width="12" height="12" rx="3" fill="none" stroke="#e0a94a" strokeWidth="2" />],
    ],
  },
];

const MapLegend: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className={styles.panel} data-ui role="group" aria-label="Map legend">
    <div className={styles.panelHead}>
      <strong>Legend</strong>
      <button type="button" className={styles.iconButton} aria-label="Close the legend" onClick={onClose}>
        ×
      </button>
    </div>
    <div className={styles.panelList}>
      {KEYS.map((key) => (
        <section key={key.title} aria-label={key.title}>
          <h4>{key.title}</h4>
          <dl>
            {key.rows.map(([meaning, picture]) => (
              <div key={meaning} className={styles.keyRow}>
                <dt>
                  <Mark>{picture}</Mark>
                </dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <section aria-label="Terrain">
        <h4>Terrain</h4>
        <dl>
          {TERRAIN.map((terrain) => (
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
    </div>
  </div>
);

export default MapLegend;
