"use strict";

  // =========================================================
  // Respaldo combinado (Guardar / Importar)
  // =========================================================

  // Junta las fotos (dataUrl) que están en uso, para incluirlas en el
  // respaldo JSON — igual que antes, cuando vivían embebidas en cada venta
  // o artículo, solo que ahora se guardan aparte porque viven en IndexedDB.
  function buildFotosMapForBackup() {
    var map = {};
    collectPhotoIdsInUse().forEach(function (id) {
      if (photoCache[id]) map[id] = photoCache[id];
    });
    return map;
  }

  document.getElementById("save-backup-btn").addEventListener("click", function () {
    var backup = {
      ventas: loadVentas(),
      abonos: loadAbonos(),
      inventario: loadInventario(),
      pendingPhotos: loadPendingPhotos(),
      deudasCliente: loadDeudasCliente(),
      fotos: buildFotosMapForBackup(),
      exportedAt: new Date().toISOString()
    };
    var filename = "joyeria_respaldo_" + todayStamp() + "_" + nowTimeStamp() + ".json";
    downloadFile(filename, JSON.stringify(backup, null, 2), "application/json");
    markBackupDone();
    renderAppAlerts();
    showToast("Respaldo guardado el " + nowDisplayDateTime() + ".");
  });

  var pendingImportData = null;

  document.getElementById("import-file-input").addEventListener("change", function (e) {
    var file = e.target.files[0];
    if (!file) return;

    var reader = new FileReader();
    reader.onload = function (evt) {
      try {
        var imported = JSON.parse(evt.target.result);
        var importedVentas = [];
        var importedAbonos = [];
        var importedInventario = [];
        var importedLegacyCuotas = [];
        var importedPendingPhotos = [];
        var importedDeudasCliente = [];

        if (Array.isArray(imported)) {
          importedVentas = imported;
        } else if (imported && typeof imported === "object") {
          if (Array.isArray(imported.ventas)) importedVentas = imported.ventas;
          if (Array.isArray(imported.abonos)) importedAbonos = imported.abonos;
          if (Array.isArray(imported.cuotas)) importedLegacyCuotas = imported.cuotas; // respaldos antiguos
          if (Array.isArray(imported.inventario)) importedInventario = imported.inventario;
          if (Array.isArray(imported.pendingPhotos)) importedPendingPhotos = imported.pendingPhotos;
          if (Array.isArray(imported.deudasCliente)) importedDeudasCliente = imported.deudasCliente;
        } else {
          throw new Error("Formato inválido");
        }

        var validVentas = importedVentas.every(function (item) {
          return item && typeof item.saleDate === "string";
        });
        var validAbonos = importedAbonos.every(function (item) {
          return item && typeof item.clientName === "string" && item.amount !== undefined;
        });
        var validLegacyCuotas = importedLegacyCuotas.every(function (item) {
          return item && typeof item.clientName === "string" && typeof item.saleDate === "string";
        });
        var validInventario = importedInventario.every(function (item) {
          return item && (typeof item.name === "string" || typeof item.modelo === "string");
        });
        var validPendingPhotos = importedPendingPhotos.every(function (item) {
          return item && typeof item.photoId === "string";
        });
        var validDeudasCliente = importedDeudasCliente.every(function (item) {
          return item && typeof item.clientName === "string" && item.amount !== undefined;
        });
        if (!validVentas || !validAbonos || !validLegacyCuotas || !validInventario || !validPendingPhotos || !validDeudasCliente) throw new Error("Formato inválido");

        // Fotos: los respaldos nuevos las traen aparte (imported.fotos); los
        // respaldos viejos las traían embebidas en cada registro (.photo).
        var importedFotosMap = (imported && typeof imported === "object" && imported.fotos && typeof imported.fotos === "object")
          ? Object.assign({}, imported.fotos) : {};

        function absorbLegacyPhotoField(obj) {
          if (obj.photo && typeof obj.photo === "string" && !obj.photoId) {
            var newId = uid();
            importedFotosMap[newId] = obj.photo;
            obj.photoId = newId;
          }
          delete obj.photo;
        }

        // Evita colisiones con fotos que ya existen localmente con el mismo id.
        var photoIdRemap = {};
        var claimedPhotoIds = Object.keys(photoCache);
        var finalFotosMap = {};
        Object.keys(importedFotosMap).forEach(function (oldId) {
          var newId = oldId;
          if (claimedPhotoIds.indexOf(newId) !== -1) {
            newId = uid();
            photoIdRemap[oldId] = newId;
          }
          finalFotosMap[newId] = importedFotosMap[oldId];
          claimedPhotoIds.push(newId);
        });
        function remapPhotoId(id) {
          return (id && photoIdRemap[id]) || id || null;
        }

        // Los artículos se importan primero: las ventas apuntan a sus ids.
        var existingInventario = loadInventario();
        var existingInvIds = new Set(existingInventario.map(function (i) { return i.id; }));
        var invIdRemap = {};
        importedInventario.forEach(function (item) {
          var originalId = item.id;
          if (!item.id || existingInvIds.has(item.id)) {
            item.id = uid();
            if (originalId) invIdRemap[originalId] = item.id;
          }
          if (!item.createdAt) item.createdAt = Date.now();
          absorbLegacyPhotoField(item);
          if (!item.store) item.store = "nancy";
          migrateLegacyInventoryItem(item, loadVentas().concat(importedVentas));
          if (item.stock === undefined) item.stock = 0;
          if (!Array.isArray(item.soldUnits)) item.soldUnits = [];
          if (item.provider === undefined) item.provider = "";
          item.photoId = remapPhotoId(item.photoId);
          existingInvIds.add(item.id);
        });

        var existingVentas = loadVentas();
        var existingVentaIds = new Set(existingVentas.map(function (s) { return s.id; }));
        importedVentas.forEach(function (item) {
          if (!item.id || existingVentaIds.has(item.id)) item.id = uid();
          if (!item.createdAt) item.createdAt = Date.now();
          absorbLegacyPhotoField(item);
          migrateLegacySaleItems(item);
          item.photoId = remapPhotoId(item.photoId);
          item.items.forEach(function (si) {
            if (si.inventoryId && invIdRemap[si.inventoryId]) si.inventoryId = invIdRemap[si.inventoryId];
          });
          existingVentaIds.add(item.id);
        });

        var existingAbonos = loadAbonos();
        var existingAbonoIds = new Set(existingAbonos.map(function (a) { return a.id; }));
        importedAbonos.forEach(function (item) {
          if (!item.id || existingAbonoIds.has(item.id)) item.id = uid();
          if (!item.createdAt) item.createdAt = Date.now();
          if (item.note === undefined) item.note = null;
          existingAbonoIds.add(item.id);
        });

        // Respaldos del sistema anterior de cuotas: se convierten a venta + abono.
        importedLegacyCuotas.forEach(function (cuota) {
          if (!cuota.id || existingVentaIds.has(cuota.id)) cuota.id = uid();
          var result = migrateCuotaRecord(cuota);
          result.venta.items.forEach(function (si) {
            if (si.inventoryId && invIdRemap[si.inventoryId]) si.inventoryId = invIdRemap[si.inventoryId];
          });
          importedVentas.push(result.venta);
          existingVentaIds.add(result.venta.id);
          if (result.abono) importedAbonos.push(result.abono);
        });

        var existingPendingPhotos = loadPendingPhotos();
        var existingPendingIds = new Set(existingPendingPhotos.map(function (p) { return p.id; }));
        importedPendingPhotos.forEach(function (item) {
          if (!item.id || existingPendingIds.has(item.id)) item.id = uid();
          if (!item.createdAt) item.createdAt = Date.now();
          item.store = item.store === "rosa" ? "rosa" : "nancy";
          item.photoId = remapPhotoId(item.photoId);
          existingPendingIds.add(item.id);
        });

        var existingDeudasCliente = loadDeudasCliente();
        var existingDeudaIds = new Set(existingDeudasCliente.map(function (d) { return d.id; }));
        importedDeudasCliente.forEach(function (item) {
          if (!item.id || existingDeudaIds.has(item.id)) item.id = uid();
          if (!item.createdAt) item.createdAt = Date.now();
          if (!Array.isArray(item.payments)) item.payments = [];
          existingDeudaIds.add(item.id);
        });

        pendingImportData = {
          mergedVentas: existingVentas.concat(importedVentas),
          mergedAbonos: existingAbonos.concat(importedAbonos),
          mergedInventario: existingInventario.concat(importedInventario),
          mergedPendingPhotos: existingPendingPhotos.concat(importedPendingPhotos),
          mergedDeudasCliente: existingDeudasCliente.concat(importedDeudasCliente),
          fotos: finalFotosMap,
          counts: { ventas: importedVentas.length, abonos: importedAbonos.length, inventario: importedInventario.length, pendingPhotos: importedPendingPhotos.length, deudasCliente: importedDeudasCliente.length }
        };

        document.getElementById("import-confirm-message").textContent =
          "El archivo contiene " + importedVentas.length + " venta(s), " +
          importedAbonos.length + " abono(s), " + importedInventario.length +
          " artículo(s) de inventario" +
          (importedPendingPhotos.length > 0 ? ", " + importedPendingPhotos.length + " artículo(s) pendiente(s) de ingreso" : "") +
          (importedDeudasCliente.length > 0 ? " y " + importedDeudasCliente.length + " deuda(s) de cliente" : "") +
          ". Se mezclarán con los datos actuales sin borrar nada existente. ¿Confirmar importación?";
        document.getElementById("import-confirm-modal").classList.remove("hidden");
      } catch (err) {
        alert("No se pudo importar el archivo. Asegúrate de que sea un respaldo válido (.json) exportado desde esta misma app.");
        console.error(err);
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsText(file);
  });

  document.getElementById("import-confirm-ok-btn").addEventListener("click", function () {
    if (!pendingImportData) return;
    var d = pendingImportData;
    pendingImportData = null;
    document.getElementById("import-confirm-modal").classList.add("hidden");
    var okInventario = saveInventario(d.mergedInventario);
    var okVentas = saveVentas(d.mergedVentas);
    var okAbonos = saveAbonos(d.mergedAbonos);
    var okPendingPhotos = savePendingPhotos(d.mergedPendingPhotos);
    var okDeudasCliente = saveDeudasCliente(d.mergedDeudasCliente);
    if (okVentas && okAbonos && okInventario && okPendingPhotos && okDeudasCliente) {
      var photoWrites = Object.keys(d.fotos || {}).map(function (photoId) {
        photoCache[photoId] = d.fotos[photoId];
        return savePhotoToDb(photoId, d.fotos[photoId]);
      });
      Promise.all(photoWrites).then(renderAll);
      renderAll();
      renderPendingPhotos();
      showToast("Se importaron " + d.counts.ventas + " venta(s), " + d.counts.abonos + " abono(s), " + d.counts.inventario + " artículo(s)" +
        (d.counts.pendingPhotos > 0 ? ", " + d.counts.pendingPhotos + " artículo(s) pendiente(s) de ingreso" : "") +
        (d.counts.deudasCliente > 0 ? " y " + d.counts.deudasCliente + " deuda(s) de cliente" : "") + ".");
    }
  });

  document.getElementById("import-confirm-cancel-btn").addEventListener("click", function () {
    pendingImportData = null;
    document.getElementById("import-confirm-modal").classList.add("hidden");
  });

  // =========================================================
  // CERRAR LIBRO (reset)
  // =========================================================

  var pendingReset = null;

  document.getElementById("reset-libro-btn").addEventListener("click", function () {
    var ventas = loadVentas();
    var abonos = loadAbonos();
    var inventario = loadInventario();

    var pendingClients = new Set();
    clientsWithCuotas().forEach(function (name) {
      if (getClientDebt(name).pending > 0) pendingClients.add(name);
    });

    var contadoVentas = ventas.filter(function (s) { return (s.saleType || "contado") === "contado"; });
    var cuotasVentas = ventas.filter(function (s) { return (s.saleType || "contado") === "cuotas"; });
    var keepCuotasVentas = cuotasVentas.filter(function (s) { return pendingClients.has(s.buyerName); });
    var completedCuotasCount = cuotasVentas.length - keepCuotasVentas.length;
    var keepAbonos = abonos.filter(function (a) { return pendingClients.has(a.clientName); });

    var keepVentas = keepCuotasVentas;
    var keptInvIds = new Set();
    keepVentas.forEach(function (s) {
      saleItems(s).forEach(function (item) { if (item.inventoryId) keptInvIds.add(item.inventoryId); });
    });
    var keepInventario = inventario.filter(function (i) { return (Number(i.stock) || 0) > 0 || keptInvIds.has(i.id); });

    var deudasCliente = loadDeudasCliente();
    var keepDeudasCliente = deudasCliente.filter(function (d) { return deudaBalance(d).pendiente > 0; });
    var completedDeudasCount = deudasCliente.length - keepDeudasCliente.length;

    pendingReset = { keepVentas: keepVentas, keepAbonos: keepAbonos, keepInventario: keepInventario, keepDeudasCliente: keepDeudasCliente };

    document.getElementById("reset-confirm-message").textContent =
      "Se borrarán: " + contadoVentas.length + " venta(s) al contado, " +
      completedCuotasCount + " venta(s) en cuotas ya pagada(s), " +
      (inventario.length - keepInventario.length) + " artículo(s) vendidos del inventario y " +
      completedDeudasCount + " deuda(s) de cliente ya pagada(s). " +
      "Se conservarán: " + keepCuotasVentas.length + " venta(s) en cuotas con deuda pendiente, " +
      keepAbonos.length + " abono(s) asociados, " +
      keepInventario.length + " artículo(s) de inventario y " +
      keepDeudasCliente.length + " deuda(s) de cliente con saldo pendiente.";
    document.getElementById("reset-confirm-modal").classList.remove("hidden");
  });

  document.getElementById("reset-confirm-ok-btn").addEventListener("click", function () {
    if (!pendingReset) return;
    document.getElementById("reset-confirm-modal").classList.add("hidden");

    var backup = {
      ventas: loadVentas(),
      abonos: loadAbonos(),
      inventario: loadInventario(),
      pendingPhotos: loadPendingPhotos(),
      deudasCliente: loadDeudasCliente(),
      fotos: buildFotosMapForBackup(),
      exportedAt: new Date().toISOString()
    };
    downloadFile("joyeria_respaldo_cierre_" + todayStamp() + "_" + nowTimeStamp() + ".json", JSON.stringify(backup, null, 2), "application/json");
    markBackupDone();

    var photoIdsBeforeReset = collectPhotoIdsInUse();

    saveVentas(pendingReset.keepVentas);
    saveAbonos(pendingReset.keepAbonos);
    saveInventario(pendingReset.keepInventario);
    saveDeudasCliente(pendingReset.keepDeudasCliente);
    savePapelera([]);
    pendingReset = null;

    photoIdsBeforeReset.forEach(deletePhotoIfOrphaned);

    updateTrashCount();
    renderAll();
    showToast("Libro cerrado el " + nowDisplayDateTime() + ". Respaldo descargado y datos activos conservados.");
  });

  document.getElementById("reset-confirm-cancel-btn").addEventListener("click", function () {
    pendingReset = null;
    document.getElementById("reset-confirm-modal").classList.add("hidden");
  });

  document.getElementById("reset-confirm-modal").addEventListener("click", function (e) {
    if (e.target === document.getElementById("reset-confirm-modal")) {
      pendingReset = null;
      document.getElementById("reset-confirm-modal").classList.add("hidden");
    }
  });

