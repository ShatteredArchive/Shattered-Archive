/**
 * jsdom has no PointerEvent. This one is a mouse event that also carries the pointer's id and whether it is the primary one, which is all the
 * viewer reads; `fireEvent.pointerDown(el, { clientX, pointerId, ... })` then delivers those fields. Test helper (excluded from the app's type-check).
 */
class TestPointerEvent extends MouseEvent {
  pointerId: number;
  isPrimary: boolean;
  constructor(type: string, init: MouseEventInit & { pointerId?: number; isPrimary?: boolean } = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.isPrimary = init.isPrimary ?? true;
  }
}

export function installPointerEvent(): void {
  (window as unknown as { PointerEvent: unknown }).PointerEvent = TestPointerEvent;
}
