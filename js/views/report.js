(function (G) {
  "use strict";
  const { AGE_GROUPS, DOW_TH, GYMMO_SHEETS, SLOT_COLORS, SLOT_LABELS, STORAGE_KEY_GYMMO_CACHE, STORAGE_KEY_TRAINER_CACHE, normalizeStaffName, dataStore, state, applyChartDefaults, chartTitleColor, debounce, fmtMoney, fmtNumRaw, formatThaiMonthLabel, formatThaiRange, getSlotIdx, heatBg, isDark, maskName, parseCSV, parseNumberSafe, readCache, statusBadge, writeCache } = G;
// Gain Optima Owner Console — Customer Analytics & Trainer Log Module
const PAGE_SIZE = 50;
let RAW = null;
let trainerLogsOnly = null;
let initialized = false;
let loadingReport = false;
let loadingTrainer = false;
let activeSubTab = "rep_sec1";
const renderedTabs = {};
const charts = {};

let s1Sort = { col: "spend", asc: false };
let s1Page = 1;
let s2View = "cust";
let s2CustSort = { col: "inc", asc: false };
let s2TxSort = { col: "dt", asc: false };
let s2Page = 1;
let s3Sort = { col: "rev", asc: false };
let s4Mode = "slot";
let s5Gran = "month";
let s5Sort = { col: "key", asc: true };
let s5Page = 1;
let s6Scope = "attendance";
let s6TrainerSort = { col: "sessions", asc: false };

function destroyChart(id) {
  if (charts[id]) {
    charts[id].destroy();
    delete charts[id];
  }
}

/* ==================== FLEXIBLE GYMMO CSV PARSERS (SINGLE-PASS) ==================== */
function findCol(headers, patterns) {
  const lower = headers.map((h) => String(h || "").trim().toLowerCase());
  for (const pat of patterns) {
    const idx = lower.findIndex((h) => (pat instanceof RegExp ? pat.test(h) : h.includes(pat)));
    if (idx >= 0) return idx;
  }
  return -1;
}

const THAI_MONTH_MAP = {
  "ม.ค.": 1, "มกราคม": 1,
  "ก.พ.": 2, "กุมภาพันธ์": 2,
  "มี.ค.": 3, "มีนาคม": 3,
  "เม.ย.": 4, "เมษายน": 4,
  "พ.ค.": 5, "พฤษภาคม": 5,
  "มิ.ย.": 6, "มิถุนายน": 6,
  "ก.ค.": 7, "กรกฎาคม": 7,
  "ส.ค.": 8, "สิงหาคม": 8,
  "ก.ย.": 9, "กันยายน": 9,
  "ต.ค.": 10, "ตุลาคม": 10,
  "พ.ย.": 11, "พฤศจิกายน": 11,
  "ธ.ค.": 12, "ธันวาคม": 12
};

function parseDateFlexible(raw) {
  const s = String(raw || "").trim();
  if (!s || s === "-") return null;
  let m = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) {
    let y = Number(m[1]);
    if (y > 2400) y -= 543;
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const hh = m[4] !== undefined ? Number(m[4]) : 0;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return { y, mo, d, hh, iso: `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` };
    }
  }
  m = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})(?:[,\s]+(\d{1,2}):(\d{2}))?/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    let y = Number(m[3]);
    if (y > 2400) y -= 543;
    let d = a;
    let mo = b;
    if (b > 12 && a <= 12) {
      mo = a;
      d = b;
    }
    const hh = m[4] !== undefined ? Number(m[4]) : 0;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return { y, mo, d, hh, iso: `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` };
    }
  }
  // Thai date: "4 พ.ค. 2026" or "4 พ.ค. 2569"
  m = s.match(/^(\d{1,2})\s+([^\s\d]+)\s+(\d{4})(?:[,\s]+(\d{1,2}):(\d{2}))?/);
  if (m) {
    const d = Number(m[1]);
    const mo = THAI_MONTH_MAP[m[2].trim()];
    let y = Number(m[3]);
    if (y > 2400) y -= 543;
    const hh = m[4] !== undefined ? Number(m[4]) : 0;
    if (mo && d >= 1 && d <= 31) {
      return { y, mo, d, hh, iso: `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` };
    }
  }
  return null;
}

function computeAgeGroup(birthParsed) {
  if (!birthParsed || birthParsed.y >= new Date().getFullYear() - 2 || birthParsed.y < 1920) {
    return { age: null, ag: "ไม่ระบุ / ข้อมูลไม่สมบูรณ์" };
  }
  const now = new Date();
  let age = now.getFullYear() - birthParsed.y;
  if (now.getMonth() + 1 < birthParsed.mo || (now.getMonth() + 1 === birthParsed.mo && now.getDate() < birthParsed.d)) {
    age -= 1;
  }
  if (age < 5 || age > 105) return { age: null, ag: "ไม่ระบุ / ข้อมูลไม่สมบูรณ์" };
  if (age < 20) return { age, ag: "ต่ำกว่า 20 ปี" };
  if (age < 30) return { age, ag: "20 - 29 ปี" };
  if (age < 40) return { age, ag: "30 - 39 ปี" };
  if (age < 50) return { age, ag: "40 - 49 ปี" };
  if (age < 60) return { age, ag: "50 - 59 ปี" };
  return { age, ag: "60 ปีขึ้นไป" };
}

