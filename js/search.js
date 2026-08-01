"use strict";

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
    loadDeudasCliente().forEach(function (d) {
      if (d.clientName && d.clientName.toLowerCase().indexOf(query) !== -1) names.add(d.clientName);
    });

    var sortedNames = Array.from(names).sort(function (a, b) {
      return a.localeCompare(b);
    });

    // Además de clientes, busca joyas por tipo o modelo: artículos de
    // inventario (de ambas tiendas) y ventas que incluyan un artículo que coincida.
    var matchingInventory = loadInventario().filter(function (item) {
      return invItemLabel(item).toLowerCase().indexOf(query) !== -1;
    });
    var matchingSalesMap = {};
    ventas.forEach(function (s) {
      var itemMatches = saleItems(s).some(function (item) {
        return invItemLabel(item).toLowerCase().indexOf(query) !== -1;
      });
      if (itemMatches) matchingSalesMap[s.id] = s;
    });
    var matchingSales = Object.keys(matchingSalesMap).map(function (k) { return matchingSalesMap[k]; })
      .sort(function (a, b) { return b.saleDate.localeCompare(a.saleDate); });

    searchResultsList.innerHTML = "";
    searchResultsEmpty.classList.toggle("hidden", sortedNames.length !== 0 || matchingInventory.length !== 0 || matchingSales.length !== 0);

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

      var deudasFor = loadDeudasCliente().filter(function (d) { return d.clientName === name; });
      if (deudasFor.length > 0) {
        var deudasSub = document.createElement("div");
        deudasSub.className = "search-subsection";
        var deudasTitle = document.createElement("h4");
        deudasTitle.textContent = "Deudas registradas manualmente — " + deudasFor.length + (deudasFor.length === 1 ? " deuda" : " deudas");
        deudasSub.appendChild(deudasTitle);
        deudasFor.forEach(function (d) {
          deudasSub.appendChild(buildDeudaCard(d, deudaBalance(d).pendiente > 0));
        });
        group.appendChild(deudasSub);
      }

      searchResultsList.appendChild(group);
    });

    if (matchingInventory.length > 0 || matchingSales.length > 0) {
      var itemGroup = document.createElement("div");
      itemGroup.className = "search-person-group";

      var itemHeading = document.createElement("h3");
      itemHeading.className = "search-person-name";
      itemHeading.textContent = "Joyas y artículos";
      itemGroup.appendChild(itemHeading);

      if (matchingInventory.length > 0) {
        var invSub = document.createElement("div");
        invSub.className = "search-subsection";
        var invTitle = document.createElement("h4");
        invTitle.textContent = "En inventario — " + matchingInventory.length + (matchingInventory.length === 1 ? " artículo" : " artículos");
        invSub.appendChild(invTitle);
        matchingInventory.forEach(function (item) {
          var wrap = document.createElement("div");
          wrap.className = "search-inv-item";
          var storeTag = document.createElement("div");
          storeTag.className = "search-inv-store-tag";
          storeTag.textContent = storeLabel(item.store);
          wrap.appendChild(storeTag);
          wrap.appendChild(buildInvCard(item));
          invSub.appendChild(wrap);
        });
        itemGroup.appendChild(invSub);
      }

      if (matchingSales.length > 0) {
        var salesSub = document.createElement("div");
        salesSub.className = "search-subsection";
        var salesTitle = document.createElement("h4");
        salesTitle.textContent = "En ventas — " + matchingSales.length + (matchingSales.length === 1 ? " venta" : " ventas");
        salesSub.appendChild(salesTitle);
        salesSub.appendChild(buildVentaMiniTable(matchingSales));
        itemGroup.appendChild(salesSub);
      }

      searchResultsList.appendChild(itemGroup);
    }
  }

  globalSearchInput.addEventListener("input", renderGlobalSearch);

