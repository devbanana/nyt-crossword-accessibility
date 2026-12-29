import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { openPuzzle, startPuzzle, WITH_ITALICS } from './puzzle.mjs';

describe('switching direction', () => {
  test('announces the word, the clue, then the position and letter count', async () => {
    const puzzle = await startPuzzle();
    puzzle.switchDirection();
    await puzzle.settle();
    assert.equal(puzzle.announced(), '1 down, 2,000 pounds, 1 of 3');
  });

  test('gives the position in the new word, not the old one', async () => {
    const puzzle = await startPuzzle();
    puzzle.moveTo(2, 4);
    await puzzle.settle();

    puzzle.switchDirection();
    await puzzle.settle();
    assert.equal(puzzle.announced(), '4 down, Wee one, 2 of 3');

    puzzle.switchDirection();
    await puzzle.settle();
    assert.equal(puzzle.announced(), "5 across, Cookie that's often twisted, then dunked, 4 of 4");
  });

  test('stays quiet when the page also moves, so the new square speaks instead', async () => {
    const puzzle = await startPuzzle();
    puzzle.switchDirection();
    puzzle.moveTo(2, 1);
    await puzzle.settle();
    assert.equal(puzzle.announced(), '');
    assert.equal(puzzle.heard(2, 1), '1 down, 2,000 pounds, blank, 2 of 3, row 2, column 1, 5');
  });

  test('stays quiet when focus is outside the grid', async () => {
    const puzzle = await startPuzzle();
    puzzle.document.querySelector('button').focus();
    puzzle.switchDirection();
    await puzzle.settle();
    assert.equal(puzzle.announced(), '');
  });
});

describe('what a square says', () => {
  test('puts the letter first in squares other than the current one', async () => {
    const puzzle = openPuzzle();
    await puzzle.settle();
    assert.equal(puzzle.heard(1, 2), 'blank, 2 of 4, 1 across, Sharp-tasting, row 1, column 2, 2');
  });

  test('leaves out the constructor\'s note', async () => {
    const puzzle = openPuzzle({ note: 'This puzzle has a theme, or does it?' });
    await puzzle.settle();
    assert.equal(puzzle.heard(1, 2), 'blank, 2 of 4, 1 across, Sharp-tasting, row 1, column 2, 2');
  });

  test('leaves out the HTML of a clue with italics', async () => {
    const puzzle = openPuzzle({ puzzle: WITH_ITALICS });
    await puzzle.settle();
    assert.equal(
      puzzle.heard(1, 2),
      'blank, 2 of 4, 1 across, Like Granny Smith apples & lemons, row 1, column 2, 2',
    );
  });

  test('is short when moving inside a word', async () => {
    const puzzle = await startPuzzle();
    puzzle.moveTo(1, 2);
    await puzzle.settle();
    assert.equal(puzzle.heard(1, 2), 'blank, 2 of 4, 2');
  });

  test('starts with the clue when moving to a new word', async () => {
    const puzzle = await startPuzzle();
    puzzle.moveTo(3, 1);
    await puzzle.settle();
    assert.equal(puzzle.heard(3, 1), "6 across, You're up!, blank, 1 of 4, row 3, column 1, 6");
  });

  test('starts with the clue when entering a word past its first square', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('2 down', 'ARE');
    puzzle.moveTo(3, 2);
    await puzzle.settle();
    assert.equal(puzzle.heard(3, 2), "6 across, You're up!, E, 2 of 4, row 3, column 2");
  });

  test('starts with the clue when the puzzle opens', async () => {
    const puzzle = await startPuzzle();
    assert.equal(puzzle.heard(1, 1), '1 across, Sharp-tasting, blank, 1 of 4, row 1, column 1, 1');
  });

  test('ends with the printed number and does not repeat the letter', async () => {
    const puzzle = await startPuzzle();
    puzzle.fill('T');
    puzzle.moveTo(1, 2);
    puzzle.moveTo(1, 1);
    await puzzle.settle();
    assert.equal(puzzle.heard(1, 1), 'T, 1 of 4, 1');
  });

  test('has no number when none is printed, even if the answer is a digit', async () => {
    const puzzle = await startPuzzle();
    puzzle.moveTo(2, 1);
    puzzle.moveTo(2, 2);
    await puzzle.settle();
    assert.equal(puzzle.heard(2, 2), 'blank, 2 of 4');
    puzzle.fill('5');
    await puzzle.settle();
    assert.equal(puzzle.heard(2, 2), '5, 2 of 4');
  });

  test('is never an empty cell, which VoiceOver would call "blank"', async () => {
    const puzzle = await startPuzzle();
    puzzle.moveTo(2, 2);
    await puzzle.settle();
    const readable = [...puzzle.cellAt(2, 2).children]
      .filter(child => child.getAttribute('aria-hidden') !== 'true' && child.textContent);
    assert.equal(readable.length, 1);
  });

  test('is left alone when the page\'s wording is not recognized', async () => {
    const puzzle = openPuzzle({ label: ({ row, column }) => `New wording ${row} ${column}` });
    await puzzle.settle();
    assert.equal(puzzle.heard(1, 2), 'New wording 1 2, 2');
  });
});

