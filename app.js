(function () {
  "use strict";

  var VENTAS_KEY = "joyeria_ventas_v1";
  var CUOTAS_KEY = "joyeria_cuotas_v1";

  var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

  var editingSaleId = null;
  var editingCuotaId = null;
  var pendingDelete = null; // { type: "venta" | "cuota", id }
  var formPhotoData = null;

  // ---------- Generic helpers ----------

  function uid() {
    return "id_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function todayStamp() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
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
    return dateStr.slice(0, 7);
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

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.add("hidden");
    }, 2500);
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

  // ---------- Storage ----------

  function loadFromStorage(key) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error("No se pudieron leer los datos guardados:", e);
      return [];
    }
  }

  function saveToStorage(key, list) {
    try {
      localStorage.setItem(key, JSON.stringify(list));
      return true;
    } catch (e) {
      console.error("Error al guardar:", e);
      if (e && e.name === "QuotaExceededError") {
        alert("El almacenamiento del navegador está lleno. Usa \"Guardar respaldo (.json)\" para respaldar tus datos y luego borra fotos antiguas para liberar espacio.");
      } else {
        alert("Ocurrió un error al guardar los datos.");
      }
      return false;
    }
  }

  function loadVentas() {
    return loadFromStorage(VENTAS_KEY);
  }
  function saveVentas(list) {
    return saveToStorage(VENTAS_KEY, list);
  }
  function loadCuotas() {
    return loadFromStorage(CUOTAS_KEY);
  }
  function saveCuotas(list) {
    return saveToStorage(CUOTAS_KEY, list);
  }

  // ---------- Tabs ----------

  var tabVentasBtn = document.getElementById("tab-ventas-btn");
  var tabCuotasBtn = document.getElementById("tab-cuotas-btn");
  var tabVentasPanel = document.getElementById("tab-ventas");
  var tabCuotasPanel = document.getElementById("tab-cuotas");

  function activateTab(tab) {
    var isVentas = tab === "ventas";
    tabVentasBtn.classList.toggle("active", isVentas);
    tabCuotasBtn.classList.toggle("active", !isVentas);
    tabVentasPanel.classList.toggle("hidden", !isVentas);
    tabCuotasPanel.classList.toggle("hidden", isVentas);
  }

  tabVentasBtn.addEventListener("click", function () {
    activateTab("ventas");
  });
  tabCuotasBtn.addEventListener("click", function () {
    activateTab("cuotas");
  });

  // ---------- Confirm delete modal (shared) ----------

  var confirmModal = document.getElementById("confirm-modal");
  var confirmDeleteBtn = document.getElementById("confirm-delete-btn");
  var confirmCancelBtn = document.getElementById("confirm-cancel-btn");

  function requestDelete(type, id) {
    pendingDelete = { type: type, id: id };
    confirmModal.classList.remove("hidden");
  }

  function closeConfirmModal() {
    pendingDelete = null;
    confirmModal.classList.add("hidden");
  }

  confirmCancelBtn.addEventListener("click", closeConfirmModal);
  confirmModal.addEventListener("click", function (e) {
    if (e.target === confirmModal) closeConfirmModal();
  });

  confirmDeleteBtn.addEventListener("click", function () {
    if (!pendingDelete) return;

    if (pendingDelete.type === "venta") {
      var ventas = loadVentas().filter(function (s) {
        return s.id !== pendingDelete.id;
      });
      saveVentas(ventas);
      if (editingSaleId === pendingDelete.id) resetSaleForm();
      renderVentas();
    } else if (pendingDelete.type === "cuota") {
      var cuotas = loadCuotas().filter(function (c) {
        return c.id !== pendingDelete.id;
      });
      saveCuotas(cuotas);
      if (editingCuotaId === pendingDelete.id) resetCuotaForm();
      renderCuotas();
    }

    closeConfirmModal();
    showToast("Registro eliminado.");
  });

  // ---------- Photo lightbox ----------

  var photoLightbox = document.getElementById("photo-lightbox");
  var photoLightboxImg = document.getElementById("photo-lightbox-img");
  var photoLightboxClose = document.getElementById("photo-lightbox-close");

  function openLightbox(dataUrl) {
    photoLightboxImg.src = dataUrl;
    photoLightbox.classList.remove("hidden");
  }
  function closeLightbox() {
    photoLightbox.classList.add("hidden");
    photoLightboxImg.src = "";
  }
  photoLightboxClose.addEventListener("click", closeLightbox);
  photoLightbox.addEventListener("click", function (e) {
    if (e.target === photoLightbox) closeLightbox();
  });

  // ---------- Photo capture / compression ----------

  var photoCaptureInput = document.getElementById("photo-capture-input");
  var photoUploadInput = document.getElementById("photo-upload-input");
  var photoPreviewWrap = document.getElementById("photo-preview-wrap");
  var photoPreview = document.getElementById("photo-preview");
  var removePhotoBtn = document.getElementById("remove-photo-btn");

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function (e) {
        var img = new Image();
        img.onload = function () {
          var maxDim = 700;
          var scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          var canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          var ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.6));
        };
        img.onerror = function () {
          reject(new Error("No se pudo leer la imagen."));
        };
        img.src = e.target.result;
      };
      reader.onerror = function () {
        reject(new Error("No se pudo leer el archivo."));
      };
      reader.readAsDataURL(file);
    });
  }

  function setFormPhoto(dataUrl) {
    formPhotoData = dataUrl;
    if (dataUrl) {
      photoPreview.src = dataUrl;
      photoPreviewWrap.classList.remove("hidden");
    } else {
      photoPreview.src = "";
      photoPreviewWrap.classList.add("hidden");
    }
  }

  function handlePhotoFile(file) {
    if (!file) return;
    compressImage(file)
      .then(function (dataUrl) {
        setFormPhoto(dataUrl);
      })
      .catch(function () {
        showToast("No se pudo procesar la foto.");
      });
  }

  photoCaptureInput.addEventListener("change", function (e) {
    handlePhotoFile(e.target.files[0]);
    e.target.value = "";
  });
  photoUploadInput.addEventListener("change", function (e) {
    handlePhotoFile(e.target.files[0]);
    e.target.value = "";
  });
  removePhotoBtn.addEventListener("click", function () {
    setFormPhoto(null);
  });

  // =========================================================
  // VENTAS
  // =========================================================

  var saleForm = document.getElementById("sale-form");
  var saleIdInput = document.getElementById("sale-id");
  var jewelNameInput = document.getElementById("jewel-name");
  var saleValueInput = document.getElementById("sale-value");
  var saleDateInput = document.getElementById("sale-date");
  var buyerNameInput = document.getElementById("buyer-name");
  var submitBtn = document.getElementById("submit-btn");
  var cancelEditBtn = document.getElementById("cancel-edit-btn");
  var formTitle = document.getElementById("form-title");

  var monthsWrapper = document.getElementById("ventas-months-wrapper");
  var emptyState = document.getElementById("empty-state");
  var totalVendidoEl = document.getElementById("total-vendido");
  var totalVentasEl = document.getElementById("total-ventas");

  function clearSaleErrors() {
    ["jewel-name", "sale-value", "sale-date", "buyer-name"].forEach(function (id) {
      document.getElementById("error-" + id).textContent = "";
      document.getElementById(id).classList.remove("invalid");
    });
  }

  function setSaleError(fieldId, message) {
    document.getElementById("error-" + fieldId).textContent = message;
    document.getElementById(fieldId).classList.add("invalid");
  }

  function validateSaleForm(data) {
    clearSaleErrors();
    var valid = true;

    if (!data.jewelName) {
      setSaleError("jewel-name", "Ingresa el nombre de la joya.");
      valid = false;
    }
    if (data.saleValue === "" || isNaN(data.saleValue) || Number(data.saleValue) < 0) {
      setSaleError("sale-value", "Ingresa un valor válido (número positivo).");
      valid = false;
    }
    if (!data.saleDate) {
      setSaleError("sale-date", "Selecciona la fecha de la venta.");
      valid = false;
    }
    if (!data.buyerName) {
      setSaleError("buyer-name", "Ingresa a quién se le vendió.");
      valid = false;
    }

    return valid;
  }

  function resetSaleForm() {
    saleForm.reset();
    saleIdInput.value = "";
    editingSaleId = null;
    clearSaleErrors();
    setFormPhoto(null);
    submitBtn.textContent = "Agregar venta";
    formTitle.textContent = "Agregar venta";
    cancelEditBtn.classList.add("hidden");
    saleDateInput.value = todayStamp();
  }

  function startEditSale(id) {
    var sale = loadVentas().find(function (s) {
      return s.id === id;
    });
    if (!sale) return;

    editingSaleId = id;
    saleIdInput.value = id;
    jewelNameInput.value = sale.jewelName;
    saleValueInput.value = sale.saleValue;
    saleDateInput.value = sale.saleDate;
    buyerNameInput.value = sale.buyerName;
    setFormPhoto(sale.photo || null);

    submitBtn.textContent = "Guardar cambios";
    formTitle.textContent = "Editar venta";
    cancelEditBtn.classList.remove("hidden");
    clearSaleErrors();
    activateTab("ventas");
    jewelNameInput.focus();
    saleForm.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  cancelEditBtn.addEventListener("click", resetSaleForm);

  saleForm.addEventListener("submit", function (e) {
    e.preventDefault();

    var data = {
      jewelName: jewelNameInput.value.trim(),
      saleValue: saleValueInput.value,
      saleDate: saleDateInput.value,
      buyerName: buyerNameInput.value.trim()
    };

    if (!validateSaleForm(data)) return;

    var sales = loadVentas();

    if (editingSaleId) {
      var idx = sales.findIndex(function (s) {
        return s.id === editingSaleId;
      });
      if (idx !== -1) {
        sales[idx].jewelName = data.jewelName;
        sales[idx].saleValue = Number(data.saleValue);
        sales[idx].saleDate = data.saleDate;
        sales[idx].buyerName = data.buyerName;
        sales[idx].photo = formPhotoData || null;
      }
      showToast("Venta actualizada.");
    } else {
      sales.push({
        id: uid(),
        jewelName: data.jewelName,
        saleValue: Number(data.saleValue),
        saleDate: data.saleDate,
        buyerName: data.buyerName,
        photo: formPhotoData || null,
        createdAt: Date.now()
      });
      showToast("Venta agregada.");
    }

    if (saveVentas(sales)) {
      resetSaleForm();
      renderVentas();
    }
  });

  function renderVentas() {
    var sales = loadVentas();
    sales.sort(function (a, b) {
      return b.saleDate.localeCompare(a.saleDate) || (b.createdAt || 0) - (a.createdAt || 0);
    });

    monthsWrapper.innerHTML = "";
    emptyState.classList.toggle("hidden", sales.length !== 0);

    var total = 0;
    var groups = [];
    var groupByKey = {};

    sales.forEach(function (sale) {
      total += Number(sale.saleValue) || 0;
      var key = monthKey(sale.saleDate);
      if (!groupByKey[key]) {
        groupByKey[key] = { key: key, items: [], total: 0 };
        groups.push(groupByKey[key]);
      }
      groupByKey[key].items.push(sale);
      groupByKey[key].total += Number(sale.saleValue) || 0;
    });

    groups.forEach(function (group, index) {
      var details = document.createElement("details");
      details.className = "month-group";
      if (index === 0) details.open = true;

      var summary = document.createElement("summary");
      var nameSpan = document.createElement("span");
      nameSpan.className = "month-name";
      nameSpan.textContent = monthLabel(group.key);
      var metaSpan = document.createElement("span");
      metaSpan.className = "month-meta";
      metaSpan.textContent = group.items.length + (group.items.length === 1 ? " venta · " : " ventas · ") + formatCurrency(group.total);
      summary.appendChild(nameSpan);
      summary.appendChild(metaSpan);
      details.appendChild(summary);

      var wrap = document.createElement("div");
      wrap.className = "table-wrapper";
      var table = document.createElement("table");
      table.innerHTML =
        "<thead><tr>" +
        "<th>Foto</th><th>Fecha</th><th>Joya</th><th>Vendido a</th>" +
        '<th class="col-value">Valor</th><th class="col-actions">Acciones</th>' +
        "</tr></thead>";
      var tbody = document.createElement("tbody");

      group.items.forEach(function (sale) {
        var tr = document.createElement("tr");

        var tdPhoto = document.createElement("td");
        if (sale.photo) {
          var img = document.createElement("img");
          img.src = sale.photo;
          img.className = "thumb";
          img.alt = "Foto de " + sale.jewelName;
          img.addEventListener("click", function () {
            openLightbox(sale.photo);
          });
          tdPhoto.appendChild(img);
        } else {
          var placeholder = document.createElement("span");
          placeholder.className = "thumb-placeholder";
          placeholder.textContent = "💎";
          tdPhoto.appendChild(placeholder);
        }
        tr.appendChild(tdPhoto);

        var tdDate = document.createElement("td");
        tdDate.textContent = formatDateDisplay(sale.saleDate);
        tr.appendChild(tdDate);

        var tdName = document.createElement("td");
        tdName.textContent = sale.jewelName;
        tr.appendChild(tdName);

        var tdBuyer = document.createElement("td");
        tdBuyer.textContent = sale.buyerName;
        tr.appendChild(tdBuyer);

        var tdValue = document.createElement("td");
        tdValue.className = "col-value";
        tdValue.textContent = formatCurrency(sale.saleValue);
        tr.appendChild(tdValue);

        var tdActions = document.createElement("td");
        tdActions.className = "col-actions";
        var actionsWrap = document.createElement("div");
        actionsWrap.className = "row-actions";

        var editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "btn btn-secondary btn-small";
        editBtn.textContent = "Editar";
        editBtn.addEventListener("click", function () {
          startEditSale(sale.id);
        });

        var deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "btn btn-danger btn-small";
        deleteBtn.textContent = "Eliminar";
        deleteBtn.addEventListener("click", function () {
          requestDelete("venta", sale.id);
        });

        actionsWrap.appendChild(editBtn);
        actionsWrap.appendChild(deleteBtn);
        tdActions.appendChild(actionsWrap);
        tr.appendChild(tdActions);

        tbody.appendChild(tr);
      });

      table.appendChild(tbody);
      wrap.appendChild(table);
      details.appendChild(wrap);
      monthsWrapper.appendChild(details);
    });

    totalVendidoEl.textContent = formatCurrency(total);
    totalVentasEl.textContent = String(sales.length);
  }

  document.getElementById("export-csv-btn").addEventListener("click", function () {
    var sales = loadVentas().slice().sort(function (a, b) {
      return a.saleDate.localeCompare(b.saleDate);
    });
    var rows = [["Fecha", "Joya", "Vendido a", "Valor", "Tiene foto"]];
    sales.forEach(function (s) {
      rows.push([s.saleDate, s.jewelName, s.buyerName, s.saleValue, s.photo ? "Sí" : "No"]);
    });
    var csv = rows.map(function (row) {
      return row.map(csvEscape).join(",");
    }).join("\n");
    downloadFile("ventas_joyeria_" + todayStamp() + ".csv", "﻿" + csv, "text/csv;charset=utf-8;");
    showToast("Archivo CSV exportado.");
  });

  // =========================================================
  // CUOTAS
  // =========================================================

  var cuotaForm = document.getElementById("cuota-form");
  var cuotaIdInput = document.getElementById("cuota-id");
  var cuotaClientInput = document.getElementById("cuota-client-name");
  var cuotaValueInput = document.getElementById("cuota-value");
  var cuotaDateInput = document.getElementById("cuota-date");
  var cuotaCountInput = document.getElementById("cuota-count");
  var submitCuotaBtn = document.getElementById("submit-cuota-btn");
  var cancelEditCuotaBtn = document.getElementById("cancel-edit-cuota-btn");
  var formTitleCuota = document.getElementById("form-title-cuota");

  var cuotasList = document.getElementById("cuotas-list");
  var cuotasEmptyState = document.getElementById("cuotas-empty-state");
  var totalCuotasValorEl = document.getElementById("total-cuotas-valor");
  var totalCuotasPendienteEl = document.getElementById("total-cuotas-pendiente");

  function clearCuotaErrors() {
    ["cuota-client-name", "cuota-value", "cuota-date", "cuota-count"].forEach(function (id) {
      document.getElementById("error-" + id).textContent = "";
      document.getElementById(id).classList.remove("invalid");
    });
  }

  function setCuotaError(fieldId, message) {
    document.getElementById("error-" + fieldId).textContent = message;
    document.getElementById(fieldId).classList.add("invalid");
  }

  function validateCuotaForm(data) {
    clearCuotaErrors();
    var valid = true;

    if (!data.clientName) {
      setCuotaError("cuota-client-name", "Ingresa el nombre del cliente.");
      valid = false;
    }
    if (data.saleValue === "" || isNaN(data.saleValue) || Number(data.saleValue) < 0) {
      setCuotaError("cuota-value", "Ingresa un valor válido (número positivo).");
      valid = false;
    }
    if (!data.saleDate) {
      setCuotaError("cuota-date", "Selecciona la fecha de la venta.");
      valid = false;
    }
    if (data.numInstallments === "" || isNaN(data.numInstallments) || Number(data.numInstallments) < 1) {
      setCuotaError("cuota-count", "Ingresa un número de cuotas válido (mínimo 1).");
      valid = false;
    }

    return valid;
  }

  function resetCuotaForm() {
    cuotaForm.reset();
    cuotaIdInput.value = "";
    editingCuotaId = null;
    clearCuotaErrors();
    submitCuotaBtn.textContent = "Agregar venta en cuotas";
    formTitleCuota.textContent = "Agregar venta en cuotas";
    cancelEditCuotaBtn.classList.add("hidden");
    cuotaDateInput.value = todayStamp();
  }

  function resizeInstallments(installments, newLen) {
    var filledCount = installments.filter(function (i) {
      return !!i.date;
    }).length;
    var targetLen = Math.max(newLen, filledCount);
    var result = installments.slice(0, targetLen);
    while (result.length < targetLen) {
      result.push({ date: null });
    }
    return result;
  }

  function startEditCuota(id) {
    var cuota = loadCuotas().find(function (c) {
      return c.id === id;
    });
    if (!cuota) return;

    editingCuotaId = id;
    cuotaIdInput.value = id;
    cuotaClientInput.value = cuota.clientName;
    cuotaValueInput.value = cuota.saleValue;
    cuotaDateInput.value = cuota.saleDate;
    cuotaCountInput.value = cuota.installments.length;

    submitCuotaBtn.textContent = "Guardar cambios";
    formTitleCuota.textContent = "Editar venta en cuotas";
    cancelEditCuotaBtn.classList.remove("hidden");
    clearCuotaErrors();
    activateTab("cuotas");
    cuotaClientInput.focus();
    cuotaForm.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  cancelEditCuotaBtn.addEventListener("click", resetCuotaForm);

  cuotaForm.addEventListener("submit", function (e) {
    e.preventDefault();

    var data = {
      clientName: cuotaClientInput.value.trim(),
      saleValue: cuotaValueInput.value,
      saleDate: cuotaDateInput.value,
      numInstallments: cuotaCountInput.value
    };

    if (!validateCuotaForm(data)) return;

    var cuotas = loadCuotas();
    var newLen = Number(data.numInstallments);

    if (editingCuotaId) {
      var idx = cuotas.findIndex(function (c) {
        return c.id === editingCuotaId;
      });
      if (idx !== -1) {
        cuotas[idx].clientName = data.clientName;
        cuotas[idx].saleValue = Number(data.saleValue);
        cuotas[idx].saleDate = data.saleDate;
        cuotas[idx].installments = resizeInstallments(cuotas[idx].installments, newLen);
      }
      showToast("Venta en cuotas actualizada.");
    } else {
      var installments = [];
      for (var i = 0; i < newLen; i++) {
        installments.push({ date: null });
      }
      cuotas.push({
        id: uid(),
        clientName: data.clientName,
        saleValue: Number(data.saleValue),
        saleDate: data.saleDate,
        installments: installments,
        createdAt: Date.now()
      });
      showToast("Venta en cuotas agregada.");
    }

    if (saveCuotas(cuotas)) {
      resetCuotaForm();
      renderCuotas();
    }
  });

  function updateInstallmentDate(cuotaId, index, dateValue) {
    var cuotas = loadCuotas();
    var cuota = cuotas.find(function (c) {
      return c.id === cuotaId;
    });
    if (!cuota || !cuota.installments[index]) return;
    cuota.installments[index].date = dateValue || null;
    if (saveCuotas(cuotas)) {
      renderCuotas();
    }
  }

  function renderCuotas() {
    var cuotas = loadCuotas();
    cuotas.sort(function (a, b) {
      return b.saleDate.localeCompare(a.saleDate) || (b.createdAt || 0) - (a.createdAt || 0);
    });

    cuotasList.innerHTML = "";
    cuotasEmptyState.classList.toggle("hidden", cuotas.length !== 0);

    var totalValor = 0;
    var totalPendiente = 0;

    cuotas.forEach(function (cuota) {
      totalValor += Number(cuota.saleValue) || 0;

      var perInstallment = cuota.saleValue / cuota.installments.length;
      var paidCount = cuota.installments.filter(function (i) {
        return !!i.date;
      }).length;
      var pendingAmount = (cuota.installments.length - paidCount) * perInstallment;
      totalPendiente += pendingAmount;

      var card = document.createElement("div");
      card.className = "cuota-card";

      var header = document.createElement("div");
      header.className = "cuota-card-header";

      var headerLeft = document.createElement("div");
      var clientEl = document.createElement("div");
      clientEl.className = "cuota-client";
      clientEl.textContent = cuota.clientName;
      var metaEl = document.createElement("div");
      metaEl.className = "cuota-meta";
      metaEl.textContent = "Venta: " + formatDateDisplay(cuota.saleDate);
      headerLeft.appendChild(clientEl);
      headerLeft.appendChild(metaEl);

      var valueEl = document.createElement("div");
      valueEl.className = "cuota-value";
      valueEl.textContent = formatCurrency(cuota.saleValue);

      header.appendChild(headerLeft);
      header.appendChild(valueEl);
      card.appendChild(header);

      var progress = document.createElement("div");
      progress.className = "cuota-progress";
      progress.textContent = paidCount + " de " + cuota.installments.length + " cuotas pagadas · " + formatCurrency(perInstallment) + " c/u" + (pendingAmount > 0 ? " · Falta por cobrar: " + formatCurrency(pendingAmount) : " · Pagada completa");
      var progressBar = document.createElement("div");
      progressBar.className = "progress-bar";
      var progressFill = document.createElement("div");
      progressFill.className = "progress-bar-fill";
      progressFill.style.width = (cuota.installments.length ? Math.round((paidCount / cuota.installments.length) * 100) : 0) + "%";
      progressBar.appendChild(progressFill);
      progress.appendChild(progressBar);
      card.appendChild(progress);

      var installmentsList = document.createElement("div");
      installmentsList.className = "installments-list";

      cuota.installments.forEach(function (installment, index) {
        var row = document.createElement("div");
        row.className = "installment-row";

        var label = document.createElement("span");
        label.className = "installment-label";
        label.textContent = "Cuota " + (index + 1);
        row.appendChild(label);

        var dateInput = document.createElement("input");
        dateInput.type = "date";
        dateInput.value = installment.date || "";
        dateInput.addEventListener("change", function () {
          updateInstallmentDate(cuota.id, index, dateInput.value);
        });
        row.appendChild(dateInput);

        var status = document.createElement("span");
        status.className = "installment-status " + (installment.date ? "paid" : "pending");
        status.textContent = installment.date ? "Pagada" : "Pendiente";
        row.appendChild(status);

        installmentsList.appendChild(row);
      });

      card.appendChild(installmentsList);

      var actions = document.createElement("div");
      actions.className = "cuota-actions";

      var editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-secondary btn-small";
      editBtn.textContent = "Editar datos";
      editBtn.addEventListener("click", function () {
        startEditCuota(cuota.id);
      });

      var deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "btn btn-danger btn-small";
      deleteBtn.textContent = "Eliminar";
      deleteBtn.addEventListener("click", function () {
        requestDelete("cuota", cuota.id);
      });

      actions.appendChild(editBtn);
      actions.appendChild(deleteBtn);
      card.appendChild(actions);

      cuotasList.appendChild(card);
    });

    totalCuotasValorEl.textContent = formatCurrency(totalValor);
    totalCuotasPendienteEl.textContent = formatCurrency(totalPendiente);
  }

  document.getElementById("export-cuotas-csv-btn").addEventListener("click", function () {
    var cuotas = loadCuotas().slice().sort(function (a, b) {
      return a.saleDate.localeCompare(b.saleDate);
    });
    var rows = [["Cliente", "Valor venta", "Fecha venta", "N° cuotas", "Cuotas pagadas", "Fechas de pago"]];
    cuotas.forEach(function (c) {
      var paidCount = c.installments.filter(function (i) {
        return !!i.date;
      }).length;
      var dates = c.installments.map(function (i) {
        return i.date || "pendiente";
      }).join("; ");
      rows.push([c.clientName, c.saleValue, c.saleDate, c.installments.length, paidCount, dates]);
    });
    var csv = rows.map(function (row) {
      return row.map(csvEscape).join(",");
    }).join("\n");
    downloadFile("cuotas_joyeria_" + todayStamp() + ".csv", "﻿" + csv, "text/csv;charset=utf-8;");
    showToast("Archivo CSV exportado.");
  });

  // =========================================================
  // Respaldo combinado (Guardar / Importar)
  // =========================================================

  document.getElementById("save-backup-btn").addEventListener("click", function () {
    var backup = {
      ventas: loadVentas(),
      cuotas: loadCuotas(),
      exportedAt: new Date().toISOString()
    };
    downloadFile("joyeria_respaldo_" + todayStamp() + ".json", JSON.stringify(backup, null, 2), "application/json");
    showToast("Respaldo guardado en el computador.");
  });

  document.getElementById("import-file-input").addEventListener("change", function (e) {
    var file = e.target.files[0];
    if (!file) return;

    var reader = new FileReader();
    reader.onload = function (evt) {
      try {
        var imported = JSON.parse(evt.target.result);
        var importedVentas = [];
        var importedCuotas = [];

        if (Array.isArray(imported)) {
          importedVentas = imported;
        } else if (imported && typeof imported === "object") {
          if (Array.isArray(imported.ventas)) importedVentas = imported.ventas;
          if (Array.isArray(imported.cuotas)) importedCuotas = imported.cuotas;
        } else {
          throw new Error("Formato inválido");
        }

        var validVentas = importedVentas.every(function (item) {
          return item && typeof item.jewelName === "string" && typeof item.saleDate === "string";
        });
        var validCuotas = importedCuotas.every(function (item) {
          return item && typeof item.clientName === "string" && typeof item.saleDate === "string" && Array.isArray(item.installments);
        });
        if (!validVentas || !validCuotas) throw new Error("Formato inválido");

        var existingVentas = loadVentas();
        var existingVentaIds = new Set(existingVentas.map(function (s) { return s.id; }));
        importedVentas.forEach(function (item) {
          if (!item.id || existingVentaIds.has(item.id)) item.id = uid();
          if (!item.createdAt) item.createdAt = Date.now();
          if (item.photo === undefined) item.photo = null;
          existingVentaIds.add(item.id);
        });

        var existingCuotas = loadCuotas();
        var existingCuotaIds = new Set(existingCuotas.map(function (c) { return c.id; }));
        importedCuotas.forEach(function (item) {
          if (!item.id || existingCuotaIds.has(item.id)) item.id = uid();
          if (!item.createdAt) item.createdAt = Date.now();
          existingCuotaIds.add(item.id);
        });

        var mergedVentas = existingVentas.concat(importedVentas);
        var mergedCuotas = existingCuotas.concat(importedCuotas);

        var okVentas = saveVentas(mergedVentas);
        var okCuotas = saveCuotas(mergedCuotas);

        if (okVentas && okCuotas) {
          renderVentas();
          renderCuotas();
          showToast("Se importaron " + importedVentas.length + " venta(s) y " + importedCuotas.length + " cuota(s).");
        }
      } catch (err) {
        alert("No se pudo importar el archivo. Asegúrate de que sea un respaldo válido (.json) exportado desde esta misma app.");
        console.error(err);
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsText(file);
  });

  // ---------- Init ----------

  saleDateInput.value = todayStamp();
  cuotaDateInput.value = todayStamp();
  renderVentas();
  renderCuotas();
})();
