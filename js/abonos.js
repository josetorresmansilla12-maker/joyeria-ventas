"use strict";

  // =========================================================
  // ABONOS — deuda por cliente
  // =========================================================

  var abonoForm = document.getElementById("abono-form");
  var abonoIdInput = document.getElementById("abono-id");
  var abonoClientInput = document.getElementById("abono-client-name");
  var abonoAmountInput = document.getElementById("abono-amount");
  var abonoDateInput = document.getElementById("abono-date");
  var abonoNoteInput = document.getElementById("abono-note");
  var submitAbonoBtn = document.getElementById("submit-abono-btn");
  var cancelEditAbonoBtn = document.getElementById("cancel-edit-abono-btn");
  var formTitleAbono = document.getElementById("form-title-abono");

  var abonosEmptyState = document.getElementById("abonos-empty-state");
  var abonosDebtSection = document.getElementById("abonos-debt-section");
  var abonosDebtList = document.getElementById("abonos-debt-list");
  var abonosPaidSection = document.getElementById("abonos-paid-section");
  var abonosPaidList = document.getElementById("abonos-paid-list");
  var totalCuotasValorEl = document.getElementById("total-cuotas-valor");
  var totalCuotasPendienteEl = document.getElementById("total-cuotas-pendiente");
  var totalAbonadoEl = document.getElementById("total-abonado");

  function clientsWithCuotas() {
    var names = new Set();
    loadVentas().forEach(function (s) {
      if ((s.saleType || "contado") === "cuotas" && s.buyerName) names.add(s.buyerName);
    });
    return Array.from(names);
  }

  function getClientDebt(clientName) {
    var ventasCuotas = loadVentas().filter(function (s) {
      return (s.saleType || "contado") === "cuotas" && s.buyerName === clientName;
    });
    var totalDebt = ventasCuotas.reduce(function (sum, s) { return sum + (Number(s.saleValue) || 0); }, 0);
    var abonosCliente = loadAbonos().filter(function (a) { return a.clientName === clientName; });
    var totalAbonado = abonosCliente.reduce(function (sum, a) { return sum + (Number(a.amount) || 0); }, 0);
    var pending = Math.max(0, totalDebt - totalAbonado);
    return { totalDebt: totalDebt, totalAbonado: totalAbonado, pending: pending, ventas: ventasCuotas, abonos: abonosCliente };
  }

  function clearAbonoErrors() {
    ["abono-client-name", "abono-amount", "abono-date"].forEach(function (id) {
      document.getElementById("error-" + id).textContent = "";
      document.getElementById(id).classList.remove("invalid");
    });
  }

  function setAbonoError(fieldId, message) {
    document.getElementById("error-" + fieldId).textContent = message;
    document.getElementById(fieldId).classList.add("invalid");
  }

  function validateAbonoForm(data) {
    clearAbonoErrors();
    var valid = true;
    if (!data.clientName) {
      setAbonoError("abono-client-name", "Ingresa el nombre del cliente.");
      valid = false;
    }
    if (data.amount === "" || isNaN(data.amount) || Number(data.amount) <= 0) {
      setAbonoError("abono-amount", "Ingresa un monto válido (mayor a cero).");
      valid = false;
    }
    if (!data.date) {
      setAbonoError("abono-date", "Selecciona la fecha del abono.");
      valid = false;
    }
    return valid;
  }

  function resetAbonoForm(prefillClient) {
    abonoForm.reset();
    abonoIdInput.value = "";
    editingAbonoId = null;
    clearAbonoErrors();
    submitAbonoBtn.textContent = "Registrar abono";
    formTitleAbono.textContent = "Registrar abono";
    cancelEditAbonoBtn.classList.add("hidden");
    abonoDateInput.value = todayStamp();
    if (prefillClient) abonoClientInput.value = prefillClient;
  }

  function startEditAbono(id) {
    var abono = loadAbonos().find(function (a) { return a.id === id; });
    if (!abono) return;

    editingAbonoId = id;
    abonoIdInput.value = id;
    abonoClientInput.value = abono.clientName;
    abonoAmountInput.value = abono.amount;
    abonoDateInput.value = abono.date;
    abonoNoteInput.value = abono.note || "";

    submitAbonoBtn.textContent = "Guardar cambios";
    formTitleAbono.textContent = "Editar abono";
    cancelEditAbonoBtn.classList.remove("hidden");
    clearAbonoErrors();
    activateTab("abonos");
    abonoForm.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  cancelEditAbonoBtn.addEventListener("click", function () { resetAbonoForm(); });

  abonoForm.addEventListener("submit", function (e) {
    e.preventDefault();

    var data = {
      clientName: abonoClientInput.value.trim(),
      amount: abonoAmountInput.value,
      date: abonoDateInput.value,
      note: abonoNoteInput.value.trim() || null
    };

    if (!validateAbonoForm(data)) return;

    var abonos = loadAbonos();

    if (editingAbonoId) {
      var idx = abonos.findIndex(function (a) { return a.id === editingAbonoId; });
      if (idx !== -1) {
        abonos[idx].clientName = data.clientName;
        abonos[idx].amount = Number(data.amount);
        abonos[idx].date = data.date;
        abonos[idx].note = data.note;
        abonos[idx].lastEditedAt = Date.now();
      }
      showToast("Abono actualizado.");
    } else {
      abonos.push({
        id: uid(),
        clientName: data.clientName,
        amount: Number(data.amount),
        date: data.date,
        note: data.note,
        createdAt: Date.now()
      });
      showToast("Abono registrado.");
    }

    if (saveAbonos(abonos)) {
      resetAbonoForm();
      renderAll();
    }
  });

  function buildAbonoRow(abono) {
    var row = document.createElement("div");
    row.className = "abono-row";

    var infoWrap = document.createElement("div");
    infoWrap.className = "abono-row-info";
    var amountEl = document.createElement("span");
    amountEl.className = "abono-row-amount";
    amountEl.textContent = formatCurrency(abono.amount);
    var metaEl = document.createElement("span");
    metaEl.className = "abono-row-meta";
    metaEl.textContent = formatDateDisplay(abono.date) + (abono.note ? " · " + abono.note : "");
    infoWrap.appendChild(amountEl);
    infoWrap.appendChild(metaEl);
    row.appendChild(infoWrap);

    var actions = document.createElement("div");
    actions.className = "row-actions";

    var editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-secondary btn-small";
    editBtn.textContent = "Editar";
    editBtn.addEventListener("click", function () { startEditAbono(abono.id); });

    var deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger btn-small";
    deleteBtn.textContent = "Eliminar";
    deleteBtn.addEventListener("click", function () { requestDelete("abono", abono.id); });

    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);
    row.appendChild(actions);

    return row;
  }

  function buildClientDebtCard(clientName, debt, showPending) {
    var card = document.createElement("div");
    card.className = "cuota-card";

    var header = document.createElement("div");
    header.className = "cuota-card-header";

    var headerLeft = document.createElement("div");
    var clientEl = document.createElement("div");
    clientEl.className = "cuota-client";
    clientEl.textContent = clientName;
    clientEl.appendChild(buildVipToggleButton(clientName, renderAbonos));
    headerLeft.appendChild(clientEl);
    var metaEl = document.createElement("div");
    metaEl.className = "cuota-meta";
    metaEl.textContent = debt.ventas.length + (debt.ventas.length === 1 ? " venta en cuotas" : " ventas en cuotas") + " · Total: " + formatCurrency(debt.totalDebt);
    headerLeft.appendChild(metaEl);

    var overdueLabel = showPending ? formatOverdueLabel(clientOverdueDays(debt)) : null;
    if (overdueLabel) {
      var overdueEl = document.createElement("div");
      overdueEl.className = "overdue-badge";
      overdueEl.textContent = "⏰ " + overdueLabel;
      headerLeft.appendChild(overdueEl);
    }

    var valueEl = document.createElement("div");
    valueEl.className = "cuota-value";
    valueEl.textContent = showPending ? formatCurrency(debt.pending) + " pendiente" : "Pagada por completo";

    header.appendChild(headerLeft);
    header.appendChild(valueEl);
    card.appendChild(header);

    var reminderMessage = showPending ? buildDebtReminderMessage(clientName, debt.pending) : null;
    var contactRow = buildClientContactRow(clientName, reminderMessage);
    if (contactRow) card.appendChild(contactRow);

    var addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "btn btn-primary btn-small";
    addBtn.textContent = "➕ Abonar a este cliente";
    addBtn.style.marginTop = "10px";
    addBtn.addEventListener("click", function () {
      resetAbonoForm(clientName);
      abonoForm.scrollIntoView({ behavior: "smooth", block: "start" });
      abonoAmountInput.focus();
    });
    card.appendChild(addBtn);

    var ventasTitle = document.createElement("div");
    ventasTitle.className = "cuota-subtitle";
    ventasTitle.textContent = "Ventas en cuotas (historial)";
    card.appendChild(ventasTitle);
    card.appendChild(buildVentaMiniTable(debt.ventas.slice().sort(function (a, b) { return a.saleDate.localeCompare(b.saleDate); })));

    var abonosTitle = document.createElement("div");
    abonosTitle.className = "cuota-subtitle";
    abonosTitle.textContent = "Abonos registrados";
    card.appendChild(abonosTitle);
    if (debt.abonos.length === 0) {
      var noAbonos = document.createElement("p");
      noAbonos.className = "cuota-section-empty";
      noAbonos.textContent = "Sin abonos registrados todavía.";
      card.appendChild(noAbonos);
    } else {
      debt.abonos.slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).forEach(function (abono) {
        card.appendChild(buildAbonoRow(abono));
      });
    }

    return card;
  }

  // Fecha relevante para agrupar a un cliente al día por mes: la de su último
  // abono (el que lo puso al día), o si no tiene abonos, la de su última venta.
  function clientRelevantDate(debt) {
    var dates = [];
    debt.abonos.forEach(function (a) { if (a.date) dates.push(a.date); });
    if (dates.length === 0) {
      debt.ventas.forEach(function (v) { if (v.saleDate) dates.push(v.saleDate); });
    }
    dates.sort();
    return dates.length > 0 ? dates[dates.length - 1] : todayStamp();
  }

  function renderAbonos() {
    var clients = clientsWithCuotas();
    var totalDebtAll = 0;
    var totalPendingAll = 0;
    var totalAbonadoAll = 0;
    var debtClients = [];
    var paidClients = [];

    clients.forEach(function (name) {
      var debt = getClientDebt(name);
      totalDebtAll += debt.totalDebt;
      totalPendingAll += debt.pending;
      totalAbonadoAll += debt.totalAbonado;
      if (debt.pending > 0) {
        debtClients.push({ name: name, debt: debt });
      } else {
        paidClients.push({ name: name, debt: debt });
      }
    });

    debtClients.sort(function (a, b) { return b.debt.pending - a.debt.pending; });
    paidClients.sort(function (a, b) { return a.name.localeCompare(b.name); });

    abonosEmptyState.classList.toggle("hidden", clients.length !== 0);
    abonosDebtSection.classList.toggle("hidden", clients.length === 0);
    abonosPaidSection.classList.toggle("hidden", clients.length === 0);

    abonosDebtList.innerHTML = "";
    if (debtClients.length === 0 && clients.length > 0) {
      var noDebt = document.createElement("p");
      noDebt.className = "cuota-section-empty";
      noDebt.textContent = "Ningún cliente tiene deuda pendiente.";
      abonosDebtList.appendChild(noDebt);
    }
    debtClients.forEach(function (c) {
      abonosDebtList.appendChild(buildClientDebtCard(c.name, c.debt, true));
    });

    abonosPaidList.innerHTML = "";
    var paidGroups = {};
    var paidGroupOrder = [];
    paidClients.forEach(function (c) {
      var key = monthKey(clientRelevantDate(c.debt));
      if (!paidGroups[key]) {
        paidGroups[key] = [];
        paidGroupOrder.push(key);
      }
      paidGroups[key].push(c);
    });
    paidGroupOrder.sort().reverse();
    paidGroupOrder.forEach(function (key, idx) {
      var groupClients = paidGroups[key];
      groupClients.sort(function (a, b) { return a.name.localeCompare(b.name); });

      var details = document.createElement("details");
      details.className = "month-group";
      if (idx === 0) details.open = true;

      var summary = document.createElement("summary");
      var nameSpan = document.createElement("span");
      nameSpan.className = "month-name";
      nameSpan.textContent = monthLabel(key);
      var metaSpan = document.createElement("span");
      metaSpan.className = "month-meta";
      metaSpan.textContent = groupClients.length + (groupClients.length === 1 ? " cliente al día" : " clientes al día");
      summary.appendChild(nameSpan);
      summary.appendChild(metaSpan);
      details.appendChild(summary);

      groupClients.forEach(function (c) {
        details.appendChild(buildClientDebtCard(c.name, c.debt, false));
      });
      abonosPaidList.appendChild(details);
    });

    totalCuotasValorEl.textContent = formatCurrency(totalDebtAll);
    totalCuotasPendienteEl.textContent = formatCurrency(totalPendingAll);
    totalAbonadoEl.textContent = formatCurrency(totalAbonadoAll);

    refreshKnownNames();
  }

  document.getElementById("export-abonos-csv-btn").addEventListener("click", function () {
    var abonos = loadAbonos().slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    var rows = [["Cliente", "Monto", "Fecha", "Nota"]];
    abonos.forEach(function (a) {
      rows.push([a.clientName, a.amount, a.date, a.note || ""]);
    });
    var csv = rows.map(function (row) { return row.map(csvEscape).join(","); }).join("\n");
    downloadFile("abonos_joyeria_" + todayStamp() + ".csv", "﻿" + csv, "text/csv;charset=utf-8;");
    showToast("Archivo CSV exportado.");
  });


