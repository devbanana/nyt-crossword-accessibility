// A small stand-in for the NYT crossword page, just real enough to run the script against.

import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const SCRIPT = readFileSync(new URL('../nyt-crossword-accessibility.user.js', import.meta.url), 'utf8');
const SVG = 'http://www.w3.org/2000/svg';

// Across words have 4 letters and down words have 3, so the two lengths can't be confused.
const RECTANGLE = {
  rows: ['TART', 'OREO', 'NEXT'],
  clues: {
    TART: 'Sharp-tasting',
    OREO: "Cookie that's often twisted, then dunked",
    NEXT: "You're up!",
    TON: '2,000 pounds',
    ARE: 'Exist',
    REX: 'Tyrannosaurus follower',
    TOT: 'Wee one',
  },
};

/** A puzzle with italics in a clue. The page puts the HTML itself in the square's label. */
export const WITH_ITALICS = {
  rows: RECTANGLE.rows,
  clues: { ...RECTANGLE.clues, TART: 'Like <i>Granny Smith</i> apples &amp; lemons' },
};

/** A puzzle with black squares, shown as #. The first square of STOP and of TAB is in no down word. */
export const WITH_BLACK_SQUARES = {
  rows: ['STOP', '#ERA', 'TAB#'],
  clues: {
    STOP: 'Red sign',
    ERA: 'Long time',
    TAB: 'Bar bill',
    TEA: 'Drink with scones',
    ORB: 'Sphere',
    PA: "Ma's mate",
  },
};

/** Number the squares and find the words, each with its list of squares, as [row, column] from 1. */
const findWords = ({ rows, clues }) => {
  const open = (row, column) => /[A-Z]/.test(rows[row - 1]?.[column - 1] ?? '#');
  const words = [];
  const numbers = {};
  let number = 0;
  for (let row = 1; row <= rows.length; row++) {
    for (let column = 1; column <= rows[0].length; column++) {
      if (!open(row, column)) continue;
      for (const [direction, down, right] of [['Across', 0, 1], ['Down', 1, 0]]) {
        if (open(row - down, column - right) || !open(row + down, column + right)) continue;
        const squares = [];
        for (let r = row, c = column; open(r, c); r += down, c += right) squares.push([r, c]);
        const clue = clues[squares.map(([r, c]) => rows[r - 1][c - 1]).join('')];
        numbers[`${row},${column}`] ??= ++number;
        words.push({ direction, number, clue, squares });
      }
    }
  }
  return { words, numbers, open };
};

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * A stand-in for Web Audio, which jsdom does not have. It counts the notes that would be heard. As in a
 * browser, audio set up before the first key press stays silent until it is resumed after one.
 */
const addAudio = window => {
  const audio = { notes: 0, keyPressed: false };
  const chainable = own => new Proxy(own, {
    get: (target, name) => (name in target ? target[name] : name === 'then' ? undefined : () => chainable({})),
  });
  window.AudioContext = class AudioContext {
    constructor() {
      let waiting = 0;
      const start = () => { if (this.state === 'running') audio.notes++; else waiting++; };
      this.state = audio.keyPressed ? 'running' : 'suspended';
      this.currentTime = 0;
      this.sampleRate = 48000;
      this.destination = {};
      this.resume = async () => {
        if (!audio.keyPressed) return;
        this.state = 'running';
        audio.notes += waiting;
        waiting = 0;
      };
      const node = () => chainable({
        start, connect: next => next, frequency: chainable({ value: 0 }), gain: chainable({ value: 1 }),
      });
      return new Proxy(this, {
        get: (target, name) => {
          if (name === 'createBuffer') return (_, length) => ({ getChannelData: () => new Float32Array(length) });
          return String(name).startsWith('create') ? node : target[name];
        },
      });
    }
  };
  return audio;
};

/**
 * Open a puzzle with the script running. Rows and columns count from 1, as in the page's labels.
 *
 * options.puzzle        the words and clues, such as WITH_BLACK_SQUARES
 * options.clueLists     false for a page without its lists of clues
 * options.note          constructor's note, which the page repeats in every label
 * options.label         replaces the page's label wording: ({ row, column }) => string
 * options.timer         false when the timer is turned off in the puzzle settings
 * options.rebusButton   false for a puzzle without a Rebus button
 * options.lockedRebus   the letters in a solved puzzle's locked Rebus field
 * options.saved         what the browser remembers from an earlier puzzle, from its saved()
 * options.storage       false for a browser that blocks sites from saving anything
 */
