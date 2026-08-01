"use strict";

  // =========================================================
  // INVENTARIO — separado por tienda (Nancy / Sra Rosa)
  // =========================================================

  var invForm = document.getElementById("inv-form");
  var invIdInput = document.getElementById("inv-id");
  var invCategorySelect = document.getElementById("inv-category");
  var invCategoryOtherField = document.getElementById("inv-category-other-field");
  var invCategoryOtherInput = document.getElementById("inv-category-other");
  var invModeloInput = document.getElementById("inv-modelo");
  var invProviderInput = document.getElementById("inv-provider");
  var invPurchaseInput = document.getElementById("inv-purchase");
  var invSaleInput = document.getElementById("inv-sale");
  var invStockInput = document.getElementById("inv-stock");
  var submitInvBtn = document.getElementById("submit-inv-btn");
  var cancelEditInvBtn = document.getElementById("cancel-edit-inv-btn");
  var formTitleInv = document.getElementById("form-title-inv");
  var invTableTitle = document.getElementById("inv-table-title");

  var invStoreNancyBtn = document.getElementById("inv-store-nancy-btn");
  var invStoreRosaBtn = document.getElementById("inv-store-rosa-btn");

  var invFilterInput = document.getElementById("inv-filter-input");
  var invSortSelect = document.getElementById("inv-sort-select");
  var invStaleSummary = document.getElementById("inv-stale-summary");
  var invEmptyState = document.getElementById("inv-empty-state");
  var invStockSection = document.getElementById("inv-stock-section");
  var invStockList = document.getElementById("inv-stock-list");
  var invStockEmpty = document.getElementById("inv-stock-empty");
  var invStockTotal = document.getElementById("inv-stock-total");
  var invSoldSection = document.getElementById("inv-sold-section");
  var invSoldList = document.getElementById("inv-sold-list");
  var invSoldEmpty = document.getElementById("inv-sold-empty");
  var invSoldTotal = document.getElementById("inv-sold-total");

  JEWEL_TYPES.forEach(function (type) {
    var opt = document.createElement("option");
    opt.value = type;
    opt.textContent = type;
    invCategorySelect.appendChild(opt);
  });

  invCategorySelect.addEventListener("change", function () {
    invCategoryOtherField.classList.toggle("hidden", invCategorySelect.value !== "Otro");
  });

  function storeLabel(store) {
    return store === "rosa" ? "Sra Rosa" : "Nancy";
  }

  function invItemLabel(item) {
    return categoryLabel(item) + (item.modelo ? " - " + item.modelo : "");
  }

  // Días desde el último movimiento de un artículo: la venta más reciente de
  // alguna de sus unidades, o si nunca se ha vendido nada, desde que se
  // incorporó al inventario. Sirve para detectar joyas "dormidas" en stock,
  // sin importar cuántas unidades queden (útil también para piezas únicas).
  function daysSinceLastMovement(item) {
    var lastTimestamp = Number(item.createdAt) || 0;
    (item.soldUnits || []).forEach(function (unit) {
      if (!unit.date) return;
      var unitTime = new Date(unit.date + "T00:00:00").getTime();
      if (unitTime > lastTimestamp) lastTimestamp = unitTime;
    });
    if (!lastTimestamp) return null;
    return Math.floor((Date.now() - lastTimestamp) / (1000 * 60 * 60 * 24));
  }

  function setInvStore(store) {
    showInvStoreContent();
    currentInvStore = store === "rosa" ? "rosa" : "nancy";
    invStoreNancyBtn.classList.toggle("active", currentInvStore === "nancy");
    invStoreRosaBtn.classList.toggle("active", currentInvStore === "rosa");
    invTableTitle.textContent = "Inventario " + storeLabel(currentInvStore);
    if (!editingInvId) {
      formTitleInv.textContent = "Agregar artículo al inventario " + storeLabel(currentInvStore);
    }
    updateInvPendingStoreField();
    renderInventario();
  }

  invStoreNancyBtn.addEventListener("click", function () { setInvStore("nancy"); });
  invStoreRosaBtn.addEventListener("click", function () { setInvStore("rosa"); });

  function clearInvErrors() {
    ["inv-category-other", "inv-modelo", "inv-purchase", "inv-sale", "inv-stock"].forEach(function (id) {
      document.getElementById("error-" + id).textContent = "";
      document.getElementById(id).classList.remove("invalid");
    });
  }

  function setInvError(fieldId, message) {
    document.getElementById("error-" + fieldId).textContent = message;
    document.getElementById(fieldId).classList.add("invalid");
  }

  function validateInvForm(data) {
    clearInvErrors();
    var valid = true;

    if (data.category === "Otro" && !data.categoryOther) {
      setInvError("inv-category-other", "Especifica el tipo de joya.");
      valid = false;
    }
    if (!data.modelo) {
      setInvError("inv-modelo", "Ingresa el modelo del artículo.");
      valid = false;
    }
    if (data.purchaseValue === "" || isNaN(data.purchaseValue) || Number(data.purchaseValue) < 0) {
      setInvError("inv-purchase", "Ingresa un valor de compra válido.");
      valid = false;
    }
    if (data.saleValue === "" || isNaN(data.saleValue) || Number(data.saleValue) < 0) {
      setInvError("inv-sale", "Ingresa un valor de venta válido.");
      valid = false;
    }
    if (data.stock === "" || isNaN(data.stock) || Number(data.stock) < 0) {
      setInvError("inv-stock", "Ingresa una cantidad de stock válida.");
      valid = false;
    }

    return valid;
  }

  function resetInvForm() {
    invForm.reset();
    invIdInput.value = "";
    editingInvId = null;
    currentPendingPhotoEntryId = null;
    updateInvPendingStoreField();
    clearInvErrors();
    invCategoryOtherField.classList.add("hidden");
    invPhotoPicker.set(null);
    submitInvBtn.textContent = "Agregar al inventario";
    formTitleInv.textContent = "Agregar artículo al inventario " + storeLabel(currentInvStore);
    cancelEditInvBtn.classList.add("hidden");
  }

  function startEditInv(id) {
    var item = loadInventario().find(function (i) {
      return i.id === id;
    });
    if (!item) return;

    editingInvId = id;
    currentPendingPhotoEntryId = null;
    invIdInput.value = id;
    invCategorySelect.value = JEWEL_TYPES.indexOf(item.category) !== -1 ? item.category : "Otro";
    invCategoryOtherField.classList.toggle("hidden", invCategorySelect.value !== "Otro");
    invCategoryOtherInput.value = invCategorySelect.value === "Otro" ? (item.categoryOther || "") : "";
    invModeloInput.value = item.modelo || "";
    invProviderInput.value = item.provider || "";
    invPurchaseInput.value = item.purchaseValue;
    invSaleInput.value = item.saleValue;
    invStockInput.value = item.stock != null ? item.stock : 0;
    invPhotoPicker.set(item.photoId || null);

    submitInvBtn.textContent = "Guardar cambios";
    formTitleInv.textContent = "Editar artículo";
    cancelEditInvBtn.classList.remove("hidden");
    clearInvErrors();
    setInvStore(item.store || "nancy");
    activateTab("inventario");
    invModeloInput.focus();
    invForm.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  cancelEditInvBtn.addEventListener("click", function () {
    var wasAssigningPendingPhoto = !!currentPendingPhotoEntryId;
    resetInvForm();
    if (wasAssigningPendingPhoto) showInvPendingPhotosPanel();
  });

  invForm.addEventListener("submit", function (e) {
    e.preventDefault();

    var data = {
      category: invCategorySelect.value || "Otro",
      categoryOther: invCategorySelect.value === "Otro" ? invCategoryOtherInput.value.trim() : "",
      modelo: invModeloInput.value.trim(),
      provider: invProviderInput.value.trim(),
      purchaseValue: invPurchaseInput.value,
      saleValue: invSaleInput.value,
      stock: invStockInput.value
    };

    if (!validateInvForm(data)) return;

    var inventario = loadInventario();

    if (editingInvId) {
      var idx = inventario.findIndex(function (i) {
        return i.id === editingInvId;
      });
      if (idx !== -1) {
        var newSaleValue = Number(data.saleValue);
        if (Number(inventario[idx].saleValue) !== newSaleValue) {
          if (!Array.isArray(inventario[idx].priceHistory)) inventario[idx].priceHistory = [];
          inventario[idx].priceHistory.push({
            date: todayStamp(),
            oldValue: Number(inventario[idx].saleValue) || 0,
            newValue: newSaleValue
          });
        }
        inventario[idx].category = data.category;
        inventario[idx].categoryOther = data.categoryOther;
        inventario[idx].modelo = data.modelo;
        inventario[idx].provider = data.provider;
        inventario[idx].purchaseValue = Number(data.purchaseValue);
        inventario[idx].saleValue = newSaleValue;
        inventario[idx].stock = Number(data.stock);
        inventario[idx].photoId = invPhotoPicker.getPhotoId();
      }
      showToast("Artículo actualizado.");
    } else {
      inventario.push({
        id: uid(),
        category: data.category,
        categoryOther: data.categoryOther,
        modelo: data.modelo,
        provider: data.provider,
        store: currentInvStore,
        purchaseValue: Number(data.purchaseValue),
        saleValue: Number(data.saleValue),
        stock: Number(data.stock),
        photoId: invPhotoPicker.getPhotoId(),
        soldUnits: [],
        priceHistory: [],
        createdAt: Date.now()
      });
      showToast("Artículo agregado al inventario " + storeLabel(currentInvStore) + ".");
    }

    if (saveInventario(inventario)) {
      invPhotoPicker.commit().then(renderAll);
      var wasAssigningPendingPhoto = !!currentPendingPhotoEntryId;
      if (currentPendingPhotoEntryId) {
        removePendingPhotoEntry(currentPendingPhotoEntryId);
        renderPendingPhotos();
      }
      resetInvForm();
      renderAll();
      if (wasAssigningPendingPhoto) showInvPendingPhotosPanel();
    }
  });

  function markItemSoldManually(id) {
    var inventario = loadInventario();
    var item = inventario.find(function (i) {
      return i.id === id;
    });
    if (!item || (Number(item.stock) || 0) <= 0) return;
    if (!Array.isArray(item.soldUnits)) item.soldUnits = [];
    item.stock = Number(item.stock) - 1;
    item.soldUnits.push({
      id: uid(),
      saleId: null,
      buyerName: null,
      date: todayStamp(),
      value: Number(item.saleValue) || 0
    });
    if (saveInventario(inventario)) {
      renderAll();
      showToast("Unidad marcada como vendida.");
    }
  }

  function returnSoldUnitToStock(invId, unitId) {
    var inventario = loadInventario();
    var item = inventario.find(function (i) { return i.id === invId; });
    if (!item || !Array.isArray(item.soldUnits)) return;
    var idx = item.soldUnits.findIndex(function (u) { return u.id === unitId; });
    if (idx === -1) return;
    item.soldUnits.splice(idx, 1);
    item.stock = (Number(item.stock) || 0) + 1;
    if (saveInventario(inventario)) {
      renderAll();
      showToast("Unidad devuelta al stock.");
    }
  }

  // Historial de precio de venta de un artículo: se arma solo cuando se edita
  // el valor de venta, para detectar si un artículo se ha rebajado varias
  // veces y el margen se está erosionando sin que se note.
  function buildPriceHistoryDetails(item) {
    var details = document.createElement("details");
    details.className = "price-history";

    var summary = document.createElement("summary");
    var changes = item.priceHistory.length;
    summary.textContent = "📉 Historial de precio (" + changes + (changes === 1 ? " cambio)" : " cambios)");
    details.appendChild(summary);

    var list = document.createElement("div");
    list.className = "price-history-list";
    item.priceHistory.slice().reverse().forEach(function (entry) {
      var row = document.createElement("div");
      row.className = "price-history-row";
      row.textContent = formatDateDisplay(entry.date) + ": " + formatCurrency(entry.oldValue) + " → " + formatCurrency(entry.newValue);
      list.appendChild(row);
    });
    details.appendChild(list);

    return details;
  }

  // Agrega una foto a un artículo que quedó sin foto al ingresarlo, sin pasar
  // por "Editar" — comprime igual que el resto de las fotos de la app.
  function addPhotoToInvItem(itemId, file) {
    compressImage(file).then(function (dataUrl) {
      var photoId = uid();
      photoCache[photoId] = dataUrl;
      return savePhotoToDb(photoId, dataUrl).then(function () {
        var inventario = loadInventario();
        var item = inventario.find(function (i) { return i.id === itemId; });
        if (!item) return;
        item.photoId = photoId;
        if (saveInventario(inventario)) {
          renderAll();
          showToast("Foto agregada.");
        }
      });
    }).catch(function () {
      showToast("No se pudo procesar la foto.");
    });
  }

  function buildInvCard(item) {
    var card = document.createElement("div");
    card.className = "inv-card";

    var cardPhotoUrl = photoUrlOf(item);
    if (cardPhotoUrl) {
      var img = document.createElement("img");
      img.src = cardPhotoUrl;
      img.className = "inv-card-thumb";
      img.alt = "Foto de " + invItemLabel(item);
      img.addEventListener("click", function () {
        openLightbox(cardPhotoUrl, invItemLabel(item));
      });
      card.appendChild(img);
    } else {
      var placeholderWrap = document.createElement("div");
      placeholderWrap.className = "inv-card-placeholder-wrap";

      var ph = document.createElement("span");
      ph.className = "inv-card-placeholder";
      ph.textContent = "💎";
      placeholderWrap.appendChild(ph);

      var addPhotoInput = document.createElement("input");
      addPhotoInput.type = "file";
      addPhotoInput.accept = "image/*";
      addPhotoInput.className = "hidden";
      addPhotoInput.addEventListener("change", function (e) {
        var file = e.target.files[0];
        e.target.value = "";
        if (file) addPhotoToInvItem(item.id, file);
      });

      var addPhotoBtn = document.createElement("button");
      addPhotoBtn.type = "button";
      addPhotoBtn.className = "inv-card-add-photo-btn";
      addPhotoBtn.setAttribute("aria-label", "Agregar foto a este artículo");
      addPhotoBtn.title = "Agregar foto";
      addPhotoBtn.textContent = "+";
      addPhotoBtn.addEventListener("click", function () {
        addPhotoInput.click();
      });

      placeholderWrap.appendChild(addPhotoBtn);
      placeholderWrap.appendChild(addPhotoInput);
      card.appendChild(placeholderWrap);
    }

    var body = document.createElement("div");
    body.className = "inv-card-body";

    var nameEl = document.createElement("div");
    nameEl.className = "inv-card-name";
    nameEl.textContent = invItemLabel(item);
    body.appendChild(nameEl);

    if (item.provider) {
      var providerEl = document.createElement("div");
      providerEl.className = "inv-provider-note";
      providerEl.textContent = "Proveedor: " + item.provider;
      body.appendChild(providerEl);
    }

    var margin = Number(item.saleValue) - Number(item.purchaseValue);
    var valuesEl = document.createElement("div");
    valuesEl.className = "inv-card-values";
    valuesEl.textContent =
      "Compra: " + formatCurrency(item.purchaseValue) +
      " · Venta: " + formatCurrency(item.saleValue) +
      " · Ganancia: " + formatCurrency(margin);
    body.appendChild(valuesEl);

    var stock = Number(item.stock) || 0;
    var stockEl = document.createElement("div");
    stockEl.className = "inv-card-values";
    stockEl.textContent = "Stock: " + stock + (stock === 1 ? " unidad disponible" : " unidades disponibles");
    body.appendChild(stockEl);

    var staleDays = stock > 0 ? daysSinceLastMovement(item) : null;
    if (staleDays !== null && staleDays >= STALE_STOCK_DAYS) {
      var staleEl = document.createElement("div");
      staleEl.className = "stale-stock-badge";
      staleEl.textContent = "⏳ " + staleDays + " días sin movimiento";
      body.appendChild(staleEl);
    }

    if (item.priceHistory && item.priceHistory.length > 0) {
      body.appendChild(buildPriceHistoryDetails(item));
    }

    var actions = document.createElement("div");
    actions.className = "inv-card-actions";

    if (stock > 0) {
      var sellBtn = document.createElement("button");
      sellBtn.type = "button";
      sellBtn.className = "btn btn-primary btn-small";
      sellBtn.textContent = "Marcar 1 unidad como vendida";
      sellBtn.addEventListener("click", function () {
        markItemSoldManually(item.id);
      });
      actions.appendChild(sellBtn);
    }

    if (cardPhotoUrl) {
      var downloadBtn = document.createElement("button");
      downloadBtn.type = "button";
      downloadBtn.className = "btn btn-outline btn-small";
      downloadBtn.textContent = "📥 Descargar foto";
      downloadBtn.addEventListener("click", function () {
        downloadDataUrl(slugifyFilename(invItemLabel(item)) + ".jpg", cardPhotoUrl);
      });
      actions.appendChild(downloadBtn);
    }

    var editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-secondary btn-small";
    editBtn.textContent = "Editar";
    editBtn.addEventListener("click", function () {
      startEditInv(item.id);
    });

    var deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger btn-small";
    deleteBtn.textContent = "Eliminar";
    deleteBtn.addEventListener("click", function () {
      requestDelete("inventario", item.id);
    });

    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);
    body.appendChild(actions);

    card.appendChild(body);
    return card;
  }

  function buildSoldUnitCard(item, unit) {
    var card = document.createElement("div");
    card.className = "inv-card";

    var soldPhotoUrl = photoUrlOf(item);
    if (soldPhotoUrl) {
      var img = document.createElement("img");
      img.src = soldPhotoUrl;
      img.className = "inv-card-thumb";
      img.alt = "Foto de " + invItemLabel(item);
      img.addEventListener("click", function () {
        openLightbox(soldPhotoUrl, invItemLabel(item));
      });
      card.appendChild(img);
    } else {
      var ph = document.createElement("span");
      ph.className = "inv-card-placeholder";
      ph.textContent = "💎";
      card.appendChild(ph);
    }

    var body = document.createElement("div");
    body.className = "inv-card-body";

    var nameEl = document.createElement("div");
    nameEl.className = "inv-card-name";
    nameEl.textContent = invItemLabel(item);
    body.appendChild(nameEl);

    var gain = Number(unit.value) - Number(item.purchaseValue);
    var valuesEl = document.createElement("div");
    valuesEl.className = "inv-card-values";
    valuesEl.textContent =
      "Vendido a: " + (unit.buyerName || "Sin registrar") +
      " · Valor: " + formatCurrency(unit.value) +
      " · Ganancia: " + formatCurrency(gain) +
      (unit.date ? " · Fecha: " + formatDateDisplay(unit.date) : "");
    body.appendChild(valuesEl);

    if (unit.saleId) {
      var linkedNote = document.createElement("div");
      linkedNote.className = "inv-linked-note";
      linkedNote.textContent = "Vinculado a una venta registrada.";
      body.appendChild(linkedNote);
    } else {
      var actions = document.createElement("div");
      actions.className = "inv-card-actions";
      var backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.className = "btn btn-secondary btn-small";
      backBtn.textContent = "Devolver al stock";
      backBtn.addEventListener("click", function () {
        returnSoldUnitToStock(item.id, unit.id);
      });
      actions.appendChild(backBtn);
      body.appendChild(actions);
    }

    card.appendChild(body);
    return card;
  }

  // Agrupa una lista de artículos en stock por proveedor o por tipo de joya,
  // en secciones ordenadas alfabéticamente (los sin proveedor van al final).
  function groupInvStock(stock, groupBy) {
    var groups = {};
    var order = [];
    stock.forEach(function (item) {
      var key = groupBy === "provider"
        ? (item.provider && item.provider.trim() ? item.provider.trim() : "Sin proveedor")
        : categoryLabel(item);
      if (!groups[key]) {
        groups[key] = [];
        order.push(key);
      }
      groups[key].push(item);
    });
    order.sort(function (a, b) {
      if (a === "Sin proveedor") return 1;
      if (b === "Sin proveedor") return -1;
      return a.localeCompare(b);
    });
    return order.map(function (key) { return { label: key, items: groups[key] }; });
  }

  function sortInvStock(stock, sortBy) {
    var sorted = stock.slice();
    if (sortBy === "oldest") {
      sorted.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
    } else if (sortBy === "price_desc") {
      sorted.sort(function (a, b) { return (Number(b.saleValue) || 0) - (Number(a.saleValue) || 0); });
    } else if (sortBy === "price_asc") {
      sorted.sort(function (a, b) { return (Number(a.saleValue) || 0) - (Number(b.saleValue) || 0); });
    } else {
      sorted.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    }
    return sorted;
  }

  function renderInventario() {
    var inventarioStore = loadInventario().filter(function (i) {
      return (i.store || "nancy") === currentInvStore;
    });
    var query = invFilterInput.value.trim().toLowerCase();
    var sortBy = invSortSelect.value || "recent";

    var stock = [];
    var soldRows = [];
    var stockTotal = 0;
    var soldTotal = 0;
    var staleCount = 0;

    inventarioStore.forEach(function (item) {
      stockTotal += (Number(item.stock) || 0) * (Number(item.saleValue) || 0);
      (item.soldUnits || []).forEach(function (unit) {
        soldTotal += Number(unit.value) || 0;
      });

      var itemStock = Number(item.stock) || 0;
      if (itemStock > 0) {
        var staleDays = daysSinceLastMovement(item);
        if (staleDays !== null && staleDays >= STALE_STOCK_DAYS) staleCount += 1;
      }

      if (query && invItemLabel(item).toLowerCase().indexOf(query) === -1) return;

      if (itemStock > 0) stock.push(item);
      (item.soldUnits || []).forEach(function (unit) {
        soldRows.push({ item: item, unit: unit });
      });
    });

    soldRows.sort(function (a, b) {
      return String(b.unit.date || "").localeCompare(String(a.unit.date || ""));
    });

    invEmptyState.classList.toggle("hidden", inventarioStore.length !== 0);
    invStockSection.classList.toggle("hidden", inventarioStore.length === 0);
    invSoldSection.classList.toggle("hidden", inventarioStore.length === 0);

    invStaleSummary.classList.toggle("hidden", staleCount === 0);
    if (staleCount > 0) {
      invStaleSummary.textContent = "⏳ " + staleCount + (staleCount === 1 ? " artículo lleva " : " artículos llevan ") +
        STALE_STOCK_DAYS + "+ días sin venderse.";
    }

    invStockList.innerHTML = "";
    if (sortBy === "provider" || sortBy === "type") {
      groupInvStock(stock, sortBy).forEach(function (group) {
        var header = document.createElement("div");
        header.className = "inv-sort-group-header";
        header.textContent = group.label + " (" + group.items.length + ")";
        invStockList.appendChild(header);
        sortInvStock(group.items, "recent").forEach(function (item) {
          invStockList.appendChild(buildInvCard(item));
        });
      });
    } else {
      sortInvStock(stock, sortBy).forEach(function (item) {
        invStockList.appendChild(buildInvCard(item));
      });
    }
    invStockEmpty.classList.toggle("hidden", !(inventarioStore.length > 0 && stock.length === 0));

    invSoldList.innerHTML = "";
    soldRows.forEach(function (row) {
      invSoldList.appendChild(buildSoldUnitCard(row.item, row.unit));
    });
    invSoldEmpty.classList.toggle("hidden", !(inventarioStore.length > 0 && soldRows.length === 0));

    invStockTotal.textContent = formatCurrency(stockTotal);
    invSoldTotal.textContent = formatCurrency(soldTotal);
  }

  invFilterInput.addEventListener("input", renderInventario);
  invSortSelect.addEventListener("change", renderInventario);

  document.getElementById("export-inv-csv-btn").addEventListener("click", function () {
    var inventario = loadInventario().filter(function (i) {
      return (i.store || "nancy") === currentInvStore;
    }).sort(function (a, b) {
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
    var rows = [["Tienda", "Tipo", "Modelo", "Proveedor", "Valor compra", "Valor venta", "Ganancia por unidad", "Stock disponible", "Unidades vendidas"]];
    inventario.forEach(function (i) {
      var gain = (Number(i.saleValue) || 0) - (Number(i.purchaseValue) || 0);
      rows.push([
        storeLabel(i.store),
        categoryLabel(i),
        i.modelo || "",
        i.provider || "",
        i.purchaseValue,
        i.saleValue,
        gain,
        Number(i.stock) || 0,
        (i.soldUnits || []).length
      ]);
    });
    var csv = rows.map(function (row) {
      return row.map(csvEscape).join(",");
    }).join("\n");
    downloadFile("inventario_" + currentInvStore + "_" + todayStamp() + ".csv", "﻿" + csv, "text/csv;charset=utf-8;");
    showToast("Archivo CSV exportado.");
  });


