#!/usr/bin/env python3
import csv
import json
import sys
from datetime import datetime, timezone

def parse_ts(ts):
    ts = (ts or "").strip()
    if not ts:
        return None, "00:00"
    for fmt in ("%d/%m/%Y, %H:%M:%S", "%d/%m/%Y %H:%M:%S", "%d/%m/%Y, %H:%M", "%d/%m/%Y %H:%M", "%Y-%m-%d %H:%M:%S"):
        try:
            dt = datetime.strptime(ts, fmt)
            return dt.strftime("%Y-%m-%d"), dt.strftime("%H:%M")
        except ValueError:
            continue
    return None, "00:00"

def main(tsv_path, out_json):
    checkins = []
    skipped = 0
    with open(tsv_path, encoding="utf-8") as f:
        reader = csv.DictReader(f, delimiter="\t")
        for row in reader:
            date_str, time_str = parse_ts(row.get("ประทับเวลา"))
            staff = (row.get("เช็คชื่อเข้างาน") or "").strip()
            if not date_str or not staff:
                skipped += 1
                continue
            checkins.append({
                "date": date_str,
                "time": time_str,
                "staff": staff
            })

    checkins.sort(key=lambda x: (x["date"], x["time"]))
    payload = {
        "source": "Google Sheet: Staff Check-in (การตอบแบบฟอร์ม 1)",
        "spreadsheetId": "1xH5kKeXAqNaEZzheWAFZEKdQHbsMi55AipuoTkn_PoY",
        "syncedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "totalRows": len(checkins),
        "checkins": checkins
    }
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    today = [c for c in checkins if c["date"] == "2026-12-13"]
    print(f"Exported {len(checkins)} checkins (skipped {skipped}); Today (2026-12-13): {len(today)}")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
