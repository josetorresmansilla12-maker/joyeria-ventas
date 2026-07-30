"use strict";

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


