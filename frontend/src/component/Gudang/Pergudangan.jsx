import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  PanelLeft,
  ChevronRight,
  ChevronLeft,
  Download,
  FileSpreadsheet,
  Upload,
  Printer,
  Search,
  Package,
  Truck,
  RotateCcw,
  ClipboardCheck,
  Copy,
  Check,
  X,
  ArrowUpDown,
  Boxes,
  FileText
} from 'lucide-react';
import { readExcelFile, exportToExcel, uploadExcelFile } from '../../utils/excelHelper';
import { readPersistentCache, writePersistentCache } from '../../utils/persistentCache';
import { fetchAllPages } from '../../utils/apiPagination';
import ReturnModal from '../common/ReturnModal';
import {
  PENJUALAN_STATUSES,
  getWarehouseStatusFromSalesOrder,
  mapWarehouseStageToSalesStatus,
  matchesWarehouseStage,
  parseSuratJalanNotes,
} from '../../utils/orderStatusFlow';

const initialOrdersData = [
  {
    id: 'SO-2026-001',
    customer: 'Toko Maju Jaya',
    salesperson: 'Andi Wijaya',
    box: 15,
    status: 'Siap kirim',
    statusSub: 'Dikemas & diperiksa',
    progressTitle: '15 / 15 box siap',
    progressSub: 'Surat jalan belum dibuat',
    scheduleBadge: 'Kirim hari ini · 16 Okt',
    scheduleType: 'today',
    actionLabel: 'Proses kirim',
    stage: 'Siap kirim'
  },
  {
    id: 'SO-2026-002',
    customer: 'UD Berkah Abadi',
    salesperson: 'Rina Kusuma',
    box: 28,
    status: 'Disiapkan',
    statusSub: 'Picking berlangsung',
    progressTitle: '18 / 28 box siap',
    progressSub: 'Sisa 10 box perlu dikemas',
    scheduleBadge: 'Batas kirim · 17 Okt',
    scheduleType: 'warning',
    actionLabel: 'Lanjut siapkan',
    stage: 'Disiapkan'
  },
  {
    id: 'SO-2026-003',
    customer: 'Toko Sumber Rezeki',
    salesperson: 'Doni Prasetyo',
    box: 12,
    status: 'Retur',
    statusSub: 'Menunggu pemeriksaan',
    progressTitle: '12 box tiba di gudang',
    progressSub: 'Kemasan rusak · cek kondisi barang',
    scheduleBadge: 'Batas retur · 15 Okt',
    scheduleType: 'overdue',
    actionLabel: 'Periksa retur',
    stage: 'Retur'
  },
  {
    id: 'SO-2026-004',
    customer: 'CV Makmur Sejahtera',
    salesperson: 'Andi Wijaya',
    box: 40,
    status: 'Dikirim',
    statusSub: 'Dalam perjalanan',
    progressTitle: '40 box dikirim · 13:10',
    progressSub: 'SJ-2026-004 · Armada B 9124 KKY',
    scheduleBadge: 'Estimasi tiba · 16 Okt',
    scheduleType: 'today',
    actionLabel: 'Lacak kiriman',
    stage: 'Dikirim'
  },
  {
    id: 'SO-2026-005',
    customer: 'Toko Harapan Baru',
    salesperson: 'Rina Kusuma',
    box: 40,
    status: 'Menunggu diterima',
    statusSub: 'SO baru dari penjualan',
    progressTitle: '0 / 40 box diproses',
    progressSub: 'Periksa ketersediaan sebelum diterima',
    scheduleBadge: 'Batas kirim · 19 Okt',
    scheduleType: 'normal',
    actionLabel: 'Terima SO',
    stage: 'Penerimaan'
  }
];

const getActionMeta = (stage, backendStatus = null) => {
  const backendActions = {
    Submitted: { icon: ClipboardCheck, style: 'primary', nextStage: 'Terima SO', apiStatus: null },
    Menunggu_Picking: { icon: Package, style: 'primary', nextStage: 'Mulai picking', apiStatus: 'Proses_Picking' },
    Proses_Picking: { icon: Package, style: 'primary', nextStage: 'Selesaikan picking', apiStatus: 'Proses_Packing' },
    Proses_Packing: { icon: Package, style: 'primary', nextStage: 'Siap kirim', apiStatus: 'Siap_Kirim' },
    Siap_Kirim: { icon: Truck, style: 'primary', nextStage: 'Mulai pengiriman', apiStatus: 'Diperjalanan' },
    Diperjalanan: { icon: Truck, style: 'primary', nextStage: 'Selesaikan pengiriman', apiStatus: 'Selesai' },
    Selesai: { icon: Check, style: 'secondary', nextStage: null, apiStatus: null },
    Cancelled: { icon: X, style: 'secondary', nextStage: null, apiStatus: null },
  };
  if (backendStatus && backendActions[backendStatus]) return backendActions[backendStatus];
  switch (stage) {
    case 'Penerimaan':
      return { icon: ClipboardCheck, style: 'primary', nextStage: 'Disiapkan' };
    case 'Disiapkan':
      return { icon: Package, style: 'primary', nextStage: 'Siap kirim' };
    case 'Siap kirim':
      return { icon: Truck, style: 'primary', nextStage: 'Dikirim' };
    case 'Dikirim':
      return { icon: Truck, style: 'secondary', nextStage: 'Selesai' };
    case 'Retur':
      return { icon: RotateCcw, style: 'secondary', nextStage: 'Disiapkan' };
    case 'Selesai':
      return { icon: Check, style: 'secondary', nextStage: null };
    case 'Batal':
      return { icon: X, style: 'secondary', nextStage: null };
    default:
      return { icon: Package, style: 'secondary', nextStage: null };
  }
};

const roundVolume = (value) => Math.round((Number(value) || 0) * 100) / 100;

const formatVolumeNumber = (value, maxFractionDigits = 2) => {
  const numeric = maxFractionDigits === 0 ? Math.round(Number(value) || 0) : roundVolume(value);
  return numeric.toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  });
};

const formatPrimaryVolume = ({ box = 0, pack = 0, quantity = 0 }) => {
  if (Number(box) > 0) return { value: formatVolumeNumber(box), unit: 'box' };
  if (Number(pack) > 0) return { value: formatVolumeNumber(pack), unit: 'pack' };
  return { value: formatVolumeNumber(quantity, 0), unit: 'pcs' };
};

const formatWarehouseDate = (value) => {
  if (!value) return '-';
  const date = new Date(String(value).slice(0, 10) + 'T00:00:00');
  return Number.isNaN(date.getTime())
    ? '-'
    : date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
};

const extractOrderItems = (details = []) =>
  details.map((detail) => ({
    detail_id: detail?.id || null,
    kode_barang: detail?.barang?.kode_barang || detail?.kode_barang || detail?.itemNo || '-',
    nama_barang: detail?.barang?.nama_barang || detail?.nama_barang || detail?.itemDesc || '-',
    lokasi_rak: detail?.barang?.lokasi_rak || '-',
    carton: Number(detail?.carton) || 0,
    pack: Number(detail?.pack) || 0,
    quantity: Number(detail?.quantity) || 0,
    satuan: detail?.satuan || 'pcs',
  }));

const mapIncomingWarehouseOrder = (order) => {
  const details = Array.isArray(order.detail_sales_order)
    ? order.detail_sales_order
    : Array.isArray(order.detailSalesOrder)
      ? order.detailSalesOrder
      : [];
  const items = extractOrderItems(details);
  const totalCarton = roundVolume(items.reduce((sum, detail) => sum + detail.carton, 0));
  const totalPack = roundVolume(items.reduce((sum, detail) => sum + detail.pack, 0));
  const totalQty = Math.round(items.reduce((sum, detail) => sum + detail.quantity, 0));
  const box = totalCarton;
  const primaryVolume = formatPrimaryVolume({ box, pack: totalPack, quantity: totalQty });
  const { noSuratJalan, isiSuratJalan } = parseSuratJalanNotes(order.keterangan, '');

  return {
    id: order.nomor_so || 'SO-' + order.id,
    backendSalesOrderId: order.id,
    backendStatus: 'Submitted',
    customer: (order.customer && order.customer.nama_pelanggan) || '-',
    city: (order.customer && order.customer.kota) || '-',
    salesperson: (order.user && order.user.nama_lengkap) || '-',
    petugas: '-',
    box,
    pack: totalPack,
    quantity: totalQty,
    items,
    itemNo: items.map((item) => item.kode_barang).filter((k) => k && k !== '-').join(', '),
    itemDesc: items.length > 1
      ? `${items[0].nama_barang} (+${items.length - 1} item)`
      : (items[0]?.nama_barang || ''),
    noSuratJalan,
    isiSuratJalan,
    status: 'Menunggu diterima',
    statusSub: 'Sales Order baru dari Penjualan',
    progressTitle: noSuratJalan
      ? `Surat jalan ${noSuratJalan}`
      : `0 / ${primaryVolume.value} ${primaryVolume.unit} diproses`,
    progressSub: isiSuratJalan || 'Periksa order sebelum diterima ke antrean Gudang',
    scheduleBadge: 'Tanggal order · ' + formatWarehouseDate(order.tanggal_so),
    scheduleType: 'normal',
    actionLabel: 'Terima SO',
    stage: 'Penerimaan',
  };
};

