(function (root) {
  "use strict";

  // ---------- CSV parsing (RFC-4180-ish, handles quotes, CRLF, embedded newlines) ----------
  function parseCSV(text) {
    if (typeof text !== "string") return [];
    var rows = [];
    var row = [];
    var field = "";
    var inQuotes = false;
    var i = 0;
    var n = text.length;
    // strip BOM
    if (n > 0 && text.charCodeAt(0) === 0xfeff) i = 1;
    while (i < n) {
      var c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"') { inQuotes = true; i++; continue; }
      if (c === ',') { row.push(field); field = ""; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ""; i++; continue; }
      field += c; i++;
    }
    // flush last field/row if any content
    if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
    // drop trailing fully-empty row
    if (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === "") rows.pop();
    return rows;
  }

  function toCSV(rows) {
    return rows.map(function (r) {
      return r.map(function (cell) {
        var s = cell == null ? "" : String(cell);
        if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
        return s;
      }).join(",");
    }).join("\r\n");
  }

  // ---------- Date parsing ----------
  // Returns {ok, iso, y, m, d, hh, mm, ss, ambiguous, kind, reason}
  // kind: 'date' | 'datetime' | 'serial' | 'invalid'
  // ambiguous: true when day<=12 and month<=12 so DD/MM vs MM/DD both valid

  var MONTHS = { jan:1, feb:2, mar:3, apr:4, may:5, jun:6, jul:7, aug:8, sep:9, sept:9, oct:10, nov:11, dec:12 };

  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function pad4(n) { return ("000" + n).slice(-4); }

  function daysInMonth(y, m) {
    if (m === 2) {
      var leap = (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0);
      return leap ? 29 : 28;
    }
    return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  }

  function validYMD(y, m, d) {
    if (!(y >= 1 && y <= 9999)) return false;
    if (!(m >= 1 && m <= 12)) return false;
    if (!(d >= 1 && d <= daysInMonth(y, m))) return false;
    return true;
  }

  function validTime(hh, mm, ss) {
    return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59 && ss >= 0 && ss <= 59;
  }

  function buildISO(y, m, d, hh, mm, ss, hasTime) {
    var base = pad4(y) + "-" + pad2(m) + "-" + pad2(d);
    if (hasTime) return base + "T" + pad2(hh) + ":" + pad2(mm) + ":" + pad2(ss);
    return base;
  }

  // Excel serial: days since 1899-12-30 (accounting for the 1900 leap-year bug).
  // Fractional part is time of day.
  function excelSerialToParts(serial) {
    if (!isFinite(serial)) return null;
    if (serial < 1 || serial > 2958465) return null; // 9999-12-31
    var whole = Math.floor(serial);
    var frac = serial - whole;
    // Convert whole days from 1899-12-30
    var epoch = Date.UTC(1899, 11, 30);
    var ms = epoch + whole * 86400000;
    var dt = new Date(ms);
    var y = dt.getUTCFullYear();
    var m = dt.getUTCMonth() + 1;
    var d = dt.getUTCDate();
    var totalSec = Math.round(frac * 86400);
    if (totalSec >= 86400) totalSec = 86399;
    var hh = Math.floor(totalSec / 3600);
    var mm = Math.floor((totalSec % 3600) / 60);
    var ss = totalSec % 60;
    return { y: y, m: m, d: d, hh: hh, mm: mm, ss: ss, hasTime: frac > 0 };
  }

  // Try to parse a single cell. opts: {order: 'DMY'|'MDY'|'YMD'|'auto', tz: 'UTC'|'local'}
  function parseDateCell(raw, opts) {
    opts = opts || {};
    var order = opts.order || "auto";
    var s = (raw == null ? "" : String(raw)).trim();
    if (s === "") return { ok: false, kind: "invalid", reason: "empty" };

    // Excel serial: pure number (allow leading sign, decimal)
    if (/^-?\d+(\.\d+)?$/.test(s)) {
      var num = parseFloat(s);
      var parts = excelSerialToParts(num);
      if (parts) {
        return {
          ok: true, kind: "serial", ambiguous: false,
          y: parts.y, m: parts.m, d: parts.d,
          hh: parts.hh, mm: parts.mm, ss: parts.ss,
          iso: buildISO(parts.y, parts.m, parts.d, parts.hh, parts.mm, parts.ss, parts.hasTime)
        };
      }
      return { ok: false, kind: "invalid", reason: "serial out of range" };
    }

    // ISO already: YYYY-MM-DD[THH:MM[:SS]]
    var iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (iso) {
      var y = +iso[1], m = +iso[2], d = +iso[3];
      var hasT = iso[4] != null;
      var hh = hasT ? +iso[4] : 0, mm = hasT ? +iso[5] : 0, ss = iso[6] != null ? +iso[6] : 0;
      if (!validYMD(y, m, d) || !validTime(hh, mm, ss)) return { ok: false, kind: "invalid", reason: "bad ISO" };
      return { ok: true, kind: hasT ? "datetime" : "date", ambiguous: false, y: y, m: m, d: d, hh: hh, mm: mm, ss: ss, iso: buildISO(y, m, d, hh, mm, ss, hasT) };
    }

    // Named month: 1 Jan 2024 / Jan 1, 2024 / 01-Jan-2024
    var named = s.match(/^(\d{1,2})[\s\-\/]+([A-Za-z]{3,9})[\s\-\/]+(\d{4})$/);
    if (named) {
      var d1 = +named[1], mon1 = MONTHS[named[2].toLowerCase()], y1 = +named[3];
      if (mon1 && validYMD(y1, mon1, d1)) return { ok: true, kind: "date", ambiguous: false, y: y1, m: mon1, d: d1, hh: 0, mm: 0, ss: 0, iso: buildISO(y1, mon1, d1, 0, 0, 0, false) };
    }
    var named2 = s.match(/^([A-Za-z]{3,9})[\s\-\/]+(\d{1,2}),?[\s\-\/]+(\d{4})$/);
    if (named2) {
      var mon2 = MONTHS[named2[1].toLowerCase()], d2 = +named2[2], y2 = +named2[3];
      if (mon2 && validYMD(y2, mon2, d2)) return { ok: true, kind: "date", ambiguous: false, y: y2, m: mon2, d: d2, hh: 0, mm: 0, ss: 0, iso: buildISO(y2, mon2, d2, 0, 0, 0, false) };
    }

    // Numeric with separators: A/B/C or A-B-C or A.B.C, optional time
    var mnum = s.match(/^(\d{1,4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,4})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (mnum) {
      var a = +mnum[1], b = +mnum[2], c = +mnum[3];
      var hasTime = mnum[4] != null;
      var H = hasTime ? +mnum[4] : 0, M = hasTime ? +mnum[5] : 0, S = mnum[6] != null ? +mnum[6] : 0;
      if (!validTime(H, M, S)) return { ok: false, kind: "invalid", reason: "bad time" };

      var candidates = [];
      function tryOrder(o) {
        var yy, mm, dd;
        if (o === "YMD") {
          if (String(mnum[1]).length !== 4) return null;
          yy = a; mm = b; dd = c;
        } else if (o === "DMY") {
          dd = a; mm = b; yy = c;
        } else if (o === "MDY") {
          mm = a; dd = b; yy = c;
        }
        if (yy < 100) yy += (yy < 70 ? 2000 : 1900);
        if (!validYMD(yy, mm, dd)) return null;
        return { y: yy, m: mm, d: dd };
      }

      var orders = order === "auto" ? ["YMD", "DMY", "MDY"] : [order];
      for (var oi = 0; oi < orders.length; oi++) {
        var r = tryOrder(orders[oi]);
        if (r) candidates.push({ order: orders[oi], y: r.y, m: r.m, d: r.d });
      }
      if (candidates.length === 0) return { ok: false, kind: "invalid", reason: "no valid order" };

      // Ambiguity: DMY and MDY both valid AND both produce different dates
      var dmy = candidates.filter(function (x) { return x.order === "DMY"; })[0];
      var mdy = candidates.filter(function (x) { return x.order === "MDY"; })[0];
      var ambiguous = !!(dmy && mdy && (dmy.d !== mdy.d || dmy.m !== mdy.m));

      var chosen = candidates[0];
      return {
        ok: true, kind: hasTime ? "datetime" : "date", ambiguous: ambiguous,
        order: chosen.order, y: chosen.y, m: chosen.m, d: chosen.d,
        hh: H, mm: M, ss: S,
        iso: buildISO(chosen.y, chosen.m, chosen.d, H, M, S, hasTime)
      };
    }

    return { ok: false, kind: "invalid", reason: "unrecognized" };
  }

  // Analyze a whole column of raw strings. Returns per-row results + summary.
  function analyzeColumn(values, opts) {
    opts = opts || {};
    var order = opts.order || "auto";
    var rows = [];
    var counts = { date: 0, datetime: 0, serial: 0, invalid: 0, ambiguous: 0 };
    var orderVotes = { DMY: 0, MDY: 0, YMD: 0 };
    for (var i = 0; i < values.length; i++) {
      var r = parseDateCell(values[i], { order: order });
      rows.push({ index: i, raw: values[i], result: r });
      if (r.ok) {
        counts[r.kind] = (counts[r.kind] || 0) + 1;
        if (r.ambiguous) counts.ambiguous++;
        if (r.order && orderVotes[r.order] != null) orderVotes[r.order]++;
      } else {
        counts.invalid++;
      }
    }
    // Suggest order: if any unambiguous DMY-only or MDY-only rows exist, use them.
    var suggested = null;
    if (orderVotes.DMY > 0 && orderVotes.MDY === 0) suggested = "DMY";
    else if (orderVotes.MDY > 0 && orderVotes.DMY === 0) suggested = "MDY";
    else if (orderVotes.YMD > 0 && orderVotes.DMY === 0 && orderVotes.MDY === 0) suggested = "YMD";
    return { rows: rows, counts: counts, orderVotes: orderVotes, suggestedOrder: suggested };
  }

  // Build a reusable JSON format profile from an analysis + chosen order.
  function buildProfile(analysis, chosenOrder, columnName) {
    return {
      tool: "csv-date-format-detector",
      version: 1,
      column: columnName || null,
      order: chosenOrder || analysis.suggestedOrder || "auto",
      counts: analysis.counts,
      orderVotes: analysis.orderVotes,
      ambiguousRows: analysis.rows.filter(function (r) { return r.result.ok && r.result.ambiguous; }).map(function (r) { return r.index; }),
      invalidRows: analysis.rows.filter(function (r) { return !r.result.ok; }).map(function (r) { return r.index; })
    };
  }

  // Apply a chosen order to a full CSV (rows array of arrays), replacing the date column
  // with ISO-8601. Returns { rows, errors, replaced }.
  function normalizeCSV(rows, colIndex, opts) {
    opts = opts || {};
    var order = opts.order || "auto";
    var keepOriginal = !!opts.keepOriginal;
    if (!rows.length) return { rows: [], errors: [], replaced: 0 };
    var header = rows[0].slice();
    var out = [header];
    if (keepOriginal) {
      // insert new column right after the date column
      header.splice(colIndex + 1, 0, header[colIndex] + "_iso");
    }
    var errors = [];
    var replaced = 0;
    for (var i = 1; i < rows.length; i++) {
      var src = rows[i].slice();
      var raw = src[colIndex];
      var r = parseDateCell(raw, { order: order });
      if (r.ok) {
        replaced++;
        if (keepOriginal) src.splice(colIndex + 1, 0, r.iso);
        else src[colIndex] = r.iso;
      } else {
        errors.push({ row: i, raw: raw, reason: r.reason || "invalid" });
        if (keepOriginal) src.splice(colIndex + 1, 0, "");
      }
      out.push(src);
    }
    return { rows: out, errors: errors, replaced: replaced };
  }

  var api = {
    parseCSV: parseCSV,
    toCSV: toCSV,
    parseDateCell: parseDateCell,
    analyzeColumn: analyzeColumn,
    buildProfile: buildProfile,
    normalizeCSV: normalizeCSV,
    daysInMonth: daysInMonth,
    excelSerialToParts: excelSerialToParts
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.DateFormatLogic = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
