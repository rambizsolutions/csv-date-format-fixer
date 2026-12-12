# CSV Date Format Detector

Level 9 portfolio tool. Drop in a CSV, pick the date column, and the tool auto-detects candidate date formats (DD/MM vs MM/DD, timestamps, Excel serials). It shows an ambiguity report flagging rows where day and month could be swapped, lets you pin a format, previews the normalized ISO-8601 output, and exports the fixed CSV plus a JSON format profile for reuse.

## What it does

- Parses CSV (RFC-4180-ish: quoted fields, embedded commas, escaped quotes, CRLF).
- Detects per-cell date formats:
  - ISO-8601 (`YYYY-MM-DD`, optional `T HH:MM[:SS]`)
  - Numeric with `/`, `-`, or `.` separators, in `YMD`, `DMY`, or `MDY` order
  - Named months (`1 Jan 2024`, `Jan 1, 2024`)
  - Excel serial numbers (days since 1899-12-30, with fractional time-of-day)
- Flags **ambiguous** rows where both DD/MM and MM/DD are valid and produce different dates.
- Suggests an order from unambiguous rows in the column.
- Lets you pin `DMY`, `MDY`, `YMD`, or leave it on `auto`.
- Previews the normalized ISO-8601 output (first 50 rows).
- Exports the fixed CSV and a reusable JSON format profile (order, counts, ambiguous/invalid row indices).

### Capability not present in the earlier portfolio projects

**Ambiguity detection with a per-row swap report.** The tool does not just guess a format — it identifies every row where DD/MM and MM/DD are both valid and would yield different dates, and reports those rows explicitly so a human can resolve them. It also emits a JSON format profile that records the chosen order plus the exact ambiguous and invalid row indices, so the same decision can be replayed on future files.

## How to run

Open `index.html` directly in a browser (works offline from the file system). No build step, no server, no network calls.

## How to test

```
node tests/logic.test.js
```

Real passing output:

```
ok - 47 checks passed
```

## Limits

- Ambiguity is only flagged for numeric `A/B/C` style dates where both `DMY` and `MDY` are valid. Named-month and ISO dates are never ambiguous.
- Two-digit years are expanded with the 70-year pivot (`00`–`69` → 2000s, `70`–`99` → 1900s).
- Excel serials are interpreted with the standard 1900 date system (including the historical 1900 leap-year bug). The 1904 date system is not supported.
- Timezone handling is limited to a UI toggle; the tool does not convert between timezones — it only normalizes the calendar date and time as written.
- The preview shows the first 50 data rows; the export includes all rows.
- No streaming: very large CSVs are loaded fully into memory.
- The JSON format profile is descriptive (order + row indices); it is not automatically re-applied by this tool.
