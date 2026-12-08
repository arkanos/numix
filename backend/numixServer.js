const WebSocket = require('ws');
const {
    MAX_PLAYERS_PER_ROOM,
    normalizePlayerName,
    normalizeRoomId,
    validateSettings,
    formatAttemptsLeft,
    isValidDigitString,
    generateRandomSecret,
    scoreGuess,
    buildLastGuessPayload,
    isWinningResult,
    hasAttemptsRemaining,
} = require('./gameLogic');

const ROOM_ID_LENGTH = 6;
const ROOM_PASSWORD_LENGTH = 8;

function generateToken(length, charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789') {
    let result = '';
    for (let i = 0; i < length; i += 1) {
        result += charset.charAt(Math.floor(Math.random() * charset.length));
    }
    return result;
}

function parseMessage(raw) {
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function createNumixServer(options = {}) {
    const rooms = new Map();
    const wss = new WebSocket.Server({ port: options.port ?? 0 });

    function send(ws, payload) {
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(payload));
        }
    }

    function sendError(ws, code, params = {}) {
        send(ws, { type: 'error', code, params });
    }

    function stopSetupTimer(room) {
        if (room.setupIntervalId) {
            clearInterval(room.setupIntervalId);
            room.setupIntervalId = null;
        }
    }

    function stopTurnTimer(room) {
        if (room.turnIntervalId) {
            clearInterval(room.turnIntervalId);
            room.turnIntervalId = null;
        }
    }

    function turnTimingPayload(room) {
        const remaining = Math.max(0, Math.ceil((room.turnEndsAt - Date.now()) / 1000));
        return {
            turnEndsAt: room.turnEndsAt,
            turnSecondsRemaining: remaining,
        };
    }

    function broadcastTurnTick(room) {
        const remaining = Math.max(0, Math.ceil((room.turnEndsAt - Date.now()) / 1000));
        room.players.forEach((player, index) => {
            send(player, {
                type: 'turnTick',
                secondsRemaining: remaining,
                turnEndsAt: room.turnEndsAt,
                isMyTurn: index === room.currentTurn,
            });
        });
        return remaining;
    }

    function startTurnTimer(room) {
        stopTurnTimer(room);
        room.turnEndsAt = Date.now() + room.settings.turnTime * 1000;
        broadcastTurnTick(room);
        room.turnIntervalId = setInterval(() => {
            if (room.state !== 'playing') {
                stopTurnTimer(room);
                return;
            }
            const remaining = broadcastTurnTick(room);
            if (remaining <= 0) {
                stopTurnTimer(room);
                expireTurn(room);
            }
        }, 1000);
    }

    function expireTurn(room) {
        if (room.state !== 'playing') return;
        const playerIndex = room.currentTurn;
        const guess = generateRandomSecret(room.settings.digits);
        processGuess(room, playerIndex, guess);
    }

    function resetRoomToWaiting(room) {
        stopSetupTimer(room);
        stopTurnTimer(room);
        room.state = 'waiting';
        room.ready = new Set();
        room.secrets = {};
        room.guesses = { p1: [], p2: [] };
        room.attempts = { p1: 0, p2: 0 };
        room.currentTurn = null;
    }

    function broadcastSetupTick(room) {
        const remaining = Math.max(0, Math.ceil((room.setupEndsAt - Date.now()) / 1000));
        room.players.forEach((player) => {
            send(player, {
                type: 'setupTick',
                secondsRemaining: remaining,
                setupEndsAt: room.setupEndsAt,
            });
        });
        return remaining;
    }

    function ensureRandomSecret(room, ws) {
        const playerIndex = room.players.indexOf(ws);
        if (playerIndex === -1 || room.secrets[playerIndex] !== undefined) return;

        const secret = generateRandomSecret(room.settings.digits);
        room.secrets[playerIndex] = secret;
        send(ws, { type: 'secretConfirmed', secret, auto: true });
    }

    function maybeBeginPlaying(room) {
        const ready = room.players.every((_, index) => room.secrets[index] !== undefined);
        if (!ready) return;

        stopSetupTimer(room);
        room.state = 'playing';
        startTurnTimer(room);
        broadcastRoom(room);
        room.players.forEach((player, index) => {
            send(player, {
                type: 'turnStart',
                isMyTurn: index === room.currentTurn,
                attemptsLeft: formatAttemptsLeft(room.settings, 0),
                ...turnTimingPayload(room),
            });
        });
    }

    function processGuess(room, playerIndex, normalizedGuess) {
        const opponentIndex = playerIndex === 0 ? 1 : 0;
        const secret = room.secrets[opponentIndex];
        const result = scoreGuess(normalizedGuess, secret, room.settings.difficulty);
        const attemptsKey = playerIndex === 0 ? 'p1' : 'p2';

        room.guesses[attemptsKey].push({ guess: normalizedGuess, result });
        room.attempts[attemptsKey] += 1;

        if (isWinningResult(result)) {
            stopTurnTimer(room);
            endGame(room, playerIndex);
            return;
        }

        if (!hasAttemptsRemaining(room.settings, room.attempts[attemptsKey])) {
            stopTurnTimer(room);
            endGame(room, opponentIndex);
            return;
        }

        room.currentTurn = opponentIndex;
        startTurnTimer(room);
        room.players.forEach((player, index) => {
            const key = index === 0 ? 'p1' : 'p2';
            const payload = {
                type: 'turnUpdate',
                isMyTurn: index === room.currentTurn,
                attemptsLeft: formatAttemptsLeft(room.settings, room.attempts[key]),
                ...turnTimingPayload(room),
            };
            if (index === playerIndex) {
                payload.lastGuess = buildLastGuessPayload(normalizedGuess, result, room.settings.difficulty);
            }
            send(player, payload);
        });
    }

    function expireSetupPhase(room) {
        if (room.state !== 'setup') return;
        room.players.forEach((player) => ensureRandomSecret(room, player));
        maybeBeginPlaying(room);
    }

    function startSetupPhase(room) {
        stopSetupTimer(room);
        room.setupEndsAt = Date.now() + room.settings.turnTime * 1000;
        broadcastSetupTick(room);
        room.setupIntervalId = setInterval(() => {
            if (room.state !== 'setup') {
                stopSetupTimer(room);
                return;
            }
            const remaining = broadcastSetupTick(room);
            if (remaining <= 0) {
                stopSetupTimer(room);
                expireSetupPhase(room);
            }
        }, 1000);
    }

    function getPublicRooms() {
        return Array.from(rooms.values())
            .filter((room) => room.state === 'waiting')
            .map((room) => ({
                id: room.id,
                players: room.players.length,
                settings: room.settings,
            }));
    }

    function broadcastLobby() {
        const publicRooms = getPublicRooms();
        wss.clients.forEach((client) => {
            if (client.readyState === WebSocket.OPEN && client.playerData?.name) {
                send(client, { type: 'lobbyUpdate', rooms: publicRooms });
            }
        });
    }

    function sendLobby(ws) {
        send(ws, { type: 'lobbyUpdate', rooms: getPublicRooms() });
    }

    function isRoomAdmin(room, ws) {
        return room.players.length > 0 && room.players[0] === ws;
    }

    function sendRoomUpdateToPlayer(player, room) {
        const payload = {
            type: 'roomUpdate',
            players: room.players.map((p) => p.playerData.name),
            state: room.state,
            readyCount: room.ready.size,
            isRoomAdmin: isRoomAdmin(room, player),
        };
        if (payload.isRoomAdmin) {
            payload.password = room.password;
        }
        send(player, payload);
    }

    function broadcastRoom(room) {
        room.players.forEach((player) => {
            sendRoomUpdateToPlayer(player, room);
        });
    }

    function removePlayerFromRoom(ws) {
        const roomId = ws.playerData?.roomId;
        if (!roomId) return;

        const room = rooms.get(roomId);
        if (!room) {
            ws.playerData.roomId = null;
            return;
        }

        room.players = room.players.filter((p) => p !== ws);
        room.ready.delete(ws);
        ws.playerData.roomId = null;

        if (room.players.length === 0) {
            rooms.delete(roomId);
            return;
        }

        const needsReset = room.state !== 'waiting';
        if (needsReset) {
            resetRoomToWaiting(room);
        }

        room.players.forEach((player) => {
            sendRoomUpdateToPlayer(player, room);
            if (needsReset) {
                send(player, { type: 'rematch', roomId: room.id });
            }
        });
    }

    function handleLeaveRoom(ws) {
        removePlayerFromRoom(ws);
        send(ws, { type: 'leftRoom' });
        broadcastLobby();
    }

    function startGame(room) {
        room.state = 'setup';
        room.secrets = {};
        room.guesses = { p1: [], p2: [] };
        room.attempts = { p1: 0, p2: 0 };
        room.currentTurn = Math.random() < 0.5 ? 0 : 1;
        room.setupEndsAt = Date.now() + room.settings.turnTime * 1000;
        const setupSeconds = Math.ceil((room.setupEndsAt - Date.now()) / 1000);

        room.players.forEach((player, index) => {
            send(player, {
                type: 'gameStart',
                settings: room.settings,
                setupSeconds,
                setupEndsAt: room.setupEndsAt,
                isMyTurn: index === room.currentTurn,
            });
        });
        startSetupPhase(room);
    }

    function handleSetName(ws, data) {
        const name = normalizePlayerName(data.name);
        if (!name) {
            sendError(ws, 'INVALID_NAME');
            return;
        }
        ws.playerData.name = name;
        send(ws, { type: 'nameSet' });
        broadcastLobby();
    }

    function handleCreateRoom(ws, data) {
        if (ws.playerData.roomId) {
            sendError(ws, 'ALREADY_IN_ROOM');
            return;
        }

        const roomId = generateToken(ROOM_ID_LENGTH, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
        const password = generateToken(ROOM_PASSWORD_LENGTH);
        const settings = validateSettings(data.settings);

        rooms.set(roomId, {
            id: roomId,
            password,
            settings,
            players: [ws],
            ready: new Set(),
            state: 'waiting',
            secrets: {},
            currentTurn: null,
            guesses: { p1: [], p2: [] },
            attempts: { p1: 0, p2: 0 },
        });

        ws.playerData.roomId = roomId;
        send(ws, { type: 'roomCreated', roomId, password });
        broadcastLobby();
    }

    function handleJoinRoom(ws, data) {
        if (ws.playerData.roomId) {
            sendError(ws, 'ALREADY_IN_ROOM');
            return;
        }

        const roomId = normalizeRoomId(data.roomId);
        const room = rooms.get(roomId);
        const password = String(data.password ?? '').trim();

        if (!room || room.state !== 'waiting' || room.password !== password || room.players.length >= MAX_PLAYERS_PER_ROOM) {
            sendError(ws, 'JOIN_FAILED');
            return;
        }

        room.players.push(ws);
        ws.playerData.roomId = roomId;
        send(ws, { type: 'roomJoined', roomId, settings: room.settings, isRoomAdmin: false });
        broadcastRoom(room);
        broadcastLobby();
    }

    function handleReady(ws) {
        const room = rooms.get(ws.playerData.roomId);
        if (!room || room.players.length !== MAX_PLAYERS_PER_ROOM || room.state !== 'waiting') {
            return;
        }

        if (!room.players.includes(ws)) return;

        room.ready.add(ws);
        broadcastRoom(room);

        if (room.ready.size < MAX_PLAYERS_PER_ROOM) {
            send(ws, { type: 'readyAck', waitingForOpponent: true });
            return;
        }

        startGame(room);
    }

    function handleSubmitSecret(ws, secret) {
        const room = rooms.get(ws.playerData.roomId);
        if (!room || room.state !== 'setup') return;

        const playerIndex = room.players.indexOf(ws);
        if (playerIndex === -1) return;

        const digits = room.settings.digits;

        if (Object.keys(room.secrets).length === MAX_PLAYERS_PER_ROOM) {
            sendError(ws, 'INVALID_STATE');
            return;
        }

        if (!isValidDigitString(secret, digits)) {
            sendError(ws, 'INVALID_SECRET', { digits });
            return;
        }

        const normalized = String(secret).trim();
        const changed = room.secrets[playerIndex] !== undefined;
        room.secrets[playerIndex] = normalized;
        send(ws, { type: 'secretConfirmed', secret: normalized, changed });
        maybeBeginPlaying(room);
    }

    function endGame(room, winnerPlayerIndex) {
        stopTurnTimer(room);
        room.state = 'finished';
        room.players.forEach((player, index) => {
            const opponentIndex = index === 0 ? 1 : 0;
            send(player, {
                type: 'gameOver',
                won: index === winnerPlayerIndex,
                opponentSecret: room.secrets[opponentIndex],
            });
        });
    }

    function handleGuess(ws, guess) {
        const room = rooms.get(ws.playerData.roomId);
        if (!room || room.state !== 'playing') return;

        const playerIndex = room.players.indexOf(ws);
        if (playerIndex !== room.currentTurn) {
            sendError(ws, 'NOT_YOUR_TURN');
            return;
        }

        const digits = room.settings.digits;

        if (!isValidDigitString(guess, digits)) {
            sendError(ws, 'INVALID_GUESS', { digits });
            return;
        }

        stopTurnTimer(room);
        processGuess(room, playerIndex, String(guess).trim());
    }

    function handlePlayAgain(ws) {
        const room = rooms.get(ws.playerData.roomId);
        if (!room || !room.players.includes(ws)) {
            sendError(ws, 'INVALID_STATE');
            return;
        }

        if (room.state === 'finished') {
            resetRoomToWaiting(room);
            room.players.forEach((player) => {
                send(player, { type: 'rematch', roomId: room.id });
            });
            broadcastRoom(room);
            broadcastLobby();
            return;
        }

        if (room.state === 'waiting') {
            send(ws, { type: 'rematch', roomId: room.id });
            return;
        }

        sendError(ws, 'INVALID_STATE');
    }

    wss.on('connection', (ws) => {
        ws.playerData = { name: '', roomId: null };

        ws.on('message', (message) => {
            const data = parseMessage(message);
            if (!data?.type) {
                sendError(ws, 'INVALID_MESSAGE');
                return;
            }

            switch (data.type) {
                case 'setName':
                    handleSetName(ws, data);
                    break;
                case 'getRooms':
                    sendLobby(ws);
                    break;
                case 'createRoom':
                    handleCreateRoom(ws, data);
                    break;
                case 'joinRoom':
                    handleJoinRoom(ws, data);
                    break;
                case 'ready':
                    handleReady(ws);
                    break;
                case 'submitSecret':
                    handleSubmitSecret(ws, data.secret);
                    break;
                case 'makeGuess':
                    handleGuess(ws, data.guess);
                    break;
                case 'playAgain':
                    handlePlayAgain(ws);
                    break;
                case 'leaveRoom':
                    handleLeaveRoom(ws);
                    break;
                default:
                    sendError(ws, 'UNKNOWN_MESSAGE');
            }
        });

        ws.on('close', () => {
            removePlayerFromRoom(ws);
            broadcastLobby();
        });
    });

    function close() {
        return new Promise((resolve, reject) => {
            wss.close((err) => {
                if (err) reject(err);
                else resolve();
            });
        });
    }

    return { wss, rooms, close };
}

module.exports = { createNumixServer, generateToken };