function getISOWeekInfo(isoDate) {
  const dt = new Date(isoDate + "T12:00:00");
  const dayNum = (dt.getDay() + 6) % 7;
  const mon = new Date(dt.getTime() - dayNum * 86400000);
  const thu = new Date(mon.getTime() + 3 * 86400000);
  const weekYear = thu.getFullYear();
  const jan4 = new Date(weekYear, 0, 4, 12, 0, 0);
  const jan4Day = (jan4.getDay() + 6) % 7;
  const week1Mon = new Date(jan4.getTime() - jan4Day * 86400000);
  const weekNo = Math.floor((mon - week1Mon) / (7 * 86400000)) + 1;
  const monIso = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, "0")}-${String(mon.getDate()).padStart(2, "0")}`;
  return {
    dow: dayNum,
    weekKey: `${weekYear}-W${String(weekNo).padStart(2, "0")}`,
    weekLabel: `${weekYear}-W${String(weekNo).padStart(2, "0")} (เริ่ม ${monIso})`
  };
}

function parseCsvSafe(csvText) {
  if (!csvText || csvText.trim().startsWith("<")) return [];
  const rows = parseCSV(csvText);
  return rows.length >= 2 ? rows : [];
}

function normalizeMemberStatus(raw) {
  const s = String(raw || "").trim();
  const l = s.toLowerCase();
  if (!s || s === "เปิดใช้งาน" || l === "active") return "Active";
  if (s === "พร้อมใช้งาน" || l === "ready to use" || l === "ready") return "Ready to use";
  if (s.includes("พัก") || l === "on hold") return "On hold";
  if (s.includes("ไม่") || s.includes("หมดอายุ") || l === "inactive") return "Inactive";
  return s;
}

function buildRawFromParsedRows(mRows, fRows, cRows) {
  if (mRows.length < 2 && fRows.length < 2 && cRows.length < 2) return null;

  const memberById = new Map();
  const memberByName = new Map();
  const memberByFirst = new Map();
  const memberByCode = new Map();
  const members = [];

  if (mRows.length >= 2) {
    const h = mRows[0];
    const iId = findCol(h, ["member id", "รหัสสมาชิก", "member_id", /^id$/]);
    const iName = findCol(h, ["ชื่อ-นามสกุล", "ชื่อลูกค้า", "ชื่อสมาชิก", "ชื่อ", "full name", "name"]);
    const iLast = findCol(h, ["นามสกุล", "last name", "surname"]);
    const iBday = findCol(h, ["วันเกิด", "birth", "dob"]);
    const iStatus = findCol(h, ["กลุ่มสถานะ", "สถานะ", "status"]);

    for (let r = 1; r < mRows.length; r++) {
      const cols = mRows[r];
      const id = (cols[iId >= 0 ? iId : 0] || "").trim();
      const firstName = (cols[iName >= 0 ? iName : 1] || "").trim();
      let name = firstName;
      if (iLast >= 0 && cols[iLast] && !name.includes(cols[iLast].trim())) {
        name = `${name} ${cols[iLast].trim()}`.trim();
      }
      if (!id && !name) continue;
      const key = id || name;
      if (memberById.has(key)) continue;

      const rawBday = iBday >= 0 ? (cols[iBday] || "").trim() : "";
      const parsedBday = parseDateFlexible(rawBday);
      const { age, ag } = computeAgeGroup(parsedBday);
      const bdayDisplay = parsedBday
        ? `${String(parsedBday.d).padStart(2, "0")}/${String(parsedBday.mo).padStart(2, "0")}/${parsedBday.y}`
        : "-";
      const st = normalizeMemberStatus(iStatus >= 0 ? cols[iStatus] : "");

      const rec = { id: id || `M-${r}`, name: name || id, bday: bdayDisplay, age, ag, st, chk: 0, spend: 0 };
      members.push(rec);
      memberById.set(rec.id, rec);
      memberByName.set(rec.name.toLowerCase(), rec);
      if (firstName) memberByFirst.set(firstName.toLowerCase(), rec);
      const codeMatch = firstName.match(/^(\d+)\s+/);
      if (codeMatch) memberByCode.set(codeMatch[1], rec);
    }
  }

  const finance = [];
  if (fRows.length >= 2) {
    const h = fRows[0];
    const iDt = findCol(h, ["วันที่ชำระ", "วันที่", "date", "timestamp", "created"]);
    const iTx = findCol(h, ["transaction", "เลขที่", "รหัสบิล", "invoice", "receipt", "bill", "tx"]);
    const iMid = findCol(h, ["member id", "รหัสสมาชิก", "member_id"]);
    const iName = findCol(h, ["sold to", "ชื่อลูกค้า", "ชื่อสมาชิก", "ชื่อ-นามสกุล", "customer", "member", /^ชื่อ$/]);
    const iPkg = findCol(h, ["order name", "แพคเกจ", "แพ็กเกจ", "รายการ", "package", "item", "product"]);
    const iType = findCol(h, ["ประเภทแพคเกจ", "ประเภท", "category", "type"]);
    const iPay = findCol(h, ["payment method", "วิธีชำระ", "ช่องทาง", "payment", "method"]);
    const iInc = findCol(h, ["price including", "including vat", "ยอดรวม", "รวม vat", "สุทธิ", "ราคา", "total", "amount", "grand"]);
    const iExc = findCol(h, ["ก่อน vat", "subtotal", "before vat", "excl"]);
    const iSt = findCol(h, ["สถานะ", "status"]);

    for (let r = 1; r < fRows.length; r++) {
      const cols = fRows[r];
      const parsedDt = parseDateFlexible(cols[iDt >= 0 ? iDt : 0]);
      const dt = parsedDt ? parsedDt.iso : (cols[iDt >= 0 ? iDt : 0] || "").trim().slice(0, 10);
      if (!dt) continue;
      const tx = iTx >= 0 ? (cols[iTx] || "").trim() : `TX-${r}`;
      const mid = iMid >= 0 ? (cols[iMid] || "").trim() : "N/A";
      const name = (iName >= 0 ? (cols[iName] || "").trim() : "") || mid;
      const pkg = (iPkg >= 0 ? (cols[iPkg] || "").trim() : "") || "-";
      const type = (iType >= 0 ? (cols[iType] || "").trim() : "") || "ไม่จำกัด";
      const pay = (iPay >= 0 ? (cols[iPay] || "").trim() : "") || "-";
      const inc = parseNumberSafe(cols[iInc >= 0 ? iInc : -1]);
      const exc = iExc >= 0 ? parseNumberSafe(cols[iExc]) : Number((inc / 1.07).toFixed(2));
      const st = (iSt >= 0 ? (cols[iSt] || "").trim() : "") || "ชำระแล้ว";

      const strippedName = name.replace(/\s+[^\s]+\.$/, "").trim().toLowerCase();
      const codeMatch = name.match(/^(\d+)\s+/);
      const mem =
        memberById.get(mid) ||
        memberByName.get(name.toLowerCase()) ||
        memberByFirst.get(strippedName) ||
        (codeMatch ? memberByCode.get(codeMatch[1]) : null) ||
        null;
      if (mem && st === "ชำระแล้ว") mem.spend += inc;

      finance.push({
        dt,
        mo: dt.slice(0, 7),
        tx,
        mid: mem ? mem.id : mid,
        name: mem ? mem.name : name,
        ag: mem ? mem.ag : "ไม่ระบุ / ข้อมูลไม่สมบูรณ์",
        mst: mem ? mem.st : "-",
        pkg,
        type,
        pay,
        inc,
        exc,
        st
      });
    }
  }

  const chkPkgList = [];
  const chkPkgIdx = new Map();
  const weekMap = new Map();
  const rawCheckins = [];

  if (cRows.length >= 2) {
    const h = cRows[0];
    const iDt = findCol(h, ["วันที่", "เวลาเช็คอิน", "check-in", "checkin", "timestamp", "date"]);
    const iTime = findCol(h, ["เวลา", "time"]);
    const iMid = findCol(h, ["member id", "รหัสสมาชิก", "member_id"]);
    const iName = findCol(h, ["ชื่อ", "member", "customer", "name"]);
    const iPkg = findCol(h, ["แพคเกจ", "แพ็กเกจ", "package"]);

    for (let r = 1; r < cRows.length; r++) {
      const cols = cRows[r];
      const parsedDt = parseDateFlexible(cols[iDt >= 0 ? iDt : 0]);
      if (!parsedDt) continue;
      let hr = parsedDt.hh;
      if (iTime >= 0 && iTime !== iDt && cols[iTime]) {
        const tm = String(cols[iTime]).match(/(\d{1,2}):(\d{2})/);
        if (tm) hr = Number(tm[1]);
      }
      const mid = iMid >= 0 ? (cols[iMid] || "").trim() : "";
      const name = iName >= 0 ? (cols[iName] || "").trim() : "";
      const mem = memberById.get(mid) || memberByName.get(name.toLowerCase()) || null;
      const memberKey = mem ? mem.id : (mid || name || `U-${r}`);
      if (mem) mem.chk += 1;

      const agIdx = AGE_GROUPS.indexOf(mem ? mem.ag : "ไม่ระบุ / ข้อมูลไม่สมบูรณ์");
      const pkgName = (iPkg >= 0 ? (cols[iPkg] || "").trim() : "") || "ไม่ระบุ";
      if (!chkPkgIdx.has(pkgName)) {
        chkPkgIdx.set(pkgName, chkPkgList.length);
        chkPkgList.push(pkgName);
      }
      const wk = getISOWeekInfo(parsedDt.iso);
      if (!weekMap.has(wk.weekKey)) weekMap.set(wk.weekKey, wk.weekLabel);

      rawCheckins.push({
        iso: parsedDt.iso,
        hr,
        memberKey,
        agIdx: agIdx >= 0 ? agIdx : AGE_GROUPS.length - 1,
        dow: wk.dow,
        weekKey: wk.weekKey,
        pkgIdx: chkPkgIdx.get(pkgName)
      });
    }
  }

  const sortedWeekKeys = Array.from(weekMap.keys()).sort();
  const weekIdxMap = new Map(sortedWeekKeys.map((k, i) => [k, i]));
  const weeks = sortedWeekKeys.map((k) => weekMap.get(k));
  const checkins = rawCheckins.map((c) => [
    c.iso,
    c.hr,
    c.memberKey,
    c.agIdx,
    0,
    c.dow,
    weekIdxMap.get(c.weekKey) ?? 0,
    c.pkgIdx
  ]);

  return {
    ageGroups: AGE_GROUPS,
    chkPackages: chkPkgList,
    weeks,
    members,
    finance,
    checkins
  };
}

function parseDurationMinutes(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (!s || s === "-") return 0;
  const num = parseNumberSafe(s);
  if (!num) return 0;
  if (s.includes("ชม") || s.includes("hr") || s.includes("hour")) {
    return Math.round(num * 60);
  }
  return Math.round(num);
}

function parseTrainerLogsRows(rows) {
  if (rows.length < 2) return [];
  const h = rows[0];
  const iDt = findCol(h, ["วันที่", "วันเวลา", "date", "start", "timestamp", "created"]);
  const iTime = findCol(h, ["เวลาเริ่ม", "เวลา", "time"]);
  const iTrainer = findCol(h, ["เทรนเนอร์", "ผู้สอน", "ครูฝึก", "trainer", "coach", "instructor", "staff", "พนักงาน"]);
  const iType = findCol(h, ["ประเภท", "type", "category", "service", "กิจกรรม"]);
  const iMid = findCol(h, ["member_id", "member id", "รหัสสมาชิก"]);
  const iMember = findCol(h, ["member_name", "ชื่อลูกค้า", "ชื่อสมาชิก", "ลูกค้า", "สมาชิก", "member", "customer", "client"]);
  const iPkg = findCol(h, ["แพคเกจ", "แพ็กเกจ", "package", "คลาส", "class", "รายละเอียด", "detail", "note", "หมายเหตุ"]);
  const iDur = findCol(h, ["duration", "ระยะเวลา", "นาที", "ชั่วโมง", "minutes", "hours", "min"]);
  const iStatus = findCol(h, ["สถานะ", "status", "state"]);

  const logs = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    if (!cols || cols.every((c) => !String(c || "").trim())) continue;

    const parsedDt = parseDateFlexible(cols[iDt >= 0 ? iDt : 0]);
    const rawTrainer = (iTrainer >= 0 ? (cols[iTrainer] || "").trim() : "") || "ไม่ระบุเทรนเนอร์";
    if (!parsedDt && rawTrainer === "ไม่ระบุเทรนเนอร์") continue;
    const trainer = normalizeStaffName(rawTrainer) || rawTrainer;

    let hr = parsedDt ? parsedDt.hh : 0;
    let timeStr = "";
    if (iTime >= 0 && iTime !== iDt && cols[iTime]) {
      const tm = String(cols[iTime]).match(/(\d{1,2}):(\d{2})/);
      if (tm) {
        hr = Number(tm[1]);
        timeStr = `${String(hr).padStart(2, "0")}:${tm[2]}`;
      }
    } else if (iDt >= 0 && cols[iDt]) {
      const tm = String(cols[iDt]).match(/(\d{1,2}):(\d{2})/);
      if (tm) {
        hr = Number(tm[1]);
        timeStr = `${String(hr).padStart(2, "0")}:${tm[2]}`;
      }
    }

    const iso = parsedDt ? parsedDt.iso : "";
    const mo = iso ? iso.slice(0, 7) : "";
    const wk = iso ? getISOWeekInfo(iso) : { dow: 0 };
    const type = (iType >= 0 ? (cols[iType] || "").trim() : "") || "PT";
    const mid = iMid >= 0 ? (cols[iMid] || "").trim() : "";
    const member = (iMember >= 0 ? (cols[iMember] || "").trim() : "") || mid || "-";
    const pkg = (iPkg >= 0 ? (cols[iPkg] || "").trim() : "") || "-";
    const dur = iDur >= 0 ? parseDurationMinutes(cols[iDur]) : 0;
    const status = (iStatus >= 0 ? (cols[iStatus] || "").trim() : "") || "เสร็จสิ้น";

    logs.push({
      dt: timeStr ? `${iso} ${timeStr}`.trim() : iso,
      iso,
      mo,
      hr,
      slot: getSlotIdx(hr),
      dow: wk.dow,
      timeStr,
      trainer,
      type,
      mid,
      member,
      pkg,
      dur,
      status
    });
  }
  return logs;
}

/* ==================== DATA LOADING (LIGHTWEIGHT TRAINER LOG + FULL REPORT) ==================== */
function getTrainerLogs() {
  return (RAW && RAW.trainerLogs) || trainerLogsOnly || [];
}

function populateSelect(id, items, defaultLabel = "ทั้งหมด", fmtFn = null) {
  const el = document.getElementById(id);
  if (!el) return;
  const prev = el.value;
  el.innerHTML = `<option value="">${defaultLabel}</option>` + items.map((v) => `<option value="${v}">${fmtFn ? fmtFn(v) : v}</option>`).join("");
  if (prev && items.includes(prev)) el.value = prev;
}

function isTrainerInAttendance(trainerName) {
  const canonical = normalizeStaffName(trainerName);
  return dataStore.allowedStaff.has(trainerName) || Boolean(canonical && dataStore.allowedStaff.has(canonical));
}

function getScopedTrainerLogs(allLogs) {
  return s6Scope === "attendance" ? allLogs.filter((l) => isTrainerInAttendance(l.trainer)) : allLogs;
}

function initTrainerControls() {
  initMobileFilterToggles();
  const tLogs = getScopedTrainerLogs(getTrainerLogs());
  const tTrainers = [...new Set(tLogs.map((t) => t.trainer))].filter(Boolean).sort();
  const tTypes = [...new Set(tLogs.map((t) => t.type))].filter(Boolean).sort();
  const tMos = [...new Set(tLogs.map((t) => t.mo))].filter(Boolean).sort().reverse();
  populateSelect("rep_s6_trainer", tTrainers, "ทั้งหมด");
  populateSelect("rep_s6_type", tTypes, "ทั้งหมด");
  populateSelect("rep_s6_mo", tMos, "ทุกเดือน", formatThaiMonthLabel);

  const trainerSheetBtn = document.getElementById("repOpenTrainerSheetBtn");
  if (trainerSheetBtn) trainerSheetBtn.href = GYMMO_SHEETS.trainerEditUrl;
}

function initReportControls() {
  applyChartDefaults();
  renderTopKpis();

  const finTypes = [...new Set(RAW.finance.map((f) => f.type))].filter(Boolean).sort();
  const finPkgs = [...new Set(RAW.finance.map((f) => f.pkg))].filter(Boolean).sort();
  const finMos = [...new Set(RAW.finance.map((f) => f.mo))].filter(Boolean).sort().reverse();
  const finPays = [...new Set(RAW.finance.map((f) => f.pay))].filter(Boolean).sort();
  const chkMos = [...new Set(RAW.checkins.map((c) => c[0].slice(0, 7)))].filter(Boolean).sort().reverse();
  const chkYrs = [...new Set(RAW.checkins.map((c) => c[0].slice(0, 4)))].filter(Boolean).sort().reverse();

  ["rep_s1_ag", "rep_s2_ag", "rep_s3_ag", "rep_s4_ag", "rep_s5_ag"].forEach((id) => populateSelect(id, RAW.ageGroups));
  ["rep_s2_type", "rep_s3_type"].forEach((id) => populateSelect(id, finTypes));
  ["rep_s2_pkg", "rep_s3_pkg"].forEach((id) => populateSelect(id, finPkgs));
  ["rep_s2_mo", "rep_s3_mo"].forEach((id) => populateSelect(id, finMos, "ทุกเดือน", formatThaiMonthLabel));
  populateSelect("rep_s2_pay", finPays);
  populateSelect("rep_s4_mo", chkMos, "ทุกเดือน", formatThaiMonthLabel);
  populateSelect("rep_s4_pkg", RAW.chkPackages);
  populateSelect("rep_s5_yr", chkYrs, "ทุกปี");
  populateSelect("rep_s5_mo", chkMos, "ทุกเดือน", formatThaiMonthLabel);

  initTrainerControls();

  if (!initialized) {
    initialized = true;
    initMobileFilterToggles();
  }
}

async function loadTrainerLogOnly(force = false) {
  if (RAW && !force) {
    initTrainerControls();
    applyChartDefaults();
    renderSec6();
    return;
  }
  if (trainerLogsOnly && !force) {
    initTrainerControls();
    applyChartDefaults();
    renderSec6();
    return;
  }
  if (loadingTrainer) return;
  loadingTrainer = true;

  // 1. Instant paint from trainer cache
  if (!force) {
    const cached = readCache(STORAGE_KEY_TRAINER_CACHE);
    if (Array.isArray(cached) && cached.length > 0) {
      trainerLogsOnly = cached;
      initTrainerControls();
      applyChartDefaults();
      renderSec6();
    }
  }

  // 2. Fetch ONLY Trainer_Log sheet
  try {
    const tRes = await fetch(`${GYMMO_SHEETS.trainerLogCsvUrl}&_t=${Date.now()}`, { cache: "no-store" });
    const tCsv = tRes.ok ? await tRes.text() : "";
    const tRows = parseCsvSafe(tCsv);
    if (tRows.length >= 2) {
      const parsed = parseTrainerLogsRows(tRows);
      if (parsed.length > 0) {
        trainerLogsOnly = parsed;
        if (RAW) RAW.trainerLogs = parsed;
        writeCache(STORAGE_KEY_TRAINER_CACHE, parsed);
      }
    }
  } catch (err) {
    console.warn("Trainer_Log live fetch skipped/failed:", err);
  }

  // 3. Fallback to gymmo_snapshot.json only if still empty
  if ((!trainerLogsOnly || trainerLogsOnly.length === 0) && !RAW) {
    try {
      const snapRes = await fetch(`./gymmo_snapshot.json?t=${Date.now()}`);
      if (snapRes.ok) {
        const snap = await snapRes.json();
        trainerLogsOnly = snap.trainerLogs || [];
      }
    } catch (_) {}
  }

  loadingTrainer = false;
  if (state.view === "staff" && state.staffSubTab === "rep_sec6") {
    initTrainerControls();
    applyChartDefaults();
    renderSec6();
  }
}

async function loadReportData(force = false) {
  if (loadingReport) return;
  if (RAW && !force) {
    renderActiveSubTab();
    return;
  }
  loadingReport = true;

  // 1. Instant paint from cached Gymmo dataset if present
  if (!RAW && !force) {
    const cachedRaw = readCache(STORAGE_KEY_GYMMO_CACHE);
    if (cachedRaw && Array.isArray(cachedRaw.members) && cachedRaw.members.length > 0) {
      RAW = cachedRaw;
      initReportControls();
      renderActiveSubTab();
    }
  }

  const cacheBust = `&_t=${Date.now()}`;
  let liveRaw = null;
  let liveTrainerLogs = [];
  let tValid = false;

  try {
    const [mRes, fRes, cRes, tRes] = await Promise.all([
      fetch(GYMMO_SHEETS.membersCsvUrl + cacheBust, { cache: "no-store" }),
      fetch(GYMMO_SHEETS.financeCsvUrl + cacheBust, { cache: "no-store" }),
      fetch(GYMMO_SHEETS.checkinsCsvUrl + cacheBust, { cache: "no-store" }),
      fetch(GYMMO_SHEETS.trainerLogCsvUrl + cacheBust, { cache: "no-store" })
    ]);
    const [mCsv, fCsv, cCsv, tCsv] = await Promise.all([
      mRes.ok ? mRes.text() : "",
      fRes.ok ? fRes.text() : "",
      cRes.ok ? cRes.text() : "",
      tRes.ok ? tRes.text() : ""
    ]);

    const mRows = parseCsvSafe(mCsv);
    const fRows = parseCsvSafe(fCsv);
    const cRows = parseCsvSafe(cCsv);
    const tRows = parseCsvSafe(tCsv);

    if (tRows.length >= 2) {
      liveTrainerLogs = parseTrainerLogsRows(tRows);
      tValid = liveTrainerLogs.length > 0;
      if (tValid) {
        trainerLogsOnly = liveTrainerLogs;
        writeCache(STORAGE_KEY_TRAINER_CACHE, liveTrainerLogs);
      }
    }

    if (mRows.length >= 2 || fRows.length >= 2 || cRows.length >= 2) {
      liveRaw = buildRawFromParsedRows(mRows, fRows, cRows);
    }
  } catch (err) {
    console.warn("Gymmo Google Sheet fetch skipped/failed, using snapshot:", err);
  }

  if (liveRaw && liveRaw.members.length > 0 && liveRaw.finance.length > 0 && liveRaw.checkins.length > 0) {
    RAW = { ...liveRaw, trainerLogs: liveTrainerLogs };
  } else {
    try {
      const snapRes = await fetch(`./gymmo_snapshot.json?t=${Date.now()}`);
      if (snapRes.ok) {
        const snap = await snapRes.json();
        if (liveRaw || tValid) {
          RAW = {
            ageGroups: liveRaw && liveRaw.members.length ? liveRaw.ageGroups : snap.ageGroups,
            chkPackages: liveRaw && liveRaw.checkins.length ? liveRaw.chkPackages : snap.chkPackages,
            weeks: liveRaw && liveRaw.checkins.length ? liveRaw.weeks : snap.weeks,
            members: liveRaw && liveRaw.members.length ? liveRaw.members : snap.members,
            finance: liveRaw && liveRaw.finance.length ? liveRaw.finance : snap.finance,
            checkins: liveRaw && liveRaw.checkins.length ? liveRaw.checkins : snap.checkins,
            trainerLogs: tValid ? liveTrainerLogs : (snap.trainerLogs || [])
          };
        } else {
          RAW = { ...snap, trainerLogs: snap.trainerLogs || [] };
        }
      }
    } catch (e) {
      console.error("Failed to load gymmo_snapshot.json:", e);
    }
  }

  loadingReport = false;

  if (!RAW) {
    return;
  }

  writeCache(STORAGE_KEY_GYMMO_CACHE, RAW);

  initReportControls();
  Object.keys(renderedTabs).forEach((k) => delete renderedTabs[k]);
  if (state.view === "report") renderActiveSubTab();
  if (state.view === "staff" && state.staffSubTab === "rep_sec6") {
    applyChartDefaults();
    renderSec6();
  }
}

function initMobileFilterToggles() {
  document.querySelectorAll("#view-report .rep-filter-bar").forEach((bar) => {
    if (bar.previousElementSibling && bar.previousElementSibling.classList.contains("rep-mobile-filter-toggle")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "rep-mobile-filter-toggle";
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-label", "ตัวกรองข้อมูล");
    btn.innerHTML = `<span class="mf-left"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" stroke-linecap="round" /></svg><span class="mf-count"></span></span><span class="mf-chevron">▾</span>`;
    bar.parentNode.insertBefore(btn, bar);

    const updateCount = () => {
      let active = 0;
      bar.querySelectorAll("select, input").forEach((el) => {
        const def = el.tagName === "SELECT" ? (el.querySelector("option[selected]")?.value || "") : "";
        if (el.value && el.value !== def) active++;
      });
      btn.querySelector(".mf-count").textContent = active > 0 ? String(active) : "";
    };

    btn.addEventListener("click", () => {
      const isOpen = bar.classList.toggle("mobile-open");
      btn.classList.toggle("open", isOpen);
      btn.setAttribute("aria-expanded", String(isOpen));
    });
    bar.addEventListener("change", updateCount);
    bar.addEventListener("input", updateCount);
    bar.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => setTimeout(updateCount, 0)));
    updateCount();
  });

  // Wire Trainer Log inline popover filter (#rep_s6_filter_btn)
  const s6Btn = document.getElementById("rep_s6_filter_btn");
  const s6Overlay = document.getElementById("rep_s6_filter_overlay");
  const s6Bar = document.getElementById("rep_s6_filter_bar");
  const s6Badge = document.getElementById("rep_s6_filter_badge");
  const s6Done = document.getElementById("rep_s6_filter_done");
  if (s6Btn && s6Overlay && s6Bar && !s6Btn.dataset.bound) {
    s6Btn.dataset.bound = "1";
    const setPopupOpen = (open) => {
      s6Overlay.classList.toggle("open", open);
      s6Btn.setAttribute("aria-expanded", String(open));
    };
    const updateS6Count = () => {
      let active = 0;
      s6Bar.querySelectorAll("select, input").forEach((el) => {
        if (el.value) active++;
      });
      if (s6Badge) {
        s6Badge.textContent = String(active);
        s6Badge.classList.toggle("hidden", active === 0);
      }
      s6Btn.classList.toggle("has-filters", active > 0);
    };
    s6Btn.addEventListener("click", (e) => {
      e.stopPropagation();
      setPopupOpen(!s6Overlay.classList.contains("open"));
    });
    if (s6Done) s6Done.addEventListener("click", () => setPopupOpen(false));
    document.addEventListener("click", (e) => {
      if (s6Overlay.classList.contains("open") && !s6Overlay.contains(e.target) && !s6Btn.contains(e.target)) {
        setPopupOpen(false);
      }
    });
    s6Bar.addEventListener("change", updateS6Count);
    s6Bar.addEventListener("input", updateS6Count);
    s6Bar.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => setTimeout(updateS6Count, 0)));
    updateS6Count();
  }
}

