"use strict";

  // =========================================================
  // VENTAS — modelo unificado (contado / cuotas), multi-artículo
  // =========================================================

  var saleForm = document.getElementById("sale-form");
  var saleIdInput = document.getElementById("sale-id");
  var saleDateInput = document.getElementById("sale-date");
  var saleInstallmentsField = document.getElementById("sale-installments-field");
  var saleInstallmentsInput = document.getElementById("sale-installments-count");
  var saleAgreedDateField = document.getElementById("sale-agreed-date-field");
  var saleAgreedDateInput = document.getElementById("sale-agreed-date");
  var buyerNameInput = document.getElementById("buyer-name");
  var buyerPhonePrefixSelect = document.getElementById("buyer-phone-prefix");
  var buyerPhoneInput = document.getElementById("buyer-phone");
  var salePaymentMethodSelect = document.getElementById("sale-payment-method");
  var submitBtn = document.getElementById("submit-btn");
  var cancelEditBtn = document.getElementById("cancel-edit-btn");
  var formTitle = document.getElementById("form-title");
  var addSaleItemBtn = document.getElementById("add-sale-item-btn");
  var saleItemsList = document.getElementById("sale-items-list");
  var saleItemsSubtotalEl = document.getElementById("sale-items-subtotal-value");
  var saleDiscountLineEl = document.getElementById("sale-discount-line");
  var saleDiscountValueEl = document.getElementById("sale-discount-value");
  var saleItemsTotalEl = document.getElementById("sale-items-total-value");
  var discountPercentInput = document.getElementById("discount-percent-input");
  var discountAmountInput = document.getElementById("discount-amount-input");
  var saleStoreNancyBtn = document.getElementById("sale-store-nancy-btn");
  var saleStoreRosaBtn = document.getElementById("sale-store-rosa-btn");

  var monthsWrapper = document.getElementById("ventas-months-wrapper");
  var emptyState = document.getElementById("empty-state");
  var totalVendidoEl = document.getElementById("total-vendido");
  var totalVentasEl = document.getElementById("total-ventas");
  var ventasTotalLabelEl = document.getElementById("ventas-total-label");
  var ventasCountLabelEl = document.getElementById("ventas-count-label");
  var ventasTypeBreakdownEl = document.getElementById("ventas-type-breakdown");
  var ventasFilterSaletypeEl = document.getElementById("ventas-filter-saletype");
  var ventasFilterMethodEl = document.getElementById("ventas-filter-method");
  var ventasFilterFromEl = document.getElementById("ventas-filter-from");
  var ventasFilterToEl = document.getElementById("ventas-filter-to");
  var ventasFilterDatesClearBtn = document.getElementById("ventas-filter-dates-clear");

  // Cada fila del multi-artículo es un objeto: { el, picker, getValues(), loadValues(item) }
  var saleItemRows = [];

  // Si se elige Nancy o Sra Rosa aquí (opcional), todo artículo de la venta
  // que no venga ya del inventario se crea en esa tienda al guardar.
  var saleAddToInventoryStore = null;

  function setSaleStoreButton(store) {
    saleAddToInventoryStore = saleAddToInventoryStore === store ? null : store;
    saleStoreNancyBtn.classList.toggle("active", saleAddToInventoryStore === "nancy");
    saleStoreRosaBtn.classList.toggle("active", saleAddToInventoryStore === "rosa");
  }

  saleStoreNancyBtn.addEventListener("click", function () { setSaleStoreButton("nancy"); });
  saleStoreRosaBtn.addEventListener("click", function () { setSaleStoreButton("rosa"); });

  function paymentMethodLabel(val) {
    var labels = { efectivo: "Efectivo", transferencia: "Transferencia" };
    return labels[val] || "";
  }

  // Con el prefijo +569 se guarda el número ya completo; con "Otro" se respeta
  // tal cual lo escribió la usuaria (por si es fijo, extranjero, etc.).
  function readBuyerPhoneFromForm() {
    var raw = buyerPhoneInput.value.trim();
    if (!raw) return "";
    if (buyerPhonePrefixSelect.value === "otro") return raw;
    return "+569" + raw.replace(/\D/g, "");
  }

  function fillBuyerPhoneFields(phone) {
    var value = String(phone || "");
    if (value.indexOf("+569") === 0) {
      buyerPhonePrefixSelect.value = "+569";
      buyerPhoneInput.value = value.slice(4);
    } else if (value) {
      buyerPhonePrefixSelect.value = "otro";
      buyerPhoneInput.value = value;
    } else {
      buyerPhonePrefixSelect.value = "+569";
      buyerPhoneInput.value = "";
    }
    updateBuyerPhonePlaceholder();
  }

  function updateBuyerPhonePlaceholder() {
    buyerPhoneInput.placeholder = buyerPhonePrefixSelect.value === "otro"
      ? "Ej: +56 2 2345 6789"
      : "Ej: 12345678";
  }

  buyerPhonePrefixSelect.addEventListener("change", updateBuyerPhonePlaceholder);

  // Al escribir un cliente ya conocido, se autocompleta su teléfono guardado.
  buyerNameInput.addEventListener("change", function () {
    if (buyerPhoneInput.value.trim()) return;
    var known = getClientPhone(buyerNameInput.value.trim());
    if (known) fillBuyerPhoneFields(known);
  });

  function getSaleType() {
    var checked = document.querySelector('input[name="sale-type"]:checked');
    return checked ? checked.value : "contado";
  }

  // Valor predeterminado de "fecha de pago pactada": un mes después de la
  // fecha de venta. Solo rellena si el campo está vacío (no pisa lo editado).
  function computeDefaultAgreedDate(saleDateStr) {
    if (!saleDateStr) return "";
    var d = new Date(saleDateStr + "T00:00:00");
    d.setMonth(d.getMonth() + 1);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function maybeDefaultAgreedDate() {
    if (getSaleType() === "cuotas" && !saleAgreedDateInput.value && saleDateInput.value) {
      saleAgreedDateInput.value = computeDefaultAgreedDate(saleDateInput.value);
    }
  }

  function setSaleType(value) {
    var target = value === "cuotas" ? "cuotas" : "contado";
    var input = document.querySelector('input[name="sale-type"][value="' + target + '"]');
    if (input) input.checked = true;
    saleAgreedDateField.classList.toggle("hidden", target !== "cuotas");
    saleInstallmentsField.classList.toggle("hidden", target !== "cuotas");
    maybeDefaultAgreedDate();
  }

  document.querySelectorAll('input[name="sale-type"]').forEach(function (input) {
    input.addEventListener("change", function () {
      var isCuotas = getSaleType() === "cuotas";
      saleAgreedDateField.classList.toggle("hidden", !isCuotas);
      saleInstallmentsField.classList.toggle("hidden", !isCuotas);
      maybeDefaultAgreedDate();
    });
  });

  saleDateInput.addEventListener("change", maybeDefaultAgreedDate);

  // ---------- Descuento ----------

  function getDiscountType() {
    var checked = document.querySelector('input[name="discount-type"]:checked');
    return checked ? checked.value : "none";
  }

  function setDiscountType(value) {
    var target = value === "percent" || value === "amount" ? value : "none";
    var input = document.querySelector('input[name="discount-type"][value="' + target + '"]');
    if (input) input.checked = true;
    discountPercentInput.classList.toggle("hidden", target !== "percent");
    discountAmountInput.classList.toggle("hidden", target !== "amount");
  }

  document.querySelectorAll('input[name="discount-type"]').forEach(function (input) {
    input.addEventListener("change", function () {
      var type = getDiscountType();
      discountPercentInput.classList.toggle("hidden", type !== "percent");
      discountAmountInput.classList.toggle("hidden", type !== "amount");
      updateSaleTotal();
    });
  });
  discountPercentInput.addEventListener("input", updateSaleTotal);
  discountAmountInput.addEventListener("input", updateSaleTotal);

  // Calcula el descuento en $ a partir del tipo elegido, sin dejar que el
  // total final quede negativo (si escriben un monto mayor al subtotal).
  function computeDiscountAmount(subtotal) {
    var type = getDiscountType();
    if (type === "percent") {
      var pct = Number(discountPercentInput.value) || 0;
      pct = Math.min(Math.max(pct, 0), 100);
      return Math.round(subtotal * (pct / 100));
    }
    if (type === "amount") {
      var amt = Number(discountAmountInput.value) || 0;
      return Math.min(Math.max(amt, 0), subtotal);
    }
    return 0;
  }

  function updateSaleTotal() {
    var subtotal = saleItemRows.reduce(function (sum, row) {
      var v = Number(row.getValues().saleValue) || 0;
      return sum + v;
    }, 0);
    var discount = computeDiscountAmount(subtotal);
    var total = Math.max(0, subtotal - discount);

    saleItemsSubtotalEl.textContent = formatCurrency(subtotal);
    saleDiscountLineEl.classList.toggle("hidden", discount <= 0);
    saleDiscountValueEl.textContent = "-" + formatCurrency(discount);
    saleItemsTotalEl.textContent = formatCurrency(total);
  }

  function buildSaleItemRow(index) {
    var rowEl = document.createElement("div");
    rowEl.className = "sale-item-row";

    // --- Row header (label + remove button) ---
    var rowHeader = document.createElement("div");
    rowHeader.className = "sale-item-row-header";

    var rowTitle = document.createElement("span");
    rowTitle.className = "sale-item-row-title";
    rowTitle.textContent = "Artículo " + (index + 1);
    rowHeader.appendChild(rowTitle);

    var removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn btn-danger btn-small";
    removeBtn.textContent = "Quitar";
    rowHeader.appendChild(removeBtn);
    rowEl.appendChild(rowHeader);

    // --- Inventory picker ---
    var invPickerWrap = document.createElement("div");
    invPickerWrap.className = "field inv-picker-field";
    invPickerWrap.style.position = "relative";

    var invLabel = document.createElement("label");
    invLabel.textContent = "¿Del inventario? ";
    var hint = document.createElement("span");
    hint.className = "label-hint";
    hint.textContent = "(opcional)";
    invLabel.appendChild(hint);
    invPickerWrap.appendChild(invLabel);

    var invSearch = document.createElement("input");
    invSearch.type = "text";
    invSearch.className = "item-inv-search";
    invSearch.placeholder = "🔍 Buscar joya del inventario...";
    invSearch.autocomplete = "off";
    invPickerWrap.appendChild(invSearch);

    var invSuggestions = document.createElement("div");
    invSuggestions.className = "item-inv-suggestions inv-suggestions hidden";
    invPickerWrap.appendChild(invSuggestions);

    var invSelected = document.createElement("div");
    invSelected.className = "item-inv-selected inv-selected hidden";

    var invSelectedImg = document.createElement("img");
    invSelectedImg.className = "item-inv-selected-img inv-selected-img";
    invSelectedImg.alt = "";
    invSelected.appendChild(invSelectedImg);

    var invSelectedText = document.createElement("div");
    invSelectedText.className = "inv-selected-text";

    var invSelectedName = document.createElement("span");
    invSelectedName.className = "item-inv-selected-name inv-selected-name";
    var invSelectedNote = document.createElement("span");
    invSelectedNote.className = "inv-selected-note";
    invSelectedNote.textContent = "Se marcará como vendida en el inventario";
    invSelectedText.appendChild(invSelectedName);
    invSelectedText.appendChild(invSelectedNote);
    invSelected.appendChild(invSelectedText);

    var invClearBtn = document.createElement("button");
    invClearBtn.type = "button";
    invClearBtn.className = "item-inv-clear btn btn-secondary btn-small";
    invClearBtn.textContent = "Quitar vínculo";
    invSelected.appendChild(invClearBtn);
    invPickerWrap.appendChild(invSelected);
    rowEl.appendChild(invPickerWrap);

    // --- Tipo de joya ---
    var categoryField = document.createElement("div");
    categoryField.className = "field";
    var categoryLabelEl = document.createElement("label");
    categoryLabelEl.textContent = "Tipo de joya";
    var categorySelect = document.createElement("select");
    categorySelect.className = "item-category";
    JEWEL_TYPES.forEach(function (type) {
      var opt = document.createElement("option");
      opt.value = type;
      opt.textContent = type;
      categorySelect.appendChild(opt);
    });
    categoryField.appendChild(categoryLabelEl);
    categoryField.appendChild(categorySelect);
    rowEl.appendChild(categoryField);

    // --- Otro: especifica (condicional) ---
    var otherField = document.createElement("div");
    otherField.className = "field item-category-other-field hidden";
    var otherLabel = document.createElement("label");
    otherLabel.textContent = "Especifica el tipo de joya";
    var otherInput = document.createElement("input");
    otherInput.type = "text";
    otherInput.className = "item-category-other";
    otherInput.placeholder = "Ej: Broche";
    otherField.appendChild(otherLabel);
    otherField.appendChild(otherInput);
    rowEl.appendChild(otherField);

    categorySelect.addEventListener("change", function () {
      otherField.classList.toggle("hidden", categorySelect.value !== "Otro");
    });

    // --- Modelo ---
    var modeloField = document.createElement("div");
    modeloField.className = "field";
    var modeloLabel = document.createElement("label");
    modeloLabel.textContent = "Modelo";
    var modeloInput = document.createElement("input");
    modeloInput.type = "text";
    modeloInput.className = "item-modelo";
    modeloInput.placeholder = "Ej: Anillo con circonia talla 7";
    modeloField.appendChild(modeloLabel);
    modeloField.appendChild(modeloInput);
    rowEl.appendChild(modeloField);

    // --- Valor ---
    var valueField = document.createElement("div");
    valueField.className = "field";
    var valueLabel = document.createElement("label");
    valueLabel.textContent = "Valor";
    var valueInput = document.createElement("input");
    valueInput.type = "number";
    valueInput.className = "item-value";
    valueInput.placeholder = "Ej: 25000";
    valueInput.min = "0";
    valueInput.step = "1";
    valueField.appendChild(valueLabel);
    valueField.appendChild(valueInput);
    rowEl.appendChild(valueField);

    // --- Fotos del artículo (opcional, se pueden agregar varias) ---
    var photoField = document.createElement("div");
    photoField.className = "field item-photo-field";
    var photoLabel = document.createElement("label");
    photoLabel.textContent = "Fotos del artículo ";
    var photoHint = document.createElement("span");
    photoHint.className = "label-hint";
    photoHint.textContent = "(opcional, puedes agregar más de una)";
    photoLabel.appendChild(photoHint);
    photoField.appendChild(photoLabel);

    var photoButtons = document.createElement("div");
    photoButtons.className = "photo-buttons";

    var captureLabel = document.createElement("label");
    captureLabel.className = "btn btn-outline file-label";
    captureLabel.textContent = "📷 Tomar foto";
    var captureInput = document.createElement("input");
    captureInput.type = "file";
    captureInput.accept = "image/*";
    captureInput.setAttribute("capture", "environment");
    captureInput.className = "hidden item-photo-capture-input";
    captureLabel.appendChild(captureInput);
    photoButtons.appendChild(captureLabel);

    var uploadLabel = document.createElement("label");
    uploadLabel.className = "btn btn-outline file-label";
    uploadLabel.textContent = "🖼️ Subir foto";
    var uploadInput = document.createElement("input");
    uploadInput.type = "file";
    uploadInput.accept = "image/*";
    uploadInput.className = "hidden item-photo-upload-input";
    uploadLabel.appendChild(uploadInput);
    photoButtons.appendChild(uploadLabel);
    photoField.appendChild(photoButtons);

    var photoStrip = document.createElement("div");
    photoStrip.className = "item-photo-strip hidden";
    photoField.appendChild(photoStrip);
    rowEl.appendChild(photoField);

    var photoPicker = createMultiPhotoPickerScoped(rowEl);

    // --- Wire up the inventory picker on the scoped root ---
    var picker = createInventoryPickerScoped(rowEl,
      function (item) {
        categorySelect.value = JEWEL_TYPES.indexOf(item.category) !== -1 ? item.category : "Otro";
        otherField.classList.toggle("hidden", categorySelect.value !== "Otro");
        if (categorySelect.value === "Otro") otherInput.value = item.categoryOther || "";
        if (!modeloInput.value) modeloInput.value = item.modelo || "";
        if (!valueInput.value) valueInput.value = item.saleValue;
        updateSaleTotal();
      },
      function () {
        updateSaleTotal();
      }
    );

    valueInput.addEventListener("input", updateSaleTotal);

    // Remove button handler: renumber remaining rows
    removeBtn.addEventListener("click", function () {
      var idx = saleItemRows.findIndex(function (r) { return r.el === rowEl; });
      if (idx !== -1) {
        picker.clear(true);
        saleItemRows.splice(idx, 1);
        rowEl.remove();
        saleItemRows.forEach(function (r, i) {
          r.el.querySelector(".sale-item-row-title").textContent = "Artículo " + (i + 1);
          r.el.querySelector(".btn-danger").style.display = saleItemRows.length > 1 ? "" : "none";
        });
        updateSaleTotal();
      }
    });

    // hide the remove button if only 1 row
    removeBtn.style.display = "none";

    function getValues() {
      var category = categorySelect.value || "Otro";
      return {
        category: category,
        categoryOther: category === "Otro" ? otherInput.value.trim() : "",
        modelo: modeloInput.value.trim(),
        saleValue: Number(valueInput.value) || 0,
        inventoryId: picker.getId(),
        jewelName: modeloInput.value.trim(),
        photoIds: photoPicker.getPhotoIds()
      };
    }

    function loadValues(item) {
      categorySelect.value = JEWEL_TYPES.indexOf(item.category) !== -1 ? item.category : "Otro";
      otherField.classList.toggle("hidden", categorySelect.value !== "Otro");
      otherInput.value = categorySelect.value === "Otro" ? (item.categoryOther || "") : "";
      modeloInput.value = item.modelo || item.jewelName || "";
      valueInput.value = item.saleValue || "";
      photoPicker.set(itemPhotoIds(item));
      if (item.inventoryId) {
        picker.selectById(item.inventoryId);
      }
      updateSaleTotal();
    }

    function markInvalid(errors) {
      categorySelect.classList.toggle("invalid", !!errors.category);
      otherInput.classList.toggle("invalid", !!errors.categoryOther);
      modeloInput.classList.toggle("invalid", !!errors.modelo);
      valueInput.classList.toggle("invalid", !!errors.saleValue);
    }

    function clearInvalid() {
      categorySelect.classList.remove("invalid");
      otherInput.classList.remove("invalid");
      modeloInput.classList.remove("invalid");
      valueInput.classList.remove("invalid");
    }

    return {
      el: rowEl,
      picker: picker,
      photoPicker: photoPicker,
      getValues: getValues,
      loadValues: loadValues,
      markInvalid: markInvalid,
      clearInvalid: clearInvalid
    };
  }

  function addSaleItemRowToForm(initialData) {
    var row = buildSaleItemRow(saleItemRows.length);
    saleItemRows.push(row);
    saleItemsList.appendChild(row.el);

    if (saleItemRows.length > 1) {
      saleItemRows.forEach(function (r) {
        r.el.querySelector(".btn-danger").style.display = "";
      });
    }

    if (initialData) row.loadValues(initialData);
    updateSaleTotal();
    return row;
  }

  addSaleItemBtn.addEventListener("click", function () {
    addSaleItemRowToForm();
    saleItemRows[saleItemRows.length - 1].el.querySelector(".item-modelo").focus();
  });

  function clearSaleErrors() {
    ["sale-date", "buyer-name", "sale-installments-count"].forEach(function (id) {
      var errEl = document.getElementById("error-" + id);
      var fieldEl = document.getElementById(id);
      if (errEl) errEl.textContent = "";
      if (fieldEl) fieldEl.classList.remove("invalid");
    });
    saleItemRows.forEach(function (row) { row.clearInvalid(); });
  }

  function setSaleError(fieldId, message) {
    var errEl = document.getElementById("error-" + fieldId);
    var fieldEl = document.getElementById(fieldId);
    if (errEl) errEl.textContent = message;
    if (fieldEl) fieldEl.classList.add("invalid");
  }

  function validateSaleForm(date, buyer) {
    clearSaleErrors();
    var valid = true;

    saleItemRows.forEach(function (row) {
      var v = row.getValues();
      var errors = {};
      if (!v.category) errors.category = true;
      if (v.category === "Otro" && !v.categoryOther) errors.categoryOther = true;
      if (!v.modelo) errors.modelo = true;
      if (!v.saleValue || v.saleValue < 0) errors.saleValue = true;
      if (Object.keys(errors).length > 0) {
        row.markInvalid(errors);
        valid = false;
      }
    });

    if (!date) {
      setSaleError("sale-date", "Selecciona la fecha de la venta.");
      valid = false;
    }
    if (!buyer) {
      setSaleError("buyer-name", "Ingresa a quién se le vendió.");
      valid = false;
    }
    if (getSaleType() === "cuotas") {
      var installments = saleInstallmentsInput.value;
      if (installments === "" || isNaN(installments) || Number(installments) < 1) {
        setSaleError("sale-installments-count", "Ingresa un número de cuotas válido (mínimo 1).");
        valid = false;
      }
    }

    return valid;
  }

  function resetSaleForm() {
    saleForm.reset();
    saleIdInput.value = "";
    editingSaleId = null;
    clearSaleErrors();
    salePhotoPicker.set(null);
    setSaleType("contado");
    setDiscountType("none");
    // Clear all item rows
    saleItemRows.forEach(function (r) { r.el.remove(); });
    saleItemRows = [];
    addSaleItemRowToForm();
    submitBtn.textContent = "Agregar venta";
    formTitle.textContent = "Agregar venta";
    cancelEditBtn.classList.add("hidden");
    saleDateInput.value = todayStamp();
    saleAgreedDateInput.value = "";
    saleInstallmentsInput.value = "";
    salePaymentMethodSelect.value = "";
    fillBuyerPhoneFields("");
    saleAddToInventoryStore = null;
    saleStoreNancyBtn.classList.remove("active");
    saleStoreRosaBtn.classList.remove("active");
    updateSaleTotal();
  }

  function startEditSale(id) {
    var sale = loadVentas().find(function (s) {
      return s.id === id;
    });
    if (!sale) return;

    editingSaleId = id;
    saleAddToInventoryStore = null;
    saleStoreNancyBtn.classList.remove("active");
    saleStoreRosaBtn.classList.remove("active");
    saleIdInput.value = id;
    saleDateInput.value = sale.saleDate;
    saleAgreedDateInput.value = sale.agreedPaymentDate || "";
    saleInstallmentsInput.value = sale.installmentsCount || "";
    buyerNameInput.value = sale.buyerName;
    fillBuyerPhoneFields(sale.buyerPhone || "");
    salePaymentMethodSelect.value = sale.paymentMethod || "";
    setSaleType(sale.saleType || "contado");
    salePhotoPicker.set(itemPhotoIds(sale));

    setDiscountType(sale.discountType || "none");
    discountPercentInput.value = sale.discountType === "percent" ? sale.discountValue : "";
    discountAmountInput.value = sale.discountType === "amount" ? sale.discountValue : "";

    saleItemRows.forEach(function (r) { r.el.remove(); });
    saleItemRows = [];

    saleItems(sale).forEach(function (item) {
      addSaleItemRowToForm(item);
    });
    if (saleItemRows.length === 0) addSaleItemRowToForm();
    updateSaleTotal();

    submitBtn.textContent = "Guardar cambios";
    formTitle.textContent = "Editar venta";
    cancelEditBtn.classList.remove("hidden");
    clearSaleErrors();
    activateTab("ventas");
    saleItemsList.querySelector(".item-modelo").focus();
    saleForm.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  cancelEditBtn.addEventListener("click", resetSaleForm);

  saleForm.addEventListener("submit", function (e) {
    e.preventDefault();

    var saleDate = saleDateInput.value;
    var buyerName = buyerNameInput.value.trim();
    var buyerPhone = readBuyerPhoneFromForm();

    if (!validateSaleForm(saleDate, buyerName)) return;

    var items = saleItemRows.map(function (row) { return row.getValues(); });

    // Si se eligió Nancy o Sra Rosa para esta venta, todo artículo que no
    // venga ya del inventario se crea ahí primero, así la venta queda
    // vinculada desde el principio (mismo camino que un artículo elegido del
    // inventario: descuenta stock y suma al historial).
    if (saleAddToInventoryStore) {
      var inventarioForCreate = null;
      items.forEach(function (item) {
        if (item.inventoryId) return;
        if (!inventarioForCreate) inventarioForCreate = loadInventario();
        var newInvItem = {
          id: uid(),
          category: item.category,
          categoryOther: item.categoryOther,
          modelo: item.modelo,
          provider: "",
          store: saleAddToInventoryStore,
          purchaseValue: 0,
          saleValue: item.saleValue,
          stock: 1,
          photoId: itemPhotoIds(item)[0] || null,
          soldUnits: [],
          priceHistory: [],
          createdAt: Date.now()
        };
        inventarioForCreate.push(newInvItem);
        item.inventoryId = newInvItem.id;
      });
      if (inventarioForCreate) saveInventario(inventarioForCreate);
    }

    var subtotal = items.reduce(function (s, i) { return s + (Number(i.saleValue) || 0); }, 0);
    var discountType = getDiscountType();
    var discountValue = discountType === "percent" ? Number(discountPercentInput.value) || 0
      : discountType === "amount" ? Number(discountAmountInput.value) || 0
      : null;
    var discountAmount = computeDiscountAmount(subtotal);
    var totalValue = Math.max(0, subtotal - discountAmount);
    var saleType = getSaleType();

    var sales = loadVentas();
    var savedId = null;
    var oldInvIds = [];

    if (editingSaleId) {
      var idx = sales.findIndex(function (s) { return s.id === editingSaleId; });
      if (idx !== -1) {
        var oldItems = saleItems(sales[idx]);
        oldInvIds = oldItems.map(function (i) { return i.inventoryId; }).filter(Boolean);
        var newInvIds = items.map(function (i) { return i.inventoryId; }).filter(Boolean);
        oldItems.forEach(function (oi) {
          if (oi.inventoryId && newInvIds.indexOf(oi.inventoryId) === -1) {
            restoreInventoryStock(oi.inventoryId, editingSaleId);
          }
        });

        sales[idx].items = items;
        sales[idx].subtotal = subtotal;
        sales[idx].discountType = discountType;
        sales[idx].discountValue = discountValue;
        sales[idx].discountAmount = discountAmount;
        sales[idx].saleValue = totalValue;
        sales[idx].saleType = saleType;
        sales[idx].saleDate = saleDate;
        sales[idx].agreedPaymentDate = saleType === "cuotas" ? (saleAgreedDateInput.value || null) : null;
        sales[idx].installmentsCount = saleType === "cuotas" ? Number(saleInstallmentsInput.value) : null;
        sales[idx].buyerName = buyerName;
        sales[idx].buyerPhone = buyerPhone;
        sales[idx].paymentMethod = salePaymentMethodSelect.value || "";
        sales[idx].photoIds = salePhotoPicker.getPhotoIds();
        sales[idx].lastEditedAt = Date.now();
        savedId = sales[idx].id;
      }
      showToast("Venta actualizada.");
    } else {
      savedId = uid();
      sales.push({
        id: savedId,
        saleType: saleType,
        items: items,
        subtotal: subtotal,
        discountType: discountType,
        discountValue: discountValue,
        discountAmount: discountAmount,
        saleValue: totalValue,
        saleDate: saleDate,
        agreedPaymentDate: saleType === "cuotas" ? (saleAgreedDateInput.value || null) : null,
        installmentsCount: saleType === "cuotas" ? Number(saleInstallmentsInput.value) : null,
        buyerName: buyerName,
        buyerPhone: buyerPhone,
        paymentMethod: salePaymentMethodSelect.value || "",
        photoIds: salePhotoPicker.getPhotoIds(),
        createdAt: Date.now()
      });
      var hasInv = items.some(function (i) { return !!i.inventoryId; });
      showToast(hasInv ? "Venta agregada y artículo(s) descontado(s) del inventario." : "Venta agregada.");
    }

    if (saveVentas(sales)) {
      items.forEach(function (item) {
        if (!item.inventoryId) return;
        if (oldInvIds.indexOf(item.inventoryId) === -1) {
          decrementInventoryStock(item.inventoryId, {
            saleId: savedId,
            buyerName: buyerName,
            value: Number(item.saleValue),
            date: saleDate
          });
        } else {
          updateInventorySoldUnitInfo(item.inventoryId, savedId, {
            buyerName: buyerName,
            value: Number(item.saleValue),
            date: saleDate
          });
        }
      });
      var wasNewSale = !editingSaleId;
      var savedSale = sales.find(function (s) { return s.id === savedId; });
      var photoCommits = [salePhotoPicker.commit()].concat(saleItemRows.map(function (row) { return row.photoPicker.commit(); }));
      Promise.all(photoCommits).then(renderAll);
      resetSaleForm();
      renderAll();
      if (wasNewSale && savedSale) offerSaleReceipt(savedSale);
    }
  });

  function renderVentas() {
    var allSales = loadVentas();
    allSales.sort(function (a, b) {
      return b.saleDate.localeCompare(a.saleDate) || (b.createdAt || 0) - (a.createdAt || 0);
    });

    var saletypeFilter = ventasFilterSaletypeEl ? ventasFilterSaletypeEl.value : "";
    var methodFilter = ventasFilterMethodEl ? ventasFilterMethodEl.value : "";
    var fromFilter = ventasFilterFromEl ? ventasFilterFromEl.value : "";
    var toFilter = ventasFilterToEl ? ventasFilterToEl.value : "";
    ventasFilterDatesClearBtn.classList.toggle("hidden", !fromFilter && !toFilter);

    var sales = allSales.filter(function (s) {
      if (saletypeFilter && (s.saleType || "contado") !== saletypeFilter) return false;
      if (methodFilter === "sin_especificar" && s.paymentMethod) return false;
      if (methodFilter && methodFilter !== "sin_especificar" && s.paymentMethod !== methodFilter) return false;
      if (fromFilter && s.saleDate < fromFilter) return false;
      if (toFilter && s.saleDate > toFilter) return false;
      return true;
    });

    monthsWrapper.innerHTML = "";
    emptyState.classList.toggle("hidden", allSales.length !== 0);

    var currentMonthKey = monthKey(todayStamp());
    var currentMonthTotal = 0;
    var currentMonthCount = 0;
    var currentMonthContado = 0;
    var currentMonthCuotas = 0;
    var groups = [];
    var groupByKey = {};

    sales.forEach(function (sale) {
      if (monthKey(sale.saleDate) === currentMonthKey) {
        currentMonthTotal += Number(sale.saleValue) || 0;
        currentMonthCount += 1;
        if ((sale.saleType || "contado") === "contado") currentMonthContado += Number(sale.saleValue) || 0;
        else currentMonthCuotas += Number(sale.saleValue) || 0;
      }
      var key = monthKey(sale.saleDate);
      if (!groupByKey[key]) {
        groupByKey[key] = { key: key, items: [], total: 0 };
        groups.push(groupByKey[key]);
      }
      groupByKey[key].items.push(sale);
      groupByKey[key].total += Number(sale.saleValue) || 0;
    });

    if (sales.length === 0 && (saletypeFilter || methodFilter || fromFilter || toFilter)) {
      var noMatch = document.createElement("p");
      noMatch.className = "empty-state";
      noMatch.textContent = "No hay ventas que coincidan con los filtros seleccionados.";
      monthsWrapper.appendChild(noMatch);
    }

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

      details.appendChild(buildVentaMiniTable(group.items));
      monthsWrapper.appendChild(details);
    });

    var currentMonthName = monthLabel(currentMonthKey);
    ventasTotalLabelEl.textContent = "Total vendido — " + currentMonthName;
    ventasCountLabelEl.textContent = "Ventas — " + currentMonthName;
    totalVendidoEl.textContent = formatCurrency(currentMonthTotal);
    totalVentasEl.textContent = String(currentMonthCount);

    if (ventasTypeBreakdownEl) {
      if (saletypeFilter || (currentMonthContado === 0 && currentMonthCuotas === 0)) {
        ventasTypeBreakdownEl.textContent = "";
      } else {
        var parts = [];
        if (currentMonthContado > 0) parts.push("Contado: " + formatCurrency(currentMonthContado));
        if (currentMonthCuotas > 0) parts.push("Cuotas: " + formatCurrency(currentMonthCuotas));
        ventasTypeBreakdownEl.textContent = parts.join(" · ");
      }
    }

    refreshKnownNames();
  }

  if (ventasFilterSaletypeEl) ventasFilterSaletypeEl.addEventListener("change", renderVentas);
  if (ventasFilterMethodEl) ventasFilterMethodEl.addEventListener("change", renderVentas);
  if (ventasFilterFromEl) ventasFilterFromEl.addEventListener("change", renderVentas);
  if (ventasFilterToEl) ventasFilterToEl.addEventListener("change", renderVentas);
  ventasFilterDatesClearBtn.addEventListener("click", function () {
    ventasFilterFromEl.value = "";
    ventasFilterToEl.value = "";
    renderVentas();
  });

  function buildVentaTableRow(sale) {
    var tr = document.createElement("tr");

    var tdPhoto = document.createElement("td");
    var salePhotoIds = resolveSalePhotoIds(sale).filter(function (id) { return !!photoCache[id]; });
    var items = saleItems(sale);
    if (salePhotoIds.length > 0) {
      var mainLabel = items.length > 0 ? categoryLabel(items[0]) + (items[0].modelo ? " - " + items[0].modelo : "") : "venta";
      var mainThumbWrap = document.createElement("div");
      mainThumbWrap.className = "item-thumb-wrap";
      var img = document.createElement("img");
      img.src = photoCache[salePhotoIds[0]];
      img.className = "thumb";
      img.alt = "Foto de la venta";
      img.addEventListener("click", function () {
        if (salePhotoIds.length > 1) openPhotoGallery(salePhotoIds, mainLabel);
        else openLightbox(photoCache[salePhotoIds[0]], mainLabel);
      });
      mainThumbWrap.appendChild(img);
      if (salePhotoIds.length > 1) {
        var mainBadge = document.createElement("span");
        mainBadge.className = "item-thumb-badge";
        mainBadge.textContent = "+" + (salePhotoIds.length - 1);
        mainBadge.title = salePhotoIds.length + " fotos";
        mainBadge.addEventListener("click", function (e) {
          e.stopPropagation();
          openPhotoGallery(salePhotoIds, mainLabel);
        });
        mainThumbWrap.appendChild(mainBadge);
      }
      tdPhoto.appendChild(mainThumbWrap);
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
    items.forEach(function (item, i) {
      var nameLine = document.createElement("div");
      nameLine.textContent = (items.length > 1 ? (i + 1) + ". " : "") + categoryLabel(item);
      tdName.appendChild(nameLine);
      var modeloLine = document.createElement("div");
      modeloLine.className = "inv-linked-note";
      modeloLine.textContent = "Modelo: " + (item.modelo || item.jewelName || "—") + (item.inventoryId ? " · Del inventario" : "");
      tdName.appendChild(modeloLine);
      if (items.length > 1) {
        var itemValueLine = document.createElement("div");
        itemValueLine.className = "inv-linked-note";
        itemValueLine.textContent = "Valor: " + formatCurrency(item.saleValue);
        tdName.appendChild(itemValueLine);
      }
      var itemPhotoIdList = itemPhotoIds(item).filter(function (id) { return !!photoCache[id]; });
      if (itemPhotoIdList.length > 0) {
        var itemLabel = categoryLabel(item) + (item.modelo ? " - " + item.modelo : "");
        var thumbWrap = document.createElement("div");
        thumbWrap.className = "item-thumb-wrap";
        var itemPhoto = document.createElement("img");
        itemPhoto.src = photoCache[itemPhotoIdList[0]];
        itemPhoto.className = "item-thumb";
        itemPhoto.alt = "Foto de " + categoryLabel(item);
        itemPhoto.addEventListener("click", function () {
          if (itemPhotoIdList.length > 1) openPhotoGallery(itemPhotoIdList, itemLabel);
          else openLightbox(photoCache[itemPhotoIdList[0]], itemLabel);
        });
        thumbWrap.appendChild(itemPhoto);
        if (itemPhotoIdList.length > 1) {
          var photoBadge = document.createElement("span");
          photoBadge.className = "item-thumb-badge";
          photoBadge.textContent = "+" + (itemPhotoIdList.length - 1);
          photoBadge.title = itemPhotoIdList.length + " fotos";
          photoBadge.addEventListener("click", function (e) {
            e.stopPropagation();
            openPhotoGallery(itemPhotoIdList, itemLabel);
          });
          thumbWrap.appendChild(photoBadge);
        }
        tdName.appendChild(thumbWrap);
      }
    });
    tr.appendChild(tdName);

    var tdBuyer = document.createElement("td");
    tdBuyer.textContent = sale.buyerName;
    if ((sale.saleType || "contado") === "cuotas") {
      var typeLine = document.createElement("div");
      typeLine.className = "inv-linked-note";
      var badge = document.createElement("span");
      badge.className = "saletype-badge";
      badge.textContent = sale.installmentsCount ? "En " + sale.installmentsCount + " cuotas" : "En cuotas";
      typeLine.appendChild(badge);
      tdBuyer.appendChild(typeLine);
    }
    if (sale.paymentMethod) {
      var pmLine = document.createElement("div");
      pmLine.className = "inv-linked-note";
      pmLine.textContent = paymentMethodLabel(sale.paymentMethod);
      tdBuyer.appendChild(pmLine);
    }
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

    return tr;
  }

  function buildVentaMiniTable(sales) {
    var wrap = document.createElement("div");
    wrap.className = "table-wrapper";
    var table = document.createElement("table");
    table.innerHTML =
      "<thead><tr>" +
      "<th>Foto</th><th>Fecha</th><th>Joya</th><th>Vendido a</th>" +
      '<th class="col-value">Valor</th><th class="col-actions">Acciones</th>' +
      "</tr></thead>";
    var tbody = document.createElement("tbody");
    sales.forEach(function (sale) {
      tbody.appendChild(buildVentaTableRow(sale));
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  document.getElementById("export-csv-btn").addEventListener("click", function () {
    var sales = loadVentas().slice().sort(function (a, b) {
      return a.saleDate.localeCompare(b.saleDate);
    });
    var rows = [["Fecha", "Tipo de venta", "Tipo de joya", "Modelo", "Vendido a", "Teléfono", "Método de pago", "Valor artículo", "Subtotal", "Descuento", "Total venta", "Desde inventario"]];
    sales.forEach(function (s) {
      saleItems(s).forEach(function (item, i) {
        rows.push([
          s.saleDate,
          (s.saleType || "contado") === "cuotas" ? "En cuotas" : "De contado",
          categoryLabel(item),
          item.modelo || item.jewelName || "",
          s.buyerName,
          s.buyerPhone || "",
          paymentMethodLabel(s.paymentMethod),
          item.saleValue,
          i === 0 ? (s.subtotal != null ? s.subtotal : s.saleValue) : "",
          i === 0 ? (s.discountAmount || 0) : "",
          i === 0 ? s.saleValue : "",
          item.inventoryId ? "Sí" : "No"
        ]);
      });
    });
    var csv = rows.map(function (row) {
      return row.map(csvEscape).join(",");
    }).join("\n");
    downloadFile("ventas_joyeria_" + todayStamp() + ".csv", "﻿" + csv, "text/csv;charset=utf-8;");
    showToast("Archivo CSV exportado.");
  });


