/**
 * @typedef {Object} SearchDoc
 * @property {string} title
 * @property {string} url
 * @property {string} snippet
 * @property {string} [fileType]
 * @property {string} [subdomain]
 * @property {number} [crawledDate]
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
const clearBtn = document.getElementById("clearBtn");
const brandLogo = document.getElementById("brandLogo");
const resultsContainer = document.getElementById("resultsContainer");
const searchStats = document.getElementById("searchStats");
const paginationContainer = document.getElementById("paginationContainer");
const searchHistoryDropdown = document.getElementById("searchHistory");
const searchBoxContainer = document.querySelector(".search-box-container");
const subdomainFilter = document.getElementById("subdomainFilter");
const quickFilterTabs = document.getElementById("quickFilterTabs");
const resetFilterBtn = document.getElementById("resetFilterBtn");
const themeToggleBtns = document.querySelectorAll(".theme-toggle-btn");

const HISTORY_KEY = "finder_search_history";
const THEME_KEY = "finder_theme";

let currentKeyword = "";
let activeRequestId = 0;
let subdomainLabels = new Map();

// ===== CHẾ ĐỘ HIỂN THỊ (HOME vs RESULTS) =====
function setViewMode(mode) {
  if (mode === "results") {
    document.body.classList.remove("home-mode");
    document.body.classList.add("results-mode");
  } else {
    document.body.classList.remove("results-mode");
    document.body.classList.add("home-mode");
  }
}

function goHome(pushHistory = true) {
  currentKeyword = "";
  activeRequestId++;
  searchInput.value = "";
  updateClearButton();
  if (subdomainFilter) subdomainFilter.value = "";
  syncFilterUI("");
  resultsContainer.innerHTML = "";
  searchStats.innerHTML = "";
  paginationContainer.innerHTML = "";
  setViewMode("home");
  document.title = "Finder — Tìm kiếm thông tin ĐHBK Hà Nội";
  if (pushHistory) {
    window.history.pushState({}, "", "/");
  }
  searchInput.focus();
}

// ===== THEME (LIGHT / DARK MODE) =====
const SUN_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>`;
const MOON_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;

function applyTheme(theme) {
  if (theme === "dark") {
    document.documentElement.setAttribute("data-theme", "dark");
    themeToggleBtns.forEach((btn) => (btn.innerHTML = SUN_ICON));
  } else {
    document.documentElement.removeAttribute("data-theme");
    themeToggleBtns.forEach((btn) => (btn.innerHTML = MOON_ICON));
  }
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY) || "light";
  applyTheme(saved);
  themeToggleBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const next =
        document.documentElement.getAttribute("data-theme") === "dark"
          ? "light"
          : "dark";
      localStorage.setItem(THEME_KEY, next);
      applyTheme(next);
    });
  });
}

function updateClearButton() {
  if (searchInput.value.length > 0) {
    clearBtn.classList.add("visible");
  } else {
    clearBtn.classList.remove("visible");
  }
}

// ===== EVENT LISTENERS =====
searchBtn.addEventListener("click", () => triggerSearch());

searchInput.addEventListener("input", updateClearButton);
searchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    triggerSearch();
  }
});

clearBtn.addEventListener("click", () => {
  searchInput.value = "";
  updateClearButton();
  searchInput.focus();
});

brandLogo.addEventListener("click", (e) => {
  e.preventDefault();
  goHome(true);
});

// Navigation Tabs (giữ nguyên truy vấn khi chuyển tab)
if (quickFilterTabs) {
  quickFilterTabs.addEventListener("click", (e) => {
    const tab = e.target.closest(".filter-tab");
    if (!tab) return;
    const subdomain = tab.getAttribute("data-subdomain") || "";
    if (subdomainFilter) subdomainFilter.value = subdomain;
    syncFilterUI(subdomain);
    const activeQuery = currentKeyword || searchInput.value.trim();
    if (activeQuery) {
      currentKeyword = activeQuery;
      fetchResults(activeQuery, 1);
    }
  });
}

// Dropdown 21 đơn vị HUST (giữ nguyên truy vấn khi đổi bộ lọc)
subdomainFilter.addEventListener("change", () => {
  const subdomain = subdomainFilter.value;
  syncFilterUI(subdomain);
  const activeQuery = currentKeyword || searchInput.value.trim();
  if (activeQuery) {
    currentKeyword = activeQuery;
    fetchResults(activeQuery, 1);
  }
});

// Nút Xóa bộ lọc
if (resetFilterBtn) {
  resetFilterBtn.addEventListener("click", () => {
    subdomainFilter.value = "";
    syncFilterUI("");
    if (currentKeyword) {
      fetchResults(currentKeyword, 1);
    }
  });
}

function syncFilterUI(subdomain) {
  const val = subdomain || "";
  if (quickFilterTabs) {
    quickFilterTabs.querySelectorAll(".filter-tab").forEach((tab) => {
      const tabVal = tab.getAttribute("data-subdomain") || "";
      const isActive = tabVal === val;
      tab.classList.toggle("active", isActive);
      tab.setAttribute("aria-selected", String(isActive));
    });
  }
  if (subdomainFilter) {
    subdomainFilter.classList.toggle("has-filter", val !== "");
  }
  if (resetFilterBtn) {
    resetFilterBtn.hidden = val === "";
  }
}

window.addEventListener("DOMContentLoaded", async () => {
  initTheme();
  const urlParams = new URLSearchParams(window.location.search);
  const keyword = (urlParams.get("keyword") || "").trim();
  const subdomain = urlParams.get("subdomain") || "";
  const page = parseInt(urlParams.get("page"), 10) || 1;

  await loadSubdomains(subdomain);
  syncFilterUI(subdomain);

  if (keyword) {
    searchInput.value = keyword;
    updateClearButton();
    currentKeyword = keyword;
    setViewMode("results");
    fetchResults(keyword, page, { pushHistory: false });
  } else {
    setViewMode("home");
    searchInput.focus();
  }
});

window.addEventListener("popstate", (event) => {
  if (event.state && event.state.keyword) {
    const { keyword, subdomain = "", page = 1 } = event.state;
    searchInput.value = keyword;
    updateClearButton();
    subdomainFilter.value = subdomain;
    syncFilterUI(subdomain);
    currentKeyword = keyword;
    setViewMode("results");
    fetchResults(keyword, page, { pushHistory: false });
  } else {
    goHome(false);
  }
});

function triggerSearch() {
  const keyword = searchInput.value.trim();
  if (!keyword) {
    searchInput.focus();
    return;
  }
  currentKeyword = keyword;
  saveHistory(keyword);
  closeHistory();
  setViewMode("results");
  fetchResults(keyword, 1);
}

// ===== GỌI API SPRING BOOT (KHÔNG THAY ĐỔI API CONTRACT) =====
/**
 * @param {string} keyword
 * @param {number} page
 * @param {{ pushHistory?: boolean }} [options]
 */
