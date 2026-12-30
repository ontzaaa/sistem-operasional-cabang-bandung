import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Package,
  Search,
  ShoppingCart,
  Warehouse,
  X,
} from 'lucide-react';

const DEADLINE_DAYS = 5;
const URGENT_THRESHOLD_DAYS = 3;
const PAGE_SIZE_OPTIONS = [10, 25, 50];

const ID_MONTHS = {
  jan: 0,
  januari: 0,
  feb: 1,
  februari: 1,
  mar: 2,
  maret: 2,
  apr: 3,
  april: 3,
  mei: 4,
  jun: 5,
  juni: 5,
  jul: 6,
  juli: 6,
  agu: 7,
  agustus: 7,
  ags: 7,
  sep: 8,
  september: 8,
  okt: 9,
  oktober: 9,
  nov: 10,
  november: 10,
  des: 11,
  desember: 11,
};

const EXCLUDED_STATUSES = new Set(['batal', 'dibatalkan', 'cancelled', 'retur']);
const SHIPPED_WAREHOUSE_STATUSES = new Set([
  'terkirim',
  'dalam pengiriman',
  'selesai',
  'sedang dikirim',
  'terkirim (lunas)',
  'terkirim (belum lunas)',
]);
const SHIPPED_ORDER_STATUSES = new Set([
  'selesai',
  'terkirim',
  'terkirim (lunas)',
  'terkirim (belum lunas)',
]);
const WAREHOUSE_KEYWORDS = [
  'picking',
  'packing',
  'siap kirim',
  'dalam pengiriman',
  'terkirim',
  'disiapkan',
  'selesai',
];

const toIsoFromDate = (dateObj) => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getTodayIso = () => toIsoFromDate(new Date());

const parseOrderIsoDate = (rawDate, displayDate) => {
  if (rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    return rawDate;
  }
  if (displayDate && typeof displayDate === 'string') {
    const match = displayDate.trim().match(/^(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})$/);
    if (match) {
      const day = Number(match[1]);
      const monthIdx = ID_MONTHS[match[2].toLowerCase()];
      const year = Number(match[3]);
      if (monthIdx !== undefined && !Number.isNaN(day) && !Number.isNaN(year)) {
        return toIsoFromDate(new Date(year, monthIdx, day));
      }
    }
  }
  return getTodayIso();
};

const addDaysIso = (isoDate, days) => {
  const base = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(base.getTime())) return isoDate;
  base.setDate(base.getDate() + days);
  return toIsoFromDate(base);
};

