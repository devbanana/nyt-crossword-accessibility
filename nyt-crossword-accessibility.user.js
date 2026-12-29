// ==UserScript==
// @name         NYT Crossword Accessibility
// @namespace    https://github.com/devbanana
// @version      1.0.0
// @description  Improves screen reader accessibility for the New York Times crossword.
// @match        https://www.nytimes.com/crosswords/*
// @match        https://www.nytimes.com/games/bonus/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  // ---- Settings -----------------------------------------------------------

  /** Keep focus on the grid and move aria-activedescendant, not focus. */
  const USE_ACTIVE_DESCENDANT = true;

  /** Key that speaks the current clue and the word so far. */
  const CLUE_KEY = '/';

  /** Key that goes back to the current square from anywhere on the page. */
  const GRID_KEY = '\\';

  /** Key that opens the current clue in a text field, to read by word or letter, or to copy. */
  const CLUE_FIELD_KEY = '?';

  /** Key that speaks the word crossing the current square. */
  const CROSSING_KEY = "'";

  /** Key that turns the crossing sound on or off. */
  const SOUND_KEY = '!';

  /** Key that speaks the time on the puzzle's timer. */
  const TIME_KEY = '@';

  // ---- Square labels ------------------------------------------------------

  // The page's own label puts the clue before the letter:
  //   Across 5, <clue>, Answer: 4 letters, Letter: 1, H, row 1, column 7
  // Puzzles with a constructor's note repeat the whole note in every square:
  //   Across 5, <clue>, Notes: <note>, Answer: 4 letters, Letter: 1, blank, row 1, column 7
  const PAGE_LABEL = /^(Across|Down) (\w+), ([\s\S]*), Answer: (\d+) letters?(?:, ([\s\S]*))?$/;

  /** cell -> parsed page label */
  const parsed = new WeakMap();
  /** cell -> the text element this script put in it */
  const spoken = new WeakMap();

  /** The page's labels hold the clue as HTML, such as "Like <i>Granny Smith</i> apples". This keeps only the words. */
  const withoutHtml = text =>
    /[<&]/.test(text) ? new DOMParser().parseFromString(text, 'text/html').body.textContent : text;

  const parseLabel = text => {
    const m = PAGE_LABEL.exec(text);
    if (!m) return null;
    const [, direction, number, clueAndNote, length, rest = ''] = m;
    const clue = withoutHtml(clueAndNote.split(', Notes: ')[0]);
    const info = { word: `${number} ${direction.toLowerCase()}`, clue, length: Number(length) };

    // What is left is the position, the letter if there is one, the row and column, then any status.
    const content = [];
    const extra = [];
    for (const part of rest.split(', ').filter(Boolean)) {
      const field = /^(Letter:|row|column) (\d+)$/.exec(part);
      if (field) info[{ 'Letter:': 'position', row: 'row', column: 'column' }[field[1]]] = Number(field[2]);
      else (info.row ? extra : content).push(part);
    }
    return { ...info, content: content.join(', ') || 'blank', extra: extra.join(', ') };
  };

  /** Current facts about a cell. It only has a label when the page has written a new one. */
  const infoFor = cell => {
    const label = cell.getAttribute('aria-label');
    if (label !== null) parsed.set(cell, parseLabel(label));
    return parsed.get(cell) ?? null;
  };

  const placeInWord = i => i.position && `${i.position} of ${i.length}`;

  const shortLabel = i => [i.content, i.extra, placeInWord(i)].filter(Boolean).join(', ');

  const rowAndColumn = i => [i.row && `row ${i.row}`, i.column && `column ${i.column}`];

  const fullLabel = i => [shortLabel(i), i.word, i.clue, ...rowAndColumn(i)].filter(Boolean).join(', ');

  /** On entering a word, the clue comes first, so it is quick to scan from one word to the next. */
  const newWordLabel = i => [i.word, i.clue, shortLabel(i), ...rowAndColumn(i)].filter(Boolean).join(', ');

  /**
   * The number printed in a square's corner, if any. A square with one has two texts, the number and then
   * the letter. Others have only the letter.
   */
  const printedNumber = cell => {
    const texts = [...cell.children].filter(child => child.localName === 'text' && child !== spoken.get(cell));
    return texts.length > 1 ? texts[0].textContent.trim() : '';
  };

  // VoiceOver reads a square's label and then the text inside it, which is the printed number and the
  // letter again, or "blank" (its own word) if there is no text. So instead of a label, each square gets
  // one invisible piece of text, and everything else in it is hidden from screen readers.
  const writeLabel = (cell, label) => {
    let element = spoken.get(cell);
    if (!element) {
      element = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      element.setAttribute('font-size', '1');
      element.style.cssText = 'opacity:0;pointer-events:none;user-select:none';
      spoken.set(cell, element);
    }
    if (element.parentNode !== cell) cell.append(element);
    const others = [...cell.children].filter(child => child !== element);
    for (const child of others) child.setAttribute('aria-hidden', 'true');

    const number = printedNumber(cell);
    const text = number ? `${label}, ${number}` : label;
    if (element.textContent !== text) element.textContent = text;
    cell.removeAttribute('aria-label');
  };

  // ---- Announcements ------------------------------------------------------

  let liveRegion = null;
  let lastAnnounced = '';

  /** Speak some text. VoiceOver ignores text identical to the last, so a repeat gets a no-break space added. */
  const announce = (text, { repeat = true } = {}) => {
    if (!liveRegion?.isConnected) {
      liveRegion = document.createElement('div');
      liveRegion.setAttribute('aria-live', 'assertive');
      liveRegion.style.cssText =
        'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
      document.body.append(liveRegion);
    }
    const next = repeat && text === lastAnnounced ? `${text}\u00A0` : text;
    lastAnnounced = next;
    liveRegion.textContent = '';
    setTimeout(() => { liveRegion.textContent = next; }, 50);
  };

  // ---- Grid focus ---------------------------------------------------------

  const CELL = '[role="gridcell"]';
  const GRID = '#xwd-board [role="grid"]';
  const nativeFocus = SVGElement.prototype.focus;

  let grid = null;
  let activeCell = null;
  let activeWord = null;
  let activeText = null;

  const isCell = el => el instanceof SVGElement && el.matches(CELL) && !!el.closest(GRID);

  /** Make a cell current: short label inside the same word, clue first in a new one. */
  const activate = cell => {
    if (cell === activeCell) return onActiveCellChanged(cell);
    if (activeCell) checkForSound(cell);
    const info = infoFor(cell);
    if (info) {
      writeLabel(cell, info.word === activeWord ? shortLabel(info) : newWordLabel(info));
      activeWord = info.word;
      activeText = shortLabel(info);
    }
    activeCell = cell;
    if (USE_ACTIVE_DESCENDANT) grid?.setAttribute('aria-activedescendant', cell.id);
  };

  const focusCell = (cell, options) => {
    if (!grid?.contains(cell)) attach(cell.closest(GRID));
    activate(cell);
    if (!USE_ACTIVE_DESCENDANT) nativeFocus.call(cell, options);
    else if (document.activeElement !== grid) nativeFocus.call(grid, { preventScroll: true });
  };

  // The page moves by calling focus() on the next square. Send that to the grid.
  SVGElement.prototype.focus = function focus(options) {
    if (isCell(this)) focusCell(this, options);
    else nativeFocus.call(this, options);
  };

  /** The text field holding the clue, while there is one. */
  let clueField = null;

  const removeClueField = () => {
    clueField?.remove();
    clueField = null;
  };

  // Anything else that focuses a square directly gets the same treatment.
  document.addEventListener('focusin', event => {
    if (grid?.contains(event.target)) removeClueField();
    if (USE_ACTIVE_DESCENDANT && isCell(event.target)) focusCell(event.target);
  }, true);

  /** The current square changed without a move: direction switch, or a letter typed or erased in place. */
  const onActiveCellChanged = cell => {
    const info = infoFor(cell);
    if (!info) return;
    const newWord = info.word !== activeWord;
    const text = shortLabel(info);
    if (!newWord && text === activeText) return cell.removeAttribute('aria-label');
    writeLabel(cell, newWord ? newWordLabel(info) : text);
    activeWord = info.word;
    activeText = text;
    // If a move follows, the next square speaks instead.
    setTimeout(() => {
      if (cell !== activeCell || !grid?.contains(document.activeElement)) return;
      if (newWord) announce([info.word, info.clue, placeInWord(info)].filter(Boolean).join(', '));
      else announce(info.content, { repeat: false }); // the page announces letters too
    }, 60);
  };

  const onGridMutations = records => {
    const relabel = new Set();
    for (const { type, target, attributeName, addedNodes } of records) {
      if (type === 'childList') {
        for (const node of addedNodes) {
          if (node instanceof SVGElement && node.matches(CELL)) relabel.add(node);
        }
      } else if (target.matches(CELL)) {
        if (attributeName === 'aria-label') relabel.add(target);
        else if (attributeName === 'tabindex') target.removeAttribute('tabindex');
        else if (target.getAttribute('aria-selected') === 'true' && target !== activeCell) activate(target);
      }
    }
    for (const cell of relabel) {
      if (!cell.hasAttribute('aria-label')) continue;
      if (cell === activeCell) onActiveCellChanged(cell);
      else {
        const info = infoFor(cell);
        if (info) writeLabel(cell, fullLabel(info));
      }
    }
  };

  const gridObserver = new MutationObserver(onGridMutations);

  function attach(next) {
    if (!next || next === grid) return;
    gridObserver.disconnect();
    grid = next;
    activeCell = activeWord = activeText = null;

    const cells = [...grid.querySelectorAll(CELL)];
    const focused = cells.find(c => c === document.activeElement);
    const selected = focused ?? cells.find(c => c.getAttribute('aria-selected') === 'true');

    for (const cell of cells) {
      const info = infoFor(cell);
      if (info) writeLabel(cell, fullLabel(info));
    }
    if (USE_ACTIVE_DESCENDANT) {
      grid.setAttribute('tabindex', '0');
      grid.style.outline = 'none';
    }
    if (focused) focusCell(focused);
    else if (selected) activate(selected);
    if (USE_ACTIVE_DESCENDANT) cells.forEach(c => c.removeAttribute('tabindex'));

    gridObserver.observe(grid, {
      subtree: true,
      childList: true,
      attributeFilter: ['aria-label', 'aria-selected', ...(USE_ACTIVE_DESCENDANT ? ['tabindex'] : [])],
    });
  }

  const findGrid = () => {
    if (!grid?.isConnected) attach(document.querySelector(GRID));
  };
  new MutationObserver(findGrid).observe(document, { subtree: true, childList: true });
  findGrid();

  // ---- Keys ---------------------------------------------------------------

  const rebusInput = () => document.getElementById('rebus-input');

  const rebusButton = () =>
    [...document.querySelectorAll('main button')].find(b => b.textContent.trim() === 'Rebus');

  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  const waitForRebusInput = async () => {
    for (let i = 0; i < 20; i++) {
      const input = rebusInput();
      if (input) return input;
      await wait(25);
    }
    return null;
  };

  const openRebus = async () => {
    const button = rebusButton();
    if (!button) return announce('No Rebus button on this puzzle');
    button.click();
    const input = await waitForRebusInput();
    if (!input) return announce('Rebus did not open');
    if (input.disabled) {
      // A solved puzzle locks the field, so just read it and close it again.
      button.click();
      return announce(`${input.value || 'blank'}, puzzle is locked`);
    }
    if (document.activeElement !== input) input.focus();
  };

  /** The page handles the key that closes Rebus. This makes sure it closed and focus is back on the grid. */
  const afterRebusClose = async key => {
    await wait(100);
    if (rebusInput()) {
      if (key !== 'Escape') return;
      rebusButton()?.click();
      await wait(100);
    }
    if (!rebusInput() && activeCell?.isConnected && !grid.contains(document.activeElement)) {
      activeCell.focus();
    }
  };

  const speakClue = () => {
    const info = activeCell && infoFor(activeCell);
    if (!info) return;
    const letters = [...grid.querySelectorAll(CELL)]
      .map(infoFor)
      .filter(i => i?.word === info.word)
      .sort((a, b) => a.position - b.position)
      .map(i => i.content);
    announce(`${info.word}, ${info.clue}. ${letters.join(', ')}`);
  };

  // ---- Crossing words -----------------------------------------------------

  /** Every square by its place, as "row,column". */
  const squaresByPlace = () => {
    const squares = new Map();
    for (const cell of grid.querySelectorAll(CELL)) {
      const info = infoFor(cell);
      if (info) squares.set(`${info.row},${info.column}`, { cell, info });
    }
    return squares;
  };

  /** The squares of the word running through a square, in order. There is no word if there is only one. */
  const wordThrough = (squares, { row, column }, direction) => {
    const [down, right] = direction === 'down' ? [1, 0] : [0, 1];
    const at = step => squares.get(`${row + step * down},${column + step * right}`);
    let start = 0;
    while (at(start - 1)) start--;
    const word = [];
    for (let step = start; at(step); step++) word.push(at(step));
    return word;
  };

  /** The clue from the page's lists. A square's own label only has the clue of one of its two words. */
  const listedClue = (number, direction) => {
    const list = [...document.querySelectorAll('.xwd__clue-list--wrapper')].find(wrapper =>
      wrapper.querySelector('.xwd__clue-list--title')?.textContent.trim().toLowerCase() === direction);
    const item = [...list?.querySelectorAll('.xwd__clue--li') ?? []].find(li =>
      li.querySelector('.xwd__clue--label')?.textContent.trim() === number);
    return item?.querySelector('.xwd__clue--text')?.textContent.trim();
  };

  /** What there is to say about the word crossing a square in the current word, or null if none does. */
  const crossingWord = (squares, { row, column }, currentDirection) => {
    const direction = currentDirection === 'across' ? 'down' : 'across';
    const word = wordThrough(squares, { row, column }, direction);
    if (word.length < 2) return null;
    const number = printedNumber(word[0].cell);
    const letters = word.map(square => square.info.content);
    return {
      name: `${number} ${direction}`,
      clue: listedClue(number, direction),
      letters,
      blanks: letters.filter(letter => letter === 'blank').length,
      position: word.findIndex(({ info }) => info.row === row && info.column === column) + 1,
      length: word.length,
    };
  };

  const directionOf = info => info.word.split(' ')[1];

  const speakCrossing = () => {
    const info = activeCell && infoFor(activeCell);
    if (!info) return;
    const crossing = crossingWord(squaresByPlace(), info, directionOf(info));
    if (!crossing) return announce('No crossing word');
    const { name, clue, letters, blanks } = crossing;
    // How much is blank comes first, so the rest can be skipped.
    const status = blanks ? `${blanks} ${blanks === 1 ? 'blank' : 'blanks'}` : 'filled';
    announce([name, status, clue, placeInWord(crossing), ...letters].filter(Boolean).join(', '));
  };

  // ---- Crossing sound -----------------------------------------------------

  // A short sound says that the word crossing a square is filled, without waiting for any speech.

  const SOUND_SETTING = 'nyt-crossword-accessibility:crossing-sound';

  // A browser that blocks sites from saving anything throws on any use of localStorage.
  let soundOn = false;
  try {
    soundOn = localStorage.getItem(SOUND_SETTING) === 'on';
  } catch {}

  let audio = null;

  /** Two quick rising notes. Each one starts and fades smoothly, so it does not click. */
  const playSound = () => {
    audio ??= new AudioContext();
    // Audio set up before the first key press or click starts out suspended.
    if (audio.state === 'suspended') audio.resume();
    for (const [pitch, delay, length] of [[880, 0, 0.07], [1320, 0.06, 0.1]]) {
      const start = audio.currentTime + delay;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(0.15, start + 0.004);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + length);
      tone.connect(volume).connect(audio.destination);
      tone.start(start);
      tone.stop(start + length);
    }
  };

  const toggleSound = () => {
    soundOn = !soundOn;
    try {
      localStorage.setItem(SOUND_SETTING, soundOn ? 'on' : 'off');
    } catch {}
    if (soundOn) playSound();
    announce(`Crossing sound ${soundOn ? 'on' : 'off'}`);
  };

  let soundChecks = [];
  let soundTimer = null;

  /**
   * Play the sound, once, if any square checked in the next moment has a filled crossing. Typing a letter
   * checks both its square and the one the page moves on to.
   */
  const checkForSound = (cell, { direction, unlessStill } = {}) => {
    if (!soundOn) return;
    soundChecks.push({ cell, direction, unlessStill });
    clearTimeout(soundTimer);
    // The page has written its new labels by then.
    soundTimer = setTimeout(() => {
      const squares = squaresByPlace();
      const due = soundChecks.some(check => {
        const info = infoFor(check.cell);
        if (!info || info.content === check.unlessStill) return false;
        const crossing = crossingWord(squares, info, check.direction ?? directionOf(info));
        return !!crossing && !crossing.blanks;
      });
      soundChecks = [];
      if (due) playSound();
    }, 50);
  };

  /**
   * The user is entering something in the current square. The direction is noted now, because the page may
   * move on to a word going the other way. A Rebus answer only counts if it changes the square.
   */
  const checkEntry = ({ rebus = false } = {}) => {
    const info = activeCell && infoFor(activeCell);
    if (!info) return;
    checkForSound(activeCell, { direction: directionOf(info), unlessStill: rebus ? info.content : undefined });
  };

  // ---- Timer --------------------------------------------------------------

  /** A time such as "1:02:05" in words, so it can't be taken for a time of day. */
  const timeInWords = time => {
    if (!/^\d+(:\d\d){1,2}$/.test(time)) return time;
    const [seconds, minutes, hours = 0] = time.split(':').map(Number).reverse();
    return [[hours, 'hour'], [minutes, 'minute'], [seconds, 'second']]
      .filter(([count]) => count)
      .map(([count, unit]) => `${count} ${unit}${count === 1 ? '' : 's'}`)
      .join(', ') || '0 seconds';
  };

  const speakTime = () => {
    // The page leaves the timer out when it is turned off in the puzzle settings.
    const time = document.querySelector('.xwd__timer--button .timer-count')?.textContent.trim();
    announce(time ? timeInWords(time) : 'The timer is not showing');
  };

  // ---- Clue field ---------------------------------------------------------

  /** Screen readers can move through a text field by word and letter, and its text can be copied. */
  const openClueField = () => {
    const info = activeCell && infoFor(activeCell);
    if (!info) return;
    removeClueField();
    clueField = document.createElement('input');
    clueField.type = 'text';
    clueField.readOnly = true;
    clueField.value = info.clue;
    clueField.setAttribute('aria-label', info.word);
    clueField.style.cssText =
      'position:fixed;top:8px;left:5%;width:90%;box-sizing:border-box;padding:8px;font-size:18px;z-index:2147483647';
    // Outside the page's main area, where it takes the arrows and other keys for itself.
    document.body.append(clueField);
    clueField.focus();
    clueField.setSelectionRange(0, 0);
  };

  const closeClueField = () => {
    removeClueField();
    if (activeCell?.isConnected) activeCell.focus();
  };

  /**
   * The VoiceOver cursor can move to a clue while focus stays on the grid. Focusing the grid again would
   * do nothing then, so drop focus first and give the screen reader time to notice.
   */
  const returnToGrid = async () => {
    document.activeElement?.blur();
    await wait(100);
    activeCell.focus();
  };

  window.addEventListener('keydown', event => {
    const { target, key } = event;
    if (!(target instanceof Element)) return;

    // Every key in the clue field is for the browser, except Escape.
    if (target === clueField) {
      event.stopImmediatePropagation();
      if (key === 'Escape') {
        event.preventDefault();
        closeClueField();
      }
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const onBoard = !!target.closest(GRID) || (target.matches('main') && !!activeCell?.isConnected);
    // A letter or digit on the board is part of an answer, with or without Shift.
    if (onBoard && !rebusInput() && /^[\p{L}\p{N}]$/u.test(key)) checkEntry();

    // Shift is only for typing these three. Shift+Escape, for one, is the page's own.
    if (event.shiftKey && ![CLUE_FIELD_KEY, SOUND_KEY, TIME_KEY].includes(key)) return;

    if (target.id === 'rebus-input') {
      if (key === 'Escape' || key === 'Enter') {
        checkEntry({ rebus: true });
        afterRebusClose(key);
      }
      return;
    }

    const canReturn = !!activeCell?.isConnected
      && !target.matches('input, textarea, select') && !target.isContentEditable
      && !document.querySelector('[aria-modal="true"]');
    const action =
      onBoard && !rebusInput() && key === 'Escape' ? openRebus
      : onBoard && !rebusInput() && key === CLUE_KEY ? speakClue
      : onBoard && !rebusInput() && key === CLUE_FIELD_KEY ? openClueField
      : onBoard && !rebusInput() && key === CROSSING_KEY ? speakCrossing
      : onBoard && !rebusInput() && key === SOUND_KEY ? toggleSound
      : onBoard && !rebusInput() && key === TIME_KEY ? speakTime
      : canReturn && key === GRID_KEY ? returnToGrid
      : null;
    if (!action) return;

    // Runs before the page's own handler, which would move focus to the toolbar.
    event.preventDefault();
    event.stopImmediatePropagation();
    action();
  }, true);
})();