describe('grid focus', () => {
  test('stays on the grid while aria-activedescendant follows the square', async () => {
    const puzzle = await startPuzzle();
    puzzle.moveTo(1, 3);
    await puzzle.settle();
    assert.equal(puzzle.document.activeElement, puzzle.grid);
    assert.equal(puzzle.grid.getAttribute('aria-activedescendant'), 'cell-1-3');
  });

  test('makes the grid the only tab stop', async () => {
    const puzzle = await startPuzzle();
    puzzle.moveTo(1, 3);
    await puzzle.settle();
    assert.equal(puzzle.grid.getAttribute('tabindex'), '0');
    assert.equal(puzzle.grid.querySelectorAll('[role="gridcell"][tabindex]').length, 0);
  });
});

describe('typing in place', () => {
  test('announces just the letter', async () => {
    const puzzle = await startPuzzle();
    puzzle.fill('T');
    await puzzle.settle();
    assert.equal(puzzle.announced(), 'T');
    assert.equal(puzzle.heard(1, 1), 'T, 1 of 4, 1');
  });

  test('does not force a repeat of the same letter, which the page announces too', async () => {
    const puzzle = await startPuzzle();
    puzzle.fill('T');
    await puzzle.settle();
    puzzle.moveTo(1, 2);
    await puzzle.settle();
    puzzle.fill('T');
    await puzzle.settle();
    assert.equal(puzzle.announced(), 'T');
  });
});

describe('slash key', () => {
  test('announces the word, the clue and the letters so far', async () => {
    const puzzle = await startPuzzle();
    puzzle.fill('T');
    puzzle.moveTo(1, 2);
    puzzle.press('/');
    await puzzle.settle();
    assert.equal(puzzle.announced(), '1 across, Sharp-tasting. T, blank, blank, blank');
    assert.deepEqual(puzzle.pageKeys, []);
  });

  test('speaks again on the same clue, even though the words are the same', async () => {
    const puzzle = await startPuzzle();
    const spoken = [];
    for (const column of [1, 1, 2]) {
      puzzle.moveTo(1, column);
      puzzle.press('/');
      await puzzle.settle();
      spoken.push(puzzle.announced());
    }
    const words = '1 across, Sharp-tasting. blank, blank, blank, blank';
    assert.deepEqual(spoken.map(text => text.trim()), [words, words, words]);
    // VoiceOver ignores an announcement that is identical to the one before it.
    assert.notEqual(spoken[1], spoken[0]);
    assert.notEqual(spoken[2], spoken[1]);
  });

  for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey']) {
    test(`is left to the page with ${modifier}`, async () => {
      const puzzle = await startPuzzle();
      puzzle.press('/', { [modifier]: true });
      await puzzle.settle();
      assert.equal(puzzle.announced(), '');
      assert.deepEqual(puzzle.pageKeys, ['/']);
    });
  }
});

