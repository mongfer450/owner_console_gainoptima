(function (G) {
  "use strict";
  const { DEFAULT_STAFF_ROLES, STORAGE_KEY_TARGET } = G;
// Gain Optima Owner Console — Shared State & Data Store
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

function loadSavedTarget() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TARGET);
    if (raw) {
      const parsed = JSON.parse(raw);
      const amount = Number.isFinite(Number(parsed.amount)) && Number(parsed.amount) >= 0 ? Number(parsed.amount) : 1500000;
      const ptPct = Number.isFinite(Number(parsed.ptPct)) ? Math.min(100, Math.max(0, Number(parsed.ptPct))) : 70;
      const ptAmount = Number.isFinite(Number(parsed.ptAmount)) && Number(parsed.ptAmount) >= 0
        ? Number(parsed.ptAmount)
        : Math.round(amount * (ptPct / 100));
      const mbAmount = Number.isFinite(Number(parsed.mbAmount)) && Number(parsed.mbAmount) >= 0
        ? Number(parsed.mbAmount)
        : Math.max(0, amount - ptAmount);
      return { amount: mbAmount + ptAmount, ptPct, mbAmount, ptAmount };
    }
  } catch (_) {}
  return { amount: 1500000, ptPct: 70, mbAmount: 450000, ptAmount: 1050000 };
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
  staffSubTab: "staff_sec_leaderboard",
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
  },
  dirtyViews: new Set(["overview", "explorer", "packages", "staff", "report"])
};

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

function markAllViewsDirty() {
  ["overview", "explorer", "packages", "staff", "report"].forEach((v) => state.dirtyViews.add(v));
}

const dataStore = {
  transactions: [],
  staffCheckins: [],
  staffRoster: [],
  staffRoles: { ...DEFAULT_STAFF_ROLES },
  sheetMeta: { source: "Gain Optima — Revenue (DATA2)", syncedAt: "", totalRows: 0 },
  lastSyncEpoch: 0,
  lastSignature: "",
  // Pre-computed indexes rebuilt once per data load
  attendanceSystemStartDate: getTodayISO(),
  rosterByStaffMonth: new Map(), // key: `${staff}|${ym}` -> roster entries
  allowedStaff: new Set()
};

  Object.assign(G, { getTodayISO, getMonthStartISO, saveTargetState, markAllViewsDirty, state, dataStore });
})(window.GainApp = window.GainApp || {});
