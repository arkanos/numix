const MAX_PLAYERS_PER_ROOM = 2;

function normalizeRoomId(roomId) {
    return String(roomId ?? '').trim().toUpperCase();
}

function validateSettings(settings = {}) {
    const digits = Number(settings.digits);
    const maxAttempts = Number(settings.maxAttempts);
    const turnTime = Number(settings.turnTime);

    return {
        digits: Number.isFinite(digits) ? Math.min(8, Math.max(2, digits)) : 4,
        maxAttempts: Number.isFinite(maxAttempts) ? Math.max(0, maxAttempts) : 10,
        turnTime: Number.isFinite(turnTime) ? Math.min(120, Math.max(10, turnTime)) : 30,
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

function scoreGuess(guess, secret) {
    const normalizedGuess = String(guess ?? '').trim();
    return normalizedGuess.split('').map((digit, i) => (digit === secret[i] ? 'green' : 'gray'));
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
    normalizeRoomId,
    validateSettings,
    isUnlimitedAttempts,
    formatAttemptsLeft,
    isValidDigitString,
    scoreGuess,
    isWinningResult,
    hasAttemptsRemaining,
};