const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

const mockAnime = require('./mock-anime.json');
const root = __dirname;
const publicFiles = new Set(['index.html', 'search.html', 'gallery.html', 'downloads.html', 'gallery.js', 'search.js', 'style.css']);

function dynamoScan() {
    const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
    const { DynamoDBDocumentClient, ScanCommand } = require('@aws-sdk/lib-dynamodb');
    const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));
    return (input) => client.send(new ScanCommand(input));
}

const REGION = process.env.AWS_REGION || "us-east-2";
const BUCKET = process.env.S3_BUCKET || "group7-anime-downloads";
const MAX_BODY_BYTES = 900 * 1024;
const IMAGE_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function dynamoPut(){
    const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
    const {
      DynamoDBDocumentClient,
      PutCommand,
    } = require("@aws-sdk/lib-dynamodb");
    const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));
    return (input) => client.send(new PutCommand(input));
}

function s3Upload(){
    const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
    const client = new S3Client({ region: REGION });
    return (input) => client.send(new PutObjectCommand(input));
}

function makeAnimeId(title) {
    return title
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, '');
}

function readBody(request) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        request.on("data", (chunk) => {
          size += chunk.length;
          if (size > MAX_BODY_BYTES) reject(new Error("Body too large"));
          else chunks.push(chunk);
        });
        request.on('end', () => resolve(Buffer.concat(chunks).toString()));
        request.on('error', reject);
    });
}

function sendJson(response, status, body) {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(body));
}

function createServer({ mode = process.env.AWS_DATA_MODE || 'dynamodb', table = process.env.DYNAMODB_TABLE || 'Anime', scanPage, putItem, uploadObject } = {}) {
    if (mode !== 'mock' && mode !== 'dynamodb') {
        throw new Error('AWS_DATA_MODE must be mock or dynamodb');
    }
    const scan = mode === 'dynamodb' ? (scanPage || dynamoScan()) : null;

    let put = putItem;
    let upload = uploadObject;

    async function addAnime(request, response) {
      if (mode !== "dynamodb") {
        sendJson(response, 501, { error: "Adding anime needs DynamoDB mode" });
        return;
      }
      let data;
      try {
        data = JSON.parse(await readBody(request)) || {};
      } catch {
        sendJson(response, 400, { error: "Invalid request" });
        return;
      }
      const title = String(data.title || "").trim();
      const genre = String(data.genre || "").trim();
      const description = String(data.description || "").trim();
      const extension = IMAGE_TYPES[data.imageType];
      const animeId = makeAnimeId(title);
      if (!animeId || !genre || !description || !extension || !data.imageData) {
        sendJson(response, 400, { error: "Missing or invalid fields" });
        return;
      }
      const key = `galleryImages/${animeId}.${extension}`;
      const record = {
        animeId,
        title,
        genre,
        description,
        image: `https://${BUCKET}.s3.${REGION}.amazonaws.com/${key}`,
      };
      try {
        put = put || dynamoPut();
        upload = upload || s3Upload();
        // Saved first so an existing anime is never overwritten
        await put({
          TableName: table,
          Item: record,
          ConditionExpression: "attribute_not_exists(animeId)",
        });
        await upload({
          Bucket: BUCKET,
          Key: key,
          Body: Buffer.from(data.imageData, "base64"),
          ContentType: data.imageType,
        });
        sendJson(response, 201, record);
      } catch (error) {
        if (error.name === "ConditionalCheckFailedException") {
          sendJson(response, 409, { error: "Anime already exists" });
          return;
        }
        console.error("Anime add failed:", error.name || "Error");
        sendJson(response, 502, { error: "Unable to add anime" });
      }
    }

    return http.createServer(async (request, response) => {
        const pathname = new URL(request.url, 'http://localhost').pathname;
        if (request.method === "POST" && pathname === "/api/anime") {
            await addAnime(request, response);
            return;
        }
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
