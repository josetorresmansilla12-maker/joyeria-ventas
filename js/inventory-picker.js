"use strict";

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


