"use strict";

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
    if (loadVentas().some(function (s) {
      return s.photoId === photoId || saleItems(s).some(function (item) { return item.photoId === photoId; });
    })) return true;
    if (loadInventario().some(function (i) { return i.photoId === photoId; })) return true;
    if (loadPapelera().some(function (e) {
      if (!e.data) return false;
      if (e.data.photoId === photoId) return true;
      if (Array.isArray(e.data.items) && e.data.items.some(function (item) { return item.photoId === photoId; })) return true;
      return false;
    })) return true;
    if (loadPendingPhotos().some(function (p) { return p.photoId === photoId; })) return true;
    return false;
  }

  function deletePhotoIfOrphaned(photoId) {
    if (!photoId || isPhotoIdStillReferenced(photoId)) return;
    delete photoCache[photoId];
    deletePhotoFromDb(photoId);
  }

  function collectPhotoIdsInUse() {
    var ids = {};
    loadVentas().forEach(function (s) {
      if (s.photoId) ids[s.photoId] = true;
      saleItems(s).forEach(function (item) { if (item.photoId) ids[item.photoId] = true; });
    });
    loadInventario().forEach(function (i) { if (i.photoId) ids[i.photoId] = true; });
    loadPendingPhotos().forEach(function (p) { if (p.photoId) ids[p.photoId] = true; });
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
    return buildPhotoPicker({
      capture: document.getElementById(ids.capture),
      upload: document.getElementById(ids.upload),
      wrap: document.getElementById(ids.wrap),
      preview: document.getElementById(ids.preview),
      remove: document.getElementById(ids.remove)
    });
  }

  // Variante para filas creadas dinámicamente (venta con varios artículos):
  // busca los elementos por clase dentro de la fila en vez de por id fijo.
  function createPhotoPickerScoped(root) {
    return buildPhotoPicker({
      capture: root.querySelector(".item-photo-capture-input"),
      upload: root.querySelector(".item-photo-upload-input"),
      wrap: root.querySelector(".item-photo-preview-wrap"),
      preview: root.querySelector(".item-photo-preview"),
      remove: root.querySelector(".item-photo-remove-btn")
    });
  }

  function buildPhotoPicker(els) {
    var captureInput = els.capture;
    var uploadInput = els.upload;
    var wrap = els.wrap;
    var preview = els.preview;
    var removeBtn = els.remove;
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

