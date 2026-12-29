import { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Download, RotateCcw, Search, X } from 'lucide-react';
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

const PERIOD_PAGE_SIZE = 10;

const PERIOD_MODES = [
  { id: 'daily', label: 'Per Hari', exportSuffix: 'Harian' },
  { id: 'weekly', label: 'Per Minggu', exportSuffix: 'Mingguan' },
  { id: 'monthly', label: 'Per Bulan', exportSuffix: 'Bulanan' },
  { id: 'yearly', label: 'Per Tahun', exportSuffix: 'Tahunan' },
];

const WEEK_OPTIONS = [
  { value: 'all', label: 'Semua Minggu' },
  { value: '1', label: 'Minggu 1 (Tgl 1-7)' },
  { value: '2', label: 'Minggu 2 (Tgl 8-14)' },
  { value: '3', label: 'Minggu 3 (Tgl 15-21)' },
  { value: '4', label: 'Minggu 4 (Tgl 22-28)' },
  { value: '5', label: 'Minggu 5 (Tgl 29-31)' },
];

const DELIVERED_WAREHOUSE_STATUSES = new Set([
  'terkirim',
  'dalam pengiriman',
  'selesai',
  'sedang dikirim',
  'terkirim (lunas)',
  'terkirim (belum lunas)',
]);

const focusRingClass =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f2b48] dark:focus-visible:outline-sky-400';

const getTodayIso = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getCurrentMonthKey = () => getTodayIso().slice(0, 7);
const getCurrentYearKey = () => getTodayIso().slice(0, 4);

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

const parseOrderYearKey = (rawDate, displayDate) => {
  const iso = parseOrderIsoDate(rawDate, displayDate);
  return iso ? iso.slice(0, 4) : '';
};

const formatYearLabel = (yearKey) => {
  if (!yearKey || yearKey === 'all') return 'Semua Tahun';
  if (yearKey === 'unknown') return 'Tahun tidak tercatat';
  return `Tahun ${yearKey}`;
};

