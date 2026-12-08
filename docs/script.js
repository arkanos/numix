'use strict';

const WS_URL = 'wss://numix-backend-gt7g.onrender.com';
const TOAST_DURATION_MS = 4500;

const state = {
    ws: null,
    playerName: '',
    currentRoomId: null,
    gameSettings: null,
    setupTimerId: null,
    pendingJoinRoomId: null,
    mySecret: '',
    mySecretVisible: false,
};

const dom = {
    screens: {},
    connectionStatus: document.getElementById('connection-status'),
    playerBadge: document.getElementById('player-badge'),
    roomList: document.getElementById('room-list'),
    playersList: document.getElementById('players-list'),
    gameBoard: document.getElementById('game-board'),
    joinDialog: document.getElementById('join-dialog'),
    joinDialogRoomId: document.getElementById('join-dialog-room-id'),
    joinDialogPassword: document.getElementById('join-dialog-password'),
    toastRoot: document.getElementById('toast-root'),
};

document.querySelectorAll('.screen').forEach((el) => {
    dom.screens[el.id] = el;
});

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = String(text);
    return div.innerHTML;
}

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast--${type}`;
    toast.textContent = message;
    dom.toastRoot.appendChild(toast);
    setTimeout(() => toast.remove(), TOAST_DURATION_MS);
}

function setConnectionStatus(mode, label) {
    dom.connectionStatus.className = `connection-status connection-status--${mode}`;
    dom.connectionStatus.textContent = label;
}

function showScreen(screenId) {
    Object.entries(dom.screens).forEach(([id, el]) => {
        const active = id === screenId;
        el.classList.toggle('screen--active', active);
        el.hidden = !active;
    });
}

function formatAttemptsLeft(maxAttempts, used = 0) {
    if (maxAttempts === 0) return '∞';
    return String(Math.max(0, maxAttempts - used));
}

function send(payload) {
    if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
        showToast('Sin conexión con el servidor.', 'error');
        return false;
    }
    state.ws.send(JSON.stringify(payload));
    return true;
}

function connectWebSocket() {
    return new Promise((resolve, reject) => {
        setConnectionStatus('connecting', 'Conectando…');
        const socket = new WebSocket(WS_URL);
        state.ws = socket;

        socket.addEventListener('open', () => {
            setConnectionStatus('online', 'Conectado');
            resolve();
        });

        socket.addEventListener('message', (event) => {
            try {
                handleServerMessage(JSON.parse(event.data));
            } catch {
                showToast('Mensaje del servidor no válido.', 'error');
            }
        });

        socket.addEventListener('close', () => {
            setConnectionStatus('offline', 'Desconectado — recarga la página');
            showToast('Desconectado del servidor.', 'error');
        });

        socket.addEventListener('error', () => {
            setConnectionStatus('offline', 'Error de conexión');
            reject(new Error('WebSocket error'));
        });
    });
}

function handleServerMessage(data) {
    switch (data.type) {
        case 'nameSet':
            dom.playerBadge.textContent = state.playerName;
            dom.playerBadge.classList.remove('hidden');
            showScreen('screen-lobby');
            send({ type: 'getRooms' });
            break;

        case 'lobbyUpdate':
            renderLobby(data.rooms);
            break;

        case 'roomCreated':
            enterRoom(data.roomId, data.password);
            break;

        case 'roomJoined':
            enterRoom(data.roomId, null);
            break;

        case 'roomUpdate':
            renderPlayers(data.players);
            document.getElementById('btn-ready').classList.toggle('hidden', data.players.length !== 2);
            break;

        case 'readyAck':
            setReadyWaiting(true);
            break;

        case 'gameStart':
            state.gameSettings = data.settings;
            showScreen('screen-setup');
            configureDigitInputs(data.settings.digits);
            document.getElementById('secret-status').textContent = 'Elige tu número y confirma.';
            document.getElementById('btn-submit-secret').disabled = false;
            startSetupTimer(data.setupSeconds ?? data.settings?.turnTime ?? 30);
            break;

        case 'secretConfirmed':
            document.getElementById('secret-status').textContent = 'Confirmado. Esperando oponente…';
            document.getElementById('btn-submit-secret').disabled = true;
            clearSetupTimer();
            break;

        case 'turnStart':
            showScreen('screen-game');
            dom.gameBoard.innerHTML = '<p class="game-board-empty">Aún no has intentado.</p>';
            state.mySecretVisible = false;
            renderMySecretDisplay();
            updateTurnUI(data.isMyTurn);
            document.getElementById('attempts-left').textContent =
                data.attemptsLeft ?? formatAttemptsLeft(state.gameSettings?.maxAttempts ?? 10);
            break;

        case 'turnUpdate':
            if (data.lastGuess) {
                if (dom.gameBoard.querySelector('.game-board-empty')) {
                    dom.gameBoard.innerHTML = '';
                }
                renderGuess(data.lastGuess);
            }
            document.getElementById('attempts-left').textContent = String(data.attemptsLeft);
            updateTurnUI(data.isMyTurn);
            break;

        case 'gameOver':
            showScreen('screen-end');
            document.getElementById('end-message').textContent =
                data.winner === 'Tu' ? '¡Ganaste!' : 'Ganó el oponente';
            document.getElementById('end-secret').textContent = data.opponentSecret;
            break;

        case 'error':
            showToast(data.message ?? 'Error desconocido', 'error');
            break;

        default:
            console.warn('Unhandled message type:', data.type);
    }
}

function setReadyWaiting(waiting) {
    const btn = document.getElementById('btn-ready');
    btn.disabled = waiting;
    btn.textContent = waiting ? 'Esperando oponente…' : '¡Listo!';
}

function enterRoom(roomId, password) {
    state.currentRoomId = roomId;
    setReadyWaiting(false);
    document.getElementById('room-id-display').textContent = roomId;
    const passRow = document.getElementById('room-pass-display').closest('.room-meta-row');
    const passEl = document.getElementById('room-pass-display');
    if (password) {
        passEl.textContent = password;
        passRow?.classList.remove('hidden');
    } else {
        passEl.textContent = '—';
        passRow?.classList.add('hidden');
    }
    document.getElementById('btn-ready').classList.add('hidden');
    dom.playersList.innerHTML = '<p class="hint">Esperando jugadores…</p>';
    showScreen('screen-room');
}

function getPlayerCount(room) {
    return typeof room.players === 'number' ? room.players : (room.players?.length ?? 0);
}

function renderLobby(rooms) {
    dom.roomList.innerHTML = '';

    if (!rooms?.length) {
        dom.roomList.innerHTML =
            '<p class="room-list-empty">No hay salas abiertas. Crea una o espera un momento.</p>';
        return;
    }

    const fragment = document.createDocumentFragment();

    rooms.forEach((room) => {
        const playerCount = getPlayerCount(room);
        const canJoin = playerCount < 2;
        const digits = room.settings?.digits;

        const item = document.createElement('article');
        item.className = 'room-item';
        item.innerHTML = `
            <div class="room-item-info">
                <span class="room-item-id" title="${escapeHtml(room.id)}">${escapeHtml(room.id)}</span>
                <span class="room-item-meta">${playerCount}/2 jugadores${digits ? ` · ${digits} dígitos` : ''}</span>
            </div>
            <div class="room-item-actions">
                ${canJoin
            ? `<button type="button" class="btn btn--primary btn--sm btn-join-room" data-room-id="${escapeHtml(room.id)}">Unirse</button>`
            : '<span class="room-item-full">Llena</span>'}
            </div>
        `;
        fragment.appendChild(item);
    });

    dom.roomList.appendChild(fragment);
}

function renderPlayers(players) {
    if (!players?.length) {
        dom.playersList.innerHTML = '<p class="hint">Esperando jugadores…</p>';
        return;
    }
    dom.playersList.innerHTML = `
        <h3>Jugadores (${players.length}/2)</h3>
        ${players.map((name) => `<div class="player-chip">${escapeHtml(name)}</div>`).join('')}
    `;
}

function maskSecret(secret) {
    return '•'.repeat(secret.length);
}

function renderMySecretDisplay() {
    const display = document.getElementById('my-secret-display');
    const toggle = document.getElementById('btn-toggle-my-secret');
    const showIcon = toggle.querySelector('.icon-eye--show');
    const hideIcon = toggle.querySelector('.icon-eye--hide');

    if (!state.mySecret) {
        display.textContent = '—';
        display.classList.add('my-secret-display--masked');
        toggle.disabled = true;
        return;
    }

    toggle.disabled = false;
    toggle.setAttribute('aria-pressed', String(state.mySecretVisible));
    toggle.setAttribute(
        'aria-label',
        state.mySecretVisible ? 'Ocultar tu número' : 'Mostrar tu número',
    );

    showIcon.classList.toggle('hidden', state.mySecretVisible);
    hideIcon.classList.toggle('hidden', !state.mySecretVisible);

    if (state.mySecretVisible) {
        display.textContent = state.mySecret;
        display.classList.remove('my-secret-display--masked');
    } else {
        display.textContent = maskSecret(state.mySecret);
        display.classList.add('my-secret-display--masked');
    }
}

function toggleMySecretVisibility() {
    if (!state.mySecret) return;
    state.mySecretVisible = !state.mySecretVisible;
    renderMySecretDisplay();
}

function renderGuess(guessData) {
    const row = document.createElement('div');
    row.className = 'guess-row';
    row.setAttribute('role', 'list');

    guessData.guess.split('').forEach((digit, i) => {
        const tone = guessData.result[i] === 'green' ? 'green' : 'gray';
        const box = document.createElement('div');
        box.className = `digit-box digit-box--${tone}`;
        box.textContent = digit;
        box.setAttribute('role', 'listitem');
        row.appendChild(box);
    });

    dom.gameBoard.appendChild(row);
    dom.gameBoard.scrollTop = dom.gameBoard.scrollHeight;
}

function configureDigitInputs(digits) {
    const secretInput = document.getElementById('input-secret');
    const guessInput = document.getElementById('input-guess');
    secretInput.maxLength = digits;
    guessInput.maxLength = digits;
    secretInput.value = '';
    guessInput.value = '';
}

function clearSetupTimer() {
    if (state.setupTimerId) {
        clearInterval(state.setupTimerId);
        state.setupTimerId = null;
    }
}

function startSetupTimer(seconds) {
    clearSetupTimer();
    let remaining = seconds;
    const el = document.getElementById('setup-timer');
    el.textContent = String(remaining);

    state.setupTimerId = setInterval(() => {
        remaining -= 1;
        el.textContent = String(Math.max(0, remaining));
        if (remaining <= 0) clearSetupTimer();
    }, 1000);
}

function updateTurnUI(isMyTurn) {
    const indicator = document.getElementById('turn-indicator');
    const guessArea = document.getElementById('form-guess');

    if (isMyTurn) {
        indicator.textContent = '¡Tu turno!';
        indicator.classList.add('turn-indicator--mine');
        indicator.classList.remove('turn-indicator--waiting');
        guessArea.classList.remove('hidden');
    } else {
        indicator.textContent = 'Turno del oponente';
        indicator.classList.add('turn-indicator--waiting');
        indicator.classList.remove('turn-indicator--mine');
        guessArea.classList.add('hidden');
    }
}

function openJoinDialog(roomId) {
    state.pendingJoinRoomId = roomId;
    dom.joinDialogRoomId.textContent = roomId;
    dom.joinDialogPassword.value = '';
    dom.joinDialog.showModal();
    dom.joinDialogPassword.focus();
}

function joinRoom(roomId, password) {
    if (!roomId || !password) {
        showToast('Introduce ID y contraseña.', 'error');
        return;
    }
    send({ type: 'joinRoom', roomId: roomId.trim().toUpperCase(), password: password.trim() });
}

function readRoomSettingsFromForm() {
    const digits = Number.parseInt(document.getElementById('set-digits').value, 10);
    const maxAttempts = Number.parseInt(document.getElementById('set-attempts').value, 10);
    const turnTime = Number.parseInt(document.getElementById('set-time').value, 10);

    return {
        digits: Number.isFinite(digits) ? digits : 4,
        maxAttempts: Number.isFinite(maxAttempts) ? Math.max(0, maxAttempts) : 10,
        turnTime: Number.isFinite(turnTime) ? turnTime : 30,
    };
}

function isValidSecret(value, digits) {
    return new RegExp(`^\\d{${digits}}$`).test(value);
}

dom.roomList.addEventListener('click', (event) => {
    const target = event.target.closest('.btn-join-room');
    if (!target) return;
    openJoinDialog(target.dataset.roomId);
});

document.getElementById('form-name').addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = document.getElementById('input-name').value.trim();
    if (!name) {
        showToast('Escribe un nombre.', 'error');
        return;
    }
    state.playerName = name;
    const btn = document.getElementById('btn-set-name');
    btn.disabled = true;
    try {
        await connectWebSocket();
        send({ type: 'setName', name });
    } catch {
        showToast('No se pudo conectar al servidor.', 'error');
        btn.disabled = false;
    }
});

document.getElementById('form-create-room').addEventListener('submit', (event) => {
    event.preventDefault();
    send({ type: 'createRoom', settings: readRoomSettingsFromForm() });
});

document.getElementById('form-join-code').addEventListener('submit', (event) => {
    event.preventDefault();
    const id = document.getElementById('input-join-id').value.trim().toUpperCase();
    const pass = document.getElementById('input-join-pass').value.trim();
    joinRoom(id, pass);
});

document.getElementById('form-join-dialog').addEventListener('submit', (event) => {
    event.preventDefault();
    const password = dom.joinDialogPassword.value.trim();
    if (!state.pendingJoinRoomId || !password) return;
    joinRoom(state.pendingJoinRoomId, password);
    dom.joinDialog.close();
    state.pendingJoinRoomId = null;
});

document.getElementById('join-dialog-cancel').addEventListener('click', () => {
    dom.joinDialog.close();
    state.pendingJoinRoomId = null;
});

document.getElementById('btn-ready').addEventListener('click', () => {
    send({ type: 'ready' });
});

document.getElementById('form-secret').addEventListener('submit', (event) => {
    event.preventDefault();
    const secret = document.getElementById('input-secret').value;
    const digits = state.gameSettings?.digits ?? Number.parseInt(document.getElementById('input-secret').maxLength, 10);
    if (!isValidSecret(secret, digits)) {
        showToast(`Introduce ${digits} dígitos.`, 'error');
        return;
    }
    state.mySecret = secret;
    state.mySecretVisible = false;
    send({ type: 'submitSecret', secret });
});

document.getElementById('btn-toggle-my-secret').addEventListener('click', () => {
    toggleMySecretVisibility();
});

document.getElementById('form-guess').addEventListener('submit', (event) => {
    event.preventDefault();
    const guess = document.getElementById('input-guess').value;
    const digits = state.gameSettings?.digits ?? Number.parseInt(document.getElementById('input-guess').maxLength, 10);
    if (!isValidSecret(guess, digits)) {
        showToast(`Introduce ${digits} dígitos.`, 'error');
        return;
    }
    send({ type: 'makeGuess', guess });
    document.getElementById('input-guess').value = '';
});

document.getElementById('btn-restart').addEventListener('click', () => {
    location.reload();
});