"use strict";

  // ---------- Confirm delete modal (compartido) ----------

  var confirmModal = document.getElementById("confirm-modal");
  var confirmMessage = document.getElementById("confirm-message");
  var confirmDeleteBtn = document.getElementById("confirm-delete-btn");
  var confirmCancelBtn = document.getElementById("confirm-cancel-btn");

  function requestDelete(type, id) {
    pendingDelete = { type: type, id: id };
    var messages = {
      inventario: "¿Mover este artículo del inventario a la papelera?",
      abono: "¿Eliminar este abono? La deuda del cliente aumentará de nuevo en ese monto.",
      venta: "¿Mover este registro a la papelera?",
      deudaCliente: "¿Mover esta deuda de cliente a la papelera? Sus abonos registrados se moverán con ella."
    };
    confirmMessage.textContent = messages[type] || messages.venta;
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

  function addToTrash(type, data) {
    var trash = loadPapelera();
    var entryId = uid();
    trash.push({ id: entryId, type: type, data: data, deletedAt: Date.now() });
    savePapelera(trash);
    return entryId;
  }

  confirmDeleteBtn.addEventListener("click", function () {
    if (!pendingDelete) return;

    var trashedEntryId = null;

    if (pendingDelete.type === "venta") {
      var ventas = loadVentas();
      var vIdx = ventas.findIndex(function (s) {
        return s.id === pendingDelete.id;
      });
      if (vIdx !== -1) {
        var removedVenta = ventas.splice(vIdx, 1)[0];
        saleItems(removedVenta).forEach(function (item) {
          if (item.inventoryId) restoreInventoryStock(item.inventoryId, removedVenta.id);
        });
        trashedEntryId = addToTrash("venta", removedVenta);
        saveVentas(ventas);
      }
      if (editingSaleId === pendingDelete.id) resetSaleForm();
    } else if (pendingDelete.type === "abono") {
      var abonos = loadAbonos();
      var aIdx = abonos.findIndex(function (a) {
        return a.id === pendingDelete.id;
      });
      if (aIdx !== -1) {
        var removedAbono = abonos.splice(aIdx, 1)[0];
        trashedEntryId = addToTrash("abono", removedAbono);
        saveAbonos(abonos);
      }
      if (editingAbonoId === pendingDelete.id) resetAbonoForm();
    } else if (pendingDelete.type === "inventario") {
      var inventario = loadInventario();
      var iIdx = inventario.findIndex(function (i) {
        return i.id === pendingDelete.id;
      });
      if (iIdx !== -1) {
        var removedItem = inventario.splice(iIdx, 1)[0];
        if (removedItem.photoId) {
          var ventasAll = loadVentas();
          var touched = false;
          ventasAll.forEach(function (s) {
            if (itemPhotoIds(s).length === 0) {
              var linked = saleItems(s).some(function (i) { return i.inventoryId === removedItem.id; });
              if (linked) {
                s.photoIds = [removedItem.photoId];
                touched = true;
              }
            }
          });
          if (touched) saveVentas(ventasAll);
        }
        trashedEntryId = addToTrash("inventario", removedItem);
        saveInventario(inventario);
      }
      if (editingInvId === pendingDelete.id) resetInvForm();
    } else if (pendingDelete.type === "deudaCliente") {
      var deudas = loadDeudasCliente();
      var dIdx = deudas.findIndex(function (d) {
        return d.id === pendingDelete.id;
      });
      if (dIdx !== -1) {
        var removedDeuda = deudas.splice(dIdx, 1)[0];
        trashedEntryId = addToTrash("deudaCliente", removedDeuda);
        saveDeudasCliente(deudas);
      }
      if (editingDeudaId === pendingDelete.id) resetDeudaForm();
    }

    closeConfirmModal();
    updateTrashCount();
    renderAll();
    if (trashedEntryId) {
      showToast("Movido a la papelera.", "Deshacer", function () { restoreTrashItem(trashedEntryId); });
    } else {
      showToast("Movido a la papelera.");
    }
  });

  // ---------- Papelera ----------

  var trashModal = document.getElementById("trash-modal");
  var trashList = document.getElementById("trash-list");
  var trashEmptyState = document.getElementById("trash-empty-state");
  var trashCountBadge = document.getElementById("trash-count-badge");
  var openTrashBtn = document.getElementById("open-trash-btn");
  var closeTrashBtn = document.getElementById("close-trash-btn");
  var emptyTrashBtn = document.getElementById("empty-trash-btn");

  function daysAgoLabel(timestamp) {
    var days = Math.floor((Date.now() - timestamp) / (1000 * 60 * 60 * 24));
    if (days <= 0) return "hoy";
    if (days === 1) return "hace 1 día";
    return "hace " + days + " días";
  }

  function trashItemInfo(entry) {
    if (entry.type === "venta") {
      var items = saleItems(entry.data);
      var titleText = items.length > 1
        ? items.length + " artículos"
        : (items[0] ? categoryLabel(items[0]) + (items[0].modelo ? " - " + items[0].modelo : "") : "Venta");
      return { icon: "💎", title: titleText, meta: entry.data.buyerName + " · " + formatCurrency(entry.data.saleValue) };
    }
    if (entry.type === "inventario") {
      return { icon: "📦", title: invItemLabel(entry.data), meta: "Artículo de inventario (" + (entry.data.store === "rosa" ? "Sra Rosa" : "Nancy") + ") · compra " + formatCurrency(entry.data.purchaseValue) };
    }
    if (entry.type === "abono") {
      return { icon: "💰", title: entry.data.clientName, meta: "Abono · " + formatCurrency(entry.data.amount) };
    }
    if (entry.type === "deudaCliente") {
      return { icon: "🧾", title: entry.data.clientName, meta: "Deuda de cliente · " + formatCurrency(entry.data.amount) };
    }
    return { icon: "❓", title: "Registro", meta: "" };
  }

  function restoreTrashItem(entryId) {
    var trash = loadPapelera();
    var idx = trash.findIndex(function (e) {
      return e.id === entryId;
    });
    if (idx === -1) return;
    var entry = trash[idx];

    if (entry.type === "venta") {
      var ventas = loadVentas();
      ventas.push(entry.data);
      saveVentas(ventas);
      saleItems(entry.data).forEach(function (item) {
        if (item.inventoryId) {
          decrementInventoryStock(item.inventoryId, {
            saleId: entry.data.id,
            buyerName: entry.data.buyerName,
            value: Number(item.saleValue),
            date: entry.data.saleDate
          });
        }
      });
    } else if (entry.type === "inventario") {
      var inventario = loadInventario();
      inventario.push(entry.data);
      saveInventario(inventario);
    } else if (entry.type === "abono") {
      var abonos = loadAbonos();
      abonos.push(entry.data);
      saveAbonos(abonos);
    } else if (entry.type === "deudaCliente") {
      var deudas = loadDeudasCliente();
      deudas.push(entry.data);
      saveDeudasCliente(deudas);
    }

    trash.splice(idx, 1);
    savePapelera(trash);
    renderTrashModal();
    updateTrashCount();
    renderAll();
    showToast("Registro restaurado.");
  }

  function permanentlyDeleteTrashItem(entryId) {
    if (!confirm("¿Eliminar este registro para siempre? Esta acción no se puede deshacer.")) return;
    var entry = loadPapelera().find(function (e) { return e.id === entryId; });
    var trash = loadPapelera().filter(function (e) {
      return e.id !== entryId;
    });
    savePapelera(trash);
    if (entry && entry.data) {
      itemPhotoIds(entry.data).forEach(deletePhotoIfOrphaned);
      if (Array.isArray(entry.data.items)) {
        entry.data.items.forEach(function (item) {
          itemPhotoIds(item).forEach(deletePhotoIfOrphaned);
        });
      }
    }
    renderTrashModal();
    updateTrashCount();
  }

  function renderTrashModal() {
    var trash = loadPapelera().slice().sort(function (a, b) {
      return b.deletedAt - a.deletedAt;
    });

    trashList.innerHTML = "";
    trashEmptyState.classList.toggle("hidden", trash.length !== 0);

    trash.forEach(function (entry) {
      var info = trashItemInfo(entry);

      var row = document.createElement("div");
      row.className = "trash-item";

      var infoWrap = document.createElement("div");
      infoWrap.className = "trash-item-info";

      var icon = document.createElement("span");
      icon.className = "trash-item-icon";
      icon.textContent = info.icon;
      infoWrap.appendChild(icon);

      var textWrap = document.createElement("div");
      var title = document.createElement("div");
      title.className = "trash-item-title";
      title.textContent = info.title;
      var meta = document.createElement("div");
      meta.className = "trash-item-meta";
      meta.textContent = info.meta + " · Eliminado " + daysAgoLabel(entry.deletedAt);
      textWrap.appendChild(title);
      textWrap.appendChild(meta);
      infoWrap.appendChild(textWrap);

      row.appendChild(infoWrap);

      var actions = document.createElement("div");
      actions.className = "trash-item-actions";

      var restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "btn btn-secondary btn-small";
      restoreBtn.textContent = "Restaurar";
      restoreBtn.addEventListener("click", function () {
        restoreTrashItem(entry.id);
      });

      var permDeleteBtn = document.createElement("button");
      permDeleteBtn.type = "button";
      permDeleteBtn.className = "btn btn-danger btn-small";
      permDeleteBtn.textContent = "Eliminar definitivo";
      permDeleteBtn.addEventListener("click", function () {
        permanentlyDeleteTrashItem(entry.id);
      });

      actions.appendChild(restoreBtn);
      actions.appendChild(permDeleteBtn);
      row.appendChild(actions);

      trashList.appendChild(row);
    });
  }

  function updateTrashCount() {
    var count = loadPapelera().length;
    trashCountBadge.textContent = count > 0 ? " (" + count + ")" : "";
  }

  openTrashBtn.addEventListener("click", function () {
    renderTrashModal();
    trashModal.classList.remove("hidden");
  });
  closeTrashBtn.addEventListener("click", function () {
    trashModal.classList.add("hidden");
  });
  trashModal.addEventListener("click", function (e) {
    if (e.target === trashModal) trashModal.classList.add("hidden");
  });
  emptyTrashBtn.addEventListener("click", function () {
    var trash = loadPapelera();
    if (trash.length === 0) return;
    if (!confirm("¿Vaciar la papelera por completo? Se eliminarán " + trash.length + " registro(s) para siempre.")) return;
    var photoIds = [];
    trash.forEach(function (e) {
      if (!e.data) return;
      itemPhotoIds(e.data).forEach(function (id) { photoIds.push(id); });
      if (Array.isArray(e.data.items)) {
        e.data.items.forEach(function (item) {
          itemPhotoIds(item).forEach(function (id) { photoIds.push(id); });
        });
      }
    });
    savePapelera([]);
    photoIds.forEach(deletePhotoIfOrphaned);
    renderTrashModal();
    updateTrashCount();
    showToast("Papelera vaciada.");
  });


