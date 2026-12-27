/**
 * Build-time constant set by vite.config.ts `define` from the PROCESS environment (OPPONENT_CARD_LOCAL=true).
 * True only in the experimental/dev docker build. Every opponent card import must sit behind it so a production bundle drops the
 * feature; scripts/check-local-only.mjs proves the marker is absent from dist.
 */
declare const __OPPONENT_CARD_LOCAL__: boolean;