const mapShipmentWarehouseOrder = (shipment) => {
  const order = shipment.sales_order || shipment.salesOrder || {};
  const details = Array.isArray(order.detail_sales_order)
    ? order.detail_sales_order
    : Array.isArray(order.detailSalesOrder)
      ? order.detailSalesOrder
      : [];
  const items = extractOrderItems(details);
  const totalCarton = roundVolume(items.reduce((sum, detail) => sum + detail.carton, 0));
  const totalPack = roundVolume(items.reduce((sum, detail) => sum + detail.pack, 0));
  const totalQty = Math.round(items.reduce((sum, detail) => sum + detail.quantity, 0));
  const box = totalCarton;
  const primaryVolume = formatPrimaryVolume({ box, pack: totalPack, quantity: totalQty });
  const isCancelled = order.status === 'Cancelled';
  const { noSuratJalan, isiSuratJalan } = parseSuratJalanNotes(
    order.keterangan,
    shipment.nomor_surat_jalan
  );

  const labels = {
    Menunggu_Picking: ['Disiapkan', 'Menunggu picking', 'Order dari Penjualan · menunggu diproses'],
    Proses_Picking: ['Disiapkan', 'Picking berlangsung', 'Sedang disiapkan tim Gudang'],
    Proses_Packing: ['Disiapkan', 'Packing berlangsung', 'Picking selesai · proses pengemasan'],
    Siap_Kirim: ['Siap kirim', 'Siap dikirim', 'Pesanan siap dikirim'],
    Diperjalanan: ['Dikirim', 'Dalam pengiriman', 'Pesanan dalam perjalanan'],
    Selesai: ['Selesai', 'Selesai', 'Pesanan selesai dikirim'],
  };
  const statusInfo = isCancelled
    ? ['Batal', 'Batal', shipment.keterangan || 'Dibatalkan oleh Penjualan']
    : (labels[shipment.status_pengiriman] || ['Disiapkan', shipment.status_pengiriman || 'Diproses', '']);
  const backendStatus = isCancelled ? 'Cancelled' : shipment.status_pengiriman;
  const action = getActionMeta(statusInfo[0], backendStatus);
  const salesName = (order.user && order.user.nama_lengkap) || '-';
  const petugasName = (shipment.petugas && shipment.petugas.nama_lengkap) || '-';

  return {
    id: order.nomor_so || 'SO-' + (order.id || shipment.id),
    backendId: shipment.id,
    backendSalesOrderId: shipment.sales_order_id || order.id,
    backendStatus,
    customer: (order.customer && order.customer.nama_pelanggan) || '-',
    city: (order.customer && order.customer.kota) || '-',
    salesperson: salesName !== '-' ? salesName : petugasName,
    petugas: petugasName,
    box,
    pack: totalPack,
    quantity: totalQty,
    items,
    itemNo: items.map((item) => item.kode_barang).filter((k) => k && k !== '-').join(', '),
    itemDesc: items.length > 1
      ? `${items[0].nama_barang} (+${items.length - 1} item)`
      : (items[0]?.nama_barang || ''),
    noSuratJalan,
    isiSuratJalan,
    status: statusInfo[1],
    statusSub: isCancelled ? 'Order dibatalkan di Penjualan' : statusInfo[1],
    progressTitle: noSuratJalan
      ? 'Surat jalan ' + noSuratJalan
      : `${primaryVolume.value} ${primaryVolume.unit} · ${statusInfo[1]}`,
    progressSub: isiSuratJalan || statusInfo[2],
    scheduleBadge: 'Tanggal order · ' + formatWarehouseDate(order.tanggal_so),
    scheduleType: shipment.status_pengiriman === 'Diperjalanan' && !isCancelled ? 'today' : 'normal',
    actionLabel: action.nextStage || 'Detail',
    stage: statusInfo[0],
  };
};

const mapSalesOrderForWarehouse = (order) => {
  const shipment = order?.pengiriman_gudang || order?.pengirimanGudang || null;
  if (shipment?.id) {
    return mapShipmentWarehouseOrder({
      ...shipment,
      sales_order: order,
    });
  }
  if (order?.status === 'Cancelled') {
    return mapShipmentWarehouseOrder({
      id: null,
      sales_order_id: order.id,
      status_pengiriman: 'Menunggu_Picking',
      keterangan: 'Dibatalkan oleh Penjualan',
      sales_order: order,
    });
  }
  return mapIncomingWarehouseOrder(order);
};

const mapLocalSalesOrderToWarehouse = (order, idx = 0) => {
  const salesStatus = order?.status || 'Pending';
  const storedStage = order?.warehouseStage || null;
  const qty = Math.round(Number(order?.quantity) || 0);
  const carton = roundVolume(Number(order?.carton) || Number(order?.box) || 0);
  const pack = roundVolume(Number(order?.pack) || 0);
  const primaryVolume = formatPrimaryVolume({ box: carton, pack, quantity: qty });
  const { noSuratJalan, isiSuratJalan } = parseSuratJalanNotes(
    order?.keterangan || order?.isiSuratJalan || '',
    order?.noSuratJalan || ''
  );
  const effectiveIsiSuratJalan = order?.isiSuratJalan || isiSuratJalan;
  const warehouseInfo = getWarehouseStatusFromSalesOrder({
    status: salesStatus,
    paymentStatus: order?.paymentStatus,
  });

  let stage = 'Penerimaan';
  let status = 'Menunggu diterima';
  let statusSub = 'SO baru dari penjualan';
  let scheduleType = 'normal';
  let progressTitle = `0 / ${primaryVolume.value} ${primaryVolume.unit} diproses`;
  let progressSub = effectiveIsiSuratJalan || 'Periksa ketersediaan sebelum diterima';

  if (salesStatus === 'Batal') {
    stage = 'Batal';
    status = 'Batal';
    statusSub = warehouseInfo.detail || 'Order dibatalkan';
    progressTitle = `${primaryVolume.value} ${primaryVolume.unit} dibatalkan`;
    progressSub = effectiveIsiSuratJalan || 'Dibatalkan dari halaman Penjualan';
  } else if (salesStatus === 'Retur') {
    stage = 'Retur';
    status = 'Retur';
    statusSub = warehouseInfo.detail || 'Menunggu pemeriksaan';
    scheduleType = 'overdue';
    progressTitle = `${primaryVolume.value} ${primaryVolume.unit} retur`;
    progressSub = effectiveIsiSuratJalan || 'Cek kondisi barang retur';
  } else if (salesStatus === 'Selesai') {
    stage = 'Selesai';
    status = 'Selesai';
    statusSub = warehouseInfo.detail || 'Selesai dikirim gudang';
    progressTitle = `${primaryVolume.value} ${primaryVolume.unit} selesai dikirim`;
    progressSub = effectiveIsiSuratJalan || 'Order telah selesai';
  } else if (salesStatus === 'Terkirim' || salesStatus === 'Terkirim (Lunas)' || salesStatus === 'Terkirim (Belum Lunas)') {
    stage = 'Dikirim';
    status = salesStatus;
    statusSub = 'Dalam pengiriman';
    scheduleType = 'today';
    progressTitle = noSuratJalan ? `Surat jalan ${noSuratJalan}` : `${primaryVolume.value} ${primaryVolume.unit} dikirim`;
    progressSub = effectiveIsiSuratJalan || 'Pesanan dalam perjalanan';
  } else if (storedStage === 'Disiapkan' || storedStage === 'Siap kirim') {
    stage = storedStage;
    status = storedStage;
    statusSub = storedStage === 'Siap kirim' ? 'Dikemas & diperiksa' : 'Picking berlangsung';
    progressTitle = storedStage === 'Siap kirim'
      ? `${primaryVolume.value} / ${primaryVolume.value} ${primaryVolume.unit} siap`
      : `0 / ${primaryVolume.value} ${primaryVolume.unit} siap`;
    progressSub = effectiveIsiSuratJalan || (storedStage === 'Siap kirim'
      ? 'Siap dikirim dari gudang'
      : 'Sedang disiapkan oleh tim gudang');
  }

  const action = getActionMeta(stage);
  const rawItems = Array.isArray(order?.details) && order.details.length > 0
    ? order.details.map((d) => ({
        kode_barang: d.itemNo || d.kode_barang || '-',
        nama_barang: d.itemDesc || d.nama_barang || '-',
        lokasi_rak: d.lokasi_rak || '-',
        carton: Number(d.carton) || 0,
        pack: Number(d.pack) || 0,
        quantity: Number(d.quantity) || 0,
        satuan: 'pcs',
      }))
    : (order?.itemNo || order?.itemDesc
        ? [{
            kode_barang: order.itemNo || '-',
            nama_barang: order.itemDesc || '-',
            lokasi_rak: '-',
            carton,
            pack,
            quantity: qty,
            satuan: 'pcs',
          }]
        : []);

  return {
    id: order?.invoice || order?.id || `SO-LOCAL-${idx + 1}`,
    localKey: order?.invoice || order?.id || '',
    customer: order?.customer || '-',
    city: order?.city || '-',
    salesperson: order?.salesman || order?.salesperson || '-',
    petugas: '-',
    box: carton,
    pack,
    quantity: qty,
    items: rawItems,
    itemNo: order?.itemNo || '',
    itemDesc: order?.itemDesc || '',
    noSuratJalan,
    isiSuratJalan: effectiveIsiSuratJalan,
    status,
    statusSub,
    progressTitle: noSuratJalan && stage !== 'Batal' ? `Surat jalan ${noSuratJalan}` : progressTitle,
    progressSub,
    scheduleBadge: `Tanggal order · ${order?.detailDate || order?.date || '-'}`,
    scheduleType,
    actionLabel: action.nextStage || 'Detail',
    stage,
  };
};

const readLocalSalesOrdersForWarehouse = () => {
  try {
    const raw = localStorage.getItem('kiky_excel_penjualan');
    if (raw === null) return { hasSyncedData: false, orders: initialOrdersData };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { hasSyncedData: false, orders: initialOrdersData };
    return {
      hasSyncedData: true,
      orders: parsed.map((item, idx) => mapLocalSalesOrderToWarehouse(item, idx)),
    };
  } catch (error) {
    console.error('Gagal membaca data Penjualan untuk Gudang:', error);
    return { hasSyncedData: false, orders: initialOrdersData };
  }
};

const warehouseDataCache = new Map();

const loadWarehouseOrders = async (token, signal, onProgress) => {
  let incomingRows = [];
  let shipmentRows = [];
  const emit = () => {
    if (typeof onProgress === 'function') {
      onProgress([
        ...shipmentRows.map(mapShipmentWarehouseOrder),
        ...incomingRows.map(mapIncomingWarehouseOrder),
      ]);
    }
  };

  const [incoming, shipments] = await Promise.all([
    fetchAllPages('/api/gudang/so-masuk', token, {
      signal,
      concurrency: 4,
      onProgress: (rows) => {
        incomingRows = rows;
        emit();
      },
    }),
    fetchAllPages('/api/gudang/pengiriman?include_cancelled=1', token, {
      signal,
      concurrency: 4,
      onProgress: (rows) => {
        shipmentRows = rows;
        emit();
      },
    }),
  ]);
  return [
    ...shipments.map(mapShipmentWarehouseOrder),
    ...incoming.map(mapIncomingWarehouseOrder),
  ];
};