describe('backslash key', () => {
  test('returns to the current square from elsewhere on the page', async () => {
    const puzzle = await startPuzzle();
    puzzle.moveTo(1, 3);
    puzzle.document.querySelector('button').focus();
    puzzle.press('\\');
    await puzzle.settle();
    assert.equal(puzzle.document.activeElement, puzzle.grid);
    assert.equal(puzzle.grid.getAttribute('aria-activedescendant'), 'cell-1-3');
    assert.deepEqual(puzzle.pageKeys, []);
  });

  test('returns when nothing has focus', async () => {
    const puzzle = await startPuzzle();
    puzzle.document.activeElement.blur();
    puzzle.press('\\');
    await puzzle.settle();
    assert.equal(puzzle.document.activeElement, puzzle.grid);
  });

  // Moving the VoiceOver cursor to a clue leaves focus on the grid, and focusing it again would do nothing.
  test('leaves the grid and comes back when the grid already has focus', async () => {
    const puzzle = await startPuzzle();
    puzzle.press('\\');
    assert.notEqual(puzzle.document.activeElement, puzzle.grid);
    await puzzle.settle();
    assert.equal(puzzle.document.activeElement, puzzle.grid);
    assert.deepEqual(puzzle.pageKeys, []);
  });

  test('can still be typed in the Rebus field', async () => {
    const puzzle = await startPuzzle();
    puzzle.press('Escape');
    await puzzle.settle();
    puzzle.press('\\');
    await puzzle.settle();
    assert.equal(puzzle.document.activeElement.id, 'rebus-input');
    assert.deepEqual(puzzle.pageKeys, ['\\']);
  });

  test('does not leave an open dialog, such as the pause screen', async () => {
    const puzzle = await startPuzzle();
    const dialog = puzzle.document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.tabIndex = -1;
    puzzle.document.body.append(dialog);
    dialog.focus();
    puzzle.press('\\');
    await puzzle.settle();
    assert.equal(puzzle.document.activeElement, dialog);
  });
});

describe('keys the page already has', () => {
  for (const [key, modifiers, does] of [
    ['Home', {}, 'goes to the first square of the word'],
    ['End', {}, 'goes to the last square of the word'],
    ['Escape', { shiftKey: true }, 'pauses the puzzle'],
  ]) {
    test(`${modifiers.shiftKey ? 'Shift+' : ''}${key} is left to the page, where it ${does}`, async () => {
      const puzzle = await startPuzzle();
      puzzle.press(key, modifiers);
      await puzzle.settle();
      assert.deepEqual(puzzle.pageKeys, [key]);
      assert.equal(puzzle.document.getElementById('rebus-input'), null);
    });
  }
});

describe('Escape and Rebus', () => {
  test('Escape on the grid opens Rebus and focuses its field', async () => {
    const puzzle = await startPuzzle();
    puzzle.press('Escape');
    await puzzle.settle();
    assert.equal(puzzle.document.activeElement.id, 'rebus-input');
    assert.deepEqual(puzzle.pageKeys, []);
  });

  for (const key of ['Escape', 'Enter']) {
    test(`${key} in the Rebus field closes it and returns to the grid`, async () => {
      const puzzle = await startPuzzle();
      puzzle.press('Escape');
      await puzzle.settle();
      puzzle.press(key);
      await puzzle.settle();
      assert.equal(puzzle.document.getElementById('rebus-input'), null);
      assert.equal(puzzle.document.activeElement, puzzle.grid);
    });
  }

  test('a locked Rebus field is read aloud and closed', async () => {
    const puzzle = await startPuzzle({ lockedRebus: 'TAR' });
    puzzle.press('Escape');
    await puzzle.settle();
    assert.equal(puzzle.announced(), 'TAR, puzzle is locked');
    assert.equal(puzzle.document.getElementById('rebus-input'), null);
  });

  test('says so when the puzzle has no Rebus button', async () => {
    const puzzle = await startPuzzle({ rebusButton: false });
    puzzle.press('Escape');
    await puzzle.settle();
    assert.equal(puzzle.announced(), 'No Rebus button on this puzzle');
  });
});

test('the userscript header and the extension manifest agree', () => {
  const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
  const manifest = JSON.parse(read('manifest.json'));
  const header = field =>
    [...read('nyt-crossword-accessibility.user.js').matchAll(new RegExp(`^// @${field} +(.+)$`, 'gm'))]
      .map(match => match[1]);

  assert.deepEqual(header('name'), [manifest.name]);
  assert.deepEqual(header('version'), [manifest.version]);
  assert.deepEqual(header('description'), [manifest.description]);
  assert.deepEqual(header('match'), manifest.content_scripts[0].matches);
});
