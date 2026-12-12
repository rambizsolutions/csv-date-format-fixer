(function () {
  "use strict";
  var L = window.DateFormatLogic;

  var state = {
    rows: [],
    header: [],
    colIndex: -1,
    analysis: null,
    order: "auto",
    keepOriginal: false
  };

  var $ = function (id) { return document.getElementById(id); };

  function show(id) { $(id).classList.remove("hidden"); }
  function hide(id) { $(id).classList.add("hidden"); }

  function setErrors(list) {
    var ul = $("error-list");
    ul.innerHTML = "";
    if (!list.length) { hide("error-panel"); return; }
    list.forEach(function (e) {
      var li = document.createElement("li");
      li.textContent = e;
      ul.appendChild(li);
    });
    show("error-panel");
  }

  function loadCSVText(text) {
    var rows = L.parseCSV(text);
    if (!rows.length) { setErrors(["CSV appears empty."]); return; }
    state.rows = rows;
    state.header = rows[0];
    state.colIndex = -1;
    state.analysis = null;
    setErrors([]);
    populateColumns();
    show("config-panel");
    hide("report-panel");
    hide("preview-panel");
  }

  function populateColumns() {
    var sel = $("col-select");
    sel.innerHTML = "";
    state.header.forEach(function (h, i) {
      var opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = h || ("column " + (i + 1));
      sel.appendChild(opt);
    });
    // auto-pick a column whose name looks date-ish
    var guess = state.header.findIndex(function (h) { return /date|day|time|when/i.test(h || ""); });
    sel.value = String(guess >= 0 ? guess : 0);
    state.colIndex = parseInt(sel.value, 10);
    runAnalysis();
  }

  function columnValues() {
    var vals = [];
    for (var i = 1; i < state.rows.length; i++) vals.push(state.rows[i][state.colIndex]);
    return vals;
  }

  function runAnalysis() {
    if (state.colIndex < 0) return;
    var vals = columnValues();
    state.analysis = L.analyzeColumn(vals, { order: state.order });
    populateFormats();
    renderReport();
    renderPreview();
  }

  function populateFormats() {
    var sel = $("format-select");
    sel.innerHTML = "";
    var opts = [
      { v: "auto", label: "Auto (detect)" },
      { v: "DMY", label: "DD/MM/YYYY" },
      { v: "MDY", label: "MM/DD/YYYY" },
      { v: "YMD", label: "YYYY-MM-DD" }
    ];
    opts.forEach(function (o) {
      var opt = document.createElement("option");
      opt.value = o.v;
      opt.textContent = o.label + (state.analysis && state.analysis.suggestedOrder === o.v ? " (suggested)" : "");
      sel.appendChild(opt);
    });
    sel.value = state.order;
  }

  function renderReport() {
    var a = state.analysis;
    var c = a.counts;
    var summary = $("report-summary");
    summary.innerHTML = "";
    var parts = [
      "<strong>" + a.rows.length + "</strong> rows",
      "<strong>" + (c.date + c.datetime + c.serial) + "</strong> parsed",
      "<strong>" + c.ambiguous + "</strong> ambiguous",
      "<strong>" + c.invalid + "</strong> invalid"
    ];
    if (a.suggestedOrder) parts.push("suggested order: <strong>" + a.suggestedOrder + "</strong>");
    summary.innerHTML = parts.join(" &middot; ");

    var tbody = $("report-table").querySelector("tbody");
    tbody.innerHTML = "";
    a.rows.forEach(function (r) {
      var tr = document.createElement("tr");
      var res = r.result;
      var flag = "";
      var flagClass = "";
      if (!res.ok) { flag = "invalid: " + (res.reason || ""); flagClass = "flag-invalid"; }
      else if (res.ambiguous) { flag = "day/month could be swapped"; flagClass = "flag-ambiguous"; }
      else if (res.kind === "serial") { flag = "Excel serial"; }
      else { flag = "ok"; }
      if (flagClass) tr.className = flagClass;
      var detected = res.ok ? (res.order || res.kind) : "—";
      var iso = res.ok ? res.iso : "—";
      tr.innerHTML = "" +
        "<td>" + (r.index + 2) + "</td>" +
        "<td>" + escapeHtml(r.raw == null ? "" : String(r.raw)) + "</td>" +
        "<td>" + detected + "</td>" +
        "<td>" + iso + "</td>" +
        "<td><span class=\"tag " + (flagClass === "flag-invalid" ? "bad" : flagClass === "flag-ambiguous" ? "warn" : "ok") + "\">" + escapeHtml(flag) + "</span></td>";
      tbody.appendChild(tr);
    });
    show("report-panel");
  }

  function renderPreview() {
    var res = L.normalizeCSV(state.rows, state.colIndex, { order: state.order, keepOriginal: state.keepOriginal });
    var table = $("preview-table");
    var thead = table.querySelector("thead");
    var tbody = table.querySelector("tbody");
    thead.innerHTML = "";
    tbody.innerHTML = "";
    var htr = document.createElement("tr");
    res.rows[0].forEach(function (h) {
      var th = document.createElement("th");
      th.textContent = h;
      htr.appendChild(th);
    });
    thead.appendChild(htr);
    var limit = Math.min(res.rows.length, 51);
    for (var i = 1; i < limit; i++) {
      var tr = document.createElement("tr");
      res.rows[i].forEach(function (cell) {
        var td = document.createElement("td");
        td.textContent = cell == null ? "" : String(cell);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
    if (res.errors.length) {
      setErrors(res.errors.slice(0, 20).map(function (e) { return "Row " + (e.row + 1) + ": " + e.reason + " (" + e.raw + ")"; }));
    } else {
      setErrors([]);
    }
    show("preview-panel");
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || "text/plain" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // ---------- wiring ----------
  var dz = $("dropzone");
  var fi = $("file-input");
  dz.addEventListener("click", function () { fi.click(); });
  dz.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fi.click(); } });
  fi.addEventListener("change", function () {
    var f = fi.files && fi.files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () { loadCSVText(String(reader.result)); };
    reader.readAsText(f);
  });
  ["dragenter", "dragover"].forEach(function (ev) {
    dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add("drag"); });
  });
  ["dragleave", "drop"].forEach(function (ev) {
    dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove("drag"); });
  });
  dz.addEventListener("drop", function (e) {
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () { loadCSVText(String(reader.result)); };
    reader.readAsText(f);
  });

  $("load-paste").addEventListener("click", function () {
    var t = $("paste-area").value;
    if (t.trim()) loadCSVText(t);
  });

  $("col-select").addEventListener("change", function (e) {
    state.colIndex = parseInt(e.target.value, 10);
    runAnalysis();
  });

  $("format-select").addEventListener("change", function (e) {
    state.order = e.target.value;
    runAnalysis();
  });

  $("keep-original").addEventListener("change", function (e) {
    state.keepOriginal = e.target.checked;
    renderPreview();
  });

  $("export-csv").addEventListener("click", function () {
    var res = L.normalizeCSV(state.rows, state.colIndex, { order: state.order, keepOriginal: state.keepOriginal });
    download("normalized.csv", L.toCSV(res.rows), "text/csv");
  });

  $("export-profile").addEventListener("click", function () {
    if (!state.analysis) return;
    var profile = L.buildProfile(state.analysis, state.order, state.header[state.colIndex]);
    download("format-profile.json", JSON.stringify(profile, null, 2), "application/json");
  });
})();
