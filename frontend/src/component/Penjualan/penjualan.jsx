import { useState, useMemo, useRef, useEffect } from 'react';
import {
  PanelLeft,
  ChevronRight,
  Download,
  Plus,
  Calendar,
  ChevronDown,
  Wallet,
  Files,
  ClipboardList,
  RotateCcw,
  ArrowUpDown,
  Search,
  ChevronLeft,
  FileSpreadsheet,
  CheckCircle2,
  Trash2,
  AlertTriangle,
  X
} from 'lucide-react';
import { readExcelFile, exportToExcel, uploadExcelFile } from '../../utils/excelHelper';
import { readPersistentCache, writePersistentCache } from '../../utils/persistentCache';
import { fetchAllPages } from '../../utils/apiPagination';
import ReturnModal from '../common/ReturnModal';
import SearchableSelect from '../common/SearchableSelect';
import {
  PENJUALAN_STATUSES,
  GUDANG_STAGES,
  getWarehouseStatusFromSalesOrder,
  matchesWarehouseStage,
  serializeSuratJalanNotes,
  parseSuratJalanNotes,
} from '../../utils/orderStatusFlow';

// Fungsi bantu format tanggal otomatis (ISO YYYY-MM-DD, Bulan, & Detail Tanggal)
const getFormattedDateInfo = (dateInput = new Date()) => {
  let dateObj;
  if (dateInput instanceof Date) {
    dateObj = dateInput;
  } else if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    const [y, m, d] = dateInput.split('-').map(Number);
    dateObj = new Date(y, m - 1, d);
  } else {
    dateObj = new Date(dateInput);
  }

  if (Number.isNaN(dateObj.getTime())) {
    dateObj = new Date();
  }

  const yyyy = dateObj.getFullYear();
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const isoDate = `${yyyy}-${mm}-${dd}`;

  const rawMonth = dateObj.toLocaleDateString('id-ID', { month: 'long' });
  const month = rawMonth.charAt(0).toUpperCase() + rawMonth.slice(1);
  const detailDate = dateObj.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return { isoDate, month, detailDate };
};

const roundMetric = (value) => Math.round((Number(value) || 0) * 100) / 100;

const createOrderItemFromBarang = (barang = null, qtyInput = '1') => {
  const rowKey = `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  if (!barang) {
    return {
      rowKey,
      backendBarangId: '',
      itemNo: '',
      itemDesc: '',
      quantity: qtyInput,
      carton: '',
      pack: '',
      harga: '',
    };
  }
  const { packPerCarton, isiPerPack } = getBarangPackaging(barang);
  const qtyNum = Number(qtyInput) > 0 ? Number(qtyInput) : 1;
  const packNum = roundMetric(qtyNum / isiPerPack);
  const cartonNum = roundMetric(packNum / packPerCarton);
  return {
    rowKey,
    backendBarangId: String(barang.id),
    itemNo: barang.kode_barang || '',
    itemDesc: barang.nama_barang || '',
    quantity: String(qtyNum),
    carton: String(cartonNum),
    pack: String(packNum),
    harga: barang.harga ? String(barang.harga) : '',
  };
};

const getBarangPackaging = (barang) => {
  const packPerCarton = Number(barang?.pack_per_carton) >= 1 ? Number(barang.pack_per_carton) : 1;
  const isiPerPack = Number(barang?.isi_per_pack) >= 1
    ? Number(barang.isi_per_pack)
    : Math.max(1, Number(barang?.isi_per_box) || 1);
  return { packPerCarton, isiPerPack };
};

const mapBackendSalesOrder = (so, fallbackSalesperson = '-') => {
  const dateInfo = getFormattedDateInfo(so?.tanggal_so || so?.created_at || new Date());
  const details = Array.isArray(so?.detail_sales_order)
    ? so.detail_sales_order
    : Array.isArray(so?.detailSalesOrder)
      ? so.detailSalesOrder
      : [];
  const firstDetail = details[0] || {};
  const totalQty = details.reduce((sum, detail) => sum + (Number(detail.quantity) || 0), 0);
  const totalCarton = details.reduce((sum, detail) => sum + (Number(detail.carton) || 0), 0);
  const totalPack = details.reduce((sum, detail) => sum + (Number(detail.pack) || 0), 0);
  const unitPrice = Number(firstDetail.harga ?? firstDetail.barang?.harga ?? 0);
  const totalAmount = Number(so.grand_total ?? so.subtotal ?? totalQty * unitPrice);
  const shipment = so?.pengiriman_gudang || so?.pengirimanGudang || {};
  const { noSuratJalan, isiSuratJalan, noPo } = parseSuratJalanNotes(
    so?.keterangan,
    shipment?.nomor_surat_jalan,
    so?.no_po
  );
  const paymentStatus = so?.status_pembayaran || 'Belum_Lunas';
  const hasReturn = Array.isArray(so?.sales_order_returns) && so.sales_order_returns.length > 0;
  const status = hasReturn
    ? 'Retur'
    : so.status === 'Cancelled'
      ? 'Batal'
      : so.status === 'Selesai' || shipment.status_pengiriman === 'Selesai'
        ? 'Selesai'
        : shipment.status_pengiriman === 'Diperjalanan'
          ? `Terkirim (${paymentStatus === 'Lunas' ? 'Lunas' : 'Belum Lunas'})`
          : 'Pending';

  return {
    backendId: so.id,
    backendStatus: so.status,
    backendShipmentId: shipment.id || null,
    backendShipmentStatus: shipment.status_pengiriman || null,
    hasWarehouseAction: Boolean(
      shipment?.petugas_id ||
      shipment?.waktu_picking ||
      shipment?.waktu_packing
    ),
    paymentStatus,
    backendCustomerId: String(so.customer_id || so.customer?.id || ''),
    id: so.nomor_so || `SO-${so.id}`,
    customerId: so.customer?.kode_pelanggan || (so.customer_id ? `CUST-${String(so.customer_id).padStart(3, '0')}` : '-'),
    customer: so.customer?.nama_pelanggan || '-',
    city: so.customer?.kota || 'Bandung',
    invoice: so.nomor_so || `SO-${so.id}`,
    noPo,
    rawDate: dateInfo.isoDate,
    month: dateInfo.month,
    detailDate: dateInfo.detailDate,
    salesman: so.user?.nama_lengkap || fallbackSalesperson || '-',
    details: details.map((detail) => ({
      detailId: detail.id || null,
      backendBarangId: String(detail.barang_id || detail.barang?.id || ''),
      itemNo: detail.barang?.kode_barang || '-',
      itemDesc: detail.barang?.nama_barang || '-',
      quantity: Number(detail.quantity) || 0,
      carton: Number(detail.carton) || 0,
      pack: Number(detail.pack) || 0,
      harga: Number(detail.harga ?? detail.barang?.harga ?? 0),
      subtotal: Number(detail.subtotal ?? (Number(detail.quantity) || 0) * Number(detail.harga ?? detail.barang?.harga ?? 0)),
    })),
    itemNo: details.map((detail) => detail.barang?.kode_barang).filter(Boolean).join(', ') || '-',
    itemDesc: details.length > 1
      ? `${firstDetail.barang?.nama_barang || 'Barang'} (+${details.length - 1} item)`
      : (firstDetail.barang?.nama_barang || '-'),
    quantity: totalQty,
    carton: totalCarton,
    pack: totalPack,
    salesAmount: totalAmount,
    itemPrice: unitPrice,
    noSuratJalan,
    isiSuratJalan,
    keterangan: so?.keterangan || '',
    status,
  };
};

// Badge warna status penjualan
function OrderStatusBadge({ status }) {
  const normalized = status || 'Pending';

  const badgeStyle =
    normalized === 'Selesai' || normalized === 'Terkirim (Lunas)'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : normalized === 'Terkirim'
      ? 'bg-sky-50 text-sky-700 border-sky-200'
      : normalized === 'Retur'
      ? 'bg-purple-50 text-purple-700 border-purple-200'
      : normalized === 'Batal'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : 'bg-amber-50 text-amber-700 border-amber-200';

  const dotStyle =
    normalized === 'Selesai' || normalized === 'Terkirim (Lunas)'
      ? 'bg-emerald-500'
      : normalized === 'Terkirim'
      ? 'bg-sky-500'
      : normalized === 'Retur'
      ? 'bg-purple-500'
      : normalized === 'Batal'
      ? 'bg-rose-500'
      : 'bg-amber-500';

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap ${badgeStyle}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dotStyle}`} />
      {normalized}
    </span>
  );
}

