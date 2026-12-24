

const API_STATS = "/api/stats";
const API_ALERTS = "/api/alerts?limit=500";
const API_SIMULATE = "/api/simulate?n=50";

let allAlerts = [];
let activeSeverity = "All";

// DOM elements
const rowsElement = document.getElementById("rows");
const searchInput = document.getElementById("searchInput");
const clearSearchButton = document.getElementById("clearSearch");
const typeFilter = document.getElementById("typeFilter");
const clearFiltersButton = document.getElementById("clearFilters");
const severityButtons = document.querySelectorAll(".severity-filter");
const simulateButton = document.getElementById("sim");
const refreshButton = document.getElementById("refreshBtn");



document.addEventListener("DOMContentLoaded", () => {

    refreshDashboard();

    // Automatically refresh every 5 seconds
    setInterval(refreshDashboard, 5000);

    // Search input
    if (searchInput) {
        searchInput.addEventListener("input", () => {
            updateClearSearchButton();
            applyFilters();
        });
    }

    // Event type filter
    if (typeFilter) {
        typeFilter.addEventListener("change", applyFilters);
    }

    // Clear search
    if (clearSearchButton) {
        clearSearchButton.addEventListener("click", () => {
            searchInput.value = "";
            updateClearSearchButton();
            applyFilters();
            searchInput.focus();
        });
    }

    // Reset all filters
    if (clearFiltersButton) {
        clearFiltersButton.addEventListener("click", resetFilters);
    }

    // Severity filter buttons
    severityButtons.forEach(button => {
        button.addEventListener("click", () => {

            activeSeverity = button.dataset.severity;

            severityButtons.forEach(item => {
                const isActive = item === button;

                item.classList.toggle("active", isActive);
                item.setAttribute("aria-pressed", String(isActive));
            });

            applyFilters();
        });
    });

    // Refresh button
    if (refreshButton) {
        refreshButton.addEventListener("click", refreshDashboard);
    }

    // Simulate events button
    if (simulateButton) {
        simulateButton.addEventListener("click", simulateEvents);
    }

    // Initialise sidebar
    initialiseSidebar();
});


// ============================================
// SIDEBAR NAVIGATION / ACTIVE SELECTION
// ============================================

function initialiseSidebar() {

    const sidebarLinks = document.querySelectorAll(".sidebar-link");

    sidebarLinks.forEach(button => {

        button.addEventListener("click", () => {

            // Remove active state from all sidebar buttons
            sidebarLinks.forEach(item => {
                item.classList.remove("active");
            });

            // Highlight the selected button
            button.classList.add("active");

            // Get selected section
            const selectedPage = button.dataset.page;

            console.log("Selected sidebar item:", selectedPage);

        });

    });

}


// ============================================
// REFRESH DASHBOARD DATA
// ============================================

async function refreshDashboard() {

    try {

        const [statsResponse, alertsResponse] = await Promise.all([
            fetch(API_STATS),
            fetch(API_ALERTS)
        ]);

        if (!statsResponse.ok || !alertsResponse.ok) {
            throw new Error("Unable to retrieve dashboard data.");
        }

        const stats = await statsResponse.json();
        const alertsData = await alertsResponse.json();

        // Support either an array or an object containing alerts
        allAlerts = Array.isArray(alertsData)
            ? alertsData
            : (alertsData.alerts || []);

        updateStatistics(stats);
        updateSeverityCounts();
        applyFilters();

        updateConnectionStatus(true);
        updateLastUpdated();

    } catch (error) {

        console.error("Dashboard refresh error:", error);

        updateConnectionStatus(false);

        if (allAlerts.length === 0) {
            showEmptyMessage(
                "Unable to load alerts. Please check your backend connection."
            );
        }
    }
}


// ============================================
// UPDATE STATISTICS
// ============================================

function updateStatistics(stats) {

    const totalEvents = getStatValue(
        stats,
        ["events processed", "events_processed", "events", "total_events"],
        0
    );

    const totalAlerts = getStatValue(
        stats,
        ["alerts", "total_alerts"],
        0
    );

    const critical = getStatValue(stats, ["critical"], 0);
    const high = getStatValue(stats, ["high"], 0);
    const medium = getStatValue(stats, ["medium"], 0);
    const low = getStatValue(stats, ["low"], 0);

    setText("totalEvents", formatNumber(totalEvents));
    setText("totalAlerts", formatNumber(totalAlerts));
    setText("criticalEvents", formatNumber(critical));
    setText("highEvents", formatNumber(high));

    setText("severityTotal", formatNumber(totalAlerts));

    setText("criticalCount", formatNumber(critical));
    setText("highCount", formatNumber(high));
    setText("mediumCount", formatNumber(medium));
    setText("lowCount", formatNumber(low));

    // Update severity distribution bars
    updateProgressBar("criticalBar", critical, totalAlerts);
    updateProgressBar("highBar", high, totalAlerts);
    updateProgressBar("mediumBar", medium, totalAlerts);
    updateProgressBar("lowBar", low, totalAlerts);
}


