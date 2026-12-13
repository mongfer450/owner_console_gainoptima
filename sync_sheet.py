#!/usr/bin/env python3
import csv
import json
import re
import sys
from datetime import datetime, timezone

def parse_amount(val):
    if not val:
        return None
    cleaned = re.sub(r"[^0-9.\-]", "", str(val).replace(",", ""))
    if not cleaned:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None

def parse_timestamp(ts):
    ts = (ts or "").strip()
    if not ts:
        return None, "00:00", 0
    for fmt in ("%m/%d/%Y %H:%M:%S", "%m/%d/%Y %H:%M", "%m/%d/%Y", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            dt = datetime.strptime(ts, fmt)
            return dt.strftime("%Y-%m-%d"), dt.strftime("%H:%M"), dt.hour
        except ValueError:
            continue
    return None, "00:00", 0

def get_time_band(hour):
    if hour < 6:
        return "b00_06"
    if hour < 10:
        return "b06_10"
    if hour < 14:
        return "b10_14"
    if hour < 18:
        return "b14_18"
    if hour < 22:
        return "b18_22"
    return "b22_24"

def normalize_category(raw_type, pkg):
    p = (pkg or "").lower()
    if "hyrox" in p:
        return "PT"
    if "day pass" in p or "daypass" in p:
        return "สมาชิก (MB)"
    t = (raw_type or "").strip().upper()
    if t == "PT":
        return "PT"
    return "สมาชิก (MB)"

def main(tsv_path, out_json):
    transactions = []
    skipped = 0
    with open(tsv_path, encoding="utf-8") as f:
        reader = csv.DictReader(f, delimiter="\t")
        for row in reader:
            date_str, time_str, hour = parse_timestamp(row.get("Timestamp"))
            if not date_str:
                skipped += 1
                continue

            pkg = (row.get("Package ที่สมัคร") or "").strip()
            raw_price = (row.get("ราคา") or "").strip()
            raw_edited = (row.get("ยอดแก้ไข") or "").strip()

            amount = parse_amount(raw_edited)
            if amount is None:
                amount = parse_amount(raw_price)

            # Handle shifted row where package landed in price column and price landed in edited column
            if not pkg and parse_amount(raw_price) is None and raw_price:
                pkg = raw_price

            if amount is None:
                skipped += 1
                continue

            category = normalize_category(row.get("ประเภทรายการ"), pkg)
            staff = (row.get("พนักงานที่ขาย") or "").strip()
            if not staff or staff in ("New", "Old"):
                staff = (row.get("ประเภทลูกค้า") or "").strip() if staff in ("New", "Old") else "ไม่ระบุ"
                if staff in ("New", "Old", ""):
                    staff = "ไม่ระบุ"

            customer = (row.get("ชื่อ-นามสกุล(ลูกค้า)") or "").strip() or "ไม่ระบุ"
            payment = (row.get("ช่องทางการชำระเงิน") or "").strip() or "ไม่ระบุ"
            status = (row.get("สถานะ") or "").strip()

            transactions.append({
                "date": date_str,
                "time": time_str,
                "hour": hour,
                "timeBand": get_time_band(hour),
                "category": category,
                "package": pkg or "ไม่ระบุแพ็กเกจ",
                "amount": amount,
                "payment": payment,
                "staff": staff,
                "customer": customer,
                "status": status
            })

    transactions.sort(key=lambda x: (x["date"], x["time"]))
    payload = {
        "source": "Google Sheet: Gain Optima — Revenue (DATA2)",
        "spreadsheetId": "11JY-u1njafkk_zIQSX4N-FQIRvvXGoTwR9MWkNkT3s4",
        "syncedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "totalRows": len(transactions),
        "transactions": transactions
    }
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(f"Exported {len(transactions)} transactions (skipped {skipped})")
    dates = [t["date"] for t in transactions]
    print(f"Date range: {min(dates)} to {max(dates)}")
    dec = [t for t in transactions if t["date"].startswith("2026-12")]
    today = [t for t in transactions if t["date"] == "2026-12-13"]
    print(f"Dec 2026 MTD: {len(dec)} tx, {sum(t['amount'] for t in dec):,.0f} THB")
    print(f"Today (2026-12-13): {len(today)} tx, {sum(t['amount'] for t in today):,.0f} THB")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
