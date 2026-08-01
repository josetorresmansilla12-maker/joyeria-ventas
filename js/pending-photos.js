"use strict";

  // =========================================================
  // Fotos de inventario sin ingresar
  // =========================================================
  //
  // Permite sacar o subir muchas fotos de golpe (sin llenar ningún dato
  // todavía) y dejarlas en una cola aparte. Más tarde, desde la pestaña
  // "Fotos sin ingresar", se toca cada una para completar tipo/modelo/precios
  // con calma — separa el momento de fotografiar del momento de tipear.

  function loadPendingPhotos() {
    return loadFromStorage(PENDING_PHOTOS_KEY);
  }
  function savePendingPhotos(list) {
    return saveToStorage(PENDING_PHOTOS_KEY, list);
  }

  function addPendingPhotoEntry(photoId) {
    var list = loadPendingPhotos();
    var entry = { id: uid(), photoId: photoId, store: "nancy", createdAt: Date.now() };
    list.push(entry);
    savePendingPhotos(list);
    return entry;
  }

  function removePendingPhotoEntry(entryId) {
    var list = loadPendingPhotos().filter(function (p) { return p.id !== entryId; });
    savePendingPhotos(list);
  }

  // Cambia a qué inventario (Nancy o Sra Rosa) irá un artículo pendiente,
  // sin necesidad de abrir el formulario — se elige de un vistazo en la tarjeta.
  function setPendingPhotoStore(entryId, store) {
    var list = loadPendingPhotos();
    var found = list.find(function (p) { return p.id === entryId; });
    if (!found) return;
    found.store = store === "rosa" ? "rosa" : "nancy";
    savePendingPhotos(list);
    renderPendingPhotos();
  }

  var pendingPhotoCaptureInput = document.getElementById("pending-photo-capture-input");
  var pendingPhotoUploadInput = document.getElementById("pending-photo-upload-input");
  var pendingPhotosProcessingEl = document.getElementById("pending-photos-processing");
  var pendingPhotosGrid = document.getElementById("pending-photos-grid");
  var pendingPhotosEmpty = document.getElementById("pending-photos-empty");
  var pendingPhotosCountEl = document.getElementById("pending-photos-count");
  var invPendingPhotosBtn = document.getElementById("inv-pending-photos-btn");
  var invPendingPhotosPanel = document.getElementById("inv-pending-photos-panel");
  var invStoreContentEl = document.getElementById("inv-store-content");

  // Comprime y guarda cada foto en IndexedDB una por una (no en paralelo,
  // para no sobrecargar celulares más antiguos con muchos canvas a la vez),
  // y agrega una entrada a la cola de pendientes por cada una.
  function processPendingPhotoFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (files.length === 0) return;

    pendingPhotosProcessingEl.classList.remove("hidden");

    var chain = Promise.resolve();
    var okCount = 0;
    files.forEach(function (file) {
      chain = chain.then(function () {
        return compressImage(file)
          .then(function (dataUrl) {
            var photoId = uid();
            photoCache[photoId] = dataUrl;
            return savePhotoToDb(photoId, dataUrl).then(function () {
              addPendingPhotoEntry(photoId);
              okCount += 1;
            });
          })
          .catch(function () {
            // Si una foto falla (archivo dañado, etc.), se sigue con el resto del lote.
          });
      });
    });

    chain.then(function () {
      pendingPhotosProcessingEl.classList.add("hidden");
      renderPendingPhotos();
      if (okCount > 0) {
        showToast(okCount === 1 ? "1 foto agregada a pendientes." : okCount + " fotos agregadas a pendientes.");
      } else {
        showToast("No se pudo procesar ninguna foto.");
      }
    });
  }

  pendingPhotoCaptureInput.addEventListener("change", function (e) {
    processPendingPhotoFiles(e.target.files);
    e.target.value = "";
  });
  pendingPhotoUploadInput.addEventListener("change", function (e) {
    processPendingPhotoFiles(e.target.files);
    e.target.value = "";
  });

  function buildPendingPhotoCard(entry) {
    var card = document.createElement("div");
    card.className = "pending-photo-card";

    var img = document.createElement("img");
    img.className = "pending-photo-thumb";
    img.src = photoCache[entry.photoId] || "";
    img.alt = "Foto pendiente por ingresar";
    card.appendChild(img);

    var storeToggle = document.createElement("div");
    storeToggle.className = "pending-photo-store-toggle";

    var entryStore = entry.store === "rosa" ? "rosa" : "nancy";

    var nancyBtn = document.createElement("button");
    nancyBtn.type = "button";
    nancyBtn.className = "pending-photo-store-btn" + (entryStore === "nancy" ? " active" : "");
    nancyBtn.textContent = "Nancy";
    nancyBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      setPendingPhotoStore(entry.id, "nancy");
    });
    storeToggle.appendChild(nancyBtn);

    var rosaBtn = document.createElement("button");
    rosaBtn.type = "button";
    rosaBtn.className = "pending-photo-store-btn" + (entryStore === "rosa" ? " active" : "");
    rosaBtn.textContent = "Sra Rosa";
    rosaBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      setPendingPhotoStore(entry.id, "rosa");
    });
    storeToggle.appendChild(rosaBtn);

    card.appendChild(storeToggle);

    var discardBtn = document.createElement("button");
    discardBtn.type = "button";
    discardBtn.className = "pending-photo-discard";
    discardBtn.setAttribute("aria-label", "Descartar foto");
    discardBtn.textContent = "✕";
    discardBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      discardPendingPhoto(entry);
    });
    card.appendChild(discardBtn);

    var label = document.createElement("span");
    label.className = "pending-photo-label";
    label.textContent = "Toca para ingresar datos";
    card.appendChild(label);

    card.addEventListener("click", function () {
      usePendingPhotoInForm(entry);
    });

    return card;
  }

  function discardPendingPhoto(entry) {
    if (!confirm("¿Descartar esta foto? No podrás recuperarla.")) return;
    removePendingPhotoEntry(entry.id);
    deletePhotoIfOrphaned(entry.photoId);
    renderPendingPhotos();
    showToast("Foto descartada.");
  }

  function renderPendingPhotos() {
    var entries = loadPendingPhotos().slice().sort(function (a, b) {
      return (a.createdAt || 0) - (b.createdAt || 0);
    });

    pendingPhotosGrid.innerHTML = "";
    pendingPhotosEmpty.classList.toggle("hidden", entries.length !== 0);
    entries.forEach(function (entry) {
      pendingPhotosGrid.appendChild(buildPendingPhotoCard(entry));
    });

    pendingPhotosCountEl.classList.toggle("hidden", entries.length === 0);
    pendingPhotosCountEl.textContent = entries.length > 0 ? " (" + entries.length + ")" : "";
  }

  // Carga la foto elegida en el formulario de "Agregar al inventario", en la
  // tienda que se haya marcado en la tarjeta (Nancy por defecto), para que
  // solo falte completar tipo, modelo y precios.
  function usePendingPhotoInForm(entry) {
    currentPendingPhotoEntryId = entry.id;
    invPhotoPicker.set(entry.photoId);
    setInvStore(entry.store === "rosa" ? "rosa" : "nancy");
    invForm.scrollIntoView({ behavior: "smooth", block: "start" });
    invModeloInput.focus();
    showToast("Foto cargada. Completa los datos y guarda para agregarla al inventario.");
  }

  function showInvStoreContent() {
    invPendingPhotosPanel.classList.add("hidden");
    invStoreContentEl.classList.remove("hidden");
    invPendingPhotosBtn.classList.remove("active");
  }

  function showInvPendingPhotosPanel() {
    invStoreContentEl.classList.add("hidden");
    invPendingPhotosPanel.classList.remove("hidden");
    invPendingPhotosBtn.classList.add("active");
    invStoreNancyBtn.classList.remove("active");
    invStoreRosaBtn.classList.remove("active");
    renderPendingPhotos();
  }

  invPendingPhotosBtn.addEventListener("click", showInvPendingPhotosPanel);
