(function (G) {
  "use strict";
  const { getStaffRole, dataStore, getMonthStartISO, getTodayISO, state, fmtNum, fmtTHB, renderNrTag, setText } = G;
// Gain Optima Owner Console — View 1: Business Overview
function getCurrentMonthTransactionsRaw() {
  const start = getMonthStartISO();
  const today = getTodayISO();
  return dataStore.transactions.filter((tx) => tx.date >= start && tx.date <= today);
}

function renderTodaySalesCard() {
  const today = getTodayISO();
  const targetDate = state.salesDate || today;
  const rows = dataStore.transactions.filter((tx) => tx.date === targetDate).reverse();
  const total = rows.reduce((s, r) => s + r.amount, 0);

  setText("todaySalesTitle", targetDate === today ? "ข้อมูลยอดขายวันนี้" : "ข้อมูลยอดขายรายวัน");
  setText("todaySalesSubtitle", `วันที่ ${targetDate} · ${rows.length} รายการ · รวม ${fmtTHB(total)}`);

  const nextBtn = document.getElementById("salesNextDayBtn");
  if (nextBtn) nextBtn.disabled = targetDate >= today;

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
  if (!tbody) return;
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

function renderStaffCheckins() {
  const today = getTodayISO();
  const targetDate = state.checkinDate || today;
  const rawRows = dataStore.staffCheckins.filter((c) => c.date === targetDate);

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
      } else if (!slot.timeIn || c.time < slot.timeIn) {
        slot.timeIn = c.time;
        slot.status = c.status || slot.status;
        if (c.shift) slot.shift = c.shift;
      }
    }
  });

  const rows = Array.from(byStaff.values()).sort((a, b) => (a.timeIn || a.timeOut).localeCompare(b.timeIn || b.timeOut));
  const lateCount = rows.filter((r) => r.status === "late").length;
  const ontimeCount = rows.length - lateCount;

  setText("staffCheckinTitle", targetDate === today ? "พนักงานเช็คอินวันนี้" : "พนักงานเช็คอิน");
  setText("staffCheckinSubtitle", `วันที่ ${targetDate} · จาก Attendance_System`);
  setText("staffCheckinCountBadge", `${rows.length} คน`);

  const sumBar = document.getElementById("staffCheckinSummaryBar");
  if (sumBar) sumBar.classList.toggle("hidden", rows.length === 0);
  setText("checkinOntimeCount", `ตรงเวลา ${ontimeCount}`);
  setText("checkinLateCount", `มาสาย ${lateCount}`);

  const nextChkBtn = document.getElementById("checkinNextDayBtn");
  if (nextChkBtn) nextChkBtn.disabled = targetDate >= today;

  const checkinWrap = document.getElementById("staffCheckinList");
  if (!checkinWrap) return;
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
      const badge = isLate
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
            ${badge}
          </div>
        </div>
      `;
    })
    .join("");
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
  if (!pctEl || !fillEl || !gapEl) return;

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
  setText("targetDaysLeftLabel", `เหลือ ${daysLeft} วัน`);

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
  if (!wrap || !legend) return;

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

function renderBusinessOverview() {
  const today = getTodayISO();
  const monthStart = getMonthStartISO();

  renderTodaySalesCard();
  renderStaffCheckins();

  const mtdTx = getCurrentMonthTransactionsRaw();
  const mtdTotal = mtdTx.reduce((s, t) => s + t.amount, 0);
  const mtdMb = mtdTx.filter((t) => t.category === "MB").reduce((s, t) => s + t.amount, 0);
  const mtdPt = mtdTx.filter((t) => t.category === "PT").reduce((s, t) => s + t.amount, 0);
  const mbPct = mtdTotal > 0 ? (mtdMb / mtdTotal) * 100 : 0;
  const ptPct = mtdTotal > 0 ? (mtdPt / mtdTotal) * 100 : 0;

  setText("bizMtdDateBadge", `${monthStart.slice(5)} → ${today.slice(5)}`);
  setText("bizMtdTotal", fmtTHB(mtdTotal));
  setText("bizMtdTotalUnits", `${fmtNum(mtdTx.length)} รายการ`);

  renderBusinessPieChart(mtdPt, ptPct, mtdMb, mbPct);
  renderTargetPlanner(mtdTotal, mtdMb, mtdPt);

  const newTx = mtdTx.filter((t) => t.customerType === "New");
  const renewTx = mtdTx.filter((t) => t.customerType === "Renew");
  const otherTx = mtdTx.filter((t) => t.customerType !== "New" && t.customerType !== "Renew");
  const newRev = newTx.reduce((s, t) => s + t.amount, 0);
  const renewRev = renewTx.reduce((s, t) => s + t.amount, 0);
  const otherRev = otherTx.reduce((s, t) => s + t.amount, 0);

  setText("bizMtdNew", fmtTHB(newRev));
  setText("bizMtdNewUnits", `${fmtNum(newTx.length)} รายการ`);
  setText("bizMtdNewPct", `${(mtdTotal > 0 ? (newRev / mtdTotal) * 100 : 0).toFixed(1)}%`);

  setText("bizMtdRenew", fmtTHB(renewRev));
  setText("bizMtdRenewUnits", `${fmtNum(renewTx.length)} รายการ`);
  setText("bizMtdRenewPct", `${(mtdTotal > 0 ? (renewRev / mtdTotal) * 100 : 0).toFixed(1)}%`);

  setText("bizMtdOther", fmtTHB(otherRev));
  setText("bizMtdOtherUnits", `${fmtNum(otherTx.length)} รายการ`);
  setText("bizMtdOtherPct", `${(mtdTotal > 0 ? (otherRev / mtdTotal) * 100 : 0).toFixed(1)}%`);
  const otherBox = document.getElementById("bizMtdOtherBox");
  if (otherBox) otherBox.classList.toggle("hidden", otherTx.length === 0);
}

  Object.assign(G, { getCurrentMonthTransactionsRaw, renderTodaySalesCard, renderStaffCheckins, formatTargetInputVal, renderTargetPlanner, renderBusinessOverview });
})(window.GainApp = window.GainApp || {});
