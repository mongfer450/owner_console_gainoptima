(function (G) {
  "use strict";
  const { MONTH_TH, THAI_MONTHS_SHORT, state } = G;
// Gain Optima Owner Console — Shared Utilities (Date, Formatting, CSV, Cache, Chart)
function shiftDateISO(isoDate, deltaDays) {
  const dt = new Date(isoDate + "T12:00:00");
  dt.setDate(dt.getDate() + deltaDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shiftMonthISO(isoDate, deltaMonths) {
  const dt = new Date(isoDate + "T12:00:00");
  const targetDay = dt.getDate();
  dt.setDate(1);
  dt.setMonth(dt.getMonth() + deltaMonths);
  const maxDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
  dt.setDate(Math.min(targetDay, maxDay));
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isDark() {
  return state.theme === "dark";
}

function fmtTHB(n, dec = 0) {
  if (state.privacy) return "฿•••,•••";
  if (dec > 0) {
    return "฿" + Number(n || 0).toLocaleString("th-TH", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }
  return "฿" + Math.round(Number(n || 0)).toLocaleString("en-US");
}

const fmtMoney = fmtTHB;

function fmtNum(n) {
  if (state.privacy) return "•••";
  return Math.round(Number(n || 0)).toLocaleString("en-US");
}

function fmtNumRaw(n) {
  return Number(n || 0).toLocaleString("th-TH");
}

function maskName(name) {
  return state.privacy ? "คุณ••••••" : (name || "-");
}

function formatThaiDateShort(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${THAI_MONTHS_SHORT[(m || 1) - 1]} ${y}`;
}

function formatThaiRange(startIso, endIso) {
  if (!startIso && !endIso) return "—";
  if (!endIso || startIso === endIso) return formatThaiDateShort(startIso || endIso);
  const [sy, sm, sd] = startIso.split("-").map(Number);
  const [ey, em, ed] = endIso.split("-").map(Number);
  if (sy === ey && sm === em) {
    return `${sd}–${ed} ${THAI_MONTHS_SHORT[sm - 1]} ${sy}`;
  }
  return `${formatThaiDateShort(startIso)} – ${formatThaiDateShort(endIso)}`;
}

function formatThaiMonthLabel(ym) {
  if (!ym || ym.length < 7) return ym || "";
  const [y, m] = ym.split("-");
  return `${MONTH_TH[m] || m} ${y}`;
}

function formatDeltaHtml(curr, prev) {
  if (!state.compareEnabled) return "";
  if (prev <= 0 && curr <= 0) return `เทียบช่วงก่อนหน้า: ${fmtTHB(0)} (0.0%)`;
  if (prev <= 0) return `<span class="delta-up">▲ ใหม่</span> · ช่วงก่อนหน้า ${fmtTHB(0)}`;
  const diff = curr - prev;
  const pct = (diff / prev) * 100;
  const isUp = diff >= 0;
  const cls = isUp ? "delta-up" : "delta-down";
  const sign = isUp ? "+" : "";
  const arrow = isUp ? "▲" : "▼";
  return `<span class="${cls}">${arrow} ${sign}${pct.toFixed(1)}% (${sign}${fmtTHB(diff)})</span> · ก่อนหน้า ${fmtTHB(prev)}`;
}

function renderNrTag(customerType) {
  if (customerType === "New") return `<span class="nr-tag nr-tag-new">New</span>`;
  if (customerType === "Renew") return `<span class="nr-tag nr-tag-renew">Renew</span>`;
  return "";
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function setHtml(id, val) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = val;
}

function debounce(fn, wait = 180) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim() !== "")) rows.push(row);
  }
  return rows;
}

function parseAmountVal(val) {
  if (!val) return null;
  const cleaned = String(val).replace(/,/g, "").replace(/[^0-9.\-]/g, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseNumberSafe(val) {
  if (val === null || val === undefined) return 0;
  const cleaned = String(val).replace(/,/g, "").replace(/[^0-9.\-]/g, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function getTimeBandFromHour(hour) {
  if (hour < 6) return "b00_06";
  if (hour < 10) return "b06_10";
  if (hour < 14) return "b10_14";
  if (hour < 18) return "b14_18";
  if (hour < 22) return "b18_22";
  return "b22_24";
}

function getSlotIdx(h) {
  if (h < 9) return 0;
  if (h < 12) return 1;
  if (h < 16) return 2;
  if (h < 19) return 3;
  return 4;
}

function statusBadge(st) {
  if (st === "Active") return '<span class="rep-badge b-active">Active</span>';
  if (st === "Ready to use") return '<span class="rep-badge b-ready">Ready to use</span>';
  if (st === "On hold") return '<span class="rep-badge b-hold">On hold</span>';
  if (st === "ชำระแล้ว") return '<span class="rep-badge b-paid">ชำระแล้ว</span>';
  if (st === "เพิกถอนการชำระแล้ว") return '<span class="rep-badge b-void">เพิกถอนแล้ว</span>';
  return `<span class="rep-badge b-inactive">${st || "-"}</span>`;
}

function heatBg(val, maxVal) {
  if (!val || !maxVal) return "";
  const ratio = Math.min(val / maxVal, 1);
  const alpha = (0.08 + ratio * 0.32).toFixed(2);
  const color = isDark()
    ? (ratio > 0.55 ? "#FAFAFA" : "#D4D4D8")
    : (ratio > 0.55 ? "#111111" : "#3F3F46");
  return `background: rgba(184, 134, 11, ${alpha}); color: ${color}; font-weight: ${ratio > 0.55 ? "600" : "400"};`;
}

function applyChartDefaults() {
  if (typeof Chart === "undefined") return;
  const dark = isDark();
  Chart.defaults.color = dark ? "#A1A1AA" : "#52525B";
  Chart.defaults.borderColor = dark ? "rgba(255, 255, 255, 0.08)" : "rgba(17, 17, 17, 0.08)";
  Chart.defaults.font.family = "'Inter', 'Noto Sans Thai', sans-serif";
  Chart.defaults.plugins.tooltip.backgroundColor = dark ? "#16161B" : "#FFFFFF";
  Chart.defaults.plugins.tooltip.titleColor = dark ? "#F0CF65" : "#8A6200";
  Chart.defaults.plugins.tooltip.bodyColor = dark ? "#FAFAFA" : "#111111";
  Chart.defaults.plugins.tooltip.borderColor = dark ? "rgba(212, 175, 55, 0.4)" : "rgba(184, 134, 11, 0.35)";
  Chart.defaults.plugins.tooltip.borderWidth = 1;
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
}

function chartTitleColor() {
  return isDark() ? "#FAFAFA" : "#111111";
}

function readCache(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function writeCache(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (_) {
    // Ignore QuotaExceededError or private browsing restrictions
  }
}

  Object.assign(G, { shiftDateISO, shiftMonthISO, isDark, fmtTHB, fmtNum, fmtNumRaw, maskName, formatThaiDateShort, formatThaiRange, formatThaiMonthLabel, formatDeltaHtml, renderNrTag, setText, setHtml, debounce, parseCSV, parseAmountVal, parseNumberSafe, getTimeBandFromHour, getSlotIdx, statusBadge, heatBg, applyChartDefaults, chartTitleColor, readCache, writeCache, fmtMoney });
})(window.GainApp = window.GainApp || {});
