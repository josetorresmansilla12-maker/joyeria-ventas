"use strict";

  // =========================================================
  // DEUDAS DE CLIENTE — deudas antiguas o acumuladas, registradas como un
  // monto total (sin detallar artículos). Cada una es independiente: tiene
  // su propio saldo y sus propios abonos, sin mezclarse entre sí ni con las
  // ventas en cuotas normales.
  // =========================================================

  var deudaForm = document.getElementById("deuda-form");
  var deudaIdInput = document.getElementById("deuda-id");
  var deudaClientInput = document.getElementById("deuda-client-name");
  var deudaAmountInput = document.getElementById("deuda-amount");
  var deudaPhonePrefixSelect = document.getElementById("deuda-phone-prefix");
  var deudaPhoneInput = document.getElementById("deuda-phone");
  var deudaNotesInput = document.getElementById("deuda-notes");
  var submitDeudaBtn = document.getElementById("submit-deuda-btn");
  var cancelEditDeudaBtn = document.getElementById("cancel-edit-deuda-btn");
  var formTitleDeuda = document.getElementById("form-title-deuda");

  var deudasEmptyState = document.getElementById("deudas-empty-state");
  var deudasDebtSection = document.getElementById("deudas-debt-section");
  var deudasDebtList = document.getElementById("deudas-debt-list");
  var deudasPaidSection = document.getElementById("deudas-paid-section");
  var deudasPaidList = document.getElementById("deudas-paid-list");
  var totalDeudasValorEl = document.getElementById("total-deudas-valor");
  var totalDeudasPendienteEl = document.getElementById("total-deudas-pendiente");
  var totalDeudasAbonadoEl = document.getElementById("total-deudas-abonado");

  function deudaBalance(deuda) {
    var pagado = (deuda.payments || []).reduce(function (sum, p) { return sum + (Number(p.amount) || 0); }, 0);
    return { pagado: pagado, pendiente: Math.max(0, (Number(deuda.amount) || 0) - pagado) };
  }

  function readDeudaPhoneFromForm() {
    var raw = deudaPhoneInput.value.trim();
    if (!raw) return "";
    if (deudaPhonePrefixSelect.value === "otro") return raw;
    return "+569" + raw.replace(/\D/g, "");
  }

  function fillDeudaPhoneFields(phone) {
    var value = String(phone || "");
    if (value.indexOf("+569") === 0) {
      deudaPhonePrefixSelect.value = "+569";
      deudaPhoneInput.value = value.slice(4);
    } else if (value) {
      deudaPhonePrefixSelect.value = "otro";
      deudaPhoneInput.value = value;
    } else {
      deudaPhonePrefixSelect.value = "+569";
      deudaPhoneInput.value = "";
    }
  }

  function clearDeudaErrors() {
    ["deuda-client-name", "deuda-amount"].forEach(function (id) {
      document.getElementById("error-" + id).textContent = "";
      document.getElementById(id).classList.remove("invalid");
    });
  }

  function setDeudaError(fieldId, message) {
    document.getElementById("error-" + fieldId).textContent = message;
    document.getElementById(fieldId).classList.add("invalid");
  }

  function validateDeudaForm(data) {
    clearDeudaErrors();
    var valid = true;
    if (!data.clientName) {
      setDeudaError("deuda-client-name", "Ingresa el nombre del cliente.");
      valid = false;
    }
    if (data.amount === "" || isNaN(data.amount) || Number(data.amount) <= 0) {
      setDeudaError("deuda-amount", "Ingresa un monto válido (mayor a cero).");
      valid = false;
    }
    return valid;
  }

  function resetDeudaForm() {
    deudaForm.reset();
    deudaIdInput.value = "";
    editingDeudaId = null;
    clearDeudaErrors();
    fillDeudaPhoneFields("");
    submitDeudaBtn.textContent = "Registrar deuda";
    formTitleDeuda.textContent = "Agregar deuda de cliente";
    cancelEditDeudaBtn.classList.add("hidden");
  }

  function startEditDeuda(id) {
    var deuda = loadDeudasCliente().find(function (d) { return d.id === id; });
    if (!deuda) return;

    editingDeudaId = id;
    deudaIdInput.value = id;
    deudaClientInput.value = deuda.clientName;
    deudaAmountInput.value = deuda.amount;
    fillDeudaPhoneFields(deuda.phone || "");
    deudaNotesInput.value = deuda.notes || "";

    submitDeudaBtn.textContent = "Guardar cambios";
    formTitleDeuda.textContent = "Editar deuda de cliente";
    cancelEditDeudaBtn.classList.remove("hidden");
    clearDeudaErrors();
    activateTab("ventas");
    deudaForm.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  cancelEditDeudaBtn.addEventListener("click", resetDeudaForm);

  deudaForm.addEventListener("submit", function (e) {
    e.preventDefault();

    var data = {
      clientName: deudaClientInput.value.trim(),
      amount: deudaAmountInput.value,
      phone: readDeudaPhoneFromForm(),
      notes: deudaNotesInput.value.trim() || null
    };

    if (!validateDeudaForm(data)) return;

    var deudas = loadDeudasCliente();

    if (editingDeudaId) {
      var idx = deudas.findIndex(function (d) { return d.id === editingDeudaId; });
      if (idx !== -1) {
        deudas[idx].clientName = data.clientName;
        deudas[idx].amount = Number(data.amount);
        deudas[idx].phone = data.phone;
        deudas[idx].notes = data.notes;
        deudas[idx].lastEditedAt = Date.now();
      }
      showToast("Deuda actualizada.");
    } else {
      deudas.push({
        id: uid(),
        clientName: data.clientName,
        amount: Number(data.amount),
        phone: data.phone,
        notes: data.notes,
        payments: [],
        createdAt: Date.now()
      });
      showToast("Deuda registrada.");
    }

    if (saveDeudasCliente(deudas)) {
      resetDeudaForm();
      renderAll();
    }
  });

  function addDeudaPayment(deudaId, amount, date, note) {
    var deudas = loadDeudasCliente();
    var deuda = deudas.find(function (d) { return d.id === deudaId; });
    if (!deuda) return;
    if (!Array.isArray(deuda.payments)) deuda.payments = [];
    deuda.payments.push({ id: uid(), amount: amount, date: date, note: note || null, createdAt: Date.now() });
    if (saveDeudasCliente(deudas)) {
      renderAll();
      showToast("Abono registrado.");
    }
  }

  function removeDeudaPayment(deudaId, paymentId) {
    if (!confirm("¿Eliminar este abono? El saldo pendiente de la deuda aumentará de nuevo en ese monto.")) return;
    var deudas = loadDeudasCliente();
    var deuda = deudas.find(function (d) { return d.id === deudaId; });
    if (!deuda) return;
    deuda.payments = (deuda.payments || []).filter(function (p) { return p.id !== paymentId; });
    if (saveDeudasCliente(deudas)) {
      renderAll();
      showToast("Abono eliminado.");
    }
  }

  // Fila de teléfono + WhatsApp para una deuda: usa el teléfono ingresado en
  // la propia deuda, o si no tiene, el último que se le conozca al cliente.
  function buildDeudaContactRow(deuda, message) {
    var phone = deuda.phone || getClientPhone(deuda.clientName);
    if (!phone) return null;

    var wrap = document.createElement("div");
    wrap.className = "client-contact-row";

    var phoneEl = document.createElement("span");
    phoneEl.className = "client-phone-text";
    phoneEl.textContent = "📞 " + phone;
    wrap.appendChild(phoneEl);

    var url = whatsappUrl(phone, message);
    if (url) {
      var waLink = document.createElement("a");
      waLink.href = url;
      waLink.target = "_blank";
      waLink.rel = "noopener noreferrer";
      waLink.className = "btn btn-whatsapp btn-small";
      waLink.textContent = message ? "💬 Enviar recordatorio" : "💬 WhatsApp";
      wrap.appendChild(waLink);
    }

    return wrap;
  }

  function buildDeudaPaymentRow(deuda, payment) {
    var row = document.createElement("div");
    row.className = "abono-row";

    var infoWrap = document.createElement("div");
    infoWrap.className = "abono-row-info";
    var amountEl = document.createElement("span");
    amountEl.className = "abono-row-amount";
    amountEl.textContent = formatCurrency(payment.amount);
    var metaEl = document.createElement("span");
    metaEl.className = "abono-row-meta";
    metaEl.textContent = formatDateDisplay(payment.date) + (payment.note ? " · " + payment.note : "");
    infoWrap.appendChild(amountEl);
    infoWrap.appendChild(metaEl);
    row.appendChild(infoWrap);

    var deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger btn-small";
    deleteBtn.textContent = "Eliminar";
    deleteBtn.addEventListener("click", function () { removeDeudaPayment(deuda.id, payment.id); });
    row.appendChild(deleteBtn);

    return row;
  }

  // Mini-formulario inline (oculto por defecto) para registrar un abono
  // directo a esta deuda específica, sin pasar por ningún otro formulario.
  function buildDeudaPaymentForm(deuda) {
    var wrap = document.createElement("div");
    wrap.className = "deuda-payment-form hidden";

    var amountInput = document.createElement("input");
    amountInput.type = "number";
    amountInput.min = "0";
    amountInput.step = "1";
    amountInput.placeholder = "Monto del abono";
    amountInput.className = "deuda-payment-amount";

    var dateInput = document.createElement("input");
    dateInput.type = "date";
    dateInput.value = todayStamp();
    dateInput.className = "deuda-payment-date";

    var noteInput = document.createElement("input");
    noteInput.type = "text";
    noteInput.placeholder = "Nota (opcional)";
    noteInput.className = "deuda-payment-note";

    var saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "btn btn-primary btn-small";
    saveBtn.textContent = "Guardar abono";
    saveBtn.addEventListener("click", function () {
      var amount = Number(amountInput.value);
      if (!amount || amount <= 0) {
        showToast("Ingresa un monto de abono válido.");
        return;
      }
      if (!dateInput.value) {
        showToast("Selecciona una fecha para el abono.");
        return;
      }
      addDeudaPayment(deuda.id, amount, dateInput.value, noteInput.value.trim());
    });

    wrap.appendChild(amountInput);
    wrap.appendChild(dateInput);
    wrap.appendChild(noteInput);
    wrap.appendChild(saveBtn);
    return wrap;
  }

  function buildDeudaCard(deuda, showPending) {
    var balance = deudaBalance(deuda);
    var card = document.createElement("div");
    card.className = "cuota-card";

    var header = document.createElement("div");
    header.className = "cuota-card-header";

    var headerLeft = document.createElement("div");
    var clientEl = document.createElement("div");
    clientEl.className = "cuota-client";
    clientEl.textContent = deuda.clientName;
    headerLeft.appendChild(clientEl);
    var metaEl = document.createElement("div");
    metaEl.className = "cuota-meta";
    metaEl.textContent = "Deuda registrada manualmente · Total: " + formatCurrency(deuda.amount);
    headerLeft.appendChild(metaEl);

    var valueEl = document.createElement("div");
    valueEl.className = "cuota-value";
    valueEl.textContent = showPending ? formatCurrency(balance.pendiente) + " pendiente" : "Pagada por completo";

    header.appendChild(headerLeft);
    header.appendChild(valueEl);
    card.appendChild(header);

    if (deuda.notes) {
      var notesEl = document.createElement("div");
      notesEl.className = "inv-linked-note";
      notesEl.textContent = "Nota: " + deuda.notes;
      card.appendChild(notesEl);
    }

    var reminderMessage = showPending ? buildDebtReminderMessage(deuda.clientName) : null;
    var contactRow = buildDeudaContactRow(deuda, reminderMessage);
    if (contactRow) card.appendChild(contactRow);

    var actions = document.createElement("div");
    actions.className = "inv-card-actions";
    actions.style.marginTop = "10px";

    var paymentForm = showPending ? buildDeudaPaymentForm(deuda) : null;
    if (showPending) {
      var addPaymentBtn = document.createElement("button");
      addPaymentBtn.type = "button";
      addPaymentBtn.className = "btn btn-primary btn-small";
      addPaymentBtn.textContent = "➕ Registrar abono";
      addPaymentBtn.addEventListener("click", function () {
        paymentForm.classList.toggle("hidden");
      });
      actions.appendChild(addPaymentBtn);
    }

    var editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-secondary btn-small";
    editBtn.textContent = "Editar";
    editBtn.addEventListener("click", function () { startEditDeuda(deuda.id); });
    actions.appendChild(editBtn);

    var deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger btn-small";
    deleteBtn.textContent = "Eliminar";
    deleteBtn.addEventListener("click", function () { requestDelete("deudaCliente", deuda.id); });
    actions.appendChild(deleteBtn);

    card.appendChild(actions);
    if (paymentForm) card.appendChild(paymentForm);

    var paymentsTitle = document.createElement("div");
    paymentsTitle.className = "cuota-subtitle";
    paymentsTitle.textContent = "Abonos registrados";
    card.appendChild(paymentsTitle);

    var payments = deuda.payments || [];
    if (payments.length === 0) {
      var noPayments = document.createElement("p");
      noPayments.className = "cuota-section-empty";
      noPayments.textContent = "Sin abonos registrados todavía.";
      card.appendChild(noPayments);
    } else {
      payments.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).forEach(function (p) {
        card.appendChild(buildDeudaPaymentRow(deuda, p));
      });
    }

    return card;
  }

  function renderDeudasCliente() {
    var deudas = loadDeudasCliente();
    var totalAll = 0;
    var pendingAll = 0;
    var paidAll = 0;
    var debtList = [];
    var paidList = [];

    deudas.forEach(function (d) {
      var balance = deudaBalance(d);
      totalAll += Number(d.amount) || 0;
      pendingAll += balance.pendiente;
      paidAll += balance.pagado;
      if (balance.pendiente > 0) debtList.push(d);
      else paidList.push(d);
    });

    debtList.sort(function (a, b) { return deudaBalance(b).pendiente - deudaBalance(a).pendiente; });
    paidList.sort(function (a, b) { return (b.lastEditedAt || b.createdAt || 0) - (a.lastEditedAt || a.createdAt || 0); });

    deudasEmptyState.classList.toggle("hidden", deudas.length !== 0);
    deudasDebtSection.classList.toggle("hidden", debtList.length === 0);
    deudasPaidSection.classList.toggle("hidden", paidList.length === 0);

    deudasDebtList.innerHTML = "";
    debtList.forEach(function (d) { deudasDebtList.appendChild(buildDeudaCard(d, true)); });

    deudasPaidList.innerHTML = "";
    paidList.forEach(function (d) { deudasPaidList.appendChild(buildDeudaCard(d, false)); });

    totalDeudasValorEl.textContent = formatCurrency(totalAll);
    totalDeudasPendienteEl.textContent = formatCurrency(pendingAll);
    totalDeudasAbonadoEl.textContent = formatCurrency(paidAll);

    refreshKnownNames();
  }