// Get the first available matching property
function getStatValue(object, possibleKeys, defaultValue = 0) {

    for (const key of possibleKeys) {

        if (object && object[key] !== undefined && object[key] !== null) {
            return Number(object[key]) || 0;
        }
    }

    return defaultValue;
}


// Update text content safely
function setText(elementId, value) {

    const element = document.getElementById(elementId);

    if (element) {
        element.textContent = value;
    }
}


// Format numbers
function formatNumber(number) {
    return Number(number || 0).toLocaleString();
}


// Update progress bar
function updateProgressBar(elementId, value, total) {

    const element = document.getElementById(elementId);

    if (!element) return;

    const percentage = total > 0
        ? (Number(value) / Number(total)) * 100
        : 0;

    element.style.width = `${Math.min(percentage, 100)}%`;
}


// ============================================
// UPDATE SEVERITY FILTER COUNTS
// ============================================

function updateSeverityCounts() {

    const counts = {
        All: allAlerts.length,
        Critical: 0,
        High: 0,
        Medium: 0,
        Low: 0
    };

    allAlerts.forEach(alert => {

        const severity = normaliseSeverity(alert.severity);

        if (Object.prototype.hasOwnProperty.call(counts, severity)) {
            counts[severity]++;
        }
    });

    setText("countAll", counts.All);
    setText("countCritical", counts.Critical);
    setText("countHigh", counts.High);
    setText("countMedium", counts.Medium);
    setText("countLow", counts.Low);
}


// ============================================
// SEARCH AND FILTERING
// ============================================

function applyFilters() {

    if (!searchInput || !typeFilter) return;

    const searchTerm = searchInput.value.trim().toLowerCase();
    const selectedType = typeFilter.value;

    const filteredAlerts = allAlerts.filter(alert => {

        // Severity filter
        const severity = normaliseSeverity(alert.severity);

        const matchesSeverity =
            activeSeverity === "All" ||
            severity === activeSeverity;

        // Event type filter
        const kind = String(alert.kind || "").toLowerCase();
        const label = String(alert.label || "").toLowerCase();

        const matchesType =
            selectedType === "All" ||
            (
                selectedType === "Anomaly" &&
                (
                    kind.includes("anomaly") ||
                    label.includes("anomaly")
                )
            ) ||
            (
                selectedType === "Classified" &&
                !(
                    kind.includes("anomaly") ||
                    label.includes("anomaly")
                )
            );

        // Search across relevant alert fields
        const searchableText = [
            alert.ts,
            alert.label,
            alert.kind,
            alert.severity,
            alert.explanation,
            alert.confidence,
            alert.score
        ]
        .map(value => {

            return typeof value === "object" && value !== null
                ? JSON.stringify(value)
                : String(value ?? "");

        })
        .join(" ")
        .toLowerCase();

        const matchesSearch = searchableText.includes(searchTerm);

        return matchesSeverity && matchesType && matchesSearch;

    });

    renderAlerts(filteredAlerts);
    updateFilterInformation(filteredAlerts.length);
}


// ============================================
// NORMALISE SEVERITY VALUES
// ============================================

function normaliseSeverity(value) {

    const severity = String(value || "").trim().toLowerCase();

    if (severity === "critical") return "Critical";
    if (severity === "high") return "High";
    if (severity === "medium") return "Medium";
    if (severity === "low") return "Low";

    return severity
        ? severity.charAt(0).toUpperCase() + severity.slice(1)
        : "Unknown";
}


// ============================================
// DISPLAY ALERTS
// ============================================

function renderAlerts(alerts) {

    if (!rowsElement) return;

    rowsElement.innerHTML = "";

    if (!alerts || alerts.length === 0) {

        showEmptyMessage(
            "No alerts match your search or selected filters."
        );

        return;
    }

    alerts.forEach(alert => {

        const row = document.createElement("tr");

        const timestamp = formatTimestamp(alert.ts);
        const severity = normaliseSeverity(alert.severity);
        const severityClass = severity.toLowerCase();

        const label = alert.label || "Unclassified Event";
        const kind = alert.kind || "Security Event";
        const confidence = formatConfidence(alert.confidence);

        const explanation = alert.explanation
            ? (
                typeof alert.explanation === "string"
                    ? alert.explanation
                    : JSON.stringify(alert.explanation)
            )
            : "No explanation available.";

        // Timestamp
        const timeCell = document.createElement("td");
        timeCell.textContent = timestamp;

        // Severity
        const severityCell = document.createElement("td");
        const severityBadge = document.createElement("span");

        severityBadge.className = `severity-badge ${severityClass}`;
        severityBadge.textContent = severity;

        severityCell.appendChild(severityBadge);

        // Event classification
        const eventCell = document.createElement("td");

        const eventName = document.createElement("div");
        eventName.className = "event-name";
        eventName.textContent = label;

        const eventKind = document.createElement("div");
        eventKind.className = "event-kind";
        eventKind.textContent = kind;

        eventCell.appendChild(eventName);
        eventCell.appendChild(eventKind);

        // Confidence
        const confidenceCell = document.createElement("td");
        confidenceCell.className = "confidence-cell";
        confidenceCell.textContent = confidence;

        // Explanation
        const explanationCell = document.createElement("td");
        explanationCell.className = "explanation-cell";
        explanationCell.textContent = explanation;

        row.appendChild(timeCell);
        row.appendChild(severityCell);
        row.appendChild(eventCell);
        row.appendChild(confidenceCell);
        row.appendChild(explanationCell);

        rowsElement.appendChild(row);

    });
}


