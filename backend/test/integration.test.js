const test = require('node:test');
const assert = require('node:assert/strict');
const { createNumixServer } = require('../numixServer');
const { WsTestClient } = require('./wsTestClient');

async function connectNamedClient(url, name) {
    const client = new WsTestClient(url);
    await client.connect();
    client.send({ type: 'setName', name });
    await client.waitForType('nameSet');
    return client;
}

async function startMatch(url, settings) {
    const p1 = await connectNamedClient(url, 'Alice');
    const p2 = await connectNamedClient(url, 'Bob');

    p1.send({ type: 'createRoom', settings });
    const created = await p1.waitForType('roomCreated');

    p2.send({ type: 'joinRoom', roomId: created.roomId, password: created.password });
    await p2.waitForType('roomJoined');
    await p1.waitForType('roomUpdate');

    p1.send({ type: 'ready' });
    await p1.waitForType('readyAck');
    p2.send({ type: 'ready' });
    await p1.waitForType('gameStart');
    await p2.waitForType('gameStart');

    p1.send({ type: 'submitSecret', secret: '1234' });
    await p1.waitForType('secretConfirmed');
    p2.send({ type: 'submitSecret', secret: '5678' });
    await p2.waitForType('secretConfirmed');

    const p1Turn = await p1.waitForType('turnStart');
    const p2Turn = await p2.waitForType('turnStart');

    return { p1, p2, p1Turn, p2Turn };
}

test('full two-player match flow', async (t) => {
    const { wss, close } = createNumixServer({ port: 0 });
    t.after(async () => {
        await close();
    });

    const url = `ws://127.0.0.1:${wss.address().port}`;
    const { p1, p2, p1Turn } = await startMatch(url, { digits: 4, maxAttempts: 10, turnTime: 30 });

    const current = p1Turn.isMyTurn ? p1 : p2;
    const other = p1Turn.isMyTurn ? p2 : p1;

    current.send({ type: 'makeGuess', guess: p1Turn.isMyTurn ? '5678' : '1234' });

    const currentWin = await current.waitForType('gameOver');
    const otherLoss = await other.waitForType('gameOver');
    assert.equal(currentWin.won, true);
    assert.equal(otherLoss.won, false);

    p1.close();
    p2.close();
});

test('single ready does not start the game', async (t) => {
    const { wss, close } = createNumixServer({ port: 0 });
    t.after(async () => {
        await close();
    });

    const url = `ws://127.0.0.1:${wss.address().port}`;
    const p1 = await connectNamedClient(url, 'Host');
    const p2 = await connectNamedClient(url, 'Guest');

    p1.send({ type: 'createRoom', settings: { digits: 4, maxAttempts: 10, turnTime: 30 } });
    const created = await p1.waitForType('roomCreated');

    p2.send({ type: 'joinRoom', roomId: created.roomId, password: created.password });
    await p2.waitForType('roomJoined');
    await p1.waitForType('roomUpdate');

    p1.send({ type: 'ready' });
    const ack = await p1.waitForType('readyAck');
    assert.equal(ack.waitingForOpponent, true);

    let unexpected = null;
    try {
        unexpected = await p1.waitForType('gameStart', 300);
    } catch {
        unexpected = null;
    }
    assert.equal(unexpected, null);

    p1.close();
    p2.close();
});

test('rejects invalid join credentials', async (t) => {
    const { wss, close } = createNumixServer({ port: 0 });
    t.after(async () => {
        await close();
    });

    const url = `ws://127.0.0.1:${wss.address().port}`;
    const late = await connectNamedClient(url, 'Late');
    late.send({ type: 'joinRoom', roomId: 'XXXXXX', password: 'wrong' });
    const err = await late.waitForType('error');
    assert.equal(err.code, 'JOIN_FAILED');
    late.close();
});

test('playAgain returns finished room to waiting', async (t) => {
    const { wss, close } = createNumixServer({ port: 0 });
    t.after(async () => {
        await close();
    });

    const url = `ws://127.0.0.1:${wss.address().port}`;
    const { p1, p2, p1Turn } = await startMatch(url, { digits: 4, maxAttempts: 10, turnTime: 30 });

    const winner = p1Turn.isMyTurn ? p1 : p2;
    const loser = p1Turn.isMyTurn ? p2 : p1;

    winner.send({ type: 'makeGuess', guess: p1Turn.isMyTurn ? '5678' : '1234' });
    await winner.waitForType('gameOver');
    await loser.waitForType('gameOver');

    winner.send({ type: 'playAgain' });
    const rematchWinner = await winner.waitForType('rematch');
    const rematchLoser = await loser.waitForType('rematch');
    assert.equal(rematchWinner.type, 'rematch');
    assert.equal(rematchLoser.type, 'rematch');

    const roomUpdate = await winner.waitForType('roomUpdate');
    assert.equal(roomUpdate.state, 'waiting');

    p1.close();
    p2.close();
});

test('turnUpdate includes lastGuess only for the player who guessed', async (t) => {
    const { wss, close } = createNumixServer({ port: 0 });
    t.after(async () => {
        await close();
    });

    const url = `ws://127.0.0.1:${wss.address().port}`;
    const { p1, p2, p1Turn } = await startMatch(url, { digits: 4, maxAttempts: 10, turnTime: 30 });

    const starter = p1Turn.isMyTurn ? p1 : p2;
    const waiter = p1Turn.isMyTurn ? p2 : p1;

    starter.send({ type: 'makeGuess', guess: '0000' });

    const guesserUpdate = await starter.waitForType('turnUpdate');
    const opponentUpdate = await waiter.waitForType('turnUpdate');

     assert.ok(guesserUpdate.lastGuess);
    assert.equal(opponentUpdate.lastGuess, undefined);

    p1.close();
    p2.close();
});

test('creator leaving promotes joiner to room admin with password', async (t) => {
    const { wss, close } = createNumixServer({ port: 0 });
    t.after(async () => {
        await close();
    });

    const url = `ws://127.0.0.1:${wss.address().port}`;
    const p1 = await connectNamedClient(url, 'Host');
    const p2 = await connectNamedClient(url, 'Guest');

    p1.send({ type: 'createRoom', settings: { digits: 4, maxAttempts: 10, turnTime: 30 } });
    const created = await p1.waitForType('roomCreated');
    p2.send({ type: 'joinRoom', roomId: created.roomId, password: created.password });
    await p2.waitForType('roomJoined');
    await p1.waitForType('roomUpdate');

    p1.send({ type: 'leaveRoom' });
    await p1.waitForType('leftRoom');

    let update = await p2.waitForType('roomUpdate');
  while (update.players.length !== 1) {
        update = await p2.waitForType('roomUpdate');
    }
    assert.equal(update.isRoomAdmin, true);
    assert.equal(update.password, created.password);
    assert.deepEqual(update.players, ['Guest']);

    p1.close();
    p2.close();
});

test('ends game when attempts are exhausted', async (t) => {
    const { wss, close } = createNumixServer({ port: 0 });
    t.after(async () => {
        await close();
    });

    const url = `ws://127.0.0.1:${wss.address().port}`;
    const { p1, p2, p1Turn } = await startMatch(url, { digits: 4, maxAttempts: 1, turnTime: 30 });

    const starter = p1Turn.isMyTurn ? p1 : p2;
    const defender = p1Turn.isMyTurn ? p2 : p1;

    starter.send({ type: 'makeGuess', guess: '0000' });
    const endStarter = await starter.waitForType('gameOver');
    const endDefender = await defender.waitForType('gameOver');

    assert.equal(endStarter.won, false);
    assert.equal(endDefender.won, true);

    p1.close();
    p2.close();
});