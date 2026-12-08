export default function ProfilePengguna({ user }) {
  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1d32] p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100 mb-1">
          Profil Pengguna
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
          Halaman profil sementara (komponen asli belum tersedia di repository).
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <span className="text-slate-400 block">Nama</span>
            <span className="font-medium">{user?.name || '-'}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Divisi</span>
            <span className="font-medium">{user?.department || '-'}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Email</span>
            <span className="font-medium">{user?.email || '-'}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Cabang</span>
            <span className="font-medium">{user?.branch || '-'}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
