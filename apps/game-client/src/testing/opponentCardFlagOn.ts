/** Import before MainContainer: turns the local-only opponent card's build flag on for that test file. */
(globalThis as { __OPPONENT_CARD_LOCAL__?: boolean }).__OPPONENT_CARD_LOCAL__ = true;
export {};
