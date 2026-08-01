"use strict";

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
  var estadDescuentosTotal = document.getElementById("estad-descuentos-total");
  var estadDescuentosMeta = document.getElementById("estad-descuentos-meta");
  var estadRosaVendidoTotal = document.getElementById("estad-rosa-vendido-total");
  var estadRosaVendidoMeta = document.getElementById("estad-rosa-vendido-meta");
  var estadTrendRangeSelect = document.getElementById("estad-trend-range");
  var estadTrendChartEl = document.getElementById("estad-trend-chart");
  var MESES_ABBR = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

  // Clave "YYYY-MM" de hace "n" meses (0 = mes actual). Se fija el día en 1
  // antes de restar meses para no saltarse un mes por diferencias de largo
  // (ej. restar un mes al 31 de marzo no debe caer en abril).
  function monthKeyOffset(n) {
    var d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - n);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  }

  function buildTrendSeries(monthsCount) {
    var totalsByKey = {};
    loadVentas().forEach(function (s) {
      var key = monthKey(s.saleDate);
      totalsByKey[key] = (totalsByKey[key] || 0) + (Number(s.saleValue) || 0);
    });
    var series = [];
    for (var i = monthsCount - 1; i >= 0; i--) {
      var key = monthKeyOffset(i);
      var monthNum = parseInt(key.split("-")[1], 10) - 1;
      series.push({ key: key, label: MESES_ABBR[monthNum] || "", total: totalsByKey[key] || 0 });
    }
    return series;
  }

  function buildTrendChartSvg(series) {
    var svgNS = "http://www.w3.org/2000/svg";
    var barGap = 10;
    var barWidth = 28;
    var chartHeight = 130;
    var labelHeight = 26;
    var width = series.length * (barWidth + barGap) + barGap;
    var height = chartHeight + labelHeight;

    var svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);
    svg.setAttribute("width", "100%");
    svg.setAttribute("class", "trend-chart-svg");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Tendencia de ventas mensuales");
    svg.setAttribute("preserveAspectRatio", "none");

    var maxTotal = series.reduce(function (m, s) { return Math.max(m, s.total); }, 0);
    var currentKey = monthKey(todayStamp());

    series.forEach(function (item, i) {
      var x = barGap + i * (barWidth + barGap);
      var barH = maxTotal > 0 ? Math.round((item.total / maxTotal) * (chartHeight - 16)) : 0;
      barH = Math.max(barH, item.total > 0 ? 3 : 0);
      var y = chartHeight - barH;

      var rect = document.createElementNS(svgNS, "rect");
      rect.setAttribute("x", x);
      rect.setAttribute("y", y);
      rect.setAttribute("width", barWidth);
      rect.setAttribute("height", barH);
      rect.setAttribute("rx", 3);
      rect.setAttribute("class", "trend-bar" + (item.key === currentKey ? " trend-bar-current" : ""));

      var title = document.createElementNS(svgNS, "title");
      var monthLbl = item.label.charAt(0).toUpperCase() + item.label.slice(1);
      title.textContent = monthLbl + ": " + formatCurrency(item.total);
      rect.appendChild(title);
      svg.appendChild(rect);

      var label = document.createElementNS(svgNS, "text");
      label.setAttribute("x", x + barWidth / 2);
      label.setAttribute("y", chartHeight + 18);
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("class", "trend-label");
      label.textContent = item.label;
      svg.appendChild(label);
    });

    return svg;
  }

  function renderTrendChart() {
    var months = Number(estadTrendRangeSelect.value) || 12;
    var series = buildTrendSeries(months);
    estadTrendChartEl.innerHTML = "";
    var hasData = series.some(function (s) { return s.total > 0; });
    if (!hasData) {
      var empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "Todavía no hay suficientes ventas para mostrar una tendencia.";
      estadTrendChartEl.appendChild(empty);
      return;
    }
    estadTrendChartEl.appendChild(buildTrendChartSvg(series));
  }

  estadTrendRangeSelect.addEventListener("change", renderTrendChart);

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

  // Valor total vendido (no ganancia) de artículos cuyo inventario real es de
  // la Sra Rosa — para rendirle cuentas por el valor de venta de sus joyas.
  // Se basa únicamente en el campo "store" del artículo (a qué inventario
  // pertenece de verdad), nunca en el texto libre "proveedor": una joya del
  // inventario de Nancy con proveedor "Sra Rosa" no cuenta aquí.
  function computeRosaSoldValue(periodFilter) {
    var inventario = loadInventario();
    var total = 0;
    var count = 0;
    inventario.forEach(function (item) {
      if ((item.store || "nancy") !== "rosa") return;
      (item.soldUnits || []).forEach(function (unit) {
        if (periodFilter === "all" || monthKey(unit.date) === periodFilter) {
          total += Number(unit.value) || 0;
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
  var estadInactiveClientsEl = document.getElementById("estad-inactive-clients");
  var estadInactiveClientsEmpty = document.getElementById("estad-inactive-clients-empty");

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

  function daysBetweenDates(fromStamp, toStamp) {
    var d1 = new Date(fromStamp + "T00:00:00");
    var d2 = new Date(toStamp + "T00:00:00");
    return Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
  }

  function formatInactivityLabel(days) {
    if (days < 7) return days === 1 ? "1 día sin comprar" : days + " días sin comprar";
    if (days < 30) {
      var weeks = Math.floor(days / 7);
      return weeks === 1 ? "1 semana sin comprar" : weeks + " semanas sin comprar";
    }
    var months = Math.floor(days / 30);
    return months === 1 ? "1 mes sin comprar" : months + " meses sin comprar";
  }

  function buildInactiveClientRow(c) {
    var row = document.createElement("div");
    row.className = "inactive-client-row";

    var info = document.createElement("div");
    info.className = "inactive-client-info";
    var nameEl = document.createElement("div");
    nameEl.className = "inactive-client-name";
    nameEl.textContent = c.name;
    var metaEl = document.createElement("div");
    metaEl.className = "inactive-client-meta";
    metaEl.textContent = "Última compra: " + formatDateDisplay(c.lastDate) + " (" + formatInactivityLabel(c.days) + ") · Historial: " + formatCurrency(c.total);
    info.appendChild(nameEl);
    info.appendChild(metaEl);
    row.appendChild(info);

    var contactRow = buildClientContactRow(c.name);
    if (contactRow) row.appendChild(contactRow);

    return row;
  }

  // Clientes que no registran ninguna compra hace INACTIVE_CLIENT_DAYS o más,
  // sin importar el periodo elegido arriba (usa todo el historial), para
  // saber a quién vale la pena contactar de nuevo.
  function renderInactiveClients() {
    var byClient = {};
    loadVentas().forEach(function (s) {
      if (!s.buyerName || !s.saleDate) return;
      if (!byClient[s.buyerName]) byClient[s.buyerName] = { name: s.buyerName, lastDate: s.saleDate, total: 0 };
      if (s.saleDate > byClient[s.buyerName].lastDate) byClient[s.buyerName].lastDate = s.saleDate;
      byClient[s.buyerName].total += Number(s.saleValue) || 0;
    });

    var today = todayStamp();
    var inactive = Object.keys(byClient).map(function (k) { return byClient[k]; })
      .map(function (c) {
        return { name: c.name, lastDate: c.lastDate, total: c.total, days: daysBetweenDates(c.lastDate, today) };
      })
      .filter(function (c) { return c.days >= INACTIVE_CLIENT_DAYS; });

    inactive.sort(function (a, b) { return b.days - a.days; });

    estadInactiveClientsEl.innerHTML = "";
    estadInactiveClientsEmpty.classList.toggle("hidden", inactive.length !== 0);
    inactive.forEach(function (c) {
      estadInactiveClientsEl.appendChild(buildInactiveClientRow(c));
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
    renderInactiveClients();

    var margin = computeInventoryMargin(currentEstadPeriod);
    estadMargenTotal.textContent = formatCurrency(margin.total);
    estadMargenMeta.textContent = margin.count > 0
      ? margin.count + " unidad(es) con costo registrado (solo artículos del inventario)"
      : "Sin artículos del inventario vendidos en este periodo";

    var discountedSales = ventas.filter(function (s) { return (Number(s.discountAmount) || 0) > 0; });
    var totalDescuentos = discountedSales.reduce(function (sum, s) { return sum + (Number(s.discountAmount) || 0); }, 0);
    estadDescuentosTotal.textContent = formatCurrency(totalDescuentos);
    estadDescuentosMeta.textContent = discountedSales.length > 0
      ? discountedSales.length + (discountedSales.length === 1 ? " venta con descuento" : " ventas con descuento")
      : "Sin descuentos aplicados en este periodo";

    var rosaVendido = computeRosaSoldValue(currentEstadPeriod);
    estadRosaVendidoTotal.textContent = formatCurrency(rosaVendido.total);
    estadRosaVendidoMeta.textContent = rosaVendido.count > 0
      ? rosaVendido.count + (rosaVendido.count === 1 ? " unidad vendida del inventario de Sra Rosa" : " unidades vendidas del inventario de Sra Rosa")
      : "Sin ventas del inventario de Sra Rosa en este periodo";

    renderTrendChart();
  }

  function renderAll() {
    renderVentas();
    renderAbonos();
    renderDeudasCliente();
    renderInventario();
    renderEstadisticas();
    renderAppAlerts();
  }

