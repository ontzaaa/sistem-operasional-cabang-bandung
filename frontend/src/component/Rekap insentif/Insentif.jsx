import { useEffect, useMemo, useState } from 'react';
import { Download, RotateCcw, Search, X } from 'lucide-react';
import { exportToExcel } from '../../utils/excelHelper';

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

const DEFAULT_CONFIG = {
  method: 'percent',
  ratePercent: '',
  ratePerBox: '',
  monthlyTarget: '',
  statusScope: 'confirmed',
};

const focusRingClass =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f2b48] dark:focus-visible:outline-sky-400';

const getCurrentMonthKey = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
};

const parseOrderIsoDate = (rawDate, displayDate) => {
  if (rawDate && /^\d{4}-\d{2}-\d{2}/.test(rawDate)) {
    return rawDate.slice(0, 10);
  }
  if (displayDate && typeof displayDate === 'string') {
    const match = displayDate.trim().match(/^(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})$/);
    if (match) {
      const day = Number(match[1]);
      const monthIdx = ID_MONTHS[match[2].toLowerCase()];
      const year = Number(match[3]);
      if (monthIdx !== undefined && !Number.isNaN(day) && !Number.isNaN(year)) {
        return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
    }
  }
  return '';
};

const parseOrderMonthKey = (rawDate, displayDate) => {
  const iso = parseOrderIsoDate(rawDate, displayDate);
  return iso ? iso.slice(0, 7) : '';
};

const formatMonthLabel = (monthKey) => {
  if (!monthKey || monthKey === 'all') return 'Semua Periode';
  if (monthKey === 'unknown') return 'Tanggal tidak tercatat';
  const [year, month] = monthKey.split('-').map(Number);
  if (!year || !month) return monthKey;
  const date = new Date(year, month - 1, 1);
  return date.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
};

const formatShortMonth = (monthKey) => {
  const [year, month] = String(monthKey || '').split('-').map(Number);
  if (!year || !month) return monthKey;
  const date = new Date(year, month - 1, 1);
  return date.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
};

const getWeekInfoFromIso = (isoDate) => {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return {
      weekKey: 'unknown',
      monthKey: 'unknown',
      weekNumber: 0,
      label: 'Tanggal tidak tercatat',
      rangeLabel: '-',
    };
  }
  const [year, month, day] = isoDate.split('-').map(Number);
  const monthKey = isoDate.slice(0, 7);
  const weekNumber = Math.min(5, Math.ceil(day / 7));
  const startDay = (weekNumber - 1) * 7 + 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  const endDay = Math.min(weekNumber * 7, daysInMonth);
  const shortMonth = formatShortMonth(monthKey);

  return {
    weekKey: `${monthKey}-W${weekNumber}`,
    monthKey,
    weekNumber,
    label: `Minggu ${weekNumber} · ${shortMonth}`,
    rangeLabel: startDay === endDay ? `${startDay} ${shortMonth}` : `${startDay}-${endDay} ${shortMonth}`,
  };
};

const WEEK_OPTIONS = [
  { value: 'all', label: 'Semua Minggu' },
  { value: '1', label: 'Minggu 1 (Tgl 1-7)' },
  { value: '2', label: 'Minggu 2 (Tgl 8-14)' },
  { value: '3', label: 'Minggu 3 (Tgl 15-21)' },
  { value: '4', label: 'Minggu 4 (Tgl 22-28)' },
  { value: '5', label: 'Minggu 5 (Tgl 29-31)' },
];

const formatRupiah = (value) => `Rp ${Math.round(Number(value) || 0).toLocaleString('id-ID')}`;

const parseNumericInput = (value) => {
  const cleaned = String(value ?? '').replace(/[^0-9.,]/g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : 0;
};

const isOrderCancelled = (order) => {
  const status = String(order?.status || '').toLowerCase();
  const backendStatus = String(order?.backendStatus || '').toLowerCase();
  return (
    status === 'dibatalkan' ||
    status === 'batal' ||
    status === 'cancelled' ||
    backendStatus === 'cancelled'
  );
};

const isOrderEligibleConfirmed = (order) => {
  if (isOrderCancelled(order)) return false;
  const status = String(order?.status || '').toLowerCase();
  const backendStatus = String(order?.backendStatus || '').toLowerCase();
  if (status === 'retur') return false;
  return (
    status === 'dikonfirmasi' ||
    status === 'selesai' ||
    backendStatus === 'diproses' ||
    backendStatus === 'selesai'
  );
};

const readStoredConfig = (storageKey) => {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_CONFIG;
    return {
      method: parsed.method === 'per_box' ? 'per_box' : 'percent',
      ratePercent: parsed.ratePercent !== undefined ? String(parsed.ratePercent) : '',
      ratePerBox: parsed.ratePerBox !== undefined ? String(parsed.ratePerBox) : '',
      monthlyTarget: parsed.monthlyTarget !== undefined ? String(parsed.monthlyTarget) : '',
      statusScope: parsed.statusScope === 'all_active' ? 'all_active' : 'confirmed',
    };
  } catch {
    return DEFAULT_CONFIG;
  }
};