// Komponen Kalender Pop-up (Pilih Tanggal, Bulan, & Tahun)
function CalendarFilterPopover({
  selectedDate,
  onSelectDate,
  onClearDate,
  orders = [],
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  const initialDate = useMemo(() => {
    if (selectedDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
      const [y, m, d] = selectedDate.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    return new Date();
  }, [selectedDate]);

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth()); // 0 - 11

  useEffect(() => {
    setViewYear(initialDate.getFullYear());
    setViewMonth(initialDate.getMonth());
  }, [initialDate]);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isOpen]);

  const monthNames = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];

  const yearOptions = useMemo(() => {
    const years = new Set([2024, 2025, 2026, 2027, new Date().getFullYear()]);
    orders.forEach((o) => {
      const match = String(o.detailDate || '').match(/\b(20\d{2})\b/);
      if (match) years.add(Number(match[1]));
    });
    return Array.from(years).sort((a, b) => a - b);
  }, [orders]);

  // Set tanggal yang punya data order untuk penanda titik kecil di kalender
  const datesWithOrders = useMemo(() => {
    const setDates = new Set();
    orders.forEach((o) => {
      if (o.rawDate && /^\d{4}-\d{2}-\d{2}$/.test(o.rawDate)) {
        setDates.add(o.rawDate);
      } else if (o.detailDate) {
        setDates.add(getFormattedDateInfo(o.detailDate).isoDate);
      }
    });
    return setDates;
  }, [orders]);

  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay(); // 0 = Minggu
  const startOffset = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1; // Mulai Senin
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const calendarCells = useMemo(() => {
    const cells = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const mm = String(viewMonth + 1).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      const iso = `${viewYear}-${mm}-${dd}`;
      cells.push({
        day,
        iso,
        hasOrder: datesWithOrders.has(iso),
      });
    }
    return cells;
  }, [startOffset, daysInMonth, viewYear, viewMonth, datesWithOrders]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const buttonLabel = selectedDate
    ? getFormattedDateInfo(selectedDate).detailDate
    : 'Pilih tanggal / kalender';

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="inline-flex items-center justify-between gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition cursor-pointer"
      >
        <span className="flex items-center gap-2">
          <Calendar className="w-3.5 h-3.5 text-slate-500" />
          <span>{buttonLabel}</span>
        </span>
        {selectedDate ? (
          <span
            onClick={(e) => {
              e.stopPropagation();
              onClearDate?.();
            }}
            title="Reset tanggal"
            className="text-slate-400 hover:text-rose-600 p-0.5 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </span>
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        )}
      </button>

      {isOpen && (
        <div className="absolute left-0 mt-2 w-72 bg-white border border-slate-200 rounded-2xl shadow-xl p-4 z-40 text-xs">
          {/* Header Pilihan Bulan & Tahun */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="Bulan sebelumnya"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center gap-1.5">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="px-2 py-1 border border-slate-200 rounded-lg bg-slate-50 text-slate-800 font-semibold focus:outline-none cursor-pointer"
              >
                {monthNames.map((name, idx) => (
                  <option key={name} value={idx}>
                    {name}
                  </option>
                ))}
              </select>

              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="px-2 py-1 border border-slate-200 rounded-lg bg-slate-50 text-slate-800 font-semibold focus:outline-none cursor-pointer"
              >
                {yearOptions.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="Bulan berikutnya"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Nama Hari */}
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-400 uppercase mb-1.5">
            <span>Sen</span>
            <span>Sel</span>
            <span>Rab</span>
            <span>Kam</span>
            <span>Jum</span>
            <span>Sab</span>
            <span>Min</span>
          </div>

          {/* Grid Tanggal */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {calendarCells.map((cell, index) => {
              if (!cell) {
                return <div key={`empty-${index}`} className="h-8" />;
              }

              const isSelected = selectedDate === cell.iso;
              const isToday = getFormattedDateInfo().isoDate === cell.iso;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => {
                    onSelectDate?.(cell.iso);
                    setIsOpen(false);
                  }}
                  className={`relative h-8 rounded-lg flex flex-col items-center justify-center text-xs transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#1B2A4A] text-white font-bold shadow-2xs'
                      : isToday
                      ? 'bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{cell.day}</span>
                  {cell.hasOrder && (
                    <span
                      className={`w-1 h-1 rounded-full mt-0.5 ${
                        isSelected ? 'bg-white' : 'bg-[#1B2A4A]'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Footer Kalender */}
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <button
              type="button"
              onClick={() => {
                const todayIso = getFormattedDateInfo().isoDate;
                const d = new Date();
                setViewYear(d.getFullYear());
                setViewMonth(d.getMonth());
                onSelectDate?.(todayIso);
                setIsOpen(false);
              }}
              className="font-semibold text-[#1B2A4A] hover:underline cursor-pointer"
            >
              Hari ini
            </button>

            <button
              type="button"
              onClick={() => {
                onClearDate?.();
                setIsOpen(false);
              }}
              className="text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Tampilkan semua
            </button>
          </div>
        </div>
      )}
    </div>
  );
}



const tabs = [
  { label: 'Semua penjualan', count: 48 },
  { label: 'Pending', count: 12 },
  { label: 'Selesai', count: 0 },
  { label: 'Retur', count: 3 },
  { label: 'Batal', count: 1 },
  { label: 'Terkirim', count: 0 },
  { label: 'Terkirim (Lunas)', count: 0 },
  { label: 'Terkirim (Belum Lunas)', count: 0 },
];

const salesDataCache = new Map();
const salesMasterCache = new Map();
const frontendStatusOverrides = new Map();

export default function PenjualanPage({
  user = { name: 'Andi Wijaya', role: 'Penjualan' },
  onBack,
  initialSalesOrders = [],
}) {
  const normalizedDivision = String(user?.department || user?.division || user?.divisi || user?.role || '').trim().toLowerCase();
  const isWarehouseViewer = normalizedDivision === 'gudang';
  const canEditSales = ['penjualan', 'admin'].includes(normalizedDivision);
  const authToken = user?.token || '';
  const cacheKey = String(user?.id ?? user?.email ?? user?.username ?? 'authenticated');
  const cacheStorageKey = `kiky_sales_api_cache_v1_${encodeURIComponent(cacheKey)}`;
  const masterCacheStorageKey = `kiky_sales_master_cache_v1_${encodeURIComponent(cacheKey)}`;
  const cachedData = useMemo(() => {
    if (!authToken) return null;
    return salesDataCache.get(cacheKey) || readPersistentCache(cacheStorageKey);
  }, [authToken, cacheKey, cacheStorageKey]);
  const cachedMasterData = useMemo(() => {
    if (!authToken) return null;
    return salesMasterCache.get(cacheKey) || readPersistentCache(masterCacheStorageKey);
  }, [authToken, cacheKey, masterCacheStorageKey]);

  const [orders, setOrders] = useState(() => {
    if (!authToken) return [];
    if (cachedData?.orders?.length) return cachedData.orders;
    return initialSalesOrders.map((order) => mapBackendSalesOrder(order, user?.name));
  });
  const [salesOrdersLoading, setSalesOrdersLoading] = useState(() =>
    Boolean(authToken && !cachedData?.orders?.length && !initialSalesOrders.length)
  );
  const [masterCustomers, setMasterCustomers] = useState(() => (
    authToken ? (cachedMasterData?.customers || cachedData?.customers || []) : []
  ));
  const [masterBarang, setMasterBarang] = useState(() => (
    authToken ? (cachedMasterData?.barang || cachedData?.barang || []) : []
  ));
  const [masterRefreshTick, setMasterRefreshTick] = useState(0);
  const hasCachedMasterRef = useRef(Boolean(
    cachedMasterData?.customers?.length && cachedMasterData?.barang?.length
  ));
  const [masterDataLoading, setMasterDataLoading] = useState(false);
  const [masterDataError, setMasterDataError] = useState('');
  const [createOrderError, setCreateOrderError] = useState('');
  const [activeTab, setActiveTab] = useState('Semua penjualan');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDateFilter, setSelectedDateFilter] = useState('');
  const [salespersonFilter, setSalespersonFilter] = useState('Semua');
  const [warehouseStatusFilter, setWarehouseStatusFilter] = useState('Semua');
  const [sortOrder, setSortOrder] = useState('terbaru');
  const [isImporting, setIsImporting] = useState(false);
  const [importNotification, setImportNotification] = useState(null);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal Buat Sales Order Baru
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [detailOrder, setDetailOrder] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState(null);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);
  const [customerModalError, setCustomerModalError] = useState('');
  const [customerForm, setCustomerForm] = useState({
    kode_pelanggan: '',
    nama_pelanggan: '',
    alamat: '',
    kota: '',
    no_telepon: '',
    email: '',
  });
  const [newOrderForm, setNewOrderForm] = useState(() => {
    const { isoDate, month, detailDate } = getFormattedDateInfo();
    return {
      backendCustomerId: '',
      customerId: '',
      customer: '',
      city: 'Bandung',
      invoice: '',
      noPo: '',
      rawDate: isoDate,
      month,
      detailDate,
      salesman: user?.name || 'Andi Wijaya',
      items: [createOrderItemFromBarang(null, '1')],
      noSuratJalan: '',
      isiSuratJalan: '',
      status: 'Pending',
    };
  });

  const fileInputRef = useRef(null);
  const barangFileInputRef = useRef(null);
  const [isImportingBarang, setIsImportingBarang] = useState(false);
  const [returnTargetOrder, setReturnTargetOrder] = useState(null);
  const [deleteTargetOrder, setDeleteTargetOrder] = useState(null);
  const [isDeletingOrder, setIsDeletingOrder] = useState(false);
  const [deleteOrderError, setDeleteOrderError] = useState('');

  useEffect(() => {
    if (!authToken) return;
    const data = { orders };
    salesDataCache.set(cacheKey, data);
    try {
      writePersistentCache(cacheStorageKey, data);
    } catch (error) {
      console.error('Gagal menyimpan cache Sales Order:', error);
    }
  }, [authToken, cacheKey, cacheStorageKey, orders]);

  useEffect(() => {
    if (!authToken || (!masterCustomers.length && !masterBarang.length)) return;
    const data = { customers: masterCustomers, barang: masterBarang };
    salesMasterCache.set(cacheKey, data);
    try {
      writePersistentCache(masterCacheStorageKey, data);
    } catch (error) {
      console.error('Gagal menyimpan cache master data:', error);
    }
  }, [authToken, cacheKey, masterCacheStorageKey, masterCustomers, masterBarang]);

  useEffect(() => {
    if (!authToken || orders.length > 0 || !initialSalesOrders.length) return;
    const mappedOrders = initialSalesOrders.map((order) => mapBackendSalesOrder(order, user?.name));
    if (mappedOrders.length > 0) {
      setOrders(mappedOrders);
      setSalesOrdersLoading(false);
    }
  }, [authToken, initialSalesOrders, orders.length, user?.name]);

  // Label periode aktif berdasarkan tanggal kalender yang dipilih
  const activePeriodLabel = useMemo(() => {
    if (selectedDateFilter) {
      const { detailDate } = getFormattedDateInfo(selectedDateFilter);
      return `Tanggal ${detailDate}`;
    }
    const { detailDate } = getFormattedDateInfo();
    return `Semua Periode (s/d ${detailDate})`;
  }, [selectedDateFilter]);

  // Fungsi menerapkan data barang hasil import Excel ke Penjualan
  const applyImportedItems = (items) => {
    if (!Array.isArray(items) || items.length === 0) return;

    const todayInfo = getFormattedDateInfo();

    const mapped = items.map((row, idx) => {
      const getVal = (...keys) => {
        for (const k of keys) {
          for (const rowKey of Object.keys(row)) {
            if (rowKey.trim().toLowerCase() === k.toLowerCase()) {
              const v = row[rowKey];
              return typeof v === 'string' ? v.trim() : v;
            }
          }
        }
        return '';
      };

      const itemNo = String(
        getVal('Item No.', 'Item No', 'itemNo', 'KODE', 'Kode Barang', 'Kode', 'Kd Induk', 'KDINDUK') ||
        row.kode ||
        `BRG-${idx + 1}`
      ).trim();

      const itemDesc = String(
        getVal('Item Desc.', 'Item Desc', 'itemDesc', 'NAMA', 'Nama Barang', 'Deskripsi') ||
        row.nama ||
        ''
      ).trim();

      const customerId = String(
        getVal('Customer Id', 'Customer ID', 'CustomerId', 'ID Pelanggan', 'Cust Id', 'Cust ID') ||
        `CUST-${String(idx + 1).padStart(3, '0')}`
      ).trim();

      const customerName = String(
        getVal('Customer Name', 'Customer', 'Nama Pelanggan', 'Toko', 'Pelanggan') ||
        'Cabang Bandung'
      ).trim();

      const city = String(
        getVal('Kota', 'City', 'Kabupaten', 'Lokasi') ||
        'Bandung'
      ).trim();

      const invoice = String(
        getVal('Invoice', 'No. Invoice', 'No Invoice', 'No. SO', 'SO', 'No') ||
        `SO-2026-${String(idx + 1).padStart(3, '0')}`
      ).trim();

      const month = String(
        getVal('Month', 'Bulan') ||
        todayInfo.month
      ).trim();

      const detailDate = String(
        getVal('Detail Date', 'Date', 'Tanggal', 'Tgl') ||
        todayInfo.detailDate
      ).trim();

      const salesman = String(
        getVal('Salesman', 'Salesperson', 'Sales', 'Nama Sales') ||
        (idx % 2 === 0 ? 'Andi Wijaya' : 'Rina Kusuma')
      ).trim();

      const rawQty = getVal('Quantity', 'Qty', 'JUMLAH', 'Jumlah', 'Jumlah Box');
      const quantity =
        rawQty !== '' && !isNaN(Number(rawQty)) && Number(rawQty) > 0
          ? Math.round(Number(rawQty))
          : row.jumlah && Number(row.jumlah) > 0
          ? Number(row.jumlah)
          : 100;

      const rawCarton = getVal('Carton', 'BOX', 'Box', 'Karton');
      const carton =
        rawCarton !== '' && !isNaN(Number(rawCarton)) && Number(rawCarton) > 0
          ? Math.round(Number(rawCarton))
          : row.box && Number(row.box) > 0
          ? Number(row.box)
          : Math.max(1, Math.round(quantity / 10));

      const status = String(
        getVal('Status', 'Status Penjualan', 'Order Status') ||
        row.status ||
        'Pending'
      ).trim();

      return {
        id: invoice,
        customerId,
        customer: customerName,
        city,
        invoice,
        month,
        detailDate,
        salesman,
        itemNo,
        itemDesc,
        quantity,
        carton,
        status,
      };
    });

    setOrders(mapped);
    setCurrentPage(1);
  };

  // Muat Sales Order & Master Data dari backend jika login API aktif
  const fetchBackendSalesOrders = async (signal) => {
    if (!authToken) return [];
    const cachedStatusOverrides = new Map(
      orders
        .filter((order) => order.frontendStatusOnly && order.backendId)
        .map((order) => [String(order.backendId), order.status])
    );
    const mapRows = (rows) => rows.map((order) => {
      const mappedOrder = mapBackendSalesOrder(order, user?.name);
      const orderId = String(mappedOrder.backendId);
      const localStatus = frontendStatusOverrides.get(`${cacheKey}:${orderId}`)
        || cachedStatusOverrides.get(orderId);
      return localStatus
        ? { ...mappedOrder, status: localStatus, frontendStatusOnly: true }
        : mappedOrder;
    });

    const showInitialProgress = orders.length === 0;
    let rows;
    if (isWarehouseViewer) {
      const [incoming, shipments] = await Promise.all([
        fetchAllPages('/api/gudang/so-masuk', authToken, { signal, concurrency: 4 }),
        fetchAllPages('/api/gudang/pengiriman?include_cancelled=1', authToken, { signal, concurrency: 4 }),
      ]);
      const byOrderId = new Map();
      shipments.forEach((shipment) => {
        const so = shipment?.sales_order || shipment?.salesOrder;
        if (!so?.id) return;
        byOrderId.set(so.id, { ...so, pengiriman_gudang: shipment });
      });
      incoming.forEach((so) => {
        if (!so?.id || byOrderId.has(so.id)) return;
        byOrderId.set(so.id, so);
      });
      rows = Array.from(byOrderId.values()).sort((a, b) => (b.id || 0) - (a.id || 0));
    } else {
      rows = await fetchAllPages('/api/sales-orders', authToken, {
        signal,
        concurrency: 4,
        onProgress: showInitialProgress
          ? (partialRows) => {
              if (!signal?.aborted && partialRows.length > 0) {
                setOrders(mapRows(partialRows));
                setSalesOrdersLoading(false);
              }
            }
          : undefined,
      });
    }

    const mappedOrders = mapRows(rows);
    setOrders(mappedOrders);
    setSalesOrdersLoading(false);
    const cacheData = { orders: mappedOrders };
    salesDataCache.set(cacheKey, cacheData);
    try {
      writePersistentCache(cacheStorageKey, cacheData);
    } catch (err) {
      console.error('Gagal menyimpan cache Penjualan:', err);
    }
    window.dispatchEvent(new CustomEvent('kiky-sales-orders-updated'));
    return mappedOrders;
  };

  useEffect(() => {
    if (!authToken) return;
    const controller = new AbortController();

    fetchBackendSalesOrders(controller.signal).catch((err) => {
      if (err?.name !== 'AbortError') {
        setSalesOrdersLoading(false);
        console.error('Gagal memuat Sales Order:', err);
        setImportNotification({
          type: 'error',
          message: err.message || 'Sales Order dari database gagal dimuat.',
        });
      }
    });

    return () => controller.abort();
  }, [authToken]);

  // Muat ulang master pelanggan & barang dari server setiap modal Buat/Edit SO dibuka
  useEffect(() => {
    if (!authToken || !canEditSales || !isCreateModalOpen) return;
    const controller = new AbortController();
    const headers = {
      Accept: 'application/json',
      Authorization: `Bearer ${authToken}`,
    };

    if (!hasCachedMasterRef.current) {
      setMasterDataLoading(true);
    }
    setMasterDataError('');

    Promise.all([
      fetch('/api/master/customers', { headers, cache: 'no-store', signal: controller.signal }),
      fetch('/api/master/barang', { headers, cache: 'no-store', signal: controller.signal }),
    ])
      .then(async ([custRes, brgRes]) => {
        const custPayload = await custRes.json().catch(() => ({}));
        const brgPayload = await brgRes.json().catch(() => ({}));

        if (!custRes.ok || !custPayload?.status || !Array.isArray(custPayload.data)) {
          throw new Error(custPayload?.message || `Gagal memuat data pelanggan (HTTP ${custRes.status}).`);
        }
        if (!brgRes.ok || !brgPayload?.status || !Array.isArray(brgPayload.data)) {
          throw new Error(brgPayload?.message || `Gagal memuat data barang (HTTP ${brgRes.status}).`);
        }

        const nextCustomers = custPayload.data;
        const nextBarang = brgPayload.data;
        setMasterCustomers(nextCustomers);
        setMasterBarang(nextBarang);
        hasCachedMasterRef.current = nextCustomers.length > 0 && nextBarang.length > 0;

        if (!editingOrderId && (nextCustomers.length > 0 || nextBarang.length > 0)) {
          setNewOrderForm((prev) => {
            const defaultCust = !prev.backendCustomerId ? nextCustomers[0] : null;
            const currentItems = Array.isArray(prev.items) && prev.items.length > 0
              ? prev.items
              : [createOrderItemFromBarang(null, '1')];
            const firstItemEmpty = !currentItems[0]?.backendBarangId && !currentItems[0]?.itemNo;
            const defaultBrg = firstItemEmpty ? nextBarang[0] : null;
            if (!defaultCust && !defaultBrg) return prev;
            return {
              ...prev,
              ...(defaultCust ? {
                backendCustomerId: String(defaultCust.id),
                customerId: defaultCust.kode_pelanggan,
                customer: defaultCust.nama_pelanggan,
                city: defaultCust.kota || 'Bandung',
              } : {}),
              ...(defaultBrg ? {
                items: [
                  createOrderItemFromBarang(defaultBrg, currentItems[0]?.quantity || '1'),
                  ...currentItems.slice(1),
                ],
              } : {}),
            };
          });
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          console.error('Gagal memuat master data:', err);
          setMasterDataError(err.message || 'Gagal memuat data pelanggan & barang dari server.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setMasterDataLoading(false);
        }
      });

    return () => controller.abort();
  }, [authToken, canEditSales, isCreateModalOpen, editingOrderId, masterRefreshTick]);

  useEffect(() => {
    if (!authToken) return undefined;
    const handleWarehouseSync = () => {
      fetchBackendSalesOrders().catch((err) => {
        if (err?.name !== 'AbortError') {
          console.error('Gagal menyegarkan Sales Order:', err);
        }
      });
    };
    window.addEventListener('kiky-warehouse-updated', handleWarehouseSync);
    return () => window.removeEventListener('kiky-warehouse-updated', handleWarehouseSync);
  }, [authToken]);

  // Sinkronisasi otomatis data barang jika user melakukan import di Gudang atau Penjualan
  useEffect(() => {
    const checkSyncedData = () => {
      if (authToken) return;
      try {
        const storedOrders = localStorage.getItem('kiky_excel_penjualan');
        if (storedOrders) {
          const parsed = JSON.parse(storedOrders);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setOrders(parsed.map((item) => ({ ...item, status: item.status || 'Pending' })));
            return;
          }
        }
        const storedBarang = localStorage.getItem('kiky_master_barang');
        if (storedBarang) {
          const parsed = JSON.parse(storedBarang);
          if (Array.isArray(parsed) && parsed.length > 0) {
            applyImportedItems(parsed);
          }
        }
      } catch (err) {
        console.error('Gagal sinkron data Excel:', err);
      }
    };

    checkSyncedData();
    window.addEventListener('kiky-excel-imported', checkSyncedData);
    return () => window.removeEventListener('kiky-excel-imported', checkSyncedData);
  }, [authToken]);

  // Handler Import Excel untuk Penjualan (Backend API + fallback client-side)
  const handleFileUpload = async (e) => {
    if (!canEditSales) return;
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase();
      if (authToken && ext !== 'xlsx' && ext !== 'xls') {
        throw new Error('Akun login hanya dapat mengimpor file .xlsx atau .xls agar data tersimpan ke database.');
      }
      if (authToken && (ext === 'xlsx' || ext === 'xls')) {
        const payload = await uploadExcelFile(
          '/api/import/sales-orders',
          file,
          authToken,
          'Gagal mengimpor file Excel ke server.'
        );

        await fetchBackendSalesOrders();
        setMasterRefreshTick((value) => value + 1);
        setCurrentPage(1);
        setImportNotification({
          type: 'success',
          message: payload.message || `Berhasil mengimpor data dari "${file.name}" ke database!`,
        });
        return;
      }

      const result = await readExcelFile(file);
      const todayInfo = getFormattedDateInfo();

      // Filter baris data yang valid (memiliki nama atau kode barang)
      const validRows = result.rows.filter((row) => {
        const getVal = (...keys) => {
          for (const k of keys) {
            for (const rowKey of Object.keys(row)) {
              if (rowKey.trim().toLowerCase() === k.toLowerCase()) {
                const v = row[rowKey];
                return typeof v === 'string' ? v.trim() : v;
              }
            }
          }
          return '';
        };

        const nama = String(getVal('NAMA', 'Nama Barang', 'Item Desc.', 'Item Desc', 'Deskripsi') || '').trim();
        const kode = String(getVal('KODE', 'Kode Barang', 'Item No.', 'Item No', 'Kode') || '').trim();

        if (kode.toUpperCase() === 'JUMLAH' || kode.toUpperCase() === 'SCHOOL') return false;
        return Boolean(nama || kode);
      });

      if (validRows.length === 0) {
        throw new Error('Tidak ada baris data barang yang valid dalam file Excel.');
      }

      // Mapping data Excel secara fleksibel ke kolom Penjualan
      const mappedOrders = validRows.map((row, idx) => {
        const getVal = (...keys) => {
          for (const k of keys) {
            for (const rowKey of Object.keys(row)) {
              if (rowKey.trim().toLowerCase() === k.toLowerCase()) {
                const v = row[rowKey];
                return typeof v === 'string' ? v.trim() : v;
              }
            }
          }
          return '';
        };

        const itemNo = String(
          getVal('Item No.', 'Item No', 'KODE', 'Kode Barang', 'Kode', 'Kd Induk', 'KDINDUK') ||
          `BRG-${idx + 1}`
        ).trim();

        const itemDesc = String(
          getVal('Item Desc.', 'Item Desc', 'NAMA', 'Nama Barang', 'Deskripsi') ||
          '-'
        ).trim();

        const customerId = String(
          getVal('Customer Id', 'Customer ID', 'CustomerId', 'ID Pelanggan', 'Cust Id', 'Cust ID') ||
          `CUST-${String(idx + 1).padStart(3, '0')}`
        ).trim();

        const customerName = String(
          getVal('Customer Name', 'Customer', 'Nama Pelanggan', 'Toko', 'Pelanggan') ||
          'Cabang Bandung'
        ).trim();

        const city = String(
          getVal('Kota', 'City', 'Kabupaten', 'Lokasi') ||
          'Bandung'
        ).trim();

        const invoice = String(
          getVal('Invoice', 'No. Invoice', 'No Invoice', 'No. SO', 'SO', 'No') ||
          `SO-2026-${String(idx + 1).padStart(3, '0')}`
        ).trim();

        const month = String(
          getVal('Month', 'Bulan') ||
          todayInfo.month
        ).trim();

        const detailDate = String(
          getVal('Detail Date', 'Date', 'Tanggal', 'Tgl') ||
          todayInfo.detailDate
        ).trim();

        const salesman = String(
          getVal('Salesman', 'Salesperson', 'Sales', 'Nama Sales') ||
          (idx % 2 === 0 ? 'Andi Wijaya' : 'Rina Kusuma')
        ).trim();

        const rawQty = getVal('Quantity', 'Qty', 'JUMLAH', 'Jumlah', 'Jumlah Box');
        const quantity =
          rawQty !== '' && !isNaN(Number(rawQty)) && Number(rawQty) > 0
            ? Math.round(Number(rawQty))
            : (idx < 5 ? 100 : 10);

        const rawCarton = getVal('Carton', 'BOX', 'Box', 'Karton');
        const carton =
          rawCarton !== '' && !isNaN(Number(rawCarton)) && Number(rawCarton) > 0
            ? Math.round(Number(rawCarton))
            : Math.max(1, Math.round(quantity / 10));

        const status = String(
          getVal('Status', 'Status Penjualan', 'Order Status') ||
          'Pending'
        ).trim();

        return {
          id: invoice,
          customerId,
          customer: customerName,
          city,
          invoice,
          month,
          detailDate,
          salesman,
          itemNo,
          itemDesc,
          quantity,
          carton,
          status,
        };
      });

      setOrders(mappedOrders);
      setCurrentPage(1);

      // Simpan ke storage dan kirim event agar modul lain (Gudang) sinkron
      try {
        localStorage.setItem('kiky_excel_penjualan', JSON.stringify(mappedOrders));
        window.dispatchEvent(new CustomEvent('kiky-excel-imported', { detail: mappedOrders }));
      } catch (e) {
        console.error(e);
      }

      setImportNotification({
        type: 'success',
        message: `Berhasil mengimpor ${mappedOrders.length} data barang dari "${file.name}" ke penjualan!`,
      });
    } catch (err) {
      console.error('Error saat membaca Excel:', err);
      setImportNotification({
        type: 'error',
        message: err.message || 'Gagal membaca file Excel. Pastikan format file sesuai.',
      });
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setTimeout(() => setImportNotification(null), 5000);
    }
  };

  const handleBarangUpload = async (e) => {
    if (!authToken || !canEditSales) return;
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImportingBarang(true);
    setMasterDataError('');
    setCreateOrderError('');
    try {
      const payload = await uploadExcelFile(
        '/api/import/barang',
        file,
        authToken,
        'Gagal mengimpor master barang.'
      );
      setMasterRefreshTick((value) => value + 1);
      setImportNotification({
        type: 'success',
        message: payload.message || `Master barang dari "${file.name}" berhasil diimpor.`,
      });
      setTimeout(() => setImportNotification(null), 4000);
    } catch (err) {
      setCreateOrderError(err.message || 'Gagal mengimpor master barang.');
    } finally {
      setIsImportingBarang(false);
      if (barangFileInputRef.current) barangFileInputRef.current.value = '';
    }
  };

  // Buka dialog Buat Baru: No. Invoice, No. PO, dan No. Surat Jalan diisi manual oleh user.
  const handleOpenCreateModal = () => {
    if (!canEditSales) return;
    setEditingOrderId(null);

    const autoCustId = `CUST-${String(orders.length + 1).padStart(3, '0')}`;
    const { isoDate, month, detailDate } = getFormattedDateInfo();
    const defaultCust = masterCustomers[0] || null;
    const defaultBrg = masterBarang[0] || null;

    setNewOrderForm({
      backendCustomerId: defaultCust ? String(defaultCust.id) : '',
      customerId: defaultCust ? defaultCust.kode_pelanggan : autoCustId,
      customer: defaultCust ? defaultCust.nama_pelanggan : '',
      city: defaultCust?.kota || 'Bandung',
      invoice: '',
      noPo: '',
      rawDate: isoDate,
      month,
      detailDate,
      salesman: user?.name || 'Andi Wijaya',
      items: [createOrderItemFromBarang(defaultBrg, '1')],
      noSuratJalan: '',
      isiSuratJalan: '',
      status: 'Pending',
    });
    setCreateOrderError('');
    setIsCreateModalOpen(true);
  };

  const handleOpenDetailModal = async (order) => {
    setDetailOrder(order);
    if (!authToken || !order?.backendId || isWarehouseViewer) return;
    setDetailLoading(true);
    try {
      const response = await fetch(`/api/sales-orders/${order.backendId}`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
      });
      const payload = await response.json().catch(() => ({}));
      if (response.ok && payload?.status && payload?.data) {
        const freshMapped = mapBackendSalesOrder(payload.data, user?.name);
        setDetailOrder(freshMapped);
      }
    } catch (error) {
      console.error('Gagal memuat detail Sales Order:', error);
    } finally {
      setDetailLoading(false);
    }
  };

  const canOrderBeEdited = (order) => {
    if (!canEditSales || !order?.backendId) return false;
    if (order.backendStatus === 'Cancelled' || order.status === 'Batal') return false;
    if (order.hasWarehouseAction) return false;
    return Array.isArray(order.details) && order.details.length >= 1;
  };

  const handleOpenEditModal = (order) => {
    const details = Array.isArray(order.details) ? order.details : [];
    if (!canOrderBeEdited(order)) {
      setImportNotification({
        type: 'error',
        message: 'Sales Order yang sudah dibatalkan atau diproses oleh petugas Gudang tidak dapat diedit.',
      });
      return;
    }
    if (!order.backendCustomerId || details.some((d) => !d?.backendBarangId)) {
      setImportNotification({
        type: 'error',
        message: 'Data pelanggan atau barang tidak lengkap sehingga Sales Order ini tidak dapat diedit.',
      });
      return;
    }

    setEditingOrderId(String(order.backendId));
    setNewOrderForm({
      backendCustomerId: order.backendCustomerId,
      customerId: order.customerId,
      customer: order.customer,
      city: order.city || 'Bandung',
      invoice: order.invoice,
      noPo: order.noPo || '',
      rawDate: order.rawDate,
      month: order.month,
      detailDate: order.detailDate,
      salesman: order.salesman,
      items: details.map((detail, idx) => ({
        rowKey: `edit-${detail.detailId || idx}-${detail.backendBarangId}`,
        backendBarangId: String(detail.backendBarangId),
        itemNo: detail.itemNo || '',
        itemDesc: detail.itemDesc || '',
        quantity: String(detail.quantity || ''),
        carton: String(detail.carton ?? ''),
        pack: String(detail.pack ?? ''),
        harga: String(detail.harga || ''),
      })),
      noSuratJalan: order.noSuratJalan || '',
      isiSuratJalan: order.isiSuratJalan || '',
      status: order.status,
    });
    setCreateOrderError('');
    setIsCreateModalOpen(true);
  };

  useEffect(() => {
    if (!isCustomerModalOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSavingCustomer) {
        setIsCustomerModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCustomerModalOpen, isSavingCustomer]);

  const handleOpenCustomerModal = (customer = null) => {
    setCustomerModalError('');
    setEditingCustomerId(customer ? String(customer.id) : null);
    setCustomerForm(customer ? {
      kode_pelanggan: customer.kode_pelanggan || '',
      nama_pelanggan: customer.nama_pelanggan || '',
      alamat: customer.alamat || '',
      kota: customer.kota || '',
      no_telepon: customer.no_telepon || '',
      email: customer.email || '',
    } : {
      kode_pelanggan: '',
      nama_pelanggan: '',
      alamat: '',
      kota: '',
      no_telepon: '',
      email: '',
    });
    setIsCustomerModalOpen(true);
  };

  const handleSaveCustomer = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!authToken || isSavingCustomer) return;
    setCustomerModalError('');

    const cleanName = customerForm.nama_pelanggan.trim();
    if (!cleanName) {
      setCustomerModalError('Nama pelanggan wajib diisi.');
      return;
    }

    const requestBody = {
      kode_pelanggan: customerForm.kode_pelanggan.trim() || null,
      nama_pelanggan: cleanName,
      alamat: customerForm.alamat.trim() || null,
      kota: customerForm.kota.trim() || null,
      no_telepon: customerForm.no_telepon.trim() || null,
      email: customerForm.email.trim() || null,
    };

    setIsSavingCustomer(true);
    try {
      const response = await fetch(
        editingCustomerId ? `/api/master/customers/${editingCustomerId}` : '/api/master/customers',
        {
          method: editingCustomerId ? 'PUT' : 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(requestBody),
        }
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.status || !payload.data) {
        const validationMessage = payload.errors ? Object.values(payload.errors).flat()[0] : null;
        throw new Error(validationMessage || payload.message || 'Data pelanggan gagal disimpan.');
      }

      const savedCustomer = payload.data;
      setMasterCustomers((current) => {
        const next = editingCustomerId
          ? current.map((customer) => String(customer.id) === editingCustomerId ? savedCustomer : customer)
          : [...current, savedCustomer];
        return [...next].sort((a, b) => String(a.nama_pelanggan || '').localeCompare(String(b.nama_pelanggan || '')));
      });
      setNewOrderForm((current) => ({
        ...current,
        backendCustomerId: String(savedCustomer.id),
        customerId: savedCustomer.kode_pelanggan,
        customer: savedCustomer.nama_pelanggan,
        city: savedCustomer.kota || 'Bandung',
      }));
      setIsCustomerModalOpen(false);
      setCustomerModalError('');
      setImportNotification({
        type: 'success',
        message: payload.message || 'Data pelanggan berhasil disimpan ke database.',
      });
      setTimeout(() => setImportNotification(null), 4000);
    } catch (error) {
      const message = error.message || 'Data pelanggan gagal disimpan.';
      setCustomerModalError(message);
      setImportNotification({ type: 'error', message });
    } finally {
      setIsSavingCustomer(false);
    }
  };

  const findBarangForItem = (item) => (
    item.backendBarangId
      ? masterBarang.find((b) => String(b.id) === String(item.backendBarangId))
      : masterBarang.find(
          (b) =>
            (item.itemNo && String(b.kode_barang).toLowerCase() === item.itemNo.trim().toLowerCase()) ||
            (item.itemDesc && String(b.nama_barang).toLowerCase() === item.itemDesc.trim().toLowerCase())
        )
  );

  const handleAddOrderItem = () => {
    setNewOrderForm((prev) => ({
      ...prev,
      items: [...(prev.items || []), createOrderItemFromBarang(null, '1')],
    }));
  };

  const handleRemoveOrderItem = (rowKey) => {
    setNewOrderForm((prev) => {
      const current = prev.items || [];
      if (current.length <= 1) return prev;
      return {
        ...prev,
        items: current.filter((item) => item.rowKey !== rowKey),
      };
    });
  };

  const handleUpdateOrderItem = (rowKey, updater) => {
    setNewOrderForm((prev) => ({
      ...prev,
      items: (prev.items || []).map((item) => (item.rowKey === rowKey ? updater(item) : item)),
    }));
  };

  // Simpan Sales Order baru atau perubahan SO yang masih dapat diedit.
  const handleCreateOrder = async (e) => {
    e.preventDefault();
    if (!canEditSales || isSubmittingOrder) return;
    setCreateOrderError('');

    const trimmedInvoice = String(newOrderForm.invoice || '').trim();
    if (!trimmedInvoice) {
      setCreateOrderError('No. Invoice / SO wajib diisi secara manual oleh bagian penjualan.');
      return;
    }

    const orderItems = Array.isArray(newOrderForm.items) ? newOrderForm.items : [];
    if (orderItems.length === 0) {
      setCreateOrderError('Minimal harus ada 1 barang dalam Sales Order.');
      return;
    }

    const matchedCustomer = newOrderForm.backendCustomerId
      ? masterCustomers.find((c) => String(c.id) === String(newOrderForm.backendCustomerId))
      : masterCustomers.find(
          (c) =>
            (newOrderForm.customerId && String(c.kode_pelanggan).toLowerCase() === newOrderForm.customerId.trim().toLowerCase()) ||
            (newOrderForm.customer && String(c.nama_pelanggan).toLowerCase() === newOrderForm.customer.trim().toLowerCase())
        );

    const resolvedCustomerId = newOrderForm.backendCustomerId || (matchedCustomer ? String(matchedCustomer.id) : '');

    if (authToken) {
      if (!resolvedCustomerId) {
        const detailMessage = masterDataLoading
          ? 'Data pelanggan & barang masih dimuat dari server. Tunggu sebentar lalu coba simpan kembali.'
          : masterCustomers.length === 0
            ? 'Data master pelanggan di database masih kosong. Silakan klik "Tambah pelanggan" terlebih dahulu.'
            : 'Pilih pelanggan dari daftar dropdown agar Sales Order tersimpan ke database.';
        setCreateOrderError(detailMessage);
        return;
      }

      if (masterBarang.length === 0) {
        setCreateOrderError('Data master barang di database masih kosong atau gagal dimuat. Pastikan seeder/import barang sudah ada di server.');
        return;
      }

      const resolvedDetails = [];
      const seenBarangIds = new Set();

      for (let idx = 0; idx < orderItems.length; idx += 1) {
        const row = orderItems[idx];
        const rowNum = idx + 1;
        const selectedBrg = findBarangForItem(row);
        const resolvedBarangId = row.backendBarangId || (selectedBrg ? String(selectedBrg.id) : '');

        if (!resolvedBarangId) {
          setCreateOrderError(`Barang #${rowNum}: Pilih barang dari daftar dropdown atau ketik kode barang yang valid.`);
          return;
        }

        if (seenBarangIds.has(resolvedBarangId)) {
          setCreateOrderError(`Barang #${rowNum} (${selectedBrg?.nama_barang || row.itemNo}) sudah dipilih di baris lain. Ubah jumlah di satu baris atau pilih barang yang berbeda.`);
          return;
        }
        seenBarangIds.add(resolvedBarangId);

        const qtyVal = roundMetric(row.quantity);
        if (!(qtyVal > 0)) {
          setCreateOrderError(`Barang #${rowNum}: Quantity (PCS) harus lebih dari 0.`);
          return;
        }

        const effectiveHarga = row.harga !== '' ? Number(row.harga) : Number(selectedBrg?.harga || 0);
        if (!(effectiveHarga > 0)) {
          setCreateOrderError(`Barang #${rowNum}: Harga barang belum tersedia. Isi kolom Harga / PCS (> 0).`);
          return;
        }

        const { packPerCarton, isiPerPack } = getBarangPackaging(selectedBrg);
        const packVal = row.pack !== '' && Number(row.pack) >= 0
          ? roundMetric(row.pack)
          : roundMetric(qtyVal / isiPerPack);
        const cartonVal = row.carton !== '' && Number(row.carton) >= 0
          ? roundMetric(row.carton)
          : roundMetric(packVal / packPerCarton);

        resolvedDetails.push({
          barang_id: Number(resolvedBarangId),
          quantity: qtyVal,
          satuan: 'pcs',
          carton: cartonVal,
          pack: packVal,
          harga: effectiveHarga,
        });
      }

      setIsSubmittingOrder(true);
      try {
        const requestedInitialStatus = newOrderForm.status || 'Pending';
        const keteranganValue = serializeSuratJalanNotes(
          newOrderForm.noSuratJalan,
          newOrderForm.isiSuratJalan
        );

        const bodyPayload = {
          nomor_so: trimmedInvoice,
          no_po: String(newOrderForm.noPo || '').trim() || null,
          tanggal_so: newOrderForm.rawDate,
          customer_id: Number(resolvedCustomerId),
          ...(keteranganValue ? { keterangan: keteranganValue } : {}),
          details: resolvedDetails,
        };

        const isEditing = Boolean(editingOrderId);
        const response = await fetch(isEditing ? `/api/sales-orders/${editingOrderId}` : '/api/sales-orders', {
          method: isEditing ? 'PUT' : 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(bodyPayload),
        });

        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.status) {
          const validationMsg = payload.errors
            ? Object.values(payload.errors).flat()[0]
            : null;
          throw new Error(validationMsg || payload.message || 'Gagal menyimpan Sales Order ke server.');
        }

        let finalOrderPayload = payload.data;
        let initialStatusSynced = true;
        if (!isEditing && requestedInitialStatus !== 'Pending' && payload.data?.id) {
          if (requestedInitialStatus === 'Batal') {
            const cancelRes = await fetch(`/api/sales-orders/${payload.data.id}/cancel`, {
              method: 'PATCH',
              headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${authToken}`,
              },
            });
            const cancelPayload = await cancelRes.json().catch(() => ({}));
            if (cancelRes.ok && cancelPayload?.status && cancelPayload?.data) {
              finalOrderPayload = cancelPayload.data;
            } else {
              initialStatusSynced = false;
            }
          } else if (requestedInitialStatus !== 'Retur') {
            const statusRes = await fetch(`/api/sales-orders/${payload.data.id}/status`, {
              method: 'PATCH',
              headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
                Authorization: `Bearer ${authToken}`,
              },
              body: JSON.stringify({ status: requestedInitialStatus }),
            });
            const statusPayload = await statusRes.json().catch(() => ({}));
            if (statusRes.ok && statusPayload?.status && statusPayload?.data) {
              finalOrderPayload = statusPayload.data;
            } else {
              initialStatusSynced = false;
            }
          } else {
            initialStatusSynced = false;
          }
        }

        const backendOrder = mapBackendSalesOrder(finalOrderPayload, user?.name);
        const mappedOrder = isEditing || initialStatusSynced
          ? backendOrder
          : {
              ...backendOrder,
              status: requestedInitialStatus,
              ...(requestedInitialStatus === 'Terkirim (Lunas)'
                ? { paymentStatus: 'Lunas' }
                : requestedInitialStatus === 'Terkirim (Belum Lunas)'
                  ? { paymentStatus: 'Belum_Lunas' }
                  : {}),
              frontendStatusOnly: true,
            };
        if (!isEditing && mappedOrder.frontendStatusOnly && mappedOrder.backendId) {
          frontendStatusOverrides.set(`${cacheKey}:${mappedOrder.backendId}`, requestedInitialStatus);
        }
        setOrders((prev) => {
          const nextOrders = isEditing
            ? prev.map((order) => String(order.backendId) === editingOrderId ? mappedOrder : order)
            : [mappedOrder, ...prev];
          const cacheData = { orders: nextOrders };
          salesDataCache.set(cacheKey, cacheData);
          try {
            writePersistentCache(cacheStorageKey, cacheData);
          } catch (cacheErr) {
            console.error('Gagal memperbarui cache Penjualan:', cacheErr);
          }
          return nextOrders;
        });
        setSalesOrdersLoading(false);
        window.dispatchEvent(new CustomEvent('kiky-sales-orders-updated'));
        setActiveTab('Semua penjualan');
        setSelectedDateFilter('');
        setSalespersonFilter('Semua');
        setWarehouseStatusFilter('Semua');
        setSearchQuery('');
        setCurrentPage(1);
        setIsCreateModalOpen(false);
        setEditingOrderId(null);
        setImportNotification({
          type: 'success',
          message: isEditing
            ? `Sales order "${mappedOrder.invoice}" berhasil diperbarui di database.`
            : initialStatusSynced
              ? `Sales order "${mappedOrder.invoice}" (${mappedOrder.customer}) berhasil disimpan ke database!`
              : `Sales order "${mappedOrder.invoice}" tersimpan. Status ${requestedInitialStatus} hanya diperbarui di frontend.`,
        });
        setTimeout(() => setImportNotification(null), 4000);
        return;
      } catch (err) {
        setCreateOrderError(err.message || 'Gagal menyimpan Sales Order ke server.');
        return;
      } finally {
        setIsSubmittingOrder(false);
      }
    }

    if (!newOrderForm.customer.trim()) {
      alert('Nama pelanggan / customer wajib diisi!');
      return;
    }

    const mappedLocalDetails = orderItems
      .filter((row) => row.itemNo.trim() || row.itemDesc.trim() || Number(row.quantity) > 0)
      .map((row) => {
        const qtyVal = roundMetric(row.quantity);
        const cartonVal = row.carton !== '' && !Number.isNaN(Number(row.carton)) ? roundMetric(row.carton) : 0;
        const packVal = row.pack !== '' && !Number.isNaN(Number(row.pack)) ? roundMetric(row.pack) : 0;
        const hargaVal = row.harga !== '' && !Number.isNaN(Number(row.harga)) ? Number(row.harga) : 0;
        return {
          itemNo: row.itemNo.trim() || '-',
          itemDesc: row.itemDesc.trim() || '-',
          quantity: qtyVal,
          carton: cartonVal,
          pack: packVal,
          harga: hargaVal,
          subtotal: roundMetric(qtyVal * hargaVal),
        };
      });

    if (mappedLocalDetails.length === 0 || mappedLocalDetails.some((d) => !(d.quantity > 0))) {
      setCreateOrderError('Setiap barang harus memiliki nama/kode dan Quantity lebih dari 0.');
      return;
    }

    const totalQty = roundMetric(mappedLocalDetails.reduce((s, d) => s + d.quantity, 0));
    const totalCarton = roundMetric(mappedLocalDetails.reduce((s, d) => s + d.carton, 0));
    const totalPack = roundMetric(mappedLocalDetails.reduce((s, d) => s + d.pack, 0));
    const totalAmount = roundMetric(mappedLocalDetails.reduce((s, d) => s + d.subtotal, 0));
    const firstDetail = mappedLocalDetails[0];
    const todayInfo = getFormattedDateInfo(newOrderForm.rawDate || new Date());

    const createdOrder = {
      id: trimmedInvoice,
      customerId: newOrderForm.customerId.trim() || `CUST-${String(orders.length + 1).padStart(3, '0')}`,
      customer: newOrderForm.customer.trim(),
      city: newOrderForm.city.trim() || 'Bandung',
      invoice: trimmedInvoice,
      noPo: String(newOrderForm.noPo || '').trim(),
      rawDate: todayInfo.isoDate,
      month: newOrderForm.month.trim() || todayInfo.month,
      detailDate: newOrderForm.detailDate.trim() || todayInfo.detailDate,
      salesman: newOrderForm.salesman.trim() || user?.name || 'Andi Wijaya',
      details: mappedLocalDetails,
      itemNo: mappedLocalDetails.map((d) => d.itemNo).filter((v) => v && v !== '-').join(', ') || '-',
      itemDesc: mappedLocalDetails.length > 1
        ? `${firstDetail.itemDesc} (+${mappedLocalDetails.length - 1} item)`
        : firstDetail.itemDesc,
      quantity: totalQty,
      carton: totalCarton,
      pack: totalPack,
      salesAmount: totalAmount,
      noSuratJalan: newOrderForm.noSuratJalan.trim(),
      isiSuratJalan: newOrderForm.isiSuratJalan.trim(),
      keterangan: serializeSuratJalanNotes(newOrderForm.noSuratJalan, newOrderForm.isiSuratJalan) || '',
      status: newOrderForm.status || 'Pending',
    };

    const updated = [createdOrder, ...orders];
    setOrders(updated);
    setActiveTab('Semua penjualan');
    setSelectedDateFilter('');
    setSalespersonFilter('Semua');
    setWarehouseStatusFilter('Semua');
    setSearchQuery('');
    setCurrentPage(1);
    setIsCreateModalOpen(false);

    try {
      localStorage.setItem('kiky_excel_penjualan', JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('kiky-excel-imported', { detail: updated }));
    } catch (err) {
      console.error(err);
    }

    setImportNotification({
      type: 'success',
      message: `Sales order "${createdOrder.invoice}" (${createdOrder.customer}) berhasil ditambahkan!`,
    });
    setTimeout(() => setImportNotification(null), 4000);
  };

  const applyLocalReturnStatus = (targetOrder, returnSummary) => {
    if (!targetOrder) return;
    const totalReturned = (returnSummary?.items || []).reduce(
      (sum, item) => sum + Number(item.quantity_layak_pcs || 0) + Number(item.quantity_rusak_pcs || 0),
      0
    );
    const updated = orders.map((item) => {
      if (item.invoice !== targetOrder.invoice) return item;
      return {
        ...item,
        status: 'Retur',
        ...(authToken ? { frontendStatusOnly: true } : {}),
      };
    });
    if (authToken && targetOrder.backendId) {
      frontendStatusOverrides.set(`${cacheKey}:${targetOrder.backendId}`, 'Retur');
    }
    setOrders(updated);
    if (!authToken) {
      try {
        localStorage.setItem('kiky_excel_penjualan', JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('kiky-excel-imported', { detail: updated }));
      } catch (error) {
        console.error('Gagal menyimpan retur frontend:', error);
      }
    }
    setReturnTargetOrder(null);
    setImportNotification({
      type: 'success',
      message: `Retur ${targetOrder.invoice} (${totalReturned} pcs) dicatat di tampilan frontend.`,
    });
    setTimeout(() => setImportNotification(null), 4000);
  };

  // Mengubah status di Penjualan; aksi Batal ke backend disinkronkan via endpoint cancel.
  const handleStatusChange = async (invoice, nextStatus) => {
    if (!canEditSales) return;
    const targetOrder = orders.find((item) => item.invoice === invoice);

    if (nextStatus === 'Retur' && targetOrder) {
      setReturnTargetOrder(targetOrder);
      return;
    }

    if (authToken && nextStatus === 'Batal' && targetOrder?.backendId) {
      try {
        const response = await fetch(`/api/sales-orders/${targetOrder.backendId}/cancel`, {
          method: 'PATCH',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.status) {
          throw new Error(payload.message || 'Sales Order tidak dapat dibatalkan.');
        }
        frontendStatusOverrides.delete(`${cacheKey}:${targetOrder.backendId}`);
        await fetchBackendSalesOrders();
        setImportNotification({
          type: 'success',
          message: payload.message || `Sales Order ${invoice} berhasil dibatalkan.`,
        });
      } catch (error) {
        setImportNotification({
          type: 'error',
          message: error.message || `Gagal membatalkan Sales Order ${invoice}.`,
        });
      }
      setTimeout(() => setImportNotification(null), 5000);
      return;
    }

    if (authToken && targetOrder?.backendId) {
      try {
        const response = await fetch(`/api/sales-orders/${targetOrder.backendId}/status`, {
          method: 'PATCH',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ status: nextStatus }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.status || !payload.data) {
          const validationMsg = payload?.errors ? Object.values(payload.errors).flat()[0] : null;
          throw new Error(validationMsg || payload?.message || `Gagal mengubah status ${invoice}.`);
        }

        frontendStatusOverrides.delete(`${cacheKey}:${targetOrder.backendId}`);
        const mappedOrder = mapBackendSalesOrder(payload.data, user?.name);
        setOrders((prev) => {
          const nextOrders = prev.map((item) =>
            String(item.backendId) === String(targetOrder.backendId) ? mappedOrder : item
          );
          const cacheData = { orders: nextOrders };
          salesDataCache.set(cacheKey, cacheData);
          try {
            writePersistentCache(cacheStorageKey, cacheData);
          } catch (cacheErr) {
            console.error('Gagal memperbarui cache Penjualan:', cacheErr);
          }
          return nextOrders;
        });
        window.dispatchEvent(new CustomEvent('kiky-sales-orders-updated'));
        setImportNotification({
          type: 'success',
          message: `Status ${invoice} berhasil disimpan ke database (${mappedOrder.status}).`,
        });
      } catch (error) {
        setImportNotification({
          type: 'error',
          message: error.message || `Gagal memperbarui status Sales Order ${invoice}.`,
        });
      }
      setTimeout(() => setImportNotification(null), 4000);
      return;
    }

    const updated = orders.map((item) => {
      if (item.invoice !== invoice) return item;
      const paymentStatus = nextStatus === 'Terkirim (Lunas)'
        ? 'Lunas'
        : nextStatus === 'Terkirim (Belum Lunas)'
          ? 'Belum_Lunas'
          : item.paymentStatus;
      return {
        ...item,
        status: nextStatus,
        ...(authToken ? { frontendStatusOnly: true } : {}),
        ...(paymentStatus ? { paymentStatus } : {}),
      };
    });
    const changedOrder = updated.find((item) => item.invoice === invoice);
    if (authToken && changedOrder?.backendId) {
      frontendStatusOverrides.set(`${cacheKey}:${changedOrder.backendId}`, nextStatus);
    }
    setOrders(updated);

    if (!authToken) {
      try {
        localStorage.setItem('kiky_excel_penjualan', JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('kiky-excel-imported', { detail: updated }));
      } catch (error) {
        console.error('Gagal menyimpan status frontend:', error);
      }
    }

    setImportNotification({
      type: 'success',
      message: authToken
        ? `Status ${invoice} diubah ke ${nextStatus} di frontend saja; belum tersimpan ke database.`
        : `Status ${invoice} diubah ke ${nextStatus}.`,
    });
    setTimeout(() => setImportNotification(null), 5000);
  };

  const handlePaymentStatusChange = async (order, nextStatus) => {
    if (!authToken || !canEditSales || !order.backendId) return;
    try {
      const response = await fetch(`/api/sales-orders/${order.backendId}/payment-status`, {
        method: 'PATCH',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ status_pembayaran: nextStatus }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.status) {
        const validationMsg = payload.errors ? Object.values(payload.errors).flat()[0] : null;
        throw new Error(validationMsg || payload.message || 'Gagal memperbarui status pembayaran.');
      }

      setOrders((previous) => {
        const nextOrders = previous.map((item) => {
          if (String(item.backendId) !== String(order.backendId) && item.invoice !== order.invoice) return item;
          return {
            ...item,
            paymentStatus: nextStatus,
            status: item.frontendStatusOnly
              ? item.status
              : item.backendStatus === 'Selesai' || item.backendShipmentStatus === 'Selesai'
                ? 'Selesai'
                : item.backendShipmentStatus === 'Diperjalanan'
                  ? `Terkirim (${nextStatus === 'Lunas' ? 'Lunas' : 'Belum Lunas'})`
                  : item.status,
          };
        });
        const cacheData = { orders: nextOrders };
        salesDataCache.set(cacheKey, cacheData);
        try {
          writePersistentCache(cacheStorageKey, cacheData);
        } catch (cacheErr) {
          console.error('Gagal memperbarui cache pembayaran Penjualan:', cacheErr);
        }
        return nextOrders;
      });
      setDetailOrder((prev) =>
        prev && String(prev.backendId) === String(order.backendId)
          ? { ...prev, paymentStatus: nextStatus }
          : prev
      );
      window.dispatchEvent(new CustomEvent('kiky-sales-orders-updated'));
      setImportNotification({ type: 'success', message: `Status pembayaran ${order.invoice} diperbarui.` });
      setTimeout(() => setImportNotification(null), 4000);
    } catch (error) {
      setImportNotification({ type: 'error', message: error.message || 'Status pembayaran gagal diperbarui.' });
      setTimeout(() => setImportNotification(null), 5000);
    }
  };

  useEffect(() => {
    if (!deleteTargetOrder) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isDeletingOrder) {
        setDeleteTargetOrder(null);
        setDeleteOrderError('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteTargetOrder, isDeletingOrder]);

  const handleRequestDeleteOrder = (order) => {
    if (!canEditSales || !order) return;
    setDeleteOrderError('');
    setDeleteTargetOrder(order);
  };

  const handleConfirmDeleteOrder = async () => {
    if (!canEditSales || !deleteTargetOrder || isDeletingOrder) return;
    const target = deleteTargetOrder;

    setIsDeletingOrder(true);
    setDeleteOrderError('');

    try {
      if (authToken && target.backendId) {
        const response = await fetch(`/api/sales-orders/${target.backendId}`, {
          method: 'DELETE',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.status) {
          throw new Error(payload.message || `Gagal menghapus Sales Order ${target.invoice}.`);
        }
        frontendStatusOverrides.delete(`${cacheKey}:${target.backendId}`);
      }

      setOrders((previous) => {
        const nextOrders = previous.filter((item) => {
          if (target.backendId && item.backendId) {
            return String(item.backendId) !== String(target.backendId);
          }
          return item.invoice !== target.invoice;
        });

        if (authToken) {
          const cacheData = { orders: nextOrders };
          salesDataCache.set(cacheKey, cacheData);
          try {
            writePersistentCache(cacheStorageKey, cacheData);
          } catch (cacheErr) {
            console.error('Gagal memperbarui cache setelah hapus Sales Order:', cacheErr);
          }
        } else {
          try {
            localStorage.setItem('kiky_excel_penjualan', JSON.stringify(nextOrders));
            window.dispatchEvent(new CustomEvent('kiky-excel-imported', { detail: nextOrders }));
          } catch (storageErr) {
            console.error('Gagal memperbarui localStorage setelah hapus Sales Order:', storageErr);
          }
        }

        return nextOrders;
      });

      setDetailOrder((prev) => {
        if (!prev) return prev;
        if (target.backendId && prev.backendId) {
          return String(prev.backendId) === String(target.backendId) ? null : prev;
        }
        return prev.invoice === target.invoice ? null : prev;
      });

      window.dispatchEvent(new CustomEvent('kiky-sales-orders-updated'));
      setDeleteTargetOrder(null);
      setImportNotification({
        type: 'success',
        message: authToken
          ? `Sales Order ${target.invoice} berhasil dihapus dari database.`
          : `Sales Order ${target.invoice} berhasil dihapus.`,
      });
      setTimeout(() => setImportNotification(null), 4000);
    } catch (error) {
      setDeleteOrderError(error.message || `Gagal menghapus Sales Order ${target.invoice}.`);
    } finally {
      setIsDeletingOrder(false);
    }
  };

  // Ekspor Data ke Excel (.xlsx)
  const handleExportExcel = () => {
    if (!orders || orders.length === 0) {
      setImportNotification({
        type: 'error',
        message: 'Tidak ada data penjualan yang dapat diekspor.',
      });
      setTimeout(() => setImportNotification(null), 3000);
      return;
    }

    const targetData = filteredOrders.length > 0 ? filteredOrders : orders;

    const exportRows = targetData.map((o) => ({
      'Customer Id': o.customerId || '-',
      'Customer Name': o.customer || '-',
      'Kota': o.city || '-',
      'Invoice': o.invoice || '-',
      'No. PO': o.noPo || '-',
      'Month': o.month || '-',
      'Detail Date': o.detailDate || '-',
      'Salesman': o.salesman || '-',
      'Item No.': o.itemNo || '-',
      'Item Desc.': o.itemDesc || '-',
      'Quantity': o.quantity !== '' && !isNaN(Number(o.quantity)) ? Number(o.quantity) : (o.quantity || '-'),
      'Carton': o.carton !== '' && !isNaN(Number(o.carton)) ? Number(o.carton) : (o.carton || '-'),
      'Pack': o.pack !== undefined && o.pack !== '' && !isNaN(Number(o.pack)) ? Number(o.pack) : '-',
      'Sales Amount': o.salesAmount !== undefined && Number(o.salesAmount) > 0 ? Number(o.salesAmount) : '-',
      'Item Price': o.itemPrice !== undefined && Number(o.itemPrice) > 0 ? Number(o.itemPrice) : '-',
      'Status': o.status || 'Pending',
      'Status Gudang': getWarehouseStatusFromSalesOrder(o).stage,
      'No. Surat Jalan': o.noSuratJalan || '-',
      'Isi Surat Jalan': o.isiSuratJalan || '-',
    }));

    const dateStr = getFormattedDateInfo().isoDate;
    const fileName = `Data_Penjualan_KIKY_${dateStr}.xlsx`;

    try {
      exportToExcel(exportRows, fileName, 'Penjualan KIKY');
      setImportNotification({
        type: 'success',
        message: `Berhasil mengekspor ${exportRows.length} data penjualan ke file "${fileName}"!`,
      });
    } catch (err) {
      console.error(err);
      setImportNotification({
        type: 'error',
        message: 'Gagal mengekspor file Excel: ' + (err.message || 'Terjadi kesalahan sistem'),
      });
    }
    setTimeout(() => setImportNotification(null), 4000);
  };

  const salespersonOptions = useMemo(() => {
    const names = Array.from(
      new Set(orders.map((order) => order.salesman).filter((name) => name && name !== '-'))
    );
    return names.sort((a, b) => a.localeCompare(b, 'id'));
  }, [orders]);

  const customerSelectOptions = useMemo(
    () =>
      masterCustomers.map((c) => ({
        value: String(c.id),
        label: `${c.nama_pelanggan} (${c.kode_pelanggan})`,
        subLabel: [c.kota, c.alamat].filter(Boolean).join(' · ') || undefined,
        searchText: `${c.nama_pelanggan || ''} ${c.kode_pelanggan || ''} ${c.kota || ''}`,
      })),
    [masterCustomers]
  );

  const barangSelectOptions = useMemo(
    () =>
      masterBarang.map((b) => ({
        value: String(b.id),
        label: `${b.kode_barang} - ${b.nama_barang}`,
        subLabel: [
          b.gudang || null,
          b.lokasi_rak ? `Rak ${b.lokasi_rak}` : null,
          b.harga ? `Rp ${Number(b.harga).toLocaleString('id-ID')}` : null,
        ]
          .filter(Boolean)
          .join(' · ') || undefined,
        searchText: `${b.kode_barang || ''} ${b.nama_barang || ''} ${b.gudang || ''} ${b.lokasi_rak || ''}`,
      })),
    [masterBarang]
  );

  // Filter & Urutkan Sales Order berdasarkan Tab Status, Salesperson, Status Gudang, Pencarian, & Kalender
  const filteredOrders = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    const matched = orders.filter((order) => {
      const orderStatus = order.status || 'Pending';
      const warehouseInfo = getWarehouseStatusFromSalesOrder(order);
      const matchesTab =
          activeTab === 'Semua penjualan' ||
          orderStatus === activeTab ||
          (activeTab === 'Selesai' && order.backendStatus === 'Selesai');

      const matchesDate =
        !selectedDateFilter ||
        (order.rawDate && /^\d{4}-\d{2}-\d{2}$/.test(order.rawDate)
          ? order.rawDate
          : getFormattedDateInfo(order.detailDate).isoDate) === selectedDateFilter;

      const matchesSalesperson =
        salespersonFilter === 'Semua' || order.salesman === salespersonFilter;

      const matchesWarehouse =
        matchesWarehouseStage(warehouseInfo, warehouseStatusFilter);

      const matchesSearch =
        !q ||
        order.customerId.toLowerCase().includes(q) ||
        order.customer.toLowerCase().includes(q) ||
        order.city.toLowerCase().includes(q) ||
        order.invoice.toLowerCase().includes(q) ||
        (order.noPo || '').toLowerCase().includes(q) ||
        order.month.toLowerCase().includes(q) ||
        order.detailDate.toLowerCase().includes(q) ||
        order.salesman.toLowerCase().includes(q) ||
        order.itemNo.toLowerCase().includes(q) ||
        order.itemDesc.toLowerCase().includes(q) ||
        orderStatus.toLowerCase().includes(q) ||
        (order.noSuratJalan || '').toLowerCase().includes(q) ||
        (order.isiSuratJalan || '').toLowerCase().includes(q) ||
        warehouseInfo.stage.toLowerCase().includes(q) ||
        warehouseInfo.detail.toLowerCase().includes(q);

      return matchesTab && matchesDate && matchesSalesperson && matchesWarehouse && matchesSearch;
    });

    const sorted = [...matched];
    if (sortOrder === 'terlama') {
      return sorted.reverse();
    }
    if (sortOrder === 'qty_desc') {
      return sorted.sort((a, b) => (Number(b.quantity) || 0) - (Number(a.quantity) || 0));
    }
    if (sortOrder === 'customer_asc') {
      return sorted.sort((a, b) => a.customer.localeCompare(b.customer, 'id'));
    }
    return sorted;
  }, [orders, activeTab, searchQuery, selectedDateFilter, salespersonFilter, warehouseStatusFilter, sortOrder]);

  // Paginasi
  const totalPages = Math.ceil(filteredOrders.length / pageSize) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedOrders = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, safeCurrentPage, pageSize]);

  const salesMetrics = useMemo(() => ({
    totalValue: orders.reduce((total, order) => total + (Number(order.salesAmount) || 0), 0),
    pendingCount: orders.filter((order) => order.status === 'Pending').length,
    returnCount: orders.filter((order) => order.status === 'Retur').length,
  }), [orders]);
  const salesValueInMillions = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 2,
  }).format(salesMetrics.totalValue / 1_000_000);

  return (
    <div className="min-h-screen bg-[#F1F5F9] dark:bg-[#081524] text-slate-800 dark:text-slate-100 font-sans">
      {/* Input File Tersembunyi untuk Import Excel */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx, .xls, .csv"
        onChange={handleFileUpload}
        className="hidden"
      />
      <input
        ref={barangFileInputRef}
        type="file"
        accept=".xlsx, .xls, .csv"
        onChange={handleBarangUpload}
        className="hidden"
      />
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 px-6 h-14 flex items-center justify-between sticky top-0 z-10">
        <div className="flex items-center gap-3 text-sm">
          <button
            onClick={onBack}
            className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
            title="Kembali ke Dashboard"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          <button
            onClick={onBack}
            className="text-slate-500 hover:text-slate-800 transition cursor-pointer"
          >
            Operasional
          </button>
          <ChevronRight className="w-4 h-4 text-slate-400" />
          <span className="font-semibold text-slate-900">Penjualan</span>
        </div>

        <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">
          Akses: {canEditSales ? 'Penjualan (Lihat & Ubah)' : 'Gudang (Hanya Lihat)'}
        </span>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-3.5 sm:px-6 py-4 sm:py-8">
        {/* Notifikasi Hasil Import */}
        {importNotification && (
          <div
            className={`mb-5 p-3.5 sm:p-4 rounded-xl flex items-center justify-between text-xs font-semibold shadow-xs animate-in fade-in duration-200 ${
              importNotification.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : importNotification.type === 'error'
                ? 'bg-rose-50 text-rose-800 border border-rose-200'
                : 'bg-blue-50 text-blue-800 border border-blue-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{importNotification.message}</span>
            </div>
            <button
              onClick={() => setImportNotification(null)}
              className="text-slate-400 hover:text-slate-600 cursor-pointer ml-3"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Penjualan</h1>
            <p className="text-xs text-slate-500 mt-1">
              {canEditSales
                ? 'Data transaksi penjualan dan sales order cabang PT Solo Murni'
                : 'Mode lihat data penjualan untuk divisi gudang (perubahan data dinonaktifkan)'}
            </p>
          </div>

          {canEditSales && (
            <div className="flex items-center gap-2 flex-wrap">
              {/* Tombol Import Excel */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isImporting}
                className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-semibold hover:bg-emerald-800 transition shadow-sm cursor-pointer disabled:opacity-60"
                title="Import data penjualan langsung dari file Excel (.xlsx, .xls, .csv)"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>{isImporting ? 'Mengimpor...' : 'Import Excel'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-2.5 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer shadow-2xs"
                title="Ekspor seluruh data penjualan ke file Excel (.xlsx)"
              >
                <Download className="w-4 h-4" />
                <span>Ekspor</span>
              </button>
              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 sm:py-2.5 bg-[#1B2A4A] text-white rounded-xl text-xs sm:text-sm font-medium hover:bg-[#142038] transition shadow-sm cursor-pointer"
                title="Tambah sales order baru"
              >
                <Plus className="w-4 h-4" />
                <span>Buat Baru</span>
              </button>
            </div>
          )}
        </div>

        {/* Sub-header Filter Info dengan Kalender */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-700">Penjualan:</span>
            <CalendarFilterPopover
              selectedDate={selectedDateFilter}
              onSelectDate={(iso) => {
                setSelectedDateFilter(iso);
                setCurrentPage(1);
              }}
              onClearDate={() => {
                setSelectedDateFilter('');
                setCurrentPage(1);
              }}
              orders={orders}
            />
          </div>
          <span className="text-slate-400">
            {salesOrdersLoading && orders.length === 0
              ? 'Memuat data Sales Order...'
              : `Total ${filteredOrders.length} baris data terdaftar`}
          </span>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {/* Card 1 - Dark Navy */}
          <div className="bg-[#1B2A4A] text-white rounded-2xl p-5 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
                Nilai Penjualan
              </span>
              <Wallet className="w-4 h-4 text-slate-300" />
            </div>
            <div>
              <div className="text-2xl font-bold flex items-baseline gap-1">
                {salesOrdersLoading && orders.length === 0 ? (
                  'Memuat...'
                ) : (
                  <>
                    Rp{salesValueInMillions}
                    <span className="text-sm font-normal text-slate-300">juta</span>
                  </>
                )}
              </div>
              <div className="mt-4 pt-3 border-t border-slate-700/60 text-[11px] text-slate-400">
                <p>{activePeriodLabel}</p>
                <p className="text-slate-300 font-medium mt-0.5">
                  Berdasarkan data Sales Order tersimpan
                </p>
              </div>
            </div>
          </div>

          {/* Card 2 - Total Sales Order */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Total Sales Order
              </span>
              <Files className="w-4 h-4 text-slate-400" />
            </div>
            <div>
              <div className="text-2xl font-bold text-slate-900 flex items-baseline gap-1">
                {salesOrdersLoading && orders.length === 0 ? 'Memuat...' : orders.length}
                <span className="text-sm font-normal text-slate-400">data</span>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px]">
                <p className="font-medium text-slate-700">Seluruh order terdata</p>
                <p className="text-slate-400 mt-0.5">Termasuk hasil import Excel</p>
              </div>
            </div>
          </div>

          {/* Card 3 - Menunggu Konfirmasi */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Menunggu Konfirmasi
              </span>
              <ClipboardList className="w-4 h-4 text-slate-400" />
            </div>
            <div>
              <div className="text-2xl font-bold text-slate-900 flex items-baseline gap-1">
                {salesOrdersLoading && orders.length === 0 ? 'Memuat...' : salesMetrics.pendingCount}
                <span className="text-sm font-normal text-slate-400">order</span>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px]">
                <p className="font-medium text-slate-700">Perlu konfirmasi penjualan</p>
                <p className="text-slate-400 mt-0.5">Berdasarkan status Sales Order</p>
              </div>
            </div>
          </div>

          {/* Card 4 - Retur Penjualan */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Retur Penjualan
              </span>
              <RotateCcw className="w-4 h-4 text-slate-400" />
            </div>
            <div>
              <div className="text-2xl font-bold text-slate-900 flex items-baseline gap-1">
                {salesOrdersLoading && orders.length === 0 ? 'Memuat...' : salesMetrics.returnCount}
                <span className="text-sm font-normal text-slate-400">order</span>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px]">
                <p className="font-medium text-slate-700">Retur pada periode ini</p>
                <p className="text-slate-400 mt-0.5">Jumlah retur yang tercatat</p>
              </div>
            </div>
          </div>
        </div>

        {/* Main Card: Daftar Penjualan */}
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
          {/* Card Top Title */}
          <div className="p-5 pb-0 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Daftar penjualan
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {filteredOrders.length} sales order terdaftar pada sistem
              </p>
            </div>

            <div className="inline-flex items-center gap-1.5 text-xs text-slate-600 font-medium hover:text-slate-900 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={sortOrder}
                onChange={(e) => {
                  setSortOrder(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Urutkan daftar penjualan"
                className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none cursor-pointer pr-1"
              >
                <option value="terbaru">Pembaruan terbaru</option>
                <option value="terlama">Terlama dulu</option>
                <option value="qty_desc">Quantity terbesar</option>
                <option value="customer_asc">Customer A–Z</option>
              </select>
            </div>
          </div>

          {/* Tabs Filter Penjualan */}
          <div className="px-5 mt-5 border-b border-slate-200 flex items-center gap-6 overflow-x-auto">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.label;
              const tabCount =
                tab.label === 'Semua penjualan'
                  ? orders.length
                  : orders.filter((o) =>
                    (o.status || 'Pending') === tab.label ||
                    (tab.label === 'Selesai' && o.backendStatus === 'Selesai')
                  ).length;

              return (
                <button
                  key={tab.label}
                  onClick={() => {
                    setActiveTab(tab.label);
                    setCurrentPage(1);
                  }}
                  className={`pb-3 text-xs font-medium flex items-center gap-2 border-b-2 transition whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'border-slate-900 text-slate-900 font-semibold'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {tab.label}
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[11px] ${
                      isActive
                        ? 'bg-slate-100 text-slate-900'
                        : 'bg-slate-100/70 text-slate-500'
                    }`}
                  >
                    {tabCount}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Filter Bar */}
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-3">
            {/* Input Search */}
            <div className="relative flex-1 min-w-[280px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Cari customer, kota, invoice, tanggal, salesman, kode barang..."
                className="w-full pl-10 pr-4 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {/* Filter Kalender (Tanggal, Bulan, Tahun) */}
            <CalendarFilterPopover
              selectedDate={selectedDateFilter}
              onSelectDate={(iso) => {
                setSelectedDateFilter(iso);
                setCurrentPage(1);
              }}
              onClearDate={() => {
                setSelectedDateFilter('');
                setCurrentPage(1);
              }}
              orders={orders}
            />

            {/* Filter Salesperson */}
            <div className="relative">
              <select
                value={salespersonFilter}
                onChange={(e) => {
                  setSalespersonFilter(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Filter salesperson"
                className="appearance-none pl-3.5 pr-8 py-2 text-xs text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 focus:outline-none focus:border-slate-400 cursor-pointer"
              >
                <option value="Semua">Semua salesperson</option>
                {salespersonOptions.map((salesName) => (
                  <option key={salesName} value={salesName}>
                    {salesName}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
            </div>

            {/* Filter Status Gudang */}
            <div className="relative">
              <select
                value={warehouseStatusFilter}
                onChange={(e) => {
                  setWarehouseStatusFilter(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Filter status gudang"
                className="appearance-none pl-3.5 pr-8 py-2 text-xs text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 focus:outline-none focus:border-slate-400 cursor-pointer"
              >
                <option value="Semua">Semua status gudang</option>
                {GUDANG_STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          {/* =========================================================================
              TABEL SALES ORDER (STATUS DI UJUNG KANAN)
              ========================================================================= */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-y border-slate-200/80 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                  <th className="py-3 pl-5 pr-3 whitespace-nowrap">Customer Id</th>
                  <th className="py-3 px-3 whitespace-nowrap">Customer Name</th>
                  <th className="py-3 px-3 whitespace-nowrap">Kota</th>
                  <th className="py-3 px-3 whitespace-nowrap">Invoice</th>
                  <th className="py-3 px-3 whitespace-nowrap">No. PO</th>
                  <th className="py-3 px-3 whitespace-nowrap">Month</th>
                  <th className="py-3 px-3 whitespace-nowrap">Detail Date</th>
                  <th className="py-3 px-3 whitespace-nowrap">Salesman</th>
                  <th className="py-3 px-3 whitespace-nowrap">Item No.</th>
                  <th className="py-3 px-3 whitespace-nowrap min-w-[130px]">Item Desc.</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Quantity</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Carton</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Pack</th>
                  <th className="py-3 px-3 whitespace-nowrap">Nama Sales</th>
                  <th className="py-3 px-3 whitespace-nowrap">No. Surat Jalan</th>
                  <th className="py-3 px-3 whitespace-nowrap min-w-[150px]">Isi Surat Jalan</th>
                  <th className="py-3 pl-3 pr-5 whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedOrders.length > 0 ? (
                  paginatedOrders.map((order, idx) => (
                    <tr
                      key={`${order.invoice}-${idx}`}
                      className="hover:bg-slate-50/70 transition align-top"
                    >
                      {/* Customer Id */}
                      <td className="py-3.5 pl-5 pr-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {order.customerId}
                      </td>

                      {/* Customer Name */}
                      <td className="py-3.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                        {order.customer}
                      </td>

                      {/* Kota */}
                      <td className="py-3.5 px-3 text-slate-600 whitespace-nowrap">
                        {order.city}
                      </td>

                      {/* Invoice */}
                      <td className="py-3.5 px-3 font-mono text-slate-800 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenDetailModal(order)}
                          className="font-mono font-semibold text-sky-700 hover:text-sky-900 hover:underline cursor-pointer"
                          title="Lihat detail Sales Order"
                        >
                          {order.invoice}
                        </button>
                      </td>

                      {/* No. PO */}
                      <td className="py-3.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {order.noPo ? (
                          order.noPo
                        ) : (
                          <span className="text-slate-300 text-xs font-sans">-</span>
                        )}
                      </td>

                      {/* Month */}
                      <td className="py-3.5 px-3 text-slate-600 whitespace-nowrap">
                        {order.month}
                      </td>

                      {/* Detail Date */}
                      <td className="py-3.5 px-3 text-slate-600 whitespace-nowrap">
                        {order.detailDate}
                      </td>

                      {/* Salesman */}
                      <td className="py-3.5 px-3 text-slate-600 whitespace-nowrap">
                        {order.salesman}
                      </td>

                      {/* Item No. */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {(() => {
                          const firstCode = order.details?.[0]?.itemNo || (order.itemNo && order.itemNo !== '-' ? String(order.itemNo).split(',')[0].trim() : '');
                          const extraCount = order.details?.length > 1 ? order.details.length - 1 : 0;
                          if (!firstCode || firstCode === '-') {
                            return <span className="text-slate-300 font-mono text-xs">-</span>;
                          }
                          return (
                            <div className="inline-flex items-center gap-1.5">
                              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                                {firstCode}
                              </span>
                              {extraCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenDetailModal(order)}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold cursor-pointer"
                                  title="Lihat seluruh barang di detail Sales Order"
                                >
                                  +{extraCount}
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      {/* Item Desc. — ringkas item pertama */}
                      <td className="py-3.5 px-3 min-w-[160px] max-w-[240px]">
                        {order.details?.length ? (
                          <div>
                            <div className="font-semibold text-slate-800 truncate" title={order.details[0].itemDesc}>
                              {order.details[0].itemDesc}
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-500">
                              {order.details[0].itemNo} · {Number(order.details[0].quantity).toLocaleString('id-ID')} pcs · {Number(order.details[0].carton).toLocaleString('id-ID')} carton · {Number(order.details[0].pack).toLocaleString('id-ID')} pack
                            </div>
                            {order.details.length > 1 && (
                              <div className="mt-1 text-[10px] font-medium text-slate-500">
                                +{order.details.length - 1} item lainnya
                              </div>
                            )}
                          </div>
                        ) : order.itemDesc && order.itemDesc !== '-' ? (
                          <span className="font-semibold text-slate-800">{order.itemDesc}</span>
                        ) : (
                          <span className="text-slate-400 text-xs italic font-normal">Kosong (belum ada isinya)</span>
                        )}
                      </td>

                      {/* Quantity */}
                      <td className="py-3.5 px-3 text-right font-bold text-slate-900 whitespace-nowrap">
                        {order.quantity && order.quantity !== '-' && Number(order.quantity) > 0 ? (
                          Number(order.quantity).toLocaleString('id-ID')
                        ) : (
                          <span className="text-slate-300 text-xs font-normal">-</span>
                        )}
                      </td>

                      {/* Carton */}
                      <td className="py-3.5 px-3 text-right font-bold text-indigo-700 whitespace-nowrap">
                        {order.carton && order.carton !== '-' && Number(order.carton) > 0 ? (
                          Number(order.carton).toLocaleString('id-ID')
                        ) : (
                          <span className="text-slate-300 text-xs font-normal">-</span>
                        )}
                      </td>

                      {/* Pack */}
                      <td className="py-3.5 px-3 text-right font-semibold text-slate-700 whitespace-nowrap">
                        {order.pack && Number(order.pack) > 0 ? Number(order.pack).toLocaleString('id-ID') : '-'}
                      </td>
                      <td className="py-3.5 px-3 text-slate-600 whitespace-nowrap">
                        {order.salesman}
                      </td>

                      {/* No. Surat Jalan */}
                      <td className="py-3.5 px-3 font-mono text-slate-800 whitespace-nowrap">
                        {order.noSuratJalan ? (
                          order.noSuratJalan
                        ) : (
                          <span className="text-slate-300 text-xs font-sans">-</span>
                        )}
                      </td>

                      {/* Isi Surat Jalan */}
                      <td className="py-3.5 px-3 text-slate-600 min-w-[150px] max-w-[260px]">
                        {order.isiSuratJalan ? (
                          <p className="text-xs text-slate-700 whitespace-pre-line break-words">
                            {order.isiSuratJalan}
                          </p>
                        ) : (
                          <span className="text-slate-300 text-xs">-</span>
                        )}
                      </td>

                      {/* Status di paling ujung kanan */}
                      <td className="py-3.5 pl-3 pr-5 whitespace-nowrap">
                        {(() => {
                          const warehouseInfo = getWarehouseStatusFromSalesOrder(order);
                          return (
                            <div className="flex flex-col items-start gap-1.5">
                              <div className="inline-flex items-center gap-1.5">
                                <OrderStatusBadge status={order.status} />
                                {authToken && order.backendStatus === 'Selesai' && (
                                  <span className="text-[10px] text-slate-400">SO Selesai</span>
                                )}
                                {canEditSales && (
                                  <select
                                    value={authToken ? '' : (order.status || 'Pending')}
                                    onChange={(e) => handleStatusChange(order.invoice, e.target.value)}
                                    aria-label={`${authToken ? 'Aksi status' : 'Ubah status'} ${order.invoice}`}
                                    className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg px-1.5 py-1 focus:outline-none cursor-pointer"
                                  >
                                    {authToken && <option value="" disabled>Status Penjualan</option>}
                                    {PENJUALAN_STATUSES.map((statusOption) => (
                                      <option key={statusOption} value={statusOption}>
                                        {statusOption}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                              <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                                <span className="font-medium text-slate-600">Gudang:</span>
                                <span>{warehouseInfo.stage}</span>
                                {warehouseInfo.detail && warehouseInfo.detail !== warehouseInfo.stage && (
                                  <span className="text-slate-400">· {warehouseInfo.detail}</span>
                                )}
                              </span>
                              {authToken && canEditSales && (
                                <label className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                                  Pembayaran
                                  <select
                                    value={order.paymentStatus || 'Belum_Lunas'}
                                    onChange={(event) => handlePaymentStatusChange(order, event.target.value)}
                                    aria-label={`Status pembayaran ${order.invoice}`}
                                    className="rounded-md border border-slate-200 bg-white px-1.5 py-1 text-[10px] text-slate-700"
                                  >
                                    <option value="Belum_Lunas">Belum Lunas</option>
                                    <option value="Lunas">Lunas</option>
                                  </select>
                                </label>
                              )}
                              <div className="inline-flex flex-wrap items-center gap-1.5 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenDetailModal(order)}
                                  className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[10px] font-semibold text-slate-700 cursor-pointer"
                                >
                                  Detail
                                </button>
                                {canOrderBeEdited(order) && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditModal(order)}
                                    className="px-2 py-1 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[10px] font-semibold text-amber-800 cursor-pointer"
                                  >
                                    Edit SO
                                  </button>
                                )}
                                {canEditSales && (
                                  <button
                                    type="button"
                                    onClick={() => handleRequestDeleteOrder(order)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[10px] font-semibold text-rose-700 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    Hapus
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={17} className="py-12 text-center text-xs text-slate-400">
                      {salesOrdersLoading
                        ? 'Sedang memuat Sales Order dari database...'
                        : searchQuery.trim()
                          ? `Tidak ada data penjualan yang cocok dengan pencarian "${searchQuery}".`
                          : 'Belum ada data penjualan yang sesuai filter atau tersimpan.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-3.5 sm:px-5 py-3.5 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 text-slate-500">
              <span>
                Menampilkan {filteredOrders.length === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1}–
                {Math.min(safeCurrentPage * pageSize, filteredOrders.length)} dari{' '}
                {filteredOrders.length} penjualan
              </span>

              {/* Pilihan Page Size */}
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2.5 py-1 border border-slate-200 rounded-lg text-slate-700 bg-white hover:bg-slate-50 cursor-pointer focus:outline-none"
              >
                <option value={5}>5 / hal</option>
                <option value={10}>10 / hal</option>
                <option value={25}>25 / hal</option>
                <option value={50}>50 / hal</option>
                <option value={100}>100 / hal</option>
              </select>
            </div>

            {/* Pagination Controls */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(Math.min(p, totalPages) - 1, 1))}
                disabled={safeCurrentPage === 1}
                className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <span className="px-2.5 py-1 font-semibold text-slate-800 text-xs">
                {safeCurrentPage} / {totalPages}
              </span>

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(Math.min(p, totalPages) + 1, totalPages))}
                disabled={safeCurrentPage >= totalPages}
                className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Bottom Card Footer */}
          <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>
              Total {filteredOrders.length} baris data berhasil dimuat
            </span>
            <span>
              Format Excel yang didukung: .xlsx, .xls, .csv
            </span>
          </div>
        </div>
      </main>

      {/* =========================================================================
          MODAL BUAT SALES ORDER BARU
          ========================================================================= */}
      {canEditSales && isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3.5 sm:p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#1B2A4A] text-white flex items-center justify-center">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">{editingOrderId ? 'Edit Sales Order' : 'Buat Sales Order Baru'}</h3>
                  <p className="text-[11px] text-slate-500">{editingOrderId ? 'Perbarui Sales Order yang belum diproses Gudang' : 'Tambah data order transaksi penjualan cabang'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-lg cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleCreateOrder} className="flex-1 flex flex-col overflow-hidden text-xs">
              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Customer ID */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Customer ID
                  </label>
                  <input
                    type="text"
                    value={newOrderForm.customerId}
                    onChange={(e) => {
                      const val = e.target.value;
                      const matched = masterCustomers.find(
                        (c) => String(c.kode_pelanggan).toLowerCase() === val.trim().toLowerCase()
                      );
                      setNewOrderForm({
                        ...newOrderForm,
                        customerId: val,
                        ...(matched
                          ? {
                              backendCustomerId: String(matched.id),
                              customer: matched.nama_pelanggan,
                              city: matched.kota || 'Bandung',
                            }
                          : { backendCustomerId: '' }),
                      });
                    }}
                    placeholder="Contoh: CUST-006"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  />
                </div>

                {/* Customer Name */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nama Customer <span className="text-rose-500">*</span>
                  </label>
                  {masterCustomers.length > 0 ? (
                    <SearchableSelect
                      options={customerSelectOptions}
                      value={newOrderForm.backendCustomerId}
                      ariaLabel="Pilih Customer"
                      placeholder="-- Pilih Customer --"
                      searchPlaceholder="Cari nama, kode, atau kota customer..."
                      emptyText="Customer tidak ditemukan."
                      onChange={(selectedId) => {
                        const cust = masterCustomers.find((c) => String(c.id) === String(selectedId));
                        setNewOrderForm({
                          ...newOrderForm,
                          backendCustomerId: selectedId,
                          customerId: cust?.kode_pelanggan || '',
                          customer: cust?.nama_pelanggan || '',
                          city: cust?.kota || 'Bandung',
                        });
                      }}
                    />
                  ) : (
                    <input
                      type="text"
                      required
                      value={newOrderForm.customer}
                      onChange={(e) => setNewOrderForm({ ...newOrderForm, customer: e.target.value })}
                      placeholder="Contoh: Toko KIKY Prima"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                    />
                  )}
                  {authToken && (
                    <div className="mt-1.5 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenCustomerModal()}
                        className="text-[11px] font-semibold text-[#1b2b44] hover:underline"
                      >
                        Tambah pelanggan
                      </button>
                      {newOrderForm.backendCustomerId && masterCustomers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleOpenCustomerModal(masterCustomers.find((customer) => String(customer.id) === String(newOrderForm.backendCustomerId)))}
                          className="text-[11px] font-semibold text-[#1b2b44] hover:underline"
                        >
                          Edit pelanggan terpilih
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Kota */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Kota / Wilayah
                  </label>
                  <input
                    type="text"
                    value={newOrderForm.city}
                    onChange={(e) => setNewOrderForm({ ...newOrderForm, city: e.target.value })}
                    placeholder="Contoh: Bandung"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  />
                </div>

                {/* No. Invoice (diisi manual oleh user) */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    No. Invoice / SO <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newOrderForm.invoice}
                    onChange={(e) => setNewOrderForm({ ...newOrderForm, invoice: e.target.value })}
                    placeholder="Isi manual oleh user, contoh: 4040635/26"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  />
                </div>

                {/* No. PO (opsional, diisi manual) */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    No. PO
                  </label>
                  <input
                    type="text"
                    value={newOrderForm.noPo}
                    onChange={(e) => setNewOrderForm({ ...newOrderForm, noPo: e.target.value })}
                    placeholder="Isi manual (opsional), contoh: 4087670"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  />
                </div>

                {/* Bulan */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Bulan Transaksi
                  </label>
                  <select
                    value={newOrderForm.month}
                    onChange={(e) => setNewOrderForm({ ...newOrderForm, month: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 cursor-pointer"
                  >
                    <option value="Januari">Januari</option>
                    <option value="Februari">Februari</option>
                    <option value="Maret">Maret</option>
                    <option value="April">April</option>
                    <option value="Mei">Mei</option>
                    <option value="Juni">Juni</option>
                    <option value="Juli">Juli</option>
                    <option value="Agustus">Agustus</option>
                    <option value="September">September</option>
                    <option value="Oktober">Oktober</option>
                    <option value="November">November</option>
                    <option value="Desember">Desember</option>
                  </select>
                </div>

                {/* Tanggal Detail (Kalender) */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Detail Tanggal ({newOrderForm.detailDate})
                  </label>
                  <input
                    type="date"
                    value={newOrderForm.rawDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      const parsed = getFormattedDateInfo(val);
                      setNewOrderForm({
                        ...newOrderForm,
                        rawDate: parsed.isoDate,
                        detailDate: parsed.detailDate,
                        month: parsed.month,
                      });
                    }}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 cursor-pointer"
                  />
                </div>

                {/* Salesman */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Salesman
                  </label>
                  <input
                    type="text"
                    value={newOrderForm.salesman}
                    onChange={(e) => setNewOrderForm({ ...newOrderForm, salesman: e.target.value })}
                    placeholder="Nama sales"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  />
                </div>

                {(!authToken || !editingOrderId) && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Status Awal Penjualan
                    </label>
                    <select
                      value={newOrderForm.status || 'Pending'}
                      onChange={(e) => setNewOrderForm({ ...newOrderForm, status: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 cursor-pointer"
                    >
                      {PENJUALAN_STATUSES.map((statusOption) => (
                        <option key={statusOption} value={statusOption}>
                          {statusOption}
                        </option>
                      ))}
                    </select>
                    {authToken && !editingOrderId && (
                      <p className="mt-1 text-[10px] text-slate-500">
                        Status awal akan disimpan ke database (kecuali Retur dicatat setelah order dibuat).
                      </p>
                    )}
                  </div>
                )}

                {/* Daftar Barang yang Dipesan (Multi-Item) */}
                <div className="sm:col-span-2 pt-3 border-t border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">
                        Daftar Barang Dipesan ({(newOrderForm.items || []).length} item)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Isi Quantity (PCS) langsung (misal 1 atau 2 pcs) atau isi Carton (Box) per barang.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddOrderItem}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1b2b44] text-white text-xs font-semibold hover:bg-[#243856] transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      Tambah Barang
                    </button>
                  </div>

                  <div className="space-y-3">
                    {(newOrderForm.items || []).map((item, idx) => {
                      const selectedBrg = findBarangForItem(item);
                      const rowSubtotal = (Number(item.quantity) > 0 && Number(item.harga) > 0)
                        ? Number(item.quantity) * Number(item.harga)
                        : 0;

                      return (
                        <div
                          key={item.rowKey}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-900 text-white text-[10px]">
                                {idx + 1}
                              </span>
                              Barang #{idx + 1}
                            </span>
                            {(newOrderForm.items || []).length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveOrderItem(item.rowKey)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                                Hapus
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Item No. */}
                            <div>
                              <label className="block font-semibold text-slate-700 mb-1">
                                Item No. (Kode Barang)
                              </label>
                              <input
                                type="text"
                                value={item.itemNo}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const matched = masterBarang.find(
                                    (b) => String(b.kode_barang).toLowerCase() === val.trim().toLowerCase()
                                  );
                                  handleUpdateOrderItem(item.rowKey, (prev) => {
                                    if (!matched) {
                                      return { ...prev, itemNo: val, backendBarangId: '' };
                                    }
                                    const { packPerCarton, isiPerPack } = getBarangPackaging(matched);
                                    const qtyNum = Number(prev.quantity) > 0 ? Number(prev.quantity) : 1;
                                    const nextPack = roundMetric(qtyNum / isiPerPack);
                                    const nextCarton = roundMetric(nextPack / packPerCarton);
                                    return {
                                      ...prev,
                                      backendBarangId: String(matched.id),
                                      itemNo: val,
                                      itemDesc: matched.nama_barang || '',
                                      harga: matched.harga ? String(matched.harga) : prev.harga,
                                      quantity: String(qtyNum),
                                      pack: String(nextPack),
                                      carton: String(nextCarton),
                                    };
                                  });
                                }}
                                placeholder="Contoh: AA627222B"
                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                              />
                            </div>

                            {/* Item Desc. */}
                            <div>
                              <label className="block font-semibold text-slate-700 mb-1">
                                Item Desc. (Nama Barang) <span className="text-rose-500">*</span>
                              </label>
                              {masterBarang.length > 0 ? (
                                <SearchableSelect
                                  options={barangSelectOptions}
                                  value={item.backendBarangId}
                                  ariaLabel={`Pilih Barang ${idx + 1}`}
                                  placeholder="-- Pilih Barang --"
                                  searchPlaceholder="Cari kode atau nama barang..."
                                  emptyText="Barang tidak ditemukan."
                                  onChange={(selectedId) => {
                                    const brg = masterBarang.find((b) => String(b.id) === String(selectedId));
                                    handleUpdateOrderItem(item.rowKey, (prev) => {
                                      if (!brg) {
                                        return { ...prev, backendBarangId: '' };
                                      }
                                      const { packPerCarton, isiPerPack } = getBarangPackaging(brg);
                                      const qtyNum = Number(prev.quantity) > 0 ? Number(prev.quantity) : 1;
                                      const nextPack = roundMetric(qtyNum / isiPerPack);
                                      const nextCarton = roundMetric(nextPack / packPerCarton);
                                      return {
                                        ...prev,
                                        backendBarangId: selectedId,
                                        itemNo: brg.kode_barang || '',
                                        itemDesc: brg.nama_barang || '',
                                        harga: brg.harga ? String(brg.harga) : '',
                                        quantity: String(qtyNum),
                                        pack: String(nextPack),
                                        carton: String(nextCarton),
                                      };
                                    });
                                  }}
                                />
                              ) : (
                                <input
                                  type="text"
                                  value={item.itemDesc}
                                  onChange={(e) =>
                                    handleUpdateOrderItem(item.rowKey, (prev) => ({ ...prev, itemDesc: e.target.value }))
                                  }
                                  placeholder="Contoh: KIKY MAJESTY BIRU@12"
                                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                                />
                              )}
                            </div>

                            {/* Quantity (PCS) + Carton + Pack + Harga + Subtotal */}
                            <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                              <div>
                                <label className="block font-semibold text-slate-700 mb-1">
                                  Quantity (PCS) <span className="text-rose-500">*</span>
                                </label>
                                <input
                                  type="number"
                                  min="0.01"
                                  step="any"
                                  required
                                  value={item.quantity}
                                  onChange={(e) => {
                                    const nextQtyStr = e.target.value;
                                    handleUpdateOrderItem(item.rowKey, (prev) => {
                                      const brg = findBarangForItem(prev);
                                      const qtyNum = Number(nextQtyStr);
                                      if (brg && nextQtyStr !== '' && qtyNum > 0) {
                                        const { packPerCarton, isiPerPack } = getBarangPackaging(brg);
                                        const nextPack = roundMetric(qtyNum / isiPerPack);
                                        const nextCarton = roundMetric(nextPack / packPerCarton);
                                        return {
                                          ...prev,
                                          quantity: nextQtyStr,
                                          pack: String(nextPack),
                                          carton: String(nextCarton),
                                        };
                                      }
                                      return { ...prev, quantity: nextQtyStr };
                                    });
                                  }}
                                  placeholder="Contoh: 1"
                                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 font-semibold text-slate-900"
                                />
                              </div>

                              <div>
                                <label className="block font-semibold text-slate-700 mb-1">
                                  Carton (Box)
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={item.carton}
                                  onChange={(e) => {
                                    const nextCartonStr = e.target.value;
                                    handleUpdateOrderItem(item.rowKey, (prev) => {
                                      const brg = findBarangForItem(prev);
                                      const c = Number(nextCartonStr);
                                      if (brg && nextCartonStr !== '' && c > 0) {
                                        const { packPerCarton, isiPerPack } = getBarangPackaging(brg);
                                        const p = roundMetric(c * packPerCarton);
                                        const q = roundMetric(p * isiPerPack);
                                        return {
                                          ...prev,
                                          carton: nextCartonStr,
                                          pack: String(p),
                                          quantity: String(q),
                                        };
                                      }
                                      return { ...prev, carton: nextCartonStr };
                                    });
                                  }}
                                  placeholder="Opsional"
                                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 font-semibold text-indigo-700"
                                />
                              </div>

                              <div>
                                <label className="block font-semibold text-slate-700 mb-1">Pack</label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={item.pack}
                                  onChange={(e) => {
                                    const nextPackStr = e.target.value;
                                    handleUpdateOrderItem(item.rowKey, (prev) => {
                                      const brg = findBarangForItem(prev);
                                      const p = Number(nextPackStr);
                                      if (brg && nextPackStr !== '' && p > 0) {
                                        const { packPerCarton, isiPerPack } = getBarangPackaging(brg);
                                        const c = roundMetric(p / packPerCarton);
                                        const q = roundMetric(p * isiPerPack);
                                        return {
                                          ...prev,
                                          pack: nextPackStr,
                                          carton: String(c),
                                          quantity: String(q),
                                        };
                                      }
                                      return { ...prev, pack: nextPackStr };
                                    });
                                  }}
                                  placeholder="Pack"
                                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                                />
                              </div>

                              <div>
                                <label className="block font-semibold text-slate-700 mb-1">Harga / PCS</label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={item.harga}
                                  onChange={(e) =>
                                    handleUpdateOrderItem(item.rowKey, (prev) => ({ ...prev, harga: e.target.value }))
                                  }
                                  placeholder="Harga PCS"
                                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                                />
                              </div>

                              <div className="col-span-2 sm:col-span-1">
                                <label className="block font-semibold text-slate-700 mb-1">Subtotal</label>
                                <input
                                  type="text"
                                  readOnly
                                  value={
                                    rowSubtotal > 0
                                      ? new Intl.NumberFormat('id-ID', {
                                          style: 'currency',
                                          currency: 'IDR',
                                          maximumFractionDigits: 0,
                                        }).format(rowSubtotal)
                                      : '-'
                                  }
                                  className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                                />
                              </div>
                            </div>
                          </div>

                          {selectedBrg && (
                            <p className="text-[11px] text-slate-500">
                              Stok: <span className="font-semibold text-slate-700">{Number(selectedBrg.quantity || 0).toLocaleString('id-ID')} pcs</span>
                              {' · '}Isi/Box: <span className="font-semibold text-slate-700">{selectedBrg.isi_per_box || 1} pcs</span>
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Ringkasan Total Pesanan Multi-Item */}
                  {(() => {
                    const summary = (newOrderForm.items || []).reduce(
                      (acc, it) => {
                        const q = Number(it.quantity) || 0;
                        const c = Number(it.carton) || 0;
                        const h = Number(it.harga) || 0;
                        return {
                          qty: acc.qty + q,
                          carton: acc.carton + c,
                          amount: acc.amount + q * h,
                        };
                      },
                      { qty: 0, carton: 0, amount: 0 }
                    );
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-4 text-slate-600">
                          <span>
                            Total Item: <strong className="text-slate-900">{(newOrderForm.items || []).length}</strong>
                          </span>
                          <span>
                            Total Qty: <strong className="text-slate-900">{roundMetric(summary.qty).toLocaleString('id-ID')} pcs</strong>
                          </span>
                          <span>
                            Total Box: <strong className="text-indigo-700">{roundMetric(summary.carton).toLocaleString('id-ID')}</strong>
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-slate-500 mr-1.5">Total Sales Amount:</span>
                          <strong className="text-sm text-slate-900">
                            {summary.amount > 0
                              ? new Intl.NumberFormat('id-ID', {
                                  style: 'currency',
                                  currency: 'IDR',
                                  maximumFractionDigits: 0,
                                }).format(summary.amount)
                              : '-'}
                          </strong>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* No. Surat Jalan (diisi manual oleh user) */}
                <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                  <label className="block font-semibold text-slate-700 mb-1">
                    No. Surat Jalan
                  </label>
                  <input
                    type="text"
                    value={newOrderForm.noSuratJalan}
                    onChange={(e) => setNewOrderForm({ ...newOrderForm, noSuratJalan: e.target.value })}
                    placeholder="Isi manual oleh user, contoh: 4604417 atau SJ-2026-001"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  />
                </div>

                {/* Isi Surat Jalan */}
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Isi Surat Jalan
                  </label>
                  <textarea
                    rows={3}
                    value={newOrderForm.isiSuratJalan}
                    onChange={(e) => setNewOrderForm({ ...newOrderForm, isiSuratJalan: e.target.value })}
                    placeholder="Tuliskan alamat tujuan pengiriman, penerima, armada/kurir, atau rincian isi surat jalan..."
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 resize-y"
                  />
                </div>
              </div>
              </div>

              {/* Status/Error Banner & Modal Footer Actions (selalu terlihat tanpa scroll) */}
              <div className="px-5 sm:px-6 py-3.5 bg-slate-50/80 border-t border-slate-200 space-y-2.5">
                {authToken && masterDataLoading && (
                  <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-700">
                    Memuat daftar pelanggan &amp; barang dari database...
                  </div>
                )}
                {authToken && masterDataError && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    <span>{masterDataError}</span>
                    <button
                      type="button"
                      onClick={() => setMasterRefreshTick((value) => value + 1)}
                      className="shrink-0 font-semibold underline cursor-pointer"
                    >
                      Muat Ulang
                    </button>
                  </div>
                )}
                {authToken && !masterDataLoading && !masterDataError && masterBarang.length === 0 && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <span>Data master barang di database masih kosong.</span>
                    <button
                      type="button"
                      disabled={isImportingBarang}
                      onClick={() => barangFileInputRef.current?.click()}
                      className="shrink-0 font-semibold text-amber-900 underline cursor-pointer disabled:opacity-60"
                    >
                      {isImportingBarang ? 'Mengimpor...' : 'Import Master Barang'}
                    </button>
                  </div>
                )}
                {createOrderError && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {createOrderError}
                  </div>
                )}
                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsCreateModalOpen(false)}
                    disabled={isSubmittingOrder}
                    className="px-4 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-semibold cursor-pointer transition shadow-2xs disabled:opacity-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingOrder || (authToken && masterDataLoading)}
                    className="px-4 py-2 bg-[#1B2A4A] text-white hover:bg-[#142038] rounded-xl text-xs font-semibold cursor-pointer transition shadow-sm disabled:opacity-60"
                  >
                    {isSubmittingOrder
                      ? 'Menyimpan...'
                      : authToken && masterDataLoading
                        ? 'Memuat master...'
                        : editingOrderId
                          ? 'Simpan Perubahan'
                          : 'Simpan Sales Order'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH / EDIT PELANGGAN (di luar form Sales Order agar tidak nested form) */}
      {canEditSales && authToken && isCustomerModalOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => !isSavingCustomer && setIsCustomerModalOpen(false)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-modal-title"
            onSubmit={handleSaveCustomer}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1e33] p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 id="customer-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
                  {editingCustomerId ? 'Edit Pelanggan' : 'Tambah Pelanggan'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">Data akan disimpan ke database.</p>
              </div>
              <button
                type="button"
                onClick={() => !isSavingCustomer && setIsCustomerModalOpen(false)}
                aria-label="Tutup modal pelanggan"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {customerModalError && (
              <div
                role="alert"
                className="mb-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-200"
              >
                {customerModalError}
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                ['kode_pelanggan', 'Kode Pelanggan (Opsional)'],
                ['nama_pelanggan', 'Nama Pelanggan *'],
                ['alamat', 'Alamat'],
                ['kota', 'Kota'],
                ['no_telepon', 'No. Telepon'],
                ['email', 'Email'],
              ].map(([field, label]) => (
                <label key={field} className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {label}
                  <input
                    type={field === 'email' ? 'email' : 'text'}
                    required={field === 'nama_pelanggan'}
                    value={customerForm[field]}
                    onChange={(event) => setCustomerForm({ ...customerForm, [field]: event.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 font-normal text-slate-800 dark:text-slate-100"
                  />
                </label>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsCustomerModalOpen(false)}
                disabled={isSavingCustomer}
                className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingCustomer}
                className="min-h-[40px] rounded-lg bg-[#1b2b44] dark:bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-[#243856] dark:hover:bg-sky-600 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSavingCustomer ? 'Menyimpan...' : 'Simpan Pelanggan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL DETAIL SALES ORDER (GET /api/sales-orders/{id}) */}
      {detailOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          onClick={() => setDetailOrder(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div>
                <p className="font-mono text-xs font-semibold text-sky-700">{detailOrder.invoice}</p>
                <h3 className="text-base font-bold text-slate-900 mt-0.5">{detailOrder.customer}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs max-h-[65vh] overflow-y-auto">
              {detailLoading && (
                <p className="text-[11px] text-slate-400">Menyegarkan detail dari server...</p>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3.5 border border-slate-100">
                <div>
                  <p className="text-slate-400">Customer ID</p>
                  <p className="font-mono font-semibold text-slate-800 mt-0.5">{detailOrder.customerId}</p>
                </div>
                <div>
                  <p className="text-slate-400">Kota</p>
                  <p className="font-semibold text-slate-800 mt-0.5">{detailOrder.city || '-'}</p>
                </div>
                <div>
                  <p className="text-slate-400">Tanggal &amp; Sales</p>
                  <p className="font-semibold text-slate-800 mt-0.5">{detailOrder.detailDate} · {detailOrder.salesman}</p>
                </div>
                <div>
                  <p className="text-slate-400">Status</p>
                  <div className="mt-1">
                    <OrderStatusBadge status={detailOrder.status} />
                  </div>
                </div>
                <div>
                  <p className="text-slate-400">No. PO</p>
                  <p className="font-mono font-semibold text-slate-800 mt-0.5">{detailOrder.noPo || '-'}</p>
                </div>
                <div>
                  <p className="text-slate-400">No. Surat Jalan</p>
                  <p className="font-mono font-semibold text-slate-800 mt-0.5">{detailOrder.noSuratJalan || '-'}</p>
                </div>
                <div>
                  <p className="text-slate-400">Total Nilai</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {detailOrder.salesAmount > 0 ? `Rp ${Number(detailOrder.salesAmount).toLocaleString('id-ID')}` : '-'}
                  </p>
                </div>
              </div>

              {detailOrder.isiSuratJalan && (
                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase">Isi Surat Jalan</p>
                  <p className="mt-1 text-slate-700 whitespace-pre-line">{detailOrder.isiSuratJalan}</p>
                </div>
              )}

              {Array.isArray(detailOrder.details) && detailOrder.details.length > 0 && (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-3">Kode</th>
                        <th className="py-2 px-3">Barang</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                        <th className="py-2 px-3 text-right">Box</th>
                        <th className="py-2 px-3 text-right">Pack</th>
                        <th className="py-2 px-3 text-right">Harga</th>
                        <th className="py-2 px-3 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detailOrder.details.map((d, i) => (
                        <tr key={`${d.itemNo}-${i}`}>
                          <td className="py-2 px-3 font-mono">{d.itemNo}</td>
                          <td className="py-2 px-3 font-medium">{d.itemDesc}</td>
                          <td className="py-2 px-3 text-right">{Number(d.quantity || 0).toLocaleString('id-ID')}</td>
                          <td className="py-2 px-3 text-right">{Number(d.carton || 0).toLocaleString('id-ID')}</td>
                          <td className="py-2 px-3 text-right">{Number(d.pack || 0).toLocaleString('id-ID')}</td>
                          <td className="py-2 px-3 text-right">
                            {Number(d.harga || 0) > 0 ? `Rp ${Number(d.harga).toLocaleString('id-ID')}` : '-'}
                          </td>
                          <td className="py-2 px-3 text-right font-semibold">
                            {Number(d.subtotal ?? (Number(d.quantity || 0) * Number(d.harga || 0))) > 0
                              ? `Rp ${Number(d.subtotal ?? (Number(d.quantity || 0) * Number(d.harga || 0))).toLocaleString('id-ID')}`
                              : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              {canEditSales && detailOrder.backendId && !canOrderBeEdited(detailOrder) ? (
                <p className="text-[11px] text-slate-500">
                  Tidak dapat diedit karena {detailOrder.backendStatus === 'Cancelled' ? 'order dibatalkan' : 'sudah diproses petugas Gudang'}.
                </p>
              ) : (
                <span />
              )}
              <div className="flex flex-wrap items-center justify-end gap-2">
                {canEditSales && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailOrder;
                      setDetailOrder(null);
                      handleRequestDeleteOrder(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Sales Order
                  </button>
                )}
                {canEditSales && detailOrder.status !== 'Batal' && detailOrder.backendStatus !== 'Cancelled' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailOrder;
                      setDetailOrder(null);
                      setReturnTargetOrder(target);
                    }}
                    className="px-4 py-2 rounded-xl bg-purple-600 text-white text-xs font-semibold hover:bg-purple-700 cursor-pointer"
                  >
                    Catat Retur
                  </button>
                )}
                {canOrderBeEdited(detailOrder) && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailOrder;
                      setDetailOrder(null);
                      handleOpenEditModal(target);
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 cursor-pointer"
                  >
                    Edit Sales Order
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailOrder(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {canEditSales && returnTargetOrder && (
        <ReturnModal
          salesOrderId={returnTargetOrder.backendId}
          orderLabel={`${returnTargetOrder.invoice} · ${returnTargetOrder.customer}`}
          token={authToken}
          fallbackItems={(returnTargetOrder.details?.length
            ? returnTargetOrder.details
            : [{
                kode_barang: returnTargetOrder.itemNo || '-',
                nama_barang: returnTargetOrder.itemDesc || 'Barang pesanan',
                quantity: Number(returnTargetOrder.quantity) || 0,
              }]
          ).map((d, idx) => ({
            detail_id: d.detailId || d.backendBarangId || idx + 1,
            kode_barang: d.itemNo || d.kode_barang || '-',
            nama_barang: d.itemDesc || d.nama_barang || 'Barang',
            remaining_quantity_pcs: Number(d.quantity) || 0,
          }))}
          onClose={() => setReturnTargetOrder(null)}
          onSaved={async (message) => {
            setReturnTargetOrder(null);
            await fetchBackendSalesOrders().catch(() => {});
            setImportNotification({ type: 'success', message });
            setTimeout(() => setImportNotification(null), 4000);
          }}
          onLocalFallbackSave={(summary) => applyLocalReturnStatus(returnTargetOrder, summary)}
        />
      )}

      {canEditSales && deleteTargetOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => {
            if (!isDeletingOrder) {
              setDeleteTargetOrder(null);
              setDeleteOrderError('');
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">Hapus Sales Order?</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Tindakan ini bersifat permanen dan tidak dapat dibatalkan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeletingOrder}
                onClick={() => {
                  setDeleteTargetOrder(null);
                  setDeleteOrderError('');
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">No. Invoice / SO</span>
                  <span className="font-semibold text-slate-900">{deleteTargetOrder.invoice}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Customer</span>
                  <span className="font-semibold text-slate-900 text-right">{deleteTargetOrder.customer}</span>
                </div>
                {deleteTargetOrder.noPo && (
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">No. PO</span>
                    <span className="font-medium text-slate-700">{deleteTargetOrder.noPo}</span>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Total Nilai</span>
                  <span className="font-semibold text-slate-900">
                    Rp {(Number(deleteTargetOrder.salesAmount) || 0).toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Status</span>
                  <span className="font-medium text-slate-700">{deleteTargetOrder.status}</span>
                </div>
              </div>

              {(deleteTargetOrder.hasWarehouseAction ||
                deleteTargetOrder.status === 'Selesai' ||
                deleteTargetOrder.status === 'Retur') && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-800">
                  Perhatian: Sales Order ini sudah memiliki aktivitas gudang / status{' '}
                  <span className="font-semibold">{deleteTargetOrder.status}</span>. Data pengiriman gudang terkait juga akan ikut terhapus.
                </div>
              )}

              {deleteOrderError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[11px] font-medium text-rose-700">
                  {deleteOrderError}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeletingOrder}
                onClick={() => {
                  setDeleteTargetOrder(null);
                  setDeleteOrderError('');
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeletingOrder}
                onClick={handleConfirmDeleteOrder}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {isDeletingOrder ? 'Menghapus...' : 'Ya, Hapus Sales Order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}