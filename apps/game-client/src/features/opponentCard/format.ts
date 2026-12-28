/** How a life range reads on the card. */
export function lifeRange(low: number, high: number | null): string {
  if (high === null) return `at least ${low}`;
  return low === high ? `about ${low}` : `about ${low} to ${high}`;
}
