'use strict';

(function () {
const STORAGE_KEY = 'numix-lang';

const translations = {
    es: {
        'lang.label': 'Idioma',
        'meta.description': 'Numix — adivina el número secreto de tu oponente',
        'connection.idle': 'Sin conectar',
        'connection.connecting': 'Conectando…',
        'connection.online': 'Conectado',
        'connection.offline': 'Desconectado — recarga la página',
        'connection.error': 'Error de conexión',
        'name.title': 'Bienvenido',
        'name.lead': 'Elige un nombre para entrar al lobby.',
        'name.label': 'Tu nombre',
        'name.placeholder': 'Ej. Ruben',
        'name.submit': 'Entrar',
        'lobby.title': 'Lobby',
        'lobby.rooms': 'Salas disponibles',
        'lobby.joinCode': 'Unirse con código',
        'lobby.roomId': 'ID de sala',
        'lobby.password': 'Contraseña',
        'lobby.join': 'Unirse',
        'lobby.create': 'Crear sala',
        'lobby.digits': 'Dígitos',
        'lobby.maxAttempts': 'Intentos máx. (0 = ∞)',
        'lobby.turnTime': 'Tiempo por turno (s)',
        'lobby.difficulty': 'Dificultad',
        'lobby.difficultyEasy': 'Fácil',
        'lobby.difficultyMedium': 'Media',
        'lobby.difficultyHard': 'Difícil',
        'lobby.createBtn': 'Crear sala',
        'room.title': 'Tu sala',
        'room.id': 'ID',
        'room.password': 'Contraseña',
        'room.hint': 'Comparte el ID y la contraseña con tu oponente.',
        'room.ready': '¡Listo!',
        'room.readyWaiting': 'Esperando oponente…',
        'room.leave': 'Salir de la sala',
        'setup.title': 'Número secreto',
        'setup.lead': 'Tienes {seconds} s para elegir tu número.',
        'setup.label': 'Tu número',
        'setup.submit': 'Confirmar',
        'setup.pickAndConfirm': 'Elige tu número y confirma.',
        'setup.waiting': 'Esperando oponente…',
        'setup.confirmed': 'Confirmado. Esperando oponente…',
        'setup.numberChosen': 'Número elegido: {secret}',
        'setup.change': 'Cambiar',
        'game.turnOpponent': 'Turno del oponente',
        'game.turnYours': '¡Tu turno!',
        'game.turnCountdownYours': 'Te quedan {seconds} s para adivinar.',
        'game.turnCountdownOpponent': 'Al oponente le quedan {seconds} s.',
        'game.yourNumber': 'Tu número',
        'game.showSecret': 'Mostrar tu número',
        'game.hideSecret': 'Ocultar tu número',
        'game.toggleTitle': 'Mostrar / ocultar',
        'game.attemptsLeft': 'Tus intentos restantes:',
        'game.boardLabel': 'Tus intentos',
        'game.boardEmpty': 'Aún no has intentado.',
        'game.guessLabel': 'Tu intento',
        'game.guessSubmit': 'Adivinar',
        'end.won': '¡Ganaste!',
        'end.lost': 'Ganó el oponente',
        'end.opponentNumber': 'El número era:',
        'end.rematch': 'Volver a la sala',
        'end.autoRematch': 'Volviendo a la sala en {seconds} s…',
        'dialog.joinTitle': 'Unirse a sala',
        'dialog.joinRoom': 'Sala',
        'dialog.cancel': 'Cancelar',
        'lobby.empty': 'No hay salas abiertas. Crea una o espera un momento.',
        'lobby.players': '{count}/2 jugadores',
        'lobby.digitsShort': '· {digits} dígitos',
        'lobby.full': 'Llena',
        'room.waitingPlayers': 'Esperando jugadores…',
        'room.playersHeading': 'Jugadores ({count}/2)',
        'toast.noConnection': 'Sin conexión con el servidor.',
        'toast.invalidMessage': 'Mensaje del servidor no válido.',
        'toast.disconnected': 'Desconectado del servidor.',
        'toast.enterName': 'Escribe un nombre.',
        'toast.roomAdmin': 'Ahora eres el anfitrión de la sala. Comparte la contraseña para que otros se unan.',
        'toast.connectFailed': 'No se pudo conectar al servidor.',
        'toast.joinNeedBoth': 'Introduce ID y contraseña.',
        'toast.digitsRequired': 'Introduce {digits} dígitos.',
        'error.UNKNOWN': 'Error desconocido',
        'error.INVALID_NAME': 'Nombre no válido.',
        'error.ALREADY_IN_ROOM': 'Ya estás en una sala.',
        'error.JOIN_FAILED': 'Sala llena, contraseña incorrecta o no existe.',
        'error.NOT_YOUR_TURN': 'No es tu turno.',
        'error.SECRET_ALREADY_SUBMITTED': 'Ya enviaste tu número.',
        'error.INVALID_SECRET': 'El secreto debe tener {digits} dígitos.',
        'error.INVALID_GUESS': 'El intento debe tener {digits} dígitos.',
        'error.INVALID_MESSAGE': 'Mensaje no válido.',
        'error.UNKNOWN_MESSAGE': 'Tipo de mensaje desconocido.',
        'error.INVALID_STATE': 'No puedes hacer eso ahora.',
    },
    en: {
        'lang.label': 'Language',
        'meta.description': 'Numix — guess your opponent’s secret number',
        'connection.idle': 'Not connected',
        'connection.connecting': 'Connecting…',
        'connection.online': 'Connected',
        'connection.offline': 'Disconnected — reload the page',
        'connection.error': 'Connection error',
        'name.title': 'Welcome',
        'name.lead': 'Pick a name to enter the lobby.',
        'name.label': 'Your name',
        'name.placeholder': 'e.g. Alex',
        'name.submit': 'Enter',
        'lobby.title': 'Lobby',
        'lobby.rooms': 'Open rooms',
        'lobby.joinCode': 'Join with code',
        'lobby.roomId': 'Room ID',
        'lobby.password': 'Password',
        'lobby.join': 'Join',
        'lobby.create': 'Create room',
        'lobby.digits': 'Digits',
        'lobby.maxAttempts': 'Max attempts (0 = ∞)',
        'lobby.turnTime': 'Turn time (s)',
        'lobby.difficulty': 'Difficulty',
        'lobby.difficultyEasy': 'Easy',
        'lobby.difficultyMedium': 'Medium',
        'lobby.difficultyHard': 'Hard',
        'lobby.createBtn': 'Create room',
        'room.title': 'Your room',
        'room.id': 'ID',
        'room.password': 'Password',
        'room.hint': 'Share the room ID and password with your opponent.',
        'room.ready': 'Ready!',
        'room.readyWaiting': 'Waiting for opponent…',
        'room.leave': 'Leave room',
        'setup.title': 'Secret number',
        'setup.lead': 'You have {seconds} s to pick your number.',
        'setup.label': 'Your number',
        'setup.submit': 'Confirm',
        'setup.pickAndConfirm': 'Pick your number and confirm.',
        'setup.waiting': 'Waiting for opponent…',
        'setup.confirmed': 'Confirmed. Waiting for opponent…',
        'setup.numberChosen': 'Number chosen: {secret}',
        'setup.change': 'Change it',
        'game.turnOpponent': "Opponent's turn",
        'game.turnYours': 'Your turn!',
        'game.turnCountdownYours': '{seconds} s left to guess.',
        'game.turnCountdownOpponent': 'Opponent has {seconds} s left.',
        'game.yourNumber': 'Your number',
        'game.showSecret': 'Show your number',
        'game.hideSecret': 'Hide your number',
        'game.toggleTitle': 'Show / hide',
        'game.attemptsLeft': 'Your attempts left:',
        'game.boardLabel': 'Your guesses',
        'game.boardEmpty': 'No guesses yet.',
        'game.guessLabel': 'Your guess',
        'game.guessSubmit': 'Guess',
        'end.won': 'You won!',
        'end.lost': 'Opponent won',
        'end.opponentNumber': 'The number was:',
        'end.rematch': 'Back to room',
        'end.autoRematch': 'Returning to room in {seconds}s…',
        'dialog.joinTitle': 'Join room',
        'dialog.joinRoom': 'Room',
        'dialog.cancel': 'Cancel',
        'lobby.empty': 'No open rooms. Create one or wait a moment.',
        'lobby.players': '{count}/2 players',
        'lobby.digitsShort': '· {digits} digits',
        'lobby.full': 'Full',
        'room.waitingPlayers': 'Waiting for players…',
        'room.playersHeading': 'Players ({count}/2)',
        'toast.noConnection': 'Not connected to the server.',
        'toast.invalidMessage': 'Invalid server message.',
        'toast.disconnected': 'Disconnected from the server.',
        'toast.enterName': 'Enter a name.',
        'toast.roomAdmin': 'You are now the room host. Share the password so others can join.',
        'toast.connectFailed': 'Could not connect to the server.',
        'toast.joinNeedBoth': 'Enter room ID and password.',
        'toast.digitsRequired': 'Enter {digits} digits.',
        'error.UNKNOWN': 'Unknown error',
        'error.INVALID_NAME': 'Invalid name.',
        'error.ALREADY_IN_ROOM': 'You are already in a room.',
        'error.JOIN_FAILED': 'Room full, wrong password, or does not exist.',
        'error.NOT_YOUR_TURN': 'Not your turn.',
        'error.SECRET_ALREADY_SUBMITTED': 'You already submitted your number.',
        'error.INVALID_SECRET': 'Secret must be {digits} digits.',
        'error.INVALID_GUESS': 'Guess must be {digits} digits.',
        'error.INVALID_MESSAGE': 'Invalid message.',
        'error.UNKNOWN_MESSAGE': 'Unknown message type.',
        'error.INVALID_STATE': 'You cannot do that right now.',
    },
};

let locale = localStorage.getItem(STORAGE_KEY) || (navigator.language?.startsWith('es') ? 'es' : 'en');
if (!translations[locale]) locale = 'es';

function interpolate(template, params = {}) {
    return template.replace(/\{(\w+)\}/g, (_, key) => String(params[key] ?? ''));
}

function t(key, params) {
    const table = translations[locale] ?? translations.es;
    const fallback = translations.es;
    const template = table[key] ?? fallback[key] ?? key;
    return interpolate(template, params);
}

function setLocale(next) {
    if (!translations[next]) return;
    locale = next;
    localStorage.setItem(STORAGE_KEY, locale);
    document.documentElement.lang = locale;
    applyI18n();
}

function applyI18n() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
        const key = el.getAttribute('data-i18n');
        const attr = el.getAttribute('data-i18n-attr');
        const value = t(key);
        if (attr) el.setAttribute(attr, value);
        else el.textContent = value;
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
        el.placeholder = t(el.getAttribute('data-i18n-placeholder'));
    });

    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
        el.title = t(el.getAttribute('data-i18n-title'));
    });

    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.content = t('meta.description');

    document.title = 'Numix';

    const langSelect = document.getElementById('lang-select');
    if (langSelect) langSelect.value = locale;

    if (typeof window.NumixApp?.onLocaleChange === 'function') {
        window.NumixApp.onLocaleChange();
    }
}

window.NumixI18n = { t, setLocale, applyI18n, getLocale: () => locale };

document.addEventListener('DOMContentLoaded', () => {
    document.documentElement.lang = locale;
    applyI18n();
    const langSelect = document.getElementById('lang-select');
    if (langSelect) {
        langSelect.addEventListener('change', () => setLocale(langSelect.value));
    }
});
})();