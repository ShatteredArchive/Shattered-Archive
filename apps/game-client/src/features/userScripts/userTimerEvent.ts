// apps/game-client/src/features/userScripts/userTimerEvent.ts

/**
 * Dispatched each time a user timer script is about to run: `{ id, name, group?, intervalMs, at }`. Its own module so a listener (the quest bot's
 * host) does not pull in the script runtime with its Lua and Python engines.
 */
export const USER_TIMER_FIRED_EVENT = 'shatteredarchive:user-timer-fired';
