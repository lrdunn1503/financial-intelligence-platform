
// Connect JavaScript to the HTML elements
const form = document.getElementById("watchlist-form");
const input = document.getElementById("stock-input");
const list = document.getElementById("stock-list");
const message = document.getElementById("watchlist-message");

// Load saved stocks or start with an empty array
let stocks = JSON.parse(localStorage.getItem("watchlist")) || [];

// Save the watchlist
function saveStocks() {
    localStorage.setItem("watchlist", JSON.stringify(stocks));
}

// Display all stocks
function renderStocks() {
    list.innerHTML = "";

    stocks.forEach(function(stock) {
        const item = document.createElement("li");
        const label = document.createElement("span");
        const button = document.createElement("button");

        label.textContent = stock;
        button.textContent = "Remove";

        button.addEventListener("click", function() {
            stocks = stocks.filter(function(symbol) {
                return symbol !== stock;
            });

            saveStocks();
            renderStocks();
        });

        item.appendChild(label);
        item.appendChild(button);
        list.appendChild(item);
    });
}

// Add a stock when the form is submitted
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

    input.value = "";
    message.textContent = "";
});

// Display saved stocks when the page loads
renderStocks();