function fetchResults(keyword, page, options = {}) {
  const { pushHistory = true } = options;
  const requestId = ++activeRequestId;

  setViewMode("results");
  showLoadingSkeleton();
  document.title = `${keyword} — Finder`;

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
        } catch (_) {}
        throw new Error(message);
      }
      return response.json();
    })
    .then((/** @type {SearchResponse} */ data) => {
      if (requestId !== activeRequestId) return;
      renderResults(data);
      renderPagination(data);
      window.scrollTo({ top: 0, behavior: "smooth" });
    })
    .catch((error) => {
      if (requestId !== activeRequestId) return;
      searchStats.innerHTML = "";
      paginationContainer.innerHTML = "";
      resultsContainer.innerHTML = `
        <div class="error-state" role="alert">
          Không thể tải kết quả tìm kiếm: ${escapeHtml(error.message || "Lỗi kết nối đến máy chủ.")}
        </div>`;
      console.error(error);
    });
}

// ===== HIỂN THỊ TỔNG QUAN & KẾT QUẢ TÌM KIẾM =====
/**
 * @param {SearchResponse} data
 */
function renderResults(data) {
  const totalResults = Number(data?.totalResults ?? 0);
  const processingTimeMs = Number(data?.processingTimeMs ?? 0);
  const activeSubdomain = subdomainFilter ? subdomainFilter.value : "";
  const scopeLabel = activeSubdomain
    ? subdomainLabels.get(activeSubdomain) || activeSubdomain
    : "Tất cả các Trang";

  // 3.4 Search Results Summary (nhỏ gọn, trung tính)
  const timeSec = (processingTimeMs / 1000).toFixed(2);
  let statsHtml = `
    <div class="stats-main">
      <span>Khoảng <strong>${totalResults.toLocaleString("vi-VN")}</strong> kết quả</span>
      <span>cho <span class="stats-query">“${escapeHtml(currentKeyword)}”</span></span>
      <span>(${timeSec} giây)</span>
    </div>
    <div class="stats-scope-group">
      ${
        activeSubdomain
          ? `<span class="active-filter-pill">Bộ lọc: ${escapeHtml(scopeLabel)}</span>`
          : `<span class="stats-scope">Phạm vi: ${escapeHtml(scopeLabel)}</span>`
      }
    </div>
  `;
  searchStats.innerHTML = statsHtml;
  resultsContainer.innerHTML = "";

  const docs = Array.isArray(data?.results) ? data.results : [];
  if (docs.length === 0) {
    renderEmptyState(activeSubdomain);
    return;
  }

  // 3.5 Search Result Item (A. Source · B. Title · C. Description · D. Metadata)
  const htmlContent = docs
    .map((doc) => {
      const safeUrl = escapeAttr(doc.url || "#");
      const { domain, pathText } = parseSourceInfo(doc.url || "", doc.subdomain || "");
      const faviconSrc = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`;

      const rawFileType = String(doc.fileType || "").trim().toUpperCase();
      const isBinaryDoc = rawFileType && rawFileType !== "HTML";
      const fileBadge = isBinaryDoc
        ? `<span class="file-badge">${escapeHtml(rawFileType)}</span>`
        : "";

      const cleanedSnippet = cleanSnippetForDisplay(doc.snippet || "");
      const metaItems = buildMetadataItems(domain, rawFileType, doc.crawledDate);

      return `
        <article class="result-item">
          <div class="result-source-row">
            <span class="favicon-wrap" aria-hidden="true">
              <img class="favicon" src="${escapeAttr(faviconSrc)}" alt="" loading="lazy" onerror="this.style.display='none'" />
            </span>
            <div class="source-text">
              <div class="source-domain-line">
                <span class="source-domain">${escapeHtml(domain)}</span>
                ${fileBadge}
              </div>
              ${pathText ? `<span class="source-path">${pathText}</span>` : ""}
            </div>
          </div>

          <a class="result-title-link" href="${safeUrl}" target="_blank" rel="noopener noreferrer">
            <h3 class="result-title">${renderHighlighted(doc.title || domain)}</h3>
          </a>

          ${
            cleanedSnippet
              ? `<p class="result-snippet">${renderHighlighted(cleanedSnippet)}</p>`
              : ""
          }

          ${
            metaItems.length > 0
              ? `<div class="result-meta-footer">${metaItems.join('<span class="meta-sep" aria-hidden="true">·</span>')}</div>`
              : ""
          }
        </article>
      `;
    })
    .join("");

  resultsContainer.innerHTML = htmlContent;
}

function renderEmptyState(activeSubdomain) {
  const clearScopeBtn = activeSubdomain
    ? `<button type="button" class="suggestion-btn" data-action="clear-filter">Tìm trên tất cả các Trang</button>`
    : "";

  resultsContainer.innerHTML = `
    <div class="empty-state">
      <div class="empty-state-title">Không tìm thấy kết quả phù hợp cho “${escapeHtml(currentKeyword)}”.</div>
      <ul class="empty-state-list">
        <li>Kiểm tra lại chính tả hoặc thử bỏ bớt từ khóa quá chi tiết.</li>
        <li>Thử tìm với cụm từ tổng quát hơn hoặc mở rộng phạm vi đơn vị.</li>
      </ul>
      <div class="empty-state-actions">
        ${clearScopeBtn}
        <button type="button" class="suggestion-btn" data-query="điểm quá trình">Điểm quá trình</button>
        <button type="button" class="suggestion-btn" data-query="học bổng sinh viên">Học bổng sinh viên</button>
        <button type="button" class="suggestion-btn" data-query="lịch thi học kỳ">Lịch thi học kỳ</button>
      </div>
    </div>
  `;

  resultsContainer.querySelectorAll(".suggestion-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.getAttribute("data-action") === "clear-filter") {
        subdomainFilter.value = "";
        syncFilterUI("");
        fetchResults(currentKeyword, 1);
        return;
      }
      const q = btn.getAttribute("data-query");
      if (q) {
        searchInput.value = q;
        updateClearButton();
        triggerSearch();
      }
    });
  });
}

// ===== PHÂN TRANG =====
/**
 * @param {SearchResponse} data
 */
function renderPagination(data) {
  paginationContainer.innerHTML = "";
  const totalPages = Number(data?.totalPages ?? 0);
  const currentPage = Number(data?.currentPage ?? 1);
  if (totalPages <= 1) return;

  const info = document.createElement("span");
  info.className = "pagination-info";
  info.textContent = `Trang ${currentPage} / ${totalPages.toLocaleString("vi-VN")}`;
  paginationContainer.appendChild(info);

  const controls = document.createElement("div");
  controls.className = "pagination-controls";

  const maxVisibleButtons = 7;
  let startPage = Math.max(1, currentPage - Math.floor(maxVisibleButtons / 2));
  let endPage = startPage + maxVisibleButtons - 1;

  if (endPage > totalPages) {
    endPage = totalPages;
    startPage = Math.max(1, endPage - maxVisibleButtons + 1);
  }

  const prevBtn = document.createElement("button");
  prevBtn.className = "page-btn";
  prevBtn.textContent = "‹ Trước";
  prevBtn.disabled = currentPage === 1;
  prevBtn.setAttribute("aria-label", "Trang trước");
  prevBtn.onclick = () => fetchResults(currentKeyword, currentPage - 1);
  controls.appendChild(prevBtn);

  if (startPage > 1) {
    const firstBtn = document.createElement("button");
    firstBtn.className = "page-btn";
    firstBtn.textContent = "1";
    firstBtn.onclick = () => fetchResults(currentKeyword, 1);
    controls.appendChild(firstBtn);

    if (startPage > 2) {
      const dots = document.createElement("span");
      dots.className = "page-dots";
      dots.textContent = "…";
      controls.appendChild(dots);
    }
  }

  for (let i = startPage; i <= endPage; i++) {
    const pageBtn = document.createElement("button");
    pageBtn.className = `page-btn ${i === currentPage ? "active" : ""}`;
    pageBtn.textContent = String(i);
    if (i === currentPage) {
      pageBtn.setAttribute("aria-current", "page");
    }
    pageBtn.onclick = () => fetchResults(currentKeyword, i);
    controls.appendChild(pageBtn);
  }

  if (endPage < totalPages) {
    if (endPage < totalPages - 1) {
      const dots = document.createElement("span");
      dots.className = "page-dots";
      dots.textContent = "…";
      controls.appendChild(dots);
    }

    const lastBtn = document.createElement("button");
    lastBtn.className = "page-btn";
    lastBtn.textContent = String(totalPages);
    lastBtn.onclick = () => fetchResults(currentKeyword, totalPages);
    controls.appendChild(lastBtn);
  }

  const nextBtn = document.createElement("button");
  nextBtn.className = "page-btn";
  nextBtn.textContent = "Tiếp ›";
  nextBtn.disabled = currentPage === totalPages;
  nextBtn.setAttribute("aria-label", "Trang tiếp theo");
  nextBtn.onclick = () => fetchResults(currentKeyword, currentPage + 1);
  controls.appendChild(nextBtn);

  paginationContainer.appendChild(controls);
}

// ===== LỊCH SỬ TÌM KIẾM =====
function getHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch (_) {
    return [];
  }
}

function saveHistory(keyword) {
  let history = getHistory().filter((item) => item !== keyword);
  history.unshift(keyword);
  if (history.length > 6) history.pop();
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
}

function removeHistoryItem(keyword) {
  const history = getHistory().filter((item) => item !== keyword);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  if (history.length === 0) {
    closeHistory();
  } else {
    showHistory();
  }
}

function closeHistory() {
  searchHistoryDropdown.classList.remove("show");
  searchBoxContainer.classList.remove("active");
}

function showHistory() {
  const history = getHistory();
  if (history.length === 0) return;

  searchHistoryDropdown.innerHTML = "";
  history.forEach((keyword) => {
    const div = document.createElement("div");
    div.className = "history-item";
    div.innerHTML = `
      <span class="history-icon">
        <svg viewBox="0 0 24 24">
          <path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"></path>
        </svg>
      </span>
      <span class="history-text">${escapeHtml(keyword)}</span>
      <button type="button" class="history-remove" title="Xóa khỏi lịch sử">Xóa</button>
    `;

    div.querySelector(".history-remove").onmousedown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      removeHistoryItem(keyword);
    };

    div.onmousedown = () => {
      searchInput.value = keyword;
      updateClearButton();
      closeHistory();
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
    closeHistory();
  }
});

// ===== ĐỊNH DẠNG NGUỒN, SNIPPET SẠCH & METADATA =====
function parseSourceInfo(urlStr, fallbackSubdomain) {
  try {
    const urlObj = new URL(urlStr);
    const domain = urlObj.hostname.replace(/^www\./, "") || fallbackSubdomain || "hust.edu.vn";
    const segments = urlObj.pathname
      .split("/")
      .filter((p) => p.length > 0)
      .slice(0, 3)
      .map((p) => {
        try {
          return escapeHtml(decodeURIComponent(p));
        } catch (_) {
          return escapeHtml(p);
        }
      });
    const pathText =
      segments.length > 0
        ? `${escapeHtml(domain)} &rsaquo; ${segments.join(" &rsaquo; ")}`
        : escapeHtml(domain);
    return { domain, pathText };
  } catch (_) {
    const domain = fallbackSubdomain || "hust.edu.vn";
    return { domain, pathText: escapeHtml(urlStr || domain) };
  }
}

/**
 * Loại bỏ các chuỗi timestamp ISO thô (VD: 2026-06-01T20:01:44+07:00) khỏi snippet
 * chỉ ở tầng hiển thị, không làm thay đổi dữ liệu hay thuật toán backend.
 */
function cleanSnippetForDisplay(snippet) {
  if (!snippet) return "";
  return String(snippet)
    .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})\b/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function buildMetadataItems(domain, fileType, crawledDate) {
  const items = [];
  if (fileType) {
    const label = fileType === "HTML" ? "Trang web" : `Tài liệu ${fileType}`;
    items.push(`<span class="meta-type-tag">${escapeHtml(label)}</span>`);
  }
  const unitName = subdomainLabels.get(domain);
  if (unitName && unitName !== "Tất cả các Trang") {
    items.push(`<span>${escapeHtml(unitName)}</span>`);
  }
  if (typeof crawledDate === "number" && crawledDate > 0) {
    const d = new Date(crawledDate);
    if (!Number.isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const yyyy = d.getFullYear();
      items.push(`<span>Thu thập: ${dd}/${mm}/${yyyy}</span>`);
    }
  }
  return items;
}

function showLoadingSkeleton() {
  searchStats.innerHTML = "";
  paginationContainer.innerHTML = "";

  let skeletonHTML = "";
  for (let i = 0; i < 5; i++) {
    skeletonHTML += `
      <div class="skeleton-item">
        <div class="skeleton-source">
          <div class="skeleton skeleton-avatar"></div>
          <div class="skeleton skeleton-url"></div>
        </div>
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-text"></div>
        <div class="skeleton skeleton-text short"></div>
      </div>`;
  }
  resultsContainer.innerHTML = skeletonHTML;
}

// ===== LOAD 21 ĐƠN VỊ HUST TỪ BACKEND =====
async function loadSubdomains(initialSubdomain = "") {
  if (!subdomainFilter) return;

  try {
    const response = await fetch("/api/subdomains");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    /** @type {SubdomainItem[]} */
    const data = await response.json();

    subdomainFilter.innerHTML = "";
    subdomainLabels.clear();
    data.forEach((item) => {
      const option = document.createElement("option");
      option.value = item.value;
      option.textContent = item.label;
      subdomainFilter.appendChild(option);
      if (item.value) {
        subdomainLabels.set(item.value, item.label);
      }
    });

    if (initialSubdomain) {
      subdomainFilter.value = initialSubdomain;
    }
  } catch (error) {
    console.error("Lỗi khi tải danh sách subdomain:", error);
    subdomainFilter.innerHTML = '<option value="">Tất cả các Trang</option>';
  }
}

// ===== BẢO MẬT XSS & HIGHLIGHT =====
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderHighlighted(value) {
  return escapeHtml(value || "")
    .replace(/&lt;mark&gt;/g, "<mark>")
    .replace(/&lt;\/mark&gt;/g, "</mark>");
}

function escapeAttr(value) {
  const trimmed = String(value).trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return escapeHtml(trimmed);
  }
  return "#";
}
