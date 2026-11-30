const samples = require('../mock-anime.json');

function prepareRecords(records) {
    const ids = new Set();
    return records.map((record) => {
        const animeId = record.title.normalize('NFKD').toLowerCase()
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
        if (!animeId || ids.has(animeId)) throw new Error(`Invalid or duplicate animeId for ${record.title}`);
        ids.add(animeId);
        return { animeId, ...record };
    });
}

function parseArgs(args) {
    if (args.length === 0) return false;
    if (args.length === 1 && args[0] === '--write') return true;
    throw new Error('Usage: node scripts/import-anime.js [--write]');
}

async function runImport({ write = false, client, table = process.env.DYNAMODB_TABLE || 'Anime', region = process.env.AWS_REGION || 'us-west-2', log = console.log } = {}) {
    const records = prepareRecords(samples);
    const counts = { inserted: 0, skipped: 0, failed: 0 };

    if (!write) {
        log(`Dry run: ${records.length} candidates for ${table} in ${region}`);
        for (const record of records) log(`Would import: ${record.animeId} — ${record.title}`);
    } else {
        const { PutCommand, DynamoDBDocumentClient } = require('@aws-sdk/lib-dynamodb');
        const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
        const db = client || DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
        for (const record of records) {
            try {
                await db.send(new PutCommand({
                    TableName: table,
                    Item: record,
                    ConditionExpression: 'attribute_not_exists(animeId)'
                }));
                counts.inserted++;
            } catch (error) {
                if (error.name === 'ConditionalCheckFailedException') {
                    counts.skipped++;
                } else {
                    counts.failed++;
                    log(`Failed: ${record.animeId} (${error.name || 'Error'})`);
                }
            }
        }
    }

    log(`Inserted: ${counts.inserted}, Skipped: ${counts.skipped}, Failed: ${counts.failed}`);
    return counts;
}

if (require.main === module) {
    try {
        const write = parseArgs(process.argv.slice(2));
        runImport({ write }).then(({ failed }) => {
            if (failed) process.exitCode = 1;
        }).catch((error) => {
            console.error(error.message);
            process.exitCode = 1;
        });
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}

module.exports = { prepareRecords, parseArgs, runImport };
