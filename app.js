// Gain Optima Owner Console — Live Data from Google Sheets (Revenue + Attendance_System)
let ALL_TRANSACTIONS = [];
let ALL_STAFF_CHECKINS = [];
let ALL_STAFF_ROSTER = [];
let STAFF_ROLES = {
  ปาลิ: "admin",
  เมล: "pt",
  คอปเตอร์: "pt",
  ดีม: "pt",
  ปราย: "pt",
  แก้ม: "pt",
  ตั้ว: "pt",
  โอ้ต: "pt"
};
let SHEET_META = { source: "Gain Optima — Revenue (DATA2)", syncedAt: "", totalRows: 0 };

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMonthStartISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

function shiftDateISO(isoDate, deltaDays) {
  const dt = new Date(isoDate + "T12:00:00");
  dt.setDate(dt.getDate() + deltaDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const STORAGE_KEY_TARGET = "gainOptima_monthlyTarget_v1";

function loadSavedTarget() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TARGET);
    if (raw) {
      const parsed = JSON.parse(raw);
      const amount = Number.isFinite(Number(parsed.amount)) && Number(parsed.amount) >= 0 ? Number(parsed.amount) : 1500000;
      const ptPct = Number.isFinite(Number(parsed.ptPct)) ? Math.min(100, Math.max(0, Number(parsed.ptPct))) : 70;
      const ptAmount = Number.isFinite(Number(parsed.ptAmount)) && Number(parsed.ptAmount) >= 0 ? Number(parsed.ptAmount) : Math.round(amount * (ptPct / 100));
      const mbAmount = Number.isFinite(Number(parsed.mbAmount)) && Number(parsed.mbAmount) >= 0 ? Number(parsed.mbAmount) : Math.max(0, amount - ptAmount);
      return { amount: mbAmount + ptAmount, ptPct, mbAmount, ptAmount };
    }
  } catch (_) {}
  return { amount: 1500000, ptPct: 70, mbAmount: 450000, ptAmount: 1050000 };
}

function saveTargetState() {
  try {
    localStorage.setItem(
      STORAGE_KEY_TARGET,
      JSON.stringify({
        amount: state.targetAmount,
        ptPct: state.targetPtPct,
        mbAmount: state.targetMbAmount,
        ptAmount: state.targetPtAmount
      })
    );
  } catch (_) {}
}

const savedTarget = loadSavedTarget();

const state = {
  view: "overview",
  theme: "light",
  privacy: false,
  lang: "th",
  chartMode: "daily",
  sortKey: "baht",
  sortDir: "desc",
  salesDate: getTodayISO(),
  checkinDate: getTodayISO(),
  targetAmount: savedTarget.amount,
  targetPtPct: savedTarget.ptPct,
  targetMbAmount: savedTarget.mbAmount,
  targetPtAmount: savedTarget.ptAmount,
  timeframe: "month",
  pkgHistMetric: "baht",
  selectedStaff: "",
  staffSelectedMonth: getTodayISO().slice(0, 7),
  staffSalesPeriod: "this_month",
  staffAttendMonth: getTodayISO().slice(0, 7),
  compareEnabled: true,
  compareCustom: false,
  compareStartDate: "",
  compareEndDate: "",
  query: {
    startDate: getMonthStartISO(),
    endDate: getTodayISO(),
    category: "ALL",
    customerType: "ALL",
    timeBand: "ALL",
    preset: "all"
  }
};

const I18N = {
  th: {
    navOverview: "ภาพรวมธุรกิจ",
    navExplorer: "วิเคราะห์ยอดขาย",
    navPackages: "ยอดขายรายแพ็กเกจ",
    navStaff: "การทำงานพนักงาน",
    verifiedLabel: "Google Sheet Synced",
    fromDate: "ตั้งแต่วันที่",
    toDate: "ถึงวันที่",
    category: "หมวดหมู่",
    timeBand: "ช่วงเวลาที่ซื้อ",
    reset: "รีเซ็ต",
    quickQueries: "กรองด่วน:",
    kpiRevenue: "ยอดขายรวม (รวม VAT)",
    kpiPtRev: "ยอดขาย PT",
    kpiMbRev: "ยอดขาย MB",
    kpiTodayRev: "ยอดขายวันนี้",
    categoryShare: "สัดส่วนรายได้ตามหมวด"
  },
  en: {
    navOverview: "Business Overview",
    navExplorer: "Sales Analytics",
    navPackages: "Package Sales",
    navStaff: "Staff Performance",
    verifiedLabel: "Google Sheet Synced",
    fromDate: "From Date",
    toDate: "To Date",
    category: "Category",
    timeBand: "Time Band",
    reset: "Reset",
    quickQueries: "Quick Filter:",
    kpiRevenue: "Total Revenue (incl. VAT)",
    kpiPtRev: "PT Revenue",
    kpiMbRev: "MB Revenue",
    kpiTodayRev: "Today's Revenue",
    categoryShare: "Revenue by Category"
  }
};

function fmtTHB(n) {
  if (state.privacy) return "฿•••,•••";
  return "฿" + Math.round(n).toLocaleString("en-US");
}

function fmtNum(n) {
  if (state.privacy) return "•••";
  return Math.round(n).toLocaleString("en-US");
}

function matchesNonDateFilters(tx) {
  const { category, customerType, timeBand } = state.query;
  if (category !== "ALL" && tx.category !== category) return false;
  if (customerType !== "ALL" && (tx.customerType || "อื่นๆ") !== customerType) return false;
  if (timeBand !== "ALL" && tx.timeBand !== timeBand) return false;
  return true;
}

function renderNrTag(customerType) {
  if (customerType === "New") return `<span class="nr-tag nr-tag-new">New</span>`;
  if (customerType === "Renew") return `<span class="nr-tag nr-tag-renew">Renew</span>`;
  return "";
}

function getFilteredTransactions() {
  const { startDate, endDate } = state.query;
  return ALL_TRANSACTIONS.filter((tx) => {
    if (startDate && tx.date < startDate) return false;
    if (endDate && tx.date > endDate) return false;
    return matchesNonDateFilters(tx);
  });
}

function getCurrentMonthTransactionsRaw() {
  const start = getMonthStartISO();
  const today = getTodayISO();
  return ALL_TRANSACTIONS.filter((tx) => tx.date >= start && tx.date <= today);
}

function aggregatePackages(txList) {
  const map = new Map();
  txList.forEach((tx) => {
    const key = `${tx.package}__${tx.category}`;
    if (!map.has(key)) {
      map.set(key, {
        package: tx.package,
        category: tx.category,
        qUnits: 0,
        qBaht: 0,
        newUnits: 0,
        newBaht: 0,
        renewUnits: 0,
        renewBaht: 0,
        otherUnits: 0,
        b00_06: [0, 0],
        b06_10: [0, 0],
        b10_14: [0, 0],
        b14_18: [0, 0],
        b18_22: [0, 0],
        b22_24: [0, 0]
      });
    }
    const row = map.get(key);
    row.qUnits += 1;
    row.qBaht += tx.amount;
    if (tx.customerType === "New") {
      row.newUnits += 1;
      row.newBaht += tx.amount;
    } else if (tx.customerType === "Renew") {
      row.renewUnits += 1;
      row.renewBaht += tx.amount;
    } else {
      row.otherUnits += 1;
    }
    if (row[tx.timeBand]) {
      row[tx.timeBand][0] += 1;
      row[tx.timeBand][1] += tx.amount;
    }
  });

  return Array.from(map.values())
    .map((r) => ({ ...r, avg: r.qUnits > 0 ? r.qBaht / r.qUnits : 0 }))
    .sort((a, b) => {
      const k = state.sortKey === "units" ? "qUnits" : state.sortKey === "baht" ? "qBaht" : state.sortKey;
      const va = a[k] ?? 0;
      const vb = b[k] ?? 0;
      if (typeof va === "string") return state.sortDir === "asc" ? va.localeCompare(vb) : vb.localeCompare(va);
      return state.sortDir === "asc" ? va - vb : vb - va;
    });
}

