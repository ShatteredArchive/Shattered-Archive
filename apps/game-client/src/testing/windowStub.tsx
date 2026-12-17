// apps/game-client/src/testing/windowStub.tsx
// A stand-in for a window or modal that MainContainer renders, for tests of MainContainer's own wiring (the menu handler, the open state, closing).
// Use it from a test file as:
//   jest.mock('../components/PluginsModal', () => require('../testing/windowStub').windowStubModule('plugins'));
// (a `require` inside the factory, because the factory runs while the file's imports are still loading). Test helper.
import React from 'react';

export function windowStubModule(label: string) {
  const Stub = ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) =>
    isOpen ? (
      <div role="dialog" aria-label={`${label}-stub`}>
        <button onClick={onClose}>{`close-${label}-stub`}</button>
      </div>
    ) : null;
  return { __esModule: true, default: Stub };
}