function renderTopKpis() {
  const el = document.getElementById("rep_topKpis");
  if (!el || !RAW) return;
  const totalMem = RAW.members.length;
  const paidTx = RAW.finance.filter((f) => f.st === "ชำระแล้ว");
  const paidRev = paidTx.reduce((s, x) => s + x.inc, 0);
  const paidBuyers = new Set(paidTx.map((x) => (x.mid !== "N/A" ? x.mid : x.name))).size;

  el.innerHTML = `
    <div class="card kpi-card">
      <div class="kpi-label">สมาชิกทั้งหมด (Unique Members)</div>
      <div class="kpi-value tabular">${fmtNumRaw(totalMem)} คน</div>
    </div>
    <div class="card kpi-card kpi-primary">
      <div class="kpi-label">ยอดขายแพคเกจรวม (ชำระแล้ว)</div>
      <div class="kpi-value tabular" style="color:var(--gold)">${fmtMoney(paidRev)}</div>
      <div class="kpi-muted" style="font-size:11.5px">${fmtNumRaw(paidTx.length)} รายการ • เฉลี่ย ${paidBuyers ? fmtMoney(paidRev / paidBuyers) : "฿0"}/คน</div>
    </div>
  `;
}

function renderActiveSubTab() {
  if (!RAW) return;
  applyChartDefaults();
  renderTopKpis();
  if (activeSubTab === "rep_sec1") renderSec1();
  if (activeSubTab === "rep_sec2") renderSec2();
  if (activeSubTab === "rep_sec3") renderSec3();
  if (activeSubTab === "rep_sec4") renderSec4();
  if (activeSubTab === "rep_sec5") renderSec5();
  renderedTabs[activeSubTab] = true;
}

function switchSubTab(secId) {
  activeSubTab = secId;
  document.querySelectorAll("#view-report .rep-section").forEach((s) => s.classList.toggle("active", s.id === secId));
  document.querySelectorAll("#repSubTabs .rep-tab-btn").forEach((b) => {
    const isAct = b.dataset.sec === secId;
    b.classList.toggle("active", isAct);
    if (isAct) b.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  });
  if (RAW && !renderedTabs[secId]) {
    renderActiveSubTab();
  }
}

