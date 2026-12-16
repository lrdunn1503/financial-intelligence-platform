const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");

const script = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");

const page = `<!doctype html>
<html data-api-base="">
<body>
    <form id="watchlist-form">
        <input id="stock-input">
        <button type="submit">Add Stock</button>
        <button type="button" id="refresh-watchlist">Refresh Prices</button>
    </form>
    <p id="watchlist-message"></p>
    <p id="watchlist-status"></p>
    <ul id="stock-list"></ul>
    <p id="market-status"></p>
    <p id="sp500-price"></p><p id="sp500-change"></p><p id="sp500-timestamp"></p>
    <p id="nasdaq-price"></p><p id="nasdaq-change"></p><p id="nasdaq-timestamp"></p>
    <p id="dow-price"></p><p id="dow-change"></p><p id="dow-timestamp"></p>
</body>
</html>`;

function createBrowser(savedStocks, fetchImplementation) {
    const dom = new JSDOM(page, {
        url: "http://localhost/",
        runScripts: "outside-only"
    });

    if (savedStocks !== null) {
        dom.window.localStorage.setItem("watchlist", savedStocks);
    }

    dom.window.fetch = fetchImplementation;
    dom.window.eval(script);
    return dom;
}

function successfulFetch(url) {
    const quotes = url.includes("market-overview")
        ? []
        : [{
            symbol: "MSFT",
            price: 420.25,
            changePercent: 1.5,
            providerTimestamp: 1797382800,
            dataStatus: "delayed",
            source: "Finnhub"
        }];

    return Promise.resolve({
        ok: true,
        json: async () => ({
            quotes,
            asOf: "2026-12-15T20:00:00.000Z",
            dataStatus: "delayed",
            source: "Finnhub"
        })
    });
}

function nextTurn() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

test("watchlist add/remove persists and saved entries rehydrate", async () => {
    const dom = createBrowser(null, successfulFetch);
    const { document, localStorage, Event } = dom.window;
    const input = document.getElementById("stock-input");
    input.value = "msft";
    document.getElementById("watchlist-form").dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true })
    );
    await nextTurn();

    assert.deepEqual(JSON.parse(localStorage.getItem("watchlist")), ["MSFT"]);
    assert.match(document.getElementById("stock-list").textContent, /420\.25/);
    assert.match(document.getElementById("stock-list").textContent, /1\.50%/);

    const savedValue = localStorage.getItem("watchlist");
    dom.window.close();

    const reloaded = createBrowser(savedValue, successfulFetch);
    assert.match(reloaded.window.document.getElementById("stock-list").textContent, /MSFT/);

    reloaded.window.document.querySelector("#stock-list button").click();
    await nextTurn();
    assert.deepEqual(
        JSON.parse(reloaded.window.localStorage.getItem("watchlist")),
        []
    );
    reloaded.window.close();
});

test("watchlist shows errors when quote service is unavailable", async () => {
    const fetchError = async () => {
        throw new Error("Backend unavailable");
    };
    const dom = createBrowser(JSON.stringify(["MSFT"]), fetchError);
    await nextTurn();

    const { document } = dom.window;
    assert.match(document.getElementById("watchlist-status").textContent, /Backend unavailable/);
    assert.match(document.querySelector(".stock-price").textContent, /unavailable/i);
    assert.match(document.getElementById("market-status").textContent, /Backend unavailable/);
    assert.equal(document.getElementById("sp500-price").textContent, "Unavailable");
    dom.window.close();
});
