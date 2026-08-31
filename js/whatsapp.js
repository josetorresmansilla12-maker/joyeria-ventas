"use strict";

  // ---------- Teléfono del cliente / WhatsApp ----------

  // wa.me exige el número internacional sin símbolos: solo dígitos.
  function phoneDigits(phone) {
    return String(phone || "").replace(/\D/g, "");
  }

  function whatsappUrl(phone, message) {
    var digits = phoneDigits(phone);
    if (!digits) return null;
    var url = "https://wa.me/" + digits;
    if (message) url += "?text=" + encodeURIComponent(message);
    return url;
  }

  // Devuelve el teléfono más reciente registrado para un cliente, buscando en
  // sus ventas de la más nueva a la más antigua.
  function getClientPhone(clientName) {
    if (!clientName) return null;
    var ventas = loadVentas().filter(function (s) {
      return s.buyerName === clientName && s.buyerPhone;
    });
    if (ventas.length === 0) return null;
    ventas.sort(function (a, b) {
      return String(b.saleDate).localeCompare(String(a.saleDate)) || (b.createdAt || 0) - (a.createdAt || 0);
    });
    return ventas[0].buyerPhone;
  }

  // Crea la fila "teléfono + botón de WhatsApp" reutilizable en búsqueda y deudas.
  // Si se pasa "message", el enlace abre WhatsApp con ese texto ya escrito.
  function buildClientContactRow(clientName, message) {
    var phone = getClientPhone(clientName);
    if (!phone) return null;

    var wrap = document.createElement("div");
    wrap.className = "client-contact-row";

    var phoneEl = document.createElement("span");
    phoneEl.className = "client-phone-text";
    phoneEl.textContent = "📞 " + phone;
    wrap.appendChild(phoneEl);

    var url = whatsappUrl(phone, message);
    if (url) {
      var waLink = document.createElement("a");
      waLink.href = url;
      waLink.target = "_blank";
      waLink.rel = "noopener noreferrer";
      waLink.className = "btn btn-whatsapp btn-small";
      waLink.textContent = message ? "💬 Enviar recordatorio" : "💬 WhatsApp";
      wrap.appendChild(waLink);
    }

    return wrap;
  }

  // ---------- Clientes VIP / frecuentes ----------

  function loadVipClients() {
    return loadFromStorage(VIP_CLIENTS_KEY);
  }

  function isVipClient(name) {
    return loadVipClients().indexOf(name) !== -1;
  }

  function toggleVipClient(name) {
    var vips = loadVipClients();
    var idx = vips.indexOf(name);
    if (idx === -1) vips.push(name);
    else vips.splice(idx, 1);
    saveToStorage(VIP_CLIENTS_KEY, vips);
  }

  // Botón ⭐ reutilizable para marcar/desmarcar un cliente como VIP.
  function buildVipToggleButton(clientName, onToggle) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "vip-toggle-btn";
    var vip = isVipClient(clientName);
    btn.textContent = vip ? "⭐" : "☆";
    btn.title = vip ? "Quitar de clientes VIP" : "Marcar como cliente VIP";
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      toggleVipClient(clientName);
      if (onToggle) onToggle();
    });
    return btn;
  }

  function buildDebtReminderMessage(clientName) {
    return "Hola " + clientName + ", ¿cómo está? Espero que esté bien. Le consulto por el abono pendiente. " +
      "(Este es un mensaje enviado automáticamente por el software del emprendimiento).";
  }

  // Comprobante de venta: se ofrece enviar por WhatsApp justo al terminar de registrar una venta nueva.
  // En ventas a cuotas / con saldo pendiente no se incluye ningún monto, para no dejar el valor por escrito.
  function buildSaleReceiptMessage(sale) {
    var isCuotas = (sale.saleType || "contado") === "cuotas";
    var lines = ["¡Hola " + sale.buyerName + "! 💎 Muchas gracias por tu compra:", ""];
    saleItems(sale).forEach(function (item) {
      lines.push(categoryEmoji(item) + " " + categoryLabel(item) + (item.modelo ? " - " + item.modelo : ""));
    });
    lines.push("");
    if (!isCuotas) {
      if (sale.discountAmount > 0) {
        lines.push("Subtotal: " + formatCurrency(sale.subtotal));
        var discountLabel = sale.discountType === "percent" ? " (" + sale.discountValue + "%)" : "";
        lines.push("🏷️ Descuento" + discountLabel + ": -" + formatCurrency(sale.discountAmount));
      }
      lines.push("💰 Total: " + formatCurrency(sale.saleValue));
    }
    lines.push("🧾 Tipo de venta: " + (isCuotas ? "En cuotas" : "Contado"));
    if (isCuotas) {
      lines.push("🔔 Cuando se acerque o llegue la fecha de pago, se enviará un mensaje automático por el mismo sistema.");
    }
    lines.push("");
    lines.push("¡Gracias por tu confianza! ✨");
    lines.push("Este mensaje fue enviado automáticamente por el software del emprendimiento.");
    return lines.join("\n");
  }

  // Días de atraso de un cliente: se toma la fecha de pago pactada más
  // antigua entre sus ventas en cuotas todavía pendientes.
  function clientOverdueDays(debt) {
    var dates = debt.ventas.map(function (v) { return v.agreedPaymentDate; }).filter(Boolean);
    if (dates.length === 0) return null;
    dates.sort();
    var earliest = new Date(dates[0] + "T00:00:00");
    var today = new Date(todayStamp() + "T00:00:00");
    var diffDays = Math.round((today - earliest) / (1000 * 60 * 60 * 24));
    return diffDays;
  }

  function formatOverdueLabel(days) {
    if (days === null || days <= 0) return null;
    if (days < 7) return days === 1 ? "1 día de atraso" : days + " días de atraso";
    if (days < 30) {
      var weeks = Math.floor(days / 7);
      return weeks === 1 ? "1 semana de atraso" : weeks + " semanas de atraso";
    }
    var months = Math.floor(days / 30);
    return months === 1 ? "1 mes de atraso" : months + " meses de atraso";
  }


