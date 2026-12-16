const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { after, before, test } = require("node:test");

process.env.FINNHUB_API_KEY = "test-only-secret";
process.env.FINNHUB_DATA_STATUS = "delayed";

const app = require("../server");
const originalFetch = global.fetch;
let server;
let baseUrl;
let providerRequests = 0;

global.fetch = async (input, options) => {
    const url = new URL(input);
    if (url.hostname !== "finnhub.io") {
        return originalFetch(input, options);
    }

    providerRequests += 1;
    assert.equal(url.searchParams.get("token"), process.env.FINNHUB_API_KEY);
    const symbol = url.searchParams.get("symbol");

    if (symbol === "FAIL") {
        return { ok: false, status: 500 };
    }
    if (symbol === "INVALID") {
        return {
            ok: true,
            json: async () => ({ c: 0, d: 0, dp: 0, t: 0 })
        };
    }

    const changes = { SPY: 0.4, QQQ: -0.2, DIA: 0.1 };
    return {
        ok: true,
        json: async () => ({
            c: 100 + symbol.length,
            d: 1.25,
            dp: changes[symbol] ?? 1.25,
            t: 1797382800
        })
    };
};

before(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
    });
    global.fetch = originalFetch;
});

test("market overview returns labeled proxy quote data with timestamp and status", async () => {
    const response = await originalFetch(`${baseUrl}/api/market-overview`);
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(data.quotes.map((quote) => quote.symbol), ["SPY", "QQQ", "DIA"]);
    assert.equal(data.quotes[0].price, 103);
    assert.equal(data.quotes[1].changePercent, -0.2);
    assert.equal(data.dataStatus, "delayed");
    assert.ok(data.quotes[0].providerTimestamp);
    assert.ok(data.asOf);
    assert.equal(JSON.stringify(data).includes("test-only-secret"), false);
});

test("quote endpoint returns real-provider-shaped quote data", async () => {
    const response = await originalFetch(`${baseUrl}/api/quotes?symbols=AAPL,MSFT`);
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(data.quotes.map((quote) => quote.symbol), ["AAPL", "MSFT"]);
    assert.equal(data.quotes[0].price, 104);
    assert.equal(data.quotes[0].source, "Finnhub");
    assert.equal(data.quotes[0].dataStatus, "delayed");
});

test("successful quotes are served from the 60-second server cache", async () => {
    const first = await originalFetch(`${baseUrl}/api/quotes?symbols=CACHE`);
    const requestCount = providerRequests;
    const second = await originalFetch(`${baseUrl}/api/quotes?symbols=CACHE`);

    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(providerRequests, requestCount);
});

test("invalid ticker syntax, repeated query values, and excessive symbols are rejected", async () => {
    const invalid = await originalFetch(`${baseUrl}/api/quotes?symbols=AAPL,%24BAD`);
    const repeated = await originalFetch(`${baseUrl}/api/quotes?symbols=AAPL&symbols=MSFT`);
    const excessive = await originalFetch(
        `${baseUrl}/api/quotes?symbols=A,B,C,D,E,F,G,H,I,J,K`
    );

    assert.equal(invalid.status, 400);
    assert.match((await invalid.json()).error, /invalid/i);
    assert.equal(repeated.status, 400);
    assert.equal(excessive.status, 400);
});

test("provider failures are reported per ticker without fabricated prices", async () => {
    const failedProvider = await originalFetch(`${baseUrl}/api/quotes?symbols=FAIL`);
    const noQuote = await originalFetch(`${baseUrl}/api/quotes?symbols=INVALID`);
    const failedData = await failedProvider.json();
    const noQuoteData = await noQuote.json();

    assert.equal(failedProvider.status, 200);
    assert.equal(failedData.quotes[0].price, null);
    assert.equal(failedData.quotes[0].error, "Quote unavailable");
    assert.equal(noQuoteData.quotes[0].price, null);
});

test("backend only serves the public page and assets", async () => {
    for (const resource of [
        "/.env",
        "/.env.example",
        "/server.js",
        "/package.json",
        "/package-lock.json",
        "/node_modules/express/package.json"
    ]) {
        const response = await originalFetch(`${baseUrl}${resource}`);
        assert.equal(response.status, 404, `${resource} should not be served`);
    }

    const script = await originalFetch(`${baseUrl}/script.js`);
    const scriptText = await script.text();
    assert.equal(script.status, 200);
    assert.equal(scriptText.includes("test-only-secret"), false);
    assert.equal(fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8")
        .includes("FINNHUB_API_KEY"), false);
});

test("market API rate limit returns HTTP 429", async () => {
    const firstRequest = await originalFetch(`${baseUrl}/api/market-overview`);
    assert.equal(firstRequest.status, 200);
    assert.ok(firstRequest.headers.get("ratelimit"));

    let response;
    for (let request = 0; request < 60; request += 1) {
        response = await originalFetch(`${baseUrl}/api/market-overview`);
    }

    assert.equal(response.status, 429);
    assert.match((await response.json()).error, /too many/i);
    assert.ok(providerRequests > 0);
});
