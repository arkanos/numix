const WS_URL = 'wss://numix-backend-gt7g.onrender.com'; 

let ws;
let playerName = '';
let currentRoomId = null;
let setupTimerInterval;

function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
}

function connectWS() {
    ws = new WebSocket(WS_URL);

    ws.onopen = () => console.log('Conectado al servidor');
    
    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleMessage(data);
    };

    ws.onclose = () => {
        alert('Desconectado del servidor. Recarga la página.');
    };
}

function handleMessage(data) {
    switch (data.type) {
        case 'nameSet':
            showScreen('screen-lobby');
            ws.send(JSON.stringify({ type: 'getRooms' }));
            break;

        case 'lobbyUpdate':
            renderLobby(data.rooms);
            break;

        case 'roomCreated':
            currentRoomId = data.roomId;
            document.getElementById('room-id-display').textContent = data.roomId;
            document.getElementById('room-pass-display').textContent = data.password;
            document.getElementById('join-room-area').classList.add('hidden');
            showScreen('screen-room');
            break;

        case 'roomJoined':
            currentRoomId = data.roomId;
            document.getElementById('room-id-display').textContent = data.roomId;
            document.getElementById('join-room-area').classList.add('hidden');
            showScreen('screen-room');
            break;

        case 'roomUpdate':
            renderPlayers(data.players);
            if (data.players.length === 2) {
                document.getElementById('btn-ready').classList.remove('hidden');
            }
            break;

        case 'gameStart':
            showScreen('screen-setup');
            document.getElementById('input-secret').maxLength = data.settings.digits;
            document.getElementById('input-guess').maxLength = data.settings.digits;
            startSetupTimer(30);
            break;

        case 'secretConfirmed':
            document.getElementById('secret-status').textContent = '¡Confirmado! Esperando oponente...';
            clearInterval(setupTimerInterval);
            break;

        case 'turnStart':
            showScreen('screen-game');
            updateTurnUI(data.isMyTurn);
            document.getElementById('attempts-left').textContent = '10'; // Ajustar según settings
            break;

        case 'turnUpdate':
            renderGuess(data.lastGuess);
            document.getElementById('attempts-left').textContent = data.attemptsLeft;
            updateTurnUI(data.isMyTurn);
            break;

        case 'gameOver':
            showScreen('screen-end');
            document.getElementById('end-message').textContent = `¡${data.winner} ganaste!`;
            document.getElementById('end-secret').textContent = data.opponentSecret;
            break;
            
        case 'error':
            alert(data.message);
            break;
    }
}

function renderLobby(rooms) {
    const list = document.getElementById('room-list');
    list.innerHTML = '';
    rooms.forEach(room => {
        const div = document.createElement('div');
        div.className = 'room-item';
        div.innerHTML = `
            <span>Sala: ${room.id}</span>
            <span>${room.players}/2</span>
            <button class="btn-join-room" data-room-id="${room.id}">Unirse</button>
        `;
        list.appendChild(div);
    });

    document.querySelectorAll('.btn-join-room').forEach(btn => {
        btn.onclick = () => {
            const roomId = btn.dataset.roomId;
            const password = prompt('Introduce la contraseña de la sala:');
            if (password) {
                ws.send(JSON.stringify({ type: 'joinRoom', roomId: roomId, password: password }));
            }
        };
    });
}

function renderPlayers(players) {
    const list = document.getElementById('players-list');
    list.innerHTML = '<h3>Jugadores:</h3>' + players.map(p => `<p>${p}</p>`).join('');
}

function startSetupTimer(seconds) {
    let time = seconds;
    document.getElementById('setup-timer').textContent = time;
    setupTimerInterval = setInterval(() => {
        time--;
        document.getElementById('setup-timer').textContent = time;
        if (time <= 0) clearInterval(setupTimerInterval);
    }, 1000);
}

function updateTurnUI(isMyTurn) {
    const indicator = document.getElementById('turn-indicator');
    const guessArea = document.getElementById('guess-area');
    
    if (isMyTurn) {
        indicator.textContent = '¡Tu turno! Adivina el número.';
        indicator.style.color = '#4caf50';
        guessArea.classList.remove('hidden');
    } else {
        indicator.textContent = 'Turno del oponente...';
        indicator.style.color = '#e94560';
        guessArea.classList.add('hidden');
    }
}

function renderGuess(guessData) {
    const board = document.getElementById('game-board');
    const row = document.createElement('div');
    row.className = 'guess-row';
    
    guessData.guess.split('').forEach((digit, i) => {
        const box = document.createElement('div');
        box.className = `digit-box ${guessData.result[i]}`;
        box.textContent = digit;
        row.appendChild(box);
    });
    board.appendChild(row);
    board.scrollTop = board.scrollHeight;
}

// Event Listeners
document.getElementById('btn-set-name').onclick = () => {
    playerName = document.getElementById('input-name').value.trim();
    if (playerName) {
        connectWS();
        setTimeout(() => {
            ws.send(JSON.stringify({ type: 'setName', name: playerName }));
        }, 500); // Pequeño delay para asegurar conexión
    }
};

document.getElementById('btn-create-room').onclick = () => {
    const settings = {
        digits: parseInt(document.getElementById('set-digits').value),
        maxAttempts: parseInt(document.getElementById('set-attempts').value),
        turnTime: parseInt(document.getElementById('set-time').value)
    };
    ws.send(JSON.stringify({ type: 'createRoom', settings }));
};

document.getElementById('btn-join-room').onclick = () => {
    const id = document.getElementById('input-join-id').value.trim().toUpperCase();
    const pass = document.getElementById('input-join-pass').value.trim();
    if (id && pass) {
        ws.send(JSON.stringify({ type: 'joinRoom', roomId: id, password: pass }));
    }
};

document.getElementById('btn-ready').onclick = () => {
    ws.send(JSON.stringify({ type: 'ready' }));
};

document.getElementById('btn-submit-secret').onclick = () => {
    const secret = document.getElementById('input-secret').value;
    if (secret.length === parseInt(document.getElementById('input-secret').maxLength)) {
        ws.send(JSON.stringify({ type: 'submitSecret', secret }));
    } else {
        alert('Completa todos los dígitos');
    }
};

document.getElementById('btn-guess').onclick = () => {
    const guess = document.getElementById('input-guess').value;
    if (guess.length === parseInt(document.getElementById('input-guess').maxLength)) {
        ws.send(JSON.stringify({ type: 'makeGuess', guess }));
        document.getElementById('input-guess').value = '';
    }
};
