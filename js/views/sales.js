(function (G) {
  "use strict";
  const { dataStore, getTodayISO, state, fmtNum, fmtTHB, formatDeltaHtml, formatThaiMonthLabel, formatThaiRange, setHtml, setText, shiftDateISO, shiftMonthISO } = G;
// Gain Optima Owner Console — View 2 & 3: Sales Analytics & Package Breakdown
function matchesNonDateFilters(tx) {
  const { category, customerType, timeBand } = state.query;
  if (category !== "ALL" && tx.category !== category) return false;
  if (customerType !== "ALL" && (tx.customerType || "อื่นๆ") !== customerType) return false;
  if (timeBand !== "ALL" && tx.timeBand !== timeBand) return false;
  return true;
}

function getFilteredTransactions() {
  const { startDate, endDate } = state.query;
  return dataStore.transactions.filter((tx) => {
    if (startDate && tx.date < startDate) return false;
    if (endDate && tx.date > endDate) return false;
    return matchesNonDateFilters(tx);
  });
}

function aggregatePackages(txList) {
  const map = new Map();
  const seenBills = new Set();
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
    const billKey = tx.billId ? `${tx.category}__${tx.billId}` : "";
    const isNewPkgUnit = !billKey || !seenBills.has(billKey);
    if (billKey) seenBills.add(billKey);

    if (isNewPkgUnit) row.qUnits += 1;
    row.qBaht += tx.amount;
    if (tx.customerType === "New") {
      if (isNewPkgUnit) row.newUnits += 1;
      row.newBaht += tx.amount;
    } else if (tx.customerType === "Renew") {
      if (isNewPkgUnit) row.renewUnits += 1;
      row.renewBaht += tx.amount;
    } else {
      if (isNewPkgUnit) row.otherUnits += 1;
    }
    if (row[tx.timeBand]) {
      if (isNewPkgUnit) row[tx.timeBand][0] += 1;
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

function aggregateByWeek(txList) {
  const map = new Map();
  txList.forEach((tx) => {
    const dt = new Date(tx.date + "T12:00:00");
    const dayOfWeek = dt.getDay();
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
  const s = new Date(startDate + "T12:00:00");
  const e = new Date(endDate + "T12:00:00");
  const spanDays = Math.max(1, Math.round((e - s) / 86400000) + 1);
  return {
    startDate: shiftDateISO(startDate, -spanDays),
    endDate: shiftDateISO(startDate, -1),
    label: `เทียบ ${spanDays} วันก่อนหน้า`
  };
}

function getPreviousTransactions(prevRange) {
  if (!prevRange) return [];
  return dataStore.transactions.filter((tx) => {
    if (tx.date < prevRange.startDate || tx.date > prevRange.endDate) return false;
    return matchesNonDateFilters(tx);
  });
}

function updatePeriodStepperUI() {
  const today = getTodayISO();
  const isAtLatest = !state.query.endDate || state.query.endDate >= today;
  const nextBtn = document.getElementById("nextPeriodBtn");
  if (nextBtn) nextBtn.disabled = isAtLatest;

  const mobileNextBtn = document.getElementById("mobileNextPeriodBtn");
  if (mobileNextBtn) mobileNextBtn.disabled = isAtLatest;

  setText("mobilePeriodRangeLabel", formatThaiRange(state.query.startDate, state.query.endDate));

  const tfMap = { day: "วัน", week: "สัปดาห์", month: "เดือน", year: "ปี", custom: "กำหนดเอง" };
  setText("mobilePeriodTfLabel", tfMap[state.timeframe] || "กำหนดเอง");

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

function stepActivePeriod(delta, onChanged) {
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
  const sEl = document.getElementById("startDateInput");
  const eEl = document.getElementById("endDateInput");
  if (sEl) sEl.value = start;
  if (eEl) eEl.value = end;
  if (onChanged) onChanged();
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
  const todayTx = dataStore.transactions.filter((t) => t.date === today);
  const todayBaht = todayTx.reduce((s, t) => s + t.amount, 0);

  const banner = document.getElementById("compareBanner");
  if (banner) {
    banner.classList.toggle("hidden", !state.compareEnabled || !prevRange);
    if (state.compareEnabled && prevRange) {
      setText("compareTfBadge", prevRange.label);
      setText(
        "comparePeriodText",
        `กำลังเปรียบเทียบ: ${formatThaiRange(state.query.startDate, state.query.endDate)} vs ${formatThaiRange(prevRange.startDate, prevRange.endDate)}`
      );
      const cStartEl = document.getElementById("compareStartInput");
      const cEndEl = document.getElementById("compareEndInput");
      if (cStartEl && cStartEl.value !== prevRange.startDate) cStartEl.value = prevRange.startDate;
      if (cEndEl && cEndEl.value !== prevRange.endDate) cEndEl.value = prevRange.endDate;
      const autoResetBtn = document.getElementById("compareAutoResetBtn");
      if (autoResetBtn) autoResetBtn.classList.toggle("hidden", !state.compareCustom);
      setHtml("compareSummaryRight", formatDeltaHtml(totalBaht, prevTotal));
    }
  }

  setText("kpiTotalRevenue", fmtTHB(totalBaht));
  setText("kpiUnitsPill", `${fmtNum(totalUnits)} หน่วย`);
  setText("kpiAvgTicket", `เฉลี่ย ${fmtTHB(avgTicket)} / หน่วย`);
  setText(
    "kpiDateBadge",
    state.query.startDate === state.query.endDate
      ? state.query.startDate
      : `${state.query.startDate || "..."} → ${state.query.endDate || today}`
  );

  setText("kpiPtRevenue", fmtTHB(ptBaht));
  setText("kpiPtUnits", `${fmtNum(ptTx.length)} หน่วย`);
  setText("kpiPtShare", `${ptShare.toFixed(1)}%`);

  setText("kpiMbRevenue", fmtTHB(mbBaht));
  setText("kpiMbUnits", `${fmtNum(mbTx.length)} หน่วย`);
  setText("kpiMbShare", `${mbShare.toFixed(1)}%`);

  const totalDeltaEl = document.getElementById("kpiTotalDelta");
  const ptDeltaEl = document.getElementById("kpiPtDelta");
  const mbDeltaEl = document.getElementById("kpiMbDelta");
  [totalDeltaEl, ptDeltaEl, mbDeltaEl].forEach((el) => {
    if (el) el.classList.toggle("hidden", !state.compareEnabled);
  });
  if (state.compareEnabled) {
    setHtml("kpiTotalDelta", formatDeltaHtml(totalBaht, prevTotal));
    setHtml("kpiPtDelta", formatDeltaHtml(ptBaht, prevPt));
    setHtml("kpiMbDelta", formatDeltaHtml(mbBaht, prevMb));
  }

  setText("kpiCheckinsBadge", today);
  setText("kpiCheckinsVal", fmtTHB(todayBaht));
  setText("kpiCheckinsSub", `${fmtNum(todayTx.length)} รายการ`);
  setText("kpiPtUsedSub", `จากทั้งหมด ${fmtNum(dataStore.sheetMeta.totalRows)} รายการใน Sheet`);

  setText("querySummaryText", `พบ ${pkgs.length} แพ็กเกจ (${fmtNum(totalUnits)} รายการ) จาก Google Sheet`);
  setText("querySummaryTotals", `${fmtNum(totalUnits)} หน่วย · ${fmtTHB(totalBaht)}`);

  const newTx = txList.filter((t) => t.customerType === "New");
  const renewTx = txList.filter((t) => t.customerType === "Renew");
  const otherTx = txList.filter((t) => t.customerType !== "New" && t.customerType !== "Renew");
  const newRev = newTx.reduce((s, t) => s + t.amount, 0);
  const renewRev = renewTx.reduce((s, t) => s + t.amount, 0);
  const otherRev = otherTx.reduce((s, t) => s + t.amount, 0);

  const prevNewRev = prevTxList.filter((t) => t.customerType === "New").reduce((s, t) => s + t.amount, 0);
  const prevRenewRev = prevTxList.filter((t) => t.customerType === "Renew").reduce((s, t) => s + t.amount, 0);
  const prevOtherRev = prevTxList.filter((t) => t.customerType !== "New" && t.customerType !== "Renew").reduce((s, t) => s + t.amount, 0);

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

function renderLineChart(txList, prevTxList) {
  const wrap = document.getElementById("lineChartWrap");
  const meta = document.getElementById("chartHoverMeta");
  const titleEl = document.getElementById("trendChartTitle");
  if (!wrap || !meta || !titleEl) return;

  const rangeText =
    state.query.startDate === state.query.endDate
      ? state.query.startDate
      : `${state.query.startDate || "..."} → ${state.query.endDate || getTodayISO()}`;
  setText("chartActiveRangeBadge", rangeText);

  const prevRange = getPreviousPeriodRange();
  const currThaiRange = formatThaiRange(state.query.startDate, state.query.endDate);
  const prevThaiRange = prevRange ? formatThaiRange(prevRange.startDate, prevRange.endDate) : "—";
  setText("chartCurrentLegendText", `ช่วงที่ดู (${currThaiRange})`);
  setText("chartCompareLegendText", `เทียบกับ (${prevThaiRange})`);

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

  const barW = Math.max(6, Math.min(18, (plotW / Math.max(points.length, 1)) * 0.45));
  const barsSvg = activeCoords
    .map((c) => {
      const bh = Math.max(0, h - padB - c.y);
      return `<rect x="${(c.x - barW / 2).toFixed(1)}" y="${c.y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="var(--gold)" opacity="0.16" />`;
    })
    .join("");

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
  if (!wrap || !legend) return;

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
  setText("overviewTableSubtitle", `แสดง ${pkgs.length} แพ็กเกจตามช่วงที่เลือก`);

  const rowHtml = (r) => {
    const share = totalBaht > 0 ? (r.qBaht / totalBaht) * 100 : 0;
    const nrCell =
      [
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

  const pkgTbody = document.getElementById("packagesTableBody");
  if (pkgTbody) {
    const emptyRow = `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:24px">ไม่พบข้อมูลแพ็กเกจที่ตรงกับเงื่อนไข</td></tr>`;
    pkgTbody.innerHTML = pkgs.length ? pkgs.map(rowHtml).join("") : emptyRow;
  }

  const expTbody = document.getElementById("explorerTableBody");
  if (expTbody) {
    const cellBand = (arr) => (arr[0] > 0 ? `${fmtNum(arr[0])} / ${fmtTHB(arr[1])}` : `<span style="color:var(--text-muted)">—</span>`);
    expTbody.innerHTML = pkgs.length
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
}

function renderPackageHistogram(pkgs) {
  const wrap = document.getElementById("pkgHistogramWrap");
  const meta = document.getElementById("pkgHistHoverMeta");
  if (!wrap || !meta) return;

  const rangeText =
    state.query.startDate === state.query.endDate
      ? state.query.startDate
      : `${state.query.startDate || "..."} → ${state.query.endDate || getTodayISO()}`;
  setText("pkgHistRangeBadge", rangeText);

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

  const listEl = document.getElementById("pkgSummaryList");
  if (listEl) {
    const totalBahtAll = pkgs.reduce((s, r) => s + r.qBaht, 0);
    const totalUnitsAll = pkgs.reduce((s, r) => s + r.qUnits, 0);
    setText("pkgSummarySubtitle", `แบ่งตามหมวด MB · PT · ทั้งหมด ${pkgs.length} แพ็กเกจ`);
    setText("pkgSummaryTotalBadge", metric === "units" ? `${fmtNum(totalUnitsAll)} หน่วย` : fmtTHB(totalBahtAll));

    const sortByMetric = (a, b) => (metric === "units" ? b.qUnits - a.qUnits : b.qBaht - a.qBaht);
    const mbPkgs = pkgs.filter((r) => r.category === "MB").sort(sortByMetric);
    const ptPkgs = pkgs.filter((r) => r.category === "PT").sort(sortByMetric);

    const renderGroup = (title, items, isPt) => {
      if (!items.length) return "";
      const grpBaht = items.reduce((s, r) => s + r.qBaht, 0);
      const grpUnits = items.reduce((s, r) => s + r.qUnits, 0);
      const grpPct = totalVal > 0 ? ((metric === "units" ? grpUnits : grpBaht) / totalVal) * 100 : 0;
      const grpValText = metric === "units"
        ? `${fmtNum(grpUnits)} หน่วย (${grpPct.toFixed(1)}%)`
        : `${fmtTHB(grpBaht)} (${grpPct.toFixed(1)}%)`;

      return `
        <div class="pkg-summary-group">
          <div class="pkg-group-header ${isPt ? "pt" : ""}">
            <span>${title} (${items.length} แพ็กเกจ)</span>
            <span class="tabular">${grpValText}</span>
          </div>
          ${items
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
                      <span class="badge ${isPt ? "badge-gold" : "badge-neutral"}">${r.category}</span>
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
            .join("")}
        </div>
      `;
    };

    listEl.innerHTML = renderGroup("MB — Membership & Pass", mbPkgs, false) + renderGroup("PT — Personal Training", ptPkgs, true);
  }
}

  Object.assign(G, { getFilteredTransactions, aggregatePackages, getPreviousPeriodRange, getPreviousTransactions, updatePeriodStepperUI, stepActivePeriod, renderKPIs, renderLineChart, renderDonutChart, renderTables, renderPackageHistogram });
})(window.GainApp = window.GainApp || {});