/* ==================== SECTION 1: DEMOGRAPHICS ==================== */
function renderSec1() {
  if (!RAW) return;
  const ag = document.getElementById("rep_s1_ag").value;
  const st = document.getElementById("rep_s1_st").value;
  const q = document.getElementById("rep_s1_q").value.trim().toLowerCase();

  const filtered = RAW.members.filter((m) => {
    if (ag && m.ag !== ag) return false;
    if (st && m.st !== st) return false;
    if (q && !(m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q))) return false;
    return true;
  });

  const validAges = filtered.filter((m) => m.age !== null).map((m) => m.age);
  const avgAge = validAges.length ? (validAges.reduce((a, b) => a + b, 0) / validAges.length).toFixed(1) : "-";
  const sumSpend = filtered.reduce((s, m) => s + m.spend, 0);
  const sumChk = filtered.reduce((s, m) => s + m.chk, 0);

  const groups = {};
  RAW.ageGroups.forEach((g) => (groups[g] = { cnt: 0, Active: 0, "Ready to use": 0, "On hold": 0, Inactive: 0, ageSum: 0, ageCnt: 0, spend: 0 }));
  filtered.forEach((m) => {
    const g = groups[m.ag] || groups[RAW.ageGroups[RAW.ageGroups.length - 1]];
    g.cnt++;
    g[m.st] = (g[m.st] || 0) + 1;
    g.spend += m.spend;
    if (m.age !== null) {
      g.ageSum += m.age;
      g.ageCnt++;
    }
  });

  const total = filtered.length || 1;
  let sumHtml = "";
  let tAct = 0, tRdy = 0, tHld = 0, tIna = 0, tSp = 0;
  RAW.ageGroups.forEach((g) => {
    const d = groups[g];
    if (ag && g !== ag) return;
    tAct += d.Active;
    tRdy += d["Ready to use"];
    tHld += d["On hold"];
    tIna += d.Inactive;
    tSp += d.spend;
    sumHtml += `<tr>
      <td><strong>${g}</strong></td>
      <td class="text-right tabular">${fmtNumRaw(d.cnt)}</td>
      <td class="text-right tabular">${((d.cnt / total) * 100).toFixed(1)}%</td>
      <td class="text-right tabular">${fmtNumRaw(d.Active)}</td>
      <td class="text-right tabular">${fmtNumRaw(d["Ready to use"])}</td>
      <td class="text-right tabular">${fmtNumRaw(d["On hold"])}</td>
      <td class="text-right tabular">${fmtNumRaw(d.Inactive)}</td>
      <td class="text-right tabular">${d.ageCnt ? (d.ageSum / d.ageCnt).toFixed(1) : "-"}</td>
      <td class="text-right tabular">${fmtMoney(d.spend)}</td>
    </tr>`;
  });

  const pctOf = (n) => ((n / total) * 100).toFixed(1);
  document.getElementById("rep_s1_kpis").innerHTML = `
    <div class="rep-mini-kpi">สมาชิกที่ตรงเงื่อนไข: <strong class="tabular">${fmtNumRaw(filtered.length)} คน</strong></div>
    <div class="rep-mini-kpi">Active: <strong class="tabular" style="color:#059669">${fmtNumRaw(tAct)} (${pctOf(tAct)}%)</strong></div>
    <div class="rep-mini-kpi">Ready to use: <strong class="tabular" style="color:#2563EB">${fmtNumRaw(tRdy)} (${pctOf(tRdy)}%)</strong></div>
    <div class="rep-mini-kpi">On hold: <strong class="tabular" style="color:#D4AF37">${fmtNumRaw(tHld)} (${pctOf(tHld)}%)</strong></div>
    <div class="rep-mini-kpi">Inactive: <strong class="tabular" style="color:var(--text-muted)">${fmtNumRaw(tIna)} (${pctOf(tIna)}%)</strong></div>
    <div class="rep-mini-kpi">อายุเฉลี่ย: <strong class="tabular">${avgAge} ปี</strong></div>
    <div class="rep-mini-kpi">ยอดซื้อรวม: <strong class="tabular">${fmtMoney(sumSpend)}</strong></div>
    <div class="rep-mini-kpi">ยอด Check-in รวม: <strong class="tabular">${fmtNumRaw(sumChk)} ครั้ง</strong></div>
  `;
  document.getElementById("rep_s1_sum_body").innerHTML = sumHtml;
  document.getElementById("rep_s1_sum_foot").innerHTML = `<tr>
    <td>รวมทั้งหมด</td>
    <td class="text-right tabular">${fmtNumRaw(filtered.length)}</td>
    <td class="text-right tabular">100.0%</td>
    <td class="text-right tabular">${fmtNumRaw(tAct)}</td>
    <td class="text-right tabular">${fmtNumRaw(tRdy)}</td>
    <td class="text-right tabular">${fmtNumRaw(tHld)}</td>
    <td class="text-right tabular">${fmtNumRaw(tIna)}</td>
    <td class="text-right tabular">${avgAge}</td>
    <td class="text-right tabular">${fmtMoney(tSp)}</td>
  </tr>`;

  if (typeof Chart !== "undefined") {
    destroyChart("s1_age");
    charts["s1_age"] = new Chart(document.getElementById("rep_chart_s1_age"), {
      type: "bar",
      data: {
        labels: RAW.ageGroups,
        datasets: [{ label: "จำนวนสมาชิก (คน)", data: RAW.ageGroups.map((g) => groups[g].cnt), backgroundColor: "#D4AF37", borderRadius: 6 }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { title: { display: true, text: "จำนวนสมาชิกจำแนกตามช่วงวัย", color: chartTitleColor(), font: { size: 13.5, weight: "600" } }, legend: { display: false } },
        scales: { y: { beginAtZero: true } }
      }
    });

    destroyChart("s1_status");
    charts["s1_status"] = new Chart(document.getElementById("rep_chart_s1_status"), {
      type: "doughnut",
      data: {
        labels: ["Active", "Ready to use", "On hold", "Inactive"],
        datasets: [{
          data: [tAct, tRdy, tHld, tIna],
          backgroundColor: ["#059669", "#2563EB", "#D4AF37", "#A1A1AA"],
          borderColor: isDark() ? "#101014" : "#FFFFFF",
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "62%",
        plugins: { title: { display: true, text: "สัดส่วนสถานะสมาชิก", color: chartTitleColor(), font: { size: 13.5, weight: "600" } }, legend: { position: window.innerWidth <= 768 ? "bottom" : "right" } }
      }
    });
  }

  const sorted = [...filtered].sort((a, b) => {
    let va = a[s1Sort.col];
    let vb = b[s1Sort.col];
    if (va === null) va = -1;
    if (vb === null) vb = -1;
    if (typeof va === "string") return s1Sort.asc ? va.localeCompare(vb, "th") : vb.localeCompare(va, "th");
    return s1Sort.asc ? va - vb : vb - va;
  });
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  if (s1Page > totalPages) s1Page = 1;
  const slice = sorted.slice((s1Page - 1) * PAGE_SIZE, s1Page * PAGE_SIZE);

  document.getElementById("rep_s1_det_body").innerHTML = slice.map((m) => `<tr>
    <td class="tabular" style="color:var(--text-muted)">${m.id}</td>
    <td><strong>${maskName(m.name)}</strong></td>
    <td class="tabular">${m.bday}</td>
    <td class="text-right tabular">${m.age !== null ? m.age : "-"}</td>
    <td>${m.ag}</td>
    <td>${statusBadge(m.st)}</td>
    <td class="text-right tabular">${fmtNumRaw(m.chk)}</td>
    <td class="text-right tabular">${fmtMoney(m.spend)}</td>
  </tr>`).join("");

  document.getElementById("rep_s1_pag").innerHTML = `
    <span>แสดง ${fmtNumRaw(slice.length)} จาก ${fmtNumRaw(sorted.length)} รายการ (หน้า ${s1Page}/${totalPages})</span>
    <div class="rep-pag-btns">
      <button type="button" class="btn btn-secondary btn-sm" ${s1Page <= 1 ? "disabled" : ""} data-rep-page="sec1:-1">◀ ก่อนหน้า</button>
      <button type="button" class="btn btn-secondary btn-sm" ${s1Page >= totalPages ? "disabled" : ""} data-rep-page="sec1:1">ถัดไป ▶</button>
    </div>`;
}

/* ==================== SECTION 2: CUSTOMER PACKAGES ==================== */
function renderSec2() {
  if (!RAW) return;
  const st = document.getElementById("rep_s2_st").value;
  const ag = document.getElementById("rep_s2_ag").value;
  const type = document.getElementById("rep_s2_type").value;
  const pkg = document.getElementById("rep_s2_pkg").value;
  const mo = document.getElementById("rep_s2_mo").value;
  const pay = document.getElementById("rep_s2_pay").value;
  const q = document.getElementById("rep_s2_q").value.trim().toLowerCase();

  const txRows = RAW.finance.filter((f) => {
    if (st && f.st !== st) return false;
    if (ag && f.ag !== ag) return false;
    if (type && f.type !== type) return false;
    if (pkg && f.pkg !== pkg) return false;
    if (mo && f.mo !== mo) return false;
    if (pay && f.pay !== pay) return false;
    if (q && !(f.name.toLowerCase().includes(q) || f.mid.toLowerCase().includes(q) || f.pkg.toLowerCase().includes(q))) return false;
    return true;
  });

  const map = {};
  txRows.forEach((f) => {
    const k = f.mid !== "N/A" ? f.mid : f.name;
    if (!map[k]) map[k] = { mid: f.mid, name: f.name, ag: f.ag, mst: f.mst, pkgs: {}, cnt: 0, inc: 0, exc: 0, lastDt: f.dt };
    const c = map[k];
    c.cnt++;
    c.inc += f.inc;
    c.exc += f.exc;
    c.pkgs[f.pkg] = (c.pkgs[f.pkg] || 0) + 1;
    if (f.dt > c.lastDt) c.lastDt = f.dt;
  });
  const custRows = Object.values(map).map((c) => ({
    ...c,
    pkgBadges: Object.entries(c.pkgs).map(([p, n]) => `<span class="rep-badge b-pkg">${p}${n > 1 ? " ×" + n : ""}</span>`).join(" ")
  }));

  const totInc = txRows.reduce((s, x) => s + x.inc, 0);
  document.getElementById("rep_s2_kpis").innerHTML = `
    <div class="rep-mini-kpi">จำนวนลูกค้า: <strong class="tabular">${fmtNumRaw(custRows.length)} คน</strong></div>
    <div class="rep-mini-kpi">จำนวนรายการซื้อ: <strong class="tabular">${fmtNumRaw(txRows.length)} บิล</strong></div>
    <div class="rep-mini-kpi">ยอดรวม VAT: <strong class="tabular">${fmtMoney(totInc, 2)}</strong></div>
    <div class="rep-mini-kpi">เฉลี่ยต่อคน: <strong class="tabular">${fmtMoney(custRows.length ? totInc / custRows.length : 0)}</strong></div>
  `;

  if (s2View === "cust") {
    const sorted = [...custRows].sort((a, b) => {
      const va = a[s2CustSort.col];
      const vb = b[s2CustSort.col];
      if (typeof va === "string") return s2CustSort.asc ? va.localeCompare(vb, "th") : vb.localeCompare(va, "th");
      return s2CustSort.asc ? va - vb : vb - va;
    });
    const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    if (s2Page > totalPages) s2Page = 1;
    const slice = sorted.slice((s2Page - 1) * PAGE_SIZE, s2Page * PAGE_SIZE);
    document.getElementById("rep_s2_cust_body").innerHTML = slice.map((c) => `<tr>
      <td class="tabular" style="color:var(--text-muted)">${c.mid}</td>
      <td><strong>${maskName(c.name)}</strong></td>
      <td>${c.ag}</td>
      <td>${statusBadge(c.mst)}</td>
      <td style="max-width:320px">${c.pkgBadges}</td>
      <td class="text-right tabular">${fmtNumRaw(c.cnt)}</td>
      <td class="text-right tabular"><strong style="color:var(--gold)">${fmtMoney(c.inc, 2)}</strong></td>
      <td class="text-right tabular">${fmtMoney(c.exc, 2)}</td>
      <td class="tabular">${c.lastDt}</td>
    </tr>`).join("");
    document.getElementById("rep_s2_cust_pag").innerHTML = `
      <span>แสดง ${fmtNumRaw(slice.length)} จาก ${fmtNumRaw(sorted.length)} ลูกค้า (หน้า ${s2Page}/${totalPages})</span>
      <div class="rep-pag-btns">
        <button type="button" class="btn btn-secondary btn-sm" ${s2Page <= 1 ? "disabled" : ""} data-rep-page="sec2:-1">◀ ก่อนหน้า</button>
        <button type="button" class="btn btn-secondary btn-sm" ${s2Page >= totalPages ? "disabled" : ""} data-rep-page="sec2:1">ถัดไป ▶</button>
      </div>`;
  } else {
    const sorted = [...txRows].sort((a, b) => {
      const va = a[s2TxSort.col];
      const vb = b[s2TxSort.col];
      if (typeof va === "string") return s2TxSort.asc ? va.localeCompare(vb, "th") : vb.localeCompare(va, "th");
      return s2TxSort.asc ? va - vb : vb - va;
    });
    const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    if (s2Page > totalPages) s2Page = 1;
    const slice = sorted.slice((s2Page - 1) * PAGE_SIZE, s2Page * PAGE_SIZE);
    document.getElementById("rep_s2_tx_body").innerHTML = slice.map((f) => `<tr>
      <td class="tabular">${f.dt}</td>
      <td class="tabular" style="color:var(--text-muted)">${f.tx}</td>
      <td class="tabular" style="color:var(--text-muted)">${f.mid}</td>
      <td><strong>${maskName(f.name)}</strong></td>
      <td>${f.ag}</td>
      <td>${f.pkg}</td>
      <td>${f.type}</td>
      <td>${f.pay}</td>
      <td class="text-right tabular"><strong style="color:var(--gold)">${fmtMoney(f.inc, 2)}</strong></td>
      <td>${statusBadge(f.st)}</td>
    </tr>`).join("");
    document.getElementById("rep_s2_tx_pag").innerHTML = `
      <span>แสดง ${fmtNumRaw(slice.length)} จาก ${fmtNumRaw(sorted.length)} บิล (หน้า ${s2Page}/${totalPages})</span>
      <div class="rep-pag-btns">
        <button type="button" class="btn btn-secondary btn-sm" ${s2Page <= 1 ? "disabled" : ""} data-rep-page="sec2:-1">◀ ก่อนหน้า</button>
        <button type="button" class="btn btn-secondary btn-sm" ${s2Page >= totalPages ? "disabled" : ""} data-rep-page="sec2:1">ถัดไป ▶</button>
      </div>`;
  }
}

/* ==================== SECTION 3: PACKAGES BY AGE GROUP ==================== */
function renderSec3() {
  if (!RAW) return;
  const st = document.getElementById("rep_s3_st").value;
  const ag = document.getElementById("rep_s3_ag").value;
  const type = document.getElementById("rep_s3_type").value;
  const pkg = document.getElementById("rep_s3_pkg").value;
  const mo = document.getElementById("rep_s3_mo").value;

  const filtered = RAW.finance.filter((f) => {
    if (st && f.st !== st) return false;
    if (ag && f.ag !== ag) return false;
    if (type && f.type !== type) return false;
    if (pkg && f.pkg !== pkg) return false;
    if (mo && f.mo !== mo) return false;
    return true;
  });

  const piv = {};
  RAW.ageGroups.forEach((g) => (piv[g] = { buyers: new Set(), unl: 0, pt: 0, ses: 0, tot: 0, cntUnl: 0, cntPt: 0, cntSes: 0, pkgRev: {} }));
  const detMap = {};

  filtered.forEach((f) => {
    const p = piv[f.ag] || piv[RAW.ageGroups[RAW.ageGroups.length - 1]];
    p.buyers.add(f.mid);
    p.tot += f.inc;
    if (f.type === "ไม่จำกัด") {
      p.unl += f.inc;
      p.cntUnl++;
    } else if (f.type === "เทรนเนอร์ส่วนตัว") {
      p.pt += f.inc;
      p.cntPt++;
    } else {
      p.ses += f.inc;
      p.cntSes++;
    }
    p.pkgRev[f.pkg] = (p.pkgRev[f.pkg] || 0) + f.inc;

    const dk = `${f.ag}|||${f.type}|||${f.pkg}`;
    if (!detMap[dk]) detMap[dk] = { ag: f.ag, type: f.type, pkg: f.pkg, tx: 0, buyers: new Set(), rev: 0 };
    detMap[dk].tx++;
    detMap[dk].buyers.add(f.mid);
    detMap[dk].rev += f.inc;
  });

  const grandTot = filtered.reduce((s, x) => s + x.inc, 0) || 1;
  let pivHtml = "";
  let gUnl = 0, gPt = 0, gSes = 0;
  const gAllBuyers = new Set();
  const activeAgs = ag ? [ag] : RAW.ageGroups;

  activeAgs.forEach((g) => {
    const d = piv[g];
    gUnl += d.unl;
    gPt += d.pt;
    gSes += d.ses;
    d.buyers.forEach((b) => gAllBuyers.add(b));
    const topPkg = Object.entries(d.pkgRev).sort((a, b) => b[1] - a[1])[0];
    pivHtml += `<tr>
      <td><strong>${g}</strong></td>
      <td class="text-right tabular">${fmtNumRaw(d.buyers.size)}</td>
      <td class="text-right tabular">${fmtMoney(d.unl)}</td>
      <td class="text-right tabular">${fmtMoney(d.pt)}</td>
      <td class="text-right tabular">${fmtMoney(d.ses)}</td>
      <td class="text-right tabular"><strong style="color:var(--gold)">${fmtMoney(d.tot)}</strong></td>
      <td class="text-right tabular">${((d.tot / grandTot) * 100).toFixed(1)}%</td>
      <td>${topPkg ? `${topPkg[0]} (${fmtMoney(topPkg[1])})` : "-"}</td>
    </tr>`;
  });
  document.getElementById("rep_s3_piv_body").innerHTML = pivHtml;
  document.getElementById("rep_s3_piv_foot").innerHTML = `<tr>
    <td>รวมทั้งหมด</td>
    <td class="text-right tabular">${fmtNumRaw(gAllBuyers.size)}</td>
    <td class="text-right tabular">${fmtMoney(gUnl)}</td>
    <td class="text-right tabular">${fmtMoney(gPt)}</td>
    <td class="text-right tabular">${fmtMoney(gSes)}</td>
    <td class="text-right tabular">${fmtMoney(gUnl + gPt + gSes)}</td>
    <td class="text-right tabular">100.0%</td>
    <td>-</td>
  </tr>`;

  if (typeof Chart !== "undefined") {
    const ptColor = isDark() ? "#F4F4F5" : "#18181B";
    destroyChart("s3_rev");
    charts["s3_rev"] = new Chart(document.getElementById("rep_chart_s3_rev"), {
      type: "bar",
      data: {
        labels: activeAgs,
        datasets: [
          { label: "ไม่จำกัด (Membership)", data: activeAgs.map((g) => piv[g].unl), backgroundColor: "#D4AF37" },
          { label: "เทรนเนอร์ส่วนตัว (PT)", data: activeAgs.map((g) => piv[g].pt), backgroundColor: ptColor },
          { label: "เซสชัน (10 Day pass)", data: activeAgs.map((g) => piv[g].ses), backgroundColor: "#94A3B8" }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { title: { display: true, text: "ยอดขายรวม (บาท) แยกตามช่วงวัยและประเภทแพคเกจ", color: chartTitleColor(), font: { size: 13.5, weight: "600" } } },
        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } }
      }
    });

    destroyChart("s3_cnt");
    charts["s3_cnt"] = new Chart(document.getElementById("rep_chart_s3_cnt"), {
      type: "bar",
      data: {
        labels: activeAgs,
        datasets: [
          { label: "ไม่จำกัด (Membership)", data: activeAgs.map((g) => piv[g].cntUnl), backgroundColor: "#D4AF37" },
          { label: "เทรนเนอร์ส่วนตัว (PT)", data: activeAgs.map((g) => piv[g].cntPt), backgroundColor: ptColor },
          { label: "เซสชัน", data: activeAgs.map((g) => piv[g].cntSes), backgroundColor: "#94A3B8" }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { title: { display: true, text: "จำนวนรายการซื้อ (บิล) แยกตามช่วงวัยและประเภทแพคเกจ", color: chartTitleColor(), font: { size: 13.5, weight: "600" } } },
        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } }
      }
    });
  }

  const detRows = Object.values(detMap)
    .map((r) => ({
      ag: r.ag,
      type: r.type,
      pkg: r.pkg,
      tx: r.tx,
      buyers: r.buyers.size,
      rev: r.rev,
      share: piv[r.ag]?.tot ? (r.rev / piv[r.ag].tot) * 100 : 0
    }))
    .sort((a, b) => {
      const va = a[s3Sort.col];
      const vb = b[s3Sort.col];
      if (typeof va === "string") return s3Sort.asc ? va.localeCompare(vb, "th") : vb.localeCompare(va, "th");
      return s3Sort.asc ? va - vb : vb - va;
    });

  document.getElementById("rep_s3_det_body").innerHTML = detRows.map((r) => `<tr>
    <td>${r.ag}</td>
    <td>${r.type}</td>
    <td><strong>${r.pkg}</strong></td>
    <td class="text-right tabular">${fmtNumRaw(r.tx)}</td>
    <td class="text-right tabular">${fmtNumRaw(r.buyers)}</td>
    <td class="text-right tabular"><strong style="color:var(--gold)">${fmtMoney(r.rev)}</strong></td>
    <td class="text-right tabular">${r.share.toFixed(1)}%</td>
  </tr>`).join("");
}

