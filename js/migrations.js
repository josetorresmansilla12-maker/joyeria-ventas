"use strict";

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


