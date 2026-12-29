import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { startPuzzle, WITH_BLACK_SQUARES } from './puzzle.mjs';

/** Press the key on a square and return what is announced. */
const crossingAt = async (puzzle, row, column) => {
  puzzle.moveTo(row, column);
  await puzzle.settle();
  puzzle.press("'");
  await puzzle.settle();
  return puzzle.announced();
};

describe('apostrophe key', () => {
  test('announces the crossing word, how much is blank, its clue, your place in it and its letters', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('1 across', 'TART');
    await puzzle.settle();
    assert.equal(await crossingAt(puzzle, 1, 1), '1 down, 2 blanks, 2,000 pounds, 1 of 3, T, blank, blank');
    assert.deepEqual(puzzle.pageKeys, []);
  });

  test('says "1 blank" when there is only one', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('1 across', 'TART');
    puzzle.fillWord('5 across', 'OREO');
    await puzzle.settle();
    assert.equal(await crossingAt(puzzle, 1, 3), '3 down, 1 blank, Tyrannosaurus follower, 1 of 3, R, E, blank');
  });

  test('says "filled" when nothing is blank', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('1 down', 'TON');
    await puzzle.settle();
    assert.equal(await crossingAt(puzzle, 1, 1), '1 down, filled, 2,000 pounds, 1 of 3, T, O, N');
  });

  test('gives the whole crossing word from a square in the middle of it', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('4 down', 'TOT');
    await puzzle.settle();
    assert.equal(await crossingAt(puzzle, 2, 4), '4 down, filled, Wee one, 2 of 3, T, O, T');
  });

  test('gives the across word while solving down', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('2 down', 'ARE');
    puzzle.switchDirection();
    await puzzle.settle();
    assert.equal(
      await crossingAt(puzzle, 2, 2),
      "5 across, 3 blanks, Cookie that's often twisted, then dunked, 2 of 4, blank, R, blank, blank",
    );
  });

  test('reads every letter of a Rebus square', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('1 down', ['TAR', 'O', 'N']);
    await puzzle.settle();
    assert.equal(await crossingAt(puzzle, 3, 1), '1 down, filled, 2,000 pounds, 3 of 3, TAR, O, N');
  });

  test('stops at black squares', async () => {
    const puzzle = await startPuzzle({ puzzle: WITH_BLACK_SQUARES });
    puzzle.fillWord('4 down', 'PA');
    await puzzle.settle();
    assert.equal(await crossingAt(puzzle, 1, 4), "4 down, filled, Ma's mate, 1 of 2, P, A");

    puzzle.switchDirection();
    await puzzle.settle();
    assert.equal(await crossingAt(puzzle, 2, 3), '5 across, 2 blanks, Long time, 2 of 3, blank, blank, A');
  });

  test('says so when no word crosses the square', async () => {
    const puzzle = await startPuzzle({ puzzle: WITH_BLACK_SQUARES });
    assert.equal(await crossingAt(puzzle, 3, 1), 'No crossing word');
  });

  test('does not move, switch direction or change what the square says', async () => {
    const puzzle = await startPuzzle();
    puzzle.moveTo(1, 2);
    await puzzle.settle();
    const before = puzzle.heard(1, 2);
    puzzle.press("'");
    await puzzle.settle();
    assert.equal(puzzle.document.activeElement, puzzle.grid);
    assert.equal(puzzle.grid.getAttribute('aria-activedescendant'), 'cell-1-2');
    assert.equal(puzzle.heard(1, 2), before);
  });

  test('speaks again when pressed again', async () => {
    const puzzle = await startPuzzle();
    const first = await crossingAt(puzzle, 1, 1);
    const second = await crossingAt(puzzle, 1, 1);
    assert.equal(second.trim(), first);
    // VoiceOver ignores an announcement that is identical to the one before it.
    assert.notEqual(second, first);
  });

  test('leaves out the clue if the page has no clue lists', async () => {
    const puzzle = await startPuzzle({ clueLists: false });
    assert.equal(await crossingAt(puzzle, 1, 1), '1 down, 3 blanks, 1 of 3, blank, blank, blank');
  });

  for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
    test(`is left to the page with ${modifier}`, async () => {
      const puzzle = await startPuzzle();
      puzzle.press("'", { [modifier]: true });
      await puzzle.settle();
      assert.equal(puzzle.announced(), '');
      assert.deepEqual(puzzle.pageKeys, ["'"]);
    });
  }

  test('can still be typed in the Rebus field', async () => {
    const puzzle = await startPuzzle();
    puzzle.press('Escape');
    await puzzle.settle();
    assert.equal(puzzle.press("'"), true);
    assert.deepEqual(puzzle.pageKeys, ["'"]);
  });
});
