import React from 'react';

/**
 * The only entry to the map's description history, a LOCAL-ONLY feature. `__MAP_HISTORY_LOCAL__` is a build-time constant (vite `define`, from
 * the PROCESS environment only): with it false the import below is removed, so a production bundle holds none of this feature.
 */
export const MapHistory = __MAP_HISTORY_LOCAL__ ? React.lazy(() => import('./MapHistory')) : null;
