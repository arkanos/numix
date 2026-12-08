const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const docsDir = path.resolve(__dirname, '../../docs');
const html = fs.readFileSync(path.join(docsDir, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(docsDir, 'script.js'), 'utf8');

const idRegex = /id="([^"]+)"/g;
const htmlIds = new Set();
let match;
while ((match = idRegex.exec(html)) !== null) {
    htmlIds.add(match[1]);
}

const scriptIdRegex = /getElementById\('([^']+)'\)/g;
const scriptIds = new Set();
while ((match = scriptIdRegex.exec(script)) !== null) {
    scriptIds.add(match[1]);
}

test('every DOM id referenced in script.js exists in index.html', () => {
    const missing = [...scriptIds].filter((id) => !htmlIds.has(id));
    assert.deepEqual(missing, [], `Missing ids in HTML: ${missing.join(', ')}`);
});

test('game and lobby forms are present in HTML', () => {
    for (const id of ['form-name', 'form-guess', 'form-secret', 'form-create-room', 'form-join-code', 'form-join-dialog']) {
        assert.ok(htmlIds.has(id), `expected ${id}`);
    }
});