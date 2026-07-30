"use strict";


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