/* ==================== SECTION 4: USAGE BY DEMOGRAPHICS ==================== */
function renderSec4() {
  if (!RAW) return;
  const agVal = document.getElementById("rep_s4_ag").value;
  const daytype = document.getElementById("rep_s4_daytype").value;
  const dowVal = document.getElementById("rep_s4_dow").value;
  const moVal = document.getElementById("rep_s4_mo").value;
  const pkgVal = document.getElementById("rep_s4_pkg").value;

  const agIdxFilter = agVal ? RAW.ageGroups.indexOf(agVal) : -1;
  const pkgIdxFilter = pkgVal ? RAW.chkPackages.indexOf(pkgVal) : -1;

  const mat = RAW.ageGroups.map(() => ({ slots: [0, 0, 0, 0, 0], hours: Array(24).fill(0), uniq: new Set(), total: 0 }));
  const totalHours = Array(24).fill(0);
  const allUniq = new Set();
  let grandTotal = 0;

  for (let i = 0; i < RAW.checkins.length; i++) {
    const c = RAW.checkins[i];
    if (agIdxFilter !== -1 && c[3] !== agIdxFilter) continue;
    if (daytype === "weekday" && c[5] >= 5) continue;
    if (daytype === "weekend" && c[5] < 5) continue;
    if (dowVal !== "" && c[5] !== Number(dowVal)) continue;
    if (moVal && c[0].slice(0, 7) !== moVal) continue;
    if (pkgIdxFilter !== -1 && c[7] !== pkgIdxFilter) continue;

    const m = mat[c[3]] || mat[mat.length - 1];
    const sl = getSlotIdx(c[1]);
    m.slots[sl]++;
    m.hours[c[1]]++;
    m.uniq.add(c[2]);
    m.total++;
    totalHours[c[1]]++;
    allUniq.add(c[2]);
    grandTotal++;
  }

  const peakH = totalHours.indexOf(Math.max(...totalHours));
  document.getElementById("rep_s4_kpis").innerHTML = `
    <div class="rep-mini-kpi">ยอด Check-in ที่กรองได้: <strong class="tabular">${fmtNumRaw(grandTotal)} ครั้ง</strong></div>
    <div class="rep-mini-kpi">สมาชิกเข้าใช้บริการ: <strong class="tabular">${fmtNumRaw(allUniq.size)} คน</strong></div>
    <div class="rep-mini-kpi">เฉลี่ยต่อคน: <strong class="tabular">${allUniq.size ? (grandTotal / allUniq.size).toFixed(1) : "0"} ครั้ง</strong></div>
    <div class="rep-mini-kpi">ชั่วโมงหนาแน่นสุด: <strong class="tabular">${grandTotal ? String(peakH).padStart(2, "0") + ":00–" + String(peakH).padStart(2, "0") + ":59 น." : "-"}</strong></div>
  `;

  const maxCell = Math.max(1, ...mat.flatMap((m) => m.slots));
  let slotHtml = "";
  const totSlots = [0, 0, 0, 0, 0];
  const activeIndices = agIdxFilter !== -1 ? [agIdxFilter] : RAW.ageGroups.map((_, i) => i);

  activeIndices.forEach((idx) => {
    const m = mat[idx];
    const g = RAW.ageGroups[idx];
    m.slots.forEach((v, si) => (totSlots[si] += v));
    const maxSl = m.total ? SLOT_LABELS[m.slots.indexOf(Math.max(...m.slots))] : "-";
    const avgPerMem = m.uniq.size ? (m.total / m.uniq.size).toFixed(1) : "-";
    slotHtml += `<tr>
      <td><strong>${g}</strong></td>
      ${m.slots.map((v) => `<td class="text-right tabular" style="${heatBg(v, maxCell)}">${fmtNumRaw(v)}</td>`).join("")}
      <td class="text-right tabular"><strong>${fmtNumRaw(m.total)}</strong></td>
      <td class="text-right tabular">${fmtNumRaw(m.uniq.size)}</td>
      <td class="text-right tabular">${avgPerMem}</td>
      <td>${maxSl}</td>
    </tr>`;
  });
  document.getElementById("rep_s4_slot_body").innerHTML = slotHtml;
  const gPeakSlot = grandTotal ? SLOT_LABELS[totSlots.indexOf(Math.max(...totSlots))] : "-";
  document.getElementById("rep_s4_slot_foot").innerHTML = `<tr>
    <td>รวมทั้งหมด</td>
    ${totSlots.map((v) => `<td class="text-right tabular">${fmtNumRaw(v)}</td>`).join("")}
    <td class="text-right tabular">${fmtNumRaw(grandTotal)}</td>
    <td class="text-right tabular">${fmtNumRaw(allUniq.size)}</td>
    <td class="text-right tabular">${allUniq.size ? (grandTotal / allUniq.size).toFixed(1) : "-"}</td>
    <td>${gPeakSlot}</td>
  </tr>`;

  const hrs = Array.from({ length: 16 }, (_, i) => i + 6);
  const maxHrCell = Math.max(1, ...activeIndices.flatMap((idx) => hrs.map((h) => mat[idx].hours[h])));
  let hrHtml = `<thead><tr><th>กลุ่มช่วงวัย</th>${hrs.map((h) => `<th class="text-right">${String(h).padStart(2, "0")}:00</th>`).join("")}<th class="text-right">รวม</th></tr></thead><tbody>`;
  activeIndices.forEach((idx) => {
    const m = mat[idx];
    hrHtml += `<tr><td><strong>${RAW.ageGroups[idx]}</strong></td>${hrs.map((h) => `<td class="text-right tabular" style="${heatBg(m.hours[h], maxHrCell)}">${fmtNumRaw(m.hours[h])}</td>`).join("")}<td class="text-right tabular"><strong>${fmtNumRaw(m.total)}</strong></td></tr>`;
  });
  hrHtml += `</tbody><tfoot><tr><td>รวมทั้งหมด</td>${hrs.map((h) => `<td class="text-right tabular">${fmtNumRaw(totalHours[h])}</td>`).join("")}<td class="text-right tabular">${fmtNumRaw(grandTotal)}</td></tr></tfoot>`;
  document.getElementById("rep_s4_hour_table").innerHTML = hrHtml;

  if (typeof Chart !== "undefined") {
    destroyChart("s4_stacked");
    charts["s4_stacked"] = new Chart(document.getElementById("rep_chart_s4_stacked"), {
      type: "bar",
      data: {
        labels: activeIndices.map((i) => RAW.ageGroups[i]),
        datasets: SLOT_LABELS.map((lbl, si) => ({ label: lbl, data: activeIndices.map((i) => mat[i].slots[si]), backgroundColor: SLOT_COLORS[si] }))
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { title: { display: true, text: "จำนวน Check-in แยกตามกลุ่มช่วงวัยและช่วงเวลา", color: chartTitleColor(), font: { size: 13.5, weight: "600" } } },
        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } }
      }
    });

    destroyChart("s4_hourly");
    charts["s4_hourly"] = new Chart(document.getElementById("rep_chart_s4_hourly"), {
      type: "line",
      data: {
        labels: hrs.map((h) => String(h).padStart(2, "0") + ":00"),
        datasets: [{
          label: "จำนวน Check-in (ครั้ง)",
          data: hrs.map((h) => totalHours[h]),
          borderColor: "#B8860B",
          backgroundColor: "rgba(184, 134, 11, 0.14)",
          pointBackgroundColor: "#D4AF37",
          pointBorderColor: isDark() ? "#101014" : "#FFFFFF",
          fill: true,
          tension: 0.35,
          pointRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { title: { display: true, text: "แนวโน้มการเข้าใช้บริการรายชั่วโมง (06:00 - 21:00 น.)", color: chartTitleColor(), font: { size: 13.5, weight: "600" } }, legend: { display: false } },
        scales: { y: { beginAtZero: true } }
      }
    });
  }
}

