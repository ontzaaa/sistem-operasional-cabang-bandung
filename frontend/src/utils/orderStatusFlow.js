export const PENJUALAN_STATUSES = [
  'Pending',
  'Selesai',
  'Retur',
  'Batal',
  'Terkirim',
];

export const GUDANG_STAGES = [
  'Pending',
  'Selesai',
  'Retur',
  'Batal',
  'Terkirim',
];

const SHIPMENT_DETAIL_LABELS = {
  Menunggu_Picking: 'Menunggu picking',
  Proses_Picking: 'Picking berlangsung',
  Proses_Packing: 'Packing berlangsung',
  Siap_Kirim: 'Siap dikirim',
  Diperjalanan: 'Dalam perjalanan',
  Selesai: 'Pengiriman selesai',
};

/**
 * Mengubah status order dari Penjualan menjadi status dan sub-detail Gudang yang selaras.
 */
export const getWarehouseStatusFromSalesOrder = (order = {}) => {
  const salesStatus = order.status || 'Pending';
  const backendStatus = order.backendStatus || null;
  const shipmentStatus = order.backendShipmentStatus || null;
  const paymentStatus = order.paymentStatus || 'Belum_Lunas';
  const paymentLabel = paymentStatus === 'Lunas' ? 'Terkirim (Lunas)' : 'Terkirim (Belum Lunas)';

  if (salesStatus === 'Batal' || backendStatus === 'Cancelled') {
    return {
      stage: 'Batal',
      detail: 'Order dibatalkan',
      paymentStage: null,
    };
  }

  if (salesStatus === 'Retur') {
    return {
      stage: 'Retur',
      detail: 'Barang diretur',
      paymentStage: null,
    };
  }

  if (backendStatus === 'Selesai' || shipmentStatus === 'Selesai' || salesStatus === 'Selesai') {
    return {
      stage: 'Selesai',
      detail: 'Selesai dikirim gudang',
      paymentStage: null,
    };
  }

  if (shipmentStatus === 'Diperjalanan') {
    return {
      stage: 'Sedang Dikirim',
      detail: `Dalam perjalanan · ${paymentLabel}`,
      paymentStage: paymentLabel,
    };
  }

  if (salesStatus === 'Terkirim') {
    return {
      stage: 'Sedang Dikirim',
      detail: 'Dalam pengiriman',
      paymentStage: null,
    };
  }

  if (salesStatus === 'Terkirim (Lunas)' || salesStatus === 'Terkirim (Belum Lunas)') {
    return {
      stage: salesStatus,
      detail: 'Dalam pengiriman',
      paymentStage: salesStatus,
    };
  }

  if (shipmentStatus && SHIPMENT_DETAIL_LABELS[shipmentStatus]) {
    return {
      stage: 'Masih Digudang',
      detail: SHIPMENT_DETAIL_LABELS[shipmentStatus],
      paymentStage: null,
    };
  }

  return {
    stage: 'Masih Digudang',
    detail: backendStatus === 'Submitted' ? 'Menunggu diterima gudang' : 'Masih di gudang',
    paymentStage: null,
  };
};

/**
 * Memetakan status Gudang ke status Penjualan saat sinkronisasi mode lokal.
 */
export const mapWarehouseStageToSalesStatus = (gudangStage, paymentStatus = 'Belum_Lunas') => {
  switch (gudangStage) {
    case 'Dikirim':
    case 'Terkirim':
    case 'Sedang Dikirim':
      return paymentStatus === 'Lunas' ? 'Terkirim (Lunas)' : 'Terkirim';
    case 'Selesai':
    case 'Retur':
    case 'Batal':
    case 'Terkirim (Lunas)':
    case 'Terkirim (Belum Lunas)':
      return gudangStage;
    case 'Masih Digudang':
    case 'Penerimaan':
    case 'Disiapkan':
    case 'Siap kirim':
    default:
      return 'Pending';
  }
};

/**
 * Mengecek kecocokan item terhadap filter/tab status Gudang.
 */
