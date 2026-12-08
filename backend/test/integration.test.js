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
    assert.equal(currentWin.winner, 'Tu');
    assert.equal(otherLoss.winner, 'Oponente');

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
    assert.equal(err.type, 'error');
    late.close();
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

    assert.equal(endStarter.winner, 'Oponente');
    assert.equal(endDefender.winner, 'Tu');

    p1.close();
    p2.close();
});