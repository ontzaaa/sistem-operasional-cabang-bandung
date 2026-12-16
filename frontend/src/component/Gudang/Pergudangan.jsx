import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  PanelLeft,
  ChevronRight,
  ChevronLeft,
  Download,
  FileSpreadsheet,
  Upload,
  Printer,
  AlertTriangle,
  Search,
  Package,
  Truck,
  RotateCcw,
  ClipboardCheck,
  Copy,
  Check,
  X,
  ArrowUpDown,
  Boxes
} from 'lucide-react';
import { readExcelFile, exportToExcel } from '../../utils/excelHelper';
import { dataBarangSample } from './dataBarangSample';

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
      return { icon: Truck, style: 'secondary', nextStage: null };
    case 'Retur':
      return { icon: RotateCcw, style: 'secondary', nextStage: 'Disiapkan' };
    default:
      return { icon: Package, style: 'secondary', nextStage: null };
  }
};

const fetchWarehousePages = async (url, token, signal) => {
  const rows = [];
  let page = 1;
  let lastPage = 1;
  do {
    const separator = url.includes('?') ? '&' : '?';
    const response = await fetch(url + separator + 'per_page=100&page=' + page, {
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
      signal,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.status) {
      throw new Error(payload.message || 'Gagal memuat data Gudang (HTTP ' + response.status + ').');
    }
    const pageData = payload.data;
    rows.push(...(Array.isArray(pageData && pageData.data) ? pageData.data : Array.isArray(pageData) ? pageData : []));
    lastPage = Number(pageData && pageData.last_page) || 1;
    page += 1;
  } while (page <= lastPage);
  return rows;
};

const formatWarehouseDate = (value) => {
  if (!value) return '-';
  const date = new Date(String(value).slice(0, 10) + 'T00:00:00');
  return Number.isNaN(date.getTime())
    ? '-'
    : date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
};

const mapIncomingWarehouseOrder = (order) => {
  const details = Array.isArray(order.detail_sales_order) ? order.detail_sales_order : [];
  const box = details.reduce((sum, detail) => sum + (Number(detail.carton) || 0), 0) ||
    details.reduce((sum, detail) => sum + (Number(detail.quantity) || 0), 0);
  return {
    id: order.nomor_so || 'SO-' + order.id,
    backendSalesOrderId: order.id,
    backendStatus: 'Submitted',
    customer: (order.customer && order.customer.nama_pelanggan) || '-',
    salesperson: (order.user && order.user.nama_lengkap) || '-',
    box,
    status: 'Menunggu diterima',
    statusSub: 'Sales Order baru dari Penjualan',
    progressTitle: '0 / ' + box + ' box diproses',
    progressSub: 'Periksa order sebelum diterima ke antrean Gudang',
    scheduleBadge: 'Tanggal order · ' + formatWarehouseDate(order.tanggal_so),
    scheduleType: 'normal',
    actionLabel: 'Terima SO',
    stage: 'Penerimaan',
  };
};

const mapShipmentWarehouseOrder = (shipment) => {
  const order = shipment.sales_order || {};
  const details = Array.isArray(order.detail_sales_order) ? order.detail_sales_order : [];
  const box = details.reduce((sum, detail) => sum + (Number(detail.carton) || 0), 0) ||
    details.reduce((sum, detail) => sum + (Number(detail.quantity) || 0), 0);
  const labels = {
    Menunggu_Picking: ['Disiapkan', 'Menunggu picking', 'Menunggu diproses'],
    Proses_Picking: ['Disiapkan', 'Picking berlangsung', 'Sedang disiapkan tim Gudang'],
    Proses_Packing: ['Disiapkan', 'Packing berlangsung', 'Picking selesai · proses pengemasan'],
    Siap_Kirim: ['Siap kirim', 'Siap dikirim', 'Pesanan siap dikirim'],
    Diperjalanan: ['Dikirim', 'Dalam pengiriman', 'Pesanan dalam perjalanan'],
    Selesai: ['Dikirim', 'Terkirim', 'Pesanan selesai dikirim'],
  };
  const statusInfo = labels[shipment.status_pengiriman] || ['Disiapkan', shipment.status_pengiriman || 'Diproses', ''];
  const action = getActionMeta(statusInfo[0], shipment.status_pengiriman);
  return {
    id: order.nomor_so || 'SO-' + (order.id || shipment.id),
    backendId: shipment.id,
    backendSalesOrderId: shipment.sales_order_id || order.id,
    backendStatus: shipment.status_pengiriman,
    customer: (order.customer && order.customer.nama_pelanggan) || '-',
    salesperson: (shipment.petugas && shipment.petugas.nama_lengkap) || '-',
    box,
    status: statusInfo[1],
    statusSub: statusInfo[1],
    progressTitle: shipment.nomor_surat_jalan ? 'Surat jalan ' + shipment.nomor_surat_jalan : box + ' box · ' + statusInfo[1],
    progressSub: statusInfo[2],
    scheduleBadge: 'Tanggal order · ' + formatWarehouseDate(order.tanggal_so),
    scheduleType: shipment.status_pengiriman === 'Diperjalanan' ? 'today' : 'normal',
    actionLabel: action.nextStage || 'Detail',
    stage: statusInfo[0],
  };
};

const loadWarehouseOrders = async (token, signal) => {
  const [incoming, shipments] = await Promise.all([
    fetchWarehousePages('/api/gudang/so-masuk', token, signal),
    fetchWarehousePages('/api/gudang/pengiriman', token, signal),
  ]);
  return [
    ...shipments.map(mapShipmentWarehouseOrder),
    ...incoming.map(mapIncomingWarehouseOrder),
  ];
};
export default function Pergudangan({ user = { name: 'Andi Wijaya' }, onBack }) {
  const division = String(user?.department || user?.division || user?.divisi || '').trim().toLowerCase();
  const usesWarehouseApi = Boolean(user?.token) && ['gudang', 'admin'].includes(division);
  const canManageWarehouse = !user?.token || usesWarehouseApi;
  const [viewMode, setViewMode] = useState('antrean');
  const [activeTab, setActiveTab] = useState('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortAsc, setSortAsc] = useState(true);

  const [orders, setOrders] = useState(() => (usesWarehouseApi ? [] : initialOrdersData));
  const [warehouseLoading, setWarehouseLoading] = useState(usesWarehouseApi);
  const [warehouseError, setWarehouseError] = useState('');
  const [processingOrderId, setProcessingOrderId] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showPickingModal, setShowPickingModal] = useState(false);

  const [dataBarang, setDataBarang] = useState(dataBarangSample);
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

  useEffect(() => {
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
  }, []);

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
          ...(accepting ? {} : { body: JSON.stringify({ status_pengiriman: action.apiStatus }) }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.status) {
          throw new Error(payload.message || 'Gagal memperbarui order (HTTP ' + response.status + ').');
        }
        const nextOrders = await loadWarehouseOrders(user.token);
        setOrders(nextOrders);
        setSelectedOrder(null);
        showToast('success', payload.message || 'Order ' + order.id + ' berhasil diperbarui.');
      } catch (error) {
        showToast('error', error.message || 'Perubahan status Gudang gagal disimpan.');
      } finally {
        setProcessingOrderId(null);
      }
      return;
    }

    setOrders((prev) =>
      prev.map((ord) => {
        if (ord.id !== orderId) return ord;
        const meta = getActionMeta(ord.stage);
        if (!meta.nextStage) return ord;

        if (meta.nextStage === 'Disiapkan') {
          return {
            ...ord,
            stage: 'Disiapkan',
            status: 'Disiapkan',
            statusSub: 'Picking berlangsung',
            progressTitle: `0 / ${ord.box} box siap`,
            progressSub: 'Sedang disiapkan oleh tim gudang',
            scheduleType: ord.scheduleType === 'overdue' ? 'warning' : ord.scheduleType,
            actionLabel: 'Lanjut siapkan'
          };
        }
        if (meta.nextStage === 'Siap kirim') {
          return {
            ...ord,
            stage: 'Siap kirim',
            status: 'Siap kirim',
            statusSub: 'Dikemas & diperiksa',
            progressTitle: `${ord.box} / ${ord.box} box siap`,
            progressSub: 'Siap dibuatkan surat jalan',
            actionLabel: 'Proses kirim'
          };
        }
        if (meta.nextStage === 'Dikirim') {
          return {
            ...ord,
            stage: 'Dikirim',
            status: 'Dikirim',
            statusSub: 'Dalam perjalanan',
            progressTitle: `${ord.box} box dikirim · Baru saja`,
            progressSub: `SJ-${ord.id.replace('SO-', '')} · Armada Cabang Bandung`,
            scheduleType: 'today',
            actionLabel: 'Lacak kiriman'
          };
        }
        return ord;
      })
    );
    showToast('success', `Status order ${orderId} diperbarui.`);
    setSelectedOrder(null);
  };

  useEffect(() => {
    if (!usesWarehouseApi) return undefined;
    const controller = new AbortController();
    setWarehouseLoading(true);
    setWarehouseError('');
    loadWarehouseOrders(user.token, controller.signal)
      .then((loadedOrders) => {
        if (!controller.signal.aborted) setOrders(loadedOrders);
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setWarehouseError(error.message || 'Data Gudang gagal dimuat dari database.');
          setOrders([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setWarehouseLoading(false);
      });
    return () => controller.abort();
  }, [usesWarehouseApi, user.token]);

  const handleExportRekap = () => {
    try {
      if (viewMode === 'antrean') {
        const exportRows = filteredOrders.map((o) => ({
          'No. SO': o.id,
          Pelanggan: o.customer,
          Salesperson: o.salesperson,
          'Jumlah Box': o.box,
          'Status Gudang': o.status,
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
    const totalOrders = orders.length;
    const totalBox = orders.reduce((acc, o) => acc + o.box, 0);
    const returBox = orders.filter((o) => o.stage === 'Retur').reduce((acc, o) => acc + o.box, 0);
    const regularBox = totalBox - returBox;

    const queueStages = ['Penerimaan', 'Disiapkan', 'Siap kirim'];
    const queueOrders = orders.filter((o) => queueStages.includes(o.stage));
    const queueBox = queueOrders.reduce((acc, o) => acc + o.box, 0);

    const shippingOrders = orders.filter((o) => o.stage === 'Dikirim');
    const shippingBox = shippingOrders.reduce((acc, o) => acc + o.box, 0);

    return {
      totalOrders,
      totalBox,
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
        Retur: orders.filter((o) => o.stage === 'Retur').length
      }
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const list = orders.filter((item) => {
      const matchesTab = activeTab === 'Semua' || item.stage === activeTab;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        viewMode === 'barang' ||
        item.id.toLowerCase().includes(q) ||
        item.customer.toLowerCase().includes(q) ||
        item.salesperson.toLowerCase().includes(q) ||
        item.status.toLowerCase().includes(q);
      return matchesTab && matchesSearch;
    });

    return [...list].sort((a, b) =>
      sortAsc ? a.id.localeCompare(b.id) : b.id.localeCompare(a.id)
    );
  }, [orders, activeTab, searchQuery, viewMode, sortAsc]);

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

  const totalPages = Math.max(1, Math.ceil(filteredBarang.length / pageSize));
  const paginatedBarang = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredBarang.slice(start, start + pageSize);
  }, [filteredBarang, currentPage, pageSize]);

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
              <button
                type="button"
                onClick={() => fileInputRef.current && fileInputRef.current.click()}
                disabled={isImporting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700 transition cursor-pointer disabled:opacity-60"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>{isImporting ? 'Mengimpor...' : 'Import Excel'}</span>
              </button>
            )}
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

        {usesWarehouseApi && (
          <p role={warehouseError ? 'alert' : 'status'} className={'mb-4 rounded-lg border px-4 py-3 text-xs ' + (warehouseError ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#0b1b2d] dark:text-slate-300')}>
            {warehouseError || (warehouseLoading ? 'Memuat antrean Gudang dari database…' : 'Data tersinkron dari database (' + orders.length + ' order).')}
          </p>
        )}

        {/* 4 Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
          <div className="bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Sales Order</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
              {stats.totalOrders} <span className="text-xs font-normal text-slate-400">order</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1">Order aktif di gudang</p>
          </div>

          <div className="bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Volume</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
              {stats.totalBox} <span className="text-xs font-normal text-slate-400">box</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              {stats.regularBox} pesanan · {stats.returBox} retur
            </p>
          </div>

          <div className="bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Antrean Gudang</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
              {stats.queueCount} <span className="text-xs font-normal text-slate-400">order</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1">{stats.queueBox} box dalam proses</p>
          </div>

          <div className="bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Dalam Pengiriman</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
              {stats.shippingBox} <span className="text-xs font-normal text-slate-400">box</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1">{stats.shippingCount} order dalam perjalanan</p>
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
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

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
                {['Semua', 'Penerimaan', 'Disiapkan', 'Siap kirim', 'Dikirim', 'Retur'].map((tab) => {
                  const isActive = activeTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setActiveTab(tab)}
                      className={`px-3 py-1.5 rounded-md font-medium transition cursor-pointer whitespace-nowrap ${isActive
                        ? 'bg-[#1b2b44] dark:bg-sky-600 text-white'
                        : 'bg-slate-100 dark:bg-[#081524] text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                        }`}
                    >
                      {tab} ({stats.stageCounts[tab]})
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* TABEL 1: ANTREAN ORDER */}
          {viewMode === 'antrean' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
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
                    filteredOrders.map((ord) => {
                      const actionMeta = getActionMeta(ord.stage, ord.backendStatus);
                      const ActionIcon = actionMeta.icon;

                      const badgeStyles = {
                        'Siap kirim': 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
                        Disiapkan: 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
                        Retur: 'bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800',
                        Dikirim: 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
                        'Menunggu diterima': 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      };

                      return (
                        <tr
                          key={ord.id}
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
                            </div>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap font-semibold text-slate-900 dark:text-white">
                            {ord.box} <span className="font-normal text-slate-400">box</span>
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
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${actionMeta.style === 'primary'
                                  ? 'bg-[#1b2b44] dark:bg-sky-600 text-white hover:bg-[#142038] dark:hover:bg-sky-500'
                                  : 'bg-white dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                  }`}
                              >
                                <ActionIcon className="w-3.5 h-3.5" />
                                <span>{ord.actionLabel}</span>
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
              <table className="w-full text-left border-collapse">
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
                  {paginatedBarang.length > 0 ? (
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
                        </td>

                        <td className="py-3.5 px-4 sm:pr-5 text-right whitespace-nowrap">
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

          {/* Table Footer & Pagination */}
          <div className="px-4 sm:px-5 py-3 bg-slate-50/70 dark:bg-[#081524]/60 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {viewMode === 'antrean' ? (
                <>Menampilkan {filteredOrders.length} dari {stats.totalOrders} order</>
              ) : (
                <>Menampilkan {paginatedBarang.length} dari {filteredBarang.length} barang</>
              )}
            </span>

            {viewMode === 'barang' && totalPages > 1 && (
              <div className="flex items-center gap-2">
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="bg-white dark:bg-[#0b1b2d] border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <option value={10}>10 / hal</option>
                  <option value={25}>25 / hal</option>
                  <option value={50}>50 / hal</option>
                  <option value={100}>100 / hal</option>
                </select>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                    disabled={currentPage <= 1}
                    className="w-7 h-7 flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-2 font-medium text-slate-700 dark:text-slate-200">
                    {currentPage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                    disabled={currentPage >= totalPages}
                    className="w-7 h-7 flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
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

            <div className="p-4 sm:p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-md bg-slate-50 dark:bg-[#081524] p-3.5 border border-slate-100 dark:border-slate-800">
                <div>
                  <p className="text-slate-400">Salesperson</p>
                  <p className="font-semibold text-slate-800 dark:text-slate-100 mt-0.5">{selectedOrder.salesperson}</p>
                </div>
                <div>
                  <p className="text-slate-400">Volume</p>
                  <p className="font-semibold text-slate-800 dark:text-slate-100 mt-0.5">{selectedOrder.box} box</p>
                </div>
                <div>
                  <p className="text-slate-400">Status</p>
                  <p className="font-semibold text-slate-800 dark:text-slate-100 mt-0.5">{selectedOrder.status}</p>
                </div>
                <div>
                  <p className="text-slate-400">Jadwal</p>
                  <p className="font-semibold text-slate-800 dark:text-slate-100 mt-0.5">{selectedOrder.scheduleBadge}</p>
                </div>
              </div>

              <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="font-semibold text-slate-800 dark:text-slate-200">{selectedOrder.progressTitle}</p>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">{selectedOrder.progressSub}</p>
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-[#081524] border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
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
              {orders.map((o) => (
                <div key={o.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">{o.id}</span>
                    <span className="text-slate-600 dark:text-slate-300 ml-2">{o.customer}</span>
                    <p className="text-[11px] text-slate-400">{o.status} · {o.progressTitle}</p>
                  </div>
                  <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">{o.box} box</span>
                </div>
              ))}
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
    </div>
  );
}
