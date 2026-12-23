import { useState, useEffect } from 'react'
import {
  Sun,
  Moon,
  Monitor,
  Check
} from 'lucide-react'

// Kamus teks halaman Pengaturan (Bahasa Indonesia)
const text = {
  breadcrumb: 'Pengaturan',
  headerTitle: 'Pengaturan Akun',
  headerDesc: 'Kelola preferensi sistem dan tema tampilan aplikasi operasional.',

  prefTitle: 'Preferensi Sistem',
  prefDesc: 'Atur tema tampilan aplikasi operasional.',
  themeLabel: 'Preferensi Tema Antarmuka',
  themeHelper: 'Sesuaikan skema warna tampilan aplikasi operasional sesuai kenyamanan kerja Anda',
  themeLight: 'Tema Terang (Light)',
  themeDark: 'Tema Gelap (Dark)',
  themeSystem: 'Otomatis (Sistem)',

  btnLogout: 'Keluar Akun',
}

// Helper untuk menerapkan tema ke seluruh halaman
const applyThemeToDOM = (themeMode) => {
  const isDark =
    themeMode === 'gelap' ||
    (
      themeMode === 'sistem' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    )

  document.documentElement.classList.toggle('dark', isDark)
  document.body.classList.toggle('dark', isDark)
}