/* ==================== SECTION 5: CHECK-IN TRENDS ==================== */
function renderSec5() {
  if (!RAW) return;
  const yr = document.getElementById("rep_s5_yr").value;
  const mo = document.getElementById("rep_s5_mo").value;
  const dow = document.getElementById("rep_s5_dow").value;
  const slotF = document.getElementById("rep_s5_slot").value;
  const agVal = document.getElementById("rep_s5_ag").value;
  const agIdxFilter = agVal ? RAW.ageGroups.indexOf(agVal) : -1;

  const buckets = {};
  let grandTotal = 0;
  const allUniq = new Set();

  for (let i = 0; i < RAW.checkins.length; i++) {
    const c = RAW.checkins[i];
    const sl = getSlotIdx(c[1]);
    if (yr && c[0].slice(0, 4) !== yr) continue;
    if (mo && c[0].slice(0, 7) !== mo) continue;
    if (dow !== "" && c[5] !== Number(dow)) continue;
    if (slotF !== "" && sl !== Number(slotF)) continue;
    if (agIdxFilter !== -1 && c[3] !== agIdxFilter) continue;

    let key;
    let label;
    if (s5Gran === "day") {
      key = c[0];
      label = `${c[0]} (${DOW_TH[c[5]]})`;
    } else if (s5Gran === "dow") {
      key = String(c[5]);
      label = `วัน${DOW_TH[c[5]]}`;
    } else if (s5Gran === "week") {
      key = String(c[6]).padStart(3, "0");
      label = RAW.weeks[c[6]] || `W${c[6]}`;
    } else if (s5Gran === "month") {
      key = c[0].slice(0, 7);
      label = formatThaiMonthLabel(key);
    } else {
      key = c[0].slice(0, 4);
      label = `ปี ${key}`;
    }

    if (!buckets[key]) buckets[key] = { key, label, s0: 0, s1: 0, s2: 0, s3: 0, s4: 0, total: 0, uniq: new Set(), hrs: Array(24).fill(0) };
    const b = buckets[key];
    b["s" + sl]++;
    b.total++;
    b.uniq.add(c[2]);
    b.hrs[c[1]]++;
    grandTotal++;
    allUniq.add(c[2]);
  }

  const granTitles = { day: "วันที่", dow: "วันในสัปดาห์", week: "สัปดาห์", month: "เดือน", year: "ปี" };
  document.getElementById("rep_s5_col_period").textContent = granTitles[s5Gran] + " ↕";

  const rows = Object.values(buckets).map((b) => {
    const pkH = b.hrs.indexOf(Math.max(...b.hrs));
    return { key: b.key, label: b.label, s0: b.s0, s1: b.s1, s2: b.s2, s3: b.s3, s4: b.s4, total: b.total, uniq: b.uniq.size, peakHr: b.total ? `${String(pkH).padStart(2, "0")}:00 น.` : "-" };
  });

  const chrono = [...rows].sort((a, b) => a.key.localeCompare(b.key));
  const avgPerPeriod = chrono.length ? (grandTotal / chrono.length).toFixed(1) : "0";
  const maxPeriod = chrono.length ? chrono.reduce((a, b) => (b.total > a.total ? b : a)) : null;

  document.getElementById("rep_s5_kpis").innerHTML = `
    <div class="rep-mini-kpi">จำนวนช่วงเวลา: <strong class="tabular">${fmtNumRaw(chrono.length)} ${granTitles[s5Gran]}</strong></div>
    <div class="rep-mini-kpi">รวม Check-in: <strong class="tabular">${fmtNumRaw(grandTotal)} ครั้ง</strong></div>
    <div class="rep-mini-kpi">เฉลี่ยต่อ${granTitles[s5Gran]}: <strong class="tabular">${fmtNumRaw(avgPerPeriod)} ครั้ง</strong></div>
    <div class="rep-mini-kpi">สูงสุด: <strong class="tabular">${maxPeriod ? `${maxPeriod.label} (${fmtNumRaw(maxPeriod.total)})` : "-"}</strong></div>
  `;

  if (typeof Chart !== "undefined") {
    destroyChart("s5_main");
    charts["s5_main"] = new Chart(document.getElementById("rep_chart_s5_main"), {
      type: "bar",
      data: {
        labels: chrono.map((r) => r.label),
        datasets: SLOT_LABELS.map((lbl, si) => ({ label: lbl, data: chrono.map((r) => r["s" + si]), backgroundColor: SLOT_COLORS[si] }))
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { title: { display: true, text: `ปริมาณ Check-in แยกตามช่วงเวลา — มุมมอง${granTitles[s5Gran]}`, color: chartTitleColor(), font: { size: 13.5, weight: "600" } } },
        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } }
      }
    });
  }

  const sorted = [...rows].sort((a, b) => {
    const va = a[s5Sort.col];
    const vb = b[s5Sort.col];
    if (typeof va === "string") return s5Sort.asc ? va.localeCompare(vb) : vb.localeCompare(va);
    return s5Sort.asc ? va - vb : vb - va;
  });
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  if (s5Page > totalPages) s5Page = 1;
  const slice = sorted.slice((s5Page - 1) * PAGE_SIZE, s5Page * PAGE_SIZE);

  const maxSlotVal = Math.max(1, ...rows.flatMap((r) => [r.s0, r.s1, r.s2, r.s3, r.s4]));
  document.getElementById("rep_s5_body").innerHTML = slice.map((r) => `<tr>
    <td><strong>${r.label}</strong></td>
    <td class="text-right tabular" style="${heatBg(r.s0, maxSlotVal)}">${fmtNumRaw(r.s0)}</td>
    <td class="text-right tabular" style="${heatBg(r.s1, maxSlotVal)}">${fmtNumRaw(r.s1)}</td>
    <td class="text-right tabular" style="${heatBg(r.s2, maxSlotVal)}">${fmtNumRaw(r.s2)}</td>
    <td class="text-right tabular" style="${heatBg(r.s3, maxSlotVal)}">${fmtNumRaw(r.s3)}</td>
    <td class="text-right tabular" style="${heatBg(r.s4, maxSlotVal)}">${fmtNumRaw(r.s4)}</td>
    <td class="text-right tabular"><strong>${fmtNumRaw(r.total)}</strong></td>
    <td class="text-right tabular">${fmtNumRaw(r.uniq)}</td>
    <td class="text-right tabular" style="color:var(--gold)">${r.peakHr}</td>
  </tr>`).join("");

  const t0 = rows.reduce((s, r) => s + r.s0, 0);
  const t1 = rows.reduce((s, r) => s + r.s1, 0);
  const t2 = rows.reduce((s, r) => s + r.s2, 0);
  const t3 = rows.reduce((s, r) => s + r.s3, 0);
  const t4 = rows.reduce((s, r) => s + r.s4, 0);
  document.getElementById("rep_s5_foot").innerHTML = `<tr>
    <td>รวมทั้งหมด</td>
    <td class="text-right tabular">${fmtNumRaw(t0)}</td>
    <td class="text-right tabular">${fmtNumRaw(t1)}</td>
    <td class="text-right tabular">${fmtNumRaw(t2)}</td>
    <td class="text-right tabular">${fmtNumRaw(t3)}</td>
    <td class="text-right tabular">${fmtNumRaw(t4)}</td>
    <td class="text-right tabular">${fmtNumRaw(grandTotal)}</td>
    <td class="text-right tabular">${fmtNumRaw(allUniq.size)}</td>
    <td class="text-right tabular">-</td>
  </tr>`;

  document.getElementById("rep_s5_pag").innerHTML = `
    <span>แสดง ${fmtNumRaw(slice.length)} จาก ${fmtNumRaw(sorted.length)} รายการ (หน้า ${s5Page}/${totalPages})</span>
    <div class="rep-pag-btns">
      <button type="button" class="btn btn-secondary btn-sm" ${s5Page <= 1 ? "disabled" : ""} data-rep-page="sec5:-1">◀ ก่อนหน้า</button>
      <button type="button" class="btn btn-secondary btn-sm" ${s5Page >= totalPages ? "disabled" : ""} data-rep-page="sec5:1">ถัดไป ▶</button>
    </div>`;
}

