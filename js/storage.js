"use strict";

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

  function loadObjectFromStorage(key) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
      console.error("No se pudieron leer los datos guardados:", e);
      return {};
    }
  }

  function saveObjectToStorage(key, obj) {
    try {
      if (typeof registrarPasoDeshacer === "function") registrarPasoDeshacer(key);
      localStorage.setItem(key, JSON.stringify(obj));
      return true;
    } catch (e) {
      console.error("Error al guardar:", e);
      return false;
    }
  }

  function saveToStorage(key, list) {
    try {
      // Antes de escribir, se guarda una foto de cómo estaban los datos (ver
      // js/undo.js). El guardián evita un error si por algún motivo ese
      // archivo no llegó a cargar.
      if (typeof registrarPasoDeshacer === "function") registrarPasoDeshacer(key);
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
  function loadDeudasCliente() {
    return loadFromStorage(DEUDAS_CLIENTE_KEY);
  }
  function saveDeudasCliente(list) {
    return saveToStorage(DEUDAS_CLIENTE_KEY, list);
  }

  function saleItems(sale) {
    return Array.isArray(sale.items) ? sale.items : [];
  }

  // Un artículo puede tener varias fotos (photoIds); los registros viejos
  // solo tenían una (photoId). Este helper unifica ambos formatos.
  function itemPhotoIds(item) {
    if (!item) return [];
    if (Array.isArray(item.photoIds)) return item.photoIds;
    if (item.photoId) return [item.photoId];
    return [];
  }

  // Las ventas vinculadas al inventario reutilizan la foto del artículo (por
  // id), en vez de duplicarla: se resuelve al dibujar, buscando el artículo.
  // Devuelve TODAS las fotos disponibles para la miniatura de la venta (por
  // ejemplo, la foto general de frente y de atrás).
  function resolveSalePhotoIds(sale) {
    var own = itemPhotoIds(sale);
    if (own.length > 0) return own;
    var items = saleItems(sale);
    var inventario = null;
    for (var k = 0; k < items.length; k++) {
      if (items[k].inventoryId) {
        if (!inventario) inventario = loadInventario();
        var invItem = inventario.find(function (i) { return i.id === items[k].inventoryId; });
        if (invItem && invItem.photoId) return [invItem.photoId];
      }
    }
    for (var j = 0; j < items.length; j++) {
      var ids = itemPhotoIds(items[j]);
      if (ids.length > 0) return ids;
    }
    return [];
  }

  function resolveSalePhotoId(sale) {
    var ids = resolveSalePhotoIds(sale);
    return ids.length > 0 ? ids[0] : null;
  }

  function resolveSalePhoto(sale) {
    var photoId = resolveSalePhotoId(sale);
    return photoId ? (photoCache[photoId] || null) : null;
  }

