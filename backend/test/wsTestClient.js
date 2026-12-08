const WebSocket = require('ws');

class WsTestClient {
    constructor(url) {
        this.url = url;
        this.ws = null;
        this.queue = [];
        this.waiters = [];
    }

    async connect() {
        this.ws = new WebSocket(this.url);
        await new Promise((resolve, reject) => {
            this.ws.once('open', resolve);
            this.ws.once('error', reject);
        });

        this.ws.on('message', (raw) => {
            const message = JSON.parse(raw.toString());
            const waiter = this.waiters.shift();
            if (waiter) {
                waiter.resolve(message);
                return;
            }
            this.queue.push(message);
        });
    }

    send(payload) {
        this.ws.send(JSON.stringify(payload));
    }

    close() {
        if (this.ws) this.ws.close();
    }

    async waitForType(type, timeoutMs = 5000) {
        const deadline = Date.now() + timeoutMs;

        while (Date.now() < deadline) {
            const index = this.queue.findIndex((msg) => msg.type === type);
            if (index >= 0) {
                return this.queue.splice(index, 1)[0];
            }

            const remaining = deadline - Date.now();
            if (remaining <= 0) break;

            const message = await new Promise((resolve, reject) => {
                const timer = setTimeout(() => {
                    this.waiters = this.waiters.filter((w) => w.resolve !== resolve);
                    reject(new Error(`Timed out waiting for ${type}`));
                }, remaining);

                this.waiters.push({
                    resolve: (msg) => {
                        clearTimeout(timer);
                        resolve(msg);
                    },
                });
            });

            this.queue.push(message);
        }

        throw new Error(`Timed out waiting for ${type}`);
    }
}

module.exports = { WsTestClient };