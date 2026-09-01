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

  function buildBackupPayload() {
    return JSON.stringify({
      ventas: loadVentas(),
      abonos: loadAbonos(),
      inventario: loadInventario(),
      pendingPhotos: loadPendingPhotos(),
      deudasCliente: loadDeudasCliente(),
      fotos: buildFotosMapForBackup(),
      exportedAt: new Date().toISOString()
    }, null, 2);
  }

  document.getElementById("save-backup-btn").addEventListener("click", function () {
    var filename = "joyeria_respaldo_" + todayStamp() + "_" + nowTimeStamp() + ".json";
    downloadFile(filename, buildBackupPayload(), "application/json");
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
        function remapPhotoIdsArray(ids) {
          return Array.isArray(ids) ? ids.map(remapPhotoId) : ids;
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
          item.photoIds = remapPhotoIdsArray(item.photoIds);
          item.items.forEach(function (si) {
            if (si.inventoryId && invIdRemap[si.inventoryId]) si.inventoryId = invIdRemap[si.inventoryId];
            absorbLegacyPhotoField(si);
            si.photoId = remapPhotoId(si.photoId);
            si.photoIds = remapPhotoIdsArray(si.photoIds);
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

    downloadFile("joyeria_respaldo_cierre_" + todayStamp() + "_" + nowTimeStamp() + ".json", buildBackupPayload(), "application/json");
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

  // =========================================================
  // Respaldo automático
  //
  // El navegador no puede escribir archivos a escondidas: hay que elegir el
  // archivo UNA vez y él guarda el permiso. Desde ahí sí se sobrescribe solo,
  // sin preguntar nada. Eso solo existe en computador con Chrome o Edge; en
  // el teléfono no hay forma, así que ahí queda el aviso con la fecha del
  // último respaldo.
  // =========================================================

  var respaldoEstadoEl = document.getElementById("respaldo-estado");
  var respaldoFrecuenciaSelect = document.getElementById("respaldo-frecuencia");
  var respaldoAutoBtn = document.getElementById("respaldo-auto-btn");
  var respaldoAutoOffBtn = document.getElementById("respaldo-auto-off-btn");
  var respaldoAutoHint = document.getElementById("respaldo-auto-hint");

  var IDB_NAME = "joyeria_respaldo";
  var IDB_STORE = "handles";

  function idbOpen() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore(IDB_STORE); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function idbSet(key, value) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(value, key);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function idbGet(key) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, "readonly");
        var req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function soportaRespaldoAutomatico() {
    return typeof window.showSaveFilePicker === "function";
  }

  function loadAutoBackupConfig() {
    var cfg = loadObjectFromStorage(AUTO_BACKUP_KEY);
    return { activo: !!cfg.activo, cadaDias: Number(cfg.cadaDias) || 3 };
  }

  function saveAutoBackupConfig(cfg) {
    saveObjectToStorage(AUTO_BACKUP_KEY, cfg);
  }

  function lastBackupDisplay() {
    var raw = localStorage.getItem(LAST_BACKUP_KEY);
    if (!raw) return null;
    var d = new Date(Number(raw));
    var fecha = String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0") + "/" + d.getFullYear();
    var hora = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    return fecha + " a las " + hora;
  }

  function escribirRespaldoEnArchivo(handle) {
    return handle.createWritable().then(function (writable) {
      return writable.write(buildBackupPayload()).then(function () {
        return writable.close();
      });
    }).then(function () {
      markBackupDone();
    });
  }

  function activarRespaldoAutomatico() {
    if (!soportaRespaldoAutomatico()) {
      alert("Este navegador no permite escribir el archivo solo. Funciona en el computador con Chrome o Edge. " +
            "En el teléfono usa el botón \"Guardar respaldo\" cuando aparezca el aviso.");
      return;
    }
    window.showSaveFilePicker({
      suggestedName: "joyeria_respaldo.json",
      types: [{ description: "Respaldo de Registro de Ventas", accept: { "application/json": [".json"] } }]
    }).then(function (handle) {
      return idbSet("archivo", handle).then(function () {
        var cfg = loadAutoBackupConfig();
        cfg.activo = true;
        saveAutoBackupConfig(cfg);
        return escribirRespaldoEnArchivo(handle);
      });
    }).then(function () {
      renderRespaldoEstado();
      renderAppAlerts();
      showToast("Respaldo automático activado. Se guardará solo cada " + loadAutoBackupConfig().cadaDias + " día(s).");
    }).catch(function () {
      // El usuario canceló el selector de archivo: no hay nada que hacer.
    });
  }

  function desactivarRespaldoAutomatico() {
    var cfg = loadAutoBackupConfig();
    cfg.activo = false;
    saveAutoBackupConfig(cfg);
    renderRespaldoEstado();
    showToast("Respaldo automático desactivado.");
  }

  // Se llama al abrir la app: si toca respaldar y el permiso sigue vigente,
  // escribe sin molestar. Si el navegador pide reconfirmar, no insiste: lo
  // deja anotado en la pantalla de Respaldos.
  function intentarRespaldoAutomatico() {
    var cfg = loadAutoBackupConfig();
    if (!cfg.activo || !soportaRespaldoAutomatico()) return;

    var dias = daysSinceLastBackup();
    if (dias !== null && dias < cfg.cadaDias) return;

    idbGet("archivo").then(function (handle) {
      if (!handle) return;
      return handle.queryPermission({ mode: "readwrite" }).then(function (permiso) {
        if (permiso !== "granted") {
          renderRespaldoEstado(true);
          return;
        }
        return escribirRespaldoEnArchivo(handle).then(function () {
          renderRespaldoEstado();
          renderAppAlerts();
          showToast("Respaldo automático guardado.");
        });
      });
    }).catch(function (e) {
      console.error("No se pudo hacer el respaldo automático:", e);
    });
  }

  function renderRespaldoEstado(necesitaPermiso) {
    if (!respaldoEstadoEl) return;
    var cfg = loadAutoBackupConfig();
    respaldoFrecuenciaSelect.value = String(cfg.cadaDias);

    var dias = daysSinceLastBackup();
    var cuando = lastBackupDisplay();
    var texto;
    if (cuando === null) {
      texto = "⚠️ Todavía no has hecho ningún respaldo.";
      respaldoEstadoEl.className = "respaldo-estado aviso";
    } else {
      var hace = dias === 0 ? "hoy" : (dias === 1 ? "hace 1 día" : "hace " + dias + " días");
      texto = "Último respaldo: " + hace + " (" + cuando + ").";
      respaldoEstadoEl.className = "respaldo-estado" + (dias >= cfg.cadaDias ? " aviso" : " ok");
    }
    respaldoEstadoEl.textContent = texto;

    respaldoAutoBtn.classList.toggle("hidden", cfg.activo);
    respaldoAutoOffBtn.classList.toggle("hidden", !cfg.activo);

    if (!soportaRespaldoAutomatico()) {
      respaldoAutoHint.textContent = "En este navegador el respaldo automático no está disponible (funciona en computador con Chrome o Edge). " +
        "Acá te avisamos cuándo toca y lo guardas con el botón de arriba.";
    } else if (necesitaPermiso) {
      respaldoAutoHint.textContent = "⚠️ El navegador pide volver a autorizar el archivo. Presiona \"Activar respaldo automático\" y elige el mismo archivo.";
    } else if (cfg.activo) {
      respaldoAutoHint.textContent = "Activado: cada " + cfg.cadaDias + " día(s) la app sobrescribe sola el archivo que elegiste, sin preguntarte nada.";
    } else {
      respaldoAutoHint.textContent = "Eliges un archivo una sola vez y desde ahí la app lo actualiza sola, sin volver a preguntarte.";
    }
  }

  respaldoAutoBtn.addEventListener("click", activarRespaldoAutomatico);
  respaldoAutoOffBtn.addEventListener("click", desactivarRespaldoAutomatico);
  respaldoFrecuenciaSelect.addEventListener("change", function () {
    var cfg = loadAutoBackupConfig();
    cfg.cadaDias = Number(respaldoFrecuenciaSelect.value) || 3;
    saveAutoBackupConfig(cfg);
    renderRespaldoEstado();
    renderAppAlerts();
  });

  // =========================================================
  // Eliminar todos los datos (borrado total, sin conservar nada)
  // =========================================================

  var wipeAllModal = document.getElementById("wipe-all-confirm-modal");
  var wipeAllInput = document.getElementById("wipe-all-confirm-input");
  var wipeAllOkBtn = document.getElementById("wipe-all-confirm-ok-btn");

  function closeWipeAllModal() {
    wipeAllModal.classList.add("hidden");
    wipeAllInput.value = "";
    wipeAllOkBtn.disabled = true;
  }

  document.getElementById("wipe-all-btn").addEventListener("click", function () {
    wipeAllModal.classList.remove("hidden");
    wipeAllInput.value = "";
    wipeAllOkBtn.disabled = true;
    wipeAllInput.focus();
  });

  wipeAllInput.addEventListener("input", function () {
    wipeAllOkBtn.disabled = wipeAllInput.value.trim().toUpperCase() !== "ELIMINAR";
  });

  document.getElementById("wipe-all-confirm-cancel-btn").addEventListener("click", closeWipeAllModal);

  wipeAllModal.addEventListener("click", function (e) {
    if (e.target === wipeAllModal) closeWipeAllModal();
  });

  wipeAllOkBtn.addEventListener("click", function () {
    if (wipeAllInput.value.trim().toUpperCase() !== "ELIMINAR") return;

    var backup = {
      ventas: loadVentas(),
      abonos: loadAbonos(),
      inventario: loadInventario(),
      pendingPhotos: loadPendingPhotos(),
      deudasCliente: loadDeudasCliente(),
      papelera: loadPapelera(),
      fotos: buildFotosMapForBackup(),
      exportedAt: new Date().toISOString()
    };
    downloadFile("joyeria_respaldo_antes_de_borrar_todo_" + todayStamp() + "_" + nowTimeStamp() + ".json", JSON.stringify(backup, null, 2), "application/json");

    localStorage.clear();
    if (window.indexedDB) indexedDB.deleteDatabase(PHOTO_DB_NAME);

    closeWipeAllModal();
    window.location.reload();
  });

