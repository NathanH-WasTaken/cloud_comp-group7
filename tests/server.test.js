const test = require('node:test');
const assert = require('node:assert/strict');
const { Writable } = require('node:stream');
const { createServer } = require('../server.js');

async function request(options, url) {
    const server = createServer(options);
    const chunks = [];
    const response = new Writable({ write(chunk, encoding, done) { chunks.push(chunk); done(); } });
    response.writeHead = (status) => { response.status = status; return response; };
    const finished = new Promise((resolve) => response.on('finish', resolve));
    await server.listeners('request')[0]({ method: 'GET', url }, response);
    await finished;
    return { status: response.status, body: Buffer.concat(chunks).toString() };
}

test('DynamoDB mode combines every Scan page and uses the configured table', async () => {
    const calls = [];
    const response = await request({ mode: 'dynamodb', table: 'Shows', scanPage: async (input) => {
        calls.push(input);
        return calls.length === 1
            ? { Items: [{ title: 'First', genre: 'Action', description: 'One' }], LastEvaluatedKey: { title: 'First' } }
            : { Items: [{ title: 'Second', genre: 'Comedy', description: 'Two' }] };
    } }, '/api/anime');
    assert.equal(response.status, 200);
    assert.deepEqual(JSON.parse(response.body), [
            { title: 'First', genre: 'Action', description: 'One' },
            { title: 'Second', genre: 'Comedy', description: 'Two' }
    ]);
    assert.deepEqual(calls, [
        { TableName: 'Shows' },
        { TableName: 'Shows', ExclusiveStartKey: { title: 'First' } }
    ]);
});

test('DynamoDB failure returns an error without sample records', async () => {
    const response = await request({ mode: 'dynamodb', scanPage: async () => { throw new Error('AWS unavailable'); } }, '/api/anime');
    assert.equal(response.status, 502);
    assert.doesNotMatch(response.body, /Demon Slayer/);
});

test('explicit mock mode serves local records and the search page', async () => {
    const api = await request({ mode: 'mock' }, '/api/anime');
    assert.equal(api.status, 200);
    assert.ok(JSON.parse(api.body).length >= 10);
    const page = await request({ mode: 'mock' }, '/search.html');
    assert.equal(page.status, 200);
    assert.match(page.body, /Anime Search &amp; Filter/);
});

test('does not expose server files or crash on malformed paths', async () => {
    assert.equal((await request({ mode: 'mock' }, '/mock-anime.json')).status, 404);
    assert.equal((await request({ mode: 'mock' }, '/%ZZ')).status, 404);
});
