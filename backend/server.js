// server.js
const WebSocket = require('ws');
const server = new WebSocket.Server({ port: process.env.PORT || 8080 });

const rooms = new Map();

function generatePassword(length) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < length; i++) result += chars.charAt(Math.floor(Math.random() * chars.length));
    return result;
}

server.on('connection', (ws) => {
    ws.playerData = { name: '', roomId: null };

    ws.on('message', (message) => {
        const data = JSON.parse(message);
        
        switch (data.type) {
            case 'setName':
                ws.playerData.name = data.name;
                ws.send(JSON.stringify({ type: 'nameSet' }));
                broadcastLobby();
                break;

            case 'getRooms':
                sendLobby(ws);
                break;

            case 'createRoom':
                const roomId = generatePassword(6).toUpperCase();
                const password = generatePassword(8);
                rooms.set(roomId, {
                    id: roomId,
                    password: password,
                    settings: data.settings, // { digits, maxAttempts, turnTime }
                    players: [ws],
                    state: 'waiting', // waiting, setup, playing, finished
                    secrets: {},
                    currentTurn: null,
                    guesses: {},
                    attempts: {}
                });
                ws.playerData.roomId = roomId;
                ws.send(JSON.stringify({ type: 'roomCreated', roomId, password }));
                broadcastLobby();
                break;

            case 'joinRoom':
                const room = rooms.get(data.roomId);
                if (room && room.password === data.password && room.players.length < 2) {
                    room.players.push(ws);
                    ws.playerData.roomId = data.roomId;
                    ws.send(JSON.stringify({ type: 'roomJoined', roomId: data.roomId, settings: room.settings }));
                    broadcastRoom(room);
                    broadcastLobby();
                } else {
                    ws.send(JSON.stringify({ type: 'error', message: 'Sala llena, contraseña incorrecta o no existe.' }));
                }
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
        }
    });

    ws.on('close', () => {
        if (ws.playerData.roomId) {
            const room = rooms.get(ws.playerData.roomId);
            if (room) {
                room.players = room.players.filter(p => p !== ws);
                if (room.players.length === 0) rooms.delete(ws.playerData.roomId);
                else broadcastRoom(room);
            }
        }
        broadcastLobby();
    });
});

function broadcastLobby() {
    const publicRooms = Array.from(rooms.values()).map(r => ({
        id: r.id,
        players: r.players.length,
        settings: r.settings
    }));
    server.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN && client.playerData.name) {
            client.send(JSON.stringify({ type: 'lobbyUpdate', rooms: publicRooms }));
        }
    });
}

function sendLobby(ws) {
    const publicRooms = Array.from(rooms.values()).map(r => ({
        id: r.id, players: r.players.length, settings: r.settings
    }));
    ws.send(JSON.stringify({ type: 'lobbyUpdate', rooms: publicRooms }));
}

function broadcastRoom(room) {
    const msg = JSON.stringify({
        type: 'roomUpdate',
        players: room.players.map(p => p.playerData.name),
        state: room.state
    });
    room.players.forEach(p => p.send(msg));
}

function handleReady(ws) {
    const room = rooms.get(ws.playerData.roomId);
    if (room && room.players.length === 2 && room.state === 'waiting') {
        room.state = 'setup';
        room.secrets = {};
        room.guesses = { p1: [], p2: [] };
        room.attempts = { p1: 0, p2: 0 };
        room.currentTurn = Math.random() < 0.5 ? 0 : 1;
        
        room.players.forEach(p => p.send(JSON.stringify({ 
            type: 'gameStart', 
            settings: room.settings,
            isMyTurn: room.players.indexOf(p) === room.currentTurn
        })));
    }
}

function handleSubmitSecret(ws, secret) {
    const room = rooms.get(ws.playerData.roomId);
    const playerIndex = room.players.indexOf(ws);
    room.secrets[playerIndex] = secret;
    
    ws.send(JSON.stringify({ type: 'secretConfirmed' }));

    if (Object.keys(room.secrets).length === 2) {
        room.state = 'playing';
        broadcastRoom(room);
        room.players.forEach((p, index) => {
            p.send(JSON.stringify({ 
                type: 'turnStart', 
                isMyTurn: index === room.currentTurn,
                opponentGuesses: room.guesses[index === 0 ? 'p2' : 'p1']
            }));
        });
    }
}

function handleGuess(ws, guess) {
    const room = rooms.get(ws.playerData.roomId);
    const playerIndex = room.players.indexOf(ws);
    const opponentIndex = playerIndex === 0 ? 1 : 0;
    const secret = room.secrets[opponentIndex];
    
    let result = [];
    for (let i = 0; i < guess.length; i++) {
        result.push(guess[i] === secret[i] ? 'green' : 'gray');
    }

    const key = playerIndex === 0 ? 'p1' : 'p2';
    room.guesses[key].push({ guess, result });
    room.attempts[key]++;

    const isWin = result.every(r => r === 'green');
    
    if (isWin) {
        room.state = 'finished';
        room.players.forEach((p, index) => {
            p.send(JSON.stringify({ 
                type: 'gameOver', 
                winner: index === playerIndex ? 'Tu' : 'Oponente',
                opponentSecret: secret
            }));
        });
    } else {
        // Cambiar turno
        room.currentTurn = opponentIndex;
        room.players.forEach((p, index) => {
            p.send(JSON.stringify({ 
                type: 'turnUpdate', 
                isMyTurn: index === room.currentTurn,
                lastGuess: { guess, result },
                attemptsLeft: room.settings.maxAttempts === -1 ? '∞' : room.settings.maxAttempts - room.attempts[index === 0 ? 'p1' : 'p2']
            }));
        });
    }
}

console.log('Servidor WebSocket corriendo...');