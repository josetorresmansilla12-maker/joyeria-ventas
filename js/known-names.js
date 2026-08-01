"use strict";

  // ---------- Nombres conocidos (autocompletar) ----------

  var knownNamesDatalist = document.getElementById("known-names-list");

  function refreshKnownNames() {
    var names = new Set();
    loadVentas().forEach(function (s) {
      if (s.buyerName) names.add(s.buyerName);
    });
    loadAbonos().forEach(function (a) {
      if (a.clientName) names.add(a.clientName);
    });
    loadDeudasCliente().forEach(function (d) {
      if (d.clientName) names.add(d.clientName);
    });

    var sorted = Array.from(names).sort(function (a, b) {
      return a.localeCompare(b);
    });

    knownNamesDatalist.innerHTML = "";
    sorted.forEach(function (name) {
      var opt = document.createElement("option");
      opt.value = name;
      knownNamesDatalist.appendChild(opt);
    });
  }


