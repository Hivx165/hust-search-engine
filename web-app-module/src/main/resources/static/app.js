/**
 * @typedef {Object} SearchDoc
 * @property {string} title
 * @property {string} url
 * @property {string} snippet
 */

/**
 * @typedef {Object} SearchResponse
 * @property {number} totalResults
 * @property {number} totalPages
 * @property {number} currentPage
 * @property {number} processingTimeMs
 * @property {SearchDoc[]} results
 */

/**
 * @typedef {Object} SubdomainItem
 * @property {string} value
 * @property {string} label
 */

const searchInput = document.getElementById("searchInput");
const searchBtn = document.getElementById("searchBtn");
const resultsContainer = document.getElementById("resultsContainer");
const searchStats = document.getElementById("searchStats");
const paginationContainer = document.getElementById("paginationContainer");
const searchHistoryDropdown = document.getElementById("searchHistory");
const HISTORY_KEY = "hust_search_history";
const searchBoxContainer = document.querySelector(".search-box-container");
const subdomainFilter = document.getElementById("subdomainFilter");

let currentKeyword = "";
let activeRequestId = 0;

// TODO: EVENT LISTENERS
searchBtn.addEventListener("click", () => triggerSearch());
searchInput.addEventListener("keypress", (e) => {
  if (e.key === "Enter") triggerSearch();
});

window.addEventListener("DOMContentLoaded", async () => {
  const urlParams = new URLSearchParams(window.location.search);
  const keyword = urlParams.get("keyword");
  const subdomain = urlParams.get("subdomain") || "";
  const page = parseInt(urlParams.get("page"), 10) || 1;

  await loadSubdomains(subdomain);

  if (keyword) {
    searchInput.value = keyword;
    subdomainFilter.value = subdomain;
    currentKeyword = keyword;
    fetchResults(keyword, page);
  }
});

subdomainFilter.addEventListener("change", () => {
  if (currentKeyword) {
    fetchResults(currentKeyword, 1);
  }
});

window.addEventListener("popstate", (event) => {
  if (event.state && event.state.keyword) {
    const { keyword, subdomain = "", page = 1 } = event.state;
    searchInput.value = keyword;
    subdomainFilter.value = subdomain;
    currentKeyword = keyword;
    fetchResults(keyword, page, { pushHistory: false });
  } else {
    resultsContainer.innerHTML = "";
    searchStats.textContent = "";
    paginationContainer.innerHTML = "";
    searchInput.value = "";
    currentKeyword = "";
  }
});

function triggerSearch() {
  const keyword = searchInput.value.trim();
  if (!keyword) return;
  currentKeyword = keyword;

  saveHistory(keyword);
  searchHistoryDropdown.classList.remove("show");
  searchBoxContainer.classList.remove("active");
  fetchResults(keyword, 1);
}

// TODO: CALL API SPRING BOOT
/**
 * @param {string} keyword
 * @param {number} page
 * @param {{ pushHistory?: boolean }} [options]
 */
function fetchResults(keyword, page, options = {}) {
  const { pushHistory = true } = options;
  const requestId = ++activeRequestId;

  showLoadingSkeleton();

  const subdomain = subdomainFilter ? subdomainFilter.value : "";
  const uiUrl = `/?keyword=${encodeURIComponent(keyword)}&subdomain=${encodeURIComponent(subdomain)}&page=${page}`;

  if (pushHistory) {
    window.history.pushState({ keyword, subdomain, page }, "", uiUrl);
  }

  const apiUrl = `/api/search?keyword=${encodeURIComponent(keyword)}&subdomain=${encodeURIComponent(subdomain)}&page=${page}`;

  fetch(apiUrl)
    .then(async (response) => {
      if (!response.ok) {
        let message = `Lỗi máy chủ (HTTP ${response.status}).`;
        try {
          const errBody = await response.json();
          if (errBody && errBody.message) message = errBody.message;
        } catch (_) {
          // Bỏ qua nếu response lỗi không phải JSON
        }
        throw new Error(message);
      }
      return response.json();
    })
    .then((/** @type {SearchResponse} */ data) => {
      if (requestId !== activeRequestId) return;
      renderResults(data);
      renderPagination(data);
    })
    .catch((error) => {
      if (requestId !== activeRequestId) return;
      searchStats.textContent = "";
      paginationContainer.innerHTML = "";
      resultsContainer.innerHTML = `<p style="color:#d93025; padding: 20px;">Không thể tải kết quả: ${escapeHtml(error.message || "Lỗi kết nối đến máy chủ.")}</p>`;
      console.error(error);
    });
}

