import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';

const mapFallbackItems = (items = []) =>
  items.map((item, idx) => ({
    detail_id: item.detail_id ?? item.id ?? idx + 1,
    kode_barang: item.kode_barang || '-',
    nama_barang: item.nama_barang || 'Barang',
    remaining_quantity_pcs: Math.max(0, Number(item.remaining_quantity_pcs ?? item.quantity) || 0),
    quantity_layak_pcs: '',
    quantity_rusak_pcs: '',
  }));

export default function ReturnModal({
  salesOrderId,
  orderLabel,
  token,
  fallbackItems = [],
  onClose,
  onSaved,
  onLocalFallbackSave,
}) {
  const [items, setItems] = useState([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isFallbackMode, setIsFallbackMode] = useState(false);
  const fallbackItemsRef = useRef(fallbackItems);
  const onLocalFallbackSaveRef = useRef(onLocalFallbackSave);

  useEffect(() => {
    fallbackItemsRef.current = fallbackItems;
    onLocalFallbackSaveRef.current = onLocalFallbackSave;
  });

  useEffect(() => {
    const controller = new AbortController();
    const initialFallback = fallbackItemsRef.current;
    const hasLocalFallback = typeof onLocalFallbackSaveRef.current === 'function';

    if (!token || !salesOrderId) {
      Promise.resolve().then(() => {
        if (controller.signal.aborted) return;
        setItems(mapFallbackItems(initialFallback));
        setIsFallbackMode(true);
        setLoading(false);
      });
      return () => controller.abort();
    }

    fetch(`/api/sales-orders/${salesOrderId}/returnable-items`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (response.status === 404 && initialFallback.length > 0 && hasLocalFallback) {
          setItems(mapFallbackItems(initialFallback));
          setIsFallbackMode(true);
          setNotice('Endpoint retur server belum tersedia; daftar barang dimuat dari data pesanan.');
          return;
        }
        if (!response.ok || !payload.status) {
          throw new Error(payload.message || 'Gagal memuat detail barang yang dapat diretur.');
        }
        setItems((payload.data?.items || []).map((item) => ({
          ...item,
          quantity_layak_pcs: '',
          quantity_rusak_pcs: '',
        })));
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') setError(requestError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [salesOrderId, token]);

  const hasReturnQuantity = useMemo(
    () => items.some((item) => Number(item.quantity_layak_pcs || 0) + Number(item.quantity_rusak_pcs || 0) > 0),
    [items],
  );

  const updateQuantity = (detailId, field, value) => {
    setItems((previous) => previous.map((item) =>
      item.detail_id === detailId ? { ...item, [field]: value } : item
    ));
  };

  const submitReturn = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const returnItems = items
        .map((item) => ({
          detail_id: item.detail_id,
          kode_barang: item.kode_barang,
          nama_barang: item.nama_barang,
          quantity_layak_pcs: Number(item.quantity_layak_pcs || 0),
          quantity_rusak_pcs: Number(item.quantity_rusak_pcs || 0),
        }))
        .filter((item) => item.quantity_layak_pcs + item.quantity_rusak_pcs > 0);

      if ((isFallbackMode || !token || !salesOrderId) && onLocalFallbackSave) {
        onLocalFallbackSave({ items: returnItems, note: note.trim() });
        return;
      }

      const response = await fetch(`/api/sales-orders/${salesOrderId}/returns`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          keterangan: note || null,
          items: returnItems.map(({ detail_id, quantity_layak_pcs, quantity_rusak_pcs }) => ({
            detail_id,
            quantity_layak_pcs,
            quantity_rusak_pcs,
          })),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 404 && onLocalFallbackSave) {
        onLocalFallbackSave({ items: returnItems, note: note.trim() });
        return;
      }
      if (!response.ok || !payload.status) {
        const validationMessage = payload.errors ? Object.values(payload.errors).flat()[0] : null;
        throw new Error(validationMessage || payload.message || 'Gagal menyimpan retur.');
      }
      onSaved?.(payload.message || 'Retur berhasil dicatat.');
    } catch (requestError) {
      setError(requestError.message || 'Gagal menyimpan retur.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <form
        onSubmit={submitReturn}
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-[#0b1b2d]"
      >
        <div className="flex items-center justify-between border-b border-slate-100 p-4 dark:border-slate-800">
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white">Catat Retur Barang</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{orderLabel}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup form retur" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[65vh] space-y-3 overflow-y-auto p-4">
          {notice && <p role="status" className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">{notice}</p>}
          {error && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">{error}</p>}
          {loading ? (
            <p role="status" className="py-6 text-center text-sm text-slate-500">Memuat detail retur...</p>
          ) : items.length ? items.map((item) => (
            <div key={item.detail_id} className="grid gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700 sm:grid-cols-[1fr_125px_125px]">
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{item.nama_barang}</p>
                <p className="text-[11px] text-slate-500">{item.kode_barang} · Sisa retur {item.remaining_quantity_pcs} pcs</p>
              </div>
              <label className="text-[11px] text-slate-600 dark:text-slate-300">
                Layak jual (pcs)
                <input
                  type="number"
                  min="0"
                  max={item.remaining_quantity_pcs > 0 ? Math.max(0, item.remaining_quantity_pcs - Number(item.quantity_rusak_pcs || 0)) : undefined}
                  step="1"
                  value={item.quantity_layak_pcs}
                  onChange={(event) => updateQuantity(item.detail_id, 'quantity_layak_pcs', event.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-[#081524]"
                />
              </label>
              <label className="text-[11px] text-slate-600 dark:text-slate-300">
                Rusak (pcs)
                <input
                  type="number"
                  min="0"
                  max={item.remaining_quantity_pcs > 0 ? Math.max(0, item.remaining_quantity_pcs - Number(item.quantity_layak_pcs || 0)) : undefined}
                  step="1"
                  value={item.quantity_rusak_pcs}
                  onChange={(event) => updateQuantity(item.detail_id, 'quantity_rusak_pcs', event.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-[#081524]"
                />
              </label>
              <p className="text-[10px] text-slate-500 sm:col-start-2 sm:col-span-2">Jumlah layak jual dan rusak tidak boleh melebihi sisa retur.</p>
            </div>
          )) : (
            !loading && <p className="py-6 text-center text-sm text-slate-500">Tidak ada barang yang dapat diretur.</p>
          )}
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Keterangan (opsional)
            <textarea value={note} onChange={(event) => setNote(event.target.value)} rows="2" maxLength="2000" className="mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-[#081524]" />
          </label>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#081524]">
          <button type="button" onClick={onClose} className="rounded-md border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300 cursor-pointer">Batal</button>
          <button type="submit" disabled={loading || saving || !hasReturnQuantity} className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer">
            {saving ? 'Menyimpan...' : 'Simpan Retur'}
          </button>
        </div>
      </form>
    </div>
  );
}