function aggregateByDay(txList, rangeStart = state.query.startDate, rangeEnd = state.query.endDate) {
  const map = new Map();
  if (rangeStart && rangeEnd) {
    const s = new Date(rangeStart + "T00:00:00");
    const e = new Date(rangeEnd + "T00:00:00");
    const diffDays = Math.round((e - s) / 86400000);
    if (diffDays >= 0 && diffDays <= 62) {
      for (let i = 0; i <= diffDays; i++) {
        const cur = new Date(s.getTime() + i * 86400000);
        const iso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`;
        map.set(iso, { date: iso, units: 0, baht: 0 });
      }
    }
  }
  txList.forEach((tx) => {
    if (!map.has(tx.date)) map.set(tx.date, { date: tx.date, units: 0, baht: 0 });
    const d = map.get(tx.date);
    d.units += 1;
    d.baht += tx.amount;
  });
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/* ==================== VIEW 1: BUSINESS OVERVIEW ==================== */
function renderTodaySalesCard() {
  const today = getTodayISO();
  const targetDate = state.salesDate || today;
  const rows = ALL_TRANSACTIONS.filter((tx) => tx.date === targetDate).reverse();
  const total = rows.reduce((s, r) => s + r.amount, 0);

  document.getElementById("todaySalesTitle").textContent =
    targetDate === today ? "ข้อมูลยอดขายวันนี้" : "ข้อมูลยอดขายรายวัน";
  document.getElementById("todaySalesSubtitle").textContent =
    `วันที่ ${targetDate} · ${rows.length} รายการ · รวม ${fmtTHB(total)}`;

  const nextBtn = document.getElementById("salesNextDayBtn");
  if (nextBtn) nextBtn.disabled = targetDate >= today;

  // Mobile inline itemized breakdown (grouped by PT & MB)
  const breakdownEl = document.getElementById("todaySalesBreakdown");
  if (breakdownEl) {
    if (!rows.length) {
      breakdownEl.innerHTML = `<div style="padding:20px;text-align:center;color:var(--text-muted)">ไม่มีรายการขายในวันที่ ${targetDate}</div>`;
    } else {
      const ptRows = rows.filter((r) => r.category === "PT");
      const mbRows = rows.filter((r) => r.category === "MB");
      const renderGroup = (title, items, isPt) => {
        if (!items.length) return "";
        const groupSum = items.reduce((s, r) => s + r.amount, 0);
        return `
          <div class="modal-group">
            <div class="modal-group-header ${isPt ? "pt" : ""}">
              <span>${title} (${items.length} รายการ)</span>
              <span class="tabular">${fmtTHB(groupSum)}</span>
            </div>
            ${items
              .map(
                (r) => `
              <div class="modal-tx-compact">
                <span class="modal-tx-pkg">${r.package} ${renderNrTag(r.customerType)}</span>
                <span class="modal-tx-staff">${r.staff}</span>
                <span class="modal-tx-amt tabular">${fmtTHB(r.amount)}</span>
              </div>
            `
              )
              .join("")}
          </div>
        `;
      };
      breakdownEl.innerHTML = renderGroup("PT", ptRows, true) + renderGroup("MB", mbRows, false);
    }
  }

  const tbody = document.getElementById("todaySalesTableBody");
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:22px">ไม่มีรายการขายในวันที่ ${targetDate}</td></tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map((r) => {
      const initial = r.staff.trim().charAt(0) || "S";
      const customerText = state.privacy ? "คุณ••••••" : r.customer;
      return `
        <tr>
          <td>
            <div class="pkg-cell-main">
              <span style="font-weight:600">${r.package}</span>
              <span class="badge ${r.category === "PT" ? "badge-gold" : "badge-neutral"}">${r.category}</span>
              <span class="pkg-time">${r.time} น.</span>
            </div>
          </td>
          <td class="text-right tabular" style="font-weight:700;color:var(--gold)">${fmtTHB(r.amount)}</td>
          <td>
            <span class="staff-pill">
              <span class="staff-avatar">${initial}</span>
              <span>${r.staff}</span>
            </span>
          </td>
          <td style="font-weight:500">${customerText}</td>
        </tr>
      `;
    })
    .join("");
}

function openStaffSplitModal() {
  const profiles = buildStaffProfiles();
  const sel = profiles.find((p) => p.name === state.selectedStaff) || profiles[0];
  if (!sel) return;

  const thisYm = state.staffSelectedMonth || getTodayISO().slice(0, 7);
  const rows = sel.salesList.filter((tx) => tx.date.slice(0, 7) === thisYm).slice().reverse();
  const total = rows.reduce((s, r) => s + r.amount, 0);

  document.getElementById("todayModalTitle").textContent = `รายการขาย ${formatThaiMonthLabel(thisYm)} · ${sel.name}`;
  document.getElementById("todayModalSubtitle").textContent = `${formatThaiMonthLabel(thisYm)} · ${rows.length} รายการ · รวม ${fmtTHB(total)}`;

  const body = document.getElementById("todayModalBody");
  if (!rows.length) {
    body.innerHTML = `<div style="padding:28px;text-align:center;color:var(--text-muted)">ไม่มีรายการขายในเดือนนี้</div>`;
  } else {
    const ptRows = rows.filter((r) => r.category === "PT");
    const mbRows = rows.filter((r) => r.category === "MB");

    const renderGroup = (title, items, isPt) => {
      if (!items.length) return "";
      return `
        <div class="modal-group">
          <div class="modal-group-header ${isPt ? "pt" : ""}">
            <span>${title} (${items.length} รายการ)</span>
          </div>
          ${items
            .map(
              (r) => `
            <div class="modal-tx-compact">
              <span class="modal-tx-pkg">${r.package} ${renderNrTag(r.customerType)}</span>
              <span class="modal-tx-staff tabular">${r.date.slice(5)}</span>
              <span class="modal-tx-amt tabular">${fmtTHB(r.amount)}</span>
            </div>
          `
            )
            .join("")}
        </div>
      `;
    };

    body.innerHTML = renderGroup("PT", ptRows, true) + renderGroup("MB", mbRows, false);
  }

  document.getElementById("todaySalesModal").classList.remove("hidden");
}

function openStaffAttendModal() {
  const profiles = buildStaffProfiles();
  const sel = profiles.find((p) => p.name === state.selectedStaff) || profiles[0];
  if (!sel) return;

  const targetYm = state.staffAttendMonth || state.staffSelectedMonth || getTodayISO().slice(0, 7);
  const stats = getStaffMonthAttendance(sel, targetYm);
  const combined = [
    ...stats.entries.map((e) => ({ ...e, kind: e.status })),
    ...stats.absentDates.map((d) => ({ date: d.date, time: "—", timeOut: "", shift: d.shiftLabel, kind: "absent" }))
  ].sort((a, b) => b.date.localeCompare(a.date));

  document.getElementById("todayModalTitle").textContent = `รายการเข้างาน ${formatThaiMonthLabel(targetYm)} · ${sel.name}`;
  document.getElementById("todayModalSubtitle").textContent =
    `${formatThaiMonthLabel(targetYm)} · เข้างาน ${stats.present} วัน · สาย ${stats.late} · ขาด ${stats.absent}`;

  const body = document.getElementById("todayModalBody");
  if (!combined.length) {
    body.innerHTML = `<div style="padding:28px;text-align:center;color:var(--text-muted)">ไม่มีข้อมูลการเข้างานในเดือนนี้</div>`;
  } else {
    body.innerHTML = `
      <div class="modal-group">
        <div class="modal-group-header">
          <span>ประวัติเข้างาน / สาย / ขาด (${combined.length} วัน)</span>
        </div>
        ${combined
          .map((item) => {
            const badgeHtml =
              item.kind === "absent"
                ? `<span class="checkin-status-badge checkin-status-absent">ขาด</span>`
                : item.kind === "late"
                  ? `<span class="checkin-status-badge checkin-status-late">มาสาย</span>`
                  : `<span class="checkin-status-badge checkin-status-ontime">ตรงเวลา</span>`;
            const timeText =
              item.kind === "absent"
                ? item.shift || "ตามตารางเวร"
                : item.timeOut
                  ? `${item.time}–${item.timeOut} น.`
                  : `${item.time} น.`;
            return `
              <div class="modal-attend-row">
                <div class="checkin-info">
                  <span class="tabular" style="font-weight:600;color:var(--text)">${formatThaiDateShort(item.date)}</span>
                  ${item.shift && item.kind !== "absent" ? `<span class="checkin-shift">${item.shift}</span>` : ""}
                </div>
                <div class="checkin-right">
                  <span class="${item.kind === "absent" ? "checkin-shift" : "checkin-time"}">${timeText}</span>
                  ${badgeHtml}
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  }

  document.getElementById("todaySalesModal").classList.remove("hidden");
}

function closeTodaySalesModal() {
  document.getElementById("todaySalesModal").classList.add("hidden");
}

function renderBusinessOverview() {
  const today = getTodayISO();
  const monthStart = getMonthStartISO();

  // 1. Daily Sales (Default today, selectable by date/arrows)
  renderTodaySalesCard();

  // 2. Staff Check-ins (Default today, selectable by date/arrows)
  renderStaffCheckins();

  // 3. Current Month Revenue Overview (Total, MB, PT + Pie Chart + %)
  const mtdTx = getCurrentMonthTransactionsRaw();
  const mtdTotal = mtdTx.reduce((s, t) => s + t.amount, 0);
  const mtdMbTx = mtdTx.filter((t) => t.category === "MB");
  const mtdPtTx = mtdTx.filter((t) => t.category === "PT");
  const mtdMb = mtdMbTx.reduce((s, t) => s + t.amount, 0);
  const mtdPt = mtdPtTx.reduce((s, t) => s + t.amount, 0);
  const mbPct = mtdTotal > 0 ? (mtdMb / mtdTotal) * 100 : 0;
  const ptPct = mtdTotal > 0 ? (mtdPt / mtdTotal) * 100 : 0;

  document.getElementById("bizMtdDateBadge").textContent = `${monthStart.slice(5)} → ${today.slice(5)}`;
  document.getElementById("bizMtdTotal").textContent = fmtTHB(mtdTotal);
  document.getElementById("bizMtdTotalUnits").textContent = `${fmtNum(mtdTx.length)} รายการ`;

  renderBusinessPieChart(mtdPt, ptPct, mtdMb, mbPct);
  renderTargetPlanner(mtdTotal, mtdMb, mtdPt);

  // New vs Renew MTD Breakdown
  const newTx = mtdTx.filter((t) => t.customerType === "New");
  const renewTx = mtdTx.filter((t) => t.customerType === "Renew");
  const otherTx = mtdTx.filter((t) => t.customerType !== "New" && t.customerType !== "Renew");
  const newRev = newTx.reduce((s, t) => s + t.amount, 0);
  const renewRev = renewTx.reduce((s, t) => s + t.amount, 0);
  const otherRev = otherTx.reduce((s, t) => s + t.amount, 0);

  const setNr = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setNr("bizMtdNew", fmtTHB(newRev));
  setNr("bizMtdNewUnits", `${fmtNum(newTx.length)} รายการ`);
  setNr("bizMtdNewPct", `${(mtdTotal > 0 ? (newRev / mtdTotal) * 100 : 0).toFixed(1)}%`);

  setNr("bizMtdRenew", fmtTHB(renewRev));
  setNr("bizMtdRenewUnits", `${fmtNum(renewTx.length)} รายการ`);
  setNr("bizMtdRenewPct", `${(mtdTotal > 0 ? (renewRev / mtdTotal) * 100 : 0).toFixed(1)}%`);

  setNr("bizMtdOther", fmtTHB(otherRev));
  setNr("bizMtdOtherUnits", `${fmtNum(otherTx.length)} รายการ`);
  setNr("bizMtdOtherPct", `${(mtdTotal > 0 ? (otherRev / mtdTotal) * 100 : 0).toFixed(1)}%`);
  const otherBox = document.getElementById("bizMtdOtherBox");
  if (otherBox) otherBox.classList.toggle("hidden", otherTx.length === 0);
}

function getTargetStatusClass(pct) {
  if (pct >= 100) return "status-green";
  if (pct >= 70) return "status-yellow";
  return "status-red";
}

function applyMetricTarget(prefix, actual, target, daysLeft) {
  const pct = target > 0 ? (actual / target) * 100 : actual > 0 ? 100 : 0;
  const cls = getTargetStatusClass(pct);

  const pctEl = document.getElementById(`${prefix}TargetPct`);
  const fillEl = document.getElementById(`${prefix}ProgressFill`);
  const gapEl = document.getElementById(`${prefix}TargetGap`);

  pctEl.textContent = `${pct.toFixed(0)}%`;
  pctEl.className = `status-badge tabular ${cls}`;

  fillEl.style.width = `${Math.min(100, pct)}%`;
  fillEl.className = `mini-progress-fill ${cls}`;

  gapEl.className = `target-status-line tabular ${cls}`;
  if (actual >= target) {
    gapEl.textContent = `ผ่านเป้าแล้ว (+${fmtTHB(actual - target)})`;
  } else {
    const gap = target - actual;
    const perDay = gap / daysLeft;
    gapEl.textContent = `ขาดอีก ${fmtTHB(gap)} (${fmtTHB(perDay)}/วัน)`;
  }
}

function formatTargetInputVal(n) {
  if (state.privacy) return "•••,•••";
  return Math.round(Math.max(0, Number(n) || 0)).toLocaleString("en-US");
}

function renderTargetPlanner(mtdTotal, mtdMb, mtdPt) {
  const mbTarget = Math.max(0, Number(state.targetMbAmount) || 0);
  const ptTarget = Math.max(0, Number(state.targetPtAmount) || 0);
  const target = mbTarget + ptTarget;
  state.targetAmount = target;

  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = Math.max(1, daysInMonth - now.getDate());
  document.getElementById("targetDaysLeftLabel").textContent = `เหลือ ${daysLeft} วัน`;

  const syncInput = (id, val) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.readOnly = state.privacy;
    if (document.activeElement !== el || state.privacy) {
      el.value = formatTargetInputVal(val);
    }
  };
  syncInput("monthlyTargetInput", target);
  syncInput("mbTargetInput", mbTarget);
  syncInput("ptTargetInput", ptTarget);

  applyMetricTarget("total", mtdTotal, target, daysLeft);
  applyMetricTarget("mb", mtdMb, mbTarget, daysLeft);
  applyMetricTarget("pt", mtdPt, ptTarget, daysLeft);
}

function renderStaffCheckins() {
  const today = getTodayISO();
  const targetDate = state.checkinDate || today;
  const rawRows = ALL_STAFF_CHECKINS.filter((c) => c.date === targetDate);

  // Deduplicate by staff per day (keep earliest IN + latest OUT)
  const byStaff = new Map();
  rawRows.forEach((c) => {
    const key = c.staff;
    if (!byStaff.has(key)) {
      byStaff.set(key, {
        staff: c.staff,
        empId: c.empId || "",
        timeIn: c.type === "OUT" ? "" : c.time,
        timeOut: c.type === "OUT" ? c.time : "",
        status: c.status || "ontime",
        shift: c.shift || ""
      });
    } else {
      const slot = byStaff.get(key);
      if (c.type === "OUT") {
        if (!slot.timeOut || c.time > slot.timeOut) slot.timeOut = c.time;
      } else {
        if (!slot.timeIn || c.time < slot.timeIn) {
          slot.timeIn = c.time;
          slot.status = c.status || slot.status;
          if (c.shift) slot.shift = c.shift;
        }
      }
    }
  });

  const rows = Array.from(byStaff.values()).sort((a, b) => (a.timeIn || a.timeOut).localeCompare(b.timeIn || b.timeOut));
  const lateCount = rows.filter((r) => r.status === "late").length;
  const ontimeCount = rows.length - lateCount;

  document.getElementById("staffCheckinTitle").textContent =
    targetDate === today ? "พนักงานเช็คอินวันนี้" : "พนักงานเช็คอิน";
  document.getElementById("staffCheckinSubtitle").textContent = `วันที่ ${targetDate} · จาก Attendance_System`;
  document.getElementById("staffCheckinCountBadge").textContent = `${rows.length} คน`;

  const sumBar = document.getElementById("staffCheckinSummaryBar");
  const ontimeEl = document.getElementById("checkinOntimeCount");
  const lateEl = document.getElementById("checkinLateCount");
  if (sumBar) sumBar.classList.toggle("hidden", rows.length === 0);
  if (ontimeEl) ontimeEl.textContent = `ตรงเวลา ${ontimeCount}`;
  if (lateEl) lateEl.textContent = `มาสาย ${lateCount}`;

  const nextChkBtn = document.getElementById("checkinNextDayBtn");
  if (nextChkBtn) nextChkBtn.disabled = targetDate >= today;

  const checkinWrap = document.getElementById("staffCheckinList");
  if (!rows.length) {
    checkinWrap.innerHTML = `<div style="padding:20px;text-align:center;color:var(--text-muted)">ไม่พบข้อมูลพนักงานเช็คอินในวันที่ ${targetDate}</div>`;
    return;
  }

  checkinWrap.innerHTML = rows
    .map((c) => {
      const role = getStaffRole(c.staff, c.empId);
      const roleLabel = role === "admin" ? "AD" : role.slice(0, 2).toUpperCase();
      const roleCls = role === "admin" ? "role-admin" : "role-pt";
      const isLate = c.status === "late";
      const statusBadge = isLate
        ? `<span class="checkin-status-badge checkin-status-late">มาสาย</span>`
        : `<span class="checkin-status-badge checkin-status-ontime">ตรงเวลา</span>`;
      const timeLabel = c.timeIn && c.timeOut ? `${c.timeIn}–${c.timeOut}` : `${c.timeIn || c.timeOut} น.`;
      return `
        <div class="checkin-row">
          <div class="checkin-left">
            <span class="checkin-avatar ${roleCls}">${roleLabel}</span>
            <div class="checkin-info">
              <span class="checkin-name">${c.staff}</span>
              ${c.shift ? `<span class="checkin-shift">${c.shift}</span>` : ""}
            </div>
          </div>
          <div class="checkin-right">
            <span class="checkin-time">${timeLabel}</span>
            ${statusBadge}
          </div>
        </div>
      `;
    })
    .join("");
}

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function buildPieSlicePath(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

function renderBusinessPieChart(ptVal, ptPct, mbVal, mbPct) {
  const wrap = document.getElementById("bizPieChartWrap");
  const legend = document.getElementById("bizPieLegend");

  const ptColor = "#d4af37";
  const mbColor = state.theme === "light" ? "#111111" : "#f4f4f5";
  const ptTextColor = "#111111";
  const mbTextColor = state.theme === "light" ? "#ffffff" : "#111111";

  const cx = 85;
  const cy = 85;
  const r = 78;

  let svgInner = "";
  if (ptVal + mbVal <= 0) {
    svgInner = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--border)" />`;
  } else if (ptPct >= 99.9) {
    svgInner = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${ptColor}" />`;
  } else if (mbPct >= 99.9) {
    svgInner = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${mbColor}" />`;
  } else {
    const ptAngle = (ptPct / 100) * 360;
    const ptPath = buildPieSlicePath(cx, cy, r, 0, ptAngle);
    const mbPath = buildPieSlicePath(cx, cy, r, ptAngle, 360);
    const ptMid = polarToCartesian(cx, cy, r * 0.56, ptAngle / 2);
    const mbMid = polarToCartesian(cx, cy, r * 0.56, ptAngle + (360 - ptAngle) / 2);

    svgInner = `
      <path d="${ptPath}" fill="${ptColor}" stroke="var(--bg-surface)" stroke-width="2" />
      <path d="${mbPath}" fill="${mbColor}" stroke="var(--bg-surface)" stroke-width="2" />
      ${ptPct >= 10 ? `<text x="${ptMid.x.toFixed(1)}" y="${ptMid.y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="${ptTextColor}" font-size="12" font-weight="700" font-family="var(--font-mono)">${ptPct.toFixed(1)}%</text>` : ""}
      ${mbPct >= 10 ? `<text x="${mbMid.x.toFixed(1)}" y="${mbMid.y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="${mbTextColor}" font-size="12" font-weight="700" font-family="var(--font-mono)">${mbPct.toFixed(1)}%</text>` : ""}
    `;
  }

  wrap.innerHTML = `<svg viewBox="0 0 170 170">${svgInner}</svg>`;

  legend.innerHTML = `
    <div class="pie-legend-row">
      <div class="pie-legend-top">
        <div class="legend-left">
          <span class="legend-dot" style="background:${ptColor}"></span>
          <span>PT</span>
        </div>
        <span class="tabular" style="color:var(--gold)">${ptPct.toFixed(1)}%</span>
      </div>
      <div class="pie-legend-val tabular">${fmtTHB(ptVal)}</div>
    </div>
    <div class="pie-legend-row">
      <div class="pie-legend-top">
        <div class="legend-left">
          <span class="legend-dot" style="background:${mbColor};border:1px solid var(--border)"></span>
          <span>MB</span>
        </div>
        <span class="tabular">${mbPct.toFixed(1)}%</span>
      </div>
      <div class="pie-legend-val tabular">${fmtTHB(mbVal)}</div>
    </div>
  `;
}

/* ==================== VIEW 2 & 3: SALES ANALYTICS & PERIOD COMPARISON ==================== */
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

function getPreviousPeriodRange() {
  const { startDate, endDate } = state.query;
  if (!startDate || !endDate) return null;

  if (state.compareCustom && state.compareStartDate && state.compareEndDate) {
    return {
      startDate: state.compareStartDate,
      endDate: state.compareEndDate,
      label: "เทียบช่วงที่กำหนดเอง"
    };
  }

  if (state.timeframe === "day") {
    const prev = shiftDateISO(startDate, -1);
    return { startDate: prev, endDate: prev, label: "เทียบวันก่อนหน้า" };
  }
  if (state.timeframe === "week") {
    return {
      startDate: shiftDateISO(startDate, -7),
      endDate: shiftDateISO(startDate, -1),
      label: "เทียบสัปดาห์ก่อนหน้า"
    };
  }
  if (state.timeframe === "month") {
    return {
      startDate: shiftMonthISO(startDate, -1),
      endDate: shiftMonthISO(endDate, -1),
      label: "เทียบเดือนก่อนหน้า (ช่วงวันเดียวกัน)"
    };
  }
  if (state.timeframe === "year") {
    return {
      startDate: shiftMonthISO(startDate, -12),
      endDate: shiftMonthISO(endDate, -12),
      label: "เทียบปีก่อนหน้า"
    };
  }
  // Custom range: compare against immediately preceding range of identical length
  const s = new Date(startDate + "T12:00:00");
  const e = new Date(endDate + "T12:00:00");
  const spanDays = Math.max(1, Math.round((e - s) / 86400000) + 1);
  return {
    startDate: shiftDateISO(startDate, -spanDays),
    endDate: shiftDateISO(startDate, -1),
    label: `เทียบ ${spanDays} วันก่อนหน้า`
  };
}

function aggregateByWeek(txList) {
  const map = new Map();
  txList.forEach((tx) => {
    const dt = new Date(tx.date + "T12:00:00");
    const dayOfWeek = dt.getDay(); // 0=Sun..6=Sat
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    dt.setDate(dt.getDate() + diffToMon);
    const weekStart = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    if (!map.has(weekStart)) map.set(weekStart, { weekStart, label: `สัปดาห์ ${weekStart.slice(5)}`, units: 0, baht: 0 });
    const row = map.get(weekStart);
    row.units += 1;
    row.baht += tx.amount;
  });
  return Array.from(map.values()).sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

function getPreviousTransactions(prevRange) {
  if (!prevRange) return [];
  return ALL_TRANSACTIONS.filter((tx) => {
    if (tx.date < prevRange.startDate || tx.date > prevRange.endDate) return false;
    return matchesNonDateFilters(tx);
  });
}

function aggregateByMonth(txList) {
  const map = new Map();
  txList.forEach((tx) => {
    const ym = tx.date.slice(0, 7);
    if (!map.has(ym)) map.set(ym, { ym, label: ym, units: 0, baht: 0 });
    const row = map.get(ym);
    row.units += 1;
    row.baht += tx.amount;
  });
  return Array.from(map.values()).sort((a, b) => a.ym.localeCompare(b.ym));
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

function renderKPIs(txList, prevTxList, prevRange, pkgs) {
  const totalBaht = txList.reduce((s, t) => s + t.amount, 0);
  const totalUnits = txList.length;

  const ptTx = txList.filter((t) => t.category === "PT");
  const mbTx = txList.filter((t) => t.category === "MB");
  const ptBaht = ptTx.reduce((s, t) => s + t.amount, 0);
  const mbBaht = mbTx.reduce((s, t) => s + t.amount, 0);

  const prevTotal = prevTxList.reduce((s, t) => s + t.amount, 0);
  const prevPt = prevTxList.filter((t) => t.category === "PT").reduce((s, t) => s + t.amount, 0);
  const prevMb = prevTxList.filter((t) => t.category === "MB").reduce((s, t) => s + t.amount, 0);

  const avgTicket = totalUnits > 0 ? totalBaht / totalUnits : 0;
  const ptShare = totalBaht > 0 ? (ptBaht / totalBaht) * 100 : 0;
  const mbShare = totalBaht > 0 ? (mbBaht / totalBaht) * 100 : 0;

  const today = getTodayISO();
  const todayTx = ALL_TRANSACTIONS.filter((t) => t.date === today);
  const todayBaht = todayTx.reduce((s, t) => s + t.amount, 0);

  // Comparison banner
  const banner = document.getElementById("compareBanner");
  banner.classList.toggle("hidden", !state.compareEnabled || !prevRange);
  if (state.compareEnabled && prevRange) {
    document.getElementById("compareTfBadge").textContent = prevRange.label;
    document.getElementById("comparePeriodText").textContent =
      `กำลังเปรียบเทียบ: ${formatThaiRange(state.query.startDate, state.query.endDate)} vs ${formatThaiRange(prevRange.startDate, prevRange.endDate)}`;
    const cStartEl = document.getElementById("compareStartInput");
    const cEndEl = document.getElementById("compareEndInput");
    if (cStartEl.value !== prevRange.startDate) cStartEl.value = prevRange.startDate;
    if (cEndEl.value !== prevRange.endDate) cEndEl.value = prevRange.endDate;
    document.getElementById("compareAutoResetBtn").classList.toggle("hidden", !state.compareCustom);
    document.getElementById("compareSummaryRight").innerHTML = formatDeltaHtml(totalBaht, prevTotal);
  }

  document.getElementById("kpiTotalRevenue").textContent = fmtTHB(totalBaht);
  document.getElementById("kpiUnitsPill").textContent = `${fmtNum(totalUnits)} หน่วย`;
  document.getElementById("kpiAvgTicket").textContent = `เฉลี่ย ${fmtTHB(avgTicket)} / หน่วย`;
  document.getElementById("kpiDateBadge").textContent =
    state.query.startDate === state.query.endDate
      ? state.query.startDate
      : `${state.query.startDate || "..."} → ${state.query.endDate || today}`;

  document.getElementById("kpiPtRevenue").textContent = fmtTHB(ptBaht);
  document.getElementById("kpiPtUnits").textContent = `${fmtNum(ptTx.length)} หน่วย`;
  document.getElementById("kpiPtShare").textContent = `${ptShare.toFixed(1)}%`;

  document.getElementById("kpiMbRevenue").textContent = fmtTHB(mbBaht);
  document.getElementById("kpiMbUnits").textContent = `${fmtNum(mbTx.length)} หน่วย`;
  document.getElementById("kpiMbShare").textContent = `${mbShare.toFixed(1)}%`;

  const totalDeltaEl = document.getElementById("kpiTotalDelta");
  const ptDeltaEl = document.getElementById("kpiPtDelta");
  const mbDeltaEl = document.getElementById("kpiMbDelta");
  [totalDeltaEl, ptDeltaEl, mbDeltaEl].forEach((el) => el.classList.toggle("hidden", !state.compareEnabled));
  if (state.compareEnabled) {
    totalDeltaEl.innerHTML = formatDeltaHtml(totalBaht, prevTotal);
    ptDeltaEl.innerHTML = formatDeltaHtml(ptBaht, prevPt);
    mbDeltaEl.innerHTML = formatDeltaHtml(mbBaht, prevMb);
  }

  document.getElementById("kpiCheckinsBadge").textContent = today;
  document.getElementById("kpiCheckinsVal").textContent = fmtTHB(todayBaht);
  document.getElementById("kpiCheckinsSub").textContent = `${fmtNum(todayTx.length)} รายการ`;
  document.getElementById("kpiPtUsedSub").textContent = `จากทั้งหมด ${fmtNum(SHEET_META.totalRows)} รายการใน Sheet`;

  document.getElementById("querySummaryText").textContent = `พบ ${pkgs.length} แพ็กเกจ (${fmtNum(totalUnits)} รายการ) จาก Google Sheet`;
  document.getElementById("querySummaryTotals").textContent = `${fmtNum(totalUnits)} หน่วย · ${fmtTHB(totalBaht)}`;

  // New vs Renew Breakdown in Analytics & Packages
  const newTx = txList.filter((t) => t.customerType === "New");
  const renewTx = txList.filter((t) => t.customerType === "Renew");
  const otherTx = txList.filter((t) => t.customerType !== "New" && t.customerType !== "Renew");
  const newRev = newTx.reduce((s, t) => s + t.amount, 0);
  const renewRev = renewTx.reduce((s, t) => s + t.amount, 0);
  const otherRev = otherTx.reduce((s, t) => s + t.amount, 0);

  const prevNewRev = prevTxList.filter((t) => t.customerType === "New").reduce((s, t) => s + t.amount, 0);
  const prevRenewRev = prevTxList.filter((t) => t.customerType === "Renew").reduce((s, t) => s + t.amount, 0);
  const prevOtherRev = prevTxList.filter((t) => t.customerType !== "New" && t.customerType !== "Renew").reduce((s, t) => s + t.amount, 0);

  const setText = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };
  const setHtml = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = v;
  };

  const nrTotalRev = newRev + renewRev;
  const nrTotalUnits = newTx.length + renewTx.length;
  setText("pkgNrTotalRev", fmtTHB(nrTotalRev));
  setText("pkgNrTotalUnits", `${fmtNum(nrTotalUnits)} หน่วย`);
  setText("pkgNrTotalPct", `${(totalBaht > 0 ? (nrTotalRev / totalBaht) * 100 : 0).toFixed(1)}%`);

  ["exp", "pkg"].forEach((p) => {
    setText(`${p}NewRev`, fmtTHB(newRev));
    setText(`${p}NewUnits`, `${fmtNum(newTx.length)} ${p === "pkg" ? "หน่วย" : "รายการ"}`);
    setText(`${p}NewPct`, `${(totalBaht > 0 ? (newRev / totalBaht) * 100 : 0).toFixed(1)}%`);

    setText(`${p}RenewRev`, fmtTHB(renewRev));
    setText(`${p}RenewUnits`, `${fmtNum(renewTx.length)} ${p === "pkg" ? "หน่วย" : "รายการ"}`);
    setText(`${p}RenewPct`, `${(totalBaht > 0 ? (renewRev / totalBaht) * 100 : 0).toFixed(1)}%`);

    setText(`${p}OtherRev`, fmtTHB(otherRev));
    setText(`${p}OtherUnits`, `${fmtNum(otherTx.length)} ${p === "pkg" ? "หน่วย" : "รายการ"}`);
    setText(`${p}OtherPct`, `${(totalBaht > 0 ? (otherRev / totalBaht) * 100 : 0).toFixed(1)}%`);
    const oBox = document.getElementById(`${p}OtherBox`);
    if (oBox) oBox.classList.toggle("hidden", otherTx.length === 0);
  });

  setHtml("expNewDelta", formatDeltaHtml(newRev, prevNewRev));
  setHtml("expRenewDelta", formatDeltaHtml(renewRev, prevRenewRev));
  setHtml("expOtherDelta", formatDeltaHtml(otherRev, prevOtherRev));
}

const THAI_MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

function formatThaiMonthLabel(ym) {
  const [y, m] = ym.split("-").map(Number);
  return `${THAI_MONTHS_SHORT[(m || 1) - 1]} ${y}`;
}

function updatePeriodStepperUI() {
  const today = getTodayISO();
  const isAtLatest = !state.query.endDate || state.query.endDate >= today;
  const nextBtn = document.getElementById("nextPeriodBtn");
  if (nextBtn) nextBtn.disabled = isAtLatest;

  const mobileNextBtn = document.getElementById("mobileNextPeriodBtn");
  if (mobileNextBtn) mobileNextBtn.disabled = isAtLatest;

  const rangeLabel = document.getElementById("mobilePeriodRangeLabel");
  if (rangeLabel) {
    rangeLabel.textContent = formatThaiRange(state.query.startDate, state.query.endDate);
  }

  const tfLabel = document.getElementById("mobilePeriodTfLabel");
  if (tfLabel) {
    const tfMap = { day: "วัน", week: "สัปดาห์", month: "เดือน", year: "ปี", custom: "กำหนดเอง" };
    tfLabel.textContent = tfMap[state.timeframe] || "กำหนดเอง";
  }

  const filterBadge = document.getElementById("mobileFilterActiveBadge");
  const filterBtn = document.getElementById("mobileFilterToggleBtn");
  const activeFilterCount =
    (state.query.category !== "ALL" ? 1 : 0) +
    (state.query.customerType !== "ALL" ? 1 : 0) +
    (state.query.timeBand !== "ALL" ? 1 : 0) +
    (state.timeframe === "custom" ? 1 : 0);
  if (filterBadge) {
    filterBadge.textContent = String(activeFilterCount);
    filterBadge.classList.toggle("hidden", activeFilterCount === 0);
  }
  if (filterBtn) {
    filterBtn.classList.toggle("has-filters", activeFilterCount > 0);
  }
}

function stepActivePeriod(delta) {
  const today = getTodayISO();
  let start = state.query.startDate || today;
  let end = state.query.endDate || today;

  if (state.timeframe === "day") {
    let nextDay = shiftDateISO(start, delta);
    if (nextDay > today) nextDay = today;
    start = nextDay;
    end = nextDay;
  } else if (state.timeframe === "week") {
    let nextStart = shiftDateISO(start, delta * 7);
    let nextEnd = shiftDateISO(end, delta * 7);
    if (nextEnd > today) {
      nextEnd = today;
      nextStart = shiftDateISO(today, -6);
    }
    start = nextStart;
    end = nextEnd;
  } else if (state.timeframe === "month") {
    const [y, m] = start.slice(0, 7).split("-").map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    const currentYm = today.slice(0, 7);
    const targetYm = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
    if (targetYm > currentYm) return;
    start = `${targetYm}-01`;
    const lastDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
    end = targetYm === currentYm ? today : `${targetYm}-${String(lastDay).padStart(2, "0")}`;
  } else if (state.timeframe === "year") {
    const targetYear = Number(start.slice(0, 4)) + delta;
    const currentYear = Number(today.slice(0, 4));
    if (targetYear > currentYear) return;
    start = `${targetYear}-01-01`;
    end = targetYear === currentYear ? today : `${targetYear}-12-31`;
  } else {
    const s = new Date(start + "T12:00:00");
    const e = new Date(end + "T12:00:00");
    const span = Math.max(1, Math.round((e - s) / 86400000) + 1);
    let nextStart = shiftDateISO(start, delta * span);
    let nextEnd = shiftDateISO(end, delta * span);
    if (nextEnd > today) {
      nextEnd = today;
      nextStart = shiftDateISO(today, -(span - 1));
    }
    start = nextStart;
    end = nextEnd;
  }

  state.compareCustom = false;
  state.query.startDate = start;
  state.query.endDate = end;
  document.getElementById("startDateInput").value = start;
  document.getElementById("endDateInput").value = end;
  renderAll();
}

function renderLineChart(txList, prevTxList) {
  const wrap = document.getElementById("lineChartWrap");
  const meta = document.getElementById("chartHoverMeta");
  const titleEl = document.getElementById("trendChartTitle");
  const rangeBadge = document.getElementById("chartActiveRangeBadge");

  const rangeText =
    state.query.startDate === state.query.endDate
      ? state.query.startDate
      : `${state.query.startDate || "..."} → ${state.query.endDate || getTodayISO()}`;
  if (rangeBadge) rangeBadge.textContent = rangeText;

  const prevRange = getPreviousPeriodRange();
  const currLegendEl = document.getElementById("chartCurrentLegendText");
  const compLegendEl = document.getElementById("chartCompareLegendText");
  const currThaiRange = formatThaiRange(state.query.startDate, state.query.endDate);
  const prevThaiRange = prevRange ? formatThaiRange(prevRange.startDate, prevRange.endDate) : "—";
  if (currLegendEl) currLegendEl.textContent = `ช่วงที่ดู (${currThaiRange})`;
  if (compLegendEl) compLegendEl.textContent = `เทียบกับ (${prevThaiRange})`;
  let points = [];
  let prevPoints = [];
  let isFullMonth31 = false;

  if (state.chartMode === "weekly") {
    points = aggregateByWeek(txList).map((w) => ({ label: w.label.replace("สัปดาห์ ", "W "), fullLabel: w.label, value: w.baht, units: w.units, active: true }));
    prevPoints = aggregateByWeek(prevTxList || []).map((w) => ({ label: w.label, value: w.baht, units: w.units }));
    titleEl.textContent = "แนวโน้มยอดขายรายสัปดาห์";
  } else if (state.chartMode === "monthly") {
    points = aggregateByMonth(txList).map((m) => ({ label: formatThaiMonthLabel(m.label), fullLabel: formatThaiMonthLabel(m.label), value: m.baht, units: m.units, active: true }));
    prevPoints = aggregateByMonth(prevTxList || []).map((m) => ({ label: formatThaiMonthLabel(m.label), value: m.baht, units: m.units }));
    titleEl.textContent = "แนวโน้มยอดขายรายเดือน";
  } else {
    const startYm = (state.query.startDate || "").slice(0, 7);
    const endYm = (state.query.endDate || "").slice(0, 7);
    if (startYm && startYm === endYm) {
      // Plot full 30–31 day scale for the selected month!
      isFullMonth31 = true;
      const [yy, mm] = startYm.split("-").map(Number);
      const daysInMonth = new Date(yy, mm, 0).getDate();
      const byDayMap = new Map();
      txList.forEach((tx) => {
        const d = Number(tx.date.slice(8, 10));
        if (!byDayMap.has(d)) byDayMap.set(d, { baht: 0, units: 0 });
        const slot = byDayMap.get(d);
        slot.baht += tx.amount;
        slot.units += 1;
      });
      const endDayNum = Number(state.query.endDate.slice(8, 10));
      const startDayNum = Number(state.query.startDate.slice(8, 10));
      points = Array.from({ length: daysInMonth }, (_, i) => {
        const dayNum = i + 1;
        const iso = `${startYm}-${String(dayNum).padStart(2, "0")}`;
        const slot = byDayMap.get(dayNum) || { baht: 0, units: 0 };
        return {
          label: String(dayNum),
          fullLabel: `${dayNum} ${formatThaiMonthLabel(startYm)}`,
          iso,
          value: slot.baht,
          units: slot.units,
          active: dayNum >= startDayNum && dayNum <= endDayNum
        };
      });

      // Align previous period by day-of-month (1..daysInMonth)
      const prevByDay = new Map();
      (prevTxList || []).forEach((tx) => {
        const d = Number(tx.date.slice(8, 10));
        if (!prevByDay.has(d)) prevByDay.set(d, { baht: 0, units: 0 });
        const slot = prevByDay.get(d);
        slot.baht += tx.amount;
        slot.units += 1;
      });
      prevPoints = Array.from({ length: daysInMonth }, (_, i) => {
        const dayNum = i + 1;
        const slot = prevByDay.get(dayNum) || { baht: 0, units: 0 };
        return { label: String(dayNum), value: slot.baht, units: slot.units };
      });
      titleEl.textContent = `แนวโน้มยอดขายรายวัน · ${formatThaiMonthLabel(startYm)} (${daysInMonth} วัน)`;
    } else {
      points = aggregateByDay(txList, state.query.startDate, state.query.endDate).map((d) => ({
        label: d.date.slice(5),
        fullLabel: d.date,
        value: d.baht,
        units: d.units,
        active: true
      }));
      prevPoints = prevRange
        ? aggregateByDay(prevTxList || [], prevRange.startDate, prevRange.endDate).map((d) => ({ label: d.date.slice(5), value: d.baht, units: d.units }))
        : [];
      titleEl.textContent = "แนวโน้มยอดขายรายวัน";
    }
  }

  if (!points.length) {
    wrap.innerHTML = `<div style="padding:48px;text-align:center;color:var(--text-muted)">ไม่พบข้อมูลในช่วงที่เลือก</div>`;
    return;
  }

  const w = 1000;
  const h = 280;
  const padL = 62;
  const padR = 20;
  const padT = 22;
  const padB = 34;

  const activePoints = points.filter((p) => p.active);
  const showPrevLine = state.compareEnabled && prevPoints.length > 1 && prevPoints.some((p) => p.value > 0);
  const allVals = showPrevLine
    ? [...activePoints.map((p) => p.value), ...prevPoints.map((p) => p.value)]
    : activePoints.map((p) => p.value);
  const maxVal = Math.max(...allVals, 1000);

  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const coords = points.map((p, i) => {
    const x = padL + (i / Math.max(points.length - 1, 1)) * plotW;
    const y = padT + (1 - p.value / maxVal) * plotH;
    return { ...p, x, y, prevValue: prevPoints[i]?.value ?? 0 };
  });

  const activeCoords = coords.filter((c) => c.active);
  const linePath = activeCoords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const areaPath = activeCoords.length
    ? `${linePath} L${activeCoords[activeCoords.length - 1].x.toFixed(1)},${h - padB} L${activeCoords[0].x.toFixed(1)},${h - padB} Z`
    : "";

  let prevLineSvg = "";
  if (showPrevLine) {
    const pCoords = prevPoints.map((p, i) => {
      const x = padL + (i / Math.max(prevPoints.length - 1, 1)) * plotW;
      const y = padT + (1 - p.value / maxVal) * plotH;
      return { x, y };
    });
    const pPath = pCoords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
    prevLineSvg = `<path d="${pPath}" fill="none" stroke="var(--text-muted)" stroke-width="1.6" stroke-dasharray="5 4" opacity="0.6" />`;
  }

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((ratio) => {
      const y = padT + (1 - ratio) * plotH;
      const val = Math.round(maxVal * ratio);
      const label = val >= 1000 ? `${(val / 1000).toFixed(0)}k` : `${val}`;
      return `
        <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 4" opacity="0.8" />
        <text x="${padL - 10}" y="${y + 4}" text-anchor="end" fill="var(--text-muted)" font-size="11" font-family="var(--font-mono)">${state.privacy ? "•••" : label}</text>
      `;
    })
    .join("");

  // Subtle vertical bars behind each active point for crisp daily reading
  const barW = Math.max(6, Math.min(18, plotW / Math.max(points.length, 1) * 0.45));
  const barsSvg = activeCoords
    .map((c) => {
      const bh = Math.max(0, h - padB - c.y);
      return `<rect x="${(c.x - barW / 2).toFixed(1)}" y="${c.y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="var(--gold)" opacity="0.16" />`;
    })
    .join("");

  // Show every single day label (1..31) when full month!
  const step = isFullMonth31 ? 1 : Math.max(1, Math.ceil(coords.length / 12));
  const xLabels = coords
    .filter((_, i) => i % step === 0 || i === coords.length - 1)
    .map(
      (c) =>
        `<text x="${c.x.toFixed(1)}" y="${h - 8}" text-anchor="middle" fill="${c.active ? "var(--text-secondary)" : "var(--text-muted)"}" opacity="${c.active ? "1" : "0.45"}" font-size="10.5" font-family="var(--font-mono)">${c.label}</text>`
    )
    .join("");

  const dots = activeCoords
    .map(
      (c) =>
        `<circle class="chart-dot" data-idx="${coords.indexOf(c)}" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4.5" fill="var(--gold-bright)" stroke="var(--bg-elevated)" stroke-width="2" style="cursor:pointer" />`
    )
    .join("");

  wrap.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="goldAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#d4af37" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#d4af37" stop-opacity="0.0" />
        </linearGradient>
      </defs>
      ${gridLines}
      ${barsSvg}
      ${prevLineSvg}
      ${areaPath ? `<path d="${areaPath}" fill="url(#goldAreaGrad)" />` : ""}
      ${linePath ? `<path d="${linePath}" fill="none" stroke="var(--gold)" stroke-width="2.4" stroke-linejoin="round" />` : ""}
      ${xLabels}
      ${dots}
    </svg>
  `;

  meta.textContent = showPrevLine
    ? `กำลังเปรียบเทียบ ${currThaiRange} กับ ${prevThaiRange}`
    : `ช่วงที่ดู ${currThaiRange}`;

  wrap.querySelectorAll(".chart-dot").forEach((el) => {
    const showMeta = () => {
      const c = coords[Number(el.dataset.idx)];
      const prevInfo = showPrevLine ? ` · ช่วงเทียบ ${fmtTHB(c.prevValue)}` : "";
      meta.textContent = `${c.fullLabel}: ${fmtTHB(c.value)} (${fmtNum(c.units)} หน่วย)${prevInfo}`;
    };
    el.addEventListener("mouseenter", showMeta);
    el.addEventListener("click", showMeta);
  });
}

function renderDonutChart(pkgs) {
  const wrap = document.getElementById("donutChartWrap");
  const legend = document.getElementById("allocationLegend");

  const groups = [
    { label: "PT", key: "PT", color: "#d4af37" },
    { label: "MB", key: "MB", color: state.theme === "light" ? "#111111" : "#fafafa" }
  ];

  const total = pkgs.reduce((s, r) => s + r.qBaht, 0);
  const data = groups.map((g) => {
    const val = pkgs.filter((r) => r.category === g.key).reduce((s, r) => s + r.qBaht, 0);
    return { ...g, val, pct: total > 0 ? (val / total) * 100 : 0 };
  });

  const r = 56;
  const cx = 78;
  const cy = 78;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const circles = data
    .map((d) => {
      const dash = (d.pct / 100) * circ;
      const seg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${d.color}" stroke-width="18" stroke-dasharray="${dash} ${circ - dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" />`;
      offset += dash;
      return seg;
    })
    .join("");

  wrap.innerHTML = `
    <svg viewBox="0 0 156 156">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--border)" stroke-width="18" />
      ${circles}
      <text x="${cx}" y="${cy - 2}" text-anchor="middle" fill="var(--text)" font-size="14" font-weight="700" font-family="var(--font-mono)">${pkgs.length}</text>
      <text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="var(--text-muted)" font-size="10">แพ็กเกจ</text>
    </svg>
  `;

  legend.innerHTML = data
    .map(
      (d) => `
      <div class="legend-item">
        <div class="legend-left">
          <span class="legend-dot" style="background:${d.color};border:1px solid var(--border)"></span>
          <span>${d.label}</span>
        </div>
        <div class="tabular" style="font-weight:600">${d.pct.toFixed(1)}% · ${fmtTHB(d.val)}</div>
      </div>
    `
    )
    .join("");
}

function renderTables(pkgs) {
  const totalBaht = pkgs.reduce((s, r) => s + r.qBaht, 0);
  document.getElementById("overviewTableSubtitle").textContent = `แสดง ${pkgs.length} แพ็กเกจตามช่วงที่เลือก`;

  const rowHtml = (r) => {
    const share = totalBaht > 0 ? (r.qBaht / totalBaht) * 100 : 0;
    const nrCell = [
      r.newUnits > 0 ? `<span class="nr-tag nr-tag-new">New ${r.newUnits}</span>` : "",
      r.renewUnits > 0 ? `<span class="nr-tag nr-tag-renew">Renew ${r.renewUnits}</span>` : ""
    ]
      .filter(Boolean)
      .join(" ") || `<span style="color:var(--text-muted)">—</span>`;
    return `
      <tr>
        <td style="font-weight:600">${r.package}</td>
        <td><span class="badge ${r.category === "PT" ? "badge-gold" : "badge-neutral"}">${r.category}</span></td>
        <td><div class="pkg-cell-main">${nrCell}</div></td>
        <td class="text-right tabular">${fmtNum(r.qUnits)}</td>
        <td class="text-right tabular" style="font-weight:600">${fmtTHB(r.qBaht)}</td>
        <td class="text-right tabular">${fmtTHB(r.avg)}</td>
        <td class="text-right">
          <div class="bar-cell">
            <span class="tabular">${share.toFixed(1)}%</span>
            <div class="mini-bar-track"><div class="mini-bar-fill" style="width:${Math.min(100, share)}%"></div></div>
          </div>
        </td>
      </tr>
    `;
  };

  const emptyRow = `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:24px">ไม่พบข้อมูลแพ็กเกจที่ตรงกับเงื่อนไข</td></tr>`;
  document.getElementById("packagesTableBody").innerHTML = pkgs.length ? pkgs.map(rowHtml).join("") : emptyRow;

  const cellBand = (arr) => (arr[0] > 0 ? `${fmtNum(arr[0])} / ${fmtTHB(arr[1])}` : `<span style="color:var(--text-muted)">—</span>`);
  document.getElementById("explorerTableBody").innerHTML = pkgs.length
    ? pkgs
        .map(
          (r) => `
      <tr>
        <td style="font-weight:600">${r.package}</td>
        <td><span class="badge ${r.category === "PT" ? "badge-gold" : "badge-neutral"}">${r.category}</span></td>
        <td class="text-right tabular">${cellBand(r.b06_10)}</td>
        <td class="text-right tabular">${cellBand(r.b10_14)}</td>
        <td class="text-right tabular">${cellBand(r.b14_18)}</td>
        <td class="text-right tabular">${cellBand(r.b18_22)}</td>
        <td class="text-right tabular">${cellBand(r.b22_24)}</td>
        <td class="text-right tabular" style="font-weight:600">${fmtNum(r.qUnits)}</td>
        <td class="text-right tabular" style="font-weight:700;color:var(--gold)">${fmtTHB(r.qBaht)}</td>
      </tr>
    `
        )
        .join("")
    : `<tr><td colspan="9" style="text-align:center;color:var(--text-muted);padding:24px">ไม่พบข้อมูล</td></tr>`;
}

function renderPackageHistogram(pkgs) {
  const wrap = document.getElementById("pkgHistogramWrap");
  const meta = document.getElementById("pkgHistHoverMeta");
  const badge = document.getElementById("pkgHistRangeBadge");
  if (!wrap) return;

  const rangeText =
    state.query.startDate === state.query.endDate
      ? state.query.startDate
      : `${state.query.startDate || "..."} → ${state.query.endDate || getTodayISO()}`;
  if (badge) badge.textContent = rangeText;

  const metric = state.pkgHistMetric || "baht";
  const sorted = [...pkgs]
    .sort((a, b) => (metric === "units" ? b.qUnits - a.qUnits : b.qBaht - a.qBaht))
    .slice(0, 14);

  if (!sorted.length) {
    wrap.innerHTML = `<div style="padding:48px;text-align:center;color:var(--text-muted)">ไม่พบข้อมูลแพ็กเกจในช่วงที่เลือก</div>`;
    return;
  }

  const totalVal = pkgs.reduce((s, r) => s + (metric === "units" ? r.qUnits : r.qBaht), 0);
  const maxVal = Math.max(...sorted.map((r) => (metric === "units" ? r.qUnits : r.qBaht)), 1);

  const w = 1000;
  const h = 300;
  const padL = 62;
  const padR = 20;
  const padT = 28;
  const padB = 72;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const mbColor = state.theme === "light" ? "#111111" : "#e4e4e7";
  const ptColor = "#d4af37";

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((ratio) => {
      const y = padT + (1 - ratio) * plotH;
      const val = Math.round(maxVal * ratio);
      const label = metric === "units" ? `${val}` : val >= 1000 ? `${(val / 1000).toFixed(0)}k` : `${val}`;
      return `
        <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 4" opacity="0.8" />
        <text x="${padL - 10}" y="${y + 4}" text-anchor="end" fill="var(--text-muted)" font-size="11" font-family="var(--font-mono)">${state.privacy ? "•••" : label}</text>
      `;
    })
    .join("");

  const slotW = plotW / sorted.length;
  const barW = Math.min(54, Math.max(20, slotW * 0.62));

  const bars = sorted
    .map((r, i) => {
      const val = metric === "units" ? r.qUnits : r.qBaht;
      const barH = Math.max(2, (val / maxVal) * plotH);
      const cx = padL + slotW * i + slotW / 2;
      const x = cx - barW / 2;
      const y = padT + plotH - barH;
      const fill = r.category === "PT" ? ptColor : mbColor;
      const valLabel = state.privacy
        ? "•••"
        : metric === "units"
          ? `${r.qUnits}`
          : val >= 1000
            ? `฿${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k`
            : `฿${Math.round(val)}`;
      const shortName = r.package.length > 15 ? r.package.slice(0, 14) + "…" : r.package;

      return `
        <g class="hist-bar" data-idx="${i}">
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="5" fill="${fill}" />
          <text x="${cx.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" fill="var(--text)" font-size="10.5" font-weight="700" font-family="var(--font-mono)">${valLabel}</text>
          <text x="${cx.toFixed(1)}" y="${(padT + plotH + 16).toFixed(1)}" text-anchor="end" transform="rotate(-24 ${cx.toFixed(1)} ${(padT + plotH + 16).toFixed(1)})" fill="var(--text-secondary)" font-size="10.5">${shortName}</text>
        </g>
      `;
    })
    .join("");

  wrap.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet">
      ${gridLines}
      <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="var(--border)" />
      ${bars}
    </svg>
  `;

  meta.textContent = `แสดง Top ${sorted.length} แพ็กเกจ · เรียงตาม${metric === "units" ? "จำนวนหน่วย" : "ยอดขาย (บาท)"}`;

  wrap.querySelectorAll(".hist-bar").forEach((el) => {
    const showMeta = () => {
      const r = sorted[Number(el.dataset.idx)];
      const pct = totalVal > 0 ? ((metric === "units" ? r.qUnits : r.qBaht) / totalVal) * 100 : 0;
      meta.textContent = `${r.package} (${r.category}): ${fmtTHB(r.qBaht)} · ${fmtNum(r.qUnits)} หน่วย (${pct.toFixed(1)}%)`;
    };
    el.addEventListener("mouseenter", showMeta);
    el.addEventListener("click", showMeta);
  });

  // Render compact Package Summary List below Histogram
  const listEl = document.getElementById("pkgSummaryList");
  const subEl = document.getElementById("pkgSummarySubtitle");
  const totalBadge = document.getElementById("pkgSummaryTotalBadge");
  if (listEl) {
    const totalBahtAll = pkgs.reduce((s, r) => s + r.qBaht, 0);
    const totalUnitsAll = pkgs.reduce((s, r) => s + r.qUnits, 0);
    if (subEl) subEl.textContent = `เรียงตาม${metric === "units" ? "จำนวนหน่วย" : "ยอดขาย (บาท)"} · ทั้งหมด ${pkgs.length} แพ็กเกจ`;
    if (totalBadge) totalBadge.textContent = metric === "units" ? `${fmtNum(totalUnitsAll)} หน่วย` : fmtTHB(totalBahtAll);

    listEl.innerHTML = sorted
      .map((r) => {
        const val = metric === "units" ? r.qUnits : r.qBaht;
        const pct = totalVal > 0 ? (val / totalVal) * 100 : 0;
        const nrChips = [
          r.newUnits > 0 ? `<span class="nr-tag nr-tag-new">New ${r.newUnits}</span>` : "",
          r.renewUnits > 0 ? `<span class="nr-tag nr-tag-renew">Renew ${r.renewUnits}</span>` : ""
        ]
          .filter(Boolean)
          .join(" ");
        return `
          <div class="pkg-summary-item">
            <div class="pkg-summary-left">
              <span class="pkg-summary-name">${r.package}</span>
              <div class="pkg-cell-main">
                <span class="badge ${r.category === "PT" ? "badge-gold" : "badge-neutral"}">${r.category}</span>
                ${nrChips}
              </div>
            </div>
            <div class="pkg-summary-right tabular">
              <div class="pkg-summary-val">${metric === "units" ? `${fmtNum(r.qUnits)} หน่วย` : fmtTHB(r.qBaht)}</div>
              <div class="pkg-summary-sub">${metric === "units" ? fmtTHB(r.qBaht) : `${fmtNum(r.qUnits)} หน่วย`} · ${pct.toFixed(1)}%</div>
            </div>
          </div>
        `;
      })
      .join("");
  }
}

/* ==================== VIEW 4: STAFF PERFORMANCE & ATTENDANCE ==================== */
const STAFF_EMP_MAP = {
  A01: "ปาลิ",
  PT01: "เมล",
  PT02: "คอปเตอร์",
  PT06: "ดีม",
  PT07: "ปราย",
  PT08: "แก้ม",
  PT09: "ตั้ว",
  PT10: "โอ้ต"
};

const STAFF_ALIASES = {
  "พี่ปาลิ": "ปาลิ",
  "รักขิต แสงเทียน": "ปาลิ",
  "พี่ปราย": "ปราย",
  "พี่ปลาย": "ปราย",
  "ปลาย": "ปราย",
  "สุวิชชา จันทรสงคราม": "ปราย",
  "พี่เมล": "เมล",
  "ปรเมษฐ์ กองจินดา": "เมล",
  "ศุภกร แย้มผกา": "คอปเตอร์",
  "สิรภพ ฤทธิรักษา": "ดีม",
  "จิตติมา ศิริการ": "แก้ม",
  "กฤษฎา เหยุดลาาานาคำ": "ตั้ว",
  "ธีรัตม์ เศรษฐวัชราวนิช": "โอ้ต",
  "copter": "คอปเตอร์"
};

const SHIFT_INFO = {
  M1: { label: "เช้า (06:00-15:00)", endMin: 15 * 60 },
  M2: { label: "สาย (10:00-19:00)", endMin: 19 * 60 },
  L1: { label: "กลางวัน (11:00-20:00)", endMin: 20 * 60 },
  N1: { label: "ดึก (13:00-22:00)", endMin: 22 * 60 }
};

const NON_STAFF_NAMES = new Set(["Gain Optima", "ไม่ระบุ", "Credit card", ""]);

function normalizeStaffName(raw, empId = "") {
  const idKey = (empId || "").trim().toUpperCase();
  if (idKey && STAFF_EMP_MAP[idKey]) return STAFF_EMP_MAP[idKey];
  const s = (raw || "").trim();
  if (!s) return "";
  return STAFF_ALIASES[s] || STAFF_ALIASES[s.toLowerCase()] || s;
}

function getStaffRole(staffName, empId = "") {
  const canonical = normalizeStaffName(staffName, empId);
  if (canonical && STAFF_ROLES[canonical]) return STAFF_ROLES[canonical];
  const idKey = (empId || "").trim().toUpperCase();
  if (idKey.startsWith("A")) return "admin";
  return "pt";
}

function getAttendanceSystemStartDate() {
  if (!ALL_STAFF_CHECKINS.length) return getTodayISO();
  let minDate = ALL_STAFF_CHECKINS[0].date;
  for (let i = 1; i < ALL_STAFF_CHECKINS.length; i++) {
    if (ALL_STAFF_CHECKINS[i].date < minDate) minDate = ALL_STAFF_CHECKINS[i].date;
  }
  return minDate;
}

function getStaffMonthAttendance(profile, ym) {
  const dayMap = profile.checkinsByMonth.get(ym);
  const entries = dayMap
    ? Array.from(dayMap.entries())
        .map(([date, info]) => ({ date, ...info }))
        .sort((a, b) => b.date.localeCompare(a.date))
    : [];

  const present = entries.length;
  const late = entries.filter((e) => e.status === "late").length;

  const today = getTodayISO();
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const systemStart = getAttendanceSystemStartDate();

  const absentDates = [];
  ALL_STAFF_ROSTER.forEach((r) => {
    if (r.staff !== profile.name) return;
    if (r.date.slice(0, 7) !== ym) return;
    if (r.date < systemStart || r.date > today) return;
    if (dayMap && dayMap.has(r.date)) return;
    if (r.date === today) {
      const shiftMeta = SHIFT_INFO[r.shiftCode];
      const endMin = shiftMeta ? shiftMeta.endMin : 22 * 60;
      if (nowMins < endMin) return;
    }
    absentDates.push({
      date: r.date,
      shiftCode: r.shiftCode,
      shiftLabel: SHIFT_INFO[r.shiftCode]?.label || r.shiftCode
    });
  });

  return {
    present,
    late,
    absent: absentDates.length,
    entries,
    absentDates
  };
}

function buildStaffProfiles() {
  const thisYm = state.staffSelectedMonth || getTodayISO().slice(0, 7);
  const lastYm = shiftMonthISO(`${thisYm}-01`, -1).slice(0, 7);

  const map = new Map();
  const ensure = (name) => {
    if (!map.has(name)) {
      map.set(name, {
        name,
        salesThisMonth: 0,
        unitsThisMonth: 0,
        salesLastMonth: 0,
        unitsLastMonth: 0,
        salesAll: 0,
        unitsAll: 0,
        ptRevAll: 0,
        mbRevAll: 0,
        ptUnits: 0,
        mbUnits: 0,
        salesList: [],
        checkinsByMonth: new Map(),
        allCheckins: []
      });
    }
    return map.get(name);
  };

  const allowedStaff = new Set(Object.values(STAFF_EMP_MAP));
  ALL_STAFF_CHECKINS.forEach((c) => {
    const n = normalizeStaffName(c.staff, c.empId);
    if (n && !NON_STAFF_NAMES.has(n)) allowedStaff.add(n);
  });
  ALL_STAFF_ROSTER.forEach((r) => {
    const n = normalizeStaffName(r.staff, r.empId);
    if (n && !NON_STAFF_NAMES.has(n)) allowedStaff.add(n);
  });

  // Always include all active Attendance_System staff
  allowedStaff.forEach((name) => ensure(name));

  ALL_TRANSACTIONS.forEach((tx) => {
    const name = normalizeStaffName(tx.staff);
    if (!name || !allowedStaff.has(name)) return;
    const p = ensure(name);
    const ym = tx.date.slice(0, 7);
    p.salesAll += tx.amount;
    p.unitsAll += 1;
    if (tx.category === "PT") {
      p.ptUnits += 1;
      p.ptRevAll += tx.amount;
    } else {
      p.mbUnits += 1;
      p.mbRevAll += tx.amount;
    }
    if (ym === thisYm) {
      p.salesThisMonth += tx.amount;
      p.unitsThisMonth += 1;
    } else if (ym === lastYm) {
      p.salesLastMonth += tx.amount;
      p.unitsLastMonth += 1;
    }
    p.salesList.push(tx);
  });

  ALL_STAFF_CHECKINS.forEach((c) => {
    const name = normalizeStaffName(c.staff, c.empId);
    if (!name || !allowedStaff.has(name)) return;
    const p = ensure(name);
    const ym = c.date.slice(0, 7);
    if (!p.checkinsByMonth.has(ym)) p.checkinsByMonth.set(ym, new Map());
    const dayMap = p.checkinsByMonth.get(ym);
    if (!dayMap.has(c.date)) {
      dayMap.set(c.date, {
        time: c.type === "OUT" ? "" : c.time,
        timeOut: c.type === "OUT" ? c.time : "",
        status: c.status || "ontime",
        shift: c.shift || ""
      });
    } else {
      const slot = dayMap.get(c.date);
      if (c.type === "OUT") {
        if (!slot.timeOut || c.time > slot.timeOut) slot.timeOut = c.time;
      } else if (!slot.time || c.time < slot.time) {
        slot.time = c.time;
        slot.status = c.status || slot.status;
        if (c.shift) slot.shift = c.shift;
      }
    }
    if (c.type !== "OUT") p.allCheckins.push(c);
  });

  return Array.from(map.values()).sort((a, b) => b.salesThisMonth - a.salesThisMonth || b.salesAll - a.salesAll);
}

function stepStaffAttendMonth(delta) {
  const currentYm = getTodayISO().slice(0, 7);
  const baseYm = state.staffAttendMonth || state.staffSelectedMonth || currentYm;
  const [y, m] = baseYm.split("-").map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  const targetYm = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
  if (targetYm > currentYm) return;
  state.staffAttendMonth = targetYm;
  renderStaffTab();
}

function stepStaffMonth(delta) {
  const currentYm = getTodayISO().slice(0, 7);
  const baseYm = state.staffSelectedMonth || currentYm;
  const [y, m] = baseYm.split("-").map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  const targetYm = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
  if (targetYm > currentYm) return;
  state.staffSelectedMonth = targetYm;
  state.staffAttendMonth = targetYm;
  renderStaffTab();
}

function renderStaffTab() {
  const profiles = buildStaffProfiles();
  const currentYm = getTodayISO().slice(0, 7);
  const thisYm = state.staffSelectedMonth || currentYm;
  const lastYm = shiftMonthISO(`${thisYm}-01`, -1).slice(0, 7);

  const monthLabelEl = document.getElementById("staffActiveMonthLabel");
  const nextMonthBtn = document.getElementById("staffNextMonthBtn");
  if (monthLabelEl) monthLabelEl.textContent = formatThaiMonthLabel(thisYm);
  if (nextMonthBtn) nextMonthBtn.disabled = thisYm >= currentYm;

  document.getElementById("staffTotalCountBadge").textContent = `${profiles.length} คน`;
  if (!profiles.length) return;

  if (state.selectedStaff && !profiles.some((p) => p.name === state.selectedStaff)) {
    state.selectedStaff = "";
  }

  // 1. Staff Selector Dropdown (Default "" = Leaderboard, plus individual staff names)
  const mobileSelect = document.getElementById("mobileStaffSelect");
  if (mobileSelect) {
    mobileSelect.innerHTML =
      `<option value="" ${!state.selectedStaff ? "selected" : ""}>ทั้งหมด — Leaderboard</option>` +
      profiles
        .map((p) => {
          const selectedAttr = p.name === state.selectedStaff ? "selected" : "";
          return `<option value="${p.name}" ${selectedAttr}>${p.name}</option>`;
        })
        .join("");
  }

  const isIndividual = Boolean(state.selectedStaff);
  const lbCard = document.getElementById("staffLeaderboardCard");
  const indWrap = document.getElementById("staffIndividualWrap");
  const backBtn = document.getElementById("backToLeaderboardBtn");
  if (lbCard) lbCard.classList.toggle("hidden", isIndividual);
  if (indWrap) indWrap.classList.toggle("hidden", !isIndividual);
  if (backBtn) backBtn.classList.toggle("hidden", !isIndividual);

  // Render Leaderboard (PT Sales Ranking for current month)
  const lbMonthBadge = document.getElementById("staffLeaderboardMonthBadge");
  if (lbMonthBadge) lbMonthBadge.textContent = formatThaiMonthLabel(thisYm);
  const lbList = document.getElementById("staffLeaderboardList");
  if (lbList) {
    const lbItems = profiles
      .map((p) => {
        const mTx = p.salesList.filter((tx) => tx.date.slice(0, 7) === thisYm);
        const ptTx = mTx.filter((tx) => tx.category === "PT");
        const mbTx = mTx.filter((tx) => tx.category === "MB");
        const ptRev = ptTx.reduce((s, t) => s + t.amount, 0);
        const mbRev = mbTx.reduce((s, t) => s + t.amount, 0);
        return { name: p.name, ptRev, ptCount: ptTx.length, mbRev, totalRev: ptRev + mbRev };
      })
      .sort((a, b) => b.ptRev - a.ptRev || b.totalRev - a.totalRev);

    lbList.innerHTML = lbItems
      .map((item, idx) => {
        const rank = idx + 1;
        const rowCls = rank <= 3 ? `rank-${rank}` : "";
        const role = getStaffRole(item.name);
        const roleLabel = role === "admin" ? "AD" : role.slice(0, 2).toUpperCase();
        const roleCls = role === "admin" ? "role-admin" : "role-pt";
        const ptSub = item.ptCount > 0 ? `${item.ptCount} รายการ PT` : "";
        return `
          <button type="button" class="lb-row ${rowCls}" data-staff="${item.name}">
            <div class="lb-left">
              <span class="checkin-avatar ${roleCls}">${roleLabel}</span>
              <div class="lb-info">
                <span class="lb-name">${item.name}</span>
                <span class="lb-sub tabular">MB ${fmtTHB(item.mbRev)} · รวม ${fmtTHB(item.totalRev)}</span>
              </div>
            </div>
            <div class="lb-right tabular">
              <span class="lb-amount">${fmtTHB(item.ptRev)}</span>
              ${ptSub ? `<span class="lb-delta">${ptSub}</span>` : ""}
            </div>
          </button>
        `;
      })
      .join("");

    lbList.querySelectorAll(".lb-row[data-staff]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedStaff = btn.dataset.staff;
        renderStaffTab();
      });
    });
  }

  // 2. Selected Staff KPIs (only populate when an individual staff is selected)
  const sel = profiles.find((p) => p.name === state.selectedStaff) || profiles[0];
  document.getElementById("staffKpiNameLabel").textContent = `ยอดขายเดือนนี้ · ${sel.name}`;
  document.getElementById("staffThisMonthBadge").textContent = formatThaiMonthLabel(thisYm);
  document.getElementById("staffLastMonthBadge").textContent = formatThaiMonthLabel(lastYm);
  document.getElementById("staffAttendMonthBadge").textContent = formatThaiMonthLabel(thisYm);

  document.getElementById("staffThisMonthRev").textContent = fmtTHB(sel.salesThisMonth);
  document.getElementById("staffThisMonthUnits").textContent = `${fmtNum(sel.unitsThisMonth)} รายการ`;
  document.getElementById("staffMoMDelta").innerHTML = formatDeltaHtml(sel.salesThisMonth, sel.salesLastMonth);

  document.getElementById("staffLastMonthRev").textContent = fmtTHB(sel.salesLastMonth);
  document.getElementById("staffLastMonthUnits").textContent = `${fmtNum(sel.unitsLastMonth)} รายการ`;

  document.getElementById("staffAllTimeRev").textContent = fmtTHB(sel.salesAll);
  document.getElementById("staffAllTimeUnits").textContent = `${fmtNum(sel.unitsAll)} รายการ`;
  document.getElementById("staffAllTimeSplit").textContent = `PT ${sel.ptUnits} · MB ${sel.mbUnits}`;

  const allMbPct = sel.salesAll > 0 ? (sel.mbRevAll / sel.salesAll) * 100 : 0;
  const allPtPct = sel.salesAll > 0 ? (sel.ptRevAll / sel.salesAll) * 100 : 0;
  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setTxt("staffAllTimeMbRev", fmtTHB(sel.mbRevAll));
  setTxt("staffAllTimeMbUnits", `${fmtNum(sel.mbUnits)} รายการ`);
  setTxt("staffAllTimeMbPct", `${allMbPct.toFixed(1)}%`);
  setTxt("staffAllTimePtRev", fmtTHB(sel.ptRevAll));
  setTxt("staffAllTimePtUnits", `${fmtNum(sel.ptUnits)} รายการ`);
  setTxt("staffAllTimePtPct", `${allPtPct.toFixed(1)}%`);

  // Mobile MB / PT monthly breakdown for selected staff
  const thisMonthSalesList = sel.salesList.filter((tx) => tx.date.slice(0, 7) === thisYm);
  const mbMonthList = thisMonthSalesList.filter((tx) => tx.category === "MB");
  const ptMonthList = thisMonthSalesList.filter((tx) => tx.category === "PT");
  const mbMonthRev = mbMonthList.reduce((s, t) => s + t.amount, 0);
  const ptMonthRev = ptMonthList.reduce((s, t) => s + t.amount, 0);
  const totMonthRev = mbMonthRev + ptMonthRev;
  const mbMonthPct = totMonthRev > 0 ? (mbMonthRev / totMonthRev) * 100 : 0;
  const ptMonthPct = totMonthRev > 0 ? (ptMonthRev / totMonthRev) * 100 : 0;

  const splitBadge = document.getElementById("staffSplitMonthBadge");
  if (splitBadge) splitBadge.textContent = formatThaiMonthLabel(thisYm);
  setTxt("staffMbMonthRev", fmtTHB(mbMonthRev));
  setTxt("staffMbMonthUnits", `${fmtNum(mbMonthList.length)} รายการ`);
  setTxt("staffMbMonthPct", `${mbMonthPct.toFixed(1)}%`);
  setTxt("staffPtMonthRev", fmtTHB(ptMonthRev));
  setTxt("staffPtMonthUnits", `${fmtNum(ptMonthList.length)} รายการ`);
  setTxt("staffPtMonthPct", `${ptMonthPct.toFixed(1)}%`);

  const attendYm = state.staffAttendMonth || thisYm;
  const attendPrevYm = shiftMonthISO(`${attendYm}-01`, -1).slice(0, 7);
  const attendStats = getStaffMonthAttendance(sel, attendYm);
  const attendPrevStats = getStaffMonthAttendance(sel, attendPrevYm);

  setTxt("staffAttendMonthBadge", formatThaiMonthLabel(attendYm));
  const attendNextBtn = document.getElementById("attendNextMonthBtn");
  if (attendNextBtn) attendNextBtn.disabled = attendYm >= currentYm;

  setTxt("staffAttendCurrLabel", `เดือนนี้ (${formatThaiMonthLabel(attendYm)})`);
  setTxt("staffAttendPresentPill", `เข้างาน ${attendStats.present}`);
  setTxt("staffAttendLatePill", `สาย ${attendStats.late}`);
  setTxt("staffAttendAbsentPill", `ขาด ${attendStats.absent}`);

  setTxt("staffAttendPrevLabel", `เดือนก่อน (${formatThaiMonthLabel(attendPrevYm)})`);
  setTxt("staffAttendPrevAvgTime", `${attendPrevStats.present} วัน`);
  setTxt("staffAttendPrevPresentPill", `เข้างาน ${attendPrevStats.present}`);
  setTxt("staffAttendPrevLatePill", `สาย ${attendPrevStats.late}`);
  setTxt("staffAttendPrevAbsentPill", `ขาด ${attendPrevStats.absent}`);

  // Average check-in time for the viewed attendance month
  const thisMonthTimes = attendStats.entries.map((e) => e.time).filter(Boolean);
  if (thisMonthTimes.length) {
    const avgMins = Math.round(
      thisMonthTimes.reduce((s, t) => {
        const [hh, mm] = t.split(":").map(Number);
        return s + (hh * 60 + mm);
      }, 0) / thisMonthTimes.length
    );
    const avgH = String(Math.floor(avgMins / 60)).padStart(2, "0");
    const avgM = String(avgMins % 60).padStart(2, "0");
    setTxt("staffAttendAvgTime", `เฉลี่ย ${avgH}:${avgM} น.`);
  } else {
    setTxt("staffAttendAvgTime", "0 วัน");
  }

  // 3. Monthly Attendance Bars + Daily Log
  document.getElementById("staffAttendTitle").textContent = `การเข้างานในแต่ละเดือน · ${sel.name}`;
  const months = Array.from(sel.checkinsByMonth.keys()).sort((a, b) => b.localeCompare(a));

  const barsWrap = document.getElementById("staffMonthlyBars");
  if (!months.length) {
    barsWrap.innerHTML = `<div style="padding:18px;text-align:center;color:var(--text-muted)">ไม่พบประวัติเช็คอินของ ${sel.name}</div>`;
    document.getElementById("staffMonthlyCheckinLog").innerHTML = "";
    document.getElementById("staffLogCountBadge").textContent = "0 วัน";
  } else {
    const maxDays = Math.max(...months.map((m) => sel.checkinsByMonth.get(m).size), 26);
    barsWrap.innerHTML = months
      .map((ym) => {
        const mStats = getStaffMonthAttendance(sel, ym);
        const pct = Math.min(100, (mStats.present / maxDays) * 100);
        const active = ym === state.staffAttendMonth ? "active" : "";
        return `
          <div class="month-attend-row ${active}" data-ym="${ym}">
            <span class="month-attend-label">${formatThaiMonthLabel(ym)}</span>
            <div class="month-attend-track"><div class="month-attend-fill" style="width:${pct}%"></div></div>
            <span class="month-attend-val tabular">${mStats.present} วัน</span>
          </div>
        `;
      })
      .join("");

    barsWrap.querySelectorAll(".month-attend-row").forEach((row) => {
      row.addEventListener("click", () => {
        state.staffAttendMonth = row.dataset.ym;
        renderStaffTab();
      });
    });

    const logStats = getStaffMonthAttendance(sel, state.staffAttendMonth);
    const logItems = [
      ...logStats.entries.map((e) => ({ ...e, kind: e.status })),
      ...logStats.absentDates.map((d) => ({ date: d.date, time: "—", timeOut: "", shift: d.shiftLabel, kind: "absent" }))
    ].sort((a, b) => b.date.localeCompare(a.date));

    document.getElementById("staffLogMonthLabel").textContent = `ประวัติเข้างาน · ${formatThaiMonthLabel(state.staffAttendMonth)}`;
    document.getElementById("staffLogCountBadge").textContent = `เข้า ${logStats.present} · สาย ${logStats.late} · ขาด ${logStats.absent}`;
    document.getElementById("staffMonthlyCheckinLog").innerHTML = logItems
      .map((item) => {
        const badgeHtml =
          item.kind === "absent"
            ? `<span class="checkin-status-badge checkin-status-absent">ขาด</span>`
            : item.kind === "late"
              ? `<span class="checkin-status-badge checkin-status-late">มาสาย</span>`
              : `<span class="checkin-status-badge checkin-status-ontime">ตรงเวลา</span>`;
        const timeText =
          item.kind === "absent"
            ? item.shift || "ขาดงาน"
            : item.timeOut
              ? `${item.time}–${item.timeOut}`
              : `${item.time} น.`;
        return `
          <div class="checkin-row">
            <span class="tabular" style="font-weight:600;font-size:12.5px">${item.date}</span>
            <div class="checkin-right">
              <span class="${item.kind === "absent" ? "checkin-shift" : "checkin-time"}">${timeText}</span>
              ${badgeHtml}
            </div>
          </div>
        `;
      })
      .join("");
  }

  // 4. Sales History Table (Who they sold to)
  const filteredSales = sel.salesList
    .filter((tx) => {
      const ym = tx.date.slice(0, 7);
      if (state.staffSalesPeriod === "this_month") return ym === thisYm;
      if (state.staffSalesPeriod === "last_month") return ym === lastYm;
      return true;
    })
    .slice()
    .reverse();

  const salesPeriodTotal = filteredSales.reduce((s, t) => s + t.amount, 0);
  document.getElementById("staffSalesTitle").textContent = `รายการขาย & ลูกค้า · ${sel.name}`;
  document.getElementById("staffSalesSubtitle").textContent = `แสดง ${filteredSales.length} รายการ · รวม ${fmtTHB(salesPeriodTotal)}`;

  const salesBody = document.getElementById("staffSalesTableBody");
  if (!filteredSales.length) {
    salesBody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:24px">ไม่มีรายการขายในช่วงนี้</td></tr>`;
  } else {
    salesBody.innerHTML = filteredSales
      .map((tx) => {
        const cust = state.privacy ? "คุณ••••••" : tx.customer;
        return `
          <tr>
            <td class="tabular" style="white-space:nowrap;font-size:12px">${tx.date} <span style="color:var(--text-muted)">${tx.time}</span></td>
            <td style="font-weight:600">${cust}</td>
            <td>
              <div class="pkg-cell-main">
                <span>${tx.package}</span>
                <span class="badge ${tx.category === "PT" ? "badge-gold" : "badge-neutral"}">${tx.category}</span>
              </div>
            </td>
            <td class="text-right tabular" style="font-weight:700;color:var(--gold)">${fmtTHB(tx.amount)}</td>
          </tr>
        `;
      })
      .join("");
  }

  // 5. All Staff Summary Comparison Table
  const summaryBody = document.getElementById("allStaffSummaryBody");
  summaryBody.innerHTML = profiles
    .map((p) => {
      const mStats = getStaffMonthAttendance(p, thisYm);
      const isSel = p.name === sel.name;
      return `
        <tr class="clickable-row ${isSel ? "active-row" : ""}" data-staff="${p.name}">
          <td style="font-weight:700">${p.name}</td>
          <td class="text-right tabular" style="font-weight:700;color:var(--gold)">${fmtTHB(p.salesThisMonth)} <span style="color:var(--text-muted);font-weight:400">(${p.unitsThisMonth})</span></td>
          <td class="text-right tabular">${fmtTHB(p.salesLastMonth)} <span style="color:var(--text-muted)">(${p.unitsLastMonth})</span></td>
          <td class="text-right tabular" style="font-weight:600">${fmtTHB(p.salesAll)} <span style="color:var(--text-muted);font-weight:400">(${p.unitsAll})</span></td>
          <td class="text-right tabular">${mStats.present} วัน</td>
          <td class="text-right tabular" style="${mStats.late > 0 ? "color:var(--rose);font-weight:700" : "color:var(--text-muted)"}">${mStats.late}</td>
          <td class="text-right tabular" style="${mStats.absent > 0 ? "color:#d97706;font-weight:700" : "color:var(--text-muted)"}">${mStats.absent}</td>
        </tr>
      `;
    })
    .join("");

  summaryBody.querySelectorAll("tr[data-staff]").forEach((tr) => {
    tr.addEventListener("click", () => {
      state.selectedStaff = tr.dataset.staff;
      renderStaffTab();
    });
  });
}

function renderAll() {
  renderBusinessOverview();
  updatePeriodStepperUI();
  const txList = getFilteredTransactions();
  const prevRange = getPreviousPeriodRange();
  const prevTxList = getPreviousTransactions(prevRange);
  const pkgs = aggregatePackages(txList);
  renderKPIs(txList, prevTxList, prevRange, pkgs);
  renderLineChart(txList, prevTxList);
  renderDonutChart(pkgs);
  renderPackageHistogram(pkgs);
  renderTables(pkgs);
  renderStaffTab();
}

function setChartMode(mode) {
  state.chartMode = mode;
  document.querySelectorAll("#chartModePills .pill-btn").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
}

function applyTimeframe(tf) {
  state.timeframe = tf;
  state.compareCustom = false;
  document.querySelectorAll("#queryTimeframePills .pill-btn").forEach((b) => b.classList.toggle("active", b.dataset.tf === tf));

  const today = getTodayISO();
  if (tf === "day") {
    state.query.startDate = today;
    state.query.endDate = today;
    setChartMode("daily");
  } else if (tf === "week") {
    state.query.startDate = shiftDateISO(today, -6);
    state.query.endDate = today;
    setChartMode("daily");
  } else if (tf === "month") {
    state.query.startDate = getMonthStartISO();
    state.query.endDate = today;
    setChartMode("daily");
  } else if (tf === "year") {
    state.query.startDate = `${today.slice(0, 4)}-01-01`;
    state.query.endDate = today;
    setChartMode("monthly");
  }

  document.getElementById("startDateInput").value = state.query.startDate;
  document.getElementById("endDateInput").value = state.query.endDate;
  renderAll();
}

function syncPresetChipsUI() {
  document.querySelectorAll(".chip[data-preset]").forEach((c) => {
    c.classList.toggle("active", c.dataset.preset === state.query.preset);
  });
}

function applyPreset(preset) {
  const isToggleOff = preset !== "all" && state.query.preset === preset;
  state.query.preset = isToggleOff ? "all" : preset;
  syncPresetChipsUI();

  state.query.category = "ALL";
  state.query.customerType = "ALL";
  if (state.query.preset === "pt_only") state.query.category = "PT";
  if (state.query.preset === "mb_only") state.query.category = "MB";

  document.getElementById("categoryFilter").value = state.query.category;
  const ctEl = document.getElementById("customerTypeFilter");
  if (ctEl) ctEl.value = state.query.customerType;

  renderAll();
}

function closeMobileSidebar() {
  document.getElementById("sidebar").classList.remove("open");
  const backdrop = document.getElementById("sidebarBackdrop");
  if (backdrop) backdrop.classList.remove("open");
}

function switchView(view) {
  state.view = view;
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${view}`));
  document.querySelectorAll(".nav-item, .mobile-nav-item").forEach((n) => n.classList.toggle("active", n.dataset.view === view));

  const showQuery = view === "explorer" || view === "packages";
  document.getElementById("globalQueryBar").classList.toggle("hidden", !showQuery);

  const meta = {
    overview: { title: "ภาพรวมธุรกิจ", sub: "Gain Optima Owner Console · สรุปยอดขายวันนี้ พนักงานเช็คอิน และยอดเดือนปัจจุบัน" },
    explorer: { title: "วิเคราะห์ยอดขาย", sub: "เลือก Timeframe (วัน / สัปดาห์ / เดือน / ปี) พร้อมเปรียบเทียบช่วงก่อนหน้า" },
    packages: { title: "ยอดขายรายแพ็กเกจ", sub: "สรุปยอดขายแยกตามแพ็กเกจและสัดส่วนรายได้" },
    staff: { title: "การทำงานพนักงาน", sub: "ยอดขายรายบุคคล รายชื่อลูกค้าที่ปิดการขาย และการเข้างานในแต่ละเดือน" }
  };
  document.getElementById("pageTitle").textContent = meta[view]?.title || "Owner Console";
  document.getElementById("pageSubtitle").textContent = meta[view]?.sub || "";
  closeMobileSidebar();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function initEvents() {
  document.querySelectorAll(".nav-item, .mobile-nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.getElementById("goToExplorerBtn").addEventListener("click", () => switchView("explorer"));

  document.getElementById("mobileMenuBtn").addEventListener("click", () => {
    const isOpen = document.getElementById("sidebar").classList.toggle("open");
    const backdrop = document.getElementById("sidebarBackdrop");
    if (backdrop) backdrop.classList.toggle("open", isOpen);
  });

  const openStaffSplitBtn = document.getElementById("openStaffSplitModalBtn");
  if (openStaffSplitBtn) openStaffSplitBtn.addEventListener("click", openStaffSplitModal);
  const openStaffAttendBtn = document.getElementById("openStaffAttendModalBtn");
  if (openStaffAttendBtn) {
    openStaffAttendBtn.addEventListener("click", openStaffAttendModal);
    openStaffAttendBtn.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openStaffAttendModal();
      }
    });
  }
  const refreshBtn = document.getElementById("refreshLiveBtn");
  if (refreshBtn) refreshBtn.addEventListener("click", () => loadAllData(true));
  const closeTodayBtn = document.getElementById("closeTodaySalesModalBtn");
  if (closeTodayBtn) closeTodayBtn.addEventListener("click", closeTodaySalesModal);
  const todayModalEl = document.getElementById("todaySalesModal");
  if (todayModalEl) {
    todayModalEl.addEventListener("click", (e) => {
      if (e.target === todayModalEl) closeTodaySalesModal();
    });
  }

  const backdropEl = document.getElementById("sidebarBackdrop");
  if (backdropEl) backdropEl.addEventListener("click", closeMobileSidebar);

  const mobilePrevBtn = document.getElementById("mobilePrevPeriodBtn");
  const mobileNextBtn = document.getElementById("mobileNextPeriodBtn");
  if (mobilePrevBtn) mobilePrevBtn.addEventListener("click", () => stepActivePeriod(-1));
  if (mobileNextBtn) mobileNextBtn.addEventListener("click", () => stepActivePeriod(1));

  const queryBarEl = document.getElementById("globalQueryBar");
  const mobileFilterToggleBtn = document.getElementById("mobileFilterToggleBtn");
  const mobilePeriodDisplayBtn = document.getElementById("mobilePeriodDisplayBtn");
  const toggleMobileFilters = () => {
    if (!queryBarEl) return;
    const isOpen = queryBarEl.classList.toggle("filters-open");
    if (mobileFilterToggleBtn) mobileFilterToggleBtn.setAttribute("aria-expanded", String(isOpen));
    if (mobilePeriodDisplayBtn) mobilePeriodDisplayBtn.setAttribute("aria-expanded", String(isOpen));
  };
  if (mobileFilterToggleBtn) mobileFilterToggleBtn.addEventListener("click", toggleMobileFilters);
  if (mobilePeriodDisplayBtn) mobilePeriodDisplayBtn.addEventListener("click", toggleMobileFilters);

  document.getElementById("themeToggleBtn").addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", state.theme);
    document.getElementById("themeLabel").textContent = state.theme === "dark" ? "Black · Gold" : "White · Gold";
    renderAll();
  });

  document.getElementById("privacyToggleBtn").addEventListener("click", () => {
    state.privacy = !state.privacy;
    document.getElementById("eyeOpenIcon").classList.toggle("hidden", state.privacy);
    document.getElementById("eyeClosedIcon").classList.toggle("hidden", !state.privacy);
    renderAll();
  });

  document.getElementById("langToggleBtn").addEventListener("click", () => {
    state.lang = state.lang === "th" ? "en" : "th";
    const dict = I18N[state.lang];
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      if (dict[el.dataset.i18n]) el.textContent = dict[el.dataset.i18n];
    });
  });

  document.querySelectorAll("#chartModePills .pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      setChartMode(btn.dataset.mode);
      const txList = getFilteredTransactions();
      const prevTxList = getPreviousTransactions(getPreviousPeriodRange());
      renderLineChart(txList, prevTxList);
    });
  });

  document.querySelectorAll("#queryTimeframePills .pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => applyTimeframe(btn.dataset.tf));
  });

  document.querySelectorAll("#pkgHistMetricPills .pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pkgHistMetric = btn.dataset.metric;
      document.querySelectorAll("#pkgHistMetricPills .pill-btn").forEach((b) => b.classList.toggle("active", b === btn));
      renderPackageHistogram(aggregatePackages(getFilteredTransactions()));
    });
  });

  document.querySelectorAll("#staffSalesFilterPills .pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.staffSalesPeriod = btn.dataset.period;
      document.querySelectorAll("#staffSalesFilterPills .pill-btn").forEach((b) => b.classList.toggle("active", b === btn));
      renderStaffTab();
    });
  });

  const mobileStaffSelectEl = document.getElementById("mobileStaffSelect");
  if (mobileStaffSelectEl) {
    mobileStaffSelectEl.addEventListener("change", (e) => {
      state.selectedStaff = e.target.value;
      renderStaffTab();
    });
  }

  const backToLbBtn = document.getElementById("backToLeaderboardBtn");
  if (backToLbBtn) {
    backToLbBtn.addEventListener("click", () => {
      state.selectedStaff = "";
      renderStaffTab();
    });
  }

  const staffPrevBtn = document.getElementById("staffPrevMonthBtn");
  if (staffPrevBtn) staffPrevBtn.addEventListener("click", () => stepStaffMonth(-1));
  const staffNextBtn = document.getElementById("staffNextMonthBtn");
  if (staffNextBtn) staffNextBtn.addEventListener("click", () => stepStaffMonth(1));

  const attendPrevBtn = document.getElementById("attendPrevMonthBtn");
  if (attendPrevBtn) {
    attendPrevBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      stepStaffAttendMonth(-1);
    });
  }
  const attendNextBtn = document.getElementById("attendNextMonthBtn");
  if (attendNextBtn) {
    attendNextBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      stepStaffAttendMonth(1);
    });
  }

  document.getElementById("prevPeriodBtn").addEventListener("click", () => stepActivePeriod(-1));
  document.getElementById("nextPeriodBtn").addEventListener("click", () => stepActivePeriod(1));

  const cStartEl = document.getElementById("compareStartInput");
  const cEndEl = document.getElementById("compareEndInput");
  const todayForCompare = getTodayISO();
  cStartEl.max = todayForCompare;
  cEndEl.max = todayForCompare;

  const onCompareRangeChange = (changed) => {
    let s = cStartEl.value;
    let e = cEndEl.value;
    if (s && s > todayForCompare) s = todayForCompare;
    if (e && e > todayForCompare) e = todayForCompare;
    if (changed === "start" && e && s > e) e = s;
    if (changed === "end" && s && e < s) s = e;
    cStartEl.value = s;
    cEndEl.value = e;
    state.compareStartDate = s;
    state.compareEndDate = e;
    state.compareCustom = Boolean(s && e);
    renderAll();
  };

  cStartEl.addEventListener("input", () => onCompareRangeChange("start"));
  cEndEl.addEventListener("input", () => onCompareRangeChange("end"));
  document.getElementById("compareAutoResetBtn").addEventListener("click", () => {
    state.compareCustom = false;
    state.compareStartDate = "";
    state.compareEndDate = "";
    renderAll();
  });

  document.querySelectorAll(".chip[data-preset]").forEach((chip) => {
    chip.addEventListener("click", () => applyPreset(chip.dataset.preset));
  });

  const today = getTodayISO();

  // Toggle Target Edit Mode (keeps default view clean like v1, reveals sliders & % when clicked)
  const targetSectionCard = document.getElementById("targetSectionCard");
  const toggleTargetEditBtn = document.getElementById("toggleTargetEditBtn");
  const targetEditIcon = document.getElementById("targetEditIcon");
  const targetDoneIcon = document.getElementById("targetDoneIcon");
  if (toggleTargetEditBtn && targetSectionCard) {
    toggleTargetEditBtn.addEventListener("click", () => {
      const isEditing = targetSectionCard.classList.toggle("editing");
      toggleTargetEditBtn.setAttribute("aria-expanded", String(isEditing));
      toggleTargetEditBtn.title = isEditing ? "เสร็จสิ้น" : "ปรับเป้าหมาย";
      if (targetEditIcon) targetEditIcon.classList.toggle("hidden", isEditing);
      if (targetDoneIcon) targetDoneIcon.classList.toggle("hidden", !isEditing);
    });
  }

  // Inline Monthly Target Calculator controls (Manual Total / MB / PT + Sliders)
  const targetInput = document.getElementById("monthlyTargetInput");
  const mbTargetInput = document.getElementById("mbTargetInput");
  const ptTargetInput = document.getElementById("ptTargetInput");
  const targetSlider = document.getElementById("monthlyTargetSlider");
  const ptPctInput = document.getElementById("targetPtPctInput");
  const mbPctInput = document.getElementById("targetMbPctInput");
  const ptSlider = document.getElementById("ptSplitSlider");
  const mbSlider = document.getElementById("mbSplitSlider");

  const parseTargetDigits = (val) => Math.max(0, Number(String(val || "").replace(/[^0-9]/g, "")) || 0);

  const syncSlidersAndPct = () => {
    targetSlider.value = Math.min(3000000, Math.max(500000, state.targetAmount));
    ptPctInput.value = state.targetPtPct;
    mbPctInput.value = 100 - state.targetPtPct;
    ptSlider.value = state.targetPtPct;
    mbSlider.value = 100 - state.targetPtPct;
  };
  syncSlidersAndPct();

  const syncTargetUI = () => {
    saveTargetState();
    syncSlidersAndPct();
    const mtdTx = getCurrentMonthTransactionsRaw();
    const mtdTotal = mtdTx.reduce((s, t) => s + t.amount, 0);
    const mtdMb = mtdTx.filter((t) => t.category === "MB").reduce((s, t) => s + t.amount, 0);
    const mtdPt = mtdTx.filter((t) => t.category === "PT").reduce((s, t) => s + t.amount, 0);
    renderTargetPlanner(mtdTotal, mtdMb, mtdPt);
  };

  const setTotalTarget = (val) => {
    const num = parseTargetDigits(val);
    state.targetAmount = num;
    state.targetPtAmount = Math.round(num * (state.targetPtPct / 100));
    state.targetMbAmount = Math.max(0, num - state.targetPtAmount);
    syncTargetUI();
  };

  const setMbTarget = (val) => {
    state.targetMbAmount = parseTargetDigits(val);
    state.targetAmount = state.targetMbAmount + state.targetPtAmount;
    state.targetPtPct = state.targetAmount > 0 ? Math.round((state.targetPtAmount / state.targetAmount) * 100) : 0;
    syncTargetUI();
  };

  const setPtTarget = (val) => {
    state.targetPtAmount = parseTargetDigits(val);
    state.targetAmount = state.targetMbAmount + state.targetPtAmount;
    state.targetPtPct = state.targetAmount > 0 ? Math.round((state.targetPtAmount / state.targetAmount) * 100) : 0;
    syncTargetUI();
  };

  const wireManualAmtInput = (el, onVal, getCurrent) => {
    if (!el) return;
    el.addEventListener("focus", () => {
      if (state.privacy) return;
      el.value = String(Math.round(getCurrent()));
      el.select();
    });
    el.addEventListener("input", (e) => {
      if (state.privacy) return;
      onVal(e.target.value);
    });
    el.addEventListener("blur", () => {
      el.value = formatTargetInputVal(getCurrent());
    });
  };

  wireManualAmtInput(targetInput, setTotalTarget, () => state.targetAmount);
  wireManualAmtInput(mbTargetInput, setMbTarget, () => state.targetMbAmount);
  wireManualAmtInput(ptTargetInput, setPtTarget, () => state.targetPtAmount);
  targetSlider.addEventListener("input", (e) => setTotalTarget(e.target.value));

  const setPtSplit = (val) => {
    const clamped = Math.min(100, Math.max(0, Math.round(Number(val) || 0)));
    state.targetPtPct = clamped;
    state.targetPtAmount = Math.round(state.targetAmount * (clamped / 100));
    state.targetMbAmount = Math.max(0, state.targetAmount - state.targetPtAmount);
    syncTargetUI();
  };

  ptSlider.addEventListener("input", (e) => setPtSplit(e.target.value));
  ptPctInput.addEventListener("input", (e) => setPtSplit(e.target.value));
  mbSlider.addEventListener("input", (e) => setPtSplit(100 - (Number(e.target.value) || 0)));
  mbPctInput.addEventListener("input", (e) => setPtSplit(100 - (Number(e.target.value) || 0)));

  // Today Sales date stepper
  const salesDateEl = document.getElementById("todaySalesDateInput");
  salesDateEl.max = today;
  salesDateEl.value = state.salesDate;
  const setSalesDate = (val) => {
    let next = val || today;
    if (next > today) next = today;
    state.salesDate = next;
    salesDateEl.value = next;
    renderTodaySalesCard();
  };
  salesDateEl.addEventListener("input", (e) => setSalesDate(e.target.value));
  document.getElementById("salesPrevDayBtn").addEventListener("click", () => setSalesDate(shiftDateISO(state.salesDate, -1)));
  document.getElementById("salesNextDayBtn").addEventListener("click", () => setSalesDate(shiftDateISO(state.salesDate, 1)));

  // Staff Check-in date stepper
  const checkinDateEl = document.getElementById("staffCheckinDateInput");
  checkinDateEl.max = today;
  checkinDateEl.value = state.checkinDate;
  const setCheckinDate = (val) => {
    let next = val || today;
    if (next > today) next = today;
    state.checkinDate = next;
    checkinDateEl.value = next;
    renderStaffCheckins();
  };
  checkinDateEl.addEventListener("input", (e) => setCheckinDate(e.target.value));
  document.getElementById("checkinPrevDayBtn").addEventListener("click", () => setCheckinDate(shiftDateISO(state.checkinDate, -1)));
  document.getElementById("checkinNextDayBtn").addEventListener("click", () => setCheckinDate(shiftDateISO(state.checkinDate, 1)));

  const startEl = document.getElementById("startDateInput");
  const endEl = document.getElementById("endDateInput");
  startEl.max = today;
  endEl.max = today;
  startEl.value = state.query.startDate;
  endEl.value = state.query.endDate;

  ["startDateInput", "endDateInput", "categoryFilter", "customerTypeFilter", "timeBandFilter"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("input", (e) => {
      const map = {
        startDateInput: "startDate",
        endDateInput: "endDate",
        categoryFilter: "category",
        customerTypeFilter: "customerType",
        timeBandFilter: "timeBand"
      };
      let val = e.target.value;
      if ((id === "startDateInput" || id === "endDateInput") && val && val > today) {
        val = today;
        e.target.value = today;
      }
      state.query[map[id]] = val;
      if (id === "startDateInput" && state.query.endDate && val > state.query.endDate) {
        state.query.endDate = val;
        endEl.value = val;
      }
      if (id === "endDateInput" && state.query.startDate && val < state.query.startDate) {
        state.query.startDate = val;
        startEl.value = val;
      }
      if (id === "startDateInput" || id === "endDateInput") {
        state.timeframe = "custom";
        document.querySelectorAll("#queryTimeframePills .pill-btn").forEach((b) => b.classList.remove("active"));
      }
      if (id === "categoryFilter" || id === "customerTypeFilter") {
        if (state.query.customerType === "ALL" && state.query.category === "ALL") state.query.preset = "all";
        else if (state.query.customerType === "ALL" && state.query.category === "PT") state.query.preset = "pt_only";
        else if (state.query.customerType === "ALL" && state.query.category === "MB") state.query.preset = "mb_only";
        else state.query.preset = "";
        syncPresetChipsUI();
      }
      renderAll();
    });
  });

  document.getElementById("resetQueryBtn").addEventListener("click", () => {
    state.query.category = "ALL";
    state.query.customerType = "ALL";
    state.query.timeBand = "ALL";
    state.query.preset = "all";
    document.getElementById("categoryFilter").value = "ALL";
    const ctEl = document.getElementById("customerTypeFilter");
    if (ctEl) ctEl.value = "ALL";
    document.getElementById("timeBandFilter").value = "ALL";
    syncPresetChipsUI();
    applyTimeframe("month");
  });

  document.querySelectorAll("th[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (state.sortKey === key) {
        state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
      } else {
        state.sortKey = key;
        state.sortDir = "desc";
      }
      renderAll();
    });
  });
}

const LIVE_SHEETS = {
  revenueCsvUrl: "https://docs.google.com/spreadsheets/d/11JY-u1njafkk_zIQSX4N-FQIRvvXGoTwR9MWkNkT3s4/gviz/tq?tqx=out:csv&gid=755413768",
  employeesCsvUrl: "https://docs.google.com/spreadsheets/d/1E7OUu310X3tBXx9g5vNwocL3DCQdcAj3cDTfQp2NB_k/gviz/tq?tqx=out:csv&gid=0",
  attendanceLogCsvUrl: "https://docs.google.com/spreadsheets/d/1E7OUu310X3tBXx9g5vNwocL3DCQdcAj3cDTfQp2NB_k/gviz/tq?tqx=out:csv&gid=1003050741",
  rosterDailyCsvUrl: "https://docs.google.com/spreadsheets/d/1E7OUu310X3tBXx9g5vNwocL3DCQdcAj3cDTfQp2NB_k/gviz/tq?tqx=out:csv&gid=1445447535"
};

let lastSyncEpoch = 0;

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

function getTimeBandFromHour(hour) {
  if (hour < 6) return "b00_06";
  if (hour < 10) return "b06_10";
  if (hour < 14) return "b10_14";
  if (hour < 18) return "b14_18";
  if (hour < 22) return "b18_22";
  return "b22_24";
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
      STAFF_ROLES[staff] = role;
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

async function loadAllData(manual = false) {
  const metaEl = document.getElementById("syncDatasetMeta");
  const refreshBtn = document.getElementById("refreshLiveBtn");
  if (manual && metaEl) metaEl.textContent = "กำลังซิงก์ข้อมูลล่าสุด...";
  if (refreshBtn) refreshBtn.style.opacity = "0.5";

  const cacheBust = `&_t=${Date.now()}`;
  let liveLoaded = false;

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
      const revCsv = await revRes.text();
      const parsedTxs = parseRevenueCsv(revCsv);
      if (parsedTxs.length > 0) {
        ALL_TRANSACTIONS = parsedTxs;
        SHEET_META = {
          source: "Live Google Sheet: Gain Optima — Revenue (DATA2)",
          syncedAt: new Date().toISOString(),
          totalRows: parsedTxs.length
        };
        liveLoaded = true;
      }
    }

    if (attRes.ok) {
      const attCsv = await attRes.text();
      const parsedAtt = parseAttendanceLogCsv(attCsv);
      ALL_STAFF_CHECKINS = parsedAtt;
    }

    if (rosterRes.ok) {
      const rosterCsv = await rosterRes.text();
      ALL_STAFF_ROSTER = parseRosterDailyCsv(rosterCsv);
    }
  } catch (err) {
    console.warn("Live Google Sheet fetch failed, falling back to cached JSON:", err);
  }

  // Fallback to local revenue JSON snapshot if live fetch unavailable
  if (!liveLoaded && ALL_TRANSACTIONS.length === 0) {
    try {
      const revRes = await fetch(`./revenue_data.json?t=${Date.now()}`);
      if (revRes.ok) {
        const revData = await revRes.json();
        ALL_TRANSACTIONS = (revData.transactions || []).map((t) => ({
          ...t,
          category: t.category === "PT" ? "PT" : "MB",
          customerType: t.customerType || "อื่นๆ"
        }));
        SHEET_META = {
          source: revData.source || "Gain Optima — Revenue (Cached)",
          syncedAt: revData.syncedAt || "",
          totalRows: revData.totalRows || ALL_TRANSACTIONS.length
        };
      }
    } catch (fallbackErr) {
      console.error("Failed to load fallback JSON:", fallbackErr);
      if (metaEl) metaEl.textContent = "โหลดข้อมูลไม่สำเร็จ";
    }
  }

  lastSyncEpoch = Date.now();
  const nowStr = new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  if (metaEl && ALL_TRANSACTIONS.length > 0) {
    metaEl.textContent = `${liveLoaded ? "Live" : "Cached"} ${nowStr} · ${ALL_TRANSACTIONS.length.toLocaleString()} รายการ`;
  }
  if (refreshBtn) refreshBtn.style.opacity = "1";
  renderAll();
}

initEvents();
loadAllData();

// Auto-refresh live Google Sheets every 60 seconds and when returning to tab
setInterval(() => {
  if (!document.hidden) loadAllData(false);
}, 60000);

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Date.now() - lastSyncEpoch > 30000) {
    loadAllData(false);
  }
});
