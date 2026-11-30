const test = require('node:test');
const assert = require('node:assert/strict');
const samples = require('../mock-anime.json');
const { prepareRecords, parseArgs, runImport } = require('../scripts/import-anime.js');

test('derives twelve unique stable IDs while preserving sample fields', () => {
    const records = prepareRecords(samples);
    assert.equal(records.length, 12);
    assert.equal(new Set(records.map((item) => item.animeId)).size, 12);
    assert.deepEqual(records[0], { animeId: 'demon-slayer', ...samples[0] });
    assert.equal(records[1].animeId, 'fullmetal-alchemist-brotherhood');
    assert.equal(records[4].animeId, 'spy-x-family');
    assert.equal(records[11].animeId, 'steins-gate');
});

test('dry-run is the default and never calls DynamoDB', async () => {
    const lines = [];
    const client = { send() { throw new Error('unexpected AWS call'); } };
    assert.equal(parseArgs([]), false);
    const result = await runImport({ client, log: (line) => lines.push(line) });
    assert.deepEqual(result, { inserted: 0, skipped: 0, failed: 0 });
    assert.ok(lines.some((line) => line.includes('demon-slayer') && line.includes('Demon Slayer')));
    assert.ok(lines.some((line) => line.includes('12 candidates')));
});

test('only --write enables writes', () => {
    assert.equal(parseArgs(['--write']), true);
    assert.throws(() => parseArgs(['--force']), /--write/);
    assert.throws(() => parseArgs(['--write', '--force']), /--write/);
});

test('conditional writes skip existing IDs and count other failures', async () => {
    const inputs = [];
    const lines = [];
    const client = { async send(command) {
        inputs.push(command.input);
        if (command.input.Item.animeId === 'demon-slayer') {
            const error = new Error('already exists');
            error.name = 'ConditionalCheckFailedException';
            throw error;
        }
        if (command.input.Item.animeId === 'steins-gate') throw new Error('network failure');
    } };
    const result = await runImport({ write: true, client, table: 'Anime', log: (line) => lines.push(line) });
    assert.deepEqual(result, { inserted: 10, skipped: 1, failed: 1 });
    assert.equal(inputs.length, 12);
    assert.deepEqual(inputs[0], {
        TableName: 'Anime',
        Item: { animeId: 'demon-slayer', ...samples[0] },
        ConditionExpression: 'attribute_not_exists(animeId)'
    });
    assert.ok(inputs.every((input) => input.ConditionExpression === 'attribute_not_exists(animeId)'));
    assert.ok(lines.some((line) => line.includes('Inserted: 10') && line.includes('Skipped: 1') && line.includes('Failed: 1')));
});
