(function (G) {
  "use strict";
  const { AUTO_REFRESH_MS, I18N, VIEW_META, VISIBILITY_REFRESH_MS, loadAllData, dataStore, getMonthStartISO, getTodayISO, markAllViewsDirty, saveTargetState, state, shiftDateISO, formatTargetInputVal, getCurrentMonthTransactionsRaw, renderBusinessOverview, renderStaffCheckins, renderTargetPlanner, renderTodaySalesCard, initReportDelegation, loadReportData, loadTrainerLogOnly, rerenderReport, aggregatePackages, getFilteredTransactions, getPreviousPeriodRange, getPreviousTransactions, renderDonutChart, renderKPIs, renderLineChart, renderPackageHistogram, renderTables, stepActivePeriod, updatePeriodStepperUI, bindStaffDelegatedEvents, closeTodaySalesModal, openStaffAttendModal, openStaffSplitModal, renderStaffTab, stepStaffAttendMonth, stepStaffMonth, switchStaffSubTab } = G;
// Gain Optima Owner Console — Main Entry Point & Event Orchestration
function renderView(view) {
  if (view === "overview") {
    renderBusinessOverview();
  } else if (view === "explorer" || view === "packages") {
    updatePeriodStepperUI();
    const txList = getFilteredTransactions();
    const prevRange = getPreviousPeriodRange();
    const prevTxList = getPreviousTransactions(prevRange);
    const pkgs = aggregatePackages(txList);
    renderKPIs(txList, prevTxList, prevRange, pkgs);
    if (view === "explorer") {
      renderLineChart(txList, prevTxList);
      renderDonutChart(pkgs);
    } else {
      renderPackageHistogram(pkgs);
    }
    renderTables(pkgs);
    // explorer & packages share KPI/table nodes, mark both clean
    state.dirtyViews.delete("explorer");
    state.dirtyViews.delete("packages");
  } else if (view === "staff") {
    renderStaffTab();
    if (state.staffSubTab === "rep_sec6") {
      loadTrainerLogOnly(false);
    }
  } else if (view === "report") {
    loadReportData(false);
    rerenderReport();
  }
  state.dirtyViews.delete(view);
}

function renderAll() {
  markAllViewsDirty();
  renderView(state.view);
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

  const sEl = document.getElementById("startDateInput");
  const eEl = document.getElementById("endDateInput");
  if (sEl) sEl.value = state.query.startDate;
  if (eEl) eEl.value = state.query.endDate;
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

  const catEl = document.getElementById("categoryFilter");
  if (catEl) catEl.value = state.query.category;
  const ctEl = document.getElementById("customerTypeFilter");
  if (ctEl) ctEl.value = state.query.customerType;

  renderAll();
}

function closeMobileSidebar() {
  document.getElementById("sidebar")?.classList.remove("open");
  document.getElementById("sidebarBackdrop")?.classList.remove("open");
}

function switchView(view) {
  state.view = view;
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${view}`));
  document.querySelectorAll(".nav-item, .mobile-nav-item").forEach((n) => n.classList.toggle("active", n.dataset.view === view));

  const showQuery = view === "explorer" || view === "packages";
  document.getElementById("globalQueryBar")?.classList.toggle("hidden", !showQuery);

  const pageTitle = document.getElementById("pageTitle");
  const pageSubtitle = document.getElementById("pageSubtitle");
  if (pageTitle) pageTitle.textContent = VIEW_META[view]?.title || "Owner Console";
  if (pageSubtitle) pageSubtitle.textContent = VIEW_META[view]?.sub || "";

  if (state.dirtyViews.has(view) || view === "report" || (view === "staff" && state.staffSubTab === "rep_sec6")) {
    renderView(view);
  }

  closeMobileSidebar();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function initEvents() {
  document.querySelectorAll(".nav-item, .mobile-nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.getElementById("goToExplorerBtn")?.addEventListener("click", () => switchView("explorer"));

  document.getElementById("mobileMenuBtn")?.addEventListener("click", () => {
    const isOpen = document.getElementById("sidebar")?.classList.toggle("open");
    document.getElementById("sidebarBackdrop")?.classList.toggle("open", Boolean(isOpen));
  });

  document.getElementById("openStaffSplitModalBtn")?.addEventListener("click", openStaffSplitModal);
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

  document.getElementById("refreshLiveBtn")?.addEventListener("click", () => {
    loadAllData(true, renderAll);
    if (state.view === "report") loadReportData(true);
    else if (state.view === "staff" && state.staffSubTab === "rep_sec6") loadTrainerLogOnly(true);
  });
  document.getElementById("closeTodaySalesModalBtn")?.addEventListener("click", closeTodaySalesModal);
  const todayModalEl = document.getElementById("todaySalesModal");
  if (todayModalEl) {
    todayModalEl.addEventListener("click", (e) => {
      if (e.target === todayModalEl) closeTodaySalesModal();
    });
  }

  document.getElementById("sidebarBackdrop")?.addEventListener("click", closeMobileSidebar);

  document.getElementById("mobilePrevPeriodBtn")?.addEventListener("click", () => stepActivePeriod(-1, renderAll));
  document.getElementById("mobileNextPeriodBtn")?.addEventListener("click", () => stepActivePeriod(1, renderAll));

  const queryBarEl = document.getElementById("globalQueryBar");
  const mobileFilterToggleBtn = document.getElementById("mobileFilterToggleBtn");
  const mobilePeriodDisplayBtn = document.getElementById("mobilePeriodDisplayBtn");
  const toggleMobileFilters = () => {
    if (!queryBarEl) return;
    const isOpen = queryBarEl.classList.toggle("filters-open");
    if (mobileFilterToggleBtn) mobileFilterToggleBtn.setAttribute("aria-expanded", String(isOpen));
    if (mobilePeriodDisplayBtn) mobilePeriodDisplayBtn.setAttribute("aria-expanded", String(isOpen));
  };
  mobileFilterToggleBtn?.addEventListener("click", toggleMobileFilters);
  mobilePeriodDisplayBtn?.addEventListener("click", toggleMobileFilters);

  document.getElementById("themeToggleBtn")?.addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", state.theme);
    const lbl = document.getElementById("themeLabel");
    if (lbl) lbl.textContent = state.theme === "dark" ? "Black · Gold" : "White · Gold";
    renderAll();
    rerenderReport();
  });

  document.getElementById("privacyToggleBtn")?.addEventListener("click", () => {
    state.privacy = !state.privacy;
    document.getElementById("eyeOpenIcon")?.classList.toggle("hidden", state.privacy);
    document.getElementById("eyeClosedIcon")?.classList.toggle("hidden", !state.privacy);
    renderAll();
    rerenderReport();
  });

  document.getElementById("langToggleBtn")?.addEventListener("click", () => {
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

  // Staff sub-tabs delegation
  document.getElementById("staffSubTabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-staff-sec]");
    if (!btn) return;
    switchStaffSubTab(btn.dataset.staffSec, () => loadTrainerLogOnly(false));
  });

  document.querySelectorAll("#staffSalesFilterPills .pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.staffSalesPeriod = btn.dataset.period;
      document.querySelectorAll("#staffSalesFilterPills .pill-btn").forEach((b) => b.classList.toggle("active", b === btn));
      renderStaffTab();
    });
  });

  document.getElementById("mobileStaffSelect")?.addEventListener("change", (e) => {
    state.selectedStaff = e.target.value;
    renderStaffTab();
  });

  document.getElementById("staffPrevMonthBtn")?.addEventListener("click", () => stepStaffMonth(-1));
  document.getElementById("staffNextMonthBtn")?.addEventListener("click", () => stepStaffMonth(1));

  document.getElementById("attendPrevMonthBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    stepStaffAttendMonth(-1);
  });
  document.getElementById("attendNextMonthBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    stepStaffAttendMonth(1);
  });

  bindStaffDelegatedEvents(() => loadTrainerLogOnly(false));
  initReportDelegation();

  document.getElementById("prevPeriodBtn")?.addEventListener("click", () => stepActivePeriod(-1, renderAll));
  document.getElementById("nextPeriodBtn")?.addEventListener("click", () => stepActivePeriod(1, renderAll));

  const cStartEl = document.getElementById("compareStartInput");
  const cEndEl = document.getElementById("compareEndInput");
  const today = getTodayISO();
  if (cStartEl && cEndEl) {
    cStartEl.max = today;
    cEndEl.max = today;

    const onCompareRangeChange = (changed) => {
      let s = cStartEl.value;
      let e = cEndEl.value;
      if (s && s > today) s = today;
      if (e && e > today) e = today;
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
  }

  document.getElementById("compareAutoResetBtn")?.addEventListener("click", () => {
    state.compareCustom = false;
    state.compareStartDate = "";
    state.compareEndDate = "";
    renderAll();
  });

  document.querySelectorAll(".chip[data-preset]").forEach((chip) => {
    chip.addEventListener("click", () => applyPreset(chip.dataset.preset));
  });

  // Target Edit Mode & Calculator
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
    if (targetSlider) targetSlider.value = Math.min(3000000, Math.max(500000, state.targetAmount));
    if (ptPctInput) ptPctInput.value = state.targetPtPct;
    if (mbPctInput) mbPctInput.value = 100 - state.targetPtPct;
    if (ptSlider) ptSlider.value = state.targetPtPct;
    if (mbSlider) mbSlider.value = 100 - state.targetPtPct;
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
  targetSlider?.addEventListener("input", (e) => setTotalTarget(e.target.value));

  const setPtSplit = (val) => {
    const clamped = Math.min(100, Math.max(0, Math.round(Number(val) || 0)));
    state.targetPtPct = clamped;
    state.targetPtAmount = Math.round(state.targetAmount * (clamped / 100));
    state.targetMbAmount = Math.max(0, state.targetAmount - state.targetPtAmount);
    syncTargetUI();
  };

  ptSlider?.addEventListener("input", (e) => setPtSplit(e.target.value));
  ptPctInput?.addEventListener("input", (e) => setPtSplit(e.target.value));
  mbSlider?.addEventListener("input", (e) => setPtSplit(100 - (Number(e.target.value) || 0)));
  mbPctInput?.addEventListener("input", (e) => setPtSplit(100 - (Number(e.target.value) || 0)));

  // Today Sales date stepper
  const salesDateEl = document.getElementById("todaySalesDateInput");
  if (salesDateEl) {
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
    document.getElementById("salesPrevDayBtn")?.addEventListener("click", () => setSalesDate(shiftDateISO(state.salesDate, -1)));
    document.getElementById("salesNextDayBtn")?.addEventListener("click", () => setSalesDate(shiftDateISO(state.salesDate, 1)));
  }

  // Staff Check-in date stepper
  const checkinDateEl = document.getElementById("staffCheckinDateInput");
  if (checkinDateEl) {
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
    document.getElementById("checkinPrevDayBtn")?.addEventListener("click", () => setCheckinDate(shiftDateISO(state.checkinDate, -1)));
    document.getElementById("checkinNextDayBtn")?.addEventListener("click", () => setCheckinDate(shiftDateISO(state.checkinDate, 1)));
  }

  const startEl = document.getElementById("startDateInput");
  const endEl = document.getElementById("endDateInput");
  if (startEl && endEl) {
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
  }

  document.getElementById("resetQueryBtn")?.addEventListener("click", () => {
    state.query.category = "ALL";
    state.query.customerType = "ALL";
    state.query.timeBand = "ALL";
    state.query.preset = "all";
    const catEl = document.getElementById("categoryFilter");
    if (catEl) catEl.value = "ALL";
    const ctEl = document.getElementById("customerTypeFilter");
    if (ctEl) ctEl.value = "ALL";
    const tbEl = document.getElementById("timeBandFilter");
    if (tbEl) tbEl.value = "ALL";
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

initEvents();
loadAllData(false, renderAll);

setInterval(() => {
  if (!document.hidden) loadAllData(false, renderAll);
}, AUTO_REFRESH_MS);

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Date.now() - dataStore.lastSyncEpoch > VISIBILITY_REFRESH_MS) {
    loadAllData(false, renderAll);
  }
});
})(window.GainApp = window.GainApp || {});
