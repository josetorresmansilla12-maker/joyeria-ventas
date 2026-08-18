"use strict";

  // ---------- Tabs ----------

  var tabsNav = document.getElementById("tabs");
  var tabVentasBtn = document.getElementById("tab-ventas-btn");
  var tabAbonosBtn = document.getElementById("tab-abonos-btn");
  var tabInventarioBtn = document.getElementById("tab-inventario-btn");
  var tabEstadisticasBtn = document.getElementById("tab-estadisticas-btn");
  var tabConfigBtn = document.getElementById("tab-config-btn");
  var tabVentasPanel = document.getElementById("tab-ventas");
  var tabAbonosPanel = document.getElementById("tab-abonos");
  var tabInventarioPanel = document.getElementById("tab-inventario");
  var tabEstadisticasPanel = document.getElementById("tab-estadisticas");
  var tabConfigPanel = document.getElementById("tab-config");
  var globalSearchInput = document.getElementById("global-search-input");
  var searchResultsSection = document.getElementById("search-results");
  var searchResultsList = document.getElementById("search-results-list");
  var searchResultsEmpty = document.getElementById("search-results-empty");

  function showTabPanels(tab) {
    tabVentasPanel.classList.toggle("hidden", tab !== "ventas");
    tabAbonosPanel.classList.toggle("hidden", tab !== "abonos");
    tabInventarioPanel.classList.toggle("hidden", tab !== "inventario");
    tabEstadisticasPanel.classList.toggle("hidden", tab !== "estadisticas");
    tabConfigPanel.classList.toggle("hidden", tab !== "config");
  }

  function activeTabName() {
    if (tabAbonosBtn.classList.contains("active")) return "abonos";
    if (tabInventarioBtn.classList.contains("active")) return "inventario";
    if (tabEstadisticasBtn.classList.contains("active")) return "estadisticas";
    if (tabConfigBtn.classList.contains("active")) return "config";
    return "ventas";
  }

  function activateTab(tab) {
    globalSearchInput.value = "";
    searchResultsSection.classList.add("hidden");
    searchResultsList.innerHTML = "";
    tabsNav.classList.remove("hidden");

    tabVentasBtn.classList.toggle("active", tab === "ventas");
    tabAbonosBtn.classList.toggle("active", tab === "abonos");
    tabInventarioBtn.classList.toggle("active", tab === "inventario");
    tabEstadisticasBtn.classList.toggle("active", tab === "estadisticas");
    tabConfigBtn.classList.toggle("active", tab === "config");
    showTabPanels(tab);

    if (tab === "estadisticas") renderEstadisticas();
  }

  tabVentasBtn.addEventListener("click", function () {
    activateTab("ventas");
  });
  tabAbonosBtn.addEventListener("click", function () {
    activateTab("abonos");
  });
  tabInventarioBtn.addEventListener("click", function () {
    activateTab("inventario");
  });
  tabEstadisticasBtn.addEventListener("click", function () {
    activateTab("estadisticas");
  });
  tabConfigBtn.addEventListener("click", function () {
    activateTab("config");
  });


