import { useMemo, useState } from 'react';
import { Check, FileText } from 'lucide-react';

const SURAT_JALAN_LIMIT_DAYS = 5;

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

const getTodayIso = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const toIsoFromDate = (dateObj) => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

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

const readStoredJson = (key, fallback) => {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

export default function Reminder({ user = {}, salesOrders = [] }) {
  const userKey = String(user?.id ?? user?.email ?? user?.username ?? 'default');
  const sjDoneStorageKey = `kiky_sj_reminder_done_v1_${encodeURIComponent(userKey)}`;

  const [doneSjKeys, setDoneSjKeys] = useState(() => {
    const loaded = readStoredJson(sjDoneStorageKey, []);
    return Array.isArray(loaded) ? loaded : [];
  });

  const toggleSuratJalanDone = (sjKey) => {
    const nextKeys = doneSjKeys.includes(sjKey)
      ? doneSjKeys.filter((item) => item !== sjKey)
      : [...doneSjKeys, sjKey];
    setDoneSjKeys(nextKeys);
    try {
      window.localStorage.setItem(sjDoneStorageKey, JSON.stringify(nextKeys));
    } catch (error) {
      console.error('Gagal menyimpan status reminder surat jalan:', error);
    }
  };

  const todayIso = getTodayIso();

  // Reminder otomatis Surat Jalan dari Penjualan selama 5 hari (umur 0..5 hari)
  const suratJalanReminders = useMemo(() => {
    if (!Array.isArray(salesOrders) || salesOrders.length === 0) return [];
    const doneSet = new Set(doneSjKeys);

    return salesOrders
      .filter((order) => {
        const sj = String(order?.noSuratJalan || '').trim();
        const status = String(order?.status || '').toLowerCase();
        if (!sj) return false;
        if (status === 'batal' || status === 'dibatalkan' || status === 'cancelled') return false;
        return true;
      })
      .map((order) => {
        const createdIso = parseOrderIsoDate(order?.rawDate, order?.detailDate || order?.date);
        const rawAge = diffDaysIso(createdIso, todayIso);
        const umurHari = Math.max(0, rawAge);
        const sisaHari = SURAT_JALAN_LIMIT_DAYS - umurHari;
        const batasIso = addDaysIso(createdIso, SURAT_JALAN_LIMIT_DAYS);
        const soNumber = order?.id || order?.invoice || '-';
        const sjKey = `${order.noSuratJalan}:${soNumber}`;

        return {
          sjKey,
          noSuratJalan: order.noSuratJalan,
          isiSuratJalan: order.isiSuratJalan || '',
          soNumber,
          customer: order?.customer || '-',
          city: order?.city || '',
          orderStatus: order?.status || 'Pending',
          warehouseStatus: order?.warehouseStatus || '',
          createdIso,
          batasIso,
          umurHari,
          sisaHari,
          done: doneSet.has(sjKey),
        };
      })
      .filter((item) => item.umurHari <= SURAT_JALAN_LIMIT_DAYS)
      .sort((a, b) => {
        if (Boolean(a.done) !== Boolean(b.done)) return a.done ? 1 : -1;
        return b.umurHari - a.umurHari;
      });
  }, [salesOrders, doneSjKeys, todayIso]);

  const stats = useMemo(() => {
    const active = suratJalanReminders.filter((item) => !item.done);
    const nearLimit = active.filter((item) => item.umurHari >= 3);
    const done = suratJalanReminders.filter((item) => item.done);
    return {
      activeCount: active.length,
      nearLimitCount: nearLimit.length,
      doneCount: done.length,
    };
  }, [suratJalanReminders]);

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
          Reminder Surat Jalan
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Pantau umur surat jalan dari Penjualan selama masa pantau 5 hari
        </p>
      </div>

      {/* 3 Ringkasan Status */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Surat Jalan Aktif (0–5 Hari)</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {stats.activeCount} <span className="text-xs font-normal text-slate-400">surat jalan</span>
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Mendekati Batas (H4–H5)</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {stats.nearLimitCount} <span className="text-xs font-normal text-slate-400">surat jalan</span>
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Selesai Dipantau</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {stats.doneCount} <span className="text-xs font-normal text-slate-400">surat jalan</span>
          </p>
        </div>
      </div>

      {/* Reminder Otomatis Umur Surat Jalan dari Penjualan (5 Hari) */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-slate-500 dark:text-slate-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Umur Surat Jalan (Masa Pantau 5 Hari)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Otomatis muncul sejak surat jalan dibuat dari Penjualan selama 5 hari
              </p>
            </div>
          </div>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {suratJalanReminders.length} surat jalan
          </span>
        </div>

        {suratJalanReminders.length > 0 ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {suratJalanReminders.map((item) => {
              const isLastDay = !item.done && item.sisaHari <= 0;
              const isNearLimit = !item.done && item.umurHari >= 3 && item.sisaHari > 0;
              const activeDayStep = Math.min(SURAT_JALAN_LIMIT_DAYS, item.umurHari + 1);

              return (
                <div
                  key={item.sjKey}
                  className="p-4 space-y-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleSuratJalanDone(item.sjKey)}
                        aria-label={item.done ? 'Aktifkan kembali reminder surat jalan' : 'Tandai surat jalan selesai'}
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors cursor-pointer ${
                          item.done
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#081524] hover:border-[#1b2b44] dark:hover:border-sky-400'
                        }`}
                      >
                        {item.done && <Check className="h-3.5 w-3.5" />}
                      </button>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-mono text-xs font-bold ${
                              item.done
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {item.noSuratJalan}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {item.soNumber}
                          </span>
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            {item.customer}{item.city ? ` (${item.city})` : ''}
                          </span>
                        </div>

                        {item.isiSuratJalan && (
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 break-words">
                            {item.isiSuratJalan}
                          </p>
                        )}

                        <p className="mt-1 text-[11px] text-slate-400">
                          Dibuat {formatDateId(item.createdIso)} · Batas 5 hari: {formatDateId(item.batasIso)}
                          {item.warehouseStatus ? ` · ${item.warehouseStatus}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="pl-8 sm:pl-0 shrink-0">
                      <span
                        className={`inline-block px-2.5 py-1 rounded text-[11px] font-semibold border ${
                          item.done
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                            : isLastDay
                              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                              : isNearLimit
                                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                : 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                        }`}
                      >
                        {item.done
                          ? 'Selesai dipantau'
                          : item.umurHari === 0
                            ? `Baru dibuat · Sisa ${item.sisaHari} hari`
                            : isLastDay
                              ? 'Hari ke-5 · Batas akhir'
                              : `Umur ${item.umurHari} hari · Sisa ${item.sisaHari} hari`}
                      </span>
                    </div>
                  </div>

                  {/* Visual Umur 5 Hari (Hari 1 s.d. Hari 5) */}
                  <div className="pl-8 grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 4, 5].map((dayNum) => {
                      const stepDate = addDaysIso(item.createdIso, dayNum - 1);
                      const isReached = dayNum <= activeDayStep;
                      const isCurrentDay = dayNum === activeDayStep && !item.done;
                      const barClass = item.done
                        ? 'bg-emerald-500/80 border-emerald-500/80'
                        : !isReached
                          ? 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                          : isLastDay
                            ? 'bg-rose-600 border-rose-600'
                            : isNearLimit
                              ? 'bg-amber-500 border-amber-500'
                              : 'bg-[#1b2b44] dark:bg-sky-500 border-[#1b2b44] dark:border-sky-500';

                      return (
                        <div key={dayNum} className="space-y-1">
                          <div className={`h-2 rounded-sm border transition-colors ${barClass}`} />
                          <div className="flex items-center justify-between text-[10px]">
                            <span
                              className={
                                isCurrentDay
                                  ? 'font-bold text-slate-900 dark:text-white'
                                  : 'text-slate-400 dark:text-slate-500'
                              }
                            >
                              H{dayNum}
                            </span>
                            <span className="hidden sm:inline text-slate-400 dark:text-slate-500">
                              {formatDateId(stepDate).slice(0, 6)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-8 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
            Belum ada surat jalan aktif dalam masa pantau 5 hari. Saat Sales Order dibuat dengan No. Surat Jalan di Penjualan, umurnya akan otomatis tampil di sini.
          </div>
        )}
      </div>
    </div>
  );
}
