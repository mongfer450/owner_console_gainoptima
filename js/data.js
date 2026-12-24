(function (G) {
  "use strict";
  const { LIVE_SHEETS, NON_STAFF_NAMES, STAFF_ALIASES, STAFF_EMP_MAP, STORAGE_KEY_MAIN_CACHE, dataStore, getTodayISO, markAllViewsDirty, getTimeBandFromHour, parseAmountVal, parseCSV, readCache, writeCache } = G;
// Gain Optima Owner Console — Main Data Loading, Parsing, Caching & Indexing
function normalizeStaffName(raw, empId = "") {
  const idKey = (empId || "").trim().toUpperCase();
  if (idKey && STAFF_EMP_MAP[idKey]) return STAFF_EMP_MAP[idKey];
  const s = (raw || "").trim();
  if (!s) return "";
  return STAFF_ALIASES[s] || STAFF_ALIASES[s.toLowerCase()] || s;
}

function getStaffRole(staffName, empId = "") {
  const canonical = normalizeStaffName(staffName, empId);
  if (canonical && dataStore.staffRoles[canonical]) return dataStore.staffRoles[canonical];
  const idKey = (empId || "").trim().toUpperCase();
  if (idKey.startsWith("A")) return "admin";
  return "pt";
}

function parseRevenueTimestamp(ts) {
  const s = (ts || "").trim();
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const [, mo, d, y, hh = "0", mm = "0"] = m;
    const hour = Number(hh);
    return {
      date: `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      time: `${String(hour).padStart(2, "0")}:${String(mm).padStart(2, "0")}`,
      hour
    };
  }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  if (iso) {
    const [, y, mo, d, hh = "0", mm = "0"] = iso;
    const hour = Number(hh);
    return { date: `${y}-${mo}-${d}`, time: `${String(hour).padStart(2, "0")}:${String(mm).padStart(2, "0")}`, hour };
  }
  return null;
}

function normalizeCategoryLive(rawType, pkg) {
  const p = (pkg || "").toLowerCase();
  if (p.includes("hyrox")) return "PT";
  if (p.includes("day pass") || p.includes("daypass")) return "MB";
  return (rawType || "").trim().toUpperCase() === "PT" ? "PT" : "MB";
}

function normalizeCustomerTypeLive(rawCustType, staffCol) {
  const s = (rawCustType || "").trim().toLowerCase();
  const st = (staffCol || "").trim().toLowerCase();
  if (s === "new" || st === "new") return "New";
  if (s === "renew" || s === "upgrade" || st === "renew") return "Renew";
  return "อื่นๆ";
}

function parseRevenueCsv(csvText) {
  const rows = parseCSV(csvText);
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim());
  const idx = (name) => header.indexOf(name);
  const iTs = idx("Timestamp");
  const iType = idx("ประเภทรายการ");
  const iCust = idx("ชื่อ-นามสกุล(ลูกค้า)");
  const iPkg = idx("Package ที่สมัคร");
  const iPrice = idx("ราคา");
  const iEdited = idx("ยอดแก้ไข");
  const iPay = idx("ช่องทางการชำระเงิน");
  const iCustType = idx("ประเภทลูกค้า");
  const iStaff = idx("พนักงานที่ขาย");
  const iStatus = idx("สถานะ");

  const txs = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const parsedTs = parseRevenueTimestamp(cols[iTs]);
    if (!parsedTs) continue;

    let pkg = (cols[iPkg] || "").trim();
    const rawPrice = (cols[iPrice] || "").trim();
    const rawEdited = (cols[iEdited] || "").trim();

    let amount = parseAmountVal(rawEdited);
    if (amount === null) amount = parseAmountVal(rawPrice);
    if (!pkg && parseAmountVal(rawPrice) === null && rawPrice) pkg = rawPrice;
    if (amount === null) continue;

    let staff = (cols[iStaff] || "").trim();
    if (!staff || staff === "New" || staff === "Old") {
      const alt = (cols[iCustType] || "").trim();
      staff = alt && alt !== "New" && alt !== "Old" ? alt : "ไม่ระบุ";
    }

    txs.push({
      date: parsedTs.date,
      time: parsedTs.time,
      hour: parsedTs.hour,
      timeBand: getTimeBandFromHour(parsedTs.hour),
      category: normalizeCategoryLive(cols[iType], pkg),
      customerType: normalizeCustomerTypeLive(cols[iCustType], cols[iStaff]),
      package: pkg || "ไม่ระบุแพ็กเกจ",
      amount,
      payment: (cols[iPay] || "").trim() || "ไม่ระบุ",
      staff,
      customer: (cols[iCust] || "").trim() || "ไม่ระบุ",
      status: (cols[iStatus] || "").trim()
    });
  }
  txs.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  return txs;
}

function parseEmployeesCsv(csvText) {
  const rows = parseCSV(csvText);
  if (rows.length < 2) return;
  const header = rows[0].map((h) => h.trim());
  const iEmpId = header.indexOf("Emp_ID");
  const iName = header.indexOf("Name");
  const iRole = header.indexOf("Role");

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const empId = (cols[iEmpId >= 0 ? iEmpId : 0] || "").trim();
    const rawName = (cols[iName >= 0 ? iName : 1] || "").trim();
    const role = (cols[iRole >= 0 ? iRole : 2] || "").trim().toLowerCase();
    const staff = normalizeStaffName(rawName, empId);
    if (staff && role) {
      dataStore.staffRoles[staff] = role;
    }
  }
}

function parseAttendanceLogCsv(csvText) {
  const rows = parseCSV(csvText);
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim());
  const idx = (name) => header.indexOf(name);
  const iTs = idx("Timestamp");
  const iDate = idx("Date");
  const iEmpId = idx("Emp_ID");
  const iName = idx("Name");
  const iType = idx("Type");
  const iShift = idx("Expected_Shift");
  const iStatus = idx("Status_Check");

  const list = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const parsedTs = parseRevenueTimestamp(cols[iTs >= 0 ? iTs : 0]);
    const rawDate = (cols[iDate >= 0 ? iDate : 1] || "").trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : parsedTs?.date || "";
    const time = parsedTs?.time || "00:00";
    const empId = (cols[iEmpId >= 0 ? iEmpId : 2] || "").trim();
    const rawName = (cols[iName >= 0 ? iName : 3] || "").trim();
    const staff = normalizeStaffName(rawName, empId);
    if (!date || !staff) continue;

    const type = ((cols[iType >= 0 ? iType : 4] || "IN").trim().toUpperCase()) === "OUT" ? "OUT" : "IN";
    const shift = (cols[iShift >= 0 ? iShift : 7] || "").trim();
    const rawStatus = (cols[iStatus >= 0 ? iStatus : 8] || "").trim();
    const status = rawStatus.includes("สาย") ? "late" : "ontime";

    list.push({ date, time, empId, staff, type, shift, status, rawStatus });
  }
  list.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  return list;
}

function parseRosterDailyCsv(csvText) {
  const rows = parseCSV(csvText);
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim());
  const iYm = header.indexOf("Year_Month");
  const iEmpId = header.indexOf("Emp_ID");
  const iName = header.indexOf("Name");

  const list = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const ym = (cols[iYm >= 0 ? iYm : 0] || "").trim();
    if (!/^\d{4}-\d{2}$/.test(ym)) continue;
    const empId = (cols[iEmpId >= 0 ? iEmpId : 1] || "").trim();
    const rawName = (cols[iName >= 0 ? iName : 2] || "").trim();
    const staff = normalizeStaffName(rawName, empId);
    if (!staff) continue;

    for (let c = 3; c < header.length; c++) {
      const dayNum = Number(header[c]);
      if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) continue;
      const val = (cols[c] || "").trim();
      if (!val || val === "หยุด" || val.startsWith("ลา")) continue;
      const date = `${ym}-${String(dayNum).padStart(2, "0")}`;
      list.push({ date, staff, empId, shiftCode: val.toUpperCase() });
    }
  }
  return list;
}

function rebuildIndexes() {
  const checkins = dataStore.staffCheckins;
  let minDate = checkins.length ? checkins[0].date : getTodayISO();
  for (let i = 1; i < checkins.length; i++) {
    if (checkins[i].date < minDate) minDate = checkins[i].date;
  }
  dataStore.attendanceSystemStartDate = minDate;

  const rosterMap = new Map();
  const allowed = new Set(Object.values(STAFF_EMP_MAP));

  checkins.forEach((c) => {
    const n = normalizeStaffName(c.staff, c.empId);
    if (n && !NON_STAFF_NAMES.has(n)) allowed.add(n);
  });
  dataStore.staffRoster.forEach((r) => {
    const n = normalizeStaffName(r.staff, r.empId);
    if (n && !NON_STAFF_NAMES.has(n)) allowed.add(n);
    const key = `${r.staff}|${r.date.slice(0, 7)}`;
    if (!rosterMap.has(key)) rosterMap.set(key, []);
    rosterMap.get(key).push(r);
  });

  dataStore.rosterByStaffMonth = rosterMap;
  dataStore.allowedStaff = allowed;
}

function computeSignature(txs, checkins, roster) {
  const txSum = txs.reduce((s, t) => s + t.amount, 0);
  const lastTx = txs[txs.length - 1];
  const lastChk = checkins[checkins.length - 1];
  return [
    txs.length,
    txSum,
    lastTx ? `${lastTx.date}:${lastTx.time}` : "",
    checkins.length,
    lastChk ? `${lastChk.date}:${lastChk.time}` : "",
    roster.length
  ].join("|");
}

function updateSyncMeta(labelPrefix) {
  const metaEl = document.getElementById("syncDatasetMeta");
  const nowStr = new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  if (metaEl && dataStore.transactions.length > 0) {
    metaEl.textContent = `${labelPrefix} ${nowStr} · ${dataStore.transactions.length.toLocaleString()} รายการ`;
  }
}

async function loadAllData(manual = false, onDataReady = null) {
  const metaEl = document.getElementById("syncDatasetMeta");
  const refreshBtn = document.getElementById("refreshLiveBtn");
  if (manual && metaEl) metaEl.textContent = "กำลังซิงก์ข้อมูลล่าสุด...";
  if (refreshBtn) refreshBtn.style.opacity = "0.5";

  // 1. Instant First Paint from localStorage cache (only on initial boot)
  if (dataStore.transactions.length === 0) {
    const cached = readCache(STORAGE_KEY_MAIN_CACHE);
    if (cached && Array.isArray(cached.transactions) && cached.transactions.length > 0) {
      dataStore.transactions = cached.transactions;
      dataStore.staffCheckins = cached.staffCheckins || [];
      dataStore.staffRoster = cached.staffRoster || [];
      if (cached.staffRoles) Object.assign(dataStore.staffRoles, cached.staffRoles);
      dataStore.sheetMeta = cached.sheetMeta || dataStore.sheetMeta;
      rebuildIndexes();
      dataStore.lastSignature = computeSignature(dataStore.transactions, dataStore.staffCheckins, dataStore.staffRoster);
      updateSyncMeta("Cached");
      markAllViewsDirty();
      if (onDataReady) onDataReady();
    }
  }

  // 2. Fetch Live Google Sheets in parallel
  const cacheBust = `&_t=${Date.now()}`;
  let liveLoaded = false;
  let nextTxs = dataStore.transactions;
  let nextCheckins = dataStore.staffCheckins;
  let nextRoster = dataStore.staffRoster;

  try {
    const [revRes, empRes, attRes, rosterRes] = await Promise.all([
      fetch(LIVE_SHEETS.revenueCsvUrl + cacheBust, { cache: "no-store" }),
      fetch(LIVE_SHEETS.employeesCsvUrl + cacheBust, { cache: "no-store" }),
      fetch(LIVE_SHEETS.attendanceLogCsvUrl + cacheBust, { cache: "no-store" }),
      fetch(LIVE_SHEETS.rosterDailyCsvUrl + cacheBust, { cache: "no-store" })
    ]);

    if (empRes.ok) {
      parseEmployeesCsv(await empRes.text());
    }

    if (revRes.ok) {
      const parsedTxs = parseRevenueCsv(await revRes.text());
      if (parsedTxs.length > 0) {
        nextTxs = parsedTxs;
        dataStore.sheetMeta = {
          source: "Live Google Sheet: Gain Optima — Revenue (DATA2)",
          syncedAt: new Date().toISOString(),
          totalRows: parsedTxs.length
        };
        liveLoaded = true;
      }
    }

    if (attRes.ok) {
      nextCheckins = parseAttendanceLogCsv(await attRes.text());
    }

    if (rosterRes.ok) {
      nextRoster = parseRosterDailyCsv(await rosterRes.text());
    }
  } catch (err) {
    console.warn("Live Google Sheet fetch failed, falling back to cached JSON:", err);
  }

  // 3. Fallback to local revenue_data.json snapshot if neither cache nor live succeeded
  if (!liveLoaded && nextTxs.length === 0) {
    try {
      const revRes = await fetch(`./revenue_data.json?t=${Date.now()}`);
      if (revRes.ok) {
        const revData = await revRes.json();
        nextTxs = (revData.transactions || []).map((t) => ({
          ...t,
          category: t.category === "PT" ? "PT" : "MB",
          customerType: t.customerType || "อื่นๆ"
        }));
        dataStore.sheetMeta = {
          source: revData.source || "Gain Optima — Revenue (Cached)",
          syncedAt: revData.syncedAt || "",
          totalRows: revData.totalRows || nextTxs.length
        };
      }
    } catch (fallbackErr) {
      console.error("Failed to load fallback JSON:", fallbackErr);
      if (metaEl) metaEl.textContent = "โหลดข้อมูลไม่สำเร็จ";
    }
  }

  dataStore.lastSyncEpoch = Date.now();
  const nextSignature = computeSignature(nextTxs, nextCheckins, nextRoster);
  const dataChanged = nextSignature !== dataStore.lastSignature;

  if (dataChanged) {
    dataStore.transactions = nextTxs;
    dataStore.staffCheckins = nextCheckins;
    dataStore.staffRoster = nextRoster;
    dataStore.lastSignature = nextSignature;
    rebuildIndexes();

    writeCache(STORAGE_KEY_MAIN_CACHE, {
      transactions: nextTxs,
      staffCheckins: nextCheckins,
      staffRoster: nextRoster,
      staffRoles: dataStore.staffRoles,
      sheetMeta: dataStore.sheetMeta
    });

    markAllViewsDirty();
    if (onDataReady) onDataReady();
  }

  updateSyncMeta(liveLoaded ? "Live" : "Cached");
  if (refreshBtn) refreshBtn.style.opacity = "1";
}

  Object.assign(G, { normalizeStaffName, getStaffRole, loadAllData });
})(window.GainApp = window.GainApp || {});
