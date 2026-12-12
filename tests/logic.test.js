"use strict";
var assert = require("assert");
var L = require("../assets/logic.js");

var checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(a, b, msg) {
  assert.strictEqual(a, b, msg);
  checks++;
}

// ---- CSV parsing ----
var rows = L.parseCSV('a,b\r\n1,"x,y"\r\n2,"he said ""hi"""\r\n');
eq(rows.length, 3, "csv row count");
eq(rows[1][1], "x,y", "quoted comma");
eq(rows[2][1], 'he said "hi"', "escaped quotes");

var round = L.toCSV([["a", "b"], ["1", "x,y"], ["2", 'q"z']]);
eq(round, 'a,b\r\n1,"x,y"\r\n2,"q""z"', "toCSV roundtrip");

// ---- ISO passthrough ----
var r = L.parseDateCell("2024-02-29");
ok(r.ok, "leap day valid");
eq(r.iso, "2024-02-29", "leap day iso");

r = L.parseDateCell("2023-02-29");
ok(!r.ok, "non-leap Feb 29 invalid");

r = L.parseDateCell("2024-02-29T13:05:09");
ok(r.ok, "datetime iso");
eq(r.iso, "2024-02-29T13:05:09", "datetime iso value");

// ---- zero padding ----
r = L.parseDateCell("2024-1-5");
ok(r.ok, "unpadded iso");
eq(r.iso, "2024-01-05", "zero padded");

r = L.parseDateCell("2024-01-05 3:04:05");
ok(r.ok, "unpadded time");
eq(r.iso, "2024-01-05T03:04:05", "time zero padded");

// ---- DD/MM vs MM/DD ambiguity ----
r = L.parseDateCell("01/02/2024");
ok(r.ok, "ambiguous parses");
ok(r.ambiguous, "01/02/2024 flagged ambiguous");

r = L.parseDateCell("13/02/2024");
ok(r.ok, "DMY only");
ok(!r.ambiguous, "13/02 not ambiguous");
eq(r.iso, "2024-02-13", "13/02 -> Feb 13");

r = L.parseDateCell("02/13/2024");
ok(r.ok, "MDY only");
ok(!r.ambiguous, "02/13 not ambiguous");
eq(r.iso, "2024-02-13", "02/13 -> Feb 13");

// pinned order
r = L.parseDateCell("01/02/2024", { order: "DMY" });
eq(r.iso, "2024-02-01", "pinned DMY");
r = L.parseDateCell("01/02/2024", { order: "MDY" });
eq(r.iso, "2024-01-02", "pinned MDY");

// ---- month-end ----
r = L.parseDateCell("31/04/2024");
ok(!r.ok, "April 31 invalid");
r = L.parseDateCell("30/04/2024");
ok(r.ok, "April 30 valid");

// ---- Excel serial ----
r = L.parseDateCell("45292");
ok(r.ok, "serial parses");
eq(r.kind, "serial", "serial kind");
eq(r.iso, "2024-01-01", "serial 45292 = 2024-01-01");

r = L.parseDateCell("45292.5");
ok(r.ok, "serial with time");
eq(r.iso, "2024-01-01T12:00:00", "serial .5 = noon");

r = L.parseDateCell("1");
eq(r.iso, "1899-12-31", "serial 1 = 1899-12-31");

// ---- named months ----
r = L.parseDateCell("1 Jan 2024");
ok(r.ok, "named month");
eq(r.iso, "2024-01-01", "named month iso");
r = L.parseDateCell("Jan 1, 2024");
ok(r.ok, "named month 2");
eq(r.iso, "2024-01-01", "named month 2 iso");

// ---- invalid ----
r = L.parseDateCell("not a date");
ok(!r.ok, "garbage invalid");
r = L.parseDateCell("");
ok(!r.ok, "empty invalid");

// ---- analyzeColumn ----
var a = L.analyzeColumn(["01/02/2024", "13/02/2024", "02/13/2024", "bad"]);
eq(a.rows.length, 4, "analyze row count");
eq(a.counts.ambiguous, 1, "one ambiguous");
eq(a.counts.invalid, 1, "one invalid");
eq(a.suggestedOrder, null, "conflicting orders -> no suggestion");

var a2 = L.analyzeColumn(["13/02/2024", "14/02/2024"]);
eq(a2.suggestedOrder, "DMY", "suggest DMY");

var a3 = L.analyzeColumn(["02/13/2024", "02/14/2024"]);
eq(a3.suggestedOrder, "MDY", "suggest MDY");

// ---- normalizeCSV ----
var src = [["date", "amt"], ["01/02/2024", "10"], ["bad", "20"]];
var n = L.normalizeCSV(src, 0, { order: "DMY" });
eq(n.rows[1][0], "2024-02-01", "normalize DMY");
eq(n.errors.length, 1, "one error");
eq(n.replaced, 1, "one replaced");

var n2 = L.normalizeCSV(src, 0, { order: "DMY", keepOriginal: true });
eq(n2.rows[0].length, 3, "extra column added");
eq(n2.rows[0][1], "date_iso", "new header");
eq(n2.rows[1][1], "2024-02-01", "iso in new column");
eq(n2.rows[1][0], "01/02/2024", "original kept");

// ---- buildProfile ----
var prof = L.buildProfile(a, "DMY", "date");
eq(prof.order, "DMY", "profile order");
eq(prof.column, "date", "profile column");
eq(prof.ambiguousRows.length, 1, "profile ambiguous rows");
eq(prof.invalidRows.length, 1, "profile invalid rows");

// ---- daysInMonth ----
eq(L.daysInMonth(2024, 2), 29, "leap feb");
eq(L.daysInMonth(2023, 2), 28, "non-leap feb");
eq(L.daysInMonth(2000, 2), 29, "400-year leap");
eq(L.daysInMonth(1900, 2), 28, "100-year non-leap");

console.log("ok - " + checks + " checks passed");
