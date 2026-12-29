import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { startPuzzle } from './puzzle.mjs';

/** Press the key and return what is announced. */
const timeSpoken = async puzzle => {
  puzzle.press('@', { shiftKey: true });
  await puzzle.settle();
  return puzzle.announced();
};

describe('Shift+2', () => {
  test('reads the time on the timer in words', async () => {
    const puzzle = await startPuzzle();
    for (const [shown, spoken] of [
      ['0:00', '0 seconds'],
      ['0:07', '7 seconds'],
      ['1:01', '1 minute, 1 second'],
      ['10:00', '10 minutes'],
      ['12:34', '12 minutes, 34 seconds'],
      ['1:02:05', '1 hour, 2 minutes, 5 seconds'],
      ['2:00:30', '2 hours, 30 seconds'],
    ]) {
      puzzle.setTime(shown);
      assert.equal(await timeSpoken(puzzle), spoken);
    }
    assert.deepEqual(puzzle.pageKeys, []);
  });

  test('does not press the timer, which would pause the puzzle, or leave the grid', async () => {
    const puzzle = await startPuzzle();
    let presses = 0;
    puzzle.document.querySelector('.xwd__timer--button button').addEventListener('click', () => { presses++; });
    await timeSpoken(puzzle);
    assert.equal(presses, 0);
    assert.equal(puzzle.document.activeElement, puzzle.grid);
  });

  test('speaks again when the time is still the same, such as on a solved puzzle', async () => {
    const puzzle = await startPuzzle();
    puzzle.setTime('12:34');
    const first = await timeSpoken(puzzle);
    const second = await timeSpoken(puzzle);
    assert.equal(second.trim(), first);
    // VoiceOver ignores an announcement that is identical to the one before it.
    assert.notEqual(second, first);
  });

  test('says so when the timer is turned off in the puzzle settings', async () => {
    const puzzle = await startPuzzle({ timer: false });
    assert.equal(await timeSpoken(puzzle), 'The timer is not showing');
  });

  for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
    test(`is left to the page with ${modifier}`, async () => {
      const puzzle = await startPuzzle();
      puzzle.press('@', { shiftKey: true, [modifier]: true });
      await puzzle.settle();
      assert.equal(puzzle.announced(), '');
      assert.deepEqual(puzzle.pageKeys, ['@']);
    });
  }

  test('does not take 2 without Shift, which can be part of an answer', async () => {
    const puzzle = await startPuzzle();
    assert.equal(puzzle.press('2'), true);
    assert.deepEqual(puzzle.pageKeys, ['2']);
  });

  test('can still be typed in the Rebus field', async () => {
    const puzzle = await startPuzzle();
    puzzle.press('Escape');
    await puzzle.settle();
    assert.equal(puzzle.press('@', { shiftKey: true }), true);
    await puzzle.settle();
    assert.equal(puzzle.announced(), '');
  });
});
