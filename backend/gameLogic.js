const MAX_PLAYERS_PER_ROOM = 2;
const MAX_PLAYER_NAME_LENGTH = 20;

function normalizePlayerName(name) {
    return String(name ?? '').trim().slice(0, MAX_PLAYER_NAME_LENGTH);
}
const DIFFICULTIES = ['easy', 'medium', 'hard'];

function normalizeRoomId(roomId) {
    return String(roomId ?? '').trim().toUpperCase();
}

function normalizeDifficulty(value) {
    const difficulty = String(value ?? 'medium').toLowerCase();
    return DIFFICULTIES.includes(difficulty) ? difficulty : 'medium';
}

function validateSettings(settings = {}) {
    const digits = Number(settings.digits);
    const maxAttempts = Number(settings.maxAttempts);
    const turnTime = Number(settings.turnTime);

    return {
        digits: Number.isFinite(digits) ? Math.min(8, Math.max(2, digits)) : 4,
        maxAttempts: Number.isFinite(maxAttempts) ? Math.max(0, maxAttempts) : 10,
        turnTime: Number.isFinite(turnTime) ? Math.min(120, Math.max(10, turnTime)) : 30,
        difficulty: normalizeDifficulty(settings.difficulty),
    };
}

function isUnlimitedAttempts(maxAttempts) {
    return maxAttempts === 0;
}

function formatAttemptsLeft(settings, usedAttempts) {
    if (isUnlimitedAttempts(settings.maxAttempts)) return '∞';
    return Math.max(0, settings.maxAttempts - usedAttempts);
}

function isValidDigitString(value, digits) {
    const normalized = String(value ?? '').trim();
    return new RegExp(`^\\d{${digits}}$`).test(normalized);
}

function generateRandomSecret(digits) {
    const length = Math.min(8, Math.max(2, Number(digits) || 4));
    let secret = '';
    for (let i = 0; i < length; i += 1) {
        secret += String(Math.floor(Math.random() * 10));
    }
    return secret;
}

function scoreGuessMedium(guess, secret) {
    const normalizedGuess = String(guess ?? '').trim();
    return normalizedGuess.split('').map((digit, i) => (digit === secret[i] ? 'green' : 'gray'));
}

function scoreGuessEasy(guess, secret) {
    const guessDigits = String(guess ?? '').trim().split('');
    const secretDigits = String(secret ?? '').trim().split('');
    const result = new Array(guessDigits.length).fill('gray');
    const secretPool = {};

    for (let i = 0; i < guessDigits.length; i += 1) {
        if (guessDigits[i] === secretDigits[i]) {
            result[i] = 'green';
        } else {
            const digit = secretDigits[i];
            secretPool[digit] = (secretPool[digit] ?? 0) + 1;
        }
    }

    for (let i = 0; i < guessDigits.length; i += 1) {
        if (result[i] === 'green') continue;
        const digit = guessDigits[i];
        if (secretPool[digit] > 0) {
            result[i] = 'orange';
            secretPool[digit] -= 1;
        }
    }

    return result;
}

function scoreGuess(guess, secret, difficulty = 'medium') {
    const mode = normalizeDifficulty(difficulty);
    if (mode === 'easy') return scoreGuessEasy(guess, secret);
    return scoreGuessMedium(guess, secret);
}

function maskGuessForHard(guess, result) {
    return String(guess)
        .split('')
        .map((digit, i) => (result[i] === 'green' ? digit : '*'))
        .join('');
}

function buildLastGuessPayload(guess, result, difficulty) {
    const mode = normalizeDifficulty(difficulty);
    const payload = { guess: String(guess), result };
    if (mode === 'hard') {
        payload.guess = maskGuessForHard(payload.guess, result);
    }
    return payload;
}

function isWinningResult(result) {
    return result.length > 0 && result.every((tone) => tone === 'green');
}

function hasAttemptsRemaining(settings, usedAttempts) {
    if (isUnlimitedAttempts(settings.maxAttempts)) return true;
    return usedAttempts < settings.maxAttempts;
}

module.exports = {
    MAX_PLAYERS_PER_ROOM,
    MAX_PLAYER_NAME_LENGTH,
    normalizePlayerName,
    DIFFICULTIES,
    normalizeRoomId,
    normalizeDifficulty,
    validateSettings,
    isUnlimitedAttempts,
    formatAttemptsLeft,
    isValidDigitString,
    generateRandomSecret,
    scoreGuess,
    scoreGuessEasy,
    scoreGuessMedium,
    maskGuessForHard,
    buildLastGuessPayload,
    isWinningResult,
    hasAttemptsRemaining,
};