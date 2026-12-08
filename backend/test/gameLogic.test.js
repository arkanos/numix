const test = require('node:test');
const assert = require('node:assert/strict');
const {
    validateSettings,
    normalizeRoomId,
    normalizePlayerName,
    MAX_PLAYER_NAME_LENGTH,
    formatAttemptsLeft,
    isValidDigitString,
    generateRandomSecret,
    scoreGuess,
    isWinningResult,
    hasAttemptsRemaining,
} = require('../gameLogic');

test('validateSettings clamps digits and turn time', () => {
    assert.deepEqual(validateSettings({ digits: 1, turnTime: 3 }), {
        digits: 2,
        maxAttempts: 10,
        turnTime: 10,
        difficulty: 'medium',
    });
    assert.deepEqual(validateSettings({ digits: 99, maxAttempts: 5, turnTime: 999 }), {
        digits: 8,
        maxAttempts: 5,
        turnTime: 120,
        difficulty: 'medium',
    });
    assert.equal(validateSettings({ difficulty: 'easy' }).difficulty, 'easy');
    assert.equal(validateSettings({ difficulty: 'invalid' }).difficulty, 'medium');
});

test('normalizeRoomId uppercases and trims', () => {
    assert.equal(normalizeRoomId('  abcd12  '), 'ABCD12');
    assert.equal(normalizeRoomId(null), '');
});

test('normalizePlayerName trims and limits length', () => {
    const longName = 'a'.repeat(MAX_PLAYER_NAME_LENGTH + 5);
    assert.equal(normalizePlayerName(`  ${longName}  `).length, MAX_PLAYER_NAME_LENGTH);
    assert.equal(normalizePlayerName('  Pat  '), 'Pat');
});

test('formatAttemptsLeft supports unlimited attempts', () => {
    assert.equal(formatAttemptsLeft({ maxAttempts: 0 }, 99), '∞');
    assert.equal(formatAttemptsLeft({ maxAttempts: 10 }, 3), 7);
    assert.equal(formatAttemptsLeft({ maxAttempts: 10 }, 12), 0);
});

test('isValidDigitString validates exact length numeric strings', () => {
    assert.equal(isValidDigitString('1234', 4), true);
    assert.equal(isValidDigitString('12a4', 4), false);
    assert.equal(isValidDigitString('123', 4), false);
});

test('generateRandomSecret returns numeric string of requested length', () => {
    assert.match(generateRandomSecret(4), /^\d{4}$/);
    assert.match(generateRandomSecret(6), /^\d{6}$/);
});

test('scoreGuess marks digit positions', () => {
    assert.deepEqual(scoreGuess('1234', '1234'), ['green', 'green', 'green', 'green']);
    assert.deepEqual(scoreGuess('0000', '1234'), ['gray', 'gray', 'gray', 'gray']);
    assert.deepEqual(scoreGuess('1034', '1234'), ['green', 'gray', 'green', 'green']);
});

test('scoreGuess easy mode marks present digits in wrong position', () => {
    assert.deepEqual(scoreGuess('2134', '1234', 'easy'), ['orange', 'orange', 'green', 'green']);
    assert.deepEqual(scoreGuess('2211', '1212', 'easy'), ['orange', 'green', 'green', 'orange']);
});

test('isWinningResult detects full match', () => {
    assert.equal(isWinningResult(['green', 'green']), true);
    assert.equal(isWinningResult(['green', 'gray']), false);
});

test('hasAttemptsRemaining respects maxAttempts', () => {
    const settings = { maxAttempts: 3 };
    assert.equal(hasAttemptsRemaining(settings, 2), true);
    assert.equal(hasAttemptsRemaining(settings, 3), false);
    assert.equal(hasAttemptsRemaining({ maxAttempts: 0 }, 100), true);
});

test('validateSettings treats negative maxAttempts as zero unlimited', () => {
    assert.equal(validateSettings({ maxAttempts: -1 }).maxAttempts, 0);
});