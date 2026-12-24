(function (G) {
  "use strict";
// Gain Optima Owner Console — Configuration & Constants

const STORAGE_KEY_TARGET = "gainOptima_monthlyTarget_v1";
const STORAGE_KEY_MAIN_CACHE = "gainOptima_mainCache_v1";
const STORAGE_KEY_TRAINER_CACHE = "gainOptima_trainerCache_v2";
const STORAGE_KEY_GYMMO_CACHE = "gainOptima_gymmoCache_v2";

const AUTO_REFRESH_MS = 180_000; // 3 minutes
const VISIBILITY_REFRESH_MS = 60_000; // 1 minute

const LIVE_SHEETS = {
  revenueCsvUrl: "https://docs.google.com/spreadsheets/d/11JY-u1njafkk_zIQSX4N-FQIRvvXGoTwR9MWkNkT3s4/gviz/tq?tqx=out:csv&gid=755413768",
  employeesCsvUrl: "https://docs.google.com/spreadsheets/d/1E7OUu310X3tBXx9g5vNwocL3DCQdcAj3cDTfQp2NB_k/gviz/tq?tqx=out:csv&gid=0",
  attendanceLogCsvUrl: "https://docs.google.com/spreadsheets/d/1E7OUu310X3tBXx9g5vNwocL3DCQdcAj3cDTfQp2NB_k/gviz/tq?tqx=out:csv&gid=1003050741",
  rosterDailyCsvUrl: "https://docs.google.com/spreadsheets/d/1E7OUu310X3tBXx9g5vNwocL3DCQdcAj3cDTfQp2NB_k/gviz/tq?tqx=out:csv&gid=1445447535"
};

const GYMMO_SHEET_ID = "1FMDEqSIhzoPaN4vxvNkY9Y8Jh-L07mTf4RqV8k8xCjI";
const GYMMO_SHEETS = {
  trainerEditUrl: `https://docs.google.com/spreadsheets/d/${GYMMO_SHEET_ID}/edit#gid=961216495`,
  membersCsvUrl: `https://docs.google.com/spreadsheets/d/${GYMMO_SHEET_ID}/gviz/tq?tqx=out:csv&gid=0`,
  financeCsvUrl: `https://docs.google.com/spreadsheets/d/${GYMMO_SHEET_ID}/gviz/tq?tqx=out:csv&gid=1362412219`,
  checkinsCsvUrl: `https://docs.google.com/spreadsheets/d/${GYMMO_SHEET_ID}/gviz/tq?tqx=out:csv&gid=351952363`,
  trainerLogCsvUrl: `https://docs.google.com/spreadsheets/d/${GYMMO_SHEET_ID}/gviz/tq?tqx=out:csv&gid=961216495`
};

const DEFAULT_STAFF_ROLES = {
  ปาลิ: "admin",
  เมล: "pt",
  คอปเตอร์: "pt",
  ดีม: "pt",
  ปราย: "pt",
  แก้ม: "pt",
  ตั้ว: "pt",
  โอ้ต: "pt"
};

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
  "supakorn yampaka": "คอปเตอร์",
  "porramet kongjinda": "เมล",
  "siraphop ritthiraksa": "ดีม",
  "suwitcha chantarasongkram": "ปราย",
  "jittima sirikarn": "แก้ม",
  "kritsada laonakham": "ตั้ว",
  "theerath setthawacharawanich": "โอ้ต",
  copter: "คอปเตอร์"
};

const SHIFT_INFO = {
  M1: { label: "เช้า (06:00-15:00)", endMin: 15 * 60 },
  M2: { label: "สาย (10:00-19:00)", endMin: 19 * 60 },
  L1: { label: "กลางวัน (11:00-20:00)", endMin: 20 * 60 },
  N1: { label: "ดึก (13:00-22:00)", endMin: 22 * 60 }
};

const NON_STAFF_NAMES = new Set(["Gain Optima", "ไม่ระบุ", "Credit card", ""]);

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
];

const MONTH_TH = {
  "01": "ม.ค.", "02": "ก.พ.", "03": "มี.ค.", "04": "เม.ย.",
  "05": "พ.ค.", "06": "มิ.ย.", "07": "ก.ค.", "08": "ส.ค.",
  "09": "ก.ย.", "10": "ต.ค.", "11": "พ.ย.", "12": "ธ.ค."
};

const AGE_GROUPS = [
  "ต่ำกว่า 20 ปี",
  "20 - 29 ปี",
  "30 - 39 ปี",
  "40 - 49 ปี",
  "50 - 59 ปี",
  "60 ปีขึ้นไป",
  "ไม่ระบุ / ข้อมูลไม่สมบูรณ์"
];

const SLOT_LABELS = [
  "เช้าตรู่ (06-08)",
  "สาย (09-11)",
  "บ่าย (12-15)",
  "เย็น (16-18)",
  "ค่ำ (19-21)"
];

const SLOT_COLORS = ["#64748B", "#2DD4BF", "#F59E0B", "#D4AF37", "#8B5CF6"];
const DOW_TH = ["จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์", "อาทิตย์"];

const I18N = {
  th: {
    navOverview: "ภาพรวมธุรกิจ",
    navExplorer: "วิเคราะห์ยอดขาย",
    navPackages: "ยอดขายรายแพ็กเกจ",
    navStaff: "การทำงานพนักงาน",
    navReport: "วิเคราะห์ลูกค้า",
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
    navReport: "Customer Analytics",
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

const VIEW_META = {
  overview: { title: "ภาพรวมธุรกิจ", sub: "Gain Optima Owner Console · สรุปยอดขายวันนี้ พนักงานเช็คอิน และยอดเดือนปัจจุบัน" },
  explorer: { title: "วิเคราะห์ยอดขาย", sub: "เลือก Timeframe (วัน / สัปดาห์ / เดือน / ปี) พร้อมเปรียบเทียบช่วงก่อนหน้า" },
  packages: { title: "ยอดขายรายแพ็กเกจ", sub: "สรุปยอดขายแยกตามแพ็กเกจและสัดส่วนรายได้" },
  staff: { title: "การทำงานพนักงาน", sub: "ยอดขายรายบุคคล รายชื่อลูกค้าที่ปิดการขาย และการเข้างานในแต่ละเดือน" },
  report: { title: "วิเคราะห์ลูกค้า", sub: "ข้อมูลประชากรลูกค้า เชื่อมโยงการซื้อขายแพคเกจ และช่วงเวลาเข้าใช้บริการ" }
};

  Object.assign(G, { STORAGE_KEY_TARGET, STORAGE_KEY_MAIN_CACHE, STORAGE_KEY_TRAINER_CACHE, STORAGE_KEY_GYMMO_CACHE, AUTO_REFRESH_MS, VISIBILITY_REFRESH_MS, LIVE_SHEETS, GYMMO_SHEETS, DEFAULT_STAFF_ROLES, STAFF_EMP_MAP, STAFF_ALIASES, SHIFT_INFO, NON_STAFF_NAMES, THAI_MONTHS_SHORT, MONTH_TH, AGE_GROUPS, SLOT_LABELS, SLOT_COLORS, DOW_TH, I18N, VIEW_META });
})(window.GainApp = window.GainApp || {});
