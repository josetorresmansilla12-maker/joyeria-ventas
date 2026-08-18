"use strict";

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
      renderPendingPhotos();
      renderAll();
      renderRespaldoEstado();
      intentarRespaldoAutomatico();
    });

