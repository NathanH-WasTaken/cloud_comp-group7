const test = require('node:test');
const assert = require('node:assert/strict');
const { Writable } = require('node:stream');
const { createServer } = require('../server.js');
const mockAnime = require('../mock-anime.json');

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
    const failure = new Error('Requested resource not found');
    failure.name = 'ResourceNotFoundException';
    failure.$metadata = { httpStatusCode: 400 };
    failure.secret = 'do-not-log';
    const logged = [];
    const originalConsoleError = console.error;
    console.error = (...args) => logged.push(args);
    let response;
    try {
        response = await request({ mode: 'dynamodb', table: 'Shows', scanPage: async () => { throw failure; } }, '/api/anime');
    } finally {
        console.error = originalConsoleError;
    }
    assert.equal(response.status, 502);
    assert.doesNotMatch(response.body, /Demon Slayer/);
    assert.deepEqual(JSON.parse(response.body), { error: 'Unable to load anime' });
    assert.match(JSON.stringify(logged), /ResourceNotFoundException/);
    assert.match(JSON.stringify(logged), /httpStatusCode.*400/);
    assert.doesNotMatch(JSON.stringify(logged), /do-not-log/);
});

test('explicit mock mode serves local records and the search page', async () => {
    const api = await request({ mode: 'mock' }, '/api/anime');
    assert.equal(api.status, 200);
    assert.ok(JSON.parse(api.body).length >= 10);
    const page = await request({ mode: 'mock' }, '/search.html');
    assert.equal(page.status, 200);
    assert.match(page.body, /Anime Search &amp; Filter/);
});

test('AWS_DATA_MODE=mock returns mock records without AWS region or credentials', async () => {
    const names = ['AWS_DATA_MODE', 'ANIME_DATA_SOURCE', 'AWS_REGION', 'AWS_DEFAULT_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN', 'AWS_PROFILE'];
    const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
    try {
        for (const name of names) delete process.env[name];
        process.env.AWS_DATA_MODE = 'mock';
        const response = await request({}, '/api/anime');
        assert.equal(response.status, 200);
        assert.deepEqual(JSON.parse(response.body), mockAnime);
    } finally {
        for (const name of names) {
            if (saved[name] === undefined) delete process.env[name];
            else process.env[name] = saved[name];
        }
    }
});

test('does not expose server files or crash on malformed paths', async () => {
    assert.equal((await request({ mode: 'mock' }, '/mock-anime.json')).status, 404);
    assert.equal((await request({ mode: 'mock' }, '/%ZZ')).status, 404);
});
