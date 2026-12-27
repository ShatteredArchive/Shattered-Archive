// apps/game-client/src/components/ScriptingHelpModal.test.tsx
// (the Auto Leveling tips, including the Auto assist one, are checked in the last describe)
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import ScriptingHelpModal from './ScriptingHelpModal';
import {
  AUTOMATION_HOLD_EVENT,
  AUTOMATION_RELEASE_EVENT,
  CLEAR_STACK_EVENT,
  DEFAULT_HOLD_TIMEOUT_MS,
  MAX_HOLD_TIMEOUT_MS,
} from '../features/automationWait/automationWait';

// jsdom has neither of these; the modal uses them to follow and to jump between sections.
beforeAll(() => {
  (global as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    observe() {}
    disconnect() {}
    unobserve() {}
  };
});

let scrolled: Element[] = [];
beforeEach(() => {
  scrolled = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

const section = (id: string) => document.querySelector(`[data-section="${id}"]`) as HTMLElement;

describe('ScriptingHelpModal — Global Scripts', () => {
  it('renders nothing while closed', () => {
    const { container } = render(<ScriptingHelpModal isOpen={false} onClose={jest.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lists Global Scripts in the side nav, between Variables and Practical Examples', () => {
    render(<ScriptingHelpModal isOpen onClose={jest.fn()} />);

    const labels = screen.getAllByRole('button').map((b) => b.textContent);
    const at = (label: string) => labels.indexOf(label);

    expect(at('Global Scripts')).toBeGreaterThan(-1);
    expect(at('Variables')).toBeLessThan(at('Global Scripts'));
    expect(at('Global Scripts')).toBeLessThan(at('Practical Examples'));
  });

  it('jumps to the section when its nav button is clicked', () => {
    render(<ScriptingHelpModal isOpen onClose={jest.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Global Scripts' }));

    expect(scrolled).toEqual([section('globals')]);
  });

  it('explains how to call a global from any language, with results and callbacks', () => {
    render(<ScriptingHelpModal isOpen onClose={jest.fn()} />);
    const text = section('globals').textContent ?? '';

    // names by bare name for JS / TS
    expect(text).toContain('call it by name');
    expect(text).toContain('top-level await works');
    // the engines
    expect(text).toContain('one shared program');
    expect(text).toContain('restarts it');
    // the contract
    expect(text).toContain('runGlobal("global.<language>.<name>", args)');
    expect(text).toContain('ordinary call');
    expect(text).toContain('always called afterwards');
    expect(text).toContain('Plain data only');
  });

  it('shows the code samples with their line breaks and escapes intact', () => {
    render(<ScriptingHelpModal isOpen onClose={jest.fn()} />);
    const code = Array.from(section('globals').querySelectorAll('pre')).map((p) => p.textContent ?? '');

    expect(code.some((c) => c.includes('exports.double = (args) => args.n * 2;'))).toBe(true);
    expect(code.some((c) => c.includes('function bump() counter = counter + 1 end'))).toBe(true);
    // a sample that writes "\n" shows a backslash-n, not a newline or two backslashes
    expect(code.some((c) => c.includes('writeTerminal("counter is " .. counter .. "\\n")'))).toBe(true);
    expect(code.some((c) => c.includes('runGlobal("global.lua.core.add", { a: 40, b: 2 })'))).toBe(true);
  });

  it('closes when the close button is pressed', () => {
    const onClose = jest.fn();
    render(<ScriptingHelpModal isOpen onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('ScriptingHelpModal — Auto Leveling tips', () => {
  it('tells the player what Auto assist does and what it needs, in the Auto Leveling section', () => {
    render(<ScriptingHelpModal isOpen onClose={jest.fn()} />);
    const text = section('autoleveling').textContent ?? '';

    expect(text).toContain('Auto assist');
    expect(text).toContain('riding along in someone else');
    expect(text).toContain('Nothing walks');
    expect(text).toContain("Turn on the game's autoassist");
    expect(text).toContain('Rest rules and the lap wait are not used');
  });
});

describe('ScriptingHelpModal — clear-stack and holds', () => {
  it('documents the exact event names the client listens for and dispatches', () => {
    render(<ScriptingHelpModal isOpen onClose={jest.fn()} />);
    const heading = screen.getByText('Cancelling and waiting: clear-stack and holds');
    expect(heading).toBeInTheDocument();

    const sample = Array.from(document.querySelectorAll('pre'))
      .map((p) => p.textContent ?? '')
      .find((c) => c.includes(CLEAR_STACK_EVENT));

    expect(sample).toBeDefined();
    expect(sample).toContain(AUTOMATION_HOLD_EVENT);
    expect(sample).toContain(AUTOMATION_RELEASE_EVENT);
    expect(sample).toContain('cancelled: true makes QuestBot stop');
    // the documented ceilings match the registry
    expect(sample).toContain(String(DEFAULT_HOLD_TIMEOUT_MS));
    expect(sample).toContain(String(MAX_HOLD_TIMEOUT_MS));
  });
});

describe('ScriptingHelpModal — Voice Dictation', () => {
  /** The text of the section: everything between its heading and the next one. */
  const sectionText = () => {
    render(<ScriptingHelpModal isOpen onClose={jest.fn()} />);
    const parts: string[] = [];
    let node = document.getElementById('plugin-voice-dictation')!.nextElementSibling;
    while (node && node.tagName !== 'H4') {
      parts.push(node.textContent ?? '');
      node = node.nextElementSibling;
    }
    return parts.join(' ').replace(/\s+/g, ' ');
  };

  it('describes the browser recognizer and where the audio can go', () => {
    const text = sectionText();

    expect(text).toContain("using your browser's built-in speech recognition");
    expect(text).toContain("some browsers send the audio to their maker's service");
    expect(text).toContain('Firefox has no speech recognition, so dictation is not available there.');
    expect(text).toContain('Apply speech settings');
  });

  it('says nothing about the removed engine', () => {
    expect(sectionText()).not.toMatch(/advanced|wav2vec|recognition engine|download|offline/i);
  });
});

describe('ScriptingHelpModal — Game Panels', () => {
  it('has its own entry in the side nav that jumps to the section', () => {
    render(<ScriptingHelpModal isOpen onClose={jest.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Game Panels' }));

    expect(scrolled).toEqual([section('game-panels')]);
  });

  it('says where panels are, that they send nothing, and what to type to fill them', () => {
    render(<ScriptingHelpModal isOpen onClose={jest.fn()} />);
    const help = section('game-panels');
    const typed = [...help.querySelectorAll('code')].map((code) => code.textContent);

    expect(help).toHaveTextContent('Game → Panels…');
    expect(help).toHaveTextContent('a panel never sends a command to the game');
    expect(typed).toEqual(expect.arrayContaining(['inventory', 'eq', 'spells', 'skills']));
  });
});

describe('ScriptingHelpModal — the quest bot commands', () => {
  it('lists pq resume between pq start and pq stop, and says it carries on the quest in hand without asking for a new one', () => {
    render(<ScriptingHelpModal isOpen onClose={jest.fn()} />);
    const plugins = section('plugins');
    const keys = [...plugins.querySelectorAll('code')].map((code) => code.textContent);

    const start = keys.indexOf('pq start');
    const resume = keys.indexOf('pq resume');
    const stop = keys.indexOf('pq stop');
    expect(resume).toBeGreaterThan(start);
    expect(resume).toBeLessThan(stop);

    const resumeCode = [...plugins.querySelectorAll('code')].find((code) => code.textContent === 'pq resume');
    const row = resumeCode?.closest('div') as HTMLElement;
    expect(row).toHaveTextContent('from where you stand');
    expect(row).toHaveTextContent('Resume button');
    expect(row).toHaveTextContent('It asks for no new quest');
  });
});