const formatMonthLabel = (monthKey) => {
  if (!monthKey || monthKey === 'all') return 'Semua Bulan';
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

const formatDailyLabel = (isoDate) => {
  if (!isoDate || isoDate === 'unknown') return 'Tanggal tidak tercatat';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const getWeekInfoFromIso = (isoDate) => {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return {
      weekKey: 'unknown',
      yearKey: 'unknown',
      monthKey: 'unknown',
      weekNumber: 0,
      label: 'Tanggal tidak tercatat',
      rangeLabel: '-',
    };
  }
  const [year, month, day] = isoDate.split('-').map(Number);
  const monthKey = isoDate.slice(0, 7);
  const yearKey = isoDate.slice(0, 4);
  const weekNumber = Math.min(5, Math.ceil(day / 7));
  const startDay = (weekNumber - 1) * 7 + 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  const endDay = Math.min(weekNumber * 7, daysInMonth);
  const shortMonth = formatShortMonth(monthKey);

  return {
    weekKey: `${monthKey}-W${weekNumber}`,
    yearKey,
    monthKey,
    weekNumber,
    label: `Minggu ${weekNumber} · ${shortMonth}`,
    rangeLabel: startDay === endDay ? `${startDay} ${shortMonth}` : `${startDay}-${endDay} ${shortMonth}`,
  };
};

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

const isOrderRetur = (order) => String(order?.status || '').toLowerCase() === 'retur';

const isOrderEligibleConfirmed = (order) => {
  if (isOrderCancelled(order) || isOrderRetur(order)) return false;
  const status = String(order?.status || '').toLowerCase();
  const backendStatus = String(order?.backendStatus || '').toLowerCase();
  return (
    status === 'dikonfirmasi' ||
    status === 'selesai' ||
    backendStatus === 'diproses' ||
    backendStatus === 'selesai'
  );
};

const isOrderDelivered = (order) => {
  const backendStatus = String(order?.backendStatus || '').trim();
  const shipmentStatus = String(order?.shipmentStatus || '').trim();
  const warehouseStatus = String(order?.warehouseStatus || '').trim().toLowerCase();
  const status = String(order?.status || '').trim().toLowerCase();
  return (
    backendStatus === 'Selesai' ||
    shipmentStatus === 'Selesai' ||
    shipmentStatus === 'Diperjalanan' ||
    DELIVERED_WAREHOUSE_STATUSES.has(warehouseStatus) ||
    DELIVERED_WAREHOUSE_STATUSES.has(status)
  );
};

const getCustomerKey = (order) => {
  const name = String(order?.customer || '').trim().toLowerCase();
  return name && name !== '-' ? name : '';
};

const getSalespersonName = (order) => String(order?.salesperson || '').trim() || 'Tim Sales';

const calculateIncentive = (method, rateValue, totalBox, totalRevenue) => (
  method === 'per_box' ? totalBox * rateValue : (totalRevenue * rateValue) / 100
);

const buildPeriodRecaps = (orders, getBucketInfo, method, rateValue) => {
  const grouped = new Map();
  orders.forEach((order) => {
    const info = getBucketInfo(order);
    if (!grouped.has(info.key)) {
      grouped.set(info.key, {
        ...info,
        salesSet: new Set(),
        customerSet: new Set(),
        orderCount: 0,
        deliveredCount: 0,
        totalBox: 0,
        totalRevenue: 0,
      });
    }
    const entry = grouped.get(info.key);
    entry.salesSet.add(getSalespersonName(order));
    const customerKey = getCustomerKey(order);
    if (customerKey) entry.customerSet.add(customerKey);
    entry.orderCount += 1;
    if (isOrderDelivered(order)) entry.deliveredCount += 1;
    entry.totalBox += Number(order?.box) || 0;
    entry.totalRevenue += Number(order?.totalValue) || 0;
  });

  return Array.from(grouped.values())
    .map((entry) => ({
      key: entry.key,
      yearKey: entry.yearKey || 'unknown',
      monthKey: entry.monthKey || 'unknown',
      weekNumber: entry.weekNumber || 0,
      isoDate: entry.isoDate || '',
      label: entry.label,
      rangeLabel: entry.rangeLabel || '',
      salesCount: entry.salesSet.size,
      uniqueCustomers: entry.customerSet.size,
      orderCount: entry.orderCount,
      deliveredCount: entry.deliveredCount,
      totalBox: entry.totalBox,
      totalRevenue: entry.totalRevenue,
      avgOrderValue: entry.orderCount > 0 ? entry.totalRevenue / entry.orderCount : 0,
      incentive: calculateIncentive(method, rateValue, entry.totalBox, entry.totalRevenue),
    }))
    .sort((a, b) => {
      if (a.key === 'unknown') return 1;
      if (b.key === 'unknown') return -1;
      return b.key.localeCompare(a.key);
    });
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

const sanitizeFilenamePart = (value) => (
  String(value || 'Data').trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Data'
);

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

  const [selectedYear, setSelectedYear] = useState('all');
  const [selectedMonth, setSelectedMonth] = useState('all');
  const [selectedWeek, setSelectedWeek] = useState('all');
  const [selectedDate, setSelectedDate] = useState('');
  const [periodBreakdownMode, setPeriodBreakdownMode] = useState('daily');
  const [periodPage, setPeriodPage] = useState(1);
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

  const resetPeriods = () => {
    setSelectedYear('all');
    setSelectedMonth('all');
    setSelectedWeek('all');
    setSelectedDate('');
    setPeriodPage(1);
  };

  const handleSelectToday = () => {
    const today = getTodayIso();
    setSelectedYear(today.slice(0, 4));
    setSelectedMonth(today.slice(0, 7));
    setSelectedWeek('all');
    setSelectedDate(today);
    setPeriodBreakdownMode('daily');
    setPeriodPage(1);
  };

  const hasActivePeriodFilter = Boolean(
    selectedYear !== 'all' || selectedMonth !== 'all' || selectedWeek !== 'all' || selectedDate
  );

  const availableYears = useMemo(() => {
    const years = new Set([getCurrentYearKey()]);
    salesOrders.forEach((order) => {
      const key = parseOrderYearKey(order?.rawDate, order?.detailDate || order?.date);
      if (key) years.add(key);
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [salesOrders]);

  const availableMonths = useMemo(() => {
    const months = new Set();
    const currentMonth = getCurrentMonthKey();
    if (selectedYear === 'all' || currentMonth.startsWith(selectedYear)) {
      months.add(currentMonth);
    }
    salesOrders.forEach((order) => {
      const key = parseOrderMonthKey(order?.rawDate, order?.detailDate || order?.date);
      if (key && (selectedYear === 'all' || key.startsWith(selectedYear))) {
        months.add(key);
      }
    });
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [salesOrders, selectedYear]);

  const rateValue = useMemo(() => (
    config.method === 'per_box'
      ? parseNumericInput(config.ratePerBox)
      : parseNumericInput(config.ratePercent)
  ), [config.method, config.ratePerBox, config.ratePercent]);

  const targetValue = useMemo(() => parseNumericInput(config.monthlyTarget), [config.monthlyTarget]);

  const { statusEligibleOrders, excludedSummary } = useMemo(() => {
    const eligible = [];
    let cancelled = 0;
    let retur = 0;
    let unconfirmed = 0;

    salesOrders.forEach((order) => {
      if (config.statusScope === 'confirmed') {
        if (isOrderEligibleConfirmed(order)) {
          eligible.push(order);
        } else if (isOrderCancelled(order)) {
          cancelled += 1;
        } else if (isOrderRetur(order)) {
          retur += 1;
        } else {
          unconfirmed += 1;
        }
      } else if (!isOrderCancelled(order)) {
        eligible.push(order);
      } else {
        cancelled += 1;
      }
    });

    return {
      statusEligibleOrders: eligible,
      excludedSummary: {
        totalExcluded: salesOrders.length - eligible.length,
        cancelled,
        retur,
        unconfirmed,
      },
    };
  }, [salesOrders, config.statusScope]);

  const yearFilteredOrders = useMemo(() => {
    if (selectedYear === 'all') return statusEligibleOrders;
    return statusEligibleOrders.filter(
      (order) => parseOrderYearKey(order?.rawDate, order?.detailDate || order?.date) === selectedYear
    );
  }, [statusEligibleOrders, selectedYear]);

  const monthFilteredOrders = useMemo(() => {
    if (selectedMonth === 'all') return yearFilteredOrders;
    return yearFilteredOrders.filter(
      (order) => parseOrderMonthKey(order?.rawDate, order?.detailDate || order?.date) === selectedMonth
    );
  }, [yearFilteredOrders, selectedMonth]);

  const weekFilteredOrders = useMemo(() => {
    if (selectedWeek === 'all') return monthFilteredOrders;
    const targetWeekNumber = Number(selectedWeek);
    return monthFilteredOrders.filter((order) => {
      const iso = parseOrderIsoDate(order?.rawDate, order?.detailDate || order?.date);
      return getWeekInfoFromIso(iso).weekNumber === targetWeekNumber;
    });
  }, [monthFilteredOrders, selectedWeek]);

  const filteredOrders = useMemo(() => {
    if (!selectedDate) return weekFilteredOrders;
    return statusEligibleOrders.filter(
      (order) => parseOrderIsoDate(order?.rawDate, order?.detailDate || order?.date) === selectedDate
    );
  }, [selectedDate, statusEligibleOrders, weekFilteredOrders]);

  const dailyRecaps = useMemo(() => buildPeriodRecaps(
    monthFilteredOrders,
    (order) => {
      const iso = parseOrderIsoDate(order?.rawDate, order?.detailDate || order?.date) || 'unknown';
      return {
        key: iso,
        yearKey: iso === 'unknown' ? 'unknown' : iso.slice(0, 4),
        monthKey: iso === 'unknown' ? 'unknown' : iso.slice(0, 7),
        isoDate: iso === 'unknown' ? '' : iso,
        label: formatDailyLabel(iso),
      };
    },
    config.method,
    rateValue
  ), [monthFilteredOrders, config.method, rateValue]);

  const weeklyRecaps = useMemo(() => buildPeriodRecaps(
    monthFilteredOrders,
    (order) => {
      const iso = parseOrderIsoDate(order?.rawDate, order?.detailDate || order?.date);
      const info = getWeekInfoFromIso(iso);
      return {
        key: info.weekKey,
        yearKey: info.yearKey,
        monthKey: info.monthKey,
        weekNumber: info.weekNumber,
        label: info.label,
        rangeLabel: info.rangeLabel,
      };
    },
    config.method,
    rateValue
  ), [monthFilteredOrders, config.method, rateValue]);

  const monthlyRecaps = useMemo(() => buildPeriodRecaps(
    yearFilteredOrders,
    (order) => {
      const monthKey = parseOrderMonthKey(order?.rawDate, order?.detailDate || order?.date) || 'unknown';
      return {
        key: monthKey,
        yearKey: monthKey === 'unknown' ? 'unknown' : monthKey.slice(0, 4),
        monthKey,
        label: formatMonthLabel(monthKey),
      };
    },
    config.method,
    rateValue
  ), [yearFilteredOrders, config.method, rateValue]);

  const yearlyRecaps = useMemo(() => buildPeriodRecaps(
    statusEligibleOrders,
    (order) => {
      const yearKey = parseOrderYearKey(order?.rawDate, order?.detailDate || order?.date) || 'unknown';
      return {
        key: yearKey,
        yearKey,
        label: formatYearLabel(yearKey),
      };
    },
    config.method,
    rateValue
  ), [statusEligibleOrders, config.method, rateValue]);

  const periodRecapsByMode = {
    daily: dailyRecaps,
    weekly: weeklyRecaps,
    monthly: monthlyRecaps,
    yearly: yearlyRecaps,
  };

  const activePeriodRecaps = periodRecapsByMode[periodBreakdownMode];
  const totalPeriodPages = Math.max(1, Math.ceil(activePeriodRecaps.length / PERIOD_PAGE_SIZE));
  const safePeriodPage = Math.min(periodPage, totalPeriodPages);
  const periodStartIndex = (safePeriodPage - 1) * PERIOD_PAGE_SIZE;
  const paginatedPeriodRecaps = activePeriodRecaps.slice(
    periodStartIndex,
    periodStartIndex + PERIOD_PAGE_SIZE
  );
  const activeModeMeta = PERIOD_MODES.find((item) => item.id === periodBreakdownMode) || PERIOD_MODES[0];

  const activePeriodLabel = useMemo(() => {
    if (selectedDate) return formatDailyLabel(selectedDate);
    if (selectedMonth !== 'all') {
      const monthText = formatMonthLabel(selectedMonth);
      if (selectedWeek !== 'all') {
        const weekText = WEEK_OPTIONS.find((item) => item.value === selectedWeek)?.label || `Minggu ${selectedWeek}`;
        return `${monthText} · ${weekText}`;
      }
      return monthText;
    }
    if (selectedYear !== 'all') {
      if (selectedWeek !== 'all') {
        const weekText = WEEK_OPTIONS.find((item) => item.value === selectedWeek)?.label || `Minggu ${selectedWeek}`;
        return `${formatYearLabel(selectedYear)} · ${weekText}`;
      }
      return formatYearLabel(selectedYear);
    }
    if (selectedWeek !== 'all') {
      const weekText = WEEK_OPTIONS.find((item) => item.value === selectedWeek)?.label || `Minggu ${selectedWeek}`;
      return `Semua Periode · ${weekText}`;
    }
    return 'Semua Periode';
  }, [selectedDate, selectedMonth, selectedWeek, selectedYear]);

  const totalPeriodRevenueAll = useMemo(
    () => filteredOrders.reduce((sum, order) => sum + (Number(order?.totalValue) || 0), 0),
    [filteredOrders]
  );

  const salespersonRecaps = useMemo(() => {
    const grouped = new Map();

    filteredOrders.forEach((order) => {
      const name = getSalespersonName(order);
      if (!grouped.has(name)) {
        grouped.set(name, {
          name,
          orderCount: 0,
          deliveredCount: 0,
          customerSet: new Set(),
          totalBox: 0,
          totalRevenue: 0,
          orders: [],
        });
      }

      const entry = grouped.get(name);
      const box = Number(order?.box) || 0;
      const revenue = Number(order?.totalValue) || 0;
      const delivered = isOrderDelivered(order);
      const orderIncentive = calculateIncentive(config.method, rateValue, box, revenue);

      entry.orderCount += 1;
      if (delivered) entry.deliveredCount += 1;
      const customerKey = getCustomerKey(order);
      if (customerKey) entry.customerSet.add(customerKey);
      entry.totalBox += box;
      entry.totalRevenue += revenue;
      entry.orders.push({
        ...order,
        box,
        revenue,
        delivered,
        orderIncentive,
      });
    });

    const query = searchSales.trim().toLowerCase();

    return Array.from(grouped.values())
      .map((entry) => {
        const incentive = calculateIncentive(config.method, rateValue, entry.totalBox, entry.totalRevenue);
        const targetRatio = targetValue > 0 ? Math.round((entry.totalRevenue / targetValue) * 100) : null;
        const targetReached = targetValue > 0 && entry.totalRevenue >= targetValue;
        const avgOrderValue = entry.orderCount > 0 ? entry.totalRevenue / entry.orderCount : 0;
        const contributionPercent = totalPeriodRevenueAll > 0
          ? Math.round((entry.totalRevenue / totalPeriodRevenueAll) * 1000) / 10
          : 0;

        return {
          name: entry.name,
          orderCount: entry.orderCount,
          deliveredCount: entry.deliveredCount,
          uniqueCustomers: entry.customerSet.size,
          totalBox: entry.totalBox,
          totalRevenue: entry.totalRevenue,
          avgOrderValue,
          contributionPercent,
          incentive,
          targetRatio,
          targetReached,
          orders: entry.orders,
        };
      })
      .filter((entry) => !query || entry.name.toLowerCase().includes(query))
      .sort((a, b) => b.totalRevenue - a.totalRevenue || b.totalBox - a.totalBox);
  }, [filteredOrders, config.method, rateValue, targetValue, searchSales, totalPeriodRevenueAll]);

  const summary = useMemo(() => {
    const customerSet = new Set();
    salespersonRecaps.forEach((item) => {
      item.orders.forEach((ord) => {
        const key = getCustomerKey(ord);
        if (key) customerSet.add(key);
      });
    });

    const totalRevenue = salespersonRecaps.reduce((sum, item) => sum + item.totalRevenue, 0);
    const totalBox = salespersonRecaps.reduce((sum, item) => sum + item.totalBox, 0);
    const totalOrders = salespersonRecaps.reduce((sum, item) => sum + item.orderCount, 0);
    const deliveredCount = salespersonRecaps.reduce((sum, item) => sum + item.deliveredCount, 0);
    const totalIncentive = salespersonRecaps.reduce((sum, item) => sum + item.incentive, 0);
    const reachedCount = salespersonRecaps.filter((item) => item.targetReached).length;
    const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;
    const effectiveRatePercent = totalRevenue > 0 ? (totalIncentive / totalRevenue) * 100 : 0;

    return {
      totalRevenue,
      totalBox,
      totalOrders,
      deliveredCount,
      uniqueCustomers: customerSet.size,
      totalIncentive,
      reachedCount,
      avgOrderValue,
      effectiveRatePercent,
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

  const showExportToast = (message) => {
    setExportFeedback(message);
    setTimeout(() => setExportFeedback(''), 4000);
  };

  const handleExport = () => {
    if (salespersonRecaps.length === 0) return;
    const rows = salespersonRecaps.map((item, index) => ({
      No: index + 1,
      Salesperson: item.name,
      Periode: activePeriodLabel,
      'SO Valid': item.orderCount,
      'SO Terkirim': item.deliveredCount,
      'Pelanggan Unik': item.uniqueCustomers,
      'Total Box': item.totalBox,
      'Omzet (Rp)': Math.round(item.totalRevenue),
      'Rata-rata / SO (Rp)': Math.round(item.avgOrderValue),
      'Kontribusi Omzet (%)': `${item.contributionPercent}%`,
      'Target Bulanan (Rp)': targetValue > 0 ? Math.round(targetValue) : 0,
      'Capaian (%)': item.targetRatio !== null ? `${item.targetRatio}%` : 'Belum diatur',
      'Estimasi Insentif (Rp)': Math.round(item.incentive),
    }));

    const filePeriod = selectedDate
      ? selectedDate
      : selectedMonth !== 'all'
        ? `${selectedMonth}${selectedWeek === 'all' ? '' : `_M${selectedWeek}`}`
        : selectedYear !== 'all'
          ? `Tahun_${selectedYear}${selectedWeek === 'all' ? '' : `_M${selectedWeek}`}`
          : 'Semua_Periode';

    const fileName = `Rekap_Insentif_KIKY_${filePeriod}.xlsx`;
    exportToExcel(rows, fileName, 'Rekap Insentif');
    showExportToast(`File ${fileName} (${rows.length} sales) diunduh.`);
  };

  const handleExportPeriodRecap = () => {
    if (activePeriodRecaps.length === 0) return;

    const rows = activePeriodRecaps.map((item, index) => ({
      No: index + 1,
      Periode: item.label,
      ...(periodBreakdownMode === 'weekly' ? { 'Rentang Tanggal': item.rangeLabel } : {}),
      'Sales Aktif': item.salesCount,
      'Pelanggan Unik': item.uniqueCustomers,
      'SO Valid': item.orderCount,
      'SO Terkirim': item.deliveredCount,
      'Total Box': item.totalBox,
      'Omzet (Rp)': Math.round(item.totalRevenue),
      'Rata-rata / SO (Rp)': Math.round(item.avgOrderValue),
      'Estimasi Insentif (Rp)': Math.round(item.incentive),
    }));

    const fileName = `Rekap_Insentif_${activeModeMeta.exportSuffix}_KIKY.xlsx`;
    exportToExcel(rows, fileName, `Rekap ${activeModeMeta.exportSuffix}`);
    showExportToast(`File ${fileName} (${rows.length} periode) diunduh.`);
  };

  const handleExportSalesDetail = (salesItem) => {
    if (!salesItem || salesItem.orders.length === 0) return;
    const rows = salesItem.orders.map((ord, idx) => ({
      No: idx + 1,
      'No. SO': ord.id || ord.invoice || '-',
      Tanggal: ord.date || ord.rawDate || '-',
      Pelanggan: ord.customer || '-',
      Kota: ord.city || '-',
      Barang: ord.itemDesc || '-',
      Status: ord.status || '-',
      'Status Gudang': ord.warehouseStatus || '-',
      Box: ord.box,
      'Nilai (Rp)': Math.round(ord.revenue),
      'Estimasi Insentif (Rp)': Math.round(ord.orderIncentive),
    }));

    const fileName = `Detail_Insentif_${sanitizeFilenamePart(salesItem.name)}.xlsx`;
    exportToExcel(rows, fileName, 'Detail Transaksi');
    showExportToast(`File ${fileName} (${rows.length} transaksi) diunduh.`);
  };

  const isRowSelected = (row) => {
    if (periodBreakdownMode === 'daily') return selectedDate === row.isoDate;
    if (periodBreakdownMode === 'weekly') {
      return !selectedDate && selectedMonth === row.monthKey && selectedWeek === String(row.weekNumber);
    }
    if (periodBreakdownMode === 'monthly') {
      return !selectedDate && selectedMonth === row.monthKey && selectedWeek === 'all';
    }
    return !selectedDate && selectedYear === row.yearKey && selectedMonth === 'all' && selectedWeek === 'all';
  };

  const handleTogglePeriodRow = (row) => {
    if (isRowSelected(row)) {
      if (periodBreakdownMode === 'daily') {
        setSelectedDate('');
      } else if (periodBreakdownMode === 'weekly') {
        setSelectedWeek('all');
      } else if (periodBreakdownMode === 'monthly') {
        setSelectedMonth('all');
      } else {
        setSelectedYear('all');
      }
      return;
    }

    if (periodBreakdownMode === 'daily' && row.isoDate) {
      setSelectedYear(row.yearKey);
      setSelectedMonth(row.monthKey);
      setSelectedWeek('all');
      setSelectedDate(row.isoDate);
    } else if (periodBreakdownMode === 'weekly' && row.monthKey !== 'unknown') {
      setSelectedYear(row.yearKey);
      setSelectedMonth(row.monthKey);
      setSelectedWeek(String(row.weekNumber));
      setSelectedDate('');
    } else if (periodBreakdownMode === 'monthly' && row.monthKey !== 'unknown') {
      setSelectedYear(row.yearKey);
      setSelectedMonth(row.monthKey);
      setSelectedWeek('all');
      setSelectedDate('');
    } else if (periodBreakdownMode === 'yearly' && row.yearKey !== 'unknown') {
      setSelectedYear(row.yearKey);
      setSelectedMonth('all');
      setSelectedWeek('all');
      setSelectedDate('');
    }
  };

  const hasRateConfigured = rateValue > 0;
  const hasTargetConfigured = targetValue > 0;

  const excludedDetails = [];
  if (excludedSummary.unconfirmed > 0) excludedDetails.push(`${excludedSummary.unconfirmed} belum dikonfirmasi`);
  if (excludedSummary.retur > 0) excludedDetails.push(`${excludedSummary.retur} retur`);
  if (excludedSummary.cancelled > 0) excludedDetails.push(`${excludedSummary.cancelled} batal`);

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Rekap Insentif Sales
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            Ringkasan omzet, volume box, pelanggan unik, pengiriman, dan estimasi insentif dari harian hingga tahunan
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
          className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-800 dark:text-rose-200"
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

      {/* Panel Pengaturan Perhitungan & Filter Periode */}
      <section
        aria-label="Pengaturan parameter rekap insentif"
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Filter Periode &amp; Parameter Insentif
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Pilih rentang harian, mingguan, bulanan, atau tahunan. Pengaturan tarif tersimpan otomatis di browser Anda.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSelectToday}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
            >
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hari Ini</span>
            </button>
            {hasActivePeriodFilter && (
              <button
                type="button"
                onClick={resetPeriods}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset Periode</span>
              </button>
            )}
            <button
              type="button"
              onClick={resetConfig}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Tarif</span>
            </button>
          </div>
        </div>

        {/* Baris 1: Filter Waktu (Tahun / Bulan / Minggu / Tanggal Harian) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="insentif-year"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Periode Tahun
            </label>
            <select
              id="insentif-year"
              value={selectedYear}
              onChange={(e) => {
                const nextYear = e.target.value;
                setSelectedYear(nextYear);
                if (nextYear !== 'all' && selectedMonth !== 'all' && !selectedMonth.startsWith(nextYear)) {
                  setSelectedMonth('all');
                }
                if (nextYear !== 'all' && selectedDate && !selectedDate.startsWith(nextYear)) {
                  setSelectedDate('');
                }
                setPeriodPage(1);
              }}
              className={`min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 cursor-pointer ${focusRingClass}`}
            >
              <option value="all">Semua Tahun</option>
              {availableYears.map((yearKey) => (
                <option key={yearKey} value={yearKey}>
                  {yearKey}
                </option>
              ))}
            </select>
          </div>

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
                const nextMonth = e.target.value;
                setSelectedMonth(nextMonth);
                if (nextMonth !== 'all') {
                  setSelectedYear(nextMonth.slice(0, 4));
                } else {
                  setSelectedWeek('all');
                }
                setSelectedDate('');
                setPeriodPage(1);
              }}
              className={`min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 cursor-pointer ${focusRingClass}`}
            >
              <option value="all">Semua Bulan</option>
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
              onChange={(e) => {
                setSelectedWeek(e.target.value);
                setSelectedDate('');
                setPeriodPage(1);
              }}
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
              htmlFor="insentif-date"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Tanggal (Harian)
            </label>
            <input
              id="insentif-date"
              type="date"
              value={selectedDate}
              onChange={(e) => {
                const nextDate = e.target.value;
                setSelectedDate(nextDate);
                if (nextDate) {
                  setSelectedYear(nextDate.slice(0, 4));
                  setSelectedMonth(nextDate.slice(0, 7));
                  setSelectedWeek('all');
                }
                setPeriodPage(1);
              }}
              className={`min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 ${focusRingClass}`}
            />
          </div>
        </div>

        {/* Baris 2: Parameter Perhitungan */}
        <div className="grid grid-cols-1 gap-3 border-t border-slate-200 dark:border-slate-800 pt-3 sm:grid-cols-2 lg:grid-cols-4">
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
              onChange={(e) => {
                updateConfig({ statusScope: e.target.value });
                setPeriodPage(1);
              }}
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

        {/* Transparansi Dasar Data */}
        {salesOrders.length > 0 && (
          <p className="text-[11px] text-slate-600 dark:text-slate-300 border-t border-slate-200 dark:border-slate-800 pt-3">
            Dasar data aktif: <strong>{statusEligibleOrders.length}</strong> SO valid dihitung dari{' '}
            <strong>{salesOrders.length}</strong> total SO
            {excludedSummary.totalExcluded > 0 && (
              <span>
                {' '}
                ({excludedSummary.totalExcluded} dikecualikan: {excludedDetails.join(', ')})
              </span>
            )}
            .
          </p>
        )}
      </section>

      {/* 4 Kartu Ringkasan */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 sm:gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Omzet Terhitung</p>
          <p className="mt-1 text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatRupiah(summary.totalRevenue)}
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
            {summary.totalOrders} SO &middot; {summary.uniqueCustomers} pelanggan unik
            {summary.totalOrders > 0 ? ` · rata-rata ${formatRupiah(summary.avgOrderValue)}/SO` : ''}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Volume &amp; Pengiriman</p>
          <p className="mt-1 text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums">
            {summary.totalBox.toLocaleString('id-ID')}{' '}
            <span className="text-xs font-normal text-slate-600 dark:text-slate-300">box</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
            {summary.deliveredCount} SO terkirim dari {summary.totalOrders} SO &middot; {activePeriodLabel}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Capaian Target</p>
          <p className="mt-1 text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums">
            {hasTargetConfigured ? `${summary.reachedCount} / ${summary.salesCount} sales` : 'Belum diatur'}
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
            {hasTargetConfigured
              ? `Target ${formatRupiah(targetValue)} per sales`
              : 'Isi Target Bulanan di atas untuk mengukur'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Estimasi Total Insentif</p>
          <p className="mt-1 text-lg sm:text-xl font-bold text-[#0f2b48] dark:text-sky-300 tabular-nums">
            {hasRateConfigured ? formatRupiah(summary.totalIncentive) : 'Rp 0'}
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
            {hasRateConfigured
              ? config.method === 'per_box'
                ? `Tarif ${formatRupiah(rateValue)} / box${summary.totalRevenue > 0 ? ` (${summary.effectiveRatePercent.toFixed(2)}% omzet)` : ''}`
                : `Komisi ${rateValue}% dari omzet`
              : 'Isi tarif komisi di atas untuk menghitung'}
          </p>
        </div>
      </div>

      {/* Rekap Periode: Per Hari / Per Minggu / Per Bulan / Per Tahun */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Rekap Penjualan &amp; Insentif Per Periode
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {periodBreakdownMode === 'daily'
                ? `Rincian per hari (${formatMonthLabel(selectedMonth)}). Klik Filter untuk memfokuskan tanggal tersebut.`
                : periodBreakdownMode === 'weekly'
                  ? `Rincian per minggu (${formatMonthLabel(selectedMonth)}). Klik Filter untuk memfokuskan minggu tersebut.`
                  : periodBreakdownMode === 'monthly'
                    ? `Rincian per bulan (${formatYearLabel(selectedYear)}). Klik Filter untuk memfokuskan bulan tersebut.`
                    : 'Perbandingan performa penjualan dan insentif per tahun. Klik Filter untuk memfokuskan tahun tersebut.'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex flex-wrap rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#081524] p-1 gap-0.5">
              {PERIOD_MODES.map((mode) => {
                const isActive = periodBreakdownMode === mode.id;
                const count = periodRecapsByMode[mode.id].length;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setPeriodBreakdownMode(mode.id);
                      setPeriodPage(1);
                    }}
                    className={`min-h-[44px] rounded-md px-3 py-1.5 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass} ${
                      isActive
                        ? 'bg-[#1b2b44] dark:bg-sky-700 text-white shadow-2xs'
                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {mode.label} ({count})
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleExportPeriodRecap}
              disabled={activePeriodRecaps.length === 0}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ekspor {activeModeMeta.exportSuffix}</span>
            </button>
          </div>
        </div>

        {activePeriodRecaps.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-600 dark:text-slate-300">
            Belum ada data transaksi yang memenuhi filter saat ini untuk ditampilkan {activeModeMeta.label.toLowerCase()}.
          </div>
        ) : (
          <>
            {/* Mobile: Kartu Periode */}
            <div className="divide-y divide-slate-200 dark:divide-slate-800 md:hidden">
              {paginatedPeriodRecaps.map((row) => {
                const selected = isRowSelected(row);
                const canFilter = row.key !== 'unknown';
                return (
                  <div key={row.key} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">{row.label}</p>
                        {periodBreakdownMode === 'weekly' && (
                          <p className="text-xs text-slate-600 dark:text-slate-300">{row.rangeLabel}</p>
                        )}
                      </div>
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                        {row.orderCount} SO &middot; {row.totalBox.toLocaleString('id-ID')} box
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {row.salesCount} sales &middot; {row.uniqueCustomers} pelanggan &middot; {row.deliveredCount} terkirim &middot; rata-rata {formatRupiah(row.avgOrderValue)}/SO
                    </p>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-slate-50 dark:bg-[#081524] p-2.5">
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">Omzet</p>
                        <p className="mt-0.5 font-semibold text-slate-900 dark:text-white tabular-nums">
                          {formatRupiah(row.totalRevenue)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 dark:bg-[#081524] p-2.5">
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">Estimasi Insentif</p>
                        <p className="mt-0.5 font-bold text-[#0f2b48] dark:text-sky-300 tabular-nums">
                          {formatRupiah(row.incentive)}
                        </p>
                      </div>
                    </div>

                    {canFilter && (
                      <button
                        type="button"
                        onClick={() => handleTogglePeriodRow(row)}
                        className={`flex min-h-[44px] w-full items-center justify-center rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer ${focusRingClass} ${
                          selected
                            ? 'border-[#1b2b44] bg-[#1b2b44] text-white dark:border-sky-700 dark:bg-sky-700'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#081524] dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        {selected ? 'Filter Aktif (Klik untuk Reset)' : 'Filter Rincian Sales'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop: Tabel Periode */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#081524]/70 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    <th className="px-4 py-3">
                      {periodBreakdownMode === 'daily'
                        ? 'Tanggal'
                        : periodBreakdownMode === 'weekly'
                          ? 'Minggu'
                          : periodBreakdownMode === 'monthly'
                            ? 'Bulan'
                            : 'Tahun'}
                    </th>
                    {periodBreakdownMode === 'weekly' && <th className="px-4 py-3">Rentang Tanggal</th>}
                    <th className="px-4 py-3 text-right">Sales</th>
                    <th className="px-4 py-3 text-right">Pelanggan</th>
                    <th className="px-4 py-3 text-right">SO Valid</th>
                    <th className="px-4 py-3 text-right">Terkirim</th>
                    <th className="px-4 py-3 text-right">Total Box</th>
                    <th className="px-4 py-3 text-right">Omzet</th>
                    <th className="px-4 py-3 text-right">Estimasi Insentif</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {paginatedPeriodRecaps.map((row) => {
                    const selected = isRowSelected(row);
                    const canFilter = row.key !== 'unknown';
                    return (
                      <tr
                        key={row.key}
                        className={`transition-colors motion-reduce:transition-none ${
                          selected
                            ? 'bg-[#eaf0f6]/70 dark:bg-[#102a47]/60'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {row.label}
                        </td>
                        {periodBreakdownMode === 'weekly' && (
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {row.rangeLabel}
                          </td>
                        )}
                        <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-200 tabular-nums">
                          {row.salesCount}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-200 tabular-nums">
                          {row.uniqueCustomers}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-200 tabular-nums">
                          {row.orderCount}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-200 tabular-nums">
                          {row.deliveredCount}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-200 tabular-nums">
                          {row.totalBox.toLocaleString('id-ID')}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <p className="font-semibold text-slate-900 dark:text-white tabular-nums">
                            {formatRupiah(row.totalRevenue)}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                            Avg {formatRupiah(row.avgOrderValue)}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-[#0f2b48] dark:text-sky-300 whitespace-nowrap tabular-nums">
                          {formatRupiah(row.incentive)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canFilter ? (
                            <button
                              type="button"
                              onClick={() => handleTogglePeriodRow(row)}
                              className={`inline-flex min-h-[44px] items-center rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${focusRingClass} ${
                                selected
                                  ? 'border-[#1b2b44] bg-[#1b2b44] text-white dark:border-sky-700 dark:bg-sky-700'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#081524] dark:text-slate-200 dark:hover:bg-slate-800'
                              }`}
                            >
                              {selected ? 'Aktif' : 'Filter'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-600 dark:text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Periode jika lebih dari 10 baris */}
            {activePeriodRecaps.length > PERIOD_PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081524]/60 px-4 py-3">
                <span className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  Menampilkan <strong>{periodStartIndex + 1}-{Math.min(periodStartIndex + PERIOD_PAGE_SIZE, activePeriodRecaps.length)}</strong> dari <strong>{activePeriodRecaps.length}</strong> periode
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePeriodPage <= 1}
                    onClick={() => setPeriodPage((prev) => Math.max(1, prev - 1))}
                    aria-label="Halaman periode sebelumnya"
                    className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1e33] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${focusRingClass}`}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="px-2 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                    {safePeriodPage} / {totalPeriodPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePeriodPage >= totalPeriodPages}
                    onClick={() => setPeriodPage((prev) => Math.min(totalPeriodPages, prev + 1))}
                    aria-label="Halaman periode berikutnya"
                    className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1e33] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${focusRingClass}`}
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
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
              {salespersonRecaps.length} sales ditemukan pada periode {activePeriodLabel}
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
              {hasActivePeriodFilter && (
                <button
                  type="button"
                  onClick={resetPeriods}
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
                      <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        {item.orderCount} SO ({item.deliveredCount} terkirim) &middot; {item.uniqueCustomers} pelanggan &middot; {item.totalBox.toLocaleString('id-ID')} box
                      </p>
                    </div>
                    {hasTargetConfigured && (
                      <span
                        className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          item.targetReached
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                            : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {item.targetRatio}% target
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    Kontribusi {item.contributionPercent}% omzet &middot; rata-rata {formatRupiah(item.avgOrderValue)} / SO
                  </p>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 dark:bg-[#081524] p-2.5">
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">Omzet</p>
                      <p className="mt-0.5 font-semibold text-slate-900 dark:text-white tabular-nums">
                        {formatRupiah(item.totalRevenue)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 dark:bg-[#081524] p-2.5">
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">Estimasi Insentif</p>
                      <p className="mt-0.5 font-bold text-[#0f2b48] dark:text-sky-300 tabular-nums">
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
              <table className="w-full min-w-[880px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#081524]/70 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    <th className="px-4 py-3">Salesperson</th>
                    <th className="px-4 py-3 text-right">SO Valid</th>
                    <th className="px-4 py-3 text-right">Pelanggan Unik</th>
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
                      <td className="px-4 py-3.5 text-right tabular-nums">
                        <p className="font-semibold text-slate-900 dark:text-white">{item.orderCount}</p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">{item.deliveredCount} terkirim</p>
                      </td>
                      <td className="px-4 py-3.5 text-right text-slate-700 dark:text-slate-200 tabular-nums">
                        {item.uniqueCustomers}
                      </td>
                      <td className="px-4 py-3.5 text-right text-slate-700 dark:text-slate-200 tabular-nums">
                        {item.totalBox.toLocaleString('id-ID')}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <p className="font-semibold text-slate-900 dark:text-white tabular-nums">
                          {formatRupiah(item.totalRevenue)}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                          Kontribusi {item.contributionPercent}% &middot; Avg {formatRupiah(item.avgOrderValue)}/SO
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        {hasTargetConfigured ? (
                          <div className="w-40 space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span
                                className={
                                  item.targetReached
                                    ? 'font-semibold text-emerald-800 dark:text-emerald-300'
                                    : 'font-medium text-slate-700 dark:text-slate-200'
                                }
                              >
                                {item.targetRatio}%
                              </span>
                              <span className="text-slate-600 dark:text-slate-300">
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
                          <span className="text-[11px] text-slate-600 dark:text-slate-300">
                            Target belum diatur
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-[#0f2b48] dark:text-sky-300 whitespace-nowrap tabular-nums">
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
            className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1e33] shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#081524] px-5 py-3.5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Rincian Transaksi &middot; {activePeriodLabel}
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
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081524] p-3">
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">Total Omzet</p>
                  <p className="mt-0.5 font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatRupiah(detailSalesperson.totalRevenue)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                    Kontribusi {detailSalesperson.contributionPercent}%
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081524] p-3">
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">Volume &amp; Rata-rata/SO</p>
                  <p className="mt-0.5 font-bold text-slate-900 dark:text-white tabular-nums">
                    {detailSalesperson.totalBox.toLocaleString('id-ID')} box ({detailSalesperson.orderCount} SO)
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    Avg {formatRupiah(detailSalesperson.avgOrderValue)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081524] p-3">
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">Pelanggan &amp; Terkirim</p>
                  <p className="mt-0.5 font-bold text-slate-900 dark:text-white tabular-nums">
                    {detailSalesperson.uniqueCustomers} pelanggan unik
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    {detailSalesperson.deliveredCount} SO terkirim
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081524] p-3">
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">Estimasi Insentif</p>
                  <p className="mt-0.5 font-bold text-[#0f2b48] dark:text-sky-300 tabular-nums">
                    {formatRupiah(detailSalesperson.incentive)}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#081524] text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <th className="px-3 py-2.5">No. SO</th>
                      <th className="px-3 py-2.5">Tanggal</th>
                      <th className="px-3 py-2.5">Pelanggan &amp; Kota</th>
                      <th className="px-3 py-2.5">Barang</th>
                      <th className="px-3 py-2.5">Status</th>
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
                          <p className="font-medium text-slate-900 dark:text-white">{ord.customer || '-'}</p>
                          {ord.city && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300">{ord.city}</p>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 dark:text-slate-200 max-w-[200px]">
                          {ord.itemDesc || '-'}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                              ord.delivered
                                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                                : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {ord.warehouseStatus || ord.status || '-'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-700 dark:text-slate-200 tabular-nums">
                          {ord.box}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                          {formatRupiah(ord.revenue)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-[#0f2b48] dark:text-sky-300 whitespace-nowrap tabular-nums">
                          {formatRupiah(ord.orderIncentive)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081524] px-5 py-3">
              <button
                type="button"
                onClick={() => handleExportSalesDetail(detailSalesperson)}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1e33] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${focusRingClass}`}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Ekspor Detail Sales</span>
              </button>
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
