"use strict";

  // =========================================================
  // Avisos al abrir la app: respaldo atrasado y pagos que vencen hoy
  // =========================================================

  var appAlertsEl = document.getElementById("app-alerts");

  function markBackupDone() {
    localStorage.setItem(LAST_BACKUP_KEY, String(Date.now()));
  }

  function daysSinceLastBackup() {
    var raw = localStorage.getItem(LAST_BACKUP_KEY);
    if (!raw) return null;
    var diff = Date.now() - Number(raw);
    return Math.floor(diff / (1000 * 60 * 60 * 24));
  }

  function renderAppAlerts() {
    appAlertsEl.innerHTML = "";

    // Aviso: pagos que vencen hoy
    var todaysDebtors = [];
    clientsWithCuotas().forEach(function (name) {
      var debt = getClientDebt(name);
      if (debt.pending > 0 && clientOverdueDays(debt) === 0) todaysDebtors.push(name);
    });
    if (todaysDebtors.length > 0) {
      var payAlert = document.createElement("div");
      payAlert.className = "app-alert";
      var payText = document.createElement("span");
      payText.className = "app-alert-text";
      payText.textContent = "💰 Hoy vence" + (todaysDebtors.length === 1 ? " el pago de " : "n pagos de ") + todaysDebtors.join(", ") + ".";
      payAlert.appendChild(payText);
      var payBtn = document.createElement("button");
      payBtn.type = "button";
      payBtn.className = "btn btn-secondary btn-small";
      payBtn.textContent = "Ver en Abonos";
      payBtn.addEventListener("click", function () { activateTab("abonos"); });
      payAlert.appendChild(payBtn);
      appAlertsEl.appendChild(payAlert);
    }

    // Aviso: respaldo atrasado
    var days = daysSinceLastBackup();
    var cadaDias = loadAutoBackupConfig().cadaDias;
    if (days === null || days >= cadaDias) {
      var backupAlert = document.createElement("div");
      backupAlert.className = "app-alert";
      var backupText = document.createElement("span");
      backupText.className = "app-alert-text";
      backupText.textContent = days === null
        ? "💾 Todavía no has hecho un respaldo."
        : "💾 No has respaldado hace " + days + " días.";
      backupAlert.appendChild(backupText);
      var backupBtn = document.createElement("button");
      backupBtn.type = "button";
      backupBtn.className = "btn btn-secondary btn-small";
      backupBtn.textContent = "Respaldar ahora";
      backupBtn.addEventListener("click", function () {
        document.getElementById("save-backup-btn").click();
      });
      backupAlert.appendChild(backupBtn);
      appAlertsEl.appendChild(backupAlert);
    }
  }

