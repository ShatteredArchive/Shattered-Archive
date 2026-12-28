/**
 * The name box of the opponent card: any text can be typed and sent, and names that start with it are offered under it. Nothing
 * is highlighted until an arrow key is used, so Enter sends what was typed.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import type { OpponentCardApi } from '../features/opponentCard/api';
import styles from '../styles/OpponentCardWindow.module.scss';

export const MIN_PREFIX = 2;

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** A name taken from the list. */
  onPick: (name: string) => void;
  suggest: OpponentCardApi['names'];
  inputRef: React.Ref<HTMLInputElement>;
}

const OpponentNameField: React.FC<Props> = ({ value, onChange, onPick, suggest, inputRef }) => {
  const [typed, setTyped] = React.useState('');
  const [names, setNames] = React.useState<string[]>([]);
  const [at, setAt] = React.useState(-1);
  const listId = React.useId();
  const box = React.useRef<HTMLDivElement | null>(null);
  const [under, setUnder] = React.useState({ left: 0, top: 0, width: 0, fontFamily: '' });

  const hide = (): void => {
    setTyped('');
    setNames([]);
    setAt(-1);
  };

  React.useEffect(() => {
    if (typed.length < MIN_PREFIX) return undefined;
    const controller = new AbortController();
    suggest(typed, controller.signal).then(
      (found) => {
        if (controller.signal.aborted) return;
        setNames(found);
        setAt(-1);
      },
      () => !controller.signal.aborted && setNames([]), // the look-up itself says when the service is down
    );
    return () => controller.abort();
  }, [typed, suggest]);

  const open = typed.length >= MIN_PREFIX && names.length > 0;

  // outside the window: a list inside it would grow the centred window and move the button under the pointer. Every render, so
  // it follows a window that is dragged or resized
  // eslint-disable-next-line react-hooks/exhaustive-deps -- every render on purpose, and it sets state only when the box moved
  React.useLayoutEffect(() => {
    if (!open) return;
    const { left, bottom, width } = box.current!.getBoundingClientRect();
    // the page itself has another font than the window the list belongs to
    const next = { left, top: bottom + 2, width, fontFamily: getComputedStyle(box.current!).fontFamily };
    setUnder((now) => (now.left === next.left && now.top === next.top && now.width === next.width ? now : next));
  });

  const pick = (name: string): void => {
    hide();
    onPick(name);
  };

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === 'Enter') {
      if (open && at >= 0) {
        event.preventDefault();
        pick(names[at]);
      } else hide();
      return;
    }
    if (!open) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      // -1 (what was typed) is one of the stops
      setAt((current) => ((current + 1 + step + names.length + 1) % (names.length + 1)) - 1);
    } else if (event.key === 'Escape') {
      event.preventDefault(); // the list closes, the window stays
      hide();
    }
  };

  return (
    <div ref={box} className={styles.field}>
      <input
        ref={inputRef}
        className={styles.input}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setTyped(event.target.value.trim());
        }}
        onKeyDown={onKeyDown}
        onBlur={hide}
        placeholder="Character name"
        aria-label="Character name"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && at >= 0 ? `${listId}-${at}` : undefined}
        maxLength={21}
        autoComplete="off"
        spellCheck={false}
      />
      {open && createPortal(
        <ul id={listId} className={styles.suggestions} style={under} role="listbox" aria-label="Matching names">
          {names.map((name, index) => (
            <li
              key={name}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === at}
              // before the input loses the keyboard and takes the list with it
              onMouseDown={(event) => {
                event.preventDefault();
                pick(name);
              }}
            >
              {name}
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  );
};

export default OpponentNameField;
