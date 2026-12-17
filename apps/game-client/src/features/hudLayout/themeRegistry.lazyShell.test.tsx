import React, { Suspense } from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { lazyThemedShell } from './themeRegistry';
import type { HudShellBaseProps } from '../../components/hud/LayoutShellProps';

class Boundary extends React.Component<{ children: React.ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: Error) {
    return { error: e.message };
  }
  render() {
    return this.state.error ? <div>failed: {this.state.error}</div> : this.props.children;
  }
}

const Shell = () => <div>the shell</div>;
const asProps = {} as HudShellBaseProps;

function renderShell(Lazy: React.ComponentType<HudShellBaseProps>) {
  return render(
    <Boundary>
      <Suspense fallback={<div>loading</div>}>
        <Lazy {...asProps} />
      </Suspense>
    </Boundary>,
  );
}

describe('lazyThemedShell (E3: the skin is in before the shell is)', () => {
  it('starts loading the shell only after the skin has finished loading, then renders the shell', async () => {
    const order: string[] = [];
    let finishSkin: () => void = () => {};
    const loadSkin = () =>
      new Promise<void>((resolve) => {
        order.push('skin:start');
        finishSkin = () => {
          order.push('skin:end');
          resolve();
        };
      });
    const loadShell = () => {
      order.push('shell:start');
      return Promise.resolve({ default: Shell });
    };

    renderShell(lazyThemedShell(loadSkin, loadShell));
    expect(screen.getByText('loading')).toBeInTheDocument();
    expect(order).toEqual(['skin:start']); // the shell chunk is not requested while the skin is pending

    finishSkin();
    expect(await screen.findByText('the shell')).toBeInTheDocument();
    expect(order).toEqual(['skin:start', 'skin:end', 'shell:start']);
  });

  it('surfaces a failing skin import instead of showing the shell without its skin', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const loadShell = jest.fn(() => Promise.resolve({ default: Shell }));
    try {
      renderShell(lazyThemedShell(() => Promise.reject(new Error('skin chunk failed')), loadShell));
      expect(await screen.findByText('failed: skin chunk failed')).toBeInTheDocument();
      expect(screen.queryByText('the shell')).not.toBeInTheDocument();
      expect(loadShell).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