// TODO: RENDER RESULTS
/**
 * @param {SearchResponse} data
 */
function renderResults(data) {
  const totalResults = Number(data?.totalResults ?? 0);
  const processingTimeMs = Number(data?.processingTimeMs ?? 0);
  searchStats.textContent = `Khoảng ${totalResults} kết quả (${(processingTimeMs / 1000).toFixed(2)} giây)`;
  resultsContainer.innerHTML = "";

  const docs = Array.isArray(data?.results) ? data.results : [];
  if (docs.length === 0) {
    resultsContainer.innerHTML =
      '<p style="color: #5f6368; padding: 20px;">Không tìm thấy kết quả nào phù hợp.</p>';
    return;
  }

  const htmlContent = docs
    .map((doc) => {
      const safeUrl = escapeAttr(doc.url || "#");
      const breadcrumbText = formatBreadcrumb(doc.url || "");
      const faviconSrc = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(doc.url || "")}&sz=32`;

      return `
        <div class="result-item">
            <a href="${safeUrl}" target="_blank" rel="noopener noreferrer">
                <div class="breadcrumb-url">
                    <img class="favicon" src="${escapeAttr(faviconSrc)}" alt="icon" onerror="this.style.display='none'" />
                    <span>${breadcrumbText}</span>
                </div>
                <h3 class="result-title">${sanitizeHighlight(doc.title || "")}</h3>
            </a>
            <p class="result-snippet">${sanitizeHighlight(doc.snippet || "")}</p>
        </div>
      `;
    })
    .join("");

  resultsContainer.innerHTML = htmlContent;
}

// TODO: PAGINATION
/**
 * @param {SearchResponse} data
 */
function renderPagination(data) {
  paginationContainer.innerHTML = "";
  const totalPages = Number(data?.totalPages ?? 0);
  const currentPage = Number(data?.currentPage ?? 1);
  if (totalPages <= 1) return;

  const maxVisibleButtons = 7;
  let startPage = Math.max(1, currentPage - Math.floor(maxVisibleButtons / 2));
  let endPage = startPage + maxVisibleButtons - 1;

  if (endPage > totalPages) {
    endPage = totalPages;
    startPage = Math.max(1, endPage - maxVisibleButtons + 1);
  }

  const prevBtn = document.createElement("button");
  prevBtn.className = "page-btn";
  prevBtn.textContent = "Trước";
  prevBtn.disabled = currentPage === 1;
  prevBtn.onclick = () => fetchResults(currentKeyword, currentPage - 1);
  paginationContainer.appendChild(prevBtn);

  if (startPage > 1) {
    const firstBtn = document.createElement("button");
    firstBtn.className = "page-btn";
    firstBtn.textContent = "1";
    firstBtn.onclick = () => fetchResults(currentKeyword, 1);
    paginationContainer.appendChild(firstBtn);

    if (startPage > 2) {
      const dots = document.createElement("span");
      dots.className = "page-dots";
      dots.textContent = "...";
      paginationContainer.appendChild(dots);
    }
  }

  for (let i = startPage; i <= endPage; i++) {
    const pageBtn = document.createElement("button");
    pageBtn.className = `page-btn ${i === currentPage ? "active" : ""}`;
    pageBtn.textContent = String(i);
    pageBtn.onclick = () => fetchResults(currentKeyword, i);
    paginationContainer.appendChild(pageBtn);
  }

  if (endPage < totalPages) {
    if (endPage < totalPages - 1) {
      const dots = document.createElement("span");
      dots.className = "page-dots";
      dots.textContent = "...";
      paginationContainer.appendChild(dots);
    }

    const lastBtn = document.createElement("button");
    lastBtn.className = "page-btn";
    lastBtn.textContent = String(totalPages);
    lastBtn.onclick = () => fetchResults(currentKeyword, totalPages);
    paginationContainer.appendChild(lastBtn);
  }

  const nextBtn = document.createElement("button");
  nextBtn.className = "page-btn";
  nextBtn.textContent = "Tiếp";
  nextBtn.disabled = currentPage === totalPages;
  nextBtn.onclick = () => fetchResults(currentKeyword, currentPage + 1);
  paginationContainer.appendChild(nextBtn);
}

function saveHistory(keyword) {
  let history = JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  history = history.filter((item) => item !== keyword);
  history.unshift(keyword);
  if (history.length > 5) history.pop();
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
}

function showHistory() {
  const history = JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  if (history.length === 0) return;

  searchHistoryDropdown.innerHTML = "";
  history.forEach((keyword) => {
    const div = document.createElement("div");
    div.className = "history-item";
    div.innerHTML = `
      <span class="history-icon">
        <svg focusable="false" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
          <path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"></path>
        </svg>
      </span>
      <span class="history-text">${escapeHtml(keyword)}</span>
    `;

    div.onmousedown = () => {
      searchInput.value = keyword;
      searchHistoryDropdown.classList.remove("show");
      searchBoxContainer.classList.remove("active");
      triggerSearch();
    };
    searchHistoryDropdown.appendChild(div);
  });

  searchHistoryDropdown.classList.add("show");
  searchBoxContainer.classList.add("active");
}

searchInput.addEventListener("focus", showHistory);

document.addEventListener("click", (e) => {
  if (!e.target.closest(".search-box-container")) {
    searchHistoryDropdown.classList.remove("show");
    searchBoxContainer.classList.remove("active");
  }
});

// TODO: BREADCRUMB
/**
 * @param {string} urlStr
 * @returns {string}
 */
function formatBreadcrumb(urlStr) {
  try {
    const urlObj = new URL(urlStr);
    const hostname = urlObj.hostname.replace(/^www\./, "");
    const paths = urlObj.pathname
      .split("/")
      .filter((p) => p.length > 0)
      .slice(0, 2)
      .map((p) => escapeHtml(p));

    let breadcrumb = escapeHtml(hostname);
    if (paths.length > 0) {
      breadcrumb += " &rsaquo; " + paths.join(" &rsaquo; ");
    }
    return breadcrumb;
  } catch (_) {
    return escapeHtml(urlStr);
  }
}

// TODO: LOADING STATE
function showLoadingSkeleton() {
  searchStats.innerHTML = "";
  paginationContainer.innerHTML = "";

  let skeletonHTML = "";
  for (let i = 0; i < 5; i++) {
    skeletonHTML += `
      <div class="skeleton-item">
          <div class="skeleton skeleton-url"></div>
          <div class="skeleton skeleton-title"></div>
          <div class="skeleton skeleton-text"></div>
          <div class="skeleton skeleton-text short"></div>
      </div>`;
  }
  resultsContainer.innerHTML = skeletonHTML;
}

// TODO: LOAD SUBDOMAINS TỪ BACKEND
/**
 * @param {string} [initialSubdomain]
 */
async function loadSubdomains(initialSubdomain = "") {
  const subdomainSelect = document.getElementById("subdomainFilter");
  if (!subdomainSelect) return;

  try {
    const response = await fetch("/api/subdomains");
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    /** @type {SubdomainItem[]} */
    const data = await response.json();

    subdomainSelect.innerHTML = "";
    data.forEach((item) => {
      const option = document.createElement("option");
      option.value = item.value;
      option.textContent = item.label;
      subdomainSelect.appendChild(option);
    });

    if (initialSubdomain) {
      subdomainSelect.value = initialSubdomain;
    }
  } catch (error) {
    console.error("Lỗi khi tải danh sách subdomain:", error);
    subdomainSelect.innerHTML = '<option value="">Tất cả các Trường</option>';
  }
}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Escapes all HTML except Lucene highlight <mark>...</mark> tags.
 * @param {string} value
 * @returns {string}
 */
function sanitizeHighlight(value) {
  return escapeHtml(value)
    .replace(/&lt;mark&gt;/gi, "<mark>")
    .replace(/&lt;\/mark&gt;/gi, "</mark>");
}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeAttr(value) {
  const trimmed = String(value).trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return escapeHtml(trimmed);
  }
  return "#";
}