export default function Insentif({
  user = {},
  salesOrders = [],
  loading = false,
  syncing = false,
  syncError = '',
  onOpenSales,
}) {
  const userKey = String(user?.id ?? user?.email ?? user?.username ?? 'default');
  const configStorageKey = `kiky_insentif_config_v1_${encodeURIComponent(userKey)}`;

  const [configByKey, setConfigByKey] = useState(() => ({
    [configStorageKey]: readStoredConfig(configStorageKey),
  }));
  const config = configByKey[configStorageKey] ?? readStoredConfig(configStorageKey);
  const [selectedMonth, setSelectedMonth] = useState('all');
  const [selectedWeek, setSelectedWeek] = useState('all');
  const [periodBreakdownMode, setPeriodBreakdownMode] = useState('weekly');
  const [searchSales, setSearchSales] = useState('');
  const [detailSalesperson, setDetailSalesperson] = useState(null);
  const [exportFeedback, setExportFeedback] = useState('');

  const updateConfig = (patch) => {
    setConfigByKey((previous) => {
      const current = previous[configStorageKey] ?? readStoredConfig(configStorageKey);
      const next = { ...current, ...patch };
      try {
        window.localStorage.setItem(configStorageKey, JSON.stringify(next));
      } catch (error) {
        console.error('Gagal menyimpan pengaturan insentif:', error);
      }
      return { ...previous, [configStorageKey]: next };
    });
  };

  const resetConfig = () => {
    updateConfig(DEFAULT_CONFIG);
  };

  const availableMonths = useMemo(() => {
    const months = new Set([getCurrentMonthKey()]);
    salesOrders.forEach((order) => {
      const key = parseOrderMonthKey(order?.rawDate, order?.detailDate || order?.date);
      if (key) months.add(key);
    });
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [salesOrders]);

  const rateValue = useMemo(() => {
    return config.method === 'per_box'
      ? parseNumericInput(config.ratePerBox)
      : parseNumericInput(config.ratePercent);
  }, [config.method, config.ratePerBox, config.ratePercent]);

  const targetValue = useMemo(() => parseNumericInput(config.monthlyTarget), [config.monthlyTarget]);

  const statusEligibleOrders = useMemo(() => {
    return salesOrders.filter((order) => {
      if (config.statusScope === 'confirmed') {
        return isOrderEligibleConfirmed(order);
      }
      return !isOrderCancelled(order);
    });
  }, [salesOrders, config.statusScope]);

  const monthFilteredOrders = useMemo(() => {
    if (selectedMonth === 'all') return statusEligibleOrders;
    return statusEligibleOrders.filter((order) => {
      const orderMonth = parseOrderMonthKey(order?.rawDate, order?.detailDate || order?.date);
      return orderMonth === selectedMonth;
    });
  }, [statusEligibleOrders, selectedMonth]);

  const filteredOrders = useMemo(() => {
    if (selectedWeek === 'all') return monthFilteredOrders;
    const targetWeekNumber = Number(selectedWeek);
    return monthFilteredOrders.filter((order) => {
      const iso = parseOrderIsoDate(order?.rawDate, order?.detailDate || order?.date);
      const { weekNumber } = getWeekInfoFromIso(iso);
      return weekNumber === targetWeekNumber;
    });
  }, [monthFilteredOrders, selectedWeek]);

  const weeklyRecaps = useMemo(() => {
    const grouped = new Map();
    monthFilteredOrders.forEach((order) => {
      const iso = parseOrderIsoDate(order?.rawDate, order?.detailDate || order?.date);
      const info = getWeekInfoFromIso(iso);
      if (!grouped.has(info.weekKey)) {
        grouped.set(info.weekKey, {
          key: info.weekKey,
          monthKey: info.monthKey,
          weekNumber: info.weekNumber,
          label: info.label,
          rangeLabel: info.rangeLabel,
          orderCount: 0,
          totalBox: 0,
          totalRevenue: 0,
        });
      }
      const entry = grouped.get(info.weekKey);
      entry.orderCount += 1;
      entry.totalBox += Number(order?.box) || 0;
      entry.totalRevenue += Number(order?.totalValue) || 0;
    });

    return Array.from(grouped.values())
      .map((entry) => ({
        ...entry,
        incentive: config.method === 'per_box'
          ? entry.totalBox * rateValue
          : (entry.totalRevenue * rateValue) / 100,
      }))
      .sort((a, b) => {
        if (a.key === 'unknown') return 1;
        if (b.key === 'unknown') return -1;
        return b.key.localeCompare(a.key);
      });
  }, [monthFilteredOrders, config.method, rateValue]);

  const monthlyRecaps = useMemo(() => {
    const grouped = new Map();
    statusEligibleOrders.forEach((order) => {
      const monthKey = parseOrderMonthKey(order?.rawDate, order?.detailDate || order?.date) || 'unknown';
      if (!grouped.has(monthKey)) {
        grouped.set(monthKey, {
          key: monthKey,
          monthKey,
          label: formatMonthLabel(monthKey),
          orderCount: 0,
          totalBox: 0,
          totalRevenue: 0,
        });
      }
      const entry = grouped.get(monthKey);
      entry.orderCount += 1;
      entry.totalBox += Number(order?.box) || 0;
      entry.totalRevenue += Number(order?.totalValue) || 0;
    });

    return Array.from(grouped.values())
      .map((entry) => ({
        ...entry,
        incentive: config.method === 'per_box'
          ? entry.totalBox * rateValue
          : (entry.totalRevenue * rateValue) / 100,
      }))
      .sort((a, b) => {
        if (a.key === 'unknown') return 1;
        if (b.key === 'unknown') return -1;
        return b.key.localeCompare(a.key);
      });
  }, [statusEligibleOrders, config.method, rateValue]);

  const activePeriodLabel = useMemo(() => {
    const monthText = formatMonthLabel(selectedMonth);
    if (selectedWeek === 'all') return monthText;
    const weekLabel = WEEK_OPTIONS.find((item) => item.value === selectedWeek)?.label || `Minggu ${selectedWeek}`;
    return `${monthText} · ${weekLabel}`;
  }, [selectedMonth, selectedWeek]);

  const salespersonRecaps = useMemo(() => {
    const grouped = new Map();

    filteredOrders.forEach((order) => {
      const name = String(order?.salesperson || '').trim() || 'Tim Sales';
      if (!grouped.has(name)) {
        grouped.set(name, {
          name,
          orderCount: 0,
          totalBox: 0,
          totalRevenue: 0,
          orders: [],
        });
      }

      const entry = grouped.get(name);
      const box = Number(order?.box) || 0;
      const revenue = Number(order?.totalValue) || 0;
      const orderIncentive = config.method === 'per_box'
        ? box * rateValue
        : (revenue * rateValue) / 100;

      entry.orderCount += 1;
      entry.totalBox += box;
      entry.totalRevenue += revenue;
      entry.orders.push({
        ...order,
        box,
        revenue,
        orderIncentive,
      });
    });

    const query = searchSales.trim().toLowerCase();

    return Array.from(grouped.values())
      .map((entry) => {
        const incentive = config.method === 'per_box'
          ? entry.totalBox * rateValue
          : (entry.totalRevenue * rateValue) / 100;
        const targetRatio = targetValue > 0 ? Math.round((entry.totalRevenue / targetValue) * 100) : null;
        const targetReached = targetValue > 0 && entry.totalRevenue >= targetValue;

        return {
          ...entry,
          incentive,
          targetRatio,
          targetReached,
        };
      })
      .filter((entry) => !query || entry.name.toLowerCase().includes(query))
      .sort((a, b) => b.totalRevenue - a.totalRevenue || b.totalBox - a.totalBox);
  }, [filteredOrders, config.method, rateValue, targetValue, searchSales]);

  const summary = useMemo(() => {
    const totalRevenue = salespersonRecaps.reduce((sum, item) => sum + item.totalRevenue, 0);
    const totalBox = salespersonRecaps.reduce((sum, item) => sum + item.totalBox, 0);
    const totalOrders = salespersonRecaps.reduce((sum, item) => sum + item.orderCount, 0);
    const totalIncentive = salespersonRecaps.reduce((sum, item) => sum + item.incentive, 0);
    const reachedCount = salespersonRecaps.filter((item) => item.targetReached).length;

    return {
      totalRevenue,
      totalBox,
      totalOrders,
      totalIncentive,
      reachedCount,
      salesCount: salespersonRecaps.length,
    };
  }, [salespersonRecaps]);

  useEffect(() => {
    if (!detailSalesperson) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setDetailSalesperson(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [detailSalesperson]);

  const handleExport = () => {
    if (salespersonRecaps.length === 0) return;
    const rows = salespersonRecaps.map((item, index) => ({
      No: index + 1,
      Salesperson: item.name,
      Periode: activePeriodLabel,
      'Jumlah SO': item.orderCount,
      'Total Box': item.totalBox,
      'Omzet (Rp)': Math.round(item.totalRevenue),
      'Target Bulanan (Rp)': targetValue > 0 ? Math.round(targetValue) : 0,
      'Capaian (%)': item.targetRatio !== null ? `${item.targetRatio}%` : 'Belum diatur',
      'Estimasi Insentif (Rp)': Math.round(item.incentive),
    }));

    const filePeriod = `${selectedMonth === 'all' ? 'Semua_Periode' : selectedMonth}${selectedWeek === 'all' ? '' : `_Minggu_${selectedWeek}`}`;
    exportToExcel(rows, `Rekap_Insentif_KIKY_${filePeriod}.xlsx`, 'Rekap Insentif');
    setExportFeedback(`File Rekap_Insentif_KIKY_${filePeriod}.xlsx (${rows.length} sales) diunduh.`);
    setTimeout(() => setExportFeedback(''), 4000);
  };

  const handleExportPeriodRecap = () => {
    const sourceRows = periodBreakdownMode === 'weekly' ? weeklyRecaps : monthlyRecaps;
    if (sourceRows.length === 0) return;

    const rows = sourceRows.map((item, index) => ({
      No: index + 1,
      Periode: item.label,
      ...(periodBreakdownMode === 'weekly' ? { 'Rentang Tanggal': item.rangeLabel } : {}),
      'SO Valid': item.orderCount,
      'Total Box': item.totalBox,
      'Omzet (Rp)': Math.round(item.totalRevenue),
      'Estimasi Insentif (Rp)': Math.round(item.incentive),
    }));

    const modeSuffix = periodBreakdownMode === 'weekly' ? 'Mingguan' : 'Bulanan';
    const fileName = `Rekap_Insentif_${modeSuffix}_KIKY.xlsx`;
    exportToExcel(rows, fileName, `Rekap ${modeSuffix}`);
    setExportFeedback(`File ${fileName} (${rows.length} periode) diunduh.`);
    setTimeout(() => setExportFeedback(''), 4000);
  };

  const hasRateConfigured = rateValue > 0;
  const hasTargetConfigured = targetValue > 0;

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Rekap Insentif Sales
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            Rekap omzet, volume box, capaian target, dan estimasi insentif dari data Sales Order Cabang Bandung
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleExport}
            disabled={salespersonRecaps.length === 0}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1e33] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
          >
            <Download className="h-4 w-4 text-slate-600 dark:text-slate-300" aria-hidden="true" />
            <span>Ekspor Excel</span>
          </button>

          {onOpenSales && (
            <button
              type="button"
              onClick={onOpenSales}
              className={`inline-flex min-h-[44px] items-center rounded-lg bg-[#1b2b44] dark:bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-[#243856] dark:hover:bg-sky-600 transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
            >
              Kelola Sales Order
            </button>
          )}
        </div>
      </div>

      {/* Status Sinkronisasi / Error / Ekspor */}
      {syncError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-800 dark:text-rose-200"
        >
          {syncError}
        </div>
      )}

      {!syncError && (loading || syncing || !user?.token || exportFeedback) && (
        <p
          role="status"
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300"
        >
          {exportFeedback ||
            (loading
              ? 'Memuat data Sales Order dari database...'
              : !user?.token
                ? 'Menampilkan data Sales Order lokal (mode pratinjau tanpa login database).'
                : `Menyinkronkan data dari database (${salesOrders.length} Sales Order)...`)}
        </p>
      )}

      {/* Panel Pengaturan Perhitungan */}
      <section
        aria-label="Pengaturan parameter rekap insentif"
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Parameter Perhitungan Insentif
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Atur periode, status transaksi, tarif komisi, dan target bulanan. Pengaturan tersimpan otomatis di browser Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={resetConfig}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Tarif</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <div>
            <label
              htmlFor="insentif-period"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Periode Bulan
            </label>
            <select
              id="insentif-period"
              value={selectedMonth}
              onChange={(e) => {
                setSelectedMonth(e.target.value);
                if (e.target.value === 'all') setSelectedWeek('all');
              }}
              className={`min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 cursor-pointer ${focusRingClass}`}
            >
              <option value="all">Semua Periode</option>
              {availableMonths.map((monthKey) => (
                <option key={monthKey} value={monthKey}>
                  {formatMonthLabel(monthKey)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="insentif-week"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Periode Minggu
            </label>
            <select
              id="insentif-week"
              value={selectedWeek}
              onChange={(e) => setSelectedWeek(e.target.value)}
              className={`min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 cursor-pointer ${focusRingClass}`}
            >
              {WEEK_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="insentif-scope"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Dasar Status SO
            </label>
            <select
              id="insentif-scope"
              value={config.statusScope}
              onChange={(e) => updateConfig({ statusScope: e.target.value })}
              className={`min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 cursor-pointer ${focusRingClass}`}
            >
              <option value="confirmed">Dikonfirmasi &amp; Selesai</option>
              <option value="all_active">Semua SO Aktif (Non-Batal)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="insentif-method"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Metode Hitung
            </label>
            <select
              id="insentif-method"
              value={config.method}
              onChange={(e) => updateConfig({ method: e.target.value })}
              className={`min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 cursor-pointer ${focusRingClass}`}
            >
              <option value="percent">Persentase Omzet (%)</option>
              <option value="per_box">Tarif per Box (Rp)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="insentif-rate"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              {config.method === 'per_box' ? 'Tarif per Box (Rp)' : 'Persentase Komisi (%)'}
            </label>
            <input
              id="insentif-rate"
              type="number"
              min="0"
              step={config.method === 'per_box' ? '500' : '0.1'}
              placeholder={config.method === 'per_box' ? 'Contoh: 5000' : 'Contoh: 1.5'}
              value={config.method === 'per_box' ? config.ratePerBox : config.ratePercent}
              onChange={(e) =>
                updateConfig(
                  config.method === 'per_box'
                    ? { ratePerBox: e.target.value }
                    : { ratePercent: e.target.value }
                )
              }
              className={`min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 ${focusRingClass}`}
            />
          </div>

          <div>
            <label
              htmlFor="insentif-target"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Target Bulanan / Sales (Rp)
            </label>
            <input
              id="insentif-target"
              type="number"
              min="0"
              step="1000000"
              placeholder="Contoh: 50000000"
              value={config.monthlyTarget}
              onChange={(e) => updateConfig({ monthlyTarget: e.target.value })}
              className={`min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 ${focusRingClass}`}
            />
          </div>
        </div>
      </section>

      {/* 4 Kartu Ringkasan */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 sm:gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Omzet Terhitung</p>
          <p className="mt-1 text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
            {formatRupiah(summary.totalRevenue)}
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
            Dari {summary.totalOrders} Sales Order ({summary.salesCount} sales)
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Volume Terjual</p>
          <p className="mt-1 text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
            {summary.totalBox.toLocaleString('id-ID')}{' '}
            <span className="text-xs font-normal text-slate-600 dark:text-slate-400">box</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
            Periode: {activePeriodLabel}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Capaian Target</p>
          <p className="mt-1 text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
            {hasTargetConfigured ? `${summary.reachedCount} / ${summary.salesCount}` : 'Belum diatur'}
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
            {hasTargetConfigured
              ? `Target ${formatRupiah(targetValue)} per sales`
              : 'Isi Target Bulanan di atas untuk mengukur'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Estimasi Total Insentif</p>
          <p className="mt-1 text-lg sm:text-xl font-bold text-[#0f2b48] dark:text-sky-300">
            {hasRateConfigured ? formatRupiah(summary.totalIncentive) : 'Rp 0'}
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
            {hasRateConfigured
              ? config.method === 'per_box'
                ? `Tarif ${formatRupiah(rateValue)} / box`
                : `Komisi ${rateValue}% dari omzet`
              : 'Isi tarif komisi di atas untuk menghitung'}
          </p>
        </div>
      </div>

      {/* Ringkasan Insentif Per Minggu & Per Bulan */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Rekap Insentif Per Minggu &amp; Per Bulan
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {periodBreakdownMode === 'weekly'
                ? `Rincian per minggu (${formatMonthLabel(selectedMonth)}). Klik Filter untuk memfokuskan rincian sales.`
                : 'Perbandingan total omzet dan insentif per bulan. Klik Filter untuk memfokuskan bulan tersebut.'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#081524] p-1">
              <button
                type="button"
                aria-pressed={periodBreakdownMode === 'weekly'}
                onClick={() => setPeriodBreakdownMode('weekly')}
                className={`min-h-[44px] rounded-md px-3 py-1.5 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass} ${
                  periodBreakdownMode === 'weekly'
                    ? 'bg-[#1b2b44] dark:bg-sky-700 text-white shadow-2xs'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Per Minggu ({weeklyRecaps.length})
              </button>
              <button
                type="button"
                aria-pressed={periodBreakdownMode === 'monthly'}
                onClick={() => setPeriodBreakdownMode('monthly')}
                className={`min-h-[44px] rounded-md px-3 py-1.5 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass} ${
                  periodBreakdownMode === 'monthly'
                    ? 'bg-[#1b2b44] dark:bg-sky-700 text-white shadow-2xs'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Per Bulan ({monthlyRecaps.length})
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportPeriodRecap}
              disabled={(periodBreakdownMode === 'weekly' ? weeklyRecaps : monthlyRecaps).length === 0}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ekspor {periodBreakdownMode === 'weekly' ? 'Mingguan' : 'Bulanan'}</span>
            </button>
          </div>
        </div>

        {(periodBreakdownMode === 'weekly' ? weeklyRecaps : monthlyRecaps).length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-600 dark:text-slate-300">
            Belum ada data transaksi yang memenuhi status terpilih untuk ditampilkan per {periodBreakdownMode === 'weekly' ? 'minggu' : 'bulan'}.
          </div>
        ) : (
          <>
            {/* Mobile: Kartu Periode */}
            <div className="divide-y divide-slate-200 dark:divide-slate-800 md:hidden">
              {(periodBreakdownMode === 'weekly' ? weeklyRecaps : monthlyRecaps).map((row) => {
                const isSelectedRow = periodBreakdownMode === 'weekly'
                  ? selectedMonth === row.monthKey && selectedWeek === String(row.weekNumber)
                  : selectedMonth === row.monthKey && selectedWeek === 'all';
                return (
                  <div key={row.key} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">{row.label}</p>
                        {periodBreakdownMode === 'weekly' && (
                          <p className="text-xs text-slate-600 dark:text-slate-400">{row.rangeLabel}</p>
                        )}
                      </div>
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        {row.orderCount} SO &middot; {row.totalBox.toLocaleString('id-ID')} box
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-slate-50 dark:bg-[#081524] p-2.5">
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">Omzet</p>
                        <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                          {formatRupiah(row.totalRevenue)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 dark:bg-[#081524] p-2.5">
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">Estimasi Insentif</p>
                        <p className="mt-0.5 font-bold text-[#0f2b48] dark:text-sky-300">
                          {formatRupiah(row.incentive)}
                        </p>
                      </div>
                    </div>
                    {row.monthKey !== 'unknown' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isSelectedRow) {
                            setSelectedWeek('all');
                            if (periodBreakdownMode === 'monthly') setSelectedMonth('all');
                          } else if (periodBreakdownMode === 'weekly') {
                            setSelectedMonth(row.monthKey);
                            setSelectedWeek(String(row.weekNumber));
                          } else {
                            setSelectedMonth(row.monthKey);
                            setSelectedWeek('all');
                          }
                        }}
                        className={`flex min-h-[44px] w-full items-center justify-center rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer ${focusRingClass} ${
                          isSelectedRow
                            ? 'border-[#1b2b44] bg-[#1b2b44] text-white dark:border-sky-700 dark:bg-sky-700'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#081524] dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        {isSelectedRow ? 'Filter Aktif (Klik untuk Reset)' : 'Filter Rincian Sales'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop: Tabel Periode */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#081524]/70 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    <th className="px-4 py-3">{periodBreakdownMode === 'weekly' ? 'Minggu' : 'Bulan'}</th>
                    {periodBreakdownMode === 'weekly' && <th className="px-4 py-3">Rentang Tanggal</th>}
                    <th className="px-4 py-3 text-right">SO Valid</th>
                    <th className="px-4 py-3 text-right">Total Box</th>
                    <th className="px-4 py-3 text-right">Omzet</th>
                    <th className="px-4 py-3 text-right">Estimasi Insentif</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(periodBreakdownMode === 'weekly' ? weeklyRecaps : monthlyRecaps).map((row) => {
                    const isSelectedRow = periodBreakdownMode === 'weekly'
                      ? selectedMonth === row.monthKey && selectedWeek === String(row.weekNumber)
                      : selectedMonth === row.monthKey && selectedWeek === 'all';
                    return (
                      <tr
                        key={row.key}
                        className={`transition-colors motion-reduce:transition-none ${
                          isSelectedRow
                            ? 'bg-[#eaf0f6]/70 dark:bg-[#102a47]/60'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                          {row.label}
                        </td>
                        {periodBreakdownMode === 'weekly' && (
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {row.rangeLabel}
                          </td>
                        )}
                        <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-200">
                          {row.orderCount}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-200">
                          {row.totalBox.toLocaleString('id-ID')}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900 dark:text-white">
                          {formatRupiah(row.totalRevenue)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-[#0f2b48] dark:text-sky-300">
                          {formatRupiah(row.incentive)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {row.monthKey !== 'unknown' ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (isSelectedRow) {
                                  setSelectedWeek('all');
                                  if (periodBreakdownMode === 'monthly') setSelectedMonth('all');
                                } else if (periodBreakdownMode === 'weekly') {
                                  setSelectedMonth(row.monthKey);
                                  setSelectedWeek(String(row.weekNumber));
                                } else {
                                  setSelectedMonth(row.monthKey);
                                  setSelectedWeek('all');
                                }
                              }}
                              className={`inline-flex min-h-[44px] items-center rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${focusRingClass} ${
                                isSelectedRow
                                  ? 'border-[#1b2b44] bg-[#1b2b44] text-white dark:border-sky-700 dark:bg-sky-700'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#081524] dark:text-slate-200 dark:hover:bg-slate-800'
                              }`}
                            >
                              {isSelectedRow ? 'Aktif' : 'Filter'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Tabel Rekap Per Salesperson */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Rincian Perolehan per Sales
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {salespersonRecaps.length} sales ditemukan pada filter aktif
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <label htmlFor="insentif-search" className="sr-only">
              Cari nama salesperson
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400"
              aria-hidden="true"
            />
            <input
              id="insentif-search"
              type="text"
              placeholder="Cari nama sales..."
              value={searchSales}
              onChange={(e) => setSearchSales(e.target.value)}
              className={`min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#081524] py-2 pl-9 pr-3 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 ${focusRingClass}`}
            />
          </div>
        </div>

        {loading && salesOrders.length === 0 ? (
          <div className="px-4 py-12 text-center text-xs text-slate-600 dark:text-slate-300">
            Memuat data Sales Order untuk rekap insentif...
          </div>
        ) : salespersonRecaps.length === 0 ? (
          <div className="px-4 py-12 text-center space-y-3">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Belum ada transaksi yang sesuai dengan filter periode atau status saat ini.
            </p>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              {(selectedMonth !== 'all' || selectedWeek !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMonth('all');
                    setSelectedWeek('all');
                  }}
                  className={`min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer ${focusRingClass}`}
                >
                  Tampilkan Semua Periode
                </button>
              )}
              {searchSales && (
                <button
                  type="button"
                  onClick={() => setSearchSales('')}
                  className={`min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer ${focusRingClass}`}
                >
                  Hapus Pencarian
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Tampilan Mobile: Kartu Bertumpuk */}
            <div className="divide-y divide-slate-200 dark:divide-slate-800 md:hidden">
              {salespersonRecaps.map((item) => (
                <div key={item.name} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{item.name}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {item.orderCount} SO &middot; {item.totalBox.toLocaleString('id-ID')} box
                      </p>
                    </div>
                    {hasTargetConfigured && (
                      <span
                        className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          item.targetReached
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {item.targetRatio}% target
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 dark:bg-[#081524] p-2.5">
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">Omzet</p>
                      <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                        {formatRupiah(item.totalRevenue)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 dark:bg-[#081524] p-2.5">
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">Estimasi Insentif</p>
                      <p className="mt-0.5 font-bold text-[#0f2b48] dark:text-sky-300">
                        {formatRupiah(item.incentive)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDetailSalesperson(item)}
                    className={`flex min-h-[44px] w-full items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer ${focusRingClass}`}
                  >
                    Lihat {item.orderCount} Transaksi
                  </button>
                </div>
              ))}
            </div>

            {/* Tampilan Desktop: Tabel */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#081524]/70 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    <th className="px-4 py-3">Salesperson</th>
                    <th className="px-4 py-3 text-right">SO Valid</th>
                    <th className="px-4 py-3 text-right">Total Box</th>
                    <th className="px-4 py-3 text-right">Omzet</th>
                    <th className="px-4 py-3">Capaian Target</th>
                    <th className="px-4 py-3 text-right">Estimasi Insentif</th>
                    <th className="px-4 py-3 text-right">Rincian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {salespersonRecaps.map((item) => (
                    <tr
                      key={item.name}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors motion-reduce:transition-none"
                    >
                      <td className="px-4 py-3.5 font-semibold text-slate-900 dark:text-white">
                        {item.name}
                      </td>
                      <td className="px-4 py-3.5 text-right text-slate-700 dark:text-slate-200">
                        {item.orderCount}
                      </td>
                      <td className="px-4 py-3.5 text-right text-slate-700 dark:text-slate-200">
                        {item.totalBox.toLocaleString('id-ID')}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-slate-900 dark:text-white">
                        {formatRupiah(item.totalRevenue)}
                      </td>
                      <td className="px-4 py-3.5">
                        {hasTargetConfigured ? (
                          <div className="w-40 space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span
                                className={
                                  item.targetReached
                                    ? 'font-semibold text-emerald-700 dark:text-emerald-300'
                                    : 'font-medium text-slate-700 dark:text-slate-300'
                                }
                              >
                                {item.targetRatio}%
                              </span>
                              <span className="text-slate-600 dark:text-slate-400">
                                {item.targetReached ? 'Tercapai' : 'Proses'}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                              <div
                                className={`h-full rounded-full ${
                                  item.targetReached
                                    ? 'bg-emerald-600 dark:bg-emerald-400'
                                    : 'bg-[#1b2b44] dark:bg-sky-500'
                                }`}
                                style={{ width: `${Math.min(100, item.targetRatio || 0)}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-600 dark:text-slate-400">
                            Target belum diatur
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-[#0f2b48] dark:text-sky-300">
                        {formatRupiah(item.incentive)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setDetailSalesperson(item)}
                          className={`inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${focusRingClass}`}
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Modal Detail Transaksi Salesperson */}
      {detailSalesperson && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setDetailSalesperson(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="insentif-detail-title"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1e33] shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#081524] px-5 py-3.5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Rincian Transaksi · {activePeriodLabel}
                </p>
                <h3 id="insentif-detail-title" className="text-base font-bold text-slate-900 dark:text-white">
                  {detailSalesperson.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailSalesperson(null)}
                aria-label="Tutup rincian transaksi"
                className={`flex h-11 w-11 -mr-2 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer ${focusRingClass}`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-xs">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081524] p-3">
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">Total Omzet</p>
                  <p className="mt-0.5 font-bold text-slate-900 dark:text-white">
                    {formatRupiah(detailSalesperson.totalRevenue)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081524] p-3">
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">Volume Box</p>
                  <p className="mt-0.5 font-bold text-slate-900 dark:text-white">
                    {detailSalesperson.totalBox.toLocaleString('id-ID')} box ({detailSalesperson.orderCount} SO)
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081524] p-3">
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">Estimasi Insentif</p>
                  <p className="mt-0.5 font-bold text-[#0f2b48] dark:text-sky-300">
                    {formatRupiah(detailSalesperson.incentive)}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#081524] text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <th className="px-3 py-2.5">No. SO</th>
                      <th className="px-3 py-2.5">Tanggal</th>
                      <th className="px-3 py-2.5">Pelanggan</th>
                      <th className="px-3 py-2.5 text-right">Box</th>
                      <th className="px-3 py-2.5 text-right">Nilai</th>
                      <th className="px-3 py-2.5 text-right">Insentif</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {detailSalesperson.orders.map((ord, idx) => (
                      <tr key={`${ord.id || 'so'}-${idx}`}>
                        <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {ord.id || ord.invoice || '-'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {ord.date || ord.rawDate || '-'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 dark:text-slate-200">
                          {ord.customer || '-'}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-700 dark:text-slate-200">
                          {ord.box}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium text-slate-900 dark:text-white whitespace-nowrap">
                          {formatRupiah(ord.revenue)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-[#0f2b48] dark:text-sky-300 whitespace-nowrap">
                          {formatRupiah(ord.orderIncentive)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081524] px-5 py-3">
              <button
                type="button"
                onClick={() => setDetailSalesperson(null)}
                className={`min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1e33] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${focusRingClass}`}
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
