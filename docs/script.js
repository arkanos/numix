'use strict';

const WS_URL = 'wss://numix-backend-gt7g.onrender.com';
const TOAST_DURATION_MS = 4500;
const END_REMATCH_COUNTDOWN_SEC = 10;
const MAX_PLAYER_NAME_LENGTH = 20;

function tr(...args) {
    return window.NumixI18n.t(...args);
}

const state = {
    ws: null,
    playerName: '',
    currentRoomId: null,
    roomPassword: null,
    gameSettings: null,
    setupTimerId: null,
    setupSecondsRemaining: 30,
    setupEndsAt: null,
    setupAutoSubmitSent: false,
    turnEndsAt: null,
    turnSecondsRemaining: 0,
    turnTimerId: null,
    isMyGuessTurn: false,
    pendingJoinRoomId: null,
    mySecret: '',
    mySecretVisible: false,
    secretLocked: false,
    lastPlayers: [],
    endRematchTimerId: null,
    endRematchSecondsRemaining: END_REMATCH_COUNTDOWN_SEC,
    rematchRequested: false,
    /** Per-position unlocked digits in hard mode; null until first guess. */
    hardUnlocked: null,
    isRoomAdmin: false,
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

function showError(data) {
    const code = data?.code ?? 'UNKNOWN';
    const params = data?.params ?? {};
    const key = `error.${code}`;
    const translated = tr(key, params);
    showToast(translated === key ? tr('error.UNKNOWN') : translated, 'error');
}

function setConnectionStatus(mode, labelKey) {
    dom.connectionStatus.className = `connection-status connection-status--${mode}`;
    dom.connectionStatus.textContent = tr(labelKey);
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

function updateSetupLead() {
    const lead = document.getElementById('setup-lead');
    if (!lead) return;
    if (state.secretLocked) {
        lead.hidden = true;
        return;
    }
    lead.hidden = false;
    lead.textContent = tr('setup.lead', { seconds: state.setupSecondsRemaining });
}

function generateRandomSecret(digits) {
    const length = Number.isFinite(digits) ? digits : 4;
    let secret = '';
    for (let i = 0; i < length; i += 1) {
        secret += String(Math.floor(Math.random() * 10));
    }
    return secret;
}

function applySetupSecondsRemaining(seconds) {
    state.setupSecondsRemaining = Math.max(0, seconds);
    updateSetupLead();
}

function autoSubmitRandomSecretIfNeeded() {
    if (state.secretLocked || state.setupAutoSubmitSent) return;
    state.setupAutoSubmitSent = true;
    const digits = state.gameSettings?.digits ?? 4;
    const secret = generateRandomSecret(digits);
    state.mySecret = secret;
    send({ type: 'submitSecret', secret });
}

function refreshDynamicUi() {
    dom.gameBoard.setAttribute('aria-label', tr('game.boardLabel'));
    updateSetupLead();
    setReadyWaiting(document.getElementById('btn-ready').disabled);
    renderMySecretDisplay();
    updateTurnFromDom();
    if (state.lastPlayers.length) renderPlayers(state.lastPlayers);
    if (state.secretLocked && state.mySecret) {
        renderSecretChosenMessage();
    }
    if (state.endRematchTimerId) {
        renderEndRematchCountdown();
    }
    updateTurnCountdownDisplay();
}

function pulseTurnWatchShake() {
    const icon = document.getElementById('game-turn-watch');
    if (!icon || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    icon.classList.remove('game-turn-watch--shake');
    void icon.offsetWidth;
    icon.classList.add('game-turn-watch--shake');
}

function clearTurnCountdown() {
    if (state.turnTimerId) {
        clearInterval(state.turnTimerId);
        state.turnTimerId = null;
    }
    state.turnEndsAt = null;
    state.turnSecondsRemaining = 0;
    updateTurnTimerVisuals();
}

function applyTurnSecondsRemaining(seconds) {
    const prevSeconds = state.turnSecondsRemaining;
    state.turnSecondsRemaining = Math.max(0, seconds);
    if (state.turnEndsAt != null && state.turnSecondsRemaining !== prevSeconds) {
        pulseTurnWatchShake();
    }
    updateTurnTimerVisuals();
}

function updateTurnTimerVisuals() {
    const wrapper = document.getElementById('game-turn-timer');
    const label = document.getElementById('game-turn-countdown');
    const bar = document.getElementById('game-turn-bar');
    const fill = document.getElementById('game-turn-bar-fill');

    if (!wrapper || !label) return;

    if (state.turnEndsAt == null) {
        wrapper.hidden = true;
        label.textContent = '';
        if (fill) fill.style.width = '0%';
        return;
    }

    wrapper.hidden = false;
    const key = state.isMyGuessTurn ? 'game.turnCountdownYours' : 'game.turnCountdownOpponent';
    label.textContent = tr(key, { seconds: state.turnSecondsRemaining });

    const totalMs = (state.gameSettings?.turnTime ?? 30) * 1000;
    const remainingMs = Math.max(0, state.turnEndsAt - Date.now());
    const pct = totalMs > 0 ? Math.min(100, (remainingMs / totalMs) * 100) : 0;
    if (fill) fill.style.width = `${pct}%`;

    const turnTime = state.gameSettings?.turnTime ?? 30;
    if (bar) {
        bar.setAttribute('aria-valuemax', String(turnTime));
        bar.setAttribute('aria-valuenow', String(state.turnSecondsRemaining));
        bar.setAttribute('aria-label', label.textContent);
    }
}

function updateTurnCountdownDisplay() {
    updateTurnTimerVisuals();
}

function startTurnCountdownSync(turnEndsAt, fallbackSeconds) {
    clearTurnCountdown();
    state.turnEndsAt = turnEndsAt ?? Date.now() + fallbackSeconds * 1000;

    const tick = () => {
        const remainingMs = Math.max(0, state.turnEndsAt - Date.now());
        applyTurnSecondsRemaining(Math.ceil(remainingMs / 1000));
        if (remainingMs <= 0) clearTurnCountdown();
    };

    tick();
    state.turnTimerId = setInterval(tick, 500);
}

function applyTurnTimingFromServer(data) {
    if (data.turnEndsAt != null) {
        startTurnCountdownSync(data.turnEndsAt, data.turnSecondsRemaining ?? 0);
        return;
    }
    if (data.turnSecondsRemaining != null) {
        applyTurnSecondsRemaining(data.turnSecondsRemaining);
    }
}

function clearEndRematchCountdown() {
    if (state.endRematchTimerId) {
        clearInterval(state.endRematchTimerId);
        state.endRematchTimerId = null;
    }
    const el = document.getElementById('end-rematch-countdown');
    if (el) el.textContent = '';
}

function renderEndRematchCountdown() {
    const el = document.getElementById('end-rematch-countdown');
    if (!el) return;
    el.textContent = tr('end.autoRematch', { seconds: state.endRematchSecondsRemaining });
}

function startEndRematchCountdown() {
    clearEndRematchCountdown();
    state.rematchRequested = false;
    state.endRematchSecondsRemaining = END_REMATCH_COUNTDOWN_SEC;
    renderEndRematchCountdown();

    state.endRematchTimerId = setInterval(() => {
        state.endRematchSecondsRemaining -= 1;
        if (state.endRematchSecondsRemaining <= 0) {
            clearEndRematchCountdown();
            requestRematch();
            return;
        }
        renderEndRematchCountdown();
    }, 1000);
}

function requestRematch() {
    clearEndRematchCountdown();
    if (state.rematchRequested) return;
    state.rematchRequested = true;
    send({ type: 'playAgain' });
}

function celebrateWin() {
    if (typeof confetti !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const endMessage = document.getElementById('end-message');
    const rect = endMessage?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;

    confetti({ position: { x, y } });
}

function setSetupSecretEditing(editing) {
    state.secretLocked = !editing;
    document.getElementById('secret-entry-fields').classList.toggle('hidden', !editing);
    document.getElementById('secret-locked').classList.toggle('hidden', editing);
    const input = document.getElementById('input-secret');
    input.disabled = !editing;
    if (editing) {
        state.setupAutoSubmitSent = false;
        document.getElementById('secret-status').textContent = tr('setup.pickAndConfirm');
        updateSetupLead();
        input.focus();
    }
}

function renderSecretChosenMessage() {
    document.getElementById('secret-chosen-message').textContent =
        tr('setup.numberChosen', { secret: state.mySecret });
}

function pauseSetupCountdownDisplay() {
    if (state.setupTimerId) {
        clearInterval(state.setupTimerId);
        state.setupTimerId = null;
    }
}

function lockSetupSecret(secret) {
    state.mySecret = secret;
    setSetupSecretEditing(false);
    renderSecretChosenMessage();
    document.getElementById('secret-status').textContent = tr('setup.confirmed');
    pauseSetupCountdownDisplay();
    updateSetupLead();
}

window.NumixApp = { onLocaleChange: refreshDynamicUi };

function send(payload) {
    if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
        showToast(tr('toast.noConnection'), 'error');
        return false;
    }
    state.ws.send(JSON.stringify(payload));
    return true;
}

function connectWebSocket() {
    return new Promise((resolve, reject) => {
        setConnectionStatus('connecting', 'connection.connecting');
        const socket = new WebSocket(WS_URL);
        state.ws = socket;

        socket.addEventListener('open', () => {
            setConnectionStatus('online', 'connection.online');
            resolve();
        });

        socket.addEventListener('message', (event) => {
            try {
                handleServerMessage(JSON.parse(event.data));
            } catch {
                showToast(tr('toast.invalidMessage'), 'error');
            }
        });

        socket.addEventListener('close', () => {
            setConnectionStatus('offline', 'connection.offline');
            showToast(tr('toast.disconnected'), 'error');
        });

        socket.addEventListener('error', () => {
            setConnectionStatus('offline', 'connection.error');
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
            state.isRoomAdmin = true;
            state.roomPassword = data.password;
            enterRoom(data.roomId);
            break;

        case 'roomJoined':
            state.isRoomAdmin = data.isRoomAdmin === true;
            if (!state.isRoomAdmin) state.roomPassword = null;
            enterRoom(data.roomId);
            break;

        case 'roomUpdate':
            applyRoomAdminFromServer(data);
            state.lastPlayers = data.players ?? [];
            renderPlayers(state.lastPlayers);
            document.getElementById('btn-ready').classList.toggle('hidden', state.lastPlayers.length !== 2);
            break;

        case 'leftRoom':
            resetLocalRoomState();
            showScreen('screen-lobby');
            send({ type: 'getRooms' });
            break;

        case 'readyAck':
            setReadyWaiting(true);
            break;

        case 'gameStart':
            state.gameSettings = data.settings;
            state.setupAutoSubmitSent = false;
            showScreen('screen-setup');
            configureDigitInputs(data.settings.digits);
            setSetupSecretEditing(true);
            startSetupSync(data.setupEndsAt, data.setupSeconds ?? data.settings?.turnTime ?? 30);
            break;

        case 'setupTick':
            if (data.setupEndsAt != null) state.setupEndsAt = data.setupEndsAt;
            else if (data.secondsRemaining != null) {
                state.setupEndsAt = Date.now() + data.secondsRemaining * 1000;
            }
            applySetupSecondsRemaining(
                data.secondsRemaining ?? Math.ceil((state.setupEndsAt - Date.now()) / 1000),
            );
            if (state.setupSecondsRemaining <= 0) {
                autoSubmitRandomSecretIfNeeded();
            }
            break;

        case 'secretConfirmed':
            state.setupAutoSubmitSent = true;
            lockSetupSecret(data.secret ?? state.mySecret);
            break;

        case 'turnStart':
            clearSetupTimer();
            showScreen('screen-game');
            state.hardUnlocked = null;
            dom.gameBoard.innerHTML = `<p class="game-board-empty">${escapeHtml(tr('game.boardEmpty'))}</p>`;
            state.mySecretVisible = false;
            renderMySecretDisplay();
            updateTurnUI(data.isMyTurn);
            applyTurnTimingFromServer(data);
            document.getElementById('attempts-left').textContent =
                data.attemptsLeft ?? formatAttemptsLeft(state.gameSettings?.maxAttempts ?? 10);
            break;

        case 'turnTick':
            if (data.isMyTurn != null) state.isMyGuessTurn = data.isMyTurn;
            if (data.turnEndsAt != null) state.turnEndsAt = data.turnEndsAt;
            applyTurnSecondsRemaining(
                data.secondsRemaining ?? Math.ceil((state.turnEndsAt - Date.now()) / 1000),
            );
            break;

        case 'turnUpdate':
            if (data.lastGuess) {
                if (isHardMode()) {
                    mergeHardUnlock(data.lastGuess);
                    renderHardUnlockBoard();
                } else {
                    if (dom.gameBoard.querySelector('.game-board-empty')) {
                        dom.gameBoard.innerHTML = '';
                    }
                    renderGuess(data.lastGuess);
                }
            }
            document.getElementById('attempts-left').textContent = String(data.attemptsLeft);
            updateTurnUI(data.isMyTurn);
            applyTurnTimingFromServer(data);
            break;

        case 'gameOver': {
            clearTurnCountdown();
            const won = data.won ?? data.winner === 'Tu';
            showScreen('screen-end');
            document.getElementById('end-message').textContent = won ? tr('end.won') : tr('end.lost');
            document.getElementById('end-secret').textContent = data.opponentSecret;
            if (won) celebrateWin();
            startEndRematchCountdown();
            break;
        }

        case 'rematch':
            clearEndRematchCountdown();
            state.rematchRequested = false;
            returnToRoom();
            break;

        case 'error':
            showError(data);
            break;

        default:
            console.warn('Unhandled message type:', data.type);
    }
}

function returnToRoom() {
    clearSetupTimer();
    clearTurnCountdown();
    state.setupAutoSubmitSent = false;
    state.mySecret = '';
    state.mySecretVisible = false;
    state.secretLocked = false;
    state.hardUnlocked = null;
    setReadyWaiting(false);
    updateRoomPasswordDisplay();
    document.getElementById('input-guess').value = '';
    document.getElementById('input-secret').value = '';
    if (state.lastPlayers.length) {
        renderPlayers(state.lastPlayers);
        document.getElementById('btn-ready').classList.toggle('hidden', state.lastPlayers.length !== 2);
    }
    showScreen('screen-room');
}

function setReadyWaiting(waiting) {
    const btn = document.getElementById('btn-ready');
    btn.disabled = waiting;
    btn.textContent = waiting ? tr('room.readyWaiting') : tr('room.ready');
}

function applyRoomAdminFromServer(data) {
    if (data.isRoomAdmin === true) {
        const wasAdmin = state.isRoomAdmin;
        state.isRoomAdmin = true;
        if (data.password) state.roomPassword = data.password;
        updateRoomPasswordDisplay();
        if (data.password && !wasAdmin) {
            showToast(tr('toast.roomAdmin'), 'info');
        }
    } else if (data.isRoomAdmin === false) {
        state.isRoomAdmin = false;
        state.roomPassword = null;
        updateRoomPasswordDisplay();
    }
}

function updateRoomPasswordDisplay() {
    const passRow = document.getElementById('room-pass-display').closest('.room-meta-row');
    const passEl = document.getElementById('room-pass-display');
    if (state.isRoomAdmin && state.roomPassword) {
        passEl.textContent = state.roomPassword;
        passRow?.classList.remove('hidden');
    } else {
        passEl.textContent = '—';
        passRow?.classList.add('hidden');
    }
}

function resetLocalRoomState() {
    state.currentRoomId = null;
    state.roomPassword = null;
    state.isRoomAdmin = false;
    state.hardUnlocked = null;
    state.gameSettings = null;
    setReadyWaiting(false);
}

function enterRoom(roomId) {
    state.currentRoomId = roomId;
    setReadyWaiting(false);
    document.getElementById('room-id-display').textContent = roomId;
    updateRoomPasswordDisplay();
    document.getElementById('btn-ready').classList.add('hidden');
    dom.playersList.innerHTML = `<p class="hint">${escapeHtml(tr('room.waitingPlayers'))}</p>`;
    showScreen('screen-room');
}

function getPlayerCount(room) {
    return typeof room.players === 'number' ? room.players : (room.players?.length ?? 0);
}

function renderLobby(rooms) {
    dom.roomList.innerHTML = '';

    if (!rooms?.length) {
        dom.roomList.innerHTML = `<p class="room-list-empty">${escapeHtml(tr('lobby.empty'))}</p>`;
        return;
    }

    const fragment = document.createDocumentFragment();

    rooms.forEach((room) => {
        const playerCount = getPlayerCount(room);
        const canJoin = playerCount < 2;
        const digits = room.settings?.digits;
        const difficulty = room.settings?.difficulty;
        const difficultyKey = difficulty ? `lobby.difficulty${difficulty.charAt(0).toUpperCase()}${difficulty.slice(1)}` : '';
        let meta = tr('lobby.players', { count: playerCount });
        if (digits) meta += ` ${tr('lobby.digitsShort', { digits })}`;
        if (difficultyKey && tr(difficultyKey) !== difficultyKey) {
            meta += ` · ${tr(difficultyKey)}`;
        }

        const item = document.createElement('article');
        item.className = 'room-item';
        item.innerHTML = `
            <div class="room-item-info">
                <span class="room-item-id" title="${escapeHtml(room.id)}">${escapeHtml(room.id)}</span>
                <span class="room-item-meta">${escapeHtml(meta)}</span>
            </div>
            <div class="room-item-actions">
                ${canJoin
            ? `<button type="button" class="btn btn--primary btn--sm btn-join-room" data-room-id="${escapeHtml(room.id)}">${escapeHtml(tr('lobby.join'))}</button>`
            : `<span class="room-item-full">${escapeHtml(tr('lobby.full'))}</span>`}
            </div>
        `;
        fragment.appendChild(item);
    });

    dom.roomList.appendChild(fragment);
}

function renderPlayers(players) {
    if (!players?.length) {
        dom.playersList.innerHTML = `<p class="hint">${escapeHtml(tr('room.waitingPlayers'))}</p>`;
        return;
    }
    dom.playersList.innerHTML = `
        <h3>${escapeHtml(tr('room.playersHeading', { count: players.length }))}</h3>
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
        state.mySecretVisible ? tr('game.hideSecret') : tr('game.showSecret'),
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

function isHardMode() {
    return state.gameSettings?.difficulty === 'hard';
}

function getGameDigits() {
    return state.gameSettings?.digits ?? 4;
}

function toneFromResult(resultTone) {
    if (resultTone === 'green') return 'green';
    if (resultTone === 'orange') return 'orange';
    return 'gray';
}

function buildDigitRow(chars, tones) {
    const row = document.createElement('div');
    row.className = 'guess-row';
    row.setAttribute('role', 'list');

    chars.forEach((digit, i) => {
        const box = document.createElement('div');
        box.className = `digit-box digit-box--${tones[i]}`;
        box.textContent = digit;
        box.setAttribute('role', 'listitem');
        row.appendChild(box);
    });

    return row;
}

function mergeHardUnlock(lastGuess) {
    const digits = getGameDigits();
    if (!state.hardUnlocked) {
        state.hardUnlocked = Array(digits).fill('*');
    }
    lastGuess.result.forEach((tone, i) => {
        if (tone === 'green') state.hardUnlocked[i] = lastGuess.guess[i];
    });
}

function renderHardUnlockBoard() {
    if (!state.hardUnlocked) return;
    dom.gameBoard.innerHTML = '';
    const tones = state.hardUnlocked.map((ch) => (ch === '*' ? 'gray' : 'green'));
    dom.gameBoard.appendChild(buildDigitRow(state.hardUnlocked, tones));
}

function renderGuess(guessData) {
    const chars = guessData.guess.split('');
    const tones = guessData.result.map((tone) => toneFromResult(tone));
    dom.gameBoard.appendChild(buildDigitRow(chars, tones));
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
    state.setupEndsAt = null;
}

function startSetupSync(setupEndsAt, fallbackSeconds) {
    clearSetupTimer();
    state.setupAutoSubmitSent = false;
    state.setupEndsAt = setupEndsAt ?? Date.now() + fallbackSeconds * 1000;

    const tick = () => {
        const remaining = Math.max(0, Math.ceil((state.setupEndsAt - Date.now()) / 1000));
        applySetupSecondsRemaining(remaining);
        if (remaining <= 0) {
            clearSetupTimer();
            autoSubmitRandomSecretIfNeeded();
        }
    };

    tick();
    state.setupTimerId = setInterval(tick, 500);
}

function updateTurnUI(isMyTurn) {
    state.isMyGuessTurn = isMyTurn;
    const indicator = document.getElementById('turn-indicator');
    const guessArea = document.getElementById('form-guess');

    if (isMyTurn) {
        indicator.textContent = tr('game.turnYours');
        indicator.classList.add('turn-indicator--mine');
        indicator.classList.remove('turn-indicator--waiting');
        guessArea.classList.remove('hidden');
    } else {
        indicator.textContent = tr('game.turnOpponent');
        indicator.classList.add('turn-indicator--waiting');
        indicator.classList.remove('turn-indicator--mine');
        guessArea.classList.add('hidden');
    }
    updateTurnCountdownDisplay();
}

function updateTurnFromDom() {
    const guessArea = document.getElementById('form-guess');
    updateTurnUI(!guessArea.classList.contains('hidden'));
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
        showToast(tr('toast.joinNeedBoth'), 'error');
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
        difficulty: document.getElementById('set-difficulty').value || 'medium',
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
    const name = document.getElementById('input-name').value.trim().slice(0, MAX_PLAYER_NAME_LENGTH);
    if (!name) {
        showToast(tr('toast.enterName'), 'error');
        return;
    }
    state.playerName = name;
    const btn = document.getElementById('btn-set-name');
    btn.disabled = true;
    try {
        await connectWebSocket();
        send({ type: 'setName', name });
    } catch {
        showToast(tr('toast.connectFailed'), 'error');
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

const lobbyPanels = document.querySelectorAll('#screen-lobby details.panel');
lobbyPanels.forEach((panel) => {
    panel.addEventListener('toggle', () => {
        if (!panel.open) return;
        lobbyPanels.forEach((other) => {
            if (other !== panel) other.open = false;
        });
    });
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

document.getElementById('btn-leave-room').addEventListener('click', () => {
    if (!state.currentRoomId) return;
    send({ type: 'leaveRoom' });
});

document.getElementById('btn-ready').addEventListener('click', () => {
    send({ type: 'ready' });
});

document.getElementById('form-secret').addEventListener('submit', (event) => {
    event.preventDefault();
    const secret = document.getElementById('input-secret').value;
    const digits = state.gameSettings?.digits ?? Number.parseInt(document.getElementById('input-secret').maxLength, 10);
    if (!isValidSecret(secret, digits)) {
        showToast(tr('toast.digitsRequired', { digits }), 'error');
        return;
    }
    state.mySecret = secret;
    state.mySecretVisible = false;
    send({ type: 'submitSecret', secret });
});

document.getElementById('btn-change-secret').addEventListener('click', () => {
    const input = document.getElementById('input-secret');
    input.value = state.mySecret;
    setSetupSecretEditing(true);
    document.getElementById('secret-status').textContent = tr('setup.pickAndConfirm');
});

document.getElementById('btn-toggle-my-secret').addEventListener('click', () => {
    toggleMySecretVisibility();
});

document.getElementById('form-guess').addEventListener('submit', (event) => {
    event.preventDefault();
    const guess = document.getElementById('input-guess').value;
    const digits = state.gameSettings?.digits ?? Number.parseInt(document.getElementById('input-guess').maxLength, 10);
    if (!isValidSecret(guess, digits)) {
        showToast(tr('toast.digitsRequired', { digits }), 'error');
        return;
    }
    send({ type: 'makeGuess', guess });
    document.getElementById('input-guess').value = '';
});

document.getElementById('btn-restart').addEventListener('click', () => {
    requestRematch();
});

refreshDynamicUi();