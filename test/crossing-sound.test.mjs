import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { startPuzzle, WITH_BLACK_SQUARES } from './puzzle.mjs';

const toggle = async puzzle => {
  puzzle.press('!', { shiftKey: true });
  await puzzle.settle();
  return puzzle.announced().trim();
};

/** Do something and return how many crossing sounds it made. Turning the sound on plays it once. */
const soundsDuring = async (puzzle, action) => {
  await puzzle.settle();
  assert.equal(await toggle(puzzle), 'Crossing sound on');
  const notesInOne = puzzle.notes();
  assert.ok(notesInOne > 0, 'the sound plays when it is turned on');
  await action();
  await puzzle.settle();
  return puzzle.notes() / notesInOne - 1;
};

/** Fill everything but the first square of 1 down, so typing in it fills the crossing. */
const almostFilled = async options => {
  const puzzle = await startPuzzle(options);
  puzzle.fillWord('5 across', 'OREO');
  puzzle.fillWord('6 across', 'NEXT');
  await puzzle.settle();
  return puzzle;
};

describe('Shift+1', () => {
  test('starts off, so there is no sound until it is pressed', async () => {
    const puzzle = await almostFilled();
    puzzle.type('T');
    await puzzle.settle();
    puzzle.moveTo(1, 1);
    await puzzle.settle();
    assert.equal(puzzle.notes(), 0);
  });

  test('turns the sound on, says so and plays it once', async () => {
    const puzzle = await startPuzzle();
    assert.equal(await toggle(puzzle), 'Crossing sound on');
    assert.ok(puzzle.notes() > 0);
    assert.deepEqual(puzzle.pageKeys, []);
  });

  test('turns the sound off again, says so and stays silent', async () => {
    const puzzle = await almostFilled();
    await toggle(puzzle);
    const before = puzzle.notes();
    assert.equal(await toggle(puzzle), 'Crossing sound off');
    puzzle.type('T');
    await puzzle.settle();
    assert.equal(puzzle.notes(), before);
  });

  test('is remembered in the next puzzle', async () => {
    const first = await startPuzzle();
    await toggle(first);
    const second = await almostFilled({ saved: first.saved() });
    second.type('T');
    await second.settle();
    assert.ok(second.notes() > 0, 'still on');

    await toggle(second);
    const third = await almostFilled({ saved: second.saved() });
    third.type('T');
    await third.settle();
    assert.equal(third.notes(), 0, 'still off');
  });

  test('works even if the browser blocks sites from saving anything', async () => {
    const puzzle = await almostFilled({ storage: false });
    assert.equal(await soundsDuring(puzzle, () => puzzle.type('T')), 1);
    assert.equal(await toggle(puzzle), 'Crossing sound off');
  });

  for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
    test(`is left to the page with ${modifier}`, async () => {
      const puzzle = await startPuzzle();
      puzzle.press('!', { shiftKey: true, [modifier]: true });
      await puzzle.settle();
      assert.equal(puzzle.announced(), '');
      assert.deepEqual(puzzle.pageKeys, ['!']);
    });
  }

  test('does not take 1 without Shift, which can be part of an answer', async () => {
    const puzzle = await startPuzzle();
    assert.equal(puzzle.press('1'), true);
    assert.deepEqual(puzzle.pageKeys, ['1']);
  });

  test('can still be typed in the Rebus field', async () => {
    const puzzle = await startPuzzle();
    puzzle.press('Escape');
    await puzzle.settle();
    assert.equal(puzzle.press('!', { shiftKey: true }), true);
    await puzzle.settle();
    assert.equal(puzzle.announced(), '');
  });
});

describe('the crossing sound while typing', () => {
  test('plays when a letter fills the crossing', async () => {
    const puzzle = await almostFilled();
    assert.equal(await soundsDuring(puzzle, () => puzzle.type('T')), 1);
  });

  test('plays once for each crossing filled along the word', async () => {
    const puzzle = await almostFilled();
    const sounds = await soundsDuring(puzzle, async () => {
      for (const letter of 'TART') {
        puzzle.type(letter);
        await puzzle.settle();
      }
    });
    assert.equal(sounds, 4);
  });

  test('is silent when the crossing still has a blank', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('5 across', 'OREO');
    assert.equal(await soundsDuring(puzzle, () => puzzle.type('T')), 0);
  });

  test('listens for the across word while solving down', async () => {
    const puzzle = await startPuzzle();
    for (const [name, letters] of [['2 down', 'ARE'], ['3 down', 'REX'], ['4 down', 'TOT']]) {
      puzzle.fillWord(name, letters);
    }
    puzzle.switchDirection();
    assert.equal(await soundsDuring(puzzle, () => puzzle.type('T')), 1);
  });

  test('plays when a Rebus answer fills the crossing', async () => {
    const puzzle = await almostFilled();
    const sounds = await soundsDuring(puzzle, async () => {
      puzzle.press('Escape');
      await puzzle.settle();
      puzzle.document.getElementById('rebus-input').value = 'tar';
      puzzle.press('Enter');
    });
    assert.equal(sounds, 1);
  });

  test('plays when a letter is changed in a crossing that was already full', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('1 down', 'TON');
    assert.equal(await soundsDuring(puzzle, () => puzzle.type('S')), 1);
  });

  test('plays only once if the next square also has a full crossing', async () => {
    const puzzle = await almostFilled();
    puzzle.fillWord('2 down', 'ARE');
    assert.equal(await soundsDuring(puzzle, () => puzzle.type('T')), 1);
  });

  test('is silent when a letter is erased', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('1 down', 'TON');
    assert.equal(await soundsDuring(puzzle, () => puzzle.erase()), 0);
  });

  test('is silent when no word crosses the square', async () => {
    const puzzle = await startPuzzle({ puzzle: WITH_BLACK_SQUARES });
    assert.equal(await soundsDuring(puzzle, () => puzzle.type('S')), 0);
  });

  test('is silent when the page fills in squares by itself, such as saved progress', async () => {
    const puzzle = await startPuzzle();
    assert.equal(await soundsDuring(puzzle, () => puzzle.fillWord('1 down', 'TON')), 0);
  });
});

describe('the crossing sound while moving', () => {
  test('plays on each square whose crossing is full, and only there', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('1 across', 'TART');
    puzzle.fillWord('2 down', 'ARE');
    puzzle.fillWord('4 down', 'TOT');
    await puzzle.settle();
    await toggle(puzzle);
    const notesInOne = puzzle.notes();
    const heard = [];
    for (const column of [2, 3, 4]) {
      const before = puzzle.notes();
      puzzle.moveTo(1, column);
      await puzzle.settle();
      heard.push((puzzle.notes() - before) / notesInOne);
    }
    assert.deepEqual(heard, [1, 0, 1]);
  });

  test('goes by the new direction when a move also changes direction', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('2 down', 'ARE');
    const sounds = await soundsDuring(puzzle, () => {
      puzzle.switchDirection();
      puzzle.moveTo(1, 2);
    });
    assert.equal(sounds, 0, '1 across now crosses this square, and it has blanks');
  });

  test('is silent when switching direction without moving', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('1 across', 'TART');
    assert.equal(await soundsDuring(puzzle, () => puzzle.switchDirection()), 0);
  });

  test('is silent when coming back to the same square', async () => {
    const puzzle = await startPuzzle();
    puzzle.fillWord('1 down', 'TON');
    assert.equal(await soundsDuring(puzzle, () => puzzle.press('\\')), 0);
  });
});
