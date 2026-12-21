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

export const parseSuratJalanNotes = (keterangan = '', shipmentNomorSuratJalan = '') => {
  const raw = String(keterangan || '').trim();
  const match = raw.match(/^\[Surat Jalan:\s*([^\]]+)\]\s*(.*)$/s);
  const parsedNo = match ? match[1].trim() : '';
  const isiSuratJalan = match ? match[2].trim() : raw;
  const noSuratJalan = String(shipmentNomorSuratJalan || parsedNo || '').trim();
  return { noSuratJalan, isiSuratJalan };
};
