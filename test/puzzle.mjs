// A small stand-in for the NYT crossword page, just real enough to run the script against.
//
//   T A R T
//   O R E O
//   N E X T
//
// Across words have 4 letters and down words have 3, so the two lengths can't be confused.

import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const SCRIPT = readFileSync(new URL('../nyt-crossword-fixes.user.js', import.meta.url), 'utf8');
const SVG = 'http://www.w3.org/2000/svg';
const ROWS = 3;
const COLUMNS = 4;

const ACROSS = [
  [1, 'Sharp-tasting'],
  [5, "Cookie that's often twisted, then dunked"],
  [6, "You're up!"],
];
const DOWN = [
  [1, '2,000 pounds'],
  [2, 'Exist'],
  [3, 'Tyrannosaurus follower'],
  [4, 'Wee one'],
];

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Open a puzzle with the script running. Rows and columns count from 1, as in the page's labels.
 *
 * options.note          constructor's note, which the page repeats in every label
 * options.label         replaces the page's label wording: ({ row, column }) => string
 * options.rebusButton   false for a puzzle without a Rebus button
 * options.lockedRebus   the letters in a solved puzzle's locked Rebus field
 */
export function openPuzzle({ note, label, rebusButton = true, lockedRebus } = {}) {
  const { window } = new JSDOM('<!DOCTYPE html><main><div id="xwd-board"></div></main>', {
    url: 'https://www.nytimes.com/crosswords/game/daily',
    runScripts: 'outside-only',
  });
  const { document } = window;
  window.eval(SCRIPT);

  const state = { direction: 'Across', row: 1, column: 1, letters: {} };

  const pageLabel = ({ row, column }) => {
    const across = state.direction === 'Across';
    const [number, clue] = across ? ACROSS[row - 1] : DOWN[column - 1];
    return [
      `${state.direction} ${number}`,
      clue,
      note && `Notes: ${note}`,
      `Answer: ${across ? COLUMNS : ROWS} letters`,
      `Letter: ${across ? column : row}`,
      state.letters[`${row},${column}`] ?? 'blank',
      `row ${row}`,
      `column ${column}`,
    ].filter(Boolean).join(', ');
  };

  const grid = document.createElementNS(SVG, 'g');
  grid.setAttribute('role', 'grid');
  const cells = [];
  for (let row = 1; row <= ROWS; row++) {
    for (let column = 1; column <= COLUMNS; column++) {
      const element = document.createElementNS(SVG, 'g');
      element.id = `cell-${row}-${column}`;
      element.setAttribute('role', 'gridcell');
      // As on the real page, the printed number and the letter are text inside the square.
      const number = row === 1 ? DOWN[column - 1][0] : column === 1 ? ACROSS[row - 1][0] : null;
      const letter = document.createElementNS(SVG, 'text');
      element.append(document.createElementNS(SVG, 'rect'));
      if (number) {
        const text = document.createElementNS(SVG, 'text');
        text.textContent = number;
        element.append(text);
      }
      element.append(letter);
      cells.push({ element, letter, row, column, rendered: {} });
    }
  }
  grid.append(...cells.map(cell => cell.element));

  // Like React, only touch an attribute when the page's own value for it changed.
  const render = () => {
    for (const cell of cells) {
      const current = cell.row === state.row && cell.column === state.column;
      const next = {
        'aria-label': (label ?? pageLabel)(cell),
        'aria-selected': String(current),
        tabindex: current ? '0' : '-1',
      };
      for (const [name, value] of Object.entries(next)) {
        if (cell.rendered[name] !== value) cell.element.setAttribute(name, value);
      }
      cell.letter.textContent = state.letters[`${cell.row},${cell.column}`] ?? '';
      cell.rendered = next;
    }
  };

  const cellAt = (row, column) =>
    cells.find(cell => cell.row === row && cell.column === column).element;

  render();
  const svg = document.createElementNS(SVG, 'svg');
  svg.append(grid);
  document.getElementById('xwd-board').append(svg);

  const closeRebus = () => document.getElementById('rebus-input')?.remove();
  if (rebusButton) {
    const button = document.createElement('button');
    button.textContent = 'Rebus';
    button.addEventListener('click', () => {
      if (document.getElementById('rebus-input')) return closeRebus();
      const input = document.createElement('input');
      input.id = 'rebus-input';
      if (lockedRebus !== undefined) Object.assign(input, { value: lockedRebus, disabled: true });
      document.querySelector('main').append(input);
    });
    document.querySelector('main').prepend(button);
  }

  /** Keys that got past the script to the page. */
  const pageKeys = [];
  document.addEventListener('keydown', event => {
    pageKeys.push(event.key);
    if (event.target.id === 'rebus-input' && event.key === 'Enter') closeRebus();
  });

  return {
    document,
    grid,
    cellAt,
    pageKeys,

    /** Let the script's observers and timers finish. */
    settle: () => wait(250),

    /** The page moves to another square. */
    moveTo(row, column) {
      Object.assign(state, { row, column });
      render();
      cellAt(row, column).focus();
    },

    /** The page switches between across and down without leaving the square. */
    switchDirection() {
      state.direction = state.direction === 'Across' ? 'Down' : 'Across';
      render();
    },

    /** The page puts a letter in the current square without moving. */
    fill(letter) {
      state.letters[`${state.row},${state.column}`] = letter;
      render();
    },

    press(key, modifiers = {}) {
      document.activeElement.dispatchEvent(
        new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers }),
      );
    },

    /** Everything a screen reader finds in a square: its label, then any text inside that is not hidden. */
    heard(row, column) {
      const cell = cellAt(row, column);
      const texts = [...cell.children]
        .filter(child => child.getAttribute('aria-hidden') !== 'true')
        .map(child => child.textContent);
      return [cell.getAttribute('aria-label'), ...texts].filter(Boolean).join(', ');
    },

    /** What the script last announced, or an empty string. */
    announced: () => document.querySelector('[aria-live="assertive"]')?.textContent ?? '',
  };
}
