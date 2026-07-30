"use strict";

  // ---------- Generic helpers ----------

  function uid() {
    return "id_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function todayStamp() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  // Hora actual en formato "HH-MM", para que el nombre del archivo de
  // respaldo sea único aunque se guarde más de una vez el mismo día.
  function nowTimeStamp() {
    var d = new Date();
    return String(d.getHours()).padStart(2, "0") + "-" + String(d.getMinutes()).padStart(2, "0");
  }

  // Fecha y hora legibles para mostrar en confirmaciones ("30/07/2026 a las 14:32").
  function nowDisplayDateTime() {
    var d = new Date();
    var time = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    return formatDateDisplay(todayStamp()) + " a las " + time;
  }

  function formatCurrency(value) {
    var n = Number(value) || 0;
    return "$" + n.toLocaleString("es-CL", { maximumFractionDigits: 0 });
  }

  function formatDateDisplay(isoDate) {
    if (!isoDate) return "";
    var parts = isoDate.split("-");
    if (parts.length !== 3) return isoDate;
    return parts[2] + "/" + parts[1] + "/" + parts[0];
  }

  function monthKey(dateStr) {
    return (dateStr || "").slice(0, 7);
  }

  function monthLabel(key) {
    var parts = key.split("-");
    var y = parts[0];
    var m = parseInt(parts[1], 10) - 1;
    var name = MESES[m] || "";
    return name.charAt(0).toUpperCase() + name.slice(1) + " " + y;
  }

  var toastEl = document.getElementById("toast");
  var toastTimer = null;

  // actionLabel/actionFn son opcionales: si se pasan, el toast muestra un
  // botón (ej. "Deshacer") y se queda visible más tiempo para dar tiempo a tocarlo.
  function showToast(message, actionLabel, actionFn) {
    toastEl.innerHTML = "";

    var textEl = document.createElement("span");
    textEl.className = "toast-text";
    textEl.textContent = message;
    toastEl.appendChild(textEl);

    if (actionLabel && actionFn) {
      var actionBtn = document.createElement("button");
      actionBtn.type = "button";
      actionBtn.className = "toast-action-btn";
      actionBtn.textContent = actionLabel;
      actionBtn.addEventListener("click", function () {
        if (toastTimer) clearTimeout(toastTimer);
        toastEl.classList.add("hidden");
        actionFn();
      });
      toastEl.appendChild(actionBtn);
    }

    toastEl.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.add("hidden");
    }, actionLabel ? 5000 : 2500);
  }

  function csvEscape(value) {
    var str = String(value == null ? "" : value);
    if (/[",\n]/.test(str)) {
      str = '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function downloadFile(filename, content, mimeType) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function downloadDataUrl(filename, dataUrl) {
    var a = document.createElement("a");
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function slugifyFilename(text) {
    return String(text || "joya")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "joya";
  }