export default function Pengaturan({
  onLogout
}) {
  // State Tema
  const [activeTema, setActiveTema] = useState(
    () => localStorage.getItem('kiky_theme') || 'terang'
  )

  const [selectedTema, setSelectedTema] = useState(
    () => localStorage.getItem('kiky_theme') || 'terang'
  )

  // Sinkronisasi tema saat komponen dimuat
  useEffect(() => {
    const saved = localStorage.getItem('kiky_theme') || 'terang'

    setActiveTema(saved)
    setSelectedTema(saved)
    applyThemeToDOM(saved)
  }, [])

  // Handler ketika pengguna memilih tema
  const handleSelectTheme = (themeMode) => {
    setSelectedTema(themeMode)
    applyThemeToDOM(themeMode)

    localStorage.setItem('kiky_theme', themeMode)

    window.dispatchEvent(
      new CustomEvent('kiky-theme-changed', {
        detail: { theme: themeMode }
      })
    )
  }

  // Menggunakan teks Bahasa Indonesia
  const t = text

  // Handler Logout
  const handleLogout = () => {
    if (onLogout) {
      onLogout()
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#081524] font-sans text-slate-800 dark:text-slate-100 antialiased transition-colors duration-200">
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-8">

        {/* Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="mb-4 text-xs text-slate-500 dark:text-slate-400"
        >
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {t.breadcrumb}
          </span>
        </nav>

        {/* Header Halaman */}
        <div className="mb-6 border-b border-slate-200 dark:border-slate-800 pb-5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            {t.headerTitle}
          </h1>

          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.headerDesc}
          </p>
        </div>

        {/* Konten Utama */}
        <div className="space-y-6">

            {/* Card 1: Preferensi Umum dan Tema */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-5 sm:p-6 shadow-xs">

              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {t.prefTitle}
                </h2>

                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t.prefDesc}
                </p>
              </div>

              {/* Pemilihan Tema */}
              <div className="mb-5 pb-5 border-b border-slate-100 dark:border-slate-800/80">

                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t.themeLabel}
                  </label>

                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Tema aktif saat ini:{' '}
                    <span className="font-semibold text-[#1b2b44] dark:text-sky-400 capitalize">
                      {activeTema === 'gelap'
                        ? 'Tema Gelap'
                        : activeTema === 'terang'
                          ? 'Tema Terang'
                          : 'Otomatis Sistem'}
                    </span>
                  </span>
                </div>

                <p className="mb-3 text-[11px] text-slate-500 dark:text-slate-400">
                  {t.themeHelper}. Pilih salah satu opsi di bawah, lalu klik tombol{' '}
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    "Simpan Perubahan"
                  </span>{' '}
                  untuk menerapkan.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">

                  {/* Pilihan 1: Tema Terang */}
                  <button
                    type="button"
                    onClick={() => handleSelectTheme('terang')}
                    className={`relative flex items-center gap-3 p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
                      selectedTema === 'terang'
                        ? 'border-[#1b2b44] dark:border-sky-400 bg-sky-50/70 dark:bg-sky-950/40 text-slate-900 dark:text-white ring-2 ring-[#1b2b44] dark:ring-sky-400 shadow-xs'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-900/60">
                      <Sun className="h-4.5 w-4.5" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {t.themeLight}
                        </p>

                        {selectedTema === 'terang' && (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800">
                            Aktif
                          </span>
                        )}
                      </div>

                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Kontras standar cerah untuk siang hari
                      </p>
                    </div>

                    {selectedTema === 'terang' && (
                      <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1b2b44] dark:bg-sky-500 text-white">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </div>
                    )}
                  </button>

                  {/* Pilihan 2: Tema Gelap */}
                  <button
                    type="button"
                    onClick={() => handleSelectTheme('gelap')}
                    className={`relative flex items-center gap-3 p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
                      selectedTema === 'gelap'
                        ? 'border-[#1b2b44] dark:border-sky-400 bg-slate-900 text-white ring-2 ring-[#1b2b44] dark:ring-sky-400 shadow-xs'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-500 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-900/60">
                      <Moon className="h-4.5 w-4.5" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className={`text-xs font-bold ${selectedTema === 'gelap' ? 'text-white' : 'text-slate-900 dark:text-white'}`}>
                          {t.themeDark}
                        </p>

                        {selectedTema === 'gelap' && (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800">
                            Aktif
                          </span>
                        )}
                      </div>

                      <p className={`text-[10px] mt-0.5 ${selectedTema === 'gelap' ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}`}>
                        Mereduksi kelelahan mata di ruang redup
                      </p>
                    </div>

                    {selectedTema === 'gelap' && (
                      <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-500 text-white">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </div>
                    )}
                  </button>

                  {/* Pilihan 3: Tema Sistem */}
                  <button
                    type="button"
                    onClick={() => handleSelectTheme('sistem')}
                    className={`relative flex items-center gap-3 p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
                      selectedTema === 'sistem'
                        ? 'border-[#1b2b44] dark:border-sky-400 bg-sky-50/70 dark:bg-sky-950/40 text-slate-900 dark:text-white ring-2 ring-[#1b2b44] dark:ring-sky-400 shadow-xs'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      <Monitor className="h-4.5 w-4.5" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {t.themeSystem}
                        </p>

                        {selectedTema === 'sistem' && (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800">
                            Aktif
                          </span>
                        )}
                      </div>

                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Menyesuaikan pengaturan sistem operasi
                      </p>
                    </div>

                    {selectedTema === 'sistem' && (
                      <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1b2b44] dark:bg-sky-500 text-white">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </div>
                    )}
                  </button>
                </div>

                {/* Pemberitahuan Tema Belum Disimpan */}
                {selectedTema !== activeTema && (
                  <div className="mt-3 flex items-center justify-between rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                    <span>
                      Pilihan baru:{' '}
                      <strong>
                        {selectedTema === 'gelap'
                          ? 'Tema Gelap'
                          : selectedTema === 'terang'
                            ? 'Tema Terang'
                            : 'Otomatis Sistem'}
                      </strong>
                      . Tekan tombol <strong>"Simpan Perubahan"</strong> di bawah untuk menerapkan secara langsung.
                    </span>
                  </div>
                )}

              </div>
            </div>

            {/* Keluar dari Sesi */}
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4 sm:flex-row sm:items-center sm:justify-between shadow-xs">

              <p className="text-xs text-slate-600 dark:text-slate-400">
                {t.logoutNote}
              </p>

              <button
                type="button"
                onClick={handleLogout}
                className="w-full sm:w-auto rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-100 transition-colors cursor-pointer min-h-[38px]"
              >
                {t.btnLogout}
              </button>

            </div>

        </div>
      </div>

    </div>
  )
}