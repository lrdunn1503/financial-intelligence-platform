
const form = document.getElementById("watchlist-form");
const input = document.getElementById("stock-input");
const list = document.getElementById("stock-list");
const message = document.getElementById("watchlist-message");
const refreshButton = document.getElementById("refresh-watchlist");
const watchlistStatus = document.getElementById("watchlist-status");
const marketStatus = document.getElementById("market-status");
const API_BASE_URL = document.documentElement.dataset.apiBase || "";

let stocks = [];

try {
    const savedStocks = JSON.parse(localStorage.getItem("watchlist"));
    if (Array.isArray(savedStocks)) {
        stocks = [...new Set(savedStocks
            .filter((stock) => typeof stock === "string")
            .map((stock) => stock.trim().toUpperCase())
            .filter((stock) => /^[A-Z][A-Z0-9.-]{0,9}$/.test(stock)))];
    }
} catch (error) {
    console.warn("Saved watchlist could not be read.", error);
}

function saveStocks() {
    try {
        localStorage.setItem("watchlist", JSON.stringify(stocks));
    } catch (error) {
        message.textContent = "The watchlist could not be saved in this browser.";
        console.error(error);
    }
}

function renderStocks() {
    list.innerHTML = "";

    if (stocks.length === 0) {
        const item = document.createElement("li");
        item.textContent = "Your watchlist is empty.";
        list.appendChild(item);
        watchlistStatus.textContent = "Add a stock to load market prices.";
        return;
    }

    stocks.forEach(function(stock) {
        const item = document.createElement("li");
        const details = document.createElement("div");
        const symbol = document.createElement("span");
        const price = document.createElement("span");
        const change = document.createElement("span");
        const timestamp = document.createElement("span");
        const button = document.createElement("button");

        details.className = "stock-details";
        symbol.className = "stock-symbol";
        price.className = "stock-price";
        change.className = "stock-change";
        timestamp.className = "stock-timestamp";

        symbol.textContent = stock;
        price.textContent = "Loading price...";
        change.textContent = "";
        timestamp.textContent = "";

        button.textContent = "Remove";
        button.type = "button";
        button.setAttribute("aria-label", `Remove ${stock} from watchlist`);

        button.addEventListener("click", function() {
            stocks = stocks.filter(function(symbol) {
                return symbol !== stock;
            });

            saveStocks();
            renderStocks();
            refreshWatchlist();
        });

        details.appendChild(symbol);
        details.appendChild(price);
        details.appendChild(change);
        details.appendChild(timestamp);
        item.appendChild(details);
        item.appendChild(button);
        list.appendChild(item);
    });
}

form.addEventListener("submit", function(event) {
    event.preventDefault();

    const stock = input.value.trim().toUpperCase();

    if (!/^[A-Z][A-Z0-9.-]{0,9}$/.test(stock)) {
        message.textContent = "Enter a valid ticker format.";
        return;
    }

    if (stocks.includes(stock)) {
        message.textContent = "Stock already added.";
        return;
    }

    stocks.push(stock);

    saveStocks();
    renderStocks();
    refreshWatchlist();

    input.value = "";
    message.textContent = "Stock added.";
});

function formatTimestamp(unixTimestamp) {
    if (!unixTimestamp) {
        return "Provider timestamp unavailable";
    }

    return `Provider timestamp: ${new Date(unixTimestamp * 1000).toLocaleString()}`;
}

function formatDataStatus(status) {
    if (status === "live") {
        return "Live data";
    }
    if (status === "delayed") {
        return "Delayed data — may not reflect the latest market move";
    }
    if (status === "historical") {
        return "Historical data";
    }
    if (status === "demonstration") {
        return "Demonstration data";
    }
    return "Data status unavailable";
}

function setPerformanceClass(element, value) {
    element.classList.remove("positive", "negative", "neutral");
    if (value > 0) {
        element.classList.add("positive");
    } else if (value < 0) {
        element.classList.add("negative");
    } else {
        element.classList.add("neutral");
    }
}

