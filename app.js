(function () {
  "use strict";

  var VENTAS_KEY = "joyeria_ventas_v1";
  var CUOTAS_KEY = "joyeria_cuotas_v1"; // clave heredada: solo se lee para migrar, ya no se usa para guardar
  var ABONOS_KEY = "joyeria_abonos_v1";
  var INVENTARIO_KEY = "joyeria_inventario_v1";
  var PAPELERA_KEY = "joyeria_papelera_v1";
  var LAST_BACKUP_KEY = "joyeria_last_backup_at";
  var VIP_CLIENTS_KEY = "joyeria_vip_clients_v1";
  var MIGRATION_FLAG_KEY = "joyeria_migrated_v2";

  var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  var JEWEL_TYPES = ["Cadena", "Anillo", "Conjunto", "Colgante", "Pulsera", "Aros", "Charms", "Collar", "Otro"];
  var BACKUP_WHATSAPP_NUMBER = "+56952479479";
  var LOW_STOCK_THRESHOLD = 2;

  var editingSaleId = null;
  var editingAbonoId = null;
  var editingInvId = null;
  var pendingDelete = null; // { type: "venta" | "inventario" | "abono", id }
  var currentInvStore = "nancy";
  var currentEstadPeriod = "all";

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
  function loadAbonos() {
    return loadFromStorage(ABONOS_KEY);
  }
  function saveAbonos(list) {
    return saveToStorage(ABONOS_KEY, list);
  }
  function loadInventario() {
    return loadFromStorage(INVENTARIO_KEY);
  }
  function saveInventario(list) {
    return saveToStorage(INVENTARIO_KEY, list);
  }
  function loadPapelera() {
    return loadFromStorage(PAPELERA_KEY);
  }
  function savePapelera(list) {
    return saveToStorage(PAPELERA_KEY, list);
  }

  function saleItems(sale) {
    return Array.isArray(sale.items) ? sale.items : [];
  }

  // Las ventas vinculadas al inventario reutilizan la foto del artículo (por
  // id), en vez de duplicarla: se resuelve al dibujar, buscando el artículo.
  function resolveSalePhotoId(sale) {
    if (sale.photoId) return sale.photoId;
    var items = saleItems(sale);
    var inventario = null;
    for (var k = 0; k < items.length; k++) {
      if (items[k].inventoryId) {
        if (!inventario) inventario = loadInventario();
        var invItem = inventario.find(function (i) { return i.id === items[k].inventoryId; });
        if (invItem && invItem.photoId) return invItem.photoId;
      }
    }
    return null;
  }

  function resolveSalePhoto(sale) {
    var photoId = resolveSalePhotoId(sale);
    return photoId ? (photoCache[photoId] || null) : null;
  }

  // =========================================================
  // Fotos — almacenamiento en IndexedDB (no en localStorage)
  // =========================================================
  //
  // Las ventas/inventario solo guardan un "photoId" (referencia). Los bytes
  // reales de la foto viven en IndexedDB, que en el celular tiene un límite
  // de espacio muchísimo mayor que localStorage (~5-10MB en total). Se
  // mantiene además una copia en memoria (photoCache) para poder dibujar la
  // interfaz de forma instantánea, igual que antes.

  var PHOTO_DB_NAME = "joyeria_fotos_db";
  var PHOTO_STORE_NAME = "fotos";
  var photoCache = {}; // { photoId: dataUrl }
  var photoDbPromise = null;

  function openPhotoDb() {
    if (photoDbPromise) return photoDbPromise;
    photoDbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error("IndexedDB no disponible")); return; }
      var req = indexedDB.open(PHOTO_DB_NAME, 1);
      req.onupgradeneeded = function () {
        req.result.createObjectStore(PHOTO_STORE_NAME);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return photoDbPromise;
  }

  function savePhotoToDb(photoId, dataUrl) {
    return openPhotoDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(PHOTO_STORE_NAME, "readwrite");
        tx.objectStore(PHOTO_STORE_NAME).put(dataUrl, photoId);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function deletePhotoFromDb(photoId) {
    return openPhotoDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(PHOTO_STORE_NAME, "readwrite");
        tx.objectStore(PHOTO_STORE_NAME).delete(photoId);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function loadAllPhotosFromDb() {
    return openPhotoDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(PHOTO_STORE_NAME, "readonly");
        var store = tx.objectStore(PHOTO_STORE_NAME);
        var result = {};
        var cursorReq = store.openCursor();
        cursorReq.onsuccess = function (e) {
          var cursor = e.target.result;
          if (cursor) {
            result[cursor.key] = cursor.value;
            cursor.continue();
          } else {
            resolve(result);
          }
        };
        cursorReq.onerror = function () { reject(cursorReq.error); };
      });
    });
  }

  // ¿Sigue algún registro activo (o en la papelera) usando esta foto? Antes
  // de borrar los bytes de IndexedDB hay que confirmar que nadie más la usa
  // (una foto de inventario puede quedar compartida con la venta que la vendió).
  function isPhotoIdStillReferenced(photoId) {
    if (!photoId) return false;
    if (loadVentas().some(function (s) { return s.photoId === photoId; })) return true;
    if (loadInventario().some(function (i) { return i.photoId === photoId; })) return true;
    if (loadPapelera().some(function (e) { return e.data && e.data.photoId === photoId; })) return true;
    return false;
  }

  function deletePhotoIfOrphaned(photoId) {
    if (!photoId || isPhotoIdStillReferenced(photoId)) return;
    delete photoCache[photoId];
    deletePhotoFromDb(photoId);
  }

  function collectPhotoIdsInUse() {
    var ids = {};
    loadVentas().forEach(function (s) { if (s.photoId) ids[s.photoId] = true; });
    loadInventario().forEach(function (i) { if (i.photoId) ids[i.photoId] = true; });
    return Object.keys(ids);
  }

  // Atajo: la foto (dataUrl) de un artículo de inventario, o null si no tiene.
  function photoUrlOf(item) {
    return item && item.photoId ? (photoCache[item.photoId] || null) : null;
  }

  function categoryLabel(item) {
    if (!item) return "";
    if (item.category === "Otro") return item.categoryOther || "Otro";
    return item.category || "Otro";
  }

  var CATEGORY_EMOJI = {
    Cadena: "⛓️",
    Anillo: "💍",
    Conjunto: "✨",
    Colgante: "📿",
    Pulsera: "✨",
    Aros: "✨",
    Charms: "✨",
    Collar: "📿"
  };

  function categoryEmoji(item) {
    return CATEGORY_EMOJI[item && item.category] || "💎";
  }

  // ---------- Teléfono del cliente / WhatsApp ----------

  // wa.me exige el número internacional sin símbolos: solo dígitos.
  function phoneDigits(phone) {
    return String(phone || "").replace(/\D/g, "");
  }

  function whatsappUrl(phone, message) {
    var digits = phoneDigits(phone);
    if (!digits) return null;
    var url = "https://wa.me/" + digits;
    if (message) url += "?text=" + encodeURIComponent(message);
    return url;
  }

  // Devuelve el teléfono más reciente registrado para un cliente, buscando en
  // sus ventas de la más nueva a la más antigua.
  function getClientPhone(clientName) {
    if (!clientName) return null;
    var ventas = loadVentas().filter(function (s) {
      return s.buyerName === clientName && s.buyerPhone;
    });
    if (ventas.length === 0) return null;
    ventas.sort(function (a, b) {
      return String(b.saleDate).localeCompare(String(a.saleDate)) || (b.createdAt || 0) - (a.createdAt || 0);
    });
    return ventas[0].buyerPhone;
  }

  // Crea la fila "teléfono + botón de WhatsApp" reutilizable en búsqueda y deudas.
  // Si se pasa "message", el enlace abre WhatsApp con ese texto ya escrito.
  function buildClientContactRow(clientName, message) {
    var phone = getClientPhone(clientName);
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

  // ---------- Clientes VIP / frecuentes ----------

  function loadVipClients() {
    return loadFromStorage(VIP_CLIENTS_KEY);
  }

  function isVipClient(name) {
    return loadVipClients().indexOf(name) !== -1;
  }

  function toggleVipClient(name) {
    var vips = loadVipClients();
    var idx = vips.indexOf(name);
    if (idx === -1) vips.push(name);
    else vips.splice(idx, 1);
    saveToStorage(VIP_CLIENTS_KEY, vips);
  }

  // Botón ⭐ reutilizable para marcar/desmarcar un cliente como VIP.
  function buildVipToggleButton(clientName, onToggle) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "vip-toggle-btn";
    var vip = isVipClient(clientName);
    btn.textContent = vip ? "⭐" : "☆";
    btn.title = vip ? "Quitar de clientes VIP" : "Marcar como cliente VIP";
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      toggleVipClient(clientName);
      if (onToggle) onToggle();
    });
    return btn;
  }

  function buildDebtReminderMessage(clientName, pendingAmount) {
    return "Hola " + clientName + ", ¿cómo estás? Espero estés bien. Le recuerdo que tiene una deuda pendiente de " +
      formatCurrency(pendingAmount) + " 😊. Este es un mensaje generado automáticamente.";
  }

  // Comprobante de venta: se ofrece enviar por WhatsApp justo al terminar de registrar una venta nueva.
  function buildSaleReceiptMessage(sale) {
    var lines = ["¡Hola " + sale.buyerName + "! 💎 Muchas gracias por tu compra:", ""];
    saleItems(sale).forEach(function (item) {
      lines.push(categoryEmoji(item) + " " + categoryLabel(item) + (item.modelo ? " - " + item.modelo : ""));
    });
    lines.push("");
    if (sale.discountAmount > 0) {
      lines.push("Subtotal: " + formatCurrency(sale.subtotal));
      var discountLabel = sale.discountType === "percent" ? " (" + sale.discountValue + "%)" : "";
      lines.push("🏷️ Descuento" + discountLabel + ": -" + formatCurrency(sale.discountAmount));
    }
    lines.push("💰 Total: " + formatCurrency(sale.saleValue));
    lines.push("🧾 Tipo de venta: " + ((sale.saleType || "contado") === "cuotas" ? "En cuotas" : "Contado"));
    if ((sale.saleType || "contado") === "cuotas") {
      lines.push("🔔 Cuando se acerque la fecha de pago, te enviaremos un recordatorio automáticamente.");
    }
    lines.push("");
    lines.push("¡Gracias por tu confianza! ✨");
    return lines.join("\n");
  }

  // Días de atraso de un cliente: se toma la fecha de pago pactada más
  // antigua entre sus ventas en cuotas todavía pendientes.
  function clientOverdueDays(debt) {
    var dates = debt.ventas.map(function (v) { return v.agreedPaymentDate; }).filter(Boolean);
    if (dates.length === 0) return null;
    dates.sort();
    var earliest = new Date(dates[0] + "T00:00:00");
    var today = new Date(todayStamp() + "T00:00:00");
    var diffDays = Math.round((today - earliest) / (1000 * 60 * 60 * 24));
    return diffDays;
  }

  function formatOverdueLabel(days) {
    if (days === null || days <= 0) return null;
    if (days < 7) return days === 1 ? "1 día de atraso" : days + " días de atraso";
    if (days < 30) {
      var weeks = Math.floor(days / 7);
      return weeks === 1 ? "1 semana de atraso" : weeks + " semanas de atraso";
    }
    var months = Math.floor(days / 30);
    return months === 1 ? "1 mes de atraso" : months + " meses de atraso";
  }

  // =========================================================
  // MIGRACIÓN de datos heredados (v1 -> v2)
  // =========================================================

  function normalizeLegacyInstallment(i) {
    if (i.paid !== undefined) return i;
    return { paid: !!i.date, date: i.date || null, paidAmount: null };
  }

  // Convierte un registro de "cuota" del sistema antiguo (con número de cuotas
  // fijas) en una venta unificada (saleType "cuotas") más, si corresponde, un
  // abono que representa lo ya pagado históricamente bajo ese esquema.
  function migrateCuotaRecord(cuota) {
    var legacyItems = Array.isArray(cuota.items) && cuota.items.length > 0
      ? cuota.items
      : (cuota.inventoryId ? [{ inventoryId: cuota.inventoryId, jewelName: cuota.jewelName || null }] : []);

    var items;
    if (legacyItems.length > 0) {
      var per = (Number(cuota.saleValue) || 0) / legacyItems.length;
      items = legacyItems.map(function (ci) {
        return {
          category: "Otro",
          categoryOther: "Migrado",
          modelo: ci.jewelName || "",
          saleValue: per,
          inventoryId: ci.inventoryId || null,
          jewelName: ci.jewelName || ""
        };
      });
    } else {
      items = [{
        category: "Otro",
        categoryOther: "Migrado de cuotas",
        modelo: cuota.jewelName || "",
        saleValue: Number(cuota.saleValue) || 0,
        inventoryId: null,
        jewelName: cuota.jewelName || ""
      }];
    }

    var newSale = {
      id: cuota.id || uid(),
      saleType: "cuotas",
      items: items,
      saleValue: Number(cuota.saleValue) || 0,
      saleDate: cuota.saleDate,
      buyerName: cuota.clientName || "",
      paymentMethod: "",
      agreedPaymentDate: cuota.agreedPaymentDate || null,
      photoId: null,
      createdAt: cuota.createdAt || Date.now(),
      lastEditedAt: cuota.lastEditedAt || null
    };

    var totalPaid = 0;
    var lastPaidDate = cuota.saleDate;
    var installments = Array.isArray(cuota.installments) ? cuota.installments : [];
    var per2 = (Number(cuota.saleValue) || 0) / (installments.length || 1);
    installments.forEach(function (raw) {
      var inst = normalizeLegacyInstallment(raw);
      if (inst.paid) {
        totalPaid += inst.paidAmount != null ? Number(inst.paidAmount) : per2;
        if (inst.date) lastPaidDate = inst.date;
      }
    });

    var abono = null;
    if (totalPaid > 0) {
      abono = {
        id: uid(),
        clientName: cuota.clientName || "",
        amount: Math.round(totalPaid),
        date: lastPaidDate || cuota.saleDate,
        note: "Abono migrado del sistema anterior de cuotas",
        createdAt: Date.now()
      };
    }

    return { venta: newSale, abono: abono };
  }

  // Convierte un registro de venta del formato antiguo (con owner/code/jewelName
  // sueltos) al nuevo esquema de items con category/modelo.
  function migrateLegacySaleItems(sale) {
    if (sale.saleType === undefined) sale.saleType = "contado";
    if (sale.paymentMethod === undefined || sale.paymentMethod === null) sale.paymentMethod = "";
    if (sale.agreedPaymentDate === undefined) sale.agreedPaymentDate = null;
    if (sale.buyerPhone === undefined) sale.buyerPhone = "";

    var rawItems = Array.isArray(sale.items) && sale.items.length > 0
      ? sale.items
      : [{ jewelName: sale.jewelName, code: sale.code || null, saleValue: sale.saleValue, inventoryId: sale.inventoryId || null }];

    sale.items = rawItems.map(function (it) {
      if (it.category !== undefined) return it; // ya migrado
      return {
        category: "Otro",
        categoryOther: it.jewelName || "Sin especificar",
        modelo: it.code || "",
        saleValue: Number(it.saleValue) || 0,
        inventoryId: it.inventoryId || null,
        jewelName: it.jewelName || ""
      };
    });
  }

  // Convierte un artículo de inventario del formato antiguo (name/sold/
  // actualSaleValue/soldAt/linkedSaleId) al nuevo esquema (category/modelo/
  // stock/soldUnits). Devuelve true si el artículo fue modificado.
  function migrateLegacyInventoryItem(item, ventasForLookup) {
    if (item.category !== undefined) return false;
    var wasSold = !!item.sold;
    item.category = "Otro";
    item.categoryOther = "Migrado";
    item.modelo = item.name || "";
    item.stock = wasSold ? 0 : 1;
    var buyerName = null;
    if (wasSold && item.linkedSaleId && ventasForLookup) {
      var sale = ventasForLookup.find(function (s) { return s.id === item.linkedSaleId; });
      if (sale) buyerName = sale.buyerName;
    }
    item.soldUnits = wasSold ? [{
      id: uid(),
      saleId: item.linkedSaleId || null,
      buyerName: buyerName,
      date: item.soldAt || null,
      value: item.actualSaleValue != null ? Number(item.actualSaleValue) : Number(item.saleValue)
    }] : [];
    delete item.name;
    delete item.sold;
    delete item.actualSaleValue;
    delete item.soldAt;
    delete item.linkedSaleId;
    delete item.linkedSaleType;
    return true;
  }

  function runMigration() {
    var inventario = loadInventario();
    var invChanged = false;
    var ventasForInvLookup = loadVentas();
    inventario.forEach(function (item) {
      if (!item.store) {
        item.store = "nancy";
        invChanged = true;
      }
      if (item.provider === undefined) {
        item.provider = "";
        invChanged = true;
      }
      if (migrateLegacyInventoryItem(item, ventasForInvLookup)) {
        invChanged = true;
      }
    });
    if (invChanged) saveInventario(inventario);

    if (localStorage.getItem(MIGRATION_FLAG_KEY)) return;

    var ventas = loadVentas();
    var abonos = loadAbonos();
    var ventasChanged = false;

    ventas.forEach(function (sale) {
      if (sale.saleType === undefined || !Array.isArray(sale.items) || (sale.items.length && sale.items[0].category === undefined)) {
        migrateLegacySaleItems(sale);
        ventasChanged = true;
      }
    });

    var legacyCuotas = loadFromStorage(CUOTAS_KEY);
    if (legacyCuotas.length > 0) {
      legacyCuotas.forEach(function (cuota) {
        var result = migrateCuotaRecord(cuota);
        ventas.push(result.venta);
        if (result.abono) abonos.push(result.abono);
      });
      saveToStorage(CUOTAS_KEY, []);
      ventasChanged = true;
    }

    // Papelera: convierte entradas heredadas de tipo "cuota" a "venta".
    var trash = loadPapelera();
    var trashChanged = false;
    trash.forEach(function (entry) {
      if (entry.type === "cuota") {
        var res = migrateCuotaRecord(entry.data);
        entry.type = "venta";
        entry.data = res.venta;
        trashChanged = true;
      } else if (entry.type === "venta" && entry.data) {
        migrateLegacySaleItems(entry.data);
        trashChanged = true;
      }
    });
    if (trashChanged) savePapelera(trash);

    if (ventasChanged) saveVentas(ventas);
    saveAbonos(abonos);
    localStorage.setItem(MIGRATION_FLAG_KEY, "1");
  }

  runMigration();

  // Convierte fotos que todavía están embebidas (base64) en ventas/inventario/
  // papelera —de antes de mover las fotos a IndexedDB— a referencias photoId,
  // subiendo los bytes a IndexedDB. Se llama ya con photoCache cargado desde
  // IndexedDB, para no pisar nada. Devuelve una promesa.
  function migratePhotosToIndexedDb() {
    var writes = [];

    var ventas = loadVentas();
    var ventasChanged = false;
    ventas.forEach(function (sale) {
      if (sale.photo && typeof sale.photo === "string" && !sale.photoId) {
        var saleId = uid();
        photoCache[saleId] = sale.photo;
        writes.push(savePhotoToDb(saleId, sale.photo));
        sale.photoId = saleId;
        ventasChanged = true;
      }
      if (sale.photo !== undefined) {
        delete sale.photo;
        ventasChanged = true;
      }
    });
    if (ventasChanged) saveVentas(ventas);

    var inventario = loadInventario();
    var invChanged = false;
    inventario.forEach(function (item) {
      if (item.photo && typeof item.photo === "string" && !item.photoId) {
        var invId = uid();
        photoCache[invId] = item.photo;
        writes.push(savePhotoToDb(invId, item.photo));
        item.photoId = invId;
        invChanged = true;
      }
      if (item.photo !== undefined) {
        delete item.photo;
        invChanged = true;
      }
    });
    if (invChanged) saveInventario(inventario);

    var trash = loadPapelera();
    var trashChanged = false;
    trash.forEach(function (entry) {
      if (!entry.data) return;
      if (entry.data.photo && typeof entry.data.photo === "string" && !entry.data.photoId) {
        var trashId = uid();
        photoCache[trashId] = entry.data.photo;
        writes.push(savePhotoToDb(trashId, entry.data.photo));
        entry.data.photoId = trashId;
        trashChanged = true;
      }
      if (entry.data.photo !== undefined) {
        delete entry.data.photo;
        trashChanged = true;
      }
    });
    if (trashChanged) savePapelera(trash);

    return Promise.all(writes);
  }

  // ---------- Tabs ----------

  var tabsNav = document.getElementById("tabs");
  var tabVentasBtn = document.getElementById("tab-ventas-btn");
  var tabAbonosBtn = document.getElementById("tab-abonos-btn");
  var tabInventarioBtn = document.getElementById("tab-inventario-btn");
  var tabEstadisticasBtn = document.getElementById("tab-estadisticas-btn");
  var tabVentasPanel = document.getElementById("tab-ventas");
  var tabAbonosPanel = document.getElementById("tab-abonos");
  var tabInventarioPanel = document.getElementById("tab-inventario");
  var tabEstadisticasPanel = document.getElementById("tab-estadisticas");
  var globalSearchInput = document.getElementById("global-search-input");
  var searchResultsSection = document.getElementById("search-results");
  var searchResultsList = document.getElementById("search-results-list");
  var searchResultsEmpty = document.getElementById("search-results-empty");

  function showTabPanels(tab) {
    tabVentasPanel.classList.toggle("hidden", tab !== "ventas");
    tabAbonosPanel.classList.toggle("hidden", tab !== "abonos");
    tabInventarioPanel.classList.toggle("hidden", tab !== "inventario");
    tabEstadisticasPanel.classList.toggle("hidden", tab !== "estadisticas");
  }

  function activeTabName() {
    if (tabAbonosBtn.classList.contains("active")) return "abonos";
    if (tabInventarioBtn.classList.contains("active")) return "inventario";
    if (tabEstadisticasBtn.classList.contains("active")) return "estadisticas";
    return "ventas";
  }

  function activateTab(tab) {
    globalSearchInput.value = "";
    searchResultsSection.classList.add("hidden");
    searchResultsList.innerHTML = "";
    tabsNav.classList.remove("hidden");

    tabVentasBtn.classList.toggle("active", tab === "ventas");
    tabAbonosBtn.classList.toggle("active", tab === "abonos");
    tabInventarioBtn.classList.toggle("active", tab === "inventario");
    tabEstadisticasBtn.classList.toggle("active", tab === "estadisticas");
    showTabPanels(tab);

    if (tab === "estadisticas") renderEstadisticas();
  }

  tabVentasBtn.addEventListener("click", function () {
    activateTab("ventas");
  });
  tabAbonosBtn.addEventListener("click", function () {
    activateTab("abonos");
  });
  tabInventarioBtn.addEventListener("click", function () {
    activateTab("inventario");
  });
  tabEstadisticasBtn.addEventListener("click", function () {
    activateTab("estadisticas");
  });

  // ---------- Vínculo venta <-> inventario ----------

  // Descuenta 1 unidad del stock del artículo y registra el evento de venta
  // (comprador, fecha, valor) en su historial. info: { saleId, buyerName, date, value }.
  function decrementInventoryStock(invId, info) {
    if (!invId) return;
    var inventario = loadInventario();
    var item = inventario.find(function (i) {
      return i.id === invId;
    });
    if (!item) return;
    if (!Array.isArray(item.soldUnits)) item.soldUnits = [];
    item.stock = Math.max(0, (Number(item.stock) || 0) - 1);
    item.soldUnits.push({
      id: uid(),
      saleId: (info && info.saleId) || null,
      buyerName: (info && info.buyerName) || null,
      date: (info && info.date) || todayStamp(),
      value: info && info.value != null ? Number(info.value) : Number(item.saleValue)
    });
    saveInventario(inventario);
  }

  // Deshace un vínculo venta<->inventario: repone 1 unidad al stock y elimina
  // la entrada del historial que corresponde a esa venta específica.
  function restoreInventoryStock(invId, saleId) {
    if (!invId) return;
    var inventario = loadInventario();
    var item = inventario.find(function (i) {
      return i.id === invId;
    });
    if (!item) return;
    item.stock = (Number(item.stock) || 0) + 1;
    if (Array.isArray(item.soldUnits) && saleId) {
      var idx = item.soldUnits.findIndex(function (u) { return u.saleId === saleId; });
      if (idx !== -1) item.soldUnits.splice(idx, 1);
    }
    saveInventario(inventario);
  }

  // Actualiza los datos (comprador/fecha/valor) del historial ya vinculado a
  // una venta, sin afectar el stock (usado cuando se edita una venta existente).
  function updateInventorySoldUnitInfo(invId, saleId, fields) {
    if (!invId) return;
    var inventario = loadInventario();
    var item = inventario.find(function (i) { return i.id === invId; });
    if (!item || !Array.isArray(item.soldUnits)) return;
    var unit = item.soldUnits.find(function (u) { return u.saleId === saleId; });
    if (!unit) return;
    Object.keys(fields).forEach(function (k) { unit[k] = fields[k]; });
    saveInventario(inventario);
  }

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
      venta: "¿Mover este registro a la papelera?"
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
    trash.push({ id: uid(), type: type, data: data, deletedAt: Date.now() });
    savePapelera(trash);
  }

  confirmDeleteBtn.addEventListener("click", function () {
    if (!pendingDelete) return;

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
        addToTrash("venta", removedVenta);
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
        addToTrash("abono", removedAbono);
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
            if (!s.photoId) {
              var linked = saleItems(s).some(function (i) { return i.inventoryId === removedItem.id; });
              if (linked) {
                s.photoId = removedItem.photoId;
                touched = true;
              }
            }
          });
          if (touched) saveVentas(ventasAll);
        }
        addToTrash("inventario", removedItem);
        saveInventario(inventario);
      }
      if (editingInvId === pendingDelete.id) resetInvForm();
    }

    closeConfirmModal();
    updateTrashCount();
    renderAll();
    showToast("Movido a la papelera.");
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
    if (entry && entry.data && entry.data.photoId) deletePhotoIfOrphaned(entry.data.photoId);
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
    var photoIds = trash.map(function (e) { return e.data && e.data.photoId; }).filter(Boolean);
    savePapelera([]);
    photoIds.forEach(deletePhotoIfOrphaned);
    renderTrashModal();
    updateTrashCount();
    showToast("Papelera vaciada.");
  });

  // ---------- Nombres conocidos (autocompletar) ----------

  var knownNamesDatalist = document.getElementById("known-names-list");

  function refreshKnownNames() {
    var names = new Set();
    loadVentas().forEach(function (s) {
      if (s.buyerName) names.add(s.buyerName);
    });
    loadAbonos().forEach(function (a) {
      if (a.clientName) names.add(a.clientName);
    });

    var sorted = Array.from(names).sort(function (a, b) {
      return a.localeCompare(b);
    });

    knownNamesDatalist.innerHTML = "";
    sorted.forEach(function (name) {
      var opt = document.createElement("option");
      opt.value = name;
      knownNamesDatalist.appendChild(opt);
    });
  }

  // ---------- Photo lightbox ----------

  var photoLightbox = document.getElementById("photo-lightbox");
  var photoLightboxImg = document.getElementById("photo-lightbox-img");
  var photoLightboxClose = document.getElementById("photo-lightbox-close");
  var photoLightboxDownload = document.getElementById("photo-lightbox-download");
  var currentLightboxLabel = "joya";

  function openLightbox(dataUrl, label) {
    photoLightboxImg.src = dataUrl;
    currentLightboxLabel = label || "joya";
    photoLightbox.classList.remove("hidden");
  }
  function closeLightbox() {
    photoLightbox.classList.add("hidden");
    photoLightboxImg.src = "";
  }
  photoLightboxClose.addEventListener("click", closeLightbox);
  photoLightboxDownload.addEventListener("click", function () {
    if (photoLightboxImg.src.indexOf("data:") === 0) downloadDataUrl(slugifyFilename(currentLightboxLabel) + ".jpg", photoLightboxImg.src);
  });
  photoLightbox.addEventListener("click", function (e) {
    if (e.target === photoLightbox) closeLightbox();
  });

  // ---------- Fotos: captura y compresión ----------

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

  // El picker maneja "photoId" (referencia), no los bytes de la foto. Al
  // capturar una foto nueva, se guarda de inmediato en memoria (photoCache)
  // para mostrarla al instante, pero recién se escribe en IndexedDB cuando
  // se llama a commit() — eso ocurre después de guardar el registro con
  // éxito, para no dejar fotos huérfanas si el usuario cancela el formulario.
  function createPhotoPicker(ids) {
    var captureInput = document.getElementById(ids.capture);
    var uploadInput = document.getElementById(ids.upload);
    var wrap = document.getElementById(ids.wrap);
    var preview = document.getElementById(ids.preview);
    var removeBtn = document.getElementById(ids.remove);
    var currentPhotoId = null;
    var originalPhotoId = null;
    var pendingDataUrl = null;

    function showPreview(dataUrl) {
      if (dataUrl) {
        preview.src = dataUrl;
        wrap.classList.remove("hidden");
      } else {
        preview.src = "";
        wrap.classList.add("hidden");
      }
    }

    function set(photoId) {
      originalPhotoId = photoId || null;
      currentPhotoId = photoId || null;
      pendingDataUrl = null;
      showPreview(photoId ? photoCache[photoId] : null);
    }

    function handle(file) {
      if (!file) return;
      compressImage(file)
        .then(function (dataUrl) {
          currentPhotoId = uid();
          pendingDataUrl = dataUrl;
          showPreview(dataUrl);
        })
        .catch(function () {
          showToast("No se pudo procesar la foto.");
        });
    }

    captureInput.addEventListener("change", function (e) {
      handle(e.target.files[0]);
      e.target.value = "";
    });
    uploadInput.addEventListener("change", function (e) {
      handle(e.target.files[0]);
      e.target.value = "";
    });
    removeBtn.addEventListener("click", function () {
      currentPhotoId = null;
      pendingDataUrl = null;
      showPreview(null);
    });

    return {
      getPhotoId: function () {
        return currentPhotoId;
      },
      set: set,
      // Persiste la foto nueva (si hay) en IndexedDB y borra la anterior de
      // IndexedDB si fue reemplazada o quitada y ya no la usa nada más.
      commit: function () {
        var ops = [];
        if (pendingDataUrl && currentPhotoId) {
          photoCache[currentPhotoId] = pendingDataUrl;
          ops.push(savePhotoToDb(currentPhotoId, pendingDataUrl));
        }
        if (originalPhotoId && originalPhotoId !== currentPhotoId) {
          var oldId = originalPhotoId;
          ops.push(Promise.resolve().then(function () { deletePhotoIfOrphaned(oldId); }));
        }
        originalPhotoId = currentPhotoId;
        pendingDataUrl = null;
        return Promise.all(ops);
      }
    };
  }

  var salePhotoPicker = createPhotoPicker({
    capture: "photo-capture-input",
    upload: "photo-upload-input",
    wrap: "photo-preview-wrap",
    preview: "photo-preview",
    remove: "remove-photo-btn"
  });

  var invPhotoPicker = createPhotoPicker({
    capture: "inv-photo-capture-input",
    upload: "inv-photo-upload-input",
    wrap: "inv-photo-preview-wrap",
    preview: "inv-photo-preview",
    remove: "inv-remove-photo-btn"
  });

  // ---------- Selector de artículos del inventario ----------

  // Variante para filas creadas dinámicamente (venta con varios artículos):
  // busca los elementos por clase dentro de la fila en vez de por id fijo.
  function createInventoryPickerScoped(root, onSelect, onClear) {
    return buildInventoryPicker({
      searchInput: root.querySelector(".item-inv-search"),
      suggestionsEl: root.querySelector(".item-inv-suggestions"),
      selectedEl: root.querySelector(".item-inv-selected"),
      selectedImg: root.querySelector(".item-inv-selected-img"),
      selectedName: root.querySelector(".item-inv-selected-name"),
      clearBtn: root.querySelector(".item-inv-clear")
    }, onSelect, onClear);
  }

  function buildInventoryPicker(els, onSelect, onClear) {
    var searchInput = els.searchInput;
    var suggestionsEl = els.suggestionsEl;
    var selectedEl = els.selectedEl;
    var selectedImg = els.selectedImg;
    var selectedName = els.selectedName;
    var clearBtn = els.clearBtn;
    var selectedId = null;
    var hideTimer = null;

    function hideSuggestions() {
      suggestionsEl.classList.add("hidden");
      suggestionsEl.innerHTML = "";
    }

    function renderSuggestions() {
      var query = searchInput.value.trim().toLowerCase();
      if (!query) {
        hideSuggestions();
        return;
      }

      var matches = loadInventario().filter(function (item) {
        return (Number(item.stock) || 0) > 0 && invItemLabel(item).toLowerCase().indexOf(query) !== -1;
      }).slice(0, 8);

      suggestionsEl.innerHTML = "";

      if (matches.length === 0) {
        var empty = document.createElement("div");
        empty.className = "inv-suggestion-empty";
        empty.textContent = "Sin artículos disponibles con ese nombre.";
        suggestionsEl.appendChild(empty);
        suggestionsEl.classList.remove("hidden");
        return;
      }

      matches.forEach(function (item) {
        var row = document.createElement("div");
        row.className = "inv-suggestion";

        var itemPhotoUrl = photoUrlOf(item);
        if (itemPhotoUrl) {
          var img = document.createElement("img");
          img.src = itemPhotoUrl;
          img.className = "inv-suggestion-thumb";
          img.alt = "";
          row.appendChild(img);
        } else {
          var ph = document.createElement("span");
          ph.className = "inv-suggestion-placeholder";
          ph.textContent = "💎";
          row.appendChild(ph);
        }

        var textWrap = document.createElement("div");
        var nameEl = document.createElement("div");
        nameEl.className = "inv-suggestion-name";
        nameEl.textContent = invItemLabel(item);
        var storeTag = document.createElement("span");
        storeTag.className = "item-inv-store-tag";
        storeTag.textContent = item.store === "rosa" ? "Sra Rosa" : "Nancy";
        nameEl.appendChild(storeTag);
        var metaEl = document.createElement("div");
        metaEl.className = "inv-suggestion-meta";
        metaEl.textContent = "Venta " + formatCurrency(item.saleValue) + " · compra " + formatCurrency(item.purchaseValue) + " · stock " + (Number(item.stock) || 0);
        textWrap.appendChild(nameEl);
        textWrap.appendChild(metaEl);
        row.appendChild(textWrap);

        // mousedown se dispara antes que blur, así el clic no se pierde.
        row.addEventListener("mousedown", function (e) {
          e.preventDefault();
          select(item);
        });

        suggestionsEl.appendChild(row);
      });

      suggestionsEl.classList.remove("hidden");
    }

    function select(item) {
      selectedId = item.id;
      selectedName.textContent = invItemLabel(item);
      var selectPhotoUrl = photoUrlOf(item);
      if (selectPhotoUrl) {
        selectedImg.src = selectPhotoUrl;
        selectedImg.classList.remove("hidden");
      } else {
        selectedImg.src = "";
        selectedImg.classList.add("hidden");
      }
      selectedEl.classList.remove("hidden");
      searchInput.value = "";
      searchInput.classList.add("hidden");
      hideSuggestions();
      if (onSelect) onSelect(item);
    }

    function clear(silent) {
      selectedId = null;
      selectedEl.classList.add("hidden");
      selectedImg.src = "";
      selectedName.textContent = "";
      searchInput.value = "";
      searchInput.classList.remove("hidden");
      hideSuggestions();
      if (!silent && onClear) onClear();
    }

    function selectById(id) {
      if (!id) {
        clear(true);
        return;
      }
      var item = loadInventario().find(function (i) {
        return i.id === id;
      });
      if (!item) {
        clear(true);
        return;
      }
      selectedId = item.id;
      selectedName.textContent = invItemLabel(item);
      var byIdPhotoUrl = photoUrlOf(item);
      if (byIdPhotoUrl) {
        selectedImg.src = byIdPhotoUrl;
        selectedImg.classList.remove("hidden");
      } else {
        selectedImg.src = "";
        selectedImg.classList.add("hidden");
      }
      selectedEl.classList.remove("hidden");
      searchInput.value = "";
      searchInput.classList.add("hidden");
    }

    searchInput.addEventListener("input", renderSuggestions);
    searchInput.addEventListener("focus", renderSuggestions);
    searchInput.addEventListener("blur", function () {
      hideTimer = setTimeout(hideSuggestions, 150);
    });
    // Enter aquí buscaría enviar el formulario completo, no seleccionar.
    searchInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") e.preventDefault();
    });
    clearBtn.addEventListener("click", function () {
      if (hideTimer) clearTimeout(hideTimer);
      clear(false);
    });

    return {
      getId: function () {
        return selectedId;
      },
      selectById: selectById,
      clear: clear
    };
  }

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

  var monthsWrapper = document.getElementById("ventas-months-wrapper");
  var emptyState = document.getElementById("empty-state");
  var totalVendidoEl = document.getElementById("total-vendido");
  var totalVentasEl = document.getElementById("total-ventas");
  var ventasTotalLabelEl = document.getElementById("ventas-total-label");
  var ventasCountLabelEl = document.getElementById("ventas-count-label");
  var ventasTypeBreakdownEl = document.getElementById("ventas-type-breakdown");
  var ventasFilterSaletypeEl = document.getElementById("ventas-filter-saletype");
  var ventasFilterMethodEl = document.getElementById("ventas-filter-method");

  // Cada fila del multi-artículo es un objeto: { el, picker, getValues(), loadValues(item) }
  var saleItemRows = [];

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
        jewelName: modeloInput.value.trim()
      };
    }

    function loadValues(item) {
      categorySelect.value = JEWEL_TYPES.indexOf(item.category) !== -1 ? item.category : "Otro";
      otherField.classList.toggle("hidden", categorySelect.value !== "Otro");
      otherInput.value = categorySelect.value === "Otro" ? (item.categoryOther || "") : "";
      modeloInput.value = item.modelo || item.jewelName || "";
      valueInput.value = item.saleValue || "";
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
    updateSaleTotal();
  }

  function startEditSale(id) {
    var sale = loadVentas().find(function (s) {
      return s.id === id;
    });
    if (!sale) return;

    editingSaleId = id;
    saleIdInput.value = id;
    saleDateInput.value = sale.saleDate;
    saleAgreedDateInput.value = sale.agreedPaymentDate || "";
    saleInstallmentsInput.value = sale.installmentsCount || "";
    buyerNameInput.value = sale.buyerName;
    fillBuyerPhoneFields(sale.buyerPhone || "");
    salePaymentMethodSelect.value = sale.paymentMethod || "";
    setSaleType(sale.saleType || "contado");
    salePhotoPicker.set(sale.photoId || null);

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
        sales[idx].photoId = salePhotoPicker.getPhotoId();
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
        photoId: salePhotoPicker.getPhotoId(),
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
      salePhotoPicker.commit().then(renderAll);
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

    var sales = allSales.filter(function (s) {
      if (saletypeFilter && (s.saleType || "contado") !== saletypeFilter) return false;
      if (methodFilter === "sin_especificar" && s.paymentMethod) return false;
      if (methodFilter && methodFilter !== "sin_especificar" && s.paymentMethod !== methodFilter) return false;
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

    if (sales.length === 0 && (saletypeFilter || methodFilter)) {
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

  function buildVentaTableRow(sale) {
    var tr = document.createElement("tr");

    var tdPhoto = document.createElement("td");
    var photo = resolveSalePhoto(sale);
    var items = saleItems(sale);
    if (photo) {
      var img = document.createElement("img");
      img.src = photo;
      img.className = "thumb";
      img.alt = "Foto de la venta";
      img.addEventListener("click", function () {
        var label = items.length > 0 ? categoryLabel(items[0]) + (items[0].modelo ? " - " + items[0].modelo : "") : "venta";
        openLightbox(photo, label);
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
    items.forEach(function (item, i) {
      var nameLine = document.createElement("div");
      nameLine.textContent = (items.length > 1 ? (i + 1) + ". " : "") + categoryLabel(item);
      tdName.appendChild(nameLine);
      var modeloLine = document.createElement("div");
      modeloLine.className = "inv-linked-note";
      modeloLine.textContent = "Modelo: " + (item.modelo || item.jewelName || "—") + (item.inventoryId ? " · Del inventario" : "");
      tdName.appendChild(modeloLine);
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
  var invEmptyState = document.getElementById("inv-empty-state");
  var invStockSection = document.getElementById("inv-stock-section");
  var invStockList = document.getElementById("inv-stock-list");
  var invStockEmpty = document.getElementById("inv-stock-empty");
  var invStockTotal = document.getElementById("inv-stock-total");
  var invLowStockSummary = document.getElementById("inv-low-stock-summary");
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

  function setInvStore(store) {
    currentInvStore = store === "rosa" ? "rosa" : "nancy";
    invStoreNancyBtn.classList.toggle("active", currentInvStore === "nancy");
    invStoreRosaBtn.classList.toggle("active", currentInvStore === "rosa");
    invTableTitle.textContent = "Inventario " + storeLabel(currentInvStore);
    if (!editingInvId) {
      formTitleInv.textContent = "Agregar artículo al inventario " + storeLabel(currentInvStore);
    }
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

  cancelEditInvBtn.addEventListener("click", resetInvForm);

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
        inventario[idx].category = data.category;
        inventario[idx].categoryOther = data.categoryOther;
        inventario[idx].modelo = data.modelo;
        inventario[idx].provider = data.provider;
        inventario[idx].purchaseValue = Number(data.purchaseValue);
        inventario[idx].saleValue = Number(data.saleValue);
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
        createdAt: Date.now()
      });
      showToast("Artículo agregado al inventario " + storeLabel(currentInvStore) + ".");
    }

    if (saveInventario(inventario)) {
      invPhotoPicker.commit().then(renderAll);
      resetInvForm();
      renderAll();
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

    if (stock > 0 && stock <= LOW_STOCK_THRESHOLD) {
      var lowStockEl = document.createElement("div");
      lowStockEl.className = "low-stock-badge";
      lowStockEl.textContent = "⚠️ Stock bajo";
      body.appendChild(lowStockEl);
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

  function renderInventario() {
    var inventarioStore = loadInventario().filter(function (i) {
      return (i.store || "nancy") === currentInvStore;
    });
    var query = invFilterInput.value.trim().toLowerCase();

    var stock = [];
    var soldRows = [];
    var stockTotal = 0;
    var soldTotal = 0;
    var lowStockCount = 0;

    inventarioStore.forEach(function (item) {
      var itemStock = Number(item.stock) || 0;
      if (itemStock > 0 && itemStock <= LOW_STOCK_THRESHOLD) lowStockCount += 1;
      stockTotal += (Number(item.stock) || 0) * (Number(item.saleValue) || 0);
      (item.soldUnits || []).forEach(function (unit) {
        soldTotal += Number(unit.value) || 0;
      });

      if (query && invItemLabel(item).toLowerCase().indexOf(query) === -1) return;

      if ((Number(item.stock) || 0) > 0) stock.push(item);
      (item.soldUnits || []).forEach(function (unit) {
        soldRows.push({ item: item, unit: unit });
      });
    });

    stock.sort(function (a, b) {
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    soldRows.sort(function (a, b) {
      return String(b.unit.date || "").localeCompare(String(a.unit.date || ""));
    });

    invEmptyState.classList.toggle("hidden", inventarioStore.length !== 0);
    invStockSection.classList.toggle("hidden", inventarioStore.length === 0);
    invSoldSection.classList.toggle("hidden", inventarioStore.length === 0);

    invStockList.innerHTML = "";
    stock.forEach(function (item) {
      invStockList.appendChild(buildInvCard(item));
    });
    invStockEmpty.classList.toggle("hidden", !(inventarioStore.length > 0 && stock.length === 0));

    invSoldList.innerHTML = "";
    soldRows.forEach(function (row) {
      invSoldList.appendChild(buildSoldUnitCard(row.item, row.unit));
    });
    invSoldEmpty.classList.toggle("hidden", !(inventarioStore.length > 0 && soldRows.length === 0));

    invStockTotal.textContent = formatCurrency(stockTotal);
    invSoldTotal.textContent = formatCurrency(soldTotal);

    invLowStockSummary.classList.toggle("hidden", lowStockCount === 0);
    if (lowStockCount > 0) {
      invLowStockSummary.textContent = "⚠️ " + lowStockCount + (lowStockCount === 1 ? " artículo con stock bajo (" : " artículos con stock bajo (") + LOW_STOCK_THRESHOLD + " unidad(es) o menos).";
    }
  }

  invFilterInput.addEventListener("input", renderInventario);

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

  // =========================================================
  // ESTADÍSTICAS
  // =========================================================

  var estadPeriodSelect = document.getElementById("estad-period-select");
  var estadTotalVendido = document.getElementById("estad-total-vendido");
  var estadTotalVentas = document.getElementById("estad-total-ventas");
  var estadTicketPromedio = document.getElementById("estad-ticket-promedio");
  var estadTipoBreakdown = document.getElementById("estad-tipo-breakdown");
  var estadTopTipo = document.getElementById("estad-top-tipo");
  var estadTopTipoMeta = document.getElementById("estad-top-tipo-meta");
  var estadMargenTotal = document.getElementById("estad-margen-total");
  var estadMargenMeta = document.getElementById("estad-margen-meta");

  // Margen de ganancia real del negocio: solo se puede calcular sobre
  // artículos que salieron del inventario (ahí es donde vive el costo de
  // compra). Ventas manuales sin vínculo a inventario no tienen costo
  // registrado y quedan fuera de este total, aclarado en el subtítulo.
  function computeInventoryMargin(periodFilter) {
    var inventario = loadInventario();
    var total = 0;
    var count = 0;
    inventario.forEach(function (item) {
      (item.soldUnits || []).forEach(function (unit) {
        if (periodFilter === "all" || monthKey(unit.date) === periodFilter) {
          total += (Number(unit.value) || 0) - (Number(item.purchaseValue) || 0);
          count += 1;
        }
      });
    });
    return { total: total, count: count };
  }
  var estadTiposWrapper = document.getElementById("estad-tipos-wrapper");
  var estadEmptyState = document.getElementById("estad-empty-state");
  var estadTopBuyers4m = document.getElementById("estad-top-buyers-4m");
  var estadTopBuyers4mEmpty = document.getElementById("estad-top-buyers-4m-empty");
  var estadTopBuyers12m = document.getElementById("estad-top-buyers-12m");
  var estadTopBuyers12mEmpty = document.getElementById("estad-top-buyers-12m-empty");

  function dateMonthsAgo(n) {
    var d = new Date();
    d.setMonth(d.getMonth() - n);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function buildRankingRow(label, count, total, maxTotal) {
    var row = document.createElement("div");
    row.className = "estad-tipo-row";

    var nameEl = document.createElement("span");
    nameEl.className = "estad-tipo-name";
    nameEl.textContent = label;
    row.appendChild(nameEl);

    var barWrap = document.createElement("span");
    barWrap.className = "estad-tipo-bar-wrap";
    var barFill = document.createElement("span");
    barFill.className = "estad-tipo-bar-fill";
    barFill.style.width = (maxTotal > 0 ? Math.round((total / maxTotal) * 100) : 0) + "%";
    barWrap.appendChild(barFill);
    row.appendChild(barWrap);

    var valueEl = document.createElement("span");
    valueEl.className = "estad-tipo-value";
    valueEl.textContent = count + (count === 1 ? " venta · " : " ventas · ") + formatCurrency(total);
    row.appendChild(valueEl);

    return row;
  }

  function renderTopBuyers(wrapperEl, emptyEl, sinceDate) {
    var ventas = loadVentas().filter(function (s) { return s.saleDate >= sinceDate; });
    var byBuyer = {};
    ventas.forEach(function (s) {
      if (!s.buyerName) return;
      if (!byBuyer[s.buyerName]) byBuyer[s.buyerName] = { label: s.buyerName, count: 0, total: 0 };
      byBuyer[s.buyerName].count += 1;
      byBuyer[s.buyerName].total += Number(s.saleValue) || 0;
    });

    var list = Object.keys(byBuyer).map(function (k) { return byBuyer[k]; });
    list.sort(function (a, b) { return b.total - a.total; });
    list = list.slice(0, 5);
    var maxTotal = list.length > 0 ? list[0].total : 0;

    wrapperEl.innerHTML = "";
    emptyEl.classList.toggle("hidden", list.length !== 0);
    list.forEach(function (b) {
      wrapperEl.appendChild(buildRankingRow(b.label, b.count, b.total, maxTotal));
    });
  }

  function populateEstadPeriods() {
    var ventas = loadVentas();
    var months = new Set();
    ventas.forEach(function (s) { if (s.saleDate) months.add(monthKey(s.saleDate)); });
    var sortedMonths = Array.from(months).sort().reverse();

    var previousValue = estadPeriodSelect.value || currentEstadPeriod;
    estadPeriodSelect.innerHTML = "";
    var allOpt = document.createElement("option");
    allOpt.value = "all";
    allOpt.textContent = "Todo el tiempo";
    estadPeriodSelect.appendChild(allOpt);
    sortedMonths.forEach(function (key) {
      var opt = document.createElement("option");
      opt.value = key;
      opt.textContent = monthLabel(key);
      estadPeriodSelect.appendChild(opt);
    });

    var thisMonth = monthKey(todayStamp());
    var toSelect = sortedMonths.indexOf(previousValue) !== -1 || previousValue === "all"
      ? previousValue
      : (sortedMonths.indexOf(thisMonth) !== -1 ? thisMonth : "all");
    estadPeriodSelect.value = toSelect;
    currentEstadPeriod = toSelect;
  }

  estadPeriodSelect.addEventListener("change", function () {
    currentEstadPeriod = estadPeriodSelect.value;
    renderEstadisticas();
  });

  function renderEstadisticas() {
    populateEstadPeriods();

    var ventas = loadVentas().filter(function (s) {
      return currentEstadPeriod === "all" || monthKey(s.saleDate) === currentEstadPeriod;
    });

    var totalVendido = ventas.reduce(function (sum, s) { return sum + (Number(s.saleValue) || 0); }, 0);
    var totalContado = ventas.filter(function (s) { return (s.saleType || "contado") === "contado"; })
      .reduce(function (sum, s) { return sum + (Number(s.saleValue) || 0); }, 0);
    var totalCuotas = totalVendido - totalContado;
    var ticketPromedio = ventas.length > 0 ? totalVendido / ventas.length : 0;

    estadTotalVendido.textContent = formatCurrency(totalVendido);
    estadTotalVentas.textContent = String(ventas.length);
    estadTicketPromedio.textContent = formatCurrency(ticketPromedio);
    estadTipoBreakdown.textContent = ventas.length > 0
      ? "Contado: " + formatCurrency(totalContado) + " · Cuotas: " + formatCurrency(totalCuotas)
      : "";

    var byType = {};
    ventas.forEach(function (s) {
      saleItems(s).forEach(function (item) {
        var label = categoryLabel(item);
        if (!byType[label]) byType[label] = { label: label, count: 0, total: 0 };
        byType[label].count += 1;
        byType[label].total += Number(item.saleValue) || 0;
      });
    });

    var typeList = Object.keys(byType).map(function (k) { return byType[k]; });
    typeList.sort(function (a, b) { return b.total - a.total; });
    var maxTotal = typeList.length > 0 ? typeList[0].total : 0;

    estadTiposWrapper.innerHTML = "";
    estadEmptyState.classList.toggle("hidden", typeList.length !== 0);

    typeList.forEach(function (t) {
      estadTiposWrapper.appendChild(buildRankingRow(t.label, t.count, t.total, maxTotal));
    });

    if (typeList.length > 0) {
      estadTopTipo.textContent = typeList[0].label;
      estadTopTipoMeta.textContent = typeList[0].count + (typeList[0].count === 1 ? " venta · " : " ventas · ") + formatCurrency(typeList[0].total);
    } else {
      estadTopTipo.textContent = "—";
      estadTopTipoMeta.textContent = "";
    }

    renderTopBuyers(estadTopBuyers4m, estadTopBuyers4mEmpty, dateMonthsAgo(4));
    renderTopBuyers(estadTopBuyers12m, estadTopBuyers12mEmpty, dateMonthsAgo(12));

    var margin = computeInventoryMargin(currentEstadPeriod);
    estadMargenTotal.textContent = formatCurrency(margin.total);
    estadMargenMeta.textContent = margin.count > 0
      ? margin.count + " unidad(es) con costo registrado (solo artículos del inventario)"
      : "Sin artículos del inventario vendidos en este periodo";
  }

  function renderAll() {
    renderVentas();
    renderAbonos();
    renderInventario();
    renderEstadisticas();
    renderAppAlerts();
  }

  // =========================================================
  // Avisos al abrir la app: respaldo atrasado y pagos que vencen hoy
  // =========================================================

  var appAlertsEl = document.getElementById("app-alerts");
  var BACKUP_REMINDER_DAYS = 7;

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
    if (days === null || days >= BACKUP_REMINDER_DAYS) {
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

  // =========================================================
  // Búsqueda global
  // =========================================================

  function renderGlobalSearch() {
    var query = globalSearchInput.value.trim().toLowerCase();

    if (!query) {
      searchResultsSection.classList.add("hidden");
      searchResultsList.innerHTML = "";
      tabsNav.classList.remove("hidden");
      showTabPanels(activeTabName());
      return;
    }

    tabsNav.classList.add("hidden");
    showTabPanels(null);
    searchResultsSection.classList.remove("hidden");

    var ventas = loadVentas();
    var names = new Set();
    ventas.forEach(function (s) {
      if (s.buyerName && s.buyerName.toLowerCase().indexOf(query) !== -1) names.add(s.buyerName);
    });
    loadAbonos().forEach(function (a) {
      if (a.clientName && a.clientName.toLowerCase().indexOf(query) !== -1) names.add(a.clientName);
    });

    var sortedNames = Array.from(names).sort(function (a, b) {
      return a.localeCompare(b);
    });

    searchResultsList.innerHTML = "";
    searchResultsEmpty.classList.toggle("hidden", sortedNames.length !== 0);

    sortedNames.forEach(function (name) {
      var ventasFor = ventas.filter(function (s) {
        return s.buyerName === name;
      });
      var debt = getClientDebt(name);

      var group = document.createElement("div");
      group.className = "search-person-group";

      var heading = document.createElement("h3");
      heading.className = "search-person-name";
      heading.textContent = name;
      heading.appendChild(buildVipToggleButton(name, renderGlobalSearch));
      group.appendChild(heading);

      var contactRow = buildClientContactRow(name);
      if (contactRow) group.appendChild(contactRow);

      var ventasTotal = ventasFor.reduce(function (sum, s) {
        return sum + (Number(s.saleValue) || 0);
      }, 0);
      var ventasSub = document.createElement("div");
      ventasSub.className = "search-subsection";
      var ventasTitle = document.createElement("h4");
      ventasTitle.textContent = "Ventas — " + ventasFor.length + (ventasFor.length === 1 ? " venta · " : " ventas · ") + formatCurrency(ventasTotal);
      ventasSub.appendChild(ventasTitle);
      if (ventasFor.length) {
        ventasSub.appendChild(buildVentaMiniTable(ventasFor));
      } else {
        var pv = document.createElement("p");
        pv.className = "cuota-section-empty";
        pv.textContent = "Sin ventas registradas.";
        ventasSub.appendChild(pv);
      }
      group.appendChild(ventasSub);

      if (debt.ventas.length > 0) {
        var debtSub = document.createElement("div");
        debtSub.className = "search-subsection";
        var debtTitle = document.createElement("h4");
        debtTitle.textContent = "Estado de cuotas — " + (debt.pending > 0 ? formatCurrency(debt.pending) + " pendiente" : "pagada por completo");
        debtSub.appendChild(debtTitle);
        debtSub.appendChild(buildClientDebtCard(name, debt, debt.pending > 0));
        group.appendChild(debtSub);
      }

      searchResultsList.appendChild(group);
    });
  }

  globalSearchInput.addEventListener("input", renderGlobalSearch);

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
      fotos: buildFotosMapForBackup(),
      exportedAt: new Date().toISOString()
    };
    var filename = "joyeria_respaldo_" + todayStamp() + ".json";
    downloadFile(filename, JSON.stringify(backup, null, 2), "application/json");
    markBackupDone();
    renderAppAlerts();
    showToast("Respaldo guardado. Abriendo WhatsApp para enviarlo...");

    var waMessage = "📎 Respaldo de la joyería — " + formatDateDisplay(todayStamp()) +
      ". Toca el clip 📎 aquí en WhatsApp y adjunta el archivo que se acaba de descargar (\"" + filename + "\", en Descargas).";
    var waUrl = whatsappUrl(BACKUP_WHATSAPP_NUMBER, waMessage);
    if (waUrl) window.open(waUrl, "_blank");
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

        if (Array.isArray(imported)) {
          importedVentas = imported;
        } else if (imported && typeof imported === "object") {
          if (Array.isArray(imported.ventas)) importedVentas = imported.ventas;
          if (Array.isArray(imported.abonos)) importedAbonos = imported.abonos;
          if (Array.isArray(imported.cuotas)) importedLegacyCuotas = imported.cuotas; // respaldos antiguos
          if (Array.isArray(imported.inventario)) importedInventario = imported.inventario;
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
        if (!validVentas || !validAbonos || !validLegacyCuotas || !validInventario) throw new Error("Formato inválido");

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

        pendingImportData = {
          mergedVentas: existingVentas.concat(importedVentas),
          mergedAbonos: existingAbonos.concat(importedAbonos),
          mergedInventario: existingInventario.concat(importedInventario),
          fotos: finalFotosMap,
          counts: { ventas: importedVentas.length, abonos: importedAbonos.length, inventario: importedInventario.length }
        };

        document.getElementById("import-confirm-message").textContent =
          "El archivo contiene " + importedVentas.length + " venta(s), " +
          importedAbonos.length + " abono(s) y " + importedInventario.length +
          " artículo(s) de inventario. Se mezclarán con los datos actuales sin borrar nada existente. ¿Confirmar importación?";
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
    if (okVentas && okAbonos && okInventario) {
      var photoWrites = Object.keys(d.fotos || {}).map(function (photoId) {
        photoCache[photoId] = d.fotos[photoId];
        return savePhotoToDb(photoId, d.fotos[photoId]);
      });
      Promise.all(photoWrites).then(renderAll);
      renderAll();
      showToast("Se importaron " + d.counts.ventas + " venta(s), " + d.counts.abonos + " abono(s) y " + d.counts.inventario + " artículo(s).");
    }
  });

  document.getElementById("import-confirm-cancel-btn").addEventListener("click", function () {
    pendingImportData = null;
    document.getElementById("import-confirm-modal").classList.add("hidden");
  });

  // =========================================================
  // INFORME MENSUAL
  // =========================================================

  var informeModal = document.getElementById("informe-modal");
  var informeTitle = document.getElementById("informe-title");
  var informeContent = document.getElementById("informe-content");

  function renderInformeMes() {
    var key = monthKey(todayStamp());
    informeTitle.textContent = "Informe — " + monthLabel(key);
    informeContent.innerHTML = "";

    var allVentas = loadVentas();
    var mesVentas = allVentas.filter(function (s) { return monthKey(s.saleDate) === key; });
    var totalVentasMes = mesVentas.reduce(function (sum, s) { return sum + (Number(s.saleValue) || 0); }, 0);
    var contadoTotal = mesVentas.filter(function (s) { return (s.saleType || "contado") === "contado"; })
      .reduce(function (sum, s) { return sum + (Number(s.saleValue) || 0); }, 0);
    var cuotasTotal = totalVentasMes - contadoTotal;
    var efectivoTotal = mesVentas.filter(function (s) { return s.paymentMethod === "efectivo"; })
      .reduce(function (sum, s) { return sum + (Number(s.saleValue) || 0); }, 0);
    var transferenciaTotal = mesVentas.filter(function (s) { return s.paymentMethod === "transferencia"; })
      .reduce(function (sum, s) { return sum + (Number(s.saleValue) || 0); }, 0);

    var abonosMes = loadAbonos().filter(function (a) { return monthKey(a.date) === key; });
    var cobradoMes = abonosMes.reduce(function (sum, a) { return sum + (Number(a.amount) || 0); }, 0);
    var clientes = clientsWithCuotas();
    var totalPendienteCuotas = 0;
    var clientesConDeuda = 0;
    clientes.forEach(function (name) {
      var pending = getClientDebt(name).pending;
      totalPendienteCuotas += pending;
      if (pending > 0) clientesConDeuda += 1;
    });

    var inventario = loadInventario();
    var stockNancy = inventario.filter(function (i) { return (Number(i.stock) || 0) > 0 && (i.store || "nancy") === "nancy"; });
    var stockRosa = inventario.filter(function (i) { return (Number(i.stock) || 0) > 0 && i.store === "rosa"; });
    var stockNancyUnits = stockNancy.reduce(function (sum, i) { return sum + (Number(i.stock) || 0); }, 0);
    var stockRosaUnits = stockRosa.reduce(function (sum, i) { return sum + (Number(i.stock) || 0); }, 0);
    var stockNancyTotal = stockNancy.reduce(function (sum, i) { return sum + (Number(i.stock) || 0) * (Number(i.saleValue) || 0); }, 0);
    var stockRosaTotal = stockRosa.reduce(function (sum, i) { return sum + (Number(i.stock) || 0) * (Number(i.saleValue) || 0); }, 0);

    var byType = {};
    mesVentas.forEach(function (s) {
      saleItems(s).forEach(function (item) {
        var label = categoryLabel(item);
        if (!byType[label]) byType[label] = 0;
        byType[label] += Number(item.saleValue) || 0;
      });
    });
    var topTypes = Object.keys(byType).map(function (k) { return { label: k, total: byType[k] }; })
      .sort(function (a, b) { return b.total - a.total; }).slice(0, 3);

    function addSection(title, rows) {
      var section = document.createElement("div");
      section.className = "informe-section";
      var h4 = document.createElement("h4");
      h4.textContent = title;
      section.appendChild(h4);
      rows.forEach(function (row) {
        var div = document.createElement("div");
        div.className = "informe-row";
        var lbl = document.createElement("span");
        lbl.textContent = row[0];
        var val = document.createElement("span");
        val.textContent = row[1];
        div.appendChild(lbl);
        div.appendChild(val);
        section.appendChild(div);
      });
      informeContent.appendChild(section);
    }

    addSection("Ventas — " + monthLabel(key), [
      ["Total vendido", formatCurrency(totalVentasMes)],
      ["De contado", formatCurrency(contadoTotal)],
      ["En cuotas", formatCurrency(cuotasTotal)],
      ["Efectivo", formatCurrency(efectivoTotal)],
      ["Transferencia", formatCurrency(transferenciaTotal)],
      ["Cantidad de ventas", String(mesVentas.length)]
    ]);
    addSection("Cuotas y abonos", [
      ["Abonado este mes", formatCurrency(cobradoMes)],
      ["Pendiente por cobrar (total)", formatCurrency(totalPendienteCuotas)],
      ["Clientes con deuda activa", String(clientesConDeuda)]
    ]);
    addSection("Inventario", [
      ["Stock Nancy", stockNancyUnits + " unidad(es) · " + formatCurrency(stockNancyTotal)],
      ["Stock Sra Rosa", stockRosaUnits + " unidad(es) · " + formatCurrency(stockRosaTotal)]
    ]);
    addSection("Más vendido este mes", topTypes.length > 0
      ? topTypes.map(function (t) { return [t.label, formatCurrency(t.total)]; })
      : [["Sin ventas este mes", ""]]);
  }

  document.getElementById("informe-mes-btn").addEventListener("click", function () {
    renderInformeMes();
    informeModal.classList.remove("hidden");
  });

  document.getElementById("close-informe-btn").addEventListener("click", function () {
    informeModal.classList.add("hidden");
  });

  document.getElementById("print-informe-btn").addEventListener("click", function () {
    window.print();
  });

  informeModal.addEventListener("click", function (e) {
    if (e.target === informeModal) informeModal.classList.add("hidden");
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

    pendingReset = { keepVentas: keepVentas, keepAbonos: keepAbonos, keepInventario: keepInventario };

    document.getElementById("reset-confirm-message").textContent =
      "Se borrarán: " + contadoVentas.length + " venta(s) al contado, " +
      completedCuotasCount + " venta(s) en cuotas ya pagada(s) y " +
      (inventario.length - keepInventario.length) + " artículo(s) vendidos del inventario. " +
      "Se conservarán: " + keepCuotasVentas.length + " venta(s) en cuotas con deuda pendiente, " +
      keepAbonos.length + " abono(s) asociados y " +
      keepInventario.length + " artículo(s) de inventario.";
    document.getElementById("reset-confirm-modal").classList.remove("hidden");
  });

  document.getElementById("reset-confirm-ok-btn").addEventListener("click", function () {
    if (!pendingReset) return;
    document.getElementById("reset-confirm-modal").classList.add("hidden");

    var backup = {
      ventas: loadVentas(),
      abonos: loadAbonos(),
      inventario: loadInventario(),
      fotos: buildFotosMapForBackup(),
      exportedAt: new Date().toISOString()
    };
    downloadFile("joyeria_respaldo_cierre_" + todayStamp() + ".json", JSON.stringify(backup, null, 2), "application/json");
    markBackupDone();

    var photoIdsBeforeReset = collectPhotoIdsInUse();

    saveVentas(pendingReset.keepVentas);
    saveAbonos(pendingReset.keepAbonos);
    saveInventario(pendingReset.keepInventario);
    savePapelera([]);
    pendingReset = null;

    photoIdsBeforeReset.forEach(deletePhotoIfOrphaned);

    updateTrashCount();
    renderAll();
    showToast("Libro cerrado. Respaldo descargado y datos activos conservados.");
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
  // Comprobante de venta por WhatsApp
  // =========================================================

  var saleReceiptModal = document.getElementById("sale-receipt-modal");
  var saleReceiptPreview = document.getElementById("sale-receipt-preview");
  var saleReceiptSkipBtn = document.getElementById("sale-receipt-skip-btn");
  var saleReceiptSendBtn = document.getElementById("sale-receipt-send-btn");
  var pendingReceiptSend = null;

  function closeSaleReceiptModal() {
    saleReceiptModal.classList.add("hidden");
    pendingReceiptSend = null;
  }

  function offerSaleReceipt(sale) {
    var url = whatsappUrl(sale.buyerPhone, buildSaleReceiptMessage(sale));
    if (!url) return; // sin teléfono registrado, no hay nada que ofrecer
    saleReceiptPreview.textContent = buildSaleReceiptMessage(sale);
    pendingReceiptSend = url;
    saleReceiptModal.classList.remove("hidden");
  }

  saleReceiptSkipBtn.addEventListener("click", closeSaleReceiptModal);
  saleReceiptSendBtn.addEventListener("click", function () {
    if (pendingReceiptSend) window.open(pendingReceiptSend, "_blank");
    closeSaleReceiptModal();
  });
  saleReceiptModal.addEventListener("click", function (e) {
    if (e.target === saleReceiptModal) closeSaleReceiptModal();
  });

  // ---------- Init ----------

  saleDateInput.value = todayStamp();
  abonoDateInput.value = todayStamp();
  setSaleType("contado");
  addSaleItemRowToForm(); // add the first blank item row
  updateTrashCount();

  // Las fotos se cargan de IndexedDB antes del primer dibujo, para que
  // aparezcan de inmediato en vez de "aparecer" después con un parpadeo.
  // Luego se migra cualquier foto que todavía esté embebida en un registro
  // (de antes de este cambio) hacia IndexedDB.
  loadAllPhotosFromDb()
    .then(function (all) { photoCache = all; })
    .catch(function (err) { console.error("No se pudieron cargar las fotos guardadas:", err); })
    .then(function () { return migratePhotosToIndexedDb(); })
    .catch(function (err) { console.error("No se pudieron migrar fotos antiguas:", err); })
    .then(function () {
      setInvStore("nancy");
      renderAll();
    });
})();
