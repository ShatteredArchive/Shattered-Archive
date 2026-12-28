import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import { DispatchEvent } from '../../features/event-emitter/event-dispatcher';
import { __resetForTests } from '../../features/affects/affectsStore';
import NegativeAffectsPanel from './NegativeAffectsPanel';

const send = (event: string, detail: object) =>
  act(() => {
    DispatchEvent(event, detail);
  });

beforeEach(() => __resetForTests());

describe('NegativeAffectsPanel', () => {
  it('lists what works against the character, with what it changes and how long', () => {
    render(<NegativeAffectsPanel />);
    expect(screen.getByText('Nothing harmful.')).toBeInTheDocument();

    send('game:affects-trueup', {
      affects: [
        { n: 'poison', d: 3, lc: 'strength', m: -2 },
        { n: 'critical strike', d: 5, lc: 'armor class', m: 20 },
        { n: 'blindness', d: 1 },
        { n: 'sanctuary', d: 9 },
      ],
    });

    expect(screen.getByRole('listitem', { name: 'poison' })).toHaveTextContent('3 ticks');
    expect(screen.getByRole('listitem', { name: 'poison' })).toHaveTextContent('strength -2');
    expect(screen.getByRole('listitem', { name: 'critical strike' })).toHaveTextContent('armor class +20');
    expect(screen.getByRole('listitem', { name: 'blindness' }).textContent).toBe('blindness1 tick');
    expect(screen.queryByRole('listitem', { name: 'sanctuary' })).not.toBeInTheDocument();
  });

  it('drops an effect when it ends', () => {
    render(<NegativeAffectsPanel />);
    send('game:affect-added', { affect: { n: 'curse', d: 4 } });

    send('game:affect-removed', { n: 'curse' });

    expect(screen.getByText('Nothing harmful.')).toBeInTheDocument();
  });
});