const loadSalesOrdersReadOnly = async (token, signal, onProgress) => {
  const salesOrders = await fetchAllPages('/api/sales-orders', token, {
    signal,
    concurrency: 4,
    onProgress: typeof onProgress === 'function'
      ? (rows) => onProgress(rows.map(mapSalesOrderForWarehouse))
      : undefined,
  });
  return salesOrders.map(mapSalesOrderForWarehouse);
};
export default function Pergudangan({ user = { name: 'Andi Wijaya' }, onBack }) {
  const division = String(user?.department || user?.division || user?.divisi || '').trim().toLowerCase();
  const usesWarehouseApi = Boolean(user?.token) && ['gudang', 'admin'].includes(division);
  const usesSalesReadApi = Boolean(user?.token) && !usesWarehouseApi;
  const usesApi = usesWarehouseApi || usesSalesReadApi;
  const canManageWarehouse = !user?.token || usesWarehouseApi;
  const canReadMasterBarang = Boolean(user?.token) && ['penjualan', 'gudang', 'admin'].includes(division);
  const canEditMasterBarang = Boolean(user?.token) && division === 'admin';
  const warehouseCacheKey = `${division || 'guest'}:${user?.id ?? user?.email ?? user?.username ?? 'authenticated'}`;
  const warehouseStorageKey = `kiky_warehouse_api_cache_v1_${encodeURIComponent(warehouseCacheKey)}`;
  const cachedWarehouseData = useMemo(() => {
    if (!usesApi) return null;
    return warehouseDataCache.get(warehouseCacheKey) || readPersistentCache(warehouseStorageKey);
  }, [usesApi, warehouseCacheKey, warehouseStorageKey]);

  const [viewMode, setViewMode] = useState('antrean');
  const [activeTab, setActiveTab] = useState('Semua');
  const [statusFilter, setStatusFilter] = useState('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortAsc, setSortAsc] = useState(true);

  const [orders, setOrders] = useState(() => (
    usesApi
      ? (Array.isArray(cachedWarehouseData?.orders) ? cachedWarehouseData.orders : [])
      : readLocalSalesOrdersForWarehouse().orders
  ));
  const [isSyncedFromLocalSales, setIsSyncedFromLocalSales] = useState(() => (
    !usesApi && readLocalSalesOrdersForWarehouse().hasSyncedData
  ));
  const [warehouseLoading, setWarehouseLoading] = useState(() => (
    usesApi && !cachedWarehouseData?.orders?.length
  ));
  const [warehouseSyncing, setWarehouseSyncing] = useState(false);
  const [warehouseError, setWarehouseError] = useState('');
  const hasOrdersRef = useRef(orders.length > 0);
  useEffect(() => {
    hasOrdersRef.current = orders.length > 0;
  }, [orders.length]);

  const persistWarehouseCache = useCallback((nextOrders) => {
    const data = { orders: nextOrders };
    warehouseDataCache.set(warehouseCacheKey, data);
    try {
      writePersistentCache(warehouseStorageKey, data);
    } catch (error) {
      console.error('Gagal menyimpan cache Gudang:', error);
    }
  }, [warehouseCacheKey, warehouseStorageKey]);
  const [processingOrderId, setProcessingOrderId] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [returnTargetOrder, setReturnTargetOrder] = useState(null);
  const [showPickingModal, setShowPickingModal] = useState(false);

  const [dataBarang, setDataBarang] = useState([]);
  const [barangLoading, setBarangLoading] = useState(false);
  const [editingBarang, setEditingBarang] = useState(null);
  const [barangEditForm, setBarangEditForm] = useState({
    pack_per_carton: '1',
    isi_per_pack: '1',
    harga: '',
    lokasi_rak: '',
  });
  const [isSavingBarang, setIsSavingBarang] = useState(false);
  const [pickingListDetail, setPickingListDetail] = useState(null);
  const [pickingListLoading, setPickingListLoading] = useState(false);
  const [suratJalanData, setSuratJalanData] = useState(null);
  const [suratJalanLoading, setSuratJalanLoading] = useState(false);
  const [courierForm, setCourierForm] = useState({ nama_kurir: '', no_polisi: '', keterangan: '' });
  const [importNotification, setImportNotification] = useState(null);
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [showBarangModal, setShowBarangModal] = useState(false);
  const [modalSearch, setModalSearch] = useState('');
  const [copiedCode, setCopiedCode] = useState(null);

  const todayLabel = useMemo(() => {
    return new Date().toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  }, []);

  const showToast = (type, message) => {
    setImportNotification({ type, message });
    setTimeout(() => setImportNotification(null), 4500);
  };

  const handleCopy = (text) => {
    navigator.clipboard.writeText(text);
    setCopiedCode(text);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const loadBackendMasterBarang = useCallback(async (signal) => {
    if (!canReadMasterBarang || !user?.token) return [];
    setBarangLoading(true);
    try {
      const response = await fetch('/api/master/barang', {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${user.token}`,
        },
        signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.status || !Array.isArray(payload.data)) {
        throw new Error(payload.message || 'Gagal memuat Master Barang dari database.');
      }
      const mapped = payload.data.map((item, idx) => ({
        id: item.id,
        no: idx + 1,
        kode: item.kode_barang || '-',
        nama: item.nama_barang || '-',
        kode_induk: item.gudang || '-',
        lokasi_rak: item.lokasi_rak || '',
        pack_per_carton: Number(item.pack_per_carton) || 1,
        isi_per_pack: Number(item.isi_per_pack) || 1,
        quantity: Number(item.quantity) || 0,
        carton: Number(item.carton) || 0,
        pack: Number(item.pack) || 0,
        pcs: Number(item.pcs) || 0,
        harga: item.harga !== null && item.harga !== undefined ? Number(item.harga) : '',
      }));
      setDataBarang(mapped);
      try {
        localStorage.setItem('kiky_master_barang', JSON.stringify(mapped));
      } catch (err) {
        console.error('Gagal menyimpan cache barang:', err);
      }
      return mapped;
    } finally {
      setBarangLoading(false);
    }
  }, [canReadMasterBarang, user?.token]);

  useEffect(() => {
    if (canReadMasterBarang) {
      const controller = new AbortController();
      loadBackendMasterBarang(controller.signal).catch((error) => {
        if (error?.name !== 'AbortError') {
          console.error('Gagal memuat Master Barang backend:', error);
        }
      });
      return () => controller.abort();
    }
    try {
      const stored = localStorage.getItem('kiky_master_barang');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setDataBarang(parsed);
        }
      }
    } catch (e) {
      console.error(e);
    }
    return undefined;
  }, [canReadMasterBarang, loadBackendMasterBarang]);

  useEffect(() => {
    if (!selectedOrder) {
      setPickingListDetail(null);
      setCourierForm({ nama_kurir: '', no_polisi: '', keterangan: '' });
      return undefined;
    }
    setCourierForm({ nama_kurir: '', no_polisi: '', keterangan: '' });
    if (!usesWarehouseApi || !selectedOrder.backendId || !user?.token) {
      setPickingListDetail(null);
      return undefined;
    }
    const controller = new AbortController();
    setPickingListLoading(true);
    fetch(`/api/gudang/pengiriman/${selectedOrder.backendId}/picking-list`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (response.ok && payload?.status && payload?.data) {
          setPickingListDetail(payload.data);
        }
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') {
          console.error('Gagal memuat picking list:', error);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setPickingListLoading(false);
        }
      });
    return () => controller.abort();
  }, [selectedOrder, usesWarehouseApi, user?.token]);

  const handleOpenSuratJalan = async (order) => {
    if (!usesWarehouseApi || !order?.backendId || !user?.token) return;
    setSuratJalanLoading(true);
    try {
      const response = await fetch(`/api/gudang/pengiriman/${order.backendId}/surat-jalan`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${user.token}`,
        },
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload?.status || !payload?.data) {
        throw new Error(payload?.message || `Gagal memuat Surat Jalan (HTTP ${response.status}).`);
      }
      setSuratJalanData(payload.data);
    } catch (error) {
      showToast('error', error.message || 'Gagal memuat Surat Jalan dari database.');
    } finally {
      setSuratJalanLoading(false);
    }
  };

  const handleOpenEditBarang = (barang) => {
    setEditingBarang(barang);
    setBarangEditForm({
      pack_per_carton: String(barang.pack_per_carton || 1),
      isi_per_pack: String(barang.isi_per_pack || 1),
      harga: barang.harga !== '' && barang.harga !== undefined ? String(barang.harga) : '',
      lokasi_rak: barang.lokasi_rak || '',
    });
  };

  const handleSaveBarangConfig = async (e) => {
    e.preventDefault();
    if (!editingBarang?.id || !user?.token || !canEditMasterBarang) return;
    setIsSavingBarang(true);
    try {
      const response = await fetch(`/api/master/barang/${editingBarang.id}`, {
        method: 'PUT',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({
          pack_per_carton: Number(barangEditForm.pack_per_carton) || 1,
          isi_per_pack: Number(barangEditForm.isi_per_pack) || 1,
          harga: barangEditForm.harga !== '' ? Number(barangEditForm.harga) : null,
          lokasi_rak: barangEditForm.lokasi_rak.trim() || null,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload?.status) {
        const firstErr = payload?.errors ? Object.values(payload.errors).flat()[0] : null;
        throw new Error(firstErr || payload?.message || 'Gagal memperbarui konfigurasi barang.');
      }
      await loadBackendMasterBarang();
      setEditingBarang(null);
      showToast('success', payload.message || `Konfigurasi barang ${editingBarang.kode} diperbarui.`);
    } catch (error) {
      showToast('error', error.message || 'Gagal memperbarui barang.');
    } finally {
      setIsSavingBarang(false);
    }
  };

  const handleFileUpload = async (e) => {
    if (!canManageWarehouse) {
      showToast('error', 'Akun Penjualan hanya dapat melihat data gudang.');
      if (e.target) e.target.value = '';
      return;
    }
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    setIsImporting(true);
    try {
      if (user?.token) {
        const endpoint = usesWarehouseApi ? '/api/gudang/import-barang' : '/api/import/barang';
        const payload = await uploadExcelFile(
          endpoint,
          file,
          user.token,
          'Gagal mengimpor file barang ke server.'
        );
        setViewMode('barang');
        setCurrentPage(1);
        if (canReadMasterBarang) {
          await loadBackendMasterBarang();
        }
        const stats = payload?.data;
        const statsNote = stats && typeof stats === 'object'
          ? ` (${Object.entries(stats).map(([k, v]) => `${k}: ${v}`).join(', ')})`
          : '';
        showToast('success', `${payload.message || 'Data stok barang berhasil diimpor!'}${statsNote}`);
        return;
      }

      const result = await readExcelFile(file);
      const mappedBarang = [];
      let counter = 1;
      result.rows.forEach((row, idx) => {
        const getVal = (...keys) => {
          for (const key of keys) {
            const match = Object.keys(row).find((rowKey) => rowKey.trim().toLowerCase() === key.toLowerCase());
            if (match !== undefined) {
              const value = row[match];
              return typeof value === 'string' ? value.trim() : value;
            }
          }
          return '';
        };
        const kode = String(getVal('kode', 'kode barang', 'item no.', 'item no', 'kdinduk', 'item') || '').trim();
        const nama = String(getVal('nama', 'nama barang', 'item desc.', 'item desc', 'deskripsi') || '').trim();
        if (kode.toUpperCase() === 'JUMLAH' || kode.toUpperCase() === 'SCHOOL') return;
        if (kode || nama) {
          const no = Number(getVal('no', 'no.', 'nomor')) || counter++;
          const rawInduk = String(getVal('kode induk', 'kd induk', 'induk') || '').trim();
          const rawJumlah = getVal('jumlah', 'qty', 'quantity', 'stok');
          const rawBox = getVal('box');
          mappedBarang.push({
            no,
            kode: kode || 'BRG-' + (idx + 1),
            nama: nama || (kode ? 'Barang ' + kode : 'Tanpa Nama'),
            kode_induk: rawInduk || undefined,
            jumlah: rawJumlah !== '' && !Number.isNaN(Number(rawJumlah)) ? Number(rawJumlah) : undefined,
            box: rawBox !== '' && !Number.isNaN(Number(rawBox)) ? Number(rawBox) : undefined,
          });
        }
      });

      if (!mappedBarang.length) {
        showToast('error', 'Format file tidak sesuai atau tidak ada data barang yang terdeteksi.');
        return;
      }
      setDataBarang(mappedBarang);
      setViewMode('barang');
      setCurrentPage(1);
      localStorage.setItem('kiky_master_barang', JSON.stringify(mappedBarang));
      showToast('success', 'Berhasil mengimpor ' + mappedBarang.length + ' data barang dari ' + (result.fileName || file.name) + '. Data tersimpan di browser ini.');
    } catch (error) {
      console.error('Gagal mengimpor Excel Gudang:', error);
      showToast('error', error.message || 'Gagal membaca file Excel.');
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };
  const handleAdvanceOrder = async (orderId) => {
    if (!canManageWarehouse) return;

    if (usesWarehouseApi) {
      const order = orders.find((item) => item.id === orderId);
      if (!order) return;
      const action = getActionMeta(order.stage, order.backendStatus);
      if (!action.nextStage) return;

      setProcessingOrderId(order.id);
      try {
        const accepting = order.backendStatus === 'Submitted';
        const endpoint = accepting
          ? '/api/gudang/terima-so/' + order.backendSalesOrderId
          : '/api/gudang/pengiriman/' + order.backendId + '/status';
        const response = await fetch(endpoint, {
          method: accepting ? 'POST' : 'PATCH',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + user.token,
          },
          ...(accepting ? {} : {
            body: JSON.stringify({
              status_pengiriman: action.apiStatus,
              ...(courierForm.nama_kurir.trim() ? { nama_kurir: courierForm.nama_kurir.trim() } : {}),
              ...(courierForm.no_polisi.trim() ? { no_polisi: courierForm.no_polisi.trim() } : {}),
              ...(courierForm.keterangan.trim() ? { keterangan: courierForm.keterangan.trim() } : {}),
            }),
          }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.status) {
          throw new Error(payload.message || 'Gagal memperbarui order (HTTP ' + response.status + ').');
        }
        const nextOrders = await loadWarehouseOrders(user.token);
        setOrders(nextOrders);
        persistWarehouseCache(nextOrders);
        window.dispatchEvent(new CustomEvent('kiky-warehouse-updated', { detail: { source: 'gudang' } }));
        setSelectedOrder(null);
        showToast('success', payload.message || 'Order ' + order.id + ' berhasil diperbarui.');
      } catch (error) {
        showToast('error', error.message || 'Perubahan status Gudang gagal disimpan.');
      } finally {
        setProcessingOrderId(null);
      }
      return;
    }

    const targetOrder = orders.find((ord) => ord.id === orderId);
    const targetMeta = targetOrder ? getActionMeta(targetOrder.stage) : null;
    if (!targetMeta?.nextStage) return;

    const updatedOrders = orders.map((ord) => {
      if (ord.id !== orderId) return ord;
      const meta = getActionMeta(ord.stage);
      if (!meta.nextStage) return ord;

      if (meta.nextStage === 'Disiapkan') {
        return {
          ...ord,
          stage: 'Disiapkan',
          status: 'Disiapkan',
          statusSub: 'Picking berlangsung',
          progressTitle: ord.noSuratJalan ? `Surat jalan ${ord.noSuratJalan}` : `0 / ${ord.box} box siap`,
          progressSub: ord.isiSuratJalan || 'Sedang disiapkan oleh tim gudang',
          scheduleType: ord.scheduleType === 'overdue' ? 'warning' : ord.scheduleType,
          actionLabel: 'Siap kirim',
        };
      }
      if (meta.nextStage === 'Siap kirim') {
        return {
          ...ord,
          stage: 'Siap kirim',
          status: 'Siap kirim',
          statusSub: 'Dikemas & diperiksa',
          progressTitle: ord.noSuratJalan ? `Surat jalan ${ord.noSuratJalan}` : `${ord.box} / ${ord.box} box siap`,
          progressSub: ord.isiSuratJalan || 'Siap dikirim dari gudang',
          actionLabel: 'Dikirim',
        };
      }
      if (meta.nextStage === 'Dikirim') {
        return {
          ...ord,
          stage: 'Dikirim',
          status: 'Dikirim',
          statusSub: 'Dalam perjalanan',
          progressTitle: ord.noSuratJalan ? `Surat jalan ${ord.noSuratJalan}` : `${ord.box} box dikirim · Baru saja`,
          progressSub: ord.isiSuratJalan || `SJ-${ord.id.replace('SO-', '')} · Armada Cabang Bandung`,
          scheduleType: 'today',
          actionLabel: 'Selesai',
        };
      }
      if (meta.nextStage === 'Selesai') {
        return {
          ...ord,
          stage: 'Selesai',
          status: 'Selesai',
          statusSub: 'Pengiriman selesai',
          progressTitle: ord.noSuratJalan ? `Surat jalan ${ord.noSuratJalan}` : `${ord.box} box selesai dikirim`,
          progressSub: ord.isiSuratJalan || 'Order telah selesai',
          scheduleType: 'normal',
          actionLabel: 'Detail',
        };
      }
      return ord;
    });
    setOrders(updatedOrders);

    if (isSyncedFromLocalSales) {
      try {
        const raw = localStorage.getItem('kiky_excel_penjualan');
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
          const syncedBack = parsed.map((item) => {
            const key = item.invoice || item.id;
            if (key !== orderId) return item;
            const nextStatus = mapWarehouseStageToSalesStatus(
              targetMeta.nextStage === 'Dikirim' ? 'Sedang Dikirim' : targetMeta.nextStage,
              item.paymentStatus
            );
            return {
              ...item,
              warehouseStage: targetMeta.nextStage,
              status: targetMeta.nextStage === 'Disiapkan' || targetMeta.nextStage === 'Siap kirim'
                ? 'Pending'
                : nextStatus,
            };
          });
          localStorage.setItem('kiky_excel_penjualan', JSON.stringify(syncedBack));
          window.dispatchEvent(new CustomEvent('kiky-excel-imported', { detail: syncedBack }));
        }
      } catch (err) {
        console.error('Gagal menyinkronkan status ke Penjualan:', err);
      }
    }

    showToast('success', `Status order ${orderId} diperbarui.`);
    setSelectedOrder(null);
  };

  const handleLocalStatusSelect = (orderId, nextPenjualanStatus) => {
    if (!canManageWarehouse || usesApi) return;

    const statusMap = {
      Pending: { stage: 'Disiapkan', status: 'Disiapkan', statusSub: 'Menunggu diproses gudang', scheduleType: 'normal' },
      Terkirim: { stage: 'Dikirim', status: 'Terkirim', statusSub: 'Dalam pengiriman', scheduleType: 'today' },
      Selesai: { stage: 'Selesai', status: 'Selesai', statusSub: 'Pengiriman selesai', scheduleType: 'normal' },
      Retur: { stage: 'Retur', status: 'Retur', statusSub: 'Menunggu pemeriksaan', scheduleType: 'overdue' },
      Batal: { stage: 'Batal', status: 'Batal', statusSub: 'Order dibatalkan', scheduleType: 'normal' },
    };
    const nextMeta = statusMap[nextPenjualanStatus] || statusMap.Pending;
    const nextAction = getActionMeta(nextMeta.stage);

    const updatedOrders = orders.map((ord) => (
      ord.id === orderId
        ? {
            ...ord,
            stage: nextMeta.stage,
            status: nextMeta.status,
            statusSub: nextMeta.statusSub,
            scheduleType: nextMeta.scheduleType,
            actionLabel: nextAction.nextStage || 'Detail',
          }
        : ord
    ));
    setOrders(updatedOrders);

    if (isSyncedFromLocalSales) {
      try {
        const raw = localStorage.getItem('kiky_excel_penjualan');
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
          const syncedBack = parsed.map((item) => {
            const key = item.invoice || item.id;
            if (key !== orderId) return item;
            return {
              ...item,
              warehouseStage: nextMeta.stage,
              status: nextPenjualanStatus,
            };
          });
          localStorage.setItem('kiky_excel_penjualan', JSON.stringify(syncedBack));
          window.dispatchEvent(new CustomEvent('kiky-excel-imported', { detail: syncedBack }));
        }
      } catch (err) {
        console.error('Gagal menyinkronkan status ke Penjualan:', err);
      }
    }

    showToast('success', `Status order ${orderId} diubah ke ${nextPenjualanStatus}.`);
    setSelectedOrder(null);
  };

  useEffect(() => {
    if (!usesApi) {
      const syncFromLocalSales = () => {
        const result = readLocalSalesOrdersForWarehouse();
        setOrders(result.orders);
        setIsSyncedFromLocalSales(result.hasSyncedData);
      };
      syncFromLocalSales();
      window.addEventListener('kiky-excel-imported', syncFromLocalSales);
      window.addEventListener('kiky-sales-orders-updated', syncFromLocalSales);
      window.addEventListener('storage', syncFromLocalSales);
      return () => {
        window.removeEventListener('kiky-excel-imported', syncFromLocalSales);
        window.removeEventListener('kiky-sales-orders-updated', syncFromLocalSales);
        window.removeEventListener('storage', syncFromLocalSales);
      };
    }

    let controller;
    let isCurrent = true;
    const loadData = (event) => {
      if (event?.detail?.source === 'gudang') return;
      controller?.abort();
      controller = new AbortController();
      const showInitialLoading = !hasOrdersRef.current;
      setWarehouseLoading(showInitialLoading);
      setWarehouseSyncing(true);
      setWarehouseError('');
      const loader = usesWarehouseApi ? loadWarehouseOrders : loadSalesOrdersReadOnly;
      const onProgress = showInitialLoading
        ? (partialOrders) => {
            if (isCurrent && !controller.signal.aborted && partialOrders.length > 0) {
              setOrders(partialOrders);
              setWarehouseLoading(false);
            }
          }
        : undefined;
      loader(user.token, controller.signal, onProgress)
        .then((loadedOrders) => {
          if (isCurrent && !controller.signal.aborted) {
            setOrders(loadedOrders);
            persistWarehouseCache(loadedOrders);
          }
        })
        .catch((error) => {
          if (error.name !== 'AbortError' && isCurrent) {
            setWarehouseError(error.message || 'Data Gudang gagal dimuat dari database.');
          }
        })
        .finally(() => {
          if (isCurrent && !controller.signal.aborted) {
            setWarehouseLoading(false);
            setWarehouseSyncing(false);
          }
        });
    };

    loadData();
    window.addEventListener('kiky-sales-orders-updated', loadData);
    window.addEventListener('kiky-warehouse-updated', loadData);
    return () => {
      isCurrent = false;
      controller?.abort();
      window.removeEventListener('kiky-sales-orders-updated', loadData);
      window.removeEventListener('kiky-warehouse-updated', loadData);
    };
  }, [usesApi, usesWarehouseApi, user.token, persistWarehouseCache]);

  const handleExportRekap = () => {
    if (!canManageWarehouse) {
      showToast('error', 'Mode lihat saja. Akun Penjualan tidak dapat mengekspor data gudang.');
      return;
    }
    try {
      if (viewMode === 'antrean') {
        const exportRows = filteredOrders.map((o) => ({
          'No. SO': o.id,
          Pelanggan: o.customer,
          Kota: o.city || '-',
          Salesperson: o.salesperson,
          'Petugas Gudang': o.petugas || '-',
          'Jumlah Box': o.box,
          Pack: o.pack || 0,
          'Quantity (PCS)': o.quantity || 0,
          'Status Gudang': o.status,
          'No. Surat Jalan': o.noSuratJalan || '-',
          'Isi Surat Jalan': o.isiSuratJalan || '-',
          Progres: o.progressTitle,
          Jadwal: o.scheduleBadge
        }));
        exportToExcel(exportRows, 'Rekap_Antrean_Gudang_KIKY.xlsx', 'Antrean Gudang');
        showToast('success', `Rekap ${exportRows.length} antrean order berhasil diekspor.`);
      } else {
        const exportRows = filteredBarang.map((b) => ({
          No: b.no,
          'Kode Barang': b.kode,
          'Nama Barang': b.nama,
          'Kode Induk': b.kode_induk || '-'
        }));
        exportToExcel(exportRows, 'Master_Barang_Gudang_KIKY.xlsx', 'Master Barang');
        showToast('success', `${exportRows.length} data master barang berhasil diekspor.`);
      }
    } catch (err) {
      showToast('error', err.message || 'Gagal mengekspor data.');
    }
  };

  const stats = useMemo(() => {
    const activeOrders = orders.filter((o) => o.stage !== 'Batal');
    const batalCount = orders.filter((o) => o.stage === 'Batal').length;
    const totalOrders = orders.length;
    const totalBox = roundVolume(activeOrders.reduce((acc, o) => acc + (Number(o.box) || 0), 0));
    const totalPack = roundVolume(activeOrders.reduce((acc, o) => acc + (Number(o.pack) || 0), 0));
    const totalQty = Math.round(activeOrders.reduce((acc, o) => acc + (Number(o.quantity) || 0), 0));
    const returBox = roundVolume(
      activeOrders.filter((o) => o.stage === 'Retur').reduce((acc, o) => acc + (Number(o.box) || 0), 0)
    );
    const regularBox = roundVolume(Math.max(0, totalBox - returBox));

    const queueStages = ['Penerimaan', 'Disiapkan', 'Siap kirim'];
    const queueOrders = activeOrders.filter((o) => queueStages.includes(o.stage));
    const queueBox = roundVolume(queueOrders.reduce((acc, o) => acc + (Number(o.box) || 0), 0));

    const shippingOrders = activeOrders.filter((o) => o.stage === 'Dikirim');
    const shippingBox = roundVolume(shippingOrders.reduce((acc, o) => acc + (Number(o.box) || 0), 0));

    return {
      totalOrders,
      activeCount: activeOrders.length,
      batalCount,
      totalBox,
      totalPack,
      totalQty,
      returBox,
      regularBox,
      queueCount: queueOrders.length,
      queueBox,
      shippingCount: shippingOrders.length,
      shippingBox,
      stageCounts: {
        Semua: totalOrders,
        Penerimaan: orders.filter((o) => o.stage === 'Penerimaan').length,
        Disiapkan: orders.filter((o) => o.stage === 'Disiapkan').length,
        'Siap kirim': orders.filter((o) => o.stage === 'Siap kirim').length,
        Dikirim: orders.filter((o) => o.stage === 'Dikirim').length,
        Selesai: orders.filter((o) => o.stage === 'Selesai').length,
        Retur: orders.filter((o) => o.stage === 'Retur').length,
        Batal: batalCount
      }
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const list = orders.filter((item) => {
      const matchesTab = activeTab === 'Semua' || item.stage === activeTab;
      const matchesStatusFilter = matchesWarehouseStage(item, statusFilter);
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        viewMode === 'barang' ||
        item.id.toLowerCase().includes(q) ||
        item.customer.toLowerCase().includes(q) ||
        (item.city || '').toLowerCase().includes(q) ||
        item.salesperson.toLowerCase().includes(q) ||
        (item.petugas || '').toLowerCase().includes(q) ||
        (item.itemNo || '').toLowerCase().includes(q) ||
        (item.itemDesc || '').toLowerCase().includes(q) ||
        (item.noSuratJalan || '').toLowerCase().includes(q) ||
        (item.isiSuratJalan || '').toLowerCase().includes(q) ||
        item.status.toLowerCase().includes(q);
      return matchesTab && matchesStatusFilter && matchesSearch;
    });

    return [...list].sort((a, b) =>
      sortAsc ? a.id.localeCompare(b.id) : b.id.localeCompare(a.id)
    );
  }, [orders, activeTab, statusFilter, searchQuery, viewMode, sortAsc]);

  const filteredBarang = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const list = !q
      ? dataBarang
      : dataBarang.filter((item) => {
        return (
          item.no.toString().includes(q) ||
          item.kode.toLowerCase().includes(q) ||
          item.nama.toLowerCase().includes(q) ||
          (item.kode_induk && item.kode_induk.toLowerCase().includes(q))
        );
      });

    return [...list].sort((a, b) => (sortAsc ? a.no - b.no : b.no - a.no));
  }, [searchQuery, dataBarang, sortAsc]);

  const activeTotalItems = viewMode === 'antrean' ? filteredOrders.length : filteredBarang.length;
  const totalPages = Math.max(1, Math.ceil(activeTotalItems / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startItemIndex = activeTotalItems === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1;
  const endItemIndex = Math.min(safeCurrentPage * pageSize, activeTotalItems);

  const paginatedOrders = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, safeCurrentPage, pageSize]);

  const paginatedBarang = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredBarang.slice(start, start + pageSize);
  }, [filteredBarang, safeCurrentPage, pageSize]);

  const modalFilteredBarang = useMemo(() => {
    const q = modalSearch.toLowerCase().trim();
    if (!q) return dataBarang;
    return dataBarang.filter((item) => {
      return (
        item.no.toString().includes(q) ||
        item.kode.toLowerCase().includes(q) ||
        item.nama.toLowerCase().includes(q) ||
        (item.kode_induk && item.kode_induk.toLowerCase().includes(q))
      );
    });
  }, [modalSearch, dataBarang]);

  return (
    <div className="min-h-screen bg-[#f3f5f9] dark:bg-[#081524] text-slate-800 dark:text-slate-100 font-sans transition-colors duration-200">
      {/* Top Bar */}
      <header className="bg-white dark:bg-[#0b1b2d] border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 h-14 flex items-center justify-between sticky top-0 z-10">
        <div className="flex items-center gap-2.5 text-sm">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer transition"
            title="Kembali ke Dashboard"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onBack}
            className="text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white transition cursor-pointer"
          >
            Operasional
          </button>
          <ChevronRight className="w-4 h-4 text-slate-400" />
          <span className="font-semibold text-slate-900 dark:text-white">Gudang</span>
        </div>

        <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
          {todayLabel}
        </span>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Operasional Gudang
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {canManageWarehouse ? 'Kelola antrean order gudang dan master data stok barang cabang Bandung.' : 'Mode lihat saja. Akun Penjualan tidak dapat mengubah proses atau data gudang.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={handleFileUpload}
            />
            {canManageWarehouse && (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current && fileInputRef.current.click()}
                  disabled={isImporting}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700 transition cursor-pointer disabled:opacity-60"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>{isImporting ? 'Mengimpor...' : 'Import Excel'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportRekap}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Ekspor Rekap</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowPickingModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1b2b44] dark:bg-sky-600 text-white rounded-lg text-xs font-semibold hover:bg-[#142038] dark:hover:bg-sky-500 transition cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak Picking List</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Toast Notification */}
        {importNotification && (
          <div
            className={`mb-4 px-4 py-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${importNotification.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : importNotification.type === 'info'
                ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-300'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
              }`}
          >
            <span>{importNotification.message}</span>
            <button
              type="button"
              onClick={() => setImportNotification(null)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {(usesApi || isSyncedFromLocalSales) && (
          <p role={warehouseError ? 'alert' : 'status'} className={'mb-4 rounded-lg border px-4 py-3 text-xs ' + (warehouseError ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#0b1b2d] dark:text-slate-300')}>
            {warehouseError || (warehouseLoading
              ? 'Memuat data Penjualan & antrean Gudang dari database…'
              : usesWarehouseApi
                ? 'Data tersinkron dari database Penjualan (' + orders.length + ' order' + (warehouseSyncing ? ' · menyegarkan…' : '') + ').'
                : usesSalesReadApi
                  ? 'Data Penjualan tersinkron dari database (' + orders.length + ' order · mode lihat saja' + (warehouseSyncing ? ' · menyegarkan…' : '') + ').'
                  : 'Data tersinkron dengan halaman Penjualan (' + orders.length + ' order).')}
          </p>
        )}

        {/* 4 Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
          <div className="bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Sales Order</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
              {stats.activeCount.toLocaleString('id-ID')} <span className="text-xs font-normal text-slate-400">order</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              {stats.batalCount > 0 ? `${stats.batalCount.toLocaleString('id-ID')} order dibatalkan` : 'Order aktif dari penjualan'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Order Selesai &amp; Retur</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
              {(stats.stageCounts.Selesai ?? 0).toLocaleString('id-ID')}{' '}
              <span className="text-xs font-normal text-slate-400">order</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              {(stats.stageCounts.Retur ?? 0).toLocaleString('id-ID')} retur · {stats.batalCount.toLocaleString('id-ID')} batal
            </p>
          </div>

          <div className="bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Antrean Gudang</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
              {stats.queueCount.toLocaleString('id-ID')} <span className="text-xs font-normal text-slate-400">order</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1">{formatVolumeNumber(stats.queueBox)} box dalam proses</p>
          </div>

          <div className="bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Dalam Pengiriman</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
              {stats.shippingCount.toLocaleString('id-ID')} <span className="text-xs font-normal text-slate-400">order</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1">{formatVolumeNumber(stats.shippingBox)} box dalam perjalanan</p>
          </div>
        </div>

        {/* Main Table Card */}
        <div className="bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {/* Top Tabs: Antrean Order vs Master Barang */}
          <div className="px-4 sm:px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => {
                  setViewMode('antrean');
                  setSearchQuery('');
                  setCurrentPage(1);
                }}
                className={`pb-3 text-xs sm:text-sm font-semibold border-b-2 transition cursor-pointer ${viewMode === 'antrean'
                  ? 'border-[#1b2b44] dark:border-sky-400 text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
              >
                Antrean Order ({stats.totalOrders})
              </button>

              <button
                type="button"
                onClick={() => {
                  setViewMode('barang');
                  setSearchQuery('');
                  setCurrentPage(1);
                }}
                className={`pb-3 text-xs sm:text-sm font-semibold border-b-2 transition cursor-pointer ${viewMode === 'barang'
                  ? 'border-[#1b2b44] dark:border-sky-400 text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
              >
                Master Barang ({dataBarang.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSortAsc((prev) => !prev)}
              className="mb-2 inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 font-medium hover:text-slate-900 dark:hover:text-white bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 rounded-md cursor-pointer transition"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>{sortAsc ? 'Urut: Naik' : 'Urut: Turun'}</span>
            </button>
          </div>

          {/* Search & Stage Filter Toolbar */}
          <div className="p-4 sm:px-5 border-b border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder={
                    viewMode === 'antrean'
                      ? 'Cari no. SO, toko, atau sales...'
                      : 'Cari kode atau nama barang...'
                  }
                  className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 rounded-md focus:outline-none focus:border-[#1b2b44] dark:focus:border-sky-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setCurrentPage(1);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {viewMode === 'antrean' && (
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  aria-label="Filter status gudang"
                  className="px-3 py-2 text-xs bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-md focus:outline-none focus:border-[#1b2b44] dark:focus:border-sky-500 cursor-pointer"
                >
                  <option value="Semua">Semua status</option>
                  {PENJUALAN_STATUSES.map((statusOption) => (
                    <option key={statusOption} value={statusOption}>
                      {statusOption}
                    </option>
                  ))}
                </select>
              )}

              {viewMode === 'barang' && (
                <div className="flex items-center gap-2">
                  {canManageWarehouse && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current && fileInputRef.current.click()}
                      disabled={isImporting}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-md text-xs font-semibold hover:bg-emerald-100 cursor-pointer disabled:opacity-60"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isImporting ? 'Mengimpor...' : 'Upload Excel'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowBarangModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Boxes className="w-3.5 h-3.5" />
                    <span>Katalog Cepat</span>
                  </button>

                </div>
              )}
            </div>

            {viewMode === 'antrean' && (
              <div className="flex items-center gap-1.5 overflow-x-auto text-xs">
                {['Semua', 'Penerimaan', 'Disiapkan', 'Siap kirim', 'Dikirim', 'Selesai', 'Retur', 'Batal'].map((tab) => {
                  const isActive = activeTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => {
                        setActiveTab(tab);
                        setCurrentPage(1);
                      }}
                      className={`px-3 py-1.5 rounded-md font-medium transition cursor-pointer whitespace-nowrap ${isActive
                        ? 'bg-[#1b2b44] dark:bg-sky-600 text-white'
                        : 'bg-slate-100 dark:bg-[#081524] text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                        }`}
                    >
                      {tab} ({stats.stageCounts[tab] ?? 0})
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* TABEL 1: ANTREAN ORDER */}
          {viewMode === 'antrean' && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-[#081524] border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 sm:px-5">No. SO &amp; Pelanggan</th>
                    <th className="py-3 px-4">Volume</th>
                    <th className="py-3 px-4">Status Pengiriman</th>
                    <th className="py-3 px-4">Progres &amp; Jadwal</th>
                    <th className="py-3 px-4 sm:pr-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filteredOrders.length > 0 ? (
                    paginatedOrders.map((ord, idx) => {
                      const actionMeta = getActionMeta(ord.stage, ord.backendStatus);
                      const ActionIcon = actionMeta.icon;

                      const badgeStyles = {
                        'Siap kirim': 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
                        Selesai: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
                        'Terkirim (Lunas)': 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
                        'Terkirim (Belum Lunas)': 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
                        Disiapkan: 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
                        'Menunggu picking': 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
                        'Picking berlangsung': 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
                        'Packing berlangsung': 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
                        Retur: 'bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800',
                        Batal: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
                        Dikirim: 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
                        Terkirim: 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
                        'Dalam pengiriman': 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
                        'Menunggu diterima': 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      };

                      return (
                        <tr
                          key={`${ord.id}-${ord.backendId || ord.backendSalesOrderId || idx}`}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition"
                        >
                          <td className="py-3.5 px-4 sm:px-5">
                            <div className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {ord.id}
                            </div>
                            <div className="font-semibold text-slate-900 dark:text-white text-sm mt-0.5">
                              {ord.customer}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Sales: {ord.salesperson}
                              {ord.city && ord.city !== '-' ? ` · ${ord.city}` : ''}
                              {ord.petugas && ord.petugas !== '-' && ord.petugas !== ord.salesperson
                                ? ` · Gudang: ${ord.petugas}`
                                : ''}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap font-semibold text-slate-900 dark:text-white">
                            {(() => {
                              const primaryVolume = formatPrimaryVolume(ord);
                              return (
                                <>
                                  <div>
                                    {primaryVolume.value}{' '}
                                    <span className="font-normal text-slate-400">{primaryVolume.unit}</span>
                                  </div>
                                  {(ord.quantity > 0 || ord.pack > 0) && (
                                    <div className="text-[11px] font-normal text-slate-400 mt-0.5">
                                      {ord.pack > 0 && primaryVolume.unit !== 'pack'
                                        ? `${formatVolumeNumber(ord.pack)} pack`
                                        : ''}
                                      {ord.pack > 0 &&
                                        primaryVolume.unit !== 'pack' &&
                                        ord.quantity > 0 &&
                                        primaryVolume.unit !== 'pcs'
                                        ? ' · '
                                        : ''}
                                      {ord.quantity > 0 && primaryVolume.unit !== 'pcs'
                                        ? `${formatVolumeNumber(ord.quantity, 0)} pcs`
                                        : ''}
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </td>

                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-md text-[11px] font-semibold border ${badgeStyles[ord.status] || 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                            >
                              {ord.status}
                            </span>
                            <div className="text-[11px] text-slate-400 mt-1">{ord.statusSub}</div>
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="font-medium text-slate-800 dark:text-slate-200">
                              {ord.progressTitle}
                            </div>
                            {ord.itemDesc && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-[240px]">
                                {ord.itemDesc}
                              </div>
                            )}
                            <div
                              className={`text-[11px] mt-0.5 ${ord.scheduleType === 'overdue'
                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                : ord.scheduleType === 'warning'
                                  ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                  : 'text-slate-400'
                                }`}
                            >
                              {ord.scheduleBadge}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 sm:pr-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedOrder(ord)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${canManageWarehouse && actionMeta.style === 'primary'
                                  ? 'bg-[#1b2b44] dark:bg-sky-600 text-white hover:bg-[#142038] dark:hover:bg-sky-500'
                                  : 'bg-white dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                  }`}
                              >
                                <ActionIcon className="w-3.5 h-3.5" />
                                <span>{canManageWarehouse ? ord.actionLabel : 'Detail'}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-slate-400">
                        Belum ada order di antrean. Status pengiriman akan tampil setelah order masuk.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TABEL 2: MASTER BARANG */}
          {viewMode === 'barang' && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-[#081524] border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 w-16 text-center">No.</th>
                    <th className="py-3 px-4 w-44">Kode Barang</th>
                    <th className="py-3 px-4">Nama Barang</th>
                    <th className="py-3 px-4 w-40">Kode Induk</th>
                    <th className="py-3 px-4 sm:pr-5 text-right w-32">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {barangLoading ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-slate-400">
                        Memuat master barang dari database...
                      </td>
                    </tr>
                  ) : paginatedBarang.length > 0 ? (
                    paginatedBarang.map((brg) => (
                      <tr
                        key={brg.no}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition"
                      >
                        <td className="py-3.5 px-4 text-center font-medium text-slate-500 dark:text-slate-400">
                          {brg.no}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap font-mono font-semibold text-slate-900 dark:text-sky-300">
                          {brg.kode}
                        </td>

                        <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                          {brg.nama}
                        </td>

                        <td className="py-3.5 px-4 font-mono text-slate-500 dark:text-slate-400">
                          {brg.kode_induk || '-'}
                          {brg.lokasi_rak ? ` · Rak ${brg.lokasi_rak}` : ''}
                        </td>

                        <td className="py-3.5 px-4 sm:pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canEditMasterBarang && brg.id && (
                              <button
                                type="button"
                                onClick={() => handleOpenEditBarang(brg)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition cursor-pointer"
                              >
                                Atur
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleCopy(brg.kode)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition cursor-pointer"
                            >
                              {copiedCode === brg.kode ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                  <span className="text-emerald-600 dark:text-emerald-400">Disalin</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                                  <span>Salin</span>
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-slate-400">
                        Tidak ada barang yang cocok dengan pencarian "{searchQuery}".
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          <div className="px-3.5 sm:px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-[#0b1b2d] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 text-slate-600 dark:text-slate-300">
              <span>
                {activeTotalItems === 0 ? (
                  <>Menampilkan 0 dari 0 {viewMode === 'antrean' ? 'order' : 'barang'}</>
                ) : (
                  <>
                    Menampilkan {startItemIndex}-{endItemIndex} dari {activeTotalItems}{' '}
                    {viewMode === 'antrean' ? 'order' : 'barang'}
                  </>
                )}
              </span>

              <select
                aria-label="Jumlah data per halaman"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="min-h-[40px] px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 bg-white dark:bg-[#081524] hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b2b44] dark:focus-visible:outline-sky-400"
              >
                <option value={5}>5 / hal</option>
                <option value={10}>10 / hal</option>
                <option value={25}>25 / hal</option>
                <option value={50}>50 / hal</option>
                <option value={100}>100 / hal</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Halaman sebelumnya"
                onClick={() => setCurrentPage((p) => Math.max(Math.min(p, totalPages) - 1, 1))}
                disabled={safeCurrentPage <= 1}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b2b44] dark:focus-visible:outline-sky-400"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              <span className="px-2.5 py-1 font-semibold text-slate-800 dark:text-slate-100 text-xs">
                {safeCurrentPage} / {totalPages}
              </span>

              <button
                type="button"
                aria-label="Halaman berikutnya"
                onClick={() => setCurrentPage((p) => Math.min(Math.min(p, totalPages) + 1, totalPages))}
                disabled={safeCurrentPage >= totalPages}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b2b44] dark:focus-visible:outline-sky-400"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Bottom Info Footer */}
          <div className="px-4 sm:px-5 py-3 bg-slate-50/70 dark:bg-[#081524]/60 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
            <span>Total {activeTotalItems} baris data berhasil dimuat</span>
            <span>Format Excel yang didukung: .xlsx, .xls, .csv</span>
          </div>
        </div>
      </main>

      {/* MODAL DETAIL & TINDAKAN ORDER */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-lg bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden"
          >
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <span className="font-mono text-xs font-semibold text-sky-600 dark:text-sky-400">
                  {selectedOrder.id}
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                  {selectedOrder.customer}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3 text-xs max-h-[60vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-3 rounded-md bg-slate-50 dark:bg-[#081524] p-3.5 border border-slate-100 dark:border-slate-800">
                <div>
                  <p className="text-slate-400">Salesperson</p>
                  <p className="font-semibold text-slate-800 dark:text-slate-100 mt-0.5">{selectedOrder.salesperson}</p>
                </div>
                <div>
                  <p className="text-slate-400">Volume</p>
                  <p className="font-semibold text-slate-800 dark:text-slate-100 mt-0.5">
                    {formatVolumeNumber(selectedOrder.box)} box
                    {selectedOrder.pack > 0 ? ` · ${formatVolumeNumber(selectedOrder.pack)} pack` : ''}
                    {selectedOrder.quantity > 0 ? ` · ${formatVolumeNumber(selectedOrder.quantity, 0)} pcs` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Status</p>
                  <p className="font-semibold text-slate-800 dark:text-slate-100 mt-0.5">{selectedOrder.status}</p>
                </div>
                <div>
                  <p className="text-slate-400">Jadwal</p>
                  <p className="font-semibold text-slate-800 dark:text-slate-100 mt-0.5">{selectedOrder.scheduleBadge}</p>
                </div>
                {selectedOrder.city && selectedOrder.city !== '-' && (
                  <div>
                    <p className="text-slate-400">Kota</p>
                    <p className="font-semibold text-slate-800 dark:text-slate-100 mt-0.5">{selectedOrder.city}</p>
                  </div>
                )}
                {selectedOrder.petugas && selectedOrder.petugas !== '-' && (
                  <div>
                    <p className="text-slate-400">Petugas Gudang</p>
                    <p className="font-semibold text-slate-800 dark:text-slate-100 mt-0.5">{selectedOrder.petugas}</p>
                  </div>
                )}
              </div>

              {(selectedOrder.noSuratJalan || selectedOrder.isiSuratJalan) && (
                <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3.5">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase">Surat Jalan</p>
                  {selectedOrder.noSuratJalan && (
                    <p className="font-mono font-semibold text-slate-800 dark:text-slate-100 mt-1">
                      {selectedOrder.noSuratJalan}
                    </p>
                  )}
                  {selectedOrder.isiSuratJalan && (
                    <p className="text-slate-600 dark:text-slate-300 mt-1 whitespace-pre-line break-words">
                      {selectedOrder.isiSuratJalan}
                    </p>
                  )}
                </div>
              )}

              {(pickingListLoading || (Array.isArray(pickingListDetail?.items) ? pickingListDetail.items : selectedOrder.items)?.length > 0) && (
                <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3.5">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <p className="text-[11px] font-semibold text-slate-400 uppercase">
                      {usesWarehouseApi ? 'Picking List' : 'Daftar Barang'} ({(pickingListDetail?.items || selectedOrder.items || []).length} item)
                    </p>
                    {pickingListLoading && (
                      <span className="text-[10px] text-slate-400">Memuat stok rak...</span>
                    )}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(pickingListDetail?.items || selectedOrder.items || []).map((item, idx) => (
                      <div key={`${item.kode_barang}-${idx}`} className="py-1.5 flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-800 dark:text-slate-100">{item.nama_barang}</p>
                          <p className="text-[11px] text-slate-400 font-mono">
                            {item.kode_barang}
                            {item.lokasi_rak && item.lokasi_rak !== '-' ? ` · Rak ${item.lokasi_rak}` : ''}
                            {item.gudang && item.gudang !== '-' ? ` · ${item.gudang}` : ''}
                          </p>
                          {item.stok_tersedia && (
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                              Stok: {formatVolumeNumber(item.stok_tersedia.carton)} box · {formatVolumeNumber(item.stok_tersedia.pack)} pack · {formatVolumeNumber(item.stok_tersedia.quantity, 0)} pcs
                            </p>
                          )}
                        </div>
                        <div className="text-right whitespace-nowrap">
                          <span className="text-[11px] text-slate-600 dark:text-slate-300">
                            {item.carton > 0
                              ? `${formatVolumeNumber(item.carton)} box`
                              : `${formatVolumeNumber(item.qty_diminta ?? item.quantity, 0)} ${item.satuan || 'pcs'}`}
                          </span>
                          {item.status_stok && (
                            <div className={`text-[10px] font-semibold ${item.status_stok === 'Cukup' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                              {item.status_stok}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {usesWarehouseApi && canManageWarehouse && selectedOrder.backendStatus === 'Siap_Kirim' && (
                <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase">Info Pengiriman (Opsional)</p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={courierForm.nama_kurir}
                      onChange={(e) => setCourierForm((prev) => ({ ...prev, nama_kurir: e.target.value }))}
                      placeholder="Nama kurir / sopir"
                      className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={courierForm.no_polisi}
                      onChange={(e) => setCourierForm((prev) => ({ ...prev, no_polisi: e.target.value }))}
                      placeholder="No. Polisi armada"
                      className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <input
                    type="text"
                    value={courierForm.keterangan}
                    onChange={(e) => setCourierForm((prev) => ({ ...prev, keterangan: e.target.value }))}
                    placeholder="Catatan gudang (opsional)"
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                  />
                </div>
              )}

              <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="font-semibold text-slate-800 dark:text-slate-200">{selectedOrder.progressTitle}</p>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">{selectedOrder.progressSub}</p>
              </div>

              {canManageWarehouse && !usesApi && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Status Gudang
                  </label>
                  <select
                    value={
                      selectedOrder.stage === 'Dikirim'
                        ? 'Terkirim'
                        : ['Selesai', 'Retur', 'Batal'].includes(selectedOrder.stage)
                          ? selectedOrder.stage
                          : 'Pending'
                    }
                    onChange={(e) => handleLocalStatusSelect(selectedOrder.id, e.target.value)}
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                  >
                    {PENJUALAN_STATUSES.map((statusOption) => (
                      <option key={statusOption} value={statusOption}>
                        {statusOption}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-50 dark:bg-[#081524] border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2 flex-wrap">
              {usesWarehouseApi && selectedOrder.backendId && ['Siap_Kirim', 'Diperjalanan', 'Selesai'].includes(selectedOrder.backendStatus) && (
                <button
                  type="button"
                  onClick={() => handleOpenSuratJalan(selectedOrder)}
                  disabled={suratJalanLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{suratJalanLoading ? 'Memuat...' : 'Surat Jalan'}</span>
                </button>
              )}
              {canManageWarehouse && !['Batal', 'Retur'].includes(selectedOrder.stage) && selectedOrder.backendStatus !== 'Cancelled' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedOrder;
                    setSelectedOrder(null);
                    setReturnTargetOrder(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/40 text-xs font-semibold text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900/40 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Catat Retur</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="px-4 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Tutup
              </button>
              {canManageWarehouse && getActionMeta(selectedOrder.stage, selectedOrder.backendStatus).nextStage && (
                <button
                  type="button"
                  onClick={() => handleAdvanceOrder(selectedOrder.id)}
                  disabled={processingOrderId === selectedOrder.id}
                  className="px-4 py-2 rounded-md bg-[#1b2b44] dark:bg-sky-600 text-white text-xs font-semibold hover:bg-[#142038] dark:hover:bg-sky-500 cursor-pointer"
                >
                  {processingOrderId === selectedOrder.id ? 'Menyimpan...' : getActionMeta(selectedOrder.stage, selectedOrder.backendStatus).nextStage}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL PICKING LIST */}
      {showPickingModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowPickingModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-lg bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden"
          >
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Picking List Gudang</h3>
                <p className="text-xs text-slate-400 mt-0.5">{todayLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowPickingModal(false)}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 max-h-[55vh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {orders.filter((o) => o.stage !== 'Batal').length > 0 ? (
                orders.filter((o) => o.stage !== 'Batal').map((o, idx) => (
                  <div key={`${o.id}-pick-${idx}`} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{o.id}</span>
                      <span className="text-slate-600 dark:text-slate-300 ml-2">{o.customer}</span>
                      <p className="text-[11px] text-slate-400">
                        {o.status} · {o.progressTitle}
                        {o.itemDesc ? ` · ${o.itemDesc}` : ''}
                      </p>
                    </div>
                    {(() => {
                      const primaryVolume = formatPrimaryVolume(o);
                      return (
                        <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {primaryVolume.value} {primaryVolume.unit}
                        </span>
                      );
                    })()}
                  </div>
                ))
              ) : (
                <p className="py-6 text-center text-slate-400">Tidak ada order aktif untuk picking list.</p>
              )}
            </div>
            <div className="p-4 bg-slate-50 dark:bg-[#081524] border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPickingModal(false)}
                className="px-4 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPickingModal(false);
                  window.print();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1b2b44] dark:bg-sky-600 text-white text-xs font-semibold hover:bg-[#142038] dark:hover:bg-sky-500 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DATA MASTER BARANG */}
      {showBarangModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="relative w-full max-w-3xl flex flex-col rounded-lg bg-white dark:bg-[#0b1b2d] shadow-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Katalog Master Barang KIKY
                </h3>
                <p className="text-xs text-slate-400">
                  {dataBarang.length} data barang cabang Bandung
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowBarangModal(false)}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-[#081524] border-b border-slate-100 dark:border-slate-800">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={modalSearch}
                  onChange={(e) => setModalSearch(e.target.value)}
                  placeholder="Ketik kode atau nama barang..."
                  autoComplete="off"
                  className="w-full pl-9 pr-4 py-2 text-xs bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-md focus:outline-none focus:border-[#1b2b44] dark:focus:border-sky-500"
                />
              </div>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-4">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100/70 dark:bg-[#081524] text-[11px] font-semibold text-slate-500 dark:text-slate-400 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3 w-14 text-center">No.</th>
                    <th className="py-2.5 px-3 w-40">Kode Barang</th>
                    <th className="py-2.5 px-3">Nama Barang</th>
                    <th className="py-2.5 px-3 w-36">Kode Induk</th>
                    <th className="py-2.5 px-3 w-24 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {modalFilteredBarang.length > 0 ? (
                    modalFilteredBarang.map((b) => (
                      <tr key={b.no} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                        <td className="py-2.5 px-3 text-center text-slate-500 dark:text-slate-400">
                          {b.no}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono font-semibold text-slate-900 dark:text-sky-300">
                          {b.kode}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-white">
                          {b.nama}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono text-slate-500 dark:text-slate-400">
                          {b.kode_induk || '-'}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleCopy(b.kode)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            {copiedCode === b.kode ? 'Disalin' : 'Salin'}
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        Tidak ada barang yang cocok dengan kata kunci "{modalSearch}".
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-[#081524] border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                Total {modalFilteredBarang.length} dari {dataBarang.length} data
              </span>
              <button
                type="button"
                onClick={() => setShowBarangModal(false)}
                className="px-4 py-2 bg-[#1b2b44] dark:bg-sky-600 text-white font-semibold rounded-md hover:bg-[#142038] dark:hover:bg-sky-500 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SURAT JALAN (BACKEND) */}
      {suratJalanData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSuratJalanData(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-lg bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden"
          >
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Surat Jalan Resmi</p>
                <h3 className="text-base font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                  {suratJalanData.nomor_surat_jalan}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSuratJalanData(null)}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-4 text-xs max-h-[65vh] overflow-y-auto">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-md bg-slate-50 dark:bg-[#081524] p-3.5 border border-slate-100 dark:border-slate-800">
                <div>
                  <p className="text-slate-400">No. Sales Order</p>
                  <p className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">{suratJalanData.nomor_so}</p>
                </div>
                <div>
                  <p className="text-slate-400">Tanggal SO</p>
                  <p className="font-semibold text-slate-900 dark:text-white mt-0.5">{suratJalanData.tanggal_so || '-'}</p>
                </div>
                <div>
                  <p className="text-slate-400">Status</p>
                  <p className="font-semibold text-slate-900 dark:text-white mt-0.5">{suratJalanData.status_pengiriman}</p>
                </div>
                <div>
                  <p className="text-slate-400">Pelanggan</p>
                  <p className="font-semibold text-slate-900 dark:text-white mt-0.5">{suratJalanData.pelanggan?.nama_pelanggan || '-'}</p>
                  <p className="text-[11px] text-slate-400">{suratJalanData.pelanggan?.kota || ''}</p>
                </div>
                <div>
                  <p className="text-slate-400">Petugas Gudang</p>
                  <p className="font-semibold text-slate-900 dark:text-white mt-0.5">{suratJalanData.petugas_gudang || '-'}</p>
                </div>
                <div>
                  <p className="text-slate-400">Kurir / Armada</p>
                  <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {suratJalanData.nama_kurir || '-'} {suratJalanData.no_polisi ? `(${suratJalanData.no_polisi})` : ''}
                  </p>
                </div>
              </div>
              {(suratJalanData.keterangan || suratJalanData.keterangan_so) && (
                <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase">Keterangan / Isi Surat Jalan</p>
                  <p className="mt-1 text-slate-700 dark:text-slate-200 whitespace-pre-line">{suratJalanData.keterangan || suratJalanData.keterangan_so}</p>
                </div>
              )}
              <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-[#081524] text-[11px] font-semibold text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Kode</th>
                      <th className="py-2 px-3">Nama Barang</th>
                      <th className="py-2 px-3 text-right">Box</th>
                      <th className="py-2 px-3 text-right">Pack</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(suratJalanData.items || []).map((item, idx) => (
                      <tr key={`${item.kode_barang}-${idx}`}>
                        <td className="py-2 px-3 font-mono">{item.kode_barang}</td>
                        <td className="py-2 px-3 font-medium">{item.nama_barang}</td>
                        <td className="py-2 px-3 text-right">{item.carton}</td>
                        <td className="py-2 px-3 text-right">{item.pack}</td>
                        <td className="py-2 px-3 text-right">{item.quantity} {item.satuan}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="p-4 bg-slate-50 dark:bg-[#081524] border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSuratJalanData(null)}
                className="px-4 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1b2b44] dark:bg-sky-600 text-white text-xs font-semibold hover:bg-[#142038] dark:hover:bg-sky-500 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ATUR KEMASAN & HARGA BARANG */}
      {editingBarang && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setEditingBarang(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-lg bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden"
          >
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <p className="font-mono text-xs font-semibold text-sky-600 dark:text-sky-400">{editingBarang.kode}</p>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{editingBarang.nama}</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingBarang(null)}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBarangConfig} className="p-4 sm:p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Pack / Carton</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={barangEditForm.pack_per_carton}
                    onChange={(e) => setBarangEditForm((prev) => ({ ...prev, pack_per_carton: e.target.value }))}
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Isi / Pack (PCS)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={barangEditForm.isi_per_pack}
                    onChange={(e) => setBarangEditForm((prev) => ({ ...prev, isi_per_pack: e.target.value }))}
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Harga (Rp)</label>
                <input
                  type="number"
                  min="0"
                  value={barangEditForm.harga}
                  onChange={(e) => setBarangEditForm((prev) => ({ ...prev, harga: e.target.value }))}
                  placeholder="Opsional"
                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Lokasi Rak</label>
                <input
                  type="text"
                  value={barangEditForm.lokasi_rak}
                  onChange={(e) => setBarangEditForm((prev) => ({ ...prev, lokasi_rak: e.target.value }))}
                  placeholder="Contoh: A-01"
                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-slate-800 dark:text-slate-100"
                />
              </div>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingBarang(null)}
                  className="px-4 py-2 rounded-md border border-slate-200 dark:border-slate-700 font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingBarang}
                  className="px-4 py-2 rounded-md bg-[#1b2b44] dark:bg-sky-600 text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {isSavingBarang ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {canManageWarehouse && returnTargetOrder && (
        <ReturnModal
          salesOrderId={returnTargetOrder.backendSalesOrderId}
          orderLabel={`${returnTargetOrder.id} · ${returnTargetOrder.customer}`}
          token={user?.token}
          fallbackItems={(returnTargetOrder.items?.length
            ? returnTargetOrder.items
            : [{
                kode_barang: returnTargetOrder.itemNo || '-',
                nama_barang: returnTargetOrder.itemDesc || 'Barang pesanan',
                quantity: Number(returnTargetOrder.quantity) || 0,
              }]
          ).map((item, idx) => ({
            detail_id: item.detail_id || idx + 1,
            kode_barang: item.kode_barang || '-',
            nama_barang: item.nama_barang || 'Barang',
            remaining_quantity_pcs: Number(item.quantity) || 0,
          }))}
          onClose={() => setReturnTargetOrder(null)}
          onSaved={async (message) => {
            setReturnTargetOrder(null);
            window.dispatchEvent(new CustomEvent('kiky-warehouse-updated'));
            showToast('success', message);
          }}
          onLocalFallbackSave={(summary) => {
            const target = returnTargetOrder;
            const totalReturned = (summary?.items || []).reduce(
              (sum, item) => sum + Number(item.quantity_layak_pcs || 0) + Number(item.quantity_rusak_pcs || 0),
              0
            );
            setOrders((previous) => {
              const next = previous.map((ord) => (
                ord.id === target.id
                  ? {
                      ...ord,
                      stage: 'Retur',
                      status: 'Retur',
                      statusSub: 'Retur dicatat',
                      progressTitle: `${totalReturned} pcs retur`,
                      progressSub: summary?.note || ord.progressSub,
                      scheduleType: 'overdue',
                    }
                  : ord
              ));
              if (usesApi) persistWarehouseCache(next);
              return next;
            });
            setReturnTargetOrder(null);
            showToast('success', `Retur ${target.id} (${totalReturned} pcs) dicatat di tampilan frontend.`);
          }}
        />
      )}
    </div>
  );
}
