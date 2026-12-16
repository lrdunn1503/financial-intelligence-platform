const express = require("express");
const path = require("path");
const { rateLimit } = require("express-rate-limit");

const app = express();
const PORT = process.env.PORT || 3000;
const FINNHUB_API_KEY = process.env.FINNHUB_API_KEY || "";
const DATA_STATUS = process.env.FINNHUB_DATA_STATUS || "delayed";
const CACHE_TTL_MS = 60 * 1000;
const quoteCache = new Map();
const apiRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (request, response) => {
        response.status(429).json({
            error: "Too many market data requests. Please try again later."
        });
    }
});

app.disable("x-powered-by");
app.use((request, response, next) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    response.setHeader("Cache-Control", "no-store");
    next();
});

const allowedOrigin = process.env.CORS_ALLOWED_ORIGIN;
if (allowedOrigin) {
    app.use((request, response, next) => {
        const origin = request.headers.origin;
        if (!origin || origin === allowedOrigin) {
            response.setHeader("Access-Control-Allow-Origin", allowedOrigin);
        }
        next();
    });
}

function validStatus(status) {
    return ["live", "delayed", "historical", "demonstration"].includes(status);
}

function parseSymbols(value) {
    if (typeof value !== "string" || value.trim() === "") {
        return { symbols: [], error: "Provide at least one valid ticker symbol." };
    }

    const requestedSymbols = value.split(",").map((symbol) => symbol.trim().toUpperCase());
    if (requestedSymbols.some((symbol) => !/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol))) {
        return { symbols: [], error: "One or more ticker symbols are invalid." };
    }

    const symbols = [...new Set(requestedSymbols)];
    if (symbols.length > 10) {
        return { symbols: [], error: "A maximum of 10 unique symbols is allowed." };
    }

    return { symbols, error: null };
}

async function fetchQuote(symbol) {
    const cached = quoteCache.get(symbol);
    if (cached && cached.expiresAt > Date.now()) {
        return cached.quote;
    }

    const url = new URL("https://finnhub.io/api/v1/quote");
    url.searchParams.set("symbol", symbol);
    url.searchParams.set("token", FINNHUB_API_KEY);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
            throw new Error(`Finnhub returned HTTP ${response.status}`);
        }

        const data = await response.json();
        const price = Number(data.c);
        const change = Number(data.d);
        const changePercent = Number(data.dp);
        const providerTimestamp = Number(data.t);

        if (!Number.isFinite(price) || price <= 0) {
            throw new Error(`Finnhub returned no usable quote for ${symbol}`);
        }

        const quote = {
            symbol,
            price,
            change: Number.isFinite(change) ? change : null,
            changePercent: Number.isFinite(changePercent) ? changePercent : null,
            providerTimestamp: Number.isFinite(providerTimestamp) && providerTimestamp > 0
                ? providerTimestamp
                : null,
            dataStatus: validStatus(DATA_STATUS) ? DATA_STATUS : "delayed",
            source: "Finnhub"
        };

        quoteCache.set(symbol, {
            expiresAt: Date.now() + CACHE_TTL_MS,
            quote
        });

        return quote;
    } finally {
        clearTimeout(timeout);
    }
}

async function quotesResponse(symbols) {
    const results = await Promise.allSettled(
        symbols.map((symbol) => fetchQuote(symbol))
    );

    return {
        quotes: results.map((result, index) => {
            if (result.status === "fulfilled") {
                return result.value;
            }

            return {
                symbol: symbols[index],
                price: null,
                change: null,
                changePercent: null,
                providerTimestamp: null,
                dataStatus: validStatus(DATA_STATUS) ? DATA_STATUS : "delayed",
                source: "Finnhub",
                error: "Quote unavailable"
            };
        }),
        asOf: new Date().toISOString(),
        dataStatus: validStatus(DATA_STATUS) ? DATA_STATUS : "delayed",
        source: "Finnhub"
    };
}

app.get("/api/status", (request, response) => {
    response.json({
        configured: Boolean(FINNHUB_API_KEY),
        dataStatus: validStatus(DATA_STATUS) ? DATA_STATUS : "delayed",
        source: "Finnhub"
    });
});

app.get("/api/quotes", apiRateLimit, async (request, response) => {
    if (!FINNHUB_API_KEY) {
        response.status(503).json({
            error: "FINNHUB_API_KEY is not configured on the server."
        });
        return;
    }

    const parsedSymbols = parseSymbols(request.query.symbols);
    if (parsedSymbols.error) {
        response.status(400).json({
            error: parsedSymbols.error
        });
        return;
    }

    try {
        response.json(await quotesResponse(parsedSymbols.symbols));
    } catch (error) {
        console.error(error);
        response.status(502).json({
            error: "Unable to retrieve market data."
        });
    }
});

app.get("/api/market-overview", apiRateLimit, async (request, response) => {
    if (!FINNHUB_API_KEY) {
        response.status(503).json({
            error: "FINNHUB_API_KEY is not configured on the server."
        });
        return;
    }

    try {
        response.json(await quotesResponse(["SPY", "QQQ", "DIA"]));
    } catch (error) {
        console.error(error);
        response.status(502).json({
            error: "Unable to retrieve market overview data."
        });
    }
});

app.get("/", (request, response) => {
    response.sendFile(path.join(__dirname, "index.html"));
});

app.get("/index.html", (request, response) => {
    response.sendFile(path.join(__dirname, "index.html"));
});

app.get("/style.css", (request, response) => {
    response.sendFile(path.join(__dirname, "style.css"));
});

app.get("/script.js", (request, response) => {
    response.sendFile(path.join(__dirname, "script.js"));
});

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Market Intelligence is running at http://localhost:${PORT}`);
    });
}

module.exports = app;