export const matchesWarehouseStage = (orderOrInfo, selectedStage) => {
  if (!selectedStage || selectedStage === 'Semua') return true;
  const stage = orderOrInfo?.stage;
  const paymentStage = orderOrInfo?.paymentStage;

  if (stage === selectedStage) return true;
  if (
    selectedStage === 'Pending' &&
    ['Pending', 'Masih Digudang', 'Penerimaan', 'Disiapkan', 'Siap kirim'].includes(stage)
  ) {
    return true;
  }
  if (
    selectedStage === 'Terkirim' &&
    ['Terkirim', 'Sedang Dikirim', 'Dikirim', 'Terkirim (Lunas)', 'Terkirim (Belum Lunas)'].includes(stage)
  ) {
    return true;
  }
  if (
    (selectedStage === 'Terkirim (Lunas)' || selectedStage === 'Terkirim (Belum Lunas)') &&
    paymentStage === selectedStage
  ) {
    return true;
  }
  if (
    selectedStage === 'Sedang Dikirim' &&
    (stage === 'Terkirim (Lunas)' || stage === 'Terkirim (Belum Lunas)' || stage === 'Terkirim')
  ) {
    return true;
  }
  return false;
};

const SURAT_JALAN_PREFIX = '[Surat Jalan:';

export const serializeSuratJalanNotes = (noSuratJalan = '', isiSuratJalan = '') => {
  const no = String(noSuratJalan || '').trim();
  const isi = String(isiSuratJalan || '').trim();
  if (!no && !isi) return null;
  if (no && isi) return `${SURAT_JALAN_PREFIX} ${no}] ${isi}`;
  if (no) return `${SURAT_JALAN_PREFIX} ${no}]`;
  return isi;
};

export const parseSuratJalanNotes = (keterangan = '', shipmentNomorSuratJalan = '', explicitNoPo = '') => {
  const raw = String(keterangan || '').trim();
  const sjMatch = raw.match(/^\[Surat Jalan:\s*([^\]]+)\]\s*(.*)$/s);
  const parsedNo = sjMatch ? sjMatch[1].trim() : '';
  const bodyAfterSj = sjMatch ? sjMatch[2].trim() : raw;

  // Pisahkan prefix lama "PO: <nomor>" jika masih ada di keterangan agar tidak masuk ke Isi Surat Jalan
  let parsedNoPo = '';
  let isiSuratJalan = bodyAfterSj;
  const poMatch = bodyAfterSj.match(/^PO:\s*([^|\n]+?)(?:\s*\|\s*(.*))?$/is);
  if (poMatch) {
    parsedNoPo = poMatch[1].trim();
    isiSuratJalan = (poMatch[2] || '').trim();
  }

  const noSuratJalan = String(shipmentNomorSuratJalan || parsedNo || '').trim();
  const noPo = String(explicitNoPo || parsedNoPo || '').trim();
  return { noSuratJalan, isiSuratJalan, noPo };
};

/**
 * Menghitung No. Surat Jalan berikutnya dari data No. Surat Jalan terakhir yang tercatat.
 * Mengabaikan nilai yang tidak berakhiran angka urut (misal "SJ-2026-") dan mencegah bentrok duplikat.
 */
export const getNextSuratJalanFromOrders = (orders = []) => {
  const usedSet = new Set();
  const validEntries = [];

  (Array.isArray(orders) ? orders : []).forEach((order, index) => {
    const { noSuratJalan: parsedFromKet } = parseSuratJalanNotes(
      order?.keterangan,
      order?.noSuratJalan || order?.nomor_surat_jalan
    );
    const candidate = String(order?.noSuratJalan || parsedFromKet || '').trim();
    if (!candidate) return;

    usedSet.add(candidate.toUpperCase());
    if (/^(.*?)(\d+)$/.test(candidate)) {
      const timeScore = Date.parse(order?.updatedAt || order?.rawDate || '') || 0;
      const numericId = Number(order?.backendId || 0);
      validEntries.push({
        candidate,
        timeScore,
        numericId,
        index,
      });
    }
  });

  let lastRecorded = '';
  if (validEntries.length > 0) {
    // Urutkan dari yang paling baru tercatat; jika tanggal/id sama, urutan awal list (orders terbaru di atas) menang
    validEntries.sort((a, b) => {
      if (b.numericId !== a.numericId) return b.numericId - a.numericId;
      if (b.timeScore !== a.timeScore) return b.timeScore - a.timeScore;
      return a.index - b.index;
    });
    lastRecorded = validEntries[0].candidate;
  }

  const match = lastRecorded.match(/^(.*?)(\d+)$/);
  const prefix = match ? match[1] : `SJ-${new Date().getFullYear()}-`;
  const padLength = match ? match[2].length : 3;
  let nextNum = match ? Number(match[2]) + 1 : 1;

  let nextNumber;
  do {
    nextNumber = `${prefix}${String(nextNum).padStart(padLength, '0')}`;
    nextNum += 1;
  } while (usedSet.has(nextNumber.toUpperCase()));

  return {
    lastRecorded,
    nextNumber,
  };
};
