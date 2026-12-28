import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { startPuzzle, WITH_BLACK_SQUARES } from './puzzle.mjs';

/** Press the key and return what is announced. */
const filledCrossings = async puzzle => {
  await puzzle.settle();
  puzzle.press('"', { shiftKey: true });
  await puzzle.settle();
  return puzzle.announced();
};

describe('Shift+Apostrophe', () => {
  test('counts the filled crossings of the word, then reads each one in order', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('3 down', 'REX');
    puzzle.fillWord('1 down', 'TON');
    assert.equal(
      await filledCrossings(puzzle),
      '2 filled crossings. 1 down, 2,000 pounds, T, O, N. 3 down, Tyrannosaurus follower, R, E, X',
    );
    assert.deepEqual(puzzle.pageKeys, []);
  });

  test('leaves out crossings that still have blanks', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('1 across', 'TART');
    puzzle.fillWord('5 across', 'OREO');
    puzzle.fillWord('4 down', 'TOT');
    assert.equal(await filledCrossings(puzzle), '1 filled crossing. 4 down, Wee one, T, O, T');
  });

  test('says so when there are none', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('1 across', 'TART');
    assert.equal(await filledCrossings(puzzle), 'No filled crossings');
  });

  test('checks the whole word from any square in it', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('1 down', 'TON');
    puzzle.moveTo(2, 4);
    assert.equal(await filledCrossings(puzzle), '1 filled crossing. 1 down, 2,000 pounds, T, O, N');
  });

  test('checks across words while solving down', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('6 across', 'NEXT');
    puzzle.switchDirection();
    assert.equal(await filledCrossings(puzzle), "1 filled crossing. 6 across, You're up!, N, E, X, T");
  });

  test('stops at black squares and skips squares that no word crosses', async () => {
    const puzzle = await startPuzzle({ puzzle: WITH_BLACK_SQUARES });
    puzzle.fillWord('1 across', 'STOP');
    puzzle.fillWord('4 down', 'PA');
    assert.equal(await filledCrossings(puzzle), "1 filled crossing. 4 down, Ma's mate, P, A");
  });

  test('speaks again when pressed again', async () => {
    const puzzle = await startPuzzle();
    const first = await filledCrossings(puzzle);
    const second = await filledCrossings(puzzle);
    assert.equal(second.trim(), first);
    // VoiceOver ignores an announcement that is identical to the one before it.
    assert.notEqual(second, first);
  });

  for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
    test(`is left to the page with ${modifier}`, async () => {
      const puzzle = await startPuzzle();
      puzzle.press('"', { shiftKey: true, [modifier]: true });
      await puzzle.settle();
      assert.equal(puzzle.announced(), '');
      assert.deepEqual(puzzle.pageKeys, ['"']);
    });
  }

  test('can still be typed in the Rebus field', async () => {
    const puzzle = await startPuzzle();
    puzzle.press('Escape');
    await puzzle.settle();
    assert.equal(puzzle.press('"', { shiftKey: true }), true);
    assert.deepEqual(puzzle.pageKeys, ['"']);
  });
});
