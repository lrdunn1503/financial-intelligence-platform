# Financial Intelligence Platform

A responsive financial dashboard prototype with a browser-persisted watchlist,
Finnhub stock/ETF quotes, daily percentage changes, and market overview cards.

## Architecture

```text
Browser (index.html, style.css, script.js)
    -> Node.js / Express API (server.js)
        -> Finnhub quote API
```

The browser requests quotes from the same-origin Express API. The server attaches
the Finnhub API key when it calls Finnhub, then returns normalized quote fields.
The key is never embedded in or returned to the frontend. The backend serves only
the public `index.html`, `style.css`, and `script.js` files; it does not expose
`.env`, package files, `server.js`, or `node_modules`.

The watchlist is stored in this browser's `localStorage`; it is not an account,
does not synchronize across devices, and should not contain private information.

## Market data and limitations

The application uses [Finnhub](https://finnhub.io/) for stock and ETF quotes.
Finnhub plan entitlements, rate limits, permitted use, and real-time/delayed
coverage vary. Review current Finnhub terms and account details before publishing.
This project marks data as delayed by default. Set `FINNHUB_DATA_STATUS=live` only
if the account and provider terms confirm live data; the label is configuration,
not independent verification of a quote's latency.

Market overview cards use explicitly labeled ETF proxies:

- S&P 500: SPY
- Nasdaq-100: QQQ (not the full Nasdaq Composite index)
- Dow Jones Industrial Average: DIA

ETF prices are not index values. This prototype does not currently have news,
historical charts, user accounts, or S&P 500 constituent search. It does not
generate or silently substitute demonstration prices. If provider data is
unavailable, the interface shows an unavailable/error state.

The server caches successful quotes in memory for 60 seconds and accepts up to
10 unique ticker symbols per request. A per-process IP rate limit allows 60
market-data requests per 15 minutes. Both limits are in-memory: they reset when
the process restarts and are not shared across multiple server instances.

## Requirements

- Node.js 20 or newer
- npm
- A Finnhub account and API key to retrieve quotes

## Install and run locally

1. Copy `.env.example` to `.env`.
2. Set `FINNHUB_API_KEY` in `.env` to your Finnhub API key.
3. Keep `FINNHUB_DATA_STATUS=delayed` unless your subscription confirms live
   entitlement. `PORT` defaults to `3000`.
4. Install dependencies:

   ```sh
   npm install
   ```

5. Start the server:

   ```sh
   npm start
   ```

6. Open `http://localhost:3000`.

To run tests:

```sh
npm test
```

The automated tests use mocked Finnhub responses and do not require a Finnhub
account or make live provider requests. They verify API response handling,
validation, caching, rate limiting, protected static paths, and watchlist behavior.
Without a configured key, the site still loads but quote endpoints return HTTP
503 and the interface displays an error instead of sample prices.

Do not place a private key in `index.html`, `script.js`, or any other browser
asset. `.env*` files are ignored by Git except the safe, empty `.env.example`.
Never commit a real key. If a key has been exposed, revoke it with Finnhub and
create a replacement.

## Deployment

GitHub Pages can serve the static frontend but cannot run this backend or securely
hold the Finnhub key. Deploy `server.js` to a Node-compatible service (or adapt it
to a serverless function) and configure these environment variables there:

- `FINNHUB_API_KEY` — secret from Finnhub.
- `FINNHUB_DATA_STATUS` — `delayed` by default; use `live` only when entitled.
- `PORT` — optional; many hosting services set this automatically.
- `CORS_ALLOWED_ORIGIN` — optional exact frontend origin when frontend and API
  have different origins.

For a separate frontend/API deployment, set `data-api-base` on the `<html>`
element in `index.html` to the API's HTTPS origin. CORS controls which browser
origins can read responses; it is not authentication and does not prevent direct
API calls. The built-in in-memory rate limit is a basic portfolio-project guard,
not a substitute for shared/distributed limiting, authentication, or provider
quota controls in a public production service. When deploying behind a reverse
proxy, configure Express to trust only the hosting provider's proxy chain before
relying on client-IP rate limits.
