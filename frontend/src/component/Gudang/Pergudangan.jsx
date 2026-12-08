export default function Pergudangan({ user, onBack }) {
  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1d32] p-6 shadow-sm">
        <div className="flex items-center justify-between gap-4 mb-2">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">
            Pergudangan
          </h2>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Kembali ke Dashboard
            </button>
          )}
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Halaman pergudangan sementara untuk {user?.name || 'pengguna'} (komponen asli belum tersedia di repository).
        </p>
      </div>
    </div>
  );
}