const diffDaysIso = (fromIso, toIso) => {
  const start = new Date(`${fromIso}T00:00:00`);
  const end = new Date(`${toIso}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  return Math.floor((end.getTime() - start.getTime()) / 86400000);
};

const formatDateId = (isoDate) => {
  if (!isoDate) return '-';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const formatShortDayMonth = (isoDate) => {
  if (!isoDate) return '-';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
  });
};

const readStoredArray = (key) => {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const detectOrderSource = (order, warehouseStatusLower) => {
  if (String(order?.shipmentStatus || '').trim()) return 'gudang';
  if (String(order?.noSuratJalan || '').trim()) return 'gudang';
  if (WAREHOUSE_KEYWORDS.some((keyword) => warehouseStatusLower.includes(keyword))) {
    return 'gudang';
  }
  if (
    warehouseStatusLower.includes('diproses') &&
    !warehouseStatusLower.includes('menunggu diproses')
  ) {
    return 'gudang';
  }
  return 'penjualan';
};

const STATE_PRIORITY = {
  overdue: 0,
  urgent: 1,
  normal: 2,
  completed: 3,
};

const STATUS_FILTERS = [
  { id: 'active', label: 'Semua Aktif' },
  { id: 'overdue', label: 'Melewati Batas' },
  { id: 'urgent', label: 'Segera Kirim' },
  { id: 'normal', label: 'Dalam Batas' },
  { id: 'completed', label: 'Terkirim / Selesai' },
];

const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b2b44] dark:focus-visible:outline-sky-400';

export default function Reminder({
  user = {},
  salesOrders = [],
  loading = false,
  syncing = false,
  syncError = '',
  onOpenSales,
  onOpenWarehouse,
}) {
  const userKey = String(user?.id ?? user?.email ?? user?.username ?? 'default');
  const doneStorageKey = `kiky_delivery_reminder_done_v1_${encodeURIComponent(userKey)}`;

  const [doneByKey, setDoneByKey] = useState({});
  const [statusFilter, setStatusFilter] = useState('active');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [pendingConfirmItem, setPendingConfirmItem] = useState(null);

  useEffect(() => {
    if (!pendingConfirmItem) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setPendingConfirmItem(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingConfirmItem]);

  const doneKeys = useMemo(
    () => (doneByKey[doneStorageKey] !== undefined ? doneByKey[doneStorageKey] : readStoredArray(doneStorageKey)),
    [doneByKey, doneStorageKey]
  );

  const toggleManualDone = (orderKey) => {
    const nextKeys = doneKeys.includes(orderKey)
      ? doneKeys.filter((item) => item !== orderKey)
      : [...doneKeys, orderKey];
    setDoneByKey((prev) => ({ ...prev, [doneStorageKey]: nextKeys }));
    try {
      window.localStorage.setItem(doneStorageKey, JSON.stringify(nextKeys));
    } catch (error) {
      console.error('Gagal menyimpan status reminder pengiriman:', error);
    }
  };

  const handleConfirmToggle = () => {
    if (!pendingConfirmItem) return;
    toggleManualDone(pendingConfirmItem.orderKey);
    setPendingConfirmItem(null);
  };

  const todayIso = getTodayIso();

  const allReminders = useMemo(() => {
    if (!Array.isArray(salesOrders) || salesOrders.length === 0) return [];
    const doneSet = new Set(doneKeys);

    return salesOrders
      .filter((order) => {
        const statusLower = String(order?.status || '').trim().toLowerCase();
        const backendStatusLower = String(order?.backendStatus || '').trim().toLowerCase();
        const warehouseStatusLower = String(order?.warehouseStatus || '').trim().toLowerCase();
        if (EXCLUDED_STATUSES.has(statusLower)) return false;
        if (EXCLUDED_STATUSES.has(backendStatusLower)) return false;
        if (EXCLUDED_STATUSES.has(warehouseStatusLower)) return false;
        return true;
      })
      .map((order, idx) => {
        const statusLower = String(order?.status || '').trim().toLowerCase();
        const backendStatus = String(order?.backendStatus || '').trim();
        const shipmentStatus = String(order?.shipmentStatus || '').trim();
        const warehouseStatusRaw = String(order?.warehouseStatus || '').trim();
        const warehouseStatusLower = warehouseStatusRaw.toLowerCase();

        const isShipped =
          backendStatus === 'Selesai' ||
          shipmentStatus === 'Selesai' ||
          shipmentStatus === 'Diperjalanan' ||
          SHIPPED_WAREHOUSE_STATUSES.has(warehouseStatusLower) ||
          SHIPPED_ORDER_STATUSES.has(statusLower);

        const source = detectOrderSource(order, warehouseStatusLower);
        const createdIso = parseOrderIsoDate(order?.rawDate, order?.detailDate || order?.date);
        const batasIso = addDaysIso(createdIso, DEADLINE_DAYS);
        const umurHari = Math.max(0, diffDaysIso(createdIso, todayIso));
        const sisaHari = diffDaysIso(todayIso, batasIso);
        const hariTerlambat = sisaHari < 0 ? Math.abs(sisaHari) : 0;

        const soNumber = order?.id || order?.invoice || `SO-${idx + 1}`;
        const orderKey = String(order?.backendId ? `so-${order.backendId}` : `${soNumber}:${createdIso}`);
        const manualDone = doneSet.has(orderKey);

        let deadlineState = 'normal';
        if (isShipped || manualDone) {
          deadlineState = 'completed';
        } else if (sisaHari < 0) {
          deadlineState = 'overdue';
        } else if (sisaHari < URGENT_THRESHOLD_DAYS) {
          deadlineState = 'urgent';
        }

        return {
          orderKey,
          soNumber,
          noSuratJalan: String(order?.noSuratJalan || '').trim(),
          customer: order?.customer || '-',
          city: String(order?.city || '').trim(),
          itemDesc: String(order?.itemDesc || '').trim(),
          box: Number(order?.box) || 0,
          source,
          orderStatus: order?.status || 'Pending',
          warehouseStatus: warehouseStatusRaw || 'Menunggu diproses',
          createdIso,
          batasIso,
          umurHari,
          sisaHari,
          hariTerlambat,
          isShipped,
          manualDone,
          deadlineState,
        };
      })
      .sort((a, b) => {
        const stateDiff = STATE_PRIORITY[a.deadlineState] - STATE_PRIORITY[b.deadlineState];
        if (stateDiff !== 0) return stateDiff;
        if (a.deadlineState === 'overdue') {
          return b.hariTerlambat - a.hariTerlambat || a.batasIso.localeCompare(b.batasIso);
        }
        if (a.deadlineState === 'urgent' || a.deadlineState === 'normal') {
          return a.sisaHari - b.sisaHari || a.createdIso.localeCompare(b.createdIso);
        }
        return b.createdIso.localeCompare(a.createdIso);
      });
  }, [salesOrders, doneKeys, todayIso]);

  const stats = useMemo(() => {
    let overdueCount = 0;
    let urgentCount = 0;
    let normalCount = 0;
    let completedCount = 0;

    allReminders.forEach((item) => {
      if (item.deadlineState === 'overdue') overdueCount += 1;
      else if (item.deadlineState === 'urgent') urgentCount += 1;
      else if (item.deadlineState === 'normal') normalCount += 1;
      else completedCount += 1;
    });

    return {
      activeCount: overdueCount + urgentCount + normalCount,
      overdueCount,
      urgentCount,
      normalCount,
      completedCount,
    };
  }, [allReminders]);

  const filteredReminders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return allReminders.filter((item) => {
      if (statusFilter === 'active') {
        if (item.deadlineState === 'completed') return false;
      } else if (item.deadlineState !== statusFilter) {
        return false;
      }

      if (sourceFilter !== 'all' && item.source !== sourceFilter) {
        return false;
      }

      if (query) {
        const haystack = [
          item.soNumber,
          item.noSuratJalan,
          item.customer,
          item.city,
          item.itemDesc,
          item.warehouseStatus,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });
  }, [allReminders, statusFilter, sourceFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredReminders.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedReminders = filteredReminders.slice(startIndex, startIndex + pageSize);
  const showFrom = filteredReminders.length === 0 ? 0 : startIndex + 1;
  const showTo = Math.min(startIndex + pageSize, filteredReminders.length);

  const handleStatusFilter = (nextStatus) => {
    setStatusFilter(nextStatus);
    setCurrentPage(1);
  };

  const handleSourceFilter = (nextSource) => {
    setSourceFilter(nextSource);
    setCurrentPage(1);
  };

  const handleSearchChange = (value) => {
    setSearchQuery(value);
    setCurrentPage(1);
  };

  const handlePageSizeChange = (nextSize) => {
    setPageSize(Number(nextSize));
    setCurrentPage(1);
  };

  const statusCounts = {
    active: stats.activeCount,
    overdue: stats.overdueCount,
    urgent: stats.urgentCount,
    normal: stats.normalCount,
    completed: stats.completedCount,
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Reminder Pengiriman
            </h1>
            {syncing && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                Menyinkronkan
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            Deadline 5 hari dari tanggal pesan berdasarkan data Penjualan dan Gudang. Alert aktif saat sisa kurang dari 3 hari.
          </p>
        </div>

        {(onOpenSales || onOpenWarehouse) && (
          <div className="flex flex-wrap items-center gap-2">
            {onOpenSales && (
              <button
                type="button"
                onClick={onOpenSales}
                className={`min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1e33] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer ${FOCUS_RING}`}
              >
                <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                Buka Penjualan
              </button>
            )}
            {onOpenWarehouse && (
              <button
                type="button"
                onClick={onOpenWarehouse}
                className={`min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-[#1b2b44] dark:bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#142238] dark:hover:bg-sky-500 transition-colors cursor-pointer ${FOCUS_RING}`}
              >
                <Warehouse className="h-4 w-4" aria-hidden="true" />
                Buka Gudang
              </button>
            )}
          </div>
        )}
      </div>

      {/* Sync Error Banner */}
      {syncError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 text-xs text-rose-800 dark:text-rose-200"
        >
          Gagal menyinkronkan data terbaru: {syncError}
        </div>
      )}

      {/* Alert Segera Kirim & Melewati Batas */}
      {(stats.overdueCount > 0 || stats.urgentCount > 0) && (
        <div
          role="alert"
          className={`rounded-lg border p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
            stats.overdueCount > 0
              ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40'
              : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40'
          }`}
        >
          <div className="flex items-start gap-3">
            {stats.overdueCount > 0 ? (
              <AlertTriangle
                className="h-5 w-5 shrink-0 mt-0.5 text-rose-700 dark:text-rose-300"
                aria-hidden="true"
              />
            ) : (
              <Clock
                className="h-5 w-5 shrink-0 mt-0.5 text-amber-800 dark:text-amber-300"
                aria-hidden="true"
              />
            )}
            <div className="space-y-0.5">
              <p
                className={`text-sm font-semibold ${
                  stats.overdueCount > 0
                    ? 'text-rose-900 dark:text-rose-100'
                    : 'text-amber-950 dark:text-amber-100'
                }`}
              >
                Perhatian: Segera tindak lanjuti pengiriman pesanan
              </p>
              <p
                className={`text-xs ${
                  stats.overdueCount > 0
                    ? 'text-rose-800 dark:text-rose-200'
                    : 'text-amber-900 dark:text-amber-200'
                }`}
              >
                {stats.overdueCount > 0 && (
                  <span>
                    <strong>{stats.overdueCount}</strong> pesanan sudah melewati batas 5 hari
                  </span>
                )}
                {stats.overdueCount > 0 && stats.urgentCount > 0 && <span> · </span>}
                {stats.urgentCount > 0 && (
                  <span>
                    <strong>{stats.urgentCount}</strong> pesanan segera kirim (sisa kurang dari 3 hari)
                  </span>
                )}
                .
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 pl-8 md:pl-0">
            {stats.overdueCount > 0 && (
              <button
                type="button"
                onClick={() => handleStatusFilter('overdue')}
                className={`min-h-[44px] rounded-lg bg-rose-700 dark:bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-800 dark:hover:bg-rose-500 transition-colors cursor-pointer ${FOCUS_RING}`}
              >
                Lihat Terlambat ({stats.overdueCount})
              </button>
            )}
            {stats.urgentCount > 0 && (
              <button
                type="button"
                onClick={() => handleStatusFilter('urgent')}
                className={`min-h-[44px] rounded-lg border border-amber-400 dark:border-amber-600 bg-amber-100 dark:bg-amber-900/60 px-3.5 py-2 text-xs font-semibold text-amber-950 dark:text-amber-100 hover:bg-amber-200 dark:hover:bg-amber-800/70 transition-colors cursor-pointer ${FOCUS_RING}`}
              >
                Lihat Segera Kirim ({stats.urgentCount})
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => handleStatusFilter('overdue')}
          className={`min-h-[44px] text-left rounded-lg border p-4 transition-colors cursor-pointer ${FOCUS_RING} ${
            statusFilter === 'overdue'
              ? 'border-rose-600 dark:border-rose-400 bg-rose-50 dark:bg-rose-950/40 ring-1 ring-rose-600/30 dark:ring-rose-400/30'
              : 'border-rose-200 dark:border-rose-900/70 bg-white dark:bg-[#0c1e33] hover:bg-rose-50/50 dark:hover:bg-rose-950/25'
          }`}
        >
          <p className="text-xs font-semibold text-rose-800 dark:text-rose-300">Melewati Batas</p>
          <p className="mt-1 text-2xl font-bold text-rose-900 dark:text-rose-100 tabular-nums">
            {stats.overdueCount}{' '}
            <span className="text-xs font-normal text-rose-700 dark:text-rose-300">pesanan</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">Lebih dari 5 hari sejak pesan</p>
        </button>

        <button
          type="button"
          onClick={() => handleStatusFilter('urgent')}
          className={`min-h-[44px] text-left rounded-lg border p-4 transition-colors cursor-pointer ${FOCUS_RING} ${
            statusFilter === 'urgent'
              ? 'border-amber-600 dark:border-amber-400 bg-amber-50 dark:bg-amber-950/40 ring-1 ring-amber-600/30 dark:ring-amber-400/30'
              : 'border-amber-200 dark:border-amber-900/70 bg-white dark:bg-[#0c1e33] hover:bg-amber-50/50 dark:hover:bg-amber-950/25'
          }`}
        >
          <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">Segera Kirim (&lt; 3 Hari)</p>
          <p className="mt-1 text-2xl font-bold text-amber-950 dark:text-amber-100 tabular-nums">
            {stats.urgentCount}{' '}
            <span className="text-xs font-normal text-amber-800 dark:text-amber-300">pesanan</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">Sisa 0 s.d. 2 hari sebelum batas</p>
        </button>

        <button
          type="button"
          onClick={() => handleStatusFilter('normal')}
          className={`min-h-[44px] text-left rounded-lg border p-4 transition-colors cursor-pointer ${FOCUS_RING} ${
            statusFilter === 'normal'
              ? 'border-sky-600 dark:border-sky-400 bg-sky-50 dark:bg-sky-950/40 ring-1 ring-sky-600/30 dark:ring-sky-400/30'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] hover:bg-slate-50 dark:hover:bg-slate-800/60'
          }`}
        >
          <p className="text-xs font-semibold text-sky-800 dark:text-sky-300">Dalam Batas (3-5 Hari)</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats.normalCount}{' '}
            <span className="text-xs font-normal text-slate-600 dark:text-slate-300">pesanan</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">Masih aman dalam jadwal kirim</p>
        </button>

        <button
          type="button"
          onClick={() => handleStatusFilter('completed')}
          className={`min-h-[44px] text-left rounded-lg border p-4 transition-colors cursor-pointer ${FOCUS_RING} ${
            statusFilter === 'completed'
              ? 'border-emerald-600 dark:border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 ring-1 ring-emerald-600/30 dark:ring-emerald-400/30'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] hover:bg-slate-50 dark:hover:bg-slate-800/60'
          }`}
        >
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Terkirim / Selesai</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats.completedCount}{' '}
            <span className="text-xs font-normal text-slate-600 dark:text-slate-300">pesanan</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">Sudah dikirim atau selesai dipantau</p>
        </button>
      </div>

      {/* Main Card: Toolbar + List + Pagination */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] overflow-hidden">
        {/* Filter Toolbar */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap gap-2">
            {STATUS_FILTERS.map((filter) => {
              const isActive = statusFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => handleStatusFilter(filter.id)}
                  className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${FOCUS_RING} ${
                    isActive
                      ? 'border-[#1b2b44] dark:border-sky-500 bg-[#1b2b44] dark:bg-sky-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{filter.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] tabular-nums ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {statusCounts[filter.id]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Cari No. SO, pelanggan, kota, No. Surat Jalan, atau barang..."
                aria-label="Cari reminder pengiriman"
                className={`min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 ${FOCUS_RING}`}
              />
            </div>

            <select
              value={sourceFilter}
              onChange={(e) => handleSourceFilter(e.target.value)}
              aria-label="Filter sumber data"
              className={`min-h-[44px] sm:w-48 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer ${FOCUS_RING}`}
            >
              <option value="all">Semua Sumber</option>
              <option value="penjualan">Penjualan</option>
              <option value="gudang">Gudang</option>
            </select>
          </div>
        </div>

        {/* List Content */}
        {loading && allReminders.length === 0 ? (
          <div className="py-12 px-4 flex flex-col items-center justify-center gap-2 text-slate-600 dark:text-slate-300">
            <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            <p className="text-xs font-medium">Memuat data pesanan dari Penjualan dan Gudang...</p>
          </div>
        ) : paginatedReminders.length > 0 ? (
          <div className="p-3 sm:p-4 space-y-3">
            {paginatedReminders.map((item) => {
              const isOverdue = item.deadlineState === 'overdue';
              const isUrgent = item.deadlineState === 'urgent';
              const isCompleted = item.deadlineState === 'completed';

              const cardStyle = isOverdue
                ? 'border-rose-300 dark:border-rose-800/80 bg-rose-50/60 dark:bg-rose-950/25'
                : isUrgent
                  ? 'border-amber-300 dark:border-amber-800/80 bg-amber-50/55 dark:bg-amber-950/20'
                  : isCompleted
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/15'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33]';

              const badgeStyle = isCompleted
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                : isOverdue
                  ? 'border-rose-300 dark:border-rose-700 bg-rose-100 dark:bg-rose-950/70 text-rose-900 dark:text-rose-200'
                  : isUrgent
                    ? 'border-amber-300 dark:border-amber-700 bg-amber-100 dark:bg-amber-950/70 text-amber-950 dark:text-amber-200'
                    : 'border-sky-300 dark:border-sky-800 bg-sky-100 dark:bg-sky-950/60 text-sky-900 dark:text-sky-200';

              const badgeLabel = isCompleted
                ? item.isShipped
                  ? 'Sudah Dikirim'
                  : 'Selesai Dipantau'
                : isOverdue
                  ? `Melewati Batas · Lewat ${item.hariTerlambat} hari`
                  : isUrgent
                    ? item.sisaHari === 0
                      ? 'Segera Kirim · Jatuh Tempo Hari Ini'
                      : `Segera Kirim · Sisa ${item.sisaHari} hari`
                    : `Dalam Batas · Sisa ${item.sisaHari} hari`;

              const activeDayStep = Math.min(DEADLINE_DAYS, item.umurHari + 1);

              return (
                <article
                  key={item.orderKey}
                  className={`rounded-lg border p-4 space-y-3 transition-colors ${cardStyle}`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-2 min-w-0">
                      <button
                        type="button"
                        disabled={item.isShipped}
                        onClick={() => setPendingConfirmItem(item)}
                        aria-label={
                          item.isShipped
                            ? 'Pesanan sudah dikirim'
                            : item.manualDone
                              ? `Aktifkan kembali reminder ${item.soNumber}`
                              : `Tandai selesai dipantau ${item.soNumber}`
                        }
                        className={`min-h-[44px] min-w-[44px] -ml-2 -mt-2 flex shrink-0 items-center justify-center rounded-lg ${
                          item.isShipped ? 'cursor-default' : 'cursor-pointer hover:bg-slate-900/5 dark:hover:bg-white/5'
                        } ${FOCUS_RING}`}
                      >
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded border transition-colors ${
                            isCompleted
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : isOverdue
                                ? 'border-rose-500 dark:border-rose-400 bg-white dark:bg-[#081524]'
                                : isUrgent
                                  ? 'border-amber-600 dark:border-amber-400 bg-white dark:bg-[#081524]'
                                  : 'border-slate-400 dark:border-slate-500 bg-white dark:bg-[#081524]'
                          }`}
                        >
                          {isCompleted && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                        </span>
                      </button>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-mono text-xs font-bold ${
                              isCompleted
                                ? 'line-through text-slate-600 dark:text-slate-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {item.soNumber}
                          </span>

                          {item.noSuratJalan && (
                            <span className="font-mono rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                              SJ: {item.noSuratJalan}
                            </span>
                          )}

                          <span
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${
                              item.source === 'gudang'
                                ? 'border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200'
                                : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {item.source === 'gudang' ? (
                              <Warehouse className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <ShoppingCart className="h-3 w-3" aria-hidden="true" />
                            )}
                            {item.source === 'gudang' ? 'Gudang' : 'Penjualan'}
                          </span>
                        </div>

                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {item.customer}
                          {item.city ? (
                            <span className="font-normal text-slate-600 dark:text-slate-300"> ({item.city})</span>
                          ) : null}
                        </p>

                        {(item.itemDesc || item.box > 0) && (
                          <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                            <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{item.itemDesc || 'Pesanan barang'}</span>
                            {item.box > 0 && (
                              <span className="font-medium tabular-nums">({item.box} box)</span>
                            )}
                          </p>
                        )}

                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          Pesan {formatDateId(item.createdIso)} &rarr; Batas kirim {formatDateId(item.batasIso)}
                          {' · '}
                          Status: <span className="font-medium">{item.warehouseStatus}</span>
                        </p>
                      </div>
                    </div>

                    <div className="pl-11 sm:pl-0 shrink-0 flex flex-col sm:items-end gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${badgeStyle}`}
                      >
                        {isOverdue && <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                        {isUrgent && <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                        {badgeLabel}
                      </span>
                      {isOverdue && (
                        <span className="text-[11px] font-semibold text-rose-800 dark:text-rose-300">
                          +{item.hariTerlambat} hari melewati batas
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 5-Day Timeline (H1..H5) */}
                  <div className="pl-11 grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 4, 5].map((dayNum) => {
                      const stepDate = addDaysIso(item.createdIso, dayNum - 1);
                      const isReached = isOverdue || dayNum <= activeDayStep;
                      const isCurrentDay = !isCompleted && !isOverdue && dayNum === activeDayStep;

                      const barClass = isCompleted
                        ? 'bg-emerald-600 dark:bg-emerald-500 border-emerald-600 dark:border-emerald-500'
                        : !isReached
                          ? 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                          : isOverdue
                            ? 'bg-rose-600 dark:bg-rose-500 border-rose-600 dark:border-rose-500'
                            : isUrgent
                              ? 'bg-amber-500 dark:bg-amber-400 border-amber-500 dark:border-amber-400'
                              : 'bg-[#1b2b44] dark:bg-sky-500 border-[#1b2b44] dark:border-sky-500';

                      return (
                        <div key={dayNum} className="space-y-1">
                          <div className={`h-2 rounded-sm border transition-colors ${barClass}`} />
                          <div className="flex items-center justify-between text-[11px]">
                            <span
                              className={
                                isCurrentDay || (isOverdue && dayNum === 5)
                                  ? 'font-bold text-slate-900 dark:text-white'
                                  : 'text-slate-600 dark:text-slate-400'
                              }
                            >
                              H{dayNum}
                            </span>
                            <span className="hidden sm:inline text-slate-600 dark:text-slate-400">
                              {formatShortDayMonth(stepDate)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="py-12 px-4 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Tidak ada reminder yang cocok
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {allReminders.length === 0
                ? 'Belum ada pesanan aktif dari Penjualan maupun Gudang.'
                : 'Coba ubah filter status, sumber data, atau kata kunci pencarian.'}
            </p>
          </div>
        )}

        {/* Pagination Footer */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081524]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              Menampilkan <strong>{showFrom}-{showTo}</strong> dari <strong>{filteredReminders.length}</strong> pesanan
            </span>

            <select
              value={pageSize}
              onChange={(e) => handlePageSizeChange(e.target.value)}
              aria-label="Jumlah data per halaman"
              className={`min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1e33] px-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer ${FOCUS_RING}`}
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size} / hal
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              disabled={safeCurrentPage <= 1}
              onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              aria-label="Halaman sebelumnya"
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1e33] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${FOCUS_RING}`}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <span className="px-2 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {safeCurrentPage} / {totalPages}
            </span>

            <button
              type="button"
              disabled={safeCurrentPage >= totalPages}
              onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
              aria-label="Halaman berikutnya"
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1e33] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${FOCUS_RING}`}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Modal Konfirmasi Status Pengiriman */}
      {pendingConfirmItem && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setPendingConfirmItem(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reminder-confirm-title"
            aria-describedby="reminder-confirm-desc"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1e33] shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
              <div className="space-y-1">
                <h2
                  id="reminder-confirm-title"
                  className="text-base font-bold text-slate-900 dark:text-white"
                >
                  {pendingConfirmItem.manualDone
                    ? 'Aktifkan Kembali Reminder?'
                    : 'Konfirmasi Pengiriman Pesanan'}
                </h2>
                <p
                  id="reminder-confirm-desc"
                  className="text-xs text-slate-600 dark:text-slate-300"
                >
                  {pendingConfirmItem.manualDone
                    ? 'Pesanan ini akan dikembalikan ke daftar reminder aktif sesuai batas kirimnya.'
                    : 'Apakah pesanan ini benar sudah dikirim dan ingin ditandai selesai dari reminder aktif?'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingConfirmItem(null)}
                aria-label="Tutup konfirmasi"
                className={`min-h-[44px] min-w-[44px] -mr-2 -mt-2 inline-flex shrink-0 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer ${FOCUS_RING}`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="px-5 py-4">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#081524] p-3.5 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {pendingConfirmItem.soNumber}
                  </span>
                  {pendingConfirmItem.noSuratJalan && (
                    <span className="font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1e33] px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                      SJ: {pendingConfirmItem.noSuratJalan}
                    </span>
                  )}
                </div>
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  {pendingConfirmItem.customer}
                  {pendingConfirmItem.city ? (
                    <span className="font-normal text-slate-600 dark:text-slate-300"> ({pendingConfirmItem.city})</span>
                  ) : null}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Batas kirim: {formatDateId(pendingConfirmItem.batasIso)}
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081524] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setPendingConfirmItem(null)}
                className={`min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer ${FOCUS_RING}`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmToggle}
                className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer ${FOCUS_RING} ${
                  pendingConfirmItem.manualDone
                    ? 'bg-[#1b2b44] hover:bg-[#142238] dark:bg-sky-600 dark:hover:bg-sky-500'
                    : 'bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500'
                }`}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                {pendingConfirmItem.manualDone ? 'Ya, Aktifkan Kembali' : 'Ya, Sudah Dikirim'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
