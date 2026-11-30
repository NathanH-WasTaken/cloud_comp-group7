# cloud_comp-group7
Members: Nathan, Allen, David

# Rules
1. Always merge main into your branch before creating pull request with your changes (this helps avoid merge conflicts)
2. Merge main into your local branch if someone pushed their changes before starting your own changes (avoids conflicts)
3. Pull Request needs to be created to merge code to main (just as a reminder to notify people that you made changes, and helps have an update log of what changed)
4. Check that main did indeed receive your changes after merging pull request in (just a last check to ensure your changes were merged) 
![Image of checking that changes were pushed](rule_image.png)

## index.html
This is where the home page is.

## downloads.html
This is where the downloading page will be.

## gallery.html 
This is where the image gallery will be.

## style.css
This is where all styling will be.

## Anime Search & Filter

The Node server serves the existing pages and `GET /api/anime` from the same origin. `search.js` loads the records once, then applies the existing title and genre filters in the browser. Opening `search.html` as a file no longer works because it needs the API.

### Local development

Use Node.js 20 or later:

```sh
npm install
PORT=8080 AWS_DATA_MODE=mock npm start
```

Open `http://localhost:8080/search.html`. Mock mode explicitly uses `mock-anime.json`; it makes no AWS calls. Run `npm test` for the search and API tests.

To test against a real table locally, use `AWS_DATA_MODE=dynamodb` and provide a region and credentials through the normal AWS SDK credential chain (for example, an AWS profile):

```sh
PORT=8080 AWS_DATA_MODE=dynamodb AWS_REGION=us-west-2 DYNAMODB_TABLE=Anime npm start
```

Replace the example region and table name with yours. The default table name is `Anime`. The table must contain items with string `title` and `genre` attributes and a string `description` attribute; `image` is an optional URL or site-relative path. Genre values should match the options in `search.html` for filtering. The API scans all pages and returns the records as JSON. A DynamoDB error returns HTTP 502; mock records are never substituted in DynamoDB mode.

### Import the sample anime

`scripts/import-anime.js` uses the 12 records in `mock-anime.json` and derives stable `animeId` values from their titles (`Demon Slayer` becomes `demon-slayer`). The default dry-run lists all 12 candidates without contacting AWS; it does not check which items already exist.

```sh
AWS_REGION=us-west-2 DYNAMODB_TABLE=Anime node scripts/import-anime.js
```

To insert missing items, run the same script with the explicit write flag:

```sh
AWS_REGION=us-west-2 DYNAMODB_TABLE=Anime node scripts/import-anime.js --write
```

The script uses the AWS SDK's normal credential chain (`AWS_PROFILE` may be set for a named local profile). The writing identity needs `dynamodb:PutItem` on the table. Each Put is conditional on `animeId` not already existing, so reruns skip existing records without overwriting or deleting them. The summary reports inserted, skipped, and failed counts; any failed write makes the command exit nonzero. Change the environment variables if your region or table differs.

### Elastic Beanstalk

Use an Elastic Beanstalk **Node.js** environment with Node.js 20 or later. Deploy this repository as the application root; its `npm start` script runs `server.js`, which listens on the `PORT` provided by Elastic Beanstalk. Serve the pages through this application so `/api/anime` shares their origin.

Before deployment, configure a DynamoDB table and records, set `AWS_REGION` to its region and `DYNAMODB_TABLE` to its name if it is not `Anime`, and set `AWS_DATA_MODE=dynamodb` (or leave it unset, which also selects DynamoDB). Grant the Elastic Beanstalk **EC2 instance profile** IAM role `dynamodb:Scan` on that table ARN. The AWS SDK uses the role automatically; do not put AWS keys in environment variables, repository files, or frontend code. This repository does not create the table, populate it, configure the role, or deploy the application.
