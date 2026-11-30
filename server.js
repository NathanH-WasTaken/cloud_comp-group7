const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

const mockAnime = require('./mock-anime.json');
const root = __dirname;
const publicFiles = new Set(['index.html', 'search.html', 'gallery.html', 'downloads.html', 'search.js', 'style.css']);

function dynamoScan() {
    const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
    const { DynamoDBDocumentClient, ScanCommand } = require('@aws-sdk/lib-dynamodb');
    const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));
    return (input) => client.send(new ScanCommand(input));
}

function createServer({ mode = process.env.AWS_DATA_MODE || 'dynamodb', table = process.env.DYNAMODB_TABLE || 'Anime', scanPage } = {}) {
    if (mode !== 'mock' && mode !== 'dynamodb') {
        throw new Error('AWS_DATA_MODE must be mock or dynamodb');
    }
    const scan = mode === 'dynamodb' ? (scanPage || dynamoScan()) : null;

    return http.createServer(async (request, response) => {
        const pathname = new URL(request.url, 'http://localhost').pathname;
        if (request.method !== 'GET') {
            response.writeHead(405).end();
            return;
        }

        if (pathname === '/api/anime') {
            try {
                let records;
                if (mode === 'mock') {
                    records = mockAnime;
                } else {
                    records = [];
                    let key;
                    do {
                        const page = await scan({ TableName: table, ...(key ? { ExclusiveStartKey: key } : {}) });
                        records.push(...(page.Items || []));
                        key = page.LastEvaluatedKey;
                    } while (key);
                }
                response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                response.end(JSON.stringify(records));
            } catch (error) {
                console.error('Anime API load failed:', {
                    error: error.name || 'Error',
                    code: error.code,
                    httpStatusCode: error.$metadata?.httpStatusCode,
                    region: process.env.AWS_REGION || '(SDK default)',
                    table
                });
                response.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
                response.end(JSON.stringify({ error: 'Unable to load anime' }));
            }
            return;
        }

        let relativePath;
        try {
            relativePath = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
        } catch {
            response.writeHead(404).end();
            return;
        }
        if (!publicFiles.has(relativePath) && !/^download_images\/[A-Za-z0-9_-]+\.jpg$/.test(relativePath)) {
            response.writeHead(404).end();
            return;
        }
        try {
            const body = await fs.readFile(path.join(root, relativePath));
            const type = relativePath.endsWith('.html') ? 'text/html' : relativePath.endsWith('.js') ? 'text/javascript' : relativePath.endsWith('.css') ? 'text/css' : 'image/jpeg';
            response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
            response.end(body);
        } catch (error) {
            if (error.code !== 'ENOENT') console.error('Static file error:', error);
            response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
        }
    });
}

if (require.main === module) {
    const port = Number(process.env.PORT || 8080);
    createServer().listen(port, () => console.log(`Listening on port ${port}`));
}

module.exports = { createServer };
