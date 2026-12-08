const { createNumixServer } = require('./numixServer');

const PORT = process.env.PORT || 8080;
createNumixServer({ port: PORT });

console.log(`Numix WebSocket server listening on port ${PORT}`);