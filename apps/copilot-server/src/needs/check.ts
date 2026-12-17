import type { NeedsState } from '@shatteredarchive/copilot-core';

/**
 * Why a proposed command cannot work, from what the game has already said about money and belongings (needs/needs.ts), or undefined. A model
 * sees only the last few lines, so it proposes buying after a refusal and eating what was never carried.
 */
export function whyNeedsForbid(state: NeedsState, command: string): string | undefined {
  const [verb, target] = command.trim().toLowerCase().split(/\s+/);
  // act_obj.c do_buy refuses for lack of money until coins are picked up
  if (verb === 'buy' && state.broke) return 'a shop has just refused for lack of money, and no coins have come in since';
  // act_obj.c do_eat only finds what is carried
  if (verb === 'eat' && target !== undefined && state.carried !== undefined) {
    const carried = state.carried.some((name) => name.split(/[\s-]+/).some((word) => word.startsWith(target)));
    if (!carried) return `you carry no ${target}: the inventory does not show one`;
  }
  return undefined;
}
