const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spelling-test-'));
process.env.DATA_DIR = dataDir;

const glossary = require('../glossary.js');
const { app } = require('../server.js');

let server;
let base;

test.before(async () => {
    glossary.open(dataDir);
    server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => {
    server.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

const spelling = async () => (await fetch(`${base}/api/spelling`)).json();
const add = word => fetch(`${base}/api/spelling/words`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ word })
});
const remove = word => fetch(`${base}/api/spelling/words/${encodeURIComponent(word)}`, { method: 'DELETE' });

test('starts empty, in the shape WebForge expects', async () => {
    assert.deepStrictEqual(await spelling(), { words: [], corrections: {} });
});

test('adding is idempotent and exact-case', async () => {
    assert.strictEqual((await add('Shallan')).status, 201);
    assert.strictEqual((await add(' Shallan ')).status, 200, 'already there is still a 2xx');
    assert.strictEqual((await add('shallan')).status, 201);
    assert.deepStrictEqual((await spelling()).words, ['Shallan', 'shallan']);
    const listed = await (await fetch(`${base}/api/spelling/words`)).json();
    assert.deepStrictEqual(listed.map(w => w.word), ['Shallan', 'shallan']);
    assert.ok(!isNaN(new Date(listed[0].addedAt)));
});

test('accepts accents, apostrophes and hyphens; rejects non-words', async () => {
    for (const word of ["Ka'dar", 'naïve', 'e-reader', 'μέλι']) assert.strictEqual((await add(word)).status, 201, word);
    for (const word of ['', '  ', 'two words', '<b>', '42', 'x'.repeat(65), 7, null, ['a']]) {
        assert.strictEqual((await add(word)).status, 400, JSON.stringify(word));
    }
    for (const word of ["Ka'dar", 'naïve', 'e-reader', 'μέλι']) assert.strictEqual((await remove(word)).status, 204, word);
});

test('glossary terms count as words, once, and outlive removing the added copy', async () => {
    glossary.create({ term: 'Kaladin', definition: 'A bridgeman.' });
    await add('Kaladin');
    assert.deepStrictEqual((await spelling()).words, ['Kaladin', 'Shallan', 'shallan']);
    assert.strictEqual((await remove('Kaladin')).status, 204);
    assert.ok((await spelling()).words.includes('Kaladin'));
    assert.strictEqual((await remove('Kaladin')).status, 404);
});

test('removed words leave the list; the rest survive a reopen', async () => {
    assert.strictEqual((await remove('shallan')).status, 204);
    glossary.open(dataDir);
    assert.deepStrictEqual((await spelling()).words, ['Shallan', 'Kaladin']);
});