async function refreshWatchlist() {
    if (stocks.length === 0) {
        renderStocks();
        return;
    }

    refreshButton.disabled = true;
    refreshButton.textContent = "Refreshing...";
    watchlistStatus.textContent = "Loading stock prices...";

    try {
        const response = await fetch(
            `${API_BASE_URL}/api/quotes?symbols=${encodeURIComponent(stocks.join(","))}`
        );
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Unable to retrieve stock prices.");
        }

        const quotes = new Map(
            data.quotes.map((quote) => [quote.symbol, quote])
        );

        [...list.querySelectorAll("li")].forEach((item, index) => {
            const stock = stocks[index];
            const quote = quotes.get(stock);
            if (!quote) {
                return;
            }

            const price = item.querySelector(".stock-price");
            const change = item.querySelector(".stock-change");
            const timestamp = item.querySelector(".stock-timestamp");

            if (quote.price === null) {
                price.textContent = "Price unavailable";
                change.textContent = quote.error || "Unable to retrieve this quote";
                change.className = "stock-change neutral";
                timestamp.textContent = formatTimestamp(quote.providerTimestamp);
                return;
            }

            price.textContent = `$${quote.price.toFixed(2)}`;
            if (quote.changePercent === null) {
                change.textContent = "Daily change unavailable";
                change.className = "stock-change neutral";
            } else {
                const sign = quote.changePercent >= 0 ? "+" : "";
                change.textContent = `${sign}${quote.changePercent.toFixed(2)}% today`;
                setPerformanceClass(change, quote.changePercent);
            }
            timestamp.textContent =
                `${formatDataStatus(quote.dataStatus)} · ${formatTimestamp(quote.providerTimestamp)} · Source: ${quote.source}`;
        });

        watchlistStatus.textContent =
            `${formatDataStatus(data.dataStatus)} · Updated ${new Date(data.asOf).toLocaleString()} · Source: ${data.source}`;
    } catch (error) {
        watchlistStatus.textContent = `Error: ${error.message}`;
        [...list.querySelectorAll(".stock-price")].forEach((price) => {
            price.textContent = "Price unavailable";
        });
    } finally {
        refreshButton.disabled = false;
        refreshButton.textContent = "Refresh Prices";
    }
}

async function refreshMarketOverview() {
    marketStatus.textContent = "Loading ETF proxy prices...";

    const cards = {
        SPY: ["sp500-price", "sp500-change", "sp500-timestamp"],
        QQQ: ["nasdaq-price", "nasdaq-change", "nasdaq-timestamp"],
        DIA: ["dow-price", "dow-change", "dow-timestamp"]
    };

    try {
        const response = await fetch(`${API_BASE_URL}/api/market-overview`);
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Unable to retrieve market overview.");
        }

        data.quotes.forEach((quote) => {
            const ids = cards[quote.symbol];
            if (!ids) {
                return;
            }

            const price = document.getElementById(ids[0]);
            const change = document.getElementById(ids[1]);
            const timestamp = document.getElementById(ids[2]);

            if (quote.price === null) {
                price.textContent = "Unavailable";
                change.textContent = quote.error || "Unable to retrieve quote";
                change.className = "market-change neutral";
                timestamp.textContent = formatTimestamp(quote.providerTimestamp);
                return;
            }

            price.textContent = `$${quote.price.toFixed(2)}`;
            if (quote.changePercent === null) {
                change.textContent = "Daily change unavailable";
                change.className = "market-change neutral";
            } else {
                const sign = quote.changePercent >= 0 ? "+" : "";
                change.textContent = `${sign}${quote.changePercent.toFixed(2)}% today`;
                setPerformanceClass(change, quote.changePercent);
            }
            timestamp.textContent =
                `${formatDataStatus(quote.dataStatus)} · ${formatTimestamp(quote.providerTimestamp)} · Source: ${quote.source}`;
        });

        marketStatus.textContent =
            `${formatDataStatus(data.dataStatus)} · Updated ${new Date(data.asOf).toLocaleString()} · Source: ${data.source}`;
    } catch (error) {
        marketStatus.textContent = `Error: ${error.message}`;
        Object.values(cards).forEach((ids) => {
            document.getElementById(ids[0]).textContent = "Unavailable";
            document.getElementById(ids[1]).textContent = "";
            document.getElementById(ids[2]).textContent = "";
        });
    }
}

refreshButton.addEventListener("click", refreshWatchlist);

renderStocks();
refreshMarketOverview();
refreshWatchlist();
