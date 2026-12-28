import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { startPuzzle, WITH_ITALICS } from './puzzle.mjs';

const isTextField = element => element.matches('input:not([type]), input[type="text"], textarea');

/** Press the key and return the field it opens. */
const openClue = async puzzle => {
  puzzle.press('?', { shiftKey: true });
  await puzzle.settle();
  const field = puzzle.document.activeElement;
  assert.ok(isTextField(field), 'focus is in a text field');
  return field;
};

const textFields = puzzle => [...puzzle.document.querySelectorAll('input, textarea')];

describe('Shift+Slash', () => {
  test('opens a text field with just the clue in it, named after the word', async () => {
    const puzzle = await startPuzzle();
    puzzle.moveTo(2, 3);
    await puzzle.settle();
    const field = await openClue(puzzle);
    assert.equal(field.value, "Cookie that's often twisted, then dunked");
    assert.equal(field.getAttribute('aria-label'), '5 across');
    assert.deepEqual(puzzle.pageKeys, []);
  });

  test('opens the clue for the current direction', async () => {
    const puzzle = await startPuzzle();
    puzzle.switchDirection();
    await puzzle.settle();
    const field = await openClue(puzzle);
    assert.equal(field.value, '2,000 pounds');
    assert.equal(field.getAttribute('aria-label'), '1 down');
  });

  test('leaves out the constructor\'s note', async () => {
    const puzzle = await startPuzzle({ note: 'This puzzle has a theme, or does it?' });
    assert.equal((await openClue(puzzle)).value, 'Sharp-tasting');
  });

  test('leaves out the HTML of a clue with italics', async () => {
    const puzzle = await startPuzzle({ puzzle: WITH_ITALICS });
    assert.equal((await openClue(puzzle)).value, 'Like Granny Smith apples & lemons');
  });

  test('starts at the beginning of the clue with nothing selected', async () => {
    const field = await openClue(await startPuzzle());
    assert.deepEqual([field.selectionStart, field.selectionEnd], [0, 0]);
  });

  test('works again after closing, with the clue of the new word', async () => {
    const puzzle = await startPuzzle();
    await openClue(puzzle);
    puzzle.press('Escape');
    await puzzle.settle();
    puzzle.moveTo(3, 1);
    await puzzle.settle();
    assert.equal((await openClue(puzzle)).value, "You're up!");
    assert.equal(textFields(puzzle).length, 1);
  });

  for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
    test(`is left to the page with ${modifier}`, async () => {
      const puzzle = await startPuzzle();
      puzzle.press('?', { shiftKey: true, [modifier]: true });
      await puzzle.settle();
      assert.equal(puzzle.document.activeElement, puzzle.grid);
      assert.deepEqual(puzzle.pageKeys, ['?']);
    });
  }

  test('can still be typed in the Rebus field', async () => {
    const puzzle = await startPuzzle();
    puzzle.press('Escape');
    await puzzle.settle();
    assert.equal(puzzle.press('?', { shiftKey: true }), true);
    await puzzle.settle();
    assert.equal(puzzle.document.activeElement.id, 'rebus-input');
    assert.deepEqual(puzzle.pageKeys, ['?']);
  });
});

describe('the clue field', () => {
  // The arrows, Home and End read by letter and word. The page would otherwise use them to move in the grid.
  for (const [key, modifiers] of [
    ['ArrowRight', {}],
    ['ArrowRight', { altKey: true }],
    ['ArrowLeft', { shiftKey: true }],
    ['ArrowUp', {}],
    ['Home', {}],
    ['End', {}],
    ['a', { metaKey: true }],
    ['c', { metaKey: true }],
  ]) {
    test(`leaves ${[...Object.keys(modifiers), key].join(' ')} to the browser`, async () => {
      const puzzle = await startPuzzle();
      await openClue(puzzle);
      assert.equal(puzzle.press(key, modifiers), true);
    });
  }

  test('cannot be changed by typing', async () => {
    const field = await openClue(await startPuzzle());
    assert.equal(field.readOnly, true);
    assert.equal(field.disabled, false);
  });

  test('does not run the script\'s other keys', async () => {
    const puzzle = await startPuzzle();
    const field = await openClue(puzzle);
    for (const [key, modifiers] of [['/', {}], ['\\', {}], ['?', { shiftKey: true }]]) {
      puzzle.press(key, modifiers);
      await puzzle.settle();
      assert.equal(puzzle.document.activeElement, field);
      assert.equal(puzzle.announced(), '');
    }
  });

  test('closes with Escape and goes back to the same square', async () => {
    const puzzle = await startPuzzle();
    puzzle.moveTo(2, 3);
    await puzzle.settle();
    await openClue(puzzle);
    puzzle.press('Escape');
    await puzzle.settle();
    assert.equal(textFields(puzzle).length, 0);
    assert.equal(puzzle.document.activeElement, puzzle.grid);
    assert.equal(puzzle.grid.getAttribute('aria-activedescendant'), 'cell-2-3');
    assert.deepEqual(puzzle.pageKeys, []);
  });

  test('is gone after leaving it some other way and going back to the grid', async () => {
    const puzzle = await startPuzzle();
    await openClue(puzzle);
    puzzle.document.querySelector('button').focus();
    puzzle.press('\\');
    await puzzle.settle();
    assert.equal(puzzle.document.activeElement, puzzle.grid);
    assert.equal(textFields(puzzle).length, 0);
  });
});
