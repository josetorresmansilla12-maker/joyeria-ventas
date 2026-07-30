"use strict";

  // =========================================================
  // Comprobante de venta por WhatsApp
  // =========================================================

  var saleReceiptModal = document.getElementById("sale-receipt-modal");
  var saleReceiptPreview = document.getElementById("sale-receipt-preview");
  var saleReceiptSkipBtn = document.getElementById("sale-receipt-skip-btn");
  var saleReceiptSendBtn = document.getElementById("sale-receipt-send-btn");
  var pendingReceiptSend = null;

  function closeSaleReceiptModal() {
    saleReceiptModal.classList.add("hidden");
    pendingReceiptSend = null;
  }

  function offerSaleReceipt(sale) {
    var url = whatsappUrl(sale.buyerPhone, buildSaleReceiptMessage(sale));
    if (!url) return; // sin teléfono registrado, no hay nada que ofrecer
    saleReceiptPreview.textContent = buildSaleReceiptMessage(sale);
    pendingReceiptSend = url;
    saleReceiptModal.classList.remove("hidden");
  }

  saleReceiptSkipBtn.addEventListener("click", closeSaleReceiptModal);
  saleReceiptSendBtn.addEventListener("click", function () {
    if (pendingReceiptSend) window.open(pendingReceiptSend, "_blank");
    closeSaleReceiptModal();
  });
  saleReceiptModal.addEventListener("click", function (e) {
    if (e.target === saleReceiptModal) closeSaleReceiptModal();
  });