export function openPuzzle({
  puzzle = RECTANGLE, clueLists = true, note, label, timer = true, rebusButton = true, lockedRebus,
  saved = {}, storage = true,
} = {}) {
  const { words, numbers, open } = findWords(puzzle);
  const { window } = new JSDOM('<!DOCTYPE html><main><div id="xwd-board"></div></main>', {
    url: 'https://www.nytimes.com/crosswords/game/daily',
    runScripts: 'outside-only',
  });
  const { document } = window;
  const audio = addAudio(window);
  for (const [name, value] of Object.entries(saved)) window.localStorage.setItem(name, value);
  if (!storage) {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new window.DOMException('Access is denied for this document.', 'SecurityError'); },
    });
  }
  window.eval(SCRIPT);

  const state = { direction: 'Across', row: 1, column: 1, letters: {} };

  const has = (word, row, column) => word.squares.some(([r, c]) => r === row && c === column);
  const wordAt = (row, column, direction) =>
    words.find(word => word.direction === direction && has(word, row, column));
  const selectedWord = () =>
    wordAt(state.row, state.column, state.direction) ?? words.find(word => has(word, state.row, state.column));

  // Only the squares of the selected word are labeled with its clue. Every other square is labeled with its
  // across clue, even while solving down, or with its down clue if it has no other.
  const pageLabel = ({ row, column }) => {
    const selected = selectedWord();
    const word = has(selected, row, column) ? selected
      : wordAt(row, column, 'Across') ?? wordAt(row, column, 'Down');
    return [
      `${word.direction} ${word.number}`,
      word.clue,
      note && `Notes: ${note}`,
      `Answer: ${word.squares.length} letters`,
      `Letter: ${word.squares.findIndex(([r, c]) => r === row && c === column) + 1}`,
      state.letters[`${row},${column}`] ?? 'blank',
      `row ${row}`,
      `column ${column}`,
    ].filter(Boolean).join(', ');
  };

  const svgElement = (name, attributes = {}, ...children) => {
    const element = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    element.append(...children);
    return element;
  };

  const grid = svgElement('g', { role: 'grid' });
  const cells = [];
  for (let row = 1; row <= puzzle.rows.length; row++) {
    const line = svgElement('g', { role: 'row' });
    for (let column = 1; column <= puzzle.rows[0].length; column++) {
      const element = svgElement('g', { id: `cell-${row}-${column}` }, svgElement('rect'));
      line.append(element);
      if (!open(row, column)) {
        element.setAttribute('role', 'presentation');
        element.setAttribute('aria-hidden', 'true');
        continue;
      }
      element.setAttribute('role', 'gridcell');
      // As on the real page, the printed number and the letter are text inside the square.
      const number = numbers[`${row},${column}`];
      if (number) element.append(svgElement('text', {}, String(number)));
      const letter = svgElement('text');
      element.append(letter);
      cells.push({ element, letter, row, column, rendered: {} });
    }
    grid.append(line);
  }

  const main = document.querySelector('main');
  const clueItems = [];
  if (clueLists) {
    for (const direction of ['Across', 'Down']) {
      const wrapper = document.createElement('div');
      wrapper.className = 'xwd__clue-list--wrapper';
      wrapper.innerHTML = `<h3 class="xwd__clue-list--title">${direction}</h3>
        <ol class="xwd__clue-list--list" tabindex="0" aria-label="${direction} clues"></ol>`;
      for (const word of words.filter(w => w.direction === direction)) {
        const item = document.createElement('li');
        item.className = 'xwd__clue--li';
        item.innerHTML = `<span class="xwd__clue--label">${word.number}</span>`
          + `<span class="xwd__clue--text xwd__clue-format">${word.clue}</span>`;
        wrapper.querySelector('ol').append(item);
        clueItems.push({ item, word });
      }
      main.append(wrapper);
    }
  }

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
    // The page adds a hidden word to the clues of finished answers.
    for (const { item, word } of clueItems) {
      const filled = word.squares.every(([r, c]) => state.letters[`${r},${c}`]);
      const marker = item.querySelector('.visually-hidden');
      if (!filled) marker?.remove();
      else if (!marker) item.insertAdjacentHTML('beforeend', '<span class="visually-hidden">, answered</span>');
    }
  };

  const cellAt = (row, column) =>
    cells.find(cell => cell.row === row && cell.column === column).element;

  render();
  document.getElementById('xwd-board').append(svgElement('svg', {}, grid));

  // The page keeps the timer's place in the toolbar, but leaves it empty when the timer is turned off.
  const timerItem = document.createElement('li');
  timerItem.className = 'xwd__tool--button xwd__timer--button';
  if (timer) {
    timerItem.innerHTML =
      '<button type="button" aria-label="Timer Pause Button"><div class="timer-count">0:00</div></button>';
  }
  main.prepend(timerItem);

  /** Put an answer in the current square, then move to the next one in the word, if there is one. */
  const enter = answer => {
    const { squares } = selectedWord();
    const next = squares[squares.findIndex(([r, c]) => r === state.row && c === state.column) + 1];
    state.letters[`${state.row},${state.column}`] = answer.toUpperCase();
    if (next) [state.row, state.column] = next;
    render();
    cellAt(state.row, state.column).focus();
  };

  const closeRebus = () => document.getElementById('rebus-input')?.remove();
  if (rebusButton) {
    const button = document.createElement('button');
    button.textContent = 'Rebus';
    button.addEventListener('click', () => {
      if (document.getElementById('rebus-input')) return closeRebus();
      const input = document.createElement('input');
      input.id = 'rebus-input';
      if (lockedRebus !== undefined) Object.assign(input, { value: lockedRebus, disabled: true });
      main.append(input);
    });
    main.prepend(button);
  }

  /** Keys that got past the script to the page. */
  const pageKeys = [];
  document.addEventListener('keydown', event => {
    pageKeys.push(event.key);
    if (event.target.id === 'rebus-input' && event.key === 'Enter') {
      closeRebus();
      if (event.target.value) enter(event.target.value);
    }
  });
  // Outside the Rebus field, the page takes these keys for itself anywhere in its main area.
  main.addEventListener('keydown', event => {
    if (event.target.id === 'rebus-input') return;
    if (/^(Arrow.*|Home|End|Tab|Enter|Escape|Backspace|Delete| )$/.test(event.key)) event.preventDefault();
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

    /** The page fills in a whole word, given as "1 across", and ends on the square it started from. */
    fillWord(name, letters) {
      const [number, direction] = name.split(' ');
      const word = words.find(w => w.number === Number(number) && w.direction.toLowerCase() === direction);
      word.squares.forEach(([row, column], i) => { state.letters[`${row},${column}`] = letters[i]; });
      render();
    },

    /** The page puts a letter in the current square without moving. */
    fill(letter) {
      state.letters[`${state.row},${state.column}`] = letter;
      render();
    },

    /** Press a key. Returns whether the browser goes on to do what it normally does with that key. */
    press(key, modifiers = {}) {
      audio.keyPressed = true;
      return document.activeElement.dispatchEvent(
        new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers }),
      );
    },

    /** Type a letter in the current square. The page then moves to the next one in the word. */
    type(letter) {
      if (this.press(letter.toLowerCase())) enter(letter);
    },

    /** Erase the current square with Backspace. */
    erase() {
      this.press('Backspace');
      delete state.letters[`${state.row},${state.column}`];
      render();
    },

    /** Change the time on the timer, given as the page shows it, such as "12:34". */
    setTime(time) {
      document.querySelector('.timer-count').textContent = time;
    },

    /** How many notes have been heard since the puzzle opened. One sound can have several. */
    notes: () => audio.notes,

    /** What the browser has saved for the site, to pass on to another puzzle. */
    saved: () => ({ ...window.localStorage }),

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

/** Open a puzzle with the first square focused, ready for keys. */
export const startPuzzle = async options => {
  const puzzle = openPuzzle(options);
  await puzzle.settle();
  puzzle.moveTo(1, 1);
  await puzzle.settle();
  return puzzle;
};
