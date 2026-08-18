"use strict";

  var VENTAS_KEY = "joyeria_ventas_v1";
  var CUOTAS_KEY = "joyeria_cuotas_v1"; // clave heredada: solo se lee para migrar, ya no se usa para guardar
  var ABONOS_KEY = "joyeria_abonos_v1";
  var INVENTARIO_KEY = "joyeria_inventario_v1";
  var PAPELERA_KEY = "joyeria_papelera_v1";
  var PENDING_PHOTOS_KEY = "joyeria_pending_photos_v1";
  var DEUDAS_CLIENTE_KEY = "joyeria_deudas_cliente_v1";
  var LAST_BACKUP_KEY = "joyeria_last_backup_at";
  var VIP_CLIENTS_KEY = "joyeria_vip_clients_v1";
  var MIGRATION_FLAG_KEY = "joyeria_migrated_v2";
  var AUTO_BACKUP_KEY = "joyeria_autobackup_v1"; // { activo, cadaDias }
  var SYNC_CONFIG_KEY = "joyeria_sync_config_v1"; // { firebaseConfig, code }
  var SYNC_DEVICE_KEY = "joyeria_sync_device_v1"; // id aleatorio por dispositivo

  var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  var JEWEL_TYPES = ["Cadena", "Anillo", "Conjunto", "Colgante", "Pulsera", "Aros", "Charms", "Collar", "Otro"];
  var STALE_STOCK_DAYS = 60; // días sin venderse ninguna unidad para avisar
  var INACTIVE_CLIENT_DAYS = 90; // días sin comprar para considerar a un cliente inactivo

  var editingSaleId = null;
  var editingAbonoId = null;
  var editingInvId = null;
  var editingDeudaId = null;
  var pendingDelete = null; // { type: "venta" | "inventario" | "abono" | "deudaCliente", id }
  var currentInvStore = "nancy";
  var currentEstadPeriod = "all";
  var currentPendingPhotoEntryId = null; // foto pendiente que se está asignando en el formulario de inventario

