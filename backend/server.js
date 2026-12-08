const WebSocket = require('ws');

const PORT = process.env.PORT || 8080;
const ROOM_ID_LENGTH = 6;
const ROOM_PASSWORD_LENGTH = 8;
const MAX_PLAYERS_PER_ROOM = 2;

const server = new WebSocket.Server({ port: PORT });

const rooms = new Map();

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

function send(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
    }
}

function normalizeRoomId(roomId) {
    return String(roomId ?? '').trim().toUpperCase();
}

function validateSettings(settings = {}) {
    const digits = Number(settings.digits);
    const maxAttempts = Number(settings.maxAttempts);
    const turnTime = Number(settings.turnTime);

    return {
        digits: Number.isFinite(digits) ? Math.min(8, Math.max(2, digits)) : 4,
        maxAttempts: Number.isFinite(maxAttempts) ? maxAttempts : 10,
        turnTime: Number.isFinite(turnTime) ? Math.min(120, Math.max(10, turnTime)) : 30,
    };
}

function formatAttemptsLeft(settings, usedAttempts) {
    if (settings.maxAttempts === -1) return '∞';
    return Math.max(0, settings.maxAttempts - usedAttempts);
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
    server.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN && client.playerData?.name) {
            send(client, { type: 'lobbyUpdate', rooms: publicRooms });
        }
    });
}

function sendLobby(ws) {
    send(ws, { type: 'lobbyUpdate', rooms: getPublicRooms() });
}

function broadcastRoom(room) {
    const payload = {
        type: 'roomUpdate',
        players: room.players.map((p) => p.playerData.name),
        state: room.state,
    };
    const msg = JSON.stringify(payload);
    room.players.forEach((p) => {
        if (p.readyState === WebSocket.OPEN) p.send(msg);
    });
}

function removePlayerFromRoom(ws) {
    const roomId = ws.playerData?.roomId;
    if (!roomId) return;

    const room = rooms.get(roomId);
    if (!room) return;

    room.players = room.players.filter((p) => p !== ws);
    ws.playerData.roomId = null;

    if (room.players.length === 0) {
        rooms.delete(roomId);
    } else {
        broadcastRoom(room);
    }
}

function handleSetName(ws, data) {
    const name = String(data.name ?? '').trim().slice(0, 12);
    if (!name) {
        send(ws, { type: 'error', message: 'Nombre no válido.' });
        return;
    }
    ws.playerData.name = name;
    send(ws, { type: 'nameSet' });
    broadcastLobby();
}

function handleCreateRoom(ws, data) {
    if (ws.playerData.roomId) {
        send(ws, { type: 'error', message: 'Ya estás en una sala.' });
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
        send(ws, { type: 'error', message: 'Ya estás en una sala.' });
        return;
    }

    const roomId = normalizeRoomId(data.roomId);
    const room = rooms.get(roomId);
    const password = String(data.password ?? '').trim();

    if (!room || room.password !== password || room.players.length >= MAX_PLAYERS_PER_ROOM) {
        send(ws, { type: 'error', message: 'Sala llena, contraseña incorrecta o no existe.' });
        return;
    }

    room.players.push(ws);
    ws.playerData.roomId = roomId;
    send(ws, { type: 'roomJoined', roomId, settings: room.settings });
    broadcastRoom(room);
    broadcastLobby();
}

function handleReady(ws) {
    const room = rooms.get(ws.playerData.roomId);
    if (!room || room.players.length !== MAX_PLAYERS_PER_ROOM || room.state !== 'waiting') {
        return;
    }

    room.state = 'setup';
    room.secrets = {};
    room.guesses = { p1: [], p2: [] };
    room.attempts = { p1: 0, p2: 0 };
    room.currentTurn = Math.random() < 0.5 ? 0 : 1;

    room.players.forEach((player, index) => {
        send(player, {
            type: 'gameStart',
            settings: room.settings,
            setupSeconds: room.settings.turnTime,
            isMyTurn: index === room.currentTurn,
        });
    });
}

function handleSubmitSecret(ws, secret) {
    const room = rooms.get(ws.playerData.roomId);
    if (!room) return;

    const playerIndex = room.players.indexOf(ws);
    if (playerIndex === -1) return;

    const digits = room.settings.digits;
    const normalized = String(secret ?? '').trim();
    if (!new RegExp(`^\\d{${digits}}$`).test(normalized)) {
        send(ws, { type: 'error', message: `El secreto debe tener ${digits} dígitos.` });
        return;
    }

    room.secrets[playerIndex] = normalized;
    send(ws, { type: 'secretConfirmed' });

    if (Object.keys(room.secrets).length === MAX_PLAYERS_PER_ROOM) {
        room.state = 'playing';
        broadcastRoom(room);
        room.players.forEach((player, index) => {
            send(player, {
                type: 'turnStart',
                isMyTurn: index === room.currentTurn,
                attemptsLeft: formatAttemptsLeft(room.settings, 0),
            });
        });
    }
}

function handleGuess(ws, guess) {
    const room = rooms.get(ws.playerData.roomId);
    if (!room || room.state !== 'playing') return;

    const playerIndex = room.players.indexOf(ws);
    if (playerIndex !== room.currentTurn) {
        send(ws, { type: 'error', message: 'No es tu turno.' });
        return;
    }

    const opponentIndex = playerIndex === 0 ? 1 : 0;
    const secret = room.secrets[opponentIndex];
    const digits = room.settings.digits;
    const normalizedGuess = String(guess ?? '').trim();

    if (!new RegExp(`^\\d{${digits}}$`).test(normalizedGuess)) {
        send(ws, { type: 'error', message: `El intento debe tener ${digits} dígitos.` });
        return;
    }

    const result = normalizedGuess.split('').map((digit, i) => (digit === secret[i] ? 'green' : 'gray'));
    const attemptsKey = playerIndex === 0 ? 'p1' : 'p2';

    room.guesses[attemptsKey].push({ guess: normalizedGuess, result });
    room.attempts[attemptsKey] += 1;

    const isWin = result.every((tone) => tone === 'green');

    if (isWin) {
        room.state = 'finished';
        room.players.forEach((player, index) => {
            send(player, {
                type: 'gameOver',
                winner: index === playerIndex ? 'Tu' : 'Oponente',
                opponentSecret: secret,
            });
        });
        return;
    }

    room.currentTurn = opponentIndex;
    room.players.forEach((player, index) => {
        const key = index === 0 ? 'p1' : 'p2';
        send(player, {
            type: 'turnUpdate',
            isMyTurn: index === room.currentTurn,
            lastGuess: { guess: normalizedGuess, result },
            attemptsLeft: formatAttemptsLeft(room.settings, room.attempts[key]),
        });
    });
}

server.on('connection', (ws) => {
    ws.playerData = { name: '', roomId: null };

    ws.on('message', (message) => {
        const data = parseMessage(message);
        if (!data?.type) {
            send(ws, { type: 'error', message: 'Mensaje no válido.' });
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
            default:
                send(ws, { type: 'error', message: 'Tipo de mensaje desconocido.' });
        }
    });

    ws.on('close', () => {
        removePlayerFromRoom(ws);
        broadcastLobby();
    });
});

console.log(`Numix WebSocket server listening on port ${PORT}`);