// ============================================
// FORMAT TIMESTAMP
// ============================================

function formatTimestamp(timestamp) {

    if (!timestamp) return "N/A";

    let date;

    // Support Unix timestamps in seconds
    if (typeof timestamp === "number") {

        date = new Date(
            timestamp < 1000000000000
                ? timestamp * 1000
                : timestamp
        );

    } else {

        date = new Date(timestamp);

        // Support numeric timestamps returned as strings
        if (!Number.isNaN(Number(timestamp)) && String(timestamp).trim() !== "") {

            const numericTimestamp = Number(timestamp);

            date = new Date(
                numericTimestamp < 1000000000000
                    ? numericTimestamp * 1000
                    : numericTimestamp
            );
        }
    }

    if (Number.isNaN(date.getTime())) {
        return String(timestamp);
    }

    return date.toLocaleString();
}


// ============================================
// FORMAT CONFIDENCE
// ============================================

function formatConfidence(value) {

    if (value === undefined || value === null || value === "") {
        return "N/A";
    }

    const number = Number(value);

    if (Number.isNaN(number)) {
        return String(value);
    }

    // Convert decimal confidence into percentage
    if (number >= 0 && number <= 1) {
        return `${(number * 100).toFixed(1)}%`;
    }

    return `${number.toFixed(1)}%`;
}


// ============================================
// EMPTY TABLE MESSAGE
// ============================================

function showEmptyMessage(message) {

    if (!rowsElement) return;

    rowsElement.innerHTML = "";

    const row = document.createElement("tr");
    const cell = document.createElement("td");

    cell.colSpan = 5;
    cell.className = "empty-state";
    cell.textContent = message;

    row.appendChild(cell);
    rowsElement.appendChild(row);
}


// ============================================
// UPDATE FILTER INFORMATION
// ============================================

function updateFilterInformation(filteredCount) {

    const total = allAlerts.length;

    setText(
        "filterResult",
        `Showing ${filteredCount} of ${total} alerts`
    );

    setText(
        "totalAvailable",
        `${total} alerts available`
    );

    setText(
        "alertCount",
        `Showing ${filteredCount} alerts`
    );
}


// ============================================
// CLEAR SEARCH BUTTON VISIBILITY
// ============================================

function updateClearSearchButton() {

    if (!clearSearchButton || !searchInput) return;

    clearSearchButton.classList.toggle(
        "visible",
        searchInput.value.length > 0
    );
}


// ============================================
// RESET FILTERS
// ============================================

function resetFilters() {

    if (searchInput) searchInput.value = "";
    if (typeFilter) typeFilter.value = "All";

    activeSeverity = "All";

    severityButtons.forEach(button => {

        const isActive = button.dataset.severity === "All";

        button.classList.toggle("active", isActive);
        button.setAttribute("aria-pressed", String(isActive));

    });

    updateClearSearchButton();
    applyFilters();
}


// ============================================
// SIMULATE SECURITY EVENTS
// ============================================

async function simulateEvents() {

    if (!simulateButton) return;

    simulateButton.disabled = true;
    simulateButton.textContent = "Simulating...";

    try {

        const response = await fetch(API_SIMULATE, {
            method: "POST"
        });

        if (!response.ok) {
            throw new Error("Event simulation failed.");
        }

        const result = await response.json();

        console.log("Simulation result:", result);

        // Refresh dashboard after simulation
        await refreshDashboard();

    } catch (error) {

        console.error("Simulation error:", error);

        alert(
            "Unable to simulate events. Please check your backend."
        );

    } finally {

        simulateButton.disabled = false;
        simulateButton.textContent = "+ Simulate 50 Events";

    }
}


// ============================================
// CONNECTION STATUS
// ============================================

function updateConnectionStatus(isOnline) {

    const statusElement = document.getElementById("systemStatus");
    const connectionLabel = document.getElementById("connectionLabel");
    const systemDot = document.getElementById("systemDot");
    const headerDot = document.getElementById("headerDot");

    if (statusElement) {
        statusElement.textContent = isOnline
            ? "System Online"
            : "Connection Error";
    }

    if (connectionLabel) {
        connectionLabel.textContent = isOnline
            ? "Connected"
            : "Disconnected";
    }

    [systemDot, headerDot].forEach(dot => {

        if (!dot) return;

        dot.classList.toggle("online", isOnline);
        dot.classList.toggle("offline", !isOnline);

    });
}


// ============================================
// LAST UPDATED TIME
// ============================================

function updateLastUpdated() {

    const element = document.getElementById("lastUpdated");

    if (!element) return;

    element.textContent = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
    });
}
