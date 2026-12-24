(function (G) {
  "use strict";
  const { SHIFT_INFO, getStaffRole, normalizeStaffName, dataStore, getTodayISO, state, fmtNum, fmtTHB, formatDeltaHtml, formatThaiDateShort, formatThaiMonthLabel, renderNrTag, setHtml, setText, shiftMonthISO } = G;
// Gain Optima Owner Console — View 4: Staff Performance, Leaderboard & Attendance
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
  const systemStart = dataStore.attendanceSystemStartDate;

  const absentDates = [];
  const rosterEntries = dataStore.rosterByStaffMonth.get(`${profile.name}|${ym}`) || [];
  for (let i = 0; i < rosterEntries.length; i++) {
    const r = rosterEntries[i];
    if (r.date < systemStart || r.date > today) continue;
    if (dayMap && dayMap.has(r.date)) continue;
    if (r.date === today) {
      const shiftMeta = SHIFT_INFO[r.shiftCode];
      const endMin = shiftMeta ? shiftMeta.endMin : 22 * 60;
      if (nowMins < endMin) continue;
    }
    absentDates.push({
      date: r.date,
      shiftCode: r.shiftCode,
      shiftLabel: SHIFT_INFO[r.shiftCode]?.label || r.shiftCode
    });
  }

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

  const allowedStaff = dataStore.allowedStaff;
  allowedStaff.forEach((name) => ensure(name));

  dataStore.transactions.forEach((tx) => {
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

  dataStore.staffCheckins.forEach((c) => {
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

function openStaffSplitModal() {
  const profiles = buildStaffProfiles();
  const sel = profiles.find((p) => p.name === state.selectedStaff) || profiles[0];
  if (!sel) return;

  const thisYm = state.staffSelectedMonth || getTodayISO().slice(0, 7);
  const rows = sel.salesList.filter((tx) => tx.date.slice(0, 7) === thisYm).slice().reverse();
  const total = rows.reduce((s, r) => s + r.amount, 0);

  setText("todayModalTitle", `รายการขาย ${formatThaiMonthLabel(thisYm)} · ${sel.name}`);
  setText("todayModalSubtitle", `${formatThaiMonthLabel(thisYm)} · ${rows.length} รายการ · รวม ${fmtTHB(total)}`);

  const body = document.getElementById("todayModalBody");
  if (!body) return;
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

  document.getElementById("todaySalesModal")?.classList.remove("hidden");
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

  setText("todayModalTitle", `รายการเข้างาน ${formatThaiMonthLabel(targetYm)} · ${sel.name}`);
  setText(
    "todayModalSubtitle",
    `${formatThaiMonthLabel(targetYm)} · เข้างาน ${stats.present} วัน · สาย ${stats.late} · ขาด ${stats.absent}`
  );

  const body = document.getElementById("todayModalBody");
  if (!body) return;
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

  document.getElementById("todaySalesModal")?.classList.remove("hidden");
}

function closeTodaySalesModal() {
  document.getElementById("todaySalesModal")?.classList.add("hidden");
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

function switchStaffSubTab(secId, onTrainerTabOpen = null) {
  state.staffSubTab = secId;
  document.querySelectorAll("#view-staff .rep-section").forEach((s) => s.classList.toggle("active", s.id === secId));
  document.querySelectorAll("#staffSubTabs .rep-tab-btn").forEach((b) => {
    const isAct = b.dataset.staffSec === secId;
    b.classList.toggle("active", isAct);
    if (isAct) b.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  });
  if (secId === "rep_sec6" && onTrainerTabOpen) {
    onTrainerTabOpen();
  }
}

function renderStaffTab() {
  const profiles = buildStaffProfiles();
  const currentYm = getTodayISO().slice(0, 7);
  const thisYm = state.staffSelectedMonth || currentYm;
  const lastYm = shiftMonthISO(`${thisYm}-01`, -1).slice(0, 7);

  setText("staffActiveMonthLabel", formatThaiMonthLabel(thisYm));
  const nextMonthBtn = document.getElementById("staffNextMonthBtn");
  if (nextMonthBtn) nextMonthBtn.disabled = thisYm >= currentYm;

  if (!profiles.length) return;

  if (!state.selectedStaff || !profiles.some((p) => p.name === state.selectedStaff)) {
    state.selectedStaff = profiles[0]?.name || "";
  }

  const mobileSelect = document.getElementById("mobileStaffSelect");
  if (mobileSelect) {
    mobileSelect.innerHTML = profiles
      .map((p) => `<option value="${p.name}" ${p.name === state.selectedStaff ? "selected" : ""}>${p.name}</option>`)
      .join("");
  }

  // 1. Leaderboard (PT Sales Ranking for selected month)
  setText("staffLeaderboardMonthBadge", formatThaiMonthLabel(thisYm));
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
  }

  // 2. Selected Staff KPIs
  const sel = profiles.find((p) => p.name === state.selectedStaff) || profiles[0];
  setText("staffThisMonthBadge", formatThaiMonthLabel(thisYm));
  setText("staffLastMonthBadge", formatThaiMonthLabel(lastYm));
  setText("staffThisMonthRev", fmtTHB(sel.salesThisMonth));
  setText("staffThisMonthUnits", `${fmtNum(sel.unitsThisMonth)} รายการ`);
  setHtml("staffMoMDelta", formatDeltaHtml(sel.salesThisMonth, sel.salesLastMonth));

  setText("staffLastMonthRev", fmtTHB(sel.salesLastMonth));
  setText("staffLastMonthUnits", `${fmtNum(sel.unitsLastMonth)} รายการ`);

  setText("staffAllTimeRev", fmtTHB(sel.salesAll));
  setText("staffAllTimeUnits", `${fmtNum(sel.unitsAll)} รายการ`);
  setText("staffAllTimeSplit", `PT ${sel.ptUnits} · MB ${sel.mbUnits}`);

  const allMbPct = sel.salesAll > 0 ? (sel.mbRevAll / sel.salesAll) * 100 : 0;
  const allPtPct = sel.salesAll > 0 ? (sel.ptRevAll / sel.salesAll) * 100 : 0;
  setText("staffAllTimeMbRev", fmtTHB(sel.mbRevAll));
  setText("staffAllTimeMbUnits", `${fmtNum(sel.mbUnits)} รายการ`);
  setText("staffAllTimeMbPct", `${allMbPct.toFixed(1)}%`);
  setText("staffAllTimePtRev", fmtTHB(sel.ptRevAll));
  setText("staffAllTimePtUnits", `${fmtNum(sel.ptUnits)} รายการ`);
  setText("staffAllTimePtPct", `${allPtPct.toFixed(1)}%`);

  const thisMonthSalesList = sel.salesList.filter((tx) => tx.date.slice(0, 7) === thisYm);
  const mbMonthList = thisMonthSalesList.filter((tx) => tx.category === "MB");
  const ptMonthList = thisMonthSalesList.filter((tx) => tx.category === "PT");
  const mbMonthRev = mbMonthList.reduce((s, t) => s + t.amount, 0);
  const ptMonthRev = ptMonthList.reduce((s, t) => s + t.amount, 0);
  const totMonthRev = mbMonthRev + ptMonthRev;

  setText("staffSplitMonthBadge", formatThaiMonthLabel(thisYm));
  setText("staffMbMonthRev", fmtTHB(mbMonthRev));
  setText("staffMbMonthUnits", `${fmtNum(mbMonthList.length)} รายการ`);
  setText("staffMbMonthPct", `${(totMonthRev > 0 ? (mbMonthRev / totMonthRev) * 100 : 0).toFixed(1)}%`);
  setText("staffPtMonthRev", fmtTHB(ptMonthRev));
  setText("staffPtMonthUnits", `${fmtNum(ptMonthList.length)} รายการ`);
  setText("staffPtMonthPct", `${(totMonthRev > 0 ? (ptMonthRev / totMonthRev) * 100 : 0).toFixed(1)}%`);

  const attendYm = state.staffAttendMonth || thisYm;
  const attendPrevYm = shiftMonthISO(`${attendYm}-01`, -1).slice(0, 7);
  const attendStats = getStaffMonthAttendance(sel, attendYm);
  const attendPrevStats = getStaffMonthAttendance(sel, attendPrevYm);

  setText("staffAttendMonthBadge", formatThaiMonthLabel(attendYm));
  const attendNextBtn = document.getElementById("attendNextMonthBtn");
  if (attendNextBtn) attendNextBtn.disabled = attendYm >= currentYm;

  setText("staffAttendCurrLabel", `เดือนนี้ (${formatThaiMonthLabel(attendYm)})`);
  setText("staffAttendPresentPill", `เข้างาน ${attendStats.present}`);
  setText("staffAttendLatePill", `สาย ${attendStats.late}`);
  setText("staffAttendAbsentPill", `ขาด ${attendStats.absent}`);

  setText("staffAttendPrevLabel", `เดือนก่อน (${formatThaiMonthLabel(attendPrevYm)})`);
  setText("staffAttendPrevAvgTime", `${attendPrevStats.present} วัน`);
  setText("staffAttendPrevPresentPill", `เข้างาน ${attendPrevStats.present}`);
  setText("staffAttendPrevLatePill", `สาย ${attendPrevStats.late}`);
  setText("staffAttendPrevAbsentPill", `ขาด ${attendPrevStats.absent}`);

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
    setText("staffAttendAvgTime", `เฉลี่ย ${avgH}:${avgM} น.`);
  } else {
    setText("staffAttendAvgTime", "0 วัน");
  }

  // 3. Monthly Attendance Bars + Daily Log
  setText("staffAttendTitle", `การเข้างานในแต่ละเดือน · ${sel.name}`);
  const months = Array.from(sel.checkinsByMonth.keys()).sort((a, b) => b.localeCompare(a));

  const barsWrap = document.getElementById("staffMonthlyBars");
  if (barsWrap) {
    if (!months.length) {
      barsWrap.innerHTML = `<div style="padding:18px;text-align:center;color:var(--text-muted)">ไม่พบประวัติเช็คอินของ ${sel.name}</div>`;
      setHtml("staffMonthlyCheckinLog", "");
      setText("staffLogCountBadge", "0 วัน");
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

      const logStats = getStaffMonthAttendance(sel, state.staffAttendMonth);
      const logItems = [
        ...logStats.entries.map((e) => ({ ...e, kind: e.status })),
        ...logStats.absentDates.map((d) => ({ date: d.date, time: "—", timeOut: "", shift: d.shiftLabel, kind: "absent" }))
      ].sort((a, b) => b.date.localeCompare(a.date));

      setText("staffLogMonthLabel", `ประวัติเข้างาน · ${formatThaiMonthLabel(state.staffAttendMonth)}`);
      setText("staffLogCountBadge", `เข้า ${logStats.present} · สาย ${logStats.late} · ขาด ${logStats.absent}`);
      setHtml(
        "staffMonthlyCheckinLog",
        logItems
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
          .join("")
      );
    }
  }

  // 4. Sales History Table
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
  setText("staffSalesTitle", `รายการขาย & ลูกค้า · ${sel.name}`);
  setText("staffSalesSubtitle", `แสดง ${filteredSales.length} รายการ · รวม ${fmtTHB(salesPeriodTotal)}`);

  const salesBody = document.getElementById("staffSalesTableBody");
  if (salesBody) {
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
  }

  // 5. All Staff Summary Comparison Table
  const summaryBody = document.getElementById("allStaffSummaryBody");
  if (summaryBody) {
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
  }
}

function bindStaffDelegatedEvents(onTrainerTabOpen) {
  const lbList = document.getElementById("staffLeaderboardList");
  if (lbList) {
    lbList.addEventListener("click", (e) => {
      const btn = e.target.closest(".lb-row[data-staff]");
      if (!btn) return;
      state.selectedStaff = btn.dataset.staff;
      switchStaffSubTab("staff_sec_overview", onTrainerTabOpen);
      renderStaffTab();
    });
  }

  const summaryBody = document.getElementById("allStaffSummaryBody");
  if (summaryBody) {
    summaryBody.addEventListener("click", (e) => {
      const tr = e.target.closest("tr[data-staff]");
      if (!tr) return;
      state.selectedStaff = tr.dataset.staff;
      switchStaffSubTab("staff_sec_overview", onTrainerTabOpen);
      renderStaffTab();
    });
  }

  const barsWrap = document.getElementById("staffMonthlyBars");
  if (barsWrap) {
    barsWrap.addEventListener("click", (e) => {
      const row = e.target.closest(".month-attend-row[data-ym]");
      if (!row) return;
      state.staffAttendMonth = row.dataset.ym;
      renderStaffTab();
    });
  }
}

  Object.assign(G, { openStaffSplitModal, openStaffAttendModal, closeTodaySalesModal, stepStaffAttendMonth, stepStaffMonth, switchStaffSubTab, renderStaffTab, bindStaffDelegatedEvents });
})(window.GainApp = window.GainApp || {});