/* ==================== SECTION 6: TRAINER WORK LOG ==================== */
function renderSec6() {
  const allLogs = getTrainerLogs();
  const emptyEl = document.getElementById("rep_s6_empty");
  const contentEl = document.getElementById("rep_s6_content");
  const kpiEl = document.getElementById("rep_s6_kpis");
  if (!kpiEl) return;

  if (allLogs.length === 0) {
    if (emptyEl) emptyEl.style.display = "flex";
    if (contentEl) contentEl.style.display = "none";
    kpiEl.innerHTML = `
      <div class="rep-mini-kpi">สถานะแท็บ Trainer_Log: <strong>รอนำเข้าข้อมูล</strong></div>
      <div class="rep-mini-kpi">จำนวนคาบ: <strong>0</strong></div>
      <div class="rep-mini-kpi">เทรนเนอร์: <strong>0 คน</strong></div>
    `;
    destroyChart("s6_trainers");
    destroyChart("s6_trend");
    destroyChart("s6_detail_trend");
    return;
  }

  if (emptyEl) emptyEl.style.display = "none";
  if (contentEl) contentEl.style.display = "block";

  const scopedLogs = getScopedTrainerLogs(allLogs);
  const tTrainers = [...new Set(scopedLogs.map((t) => t.trainer))].filter(Boolean).sort();
  populateSelect("rep_s6_trainer", tTrainers, "ทั้งหมด");

  const fTrainer = document.getElementById("rep_s6_trainer").value;
  const fType = document.getElementById("rep_s6_type").value;
  const fMo = document.getElementById("rep_s6_mo").value;
  const fDow = document.getElementById("rep_s6_dow").value;
  const fSlot = document.getElementById("rep_s6_slot").value;
  const q = document.getElementById("rep_s6_q").value.trim().toLowerCase();

  const filtered = scopedLogs.filter((l) => {
    if (fTrainer && l.trainer !== fTrainer) return false;
    if (fType && l.type !== fType) return false;
    if (fMo && l.mo !== fMo) return false;
    if (fDow !== "" && String(l.dow) !== fDow) return false;
    if (fSlot !== "" && String(l.slot) !== fSlot) return false;
    if (q) {
      const hay = `${l.trainer} ${l.member} ${l.mid} ${l.pkg} ${l.type}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const tfBadgeEl = document.getElementById("rep_s6_timeframe_badge");
  if (tfBadgeEl) {
    let minIso = "";
    let maxIso = "";
    for (let i = 0; i < filtered.length; i++) {
      const iso = filtered[i].iso;
      if (!iso) continue;
      if (!minIso || iso < minIso) minIso = iso;
      if (!maxIso || iso > maxIso) maxIso = iso;
    }
    const parts = [];
    if (minIso && maxIso) parts.push(formatThaiRange(minIso, maxIso));
    else if (fMo) parts.push(formatThaiMonthLabel(fMo));
    else parts.push("ทุกช่วงเวลา");
    if (fDow !== "") parts.push(`วัน${DOW_TH[Number(fDow)]}`);
    if (fSlot !== "") parts.push(SLOT_LABELS[Number(fSlot)]);
    tfBadgeEl.textContent = parts.join(" · ");
  }

  const overviewWrap = document.getElementById("rep_s6_overview_wrap");
  const detailWrap = document.getElementById("rep_s6_detail_wrap");
  if (fTrainer) {
    if (overviewWrap) overviewWrap.style.display = "none";
    if (detailWrap) detailWrap.style.display = "block";
    destroyChart("s6_trainers");
    destroyChart("s6_trend");
    renderSec6Individual(fTrainer, filtered);
    return;
  }

  if (overviewWrap) overviewWrap.style.display = "block";
  if (detailWrap) detailWrap.style.display = "none";
  destroyChart("s6_detail_trend");

  const totalSessions = filtered.length;
  const uniqTrainers = new Set(filtered.map((l) => l.trainer));
  const uniqClients = new Set(filtered.map((l) => l.mid || l.member).filter((x) => x && x !== "-"));
  const totalMins = filtered.reduce((s, l) => s + (l.dur || 0), 0);
  const totalHours = totalMins / 60;
  const avgPerTrainer = uniqTrainers.size ? (totalSessions / uniqTrainers.size).toFixed(1) : "0";

  kpiEl.innerHTML = `
    <div class="rep-mini-kpi">เทรนเนอร์: <strong>${fmtNumRaw(uniqTrainers.size)} คน</strong></div>
    <div class="rep-mini-kpi">จำนวนคาบรวม: <strong>${fmtNumRaw(totalSessions)} คาบ</strong></div>
    <div class="rep-mini-kpi">ลูกค้าที่เทรน: <strong>${fmtNumRaw(uniqClients.size)} คน</strong></div>
    <div class="rep-mini-kpi">ชั่วโมงรวม: <strong>${totalMins > 0 ? totalHours.toFixed(1) + " ชม." : "—"}</strong></div>
    <div class="rep-mini-kpi">เฉลี่ย/เทรนเนอร์: <strong>${avgPerTrainer} คาบ</strong></div>
  `;

  const byTrainer = {};
  filtered.forEach((l) => {
    if (!byTrainer[l.trainer]) {
      byTrainer[l.trainer] = {
        trainer: l.trainer,
        sessions: 0,
        clients: new Set(),
        mins: 0,
        types: {},
        slots: [0, 0, 0, 0, 0]
      };
    }
    const g = byTrainer[l.trainer];
    g.sessions += 1;
    if (l.mid || (l.member && l.member !== "-")) g.clients.add(l.mid || l.member);
    g.mins += l.dur || 0;
    g.types[l.type] = (g.types[l.type] || 0) + 1;
    g.slots[l.slot] += 1;
  });

  const trainerRows = Object.values(byTrainer).map((g) => {
    const topType = Object.entries(g.types).sort((a, b) => b[1] - a[1])[0]?.[0] || "-";
    const peakSlotIdx = g.slots.indexOf(Math.max(...g.slots));
    return {
      trainer: g.trainer,
      sessions: g.sessions,
      clients: g.clients.size,
      hours: g.mins / 60,
      mins: g.mins,
      topType,
      peakSlot: g.sessions ? SLOT_LABELS[peakSlotIdx] : "-",
      share: totalSessions ? (g.sessions / totalSessions) * 100 : 0
    };
  });

  const topTrainers = [...trainerRows].sort((a, b) => b.sessions - a.sessions).slice(0, 12);
  destroyChart("s6_trainers");
  if (typeof Chart !== "undefined") {
    charts["s6_trainers"] = new Chart(document.getElementById("rep_chart_s6_trainers"), {
      type: "bar",
      data: {
        labels: topTrainers.map((t) => t.trainer),
        datasets: [{
          label: "จำนวนคาบ",
          data: topTrainers.map((t) => t.sessions),
          backgroundColor: "#D4AF37",
          borderRadius: 6
        }]
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          title: { display: true, text: "จำนวนคาบสอนแยกตามเทรนเนอร์", color: chartTitleColor(), font: { size: 13, weight: 600 } }
        },
        scales: { x: { beginAtZero: true }, y: { grid: { display: false } } }
      }
    });

    const moMap = {};
    filtered.forEach((l) => {
      if (l.mo) moMap[l.mo] = (moMap[l.mo] || 0) + 1;
    });
    const moKeys = Object.keys(moMap).sort();
    destroyChart("s6_trend");
    if (moKeys.length > 1) {
      charts["s6_trend"] = new Chart(document.getElementById("rep_chart_s6_trend"), {
        type: "bar",
        data: {
          labels: moKeys.map(formatThaiMonthLabel),
          datasets: [{ label: "จำนวนคาบ", data: moKeys.map((k) => moMap[k]), backgroundColor: "#2DD4BF", borderRadius: 6 }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            title: { display: true, text: "แนวโน้มจำนวนคาบเทรนเนอร์รายเดือน", color: chartTitleColor(), font: { size: 13, weight: 600 } }
          },
          scales: { y: { beginAtZero: true }, x: { grid: { display: false } } }
        }
      });
    } else {
      const slotCounts = [0, 0, 0, 0, 0];
      filtered.forEach((l) => {
        slotCounts[l.slot] += 1;
      });
      charts["s6_trend"] = new Chart(document.getElementById("rep_chart_s6_trend"), {
        type: "bar",
        data: {
          labels: SLOT_LABELS,
          datasets: [{ label: "จำนวนคาบ", data: slotCounts, backgroundColor: SLOT_COLORS, borderRadius: 6 }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            title: { display: true, text: "จำนวนคาบเทรนเนอร์ตามช่วงเวลา", color: chartTitleColor(), font: { size: 13, weight: 600 } }
          },
          scales: { y: { beginAtZero: true }, x: { grid: { display: false } } }
        }
      });
    }
  }

  // Render Trainer Summary Table
  const sorted = [...trainerRows].sort((a, b) => {
    const col = s6TrainerSort.col;
    const va = a[col];
    const vb = b[col];
    if (typeof va === "string") return s6TrainerSort.asc ? va.localeCompare(vb, "th") : vb.localeCompare(va, "th");
    return s6TrainerSort.asc ? va - vb : vb - va;
  });
  document.getElementById("rep_s6_trainer_body").innerHTML = sorted.map((r) => `<tr class="clickable-row" data-trainer="${r.trainer}">
    <td><strong>${r.trainer}</strong></td>
    <td class="text-right tabular"><strong>${fmtNumRaw(r.sessions)}</strong></td>
    <td class="text-right tabular">${fmtNumRaw(r.clients)}</td>
    <td class="text-right tabular">${r.mins > 0 ? r.hours.toFixed(1) + " ชม." : "—"}</td>
    <td><span class="rep-badge b-active">${r.topType}</span></td>
    <td class="text-right tabular" style="color:var(--gold)">${r.peakSlot}</td>
    <td class="text-right tabular">${r.share.toFixed(1)}%</td>
  </tr>`).join("");

  document.getElementById("rep_s6_trainer_foot").innerHTML = `<tr>
    <td>รวมทั้งหมด (${fmtNumRaw(sorted.length)} คน)</td>
    <td class="text-right tabular">${fmtNumRaw(totalSessions)}</td>
    <td class="text-right tabular">${fmtNumRaw(uniqClients.size)}</td>
    <td class="text-right tabular">${totalMins > 0 ? totalHours.toFixed(1) + " ชม." : "—"}</td>
    <td>-</td>
    <td class="text-right">-</td>
    <td class="text-right tabular">100.0%</td>
  </tr>`;
}

function renderSec6Individual(trainerName, logs) {

  const totalSessions = logs.length;
  const totalMins = logs.reduce((s, l) => s + (l.dur || 0), 0);
  const totalHours = totalMins / 60;
  const types = {};
  const slots = [0, 0, 0, 0, 0];
  const byClient = new Map();

  logs.forEach((l) => {
    types[l.type] = (types[l.type] || 0) + 1;
    slots[l.slot] += 1;
    const key = l.mid || l.member || "-";
    if (!byClient.has(key)) {
      byClient.set(key, {
        mid: l.mid,
        member: l.member || "-",
        sessions: 0,
        mins: 0,
        types: new Set(),
        pkgs: new Set(),
        lastDt: l.iso || l.dt || ""
      });
    }
    const c = byClient.get(key);
    c.sessions += 1;
    c.mins += l.dur || 0;
    if (l.type) c.types.add(l.type);
    if (l.pkg && l.pkg !== "-") c.pkgs.add(l.pkg);
    const dt = l.iso || l.dt || "";
    if (dt > c.lastDt) c.lastDt = dt;
  });

  const clients = Array.from(byClient.values()).sort((a, b) => b.sessions - a.sessions || b.lastDt.localeCompare(a.lastDt));
  const topType = Object.entries(types).sort((a, b) => b[1] - a[1])[0]?.[0] || "-";
  const peakSlot = totalSessions ? SLOT_LABELS[slots.indexOf(Math.max(...slots))] : "-";

  const badgeEl = document.getElementById("rep_s6_detail_badge");
  if (badgeEl) badgeEl.textContent = `${fmtNumRaw(totalSessions)} คาบ`;

  const kpiEl = document.getElementById("rep_s6_detail_kpis");
  if (kpiEl) {
    kpiEl.innerHTML = `
      <div class="rep-mini-kpi">จำนวนคาบ: <strong>${fmtNumRaw(totalSessions)} คาบ</strong></div>
      <div class="rep-mini-kpi">ลูกค้าที่เทรน: <strong>${fmtNumRaw(clients.length)} คน</strong></div>
      <div class="rep-mini-kpi">ชั่วโมงรวม: <strong>${totalMins > 0 ? totalHours.toFixed(1) + " ชม." : "—"}</strong></div>
      <div class="rep-mini-kpi">ประเภทหลัก: <strong>${topType}</strong></div>
      <div class="rep-mini-kpi">ช่วงเวลาพีค: <strong>${peakSlot}</strong></div>
    `;
  }

  destroyChart("s6_detail_trend");
  if (typeof Chart !== "undefined") {
    const moMap = {};
    logs.forEach((l) => {
      if (l.mo) moMap[l.mo] = (moMap[l.mo] || 0) + 1;
    });
    const moKeys = Object.keys(moMap).sort();
    if (moKeys.length > 1) {
      charts["s6_detail_trend"] = new Chart(document.getElementById("rep_chart_s6_detail_trend"), {
        type: "bar",
        data: {
          labels: moKeys.map(formatThaiMonthLabel),
          datasets: [{ label: "จำนวนคาบ", data: moKeys.map((k) => moMap[k]), backgroundColor: "#D4AF37", borderRadius: 6 }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            title: { display: true, text: `จำนวนคาบรายเดือน · ${trainerName}`, color: chartTitleColor(), font: { size: 13, weight: 600 } }
          },
          scales: { y: { beginAtZero: true }, x: { grid: { display: false } } }
        }
      });
    } else {
      charts["s6_detail_trend"] = new Chart(document.getElementById("rep_chart_s6_detail_trend"), {
        type: "bar",
        data: {
          labels: SLOT_LABELS,
          datasets: [{ label: "จำนวนคาบ", data: slots, backgroundColor: SLOT_COLORS, borderRadius: 6 }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            title: { display: true, text: `จำนวนคาบตามช่วงเวลา · ${trainerName}`, color: chartTitleColor(), font: { size: 13, weight: 600 } }
          },
          scales: { y: { beginAtZero: true }, x: { grid: { display: false } } }
        }
      });
    }
  }

  const tbody = document.getElementById("rep_s6_detail_clients_body");
  const tfoot = document.getElementById("rep_s6_detail_clients_foot");
  if (tbody) {
    if (!clients.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:20px">ไม่พบข้อมูลลูกค้า</td></tr>`;
    } else {
      tbody.innerHTML = clients
        .map((c) => {
          const typeBadges = Array.from(c.types).map((t) => `<span class="rep-badge b-active">${t}</span>`).join(" ");
          const pkgText = Array.from(c.pkgs).join(", ");
          return `<tr>
            <td><strong>${maskName(c.member)}</strong>${c.mid ? ` <span style="color:var(--text-muted);font-size:11.5px">(${c.mid})</span>` : ""}</td>
            <td>${typeBadges}${pkgText ? ` <span style="color:var(--text-secondary);font-size:12px">${pkgText}</span>` : ""}</td>
            <td class="text-right tabular"><strong>${fmtNumRaw(c.sessions)}</strong></td>
            <td class="text-right tabular">${c.mins > 0 ? (c.mins / 60).toFixed(1) + " ชม." : "—"}</td>
            <td class="text-right tabular">${c.lastDt || "-"}</td>
          </tr>`;
        })
        .join("");
    }
  }
  if (tfoot) {
    tfoot.innerHTML = `<tr>
      <td>รวมทั้งหมด (${fmtNumRaw(clients.length)} คน)</td>
      <td>-</td>
      <td class="text-right tabular">${fmtNumRaw(totalSessions)}</td>
      <td class="text-right tabular">${totalMins > 0 ? totalHours.toFixed(1) + " ชม." : "—"}</td>
      <td class="text-right">-</td>
    </tr>`;
  }
}

function rerenderReport() {
  if (state.view === "report" && RAW) {
    Object.keys(renderedTabs).forEach((k) => delete renderedTabs[k]);
    renderActiveSubTab();
  }
  if (state.view === "staff" && state.staffSubTab === "rep_sec6" && getTrainerLogs().length > 0) {
    applyChartDefaults();
    renderSec6();
  }
}

/* ==================== EVENT DELEGATION FOR REPORT & TRAINER LOG ==================== */
const ACTION_HANDLERS = {
  resetSec1: () => {
    ["rep_s1_ag", "rep_s1_st", "rep_s1_q"].forEach((id) => (document.getElementById(id).value = ""));
    s1Page = 1;
    renderSec1();
  },
  resetSec2: () => {
    document.getElementById("rep_s2_st").value = "ชำระแล้ว";
    ["rep_s2_ag", "rep_s2_type", "rep_s2_pkg", "rep_s2_mo", "rep_s2_pay", "rep_s2_q"].forEach((id) => (document.getElementById(id).value = ""));
    s2Page = 1;
    renderSec2();
  },
  resetSec3: () => {
    document.getElementById("rep_s3_st").value = "ชำระแล้ว";
    ["rep_s3_ag", "rep_s3_type", "rep_s3_pkg", "rep_s3_mo"].forEach((id) => (document.getElementById(id).value = ""));
    renderSec3();
  },
  resetSec4: () => {
    ["rep_s4_ag", "rep_s4_daytype", "rep_s4_dow", "rep_s4_mo", "rep_s4_pkg"].forEach((id) => (document.getElementById(id).value = ""));
    renderSec4();
  },
  resetSec5: () => {
    ["rep_s5_yr", "rep_s5_mo", "rep_s5_dow", "rep_s5_slot", "rep_s5_ag"].forEach((id) => (document.getElementById(id).value = ""));
    s5Page = 1;
    renderSec5();
  },
  resetSec6: () => {
    s6Scope = "attendance";
    document.getElementById("rep_s6_scope_att")?.classList.add("active");
    document.getElementById("rep_s6_scope_all")?.classList.remove("active");
    ["rep_s6_trainer", "rep_s6_type", "rep_s6_mo", "rep_s6_dow", "rep_s6_slot", "rep_s6_q"].forEach((id) => (document.getElementById(id).value = ""));
    renderSec6();
  },
  setSec6Scope: (el) => {
    s6Scope = el.dataset.repVal === "all" ? "all" : "attendance";
    document.getElementById("rep_s6_scope_att")?.classList.toggle("active", s6Scope === "attendance");
    document.getElementById("rep_s6_scope_all")?.classList.toggle("active", s6Scope === "all");
    renderSec6();
  },
  backSec6Overview: () => {
    const sel = document.getElementById("rep_s6_trainer");
    if (sel) sel.value = "";
    renderSec6();
  },
  refreshTrainer: () => loadTrainerLogOnly(true),
  setSec2View: (el) => {
    const v = el.dataset.repVal;
    s2View = v;
    s2Page = 1;
    document.getElementById("rep_s2_view_cust").classList.toggle("active", v === "cust");
    document.getElementById("rep_s2_view_tx").classList.toggle("active", v === "tx");
    document.getElementById("rep_s2_cust_wrap").style.display = v === "cust" ? "block" : "none";
    document.getElementById("rep_s2_tx_wrap").style.display = v === "tx" ? "block" : "none";
    renderSec2();
  },
  setSec4Mode: (el) => {
    const m = el.dataset.repVal;
    s4Mode = m;
    document.getElementById("rep_s4_mode_slot").classList.toggle("active", m === "slot");
    document.getElementById("rep_s4_mode_hour").classList.toggle("active", m === "hour");
    document.getElementById("rep_s4_slot_wrap").style.display = m === "slot" ? "block" : "none";
    document.getElementById("rep_s4_hour_wrap").style.display = m === "hour" ? "block" : "none";
  },
  setSec5Gran: (el) => {
    const g = el.dataset.repVal;
    s5Gran = g;
    s5Page = 1;
    s5Sort = { col: "key", asc: g !== "day" };
    document.querySelectorAll("#rep_s5_gran_group button").forEach((b) => b.classList.remove("active"));
    el.classList.add("active");
    renderSec5();
  },
};

const SORT_HANDLERS = {
  sec1: (col) => {
    if (s1Sort.col === col) s1Sort.asc = !s1Sort.asc;
    else { s1Sort.col = col; s1Sort.asc = col === "id" || col === "name"; }
    renderSec1();
  },
  sec2Cust: (col) => {
    if (s2CustSort.col === col) s2CustSort.asc = !s2CustSort.asc;
    else { s2CustSort.col = col; s2CustSort.asc = col === "mid" || col === "name"; }
    renderSec2();
  },
  sec2Tx: (col) => {
    if (s2TxSort.col === col) s2TxSort.asc = !s2TxSort.asc;
    else { s2TxSort.col = col; s2TxSort.asc = false; }
    renderSec2();
  },
  sec3: (col) => {
    if (s3Sort.col === col) s3Sort.asc = !s3Sort.asc;
    else { s3Sort.col = col; s3Sort.asc = col === "ag" || col === "pkg"; }
    renderSec3();
  },
  sec5: (col) => {
    if (s5Sort.col === col) s5Sort.asc = !s5Sort.asc;
    else { s5Sort.col = col; s5Sort.asc = col === "key"; }
    renderSec5();
  },
  sec6Trainer: (col) => {
    if (s6TrainerSort.col === col) s6TrainerSort.asc = !s6TrainerSort.asc;
    else { s6TrainerSort.col = col; s6TrainerSort.asc = col === "trainer"; }
    renderSec6();
  }
};

const PAGE_HANDLERS = {
  sec1: (d) => { s1Page += d; renderSec1(); },
  sec2: (d) => { s2Page += d; renderSec2(); },
  sec5: (d) => { s5Page += d; renderSec5(); }
};

const SEC_RENDERERS = {
  rep_sec1: renderSec1,
  rep_sec2: renderSec2,
  rep_sec3: renderSec3,
  rep_sec4: renderSec4,
  rep_sec5: renderSec5,
  rep_sec6: renderSec6
};

function initReportDelegation() {
  const debouncedRender = {
    rep_sec1: debounce(renderSec1, 180),
    rep_sec2: debounce(renderSec2, 180),
    rep_sec6: debounce(renderSec6, 180)
  };

  const handleContainerEvents = (root) => {
    if (!root) return;

    root.addEventListener("click", (e) => {
      const tabBtn = e.target.closest("[data-sec]");
      if (tabBtn) {
        switchSubTab(tabBtn.dataset.sec);
        return;
      }
      const actionEl = e.target.closest("[data-rep-action]");
      if (actionEl) {
        ACTION_HANDLERS[actionEl.dataset.repAction]?.(actionEl);
        return;
      }
      const sortEl = e.target.closest("[data-rep-sort]");
      if (sortEl) {
        const [sec, col] = sortEl.dataset.repSort.split(":");
        SORT_HANDLERS[sec]?.(col);
        return;
      }
      const pageEl = e.target.closest("[data-rep-page]");
      if (pageEl) {
        const [sec, delta] = pageEl.dataset.repPage.split(":");
        PAGE_HANDLERS[sec]?.(Number(delta));
        return;
      }
      const trainerRow = e.target.closest("#rep_s6_trainer_body tr[data-trainer]");
      if (trainerRow) {
        const sel = document.getElementById("rep_s6_trainer");
        if (sel) sel.value = trainerRow.dataset.trainer;
        renderSec6();
      }
    });

    root.addEventListener("change", (e) => {
      if (e.target.tagName !== "SELECT") return;
      const secEl = e.target.closest(".rep-section");
      if (secEl && SEC_RENDERERS[secEl.id]) {
        SEC_RENDERERS[secEl.id]();
      }
    });

    root.addEventListener("input", (e) => {
      if (e.target.tagName !== "INPUT") return;
      const secEl = e.target.closest(".rep-section");
      if (secEl && debouncedRender[secEl.id]) {
        debouncedRender[secEl.id]();
      }
    });
  };

  handleContainerEvents(document.getElementById("view-report"));
  handleContainerEvents(document.getElementById("rep_sec6"));
}

  Object.assign(G, { loadTrainerLogOnly, loadReportData, renderSec6, rerenderReport, initReportDelegation });
})(window.GainApp = window.GainApp || {});
