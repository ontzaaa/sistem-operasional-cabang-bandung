import { useEffect, useState } from 'react'
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  ChartNoAxesCombined,
  Settings2,
  Bell,
  LogOut,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react'
import logoHitamKiky from '../../assets/Images/logo hitam kiky.png'

const navGroups = [
  {
    title: 'Operasional',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'barang', label: 'Gudang', icon: Package },
      { id: 'penjualan', label: 'Penjualan', icon: ShoppingCart },
      { id: 'rekap insentif', label: 'Rekap Insentif', icon: ChartNoAxesCombined },
      { id: 'reminder', label: 'Reminder', icon: Bell },
    ],
  },
  {
    title: 'Sistem',
    items: [
      { id: 'pengaturan', label: 'Pengaturan', icon: Settings2 },
    ],
  },
]

const focusRingClass =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f2b48] dark:focus-visible:outline-sky-400'

export default function Sidebar({
  activeMenu = 'dashboard',
  onSelectMenu,
  onLogout,
  user = { name: 'Admin Kiky', role: 'Administrator' },
  mobileOpen = false,
  onCloseMobile,
}) {
  const [collapsed, setCollapsed] = useState(false)
  const currentActive = activeMenu
  const initials = user.name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'U'

  useEffect(() => {
    if (!mobileOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onCloseMobile?.()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileOpen, onCloseMobile])

  const handleMenuClick = (id) => {
    onSelectMenu?.(id)
    onCloseMobile?.()
  }

  const renderNavContent = (isMobile = false) => {
    const isCompact = !isMobile && collapsed

    return (
      <div className="flex flex-col justify-between h-full">
        <div className="flex-1 overflow-y-auto">
          <div
            className={`flex items-center border-b border-slate-100 dark:border-slate-800/80 ${
              isCompact ? 'flex-col gap-2 py-3.5 px-2' : 'h-[72px] justify-between px-4'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`flex shrink-0 items-center justify-center rounded-lg bg-black overflow-hidden transition-all motion-reduce:transition-none ${
                  isCompact ? 'h-9 w-12 px-1' : 'h-9 w-[58px] px-1.5'
                }`}
              >
                <img
                  src={logoHitamKiky}
                  alt="Logo KIKY"
                  width={58}
                  height={36}
                  className="h-full w-full object-contain"
                />
              </div>
              {!isCompact && (
                <div className="min-w-0">
                  <p className="text-[13px] font-bold tracking-tight text-[#0f2b48] dark:text-white leading-tight">
                    PT SOLO MURNI
                  </p>
                  <p className="mt-0.5 truncate text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Cabang Bandung
                  </p>
                </div>
              )}
            </div>

            {isMobile ? (
              <button
                type="button"
                onClick={onCloseMobile}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
                aria-label="Tutup menu"
              >
                <X size={18} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCollapsed((value) => !value)}
                aria-expanded={!collapsed}
                aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
                title={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
                className={`flex shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors motion-reduce:transition-none ${
                  isCompact ? 'h-9 w-12' : 'h-9 w-9'
                } ${focusRingClass}`}
              >
                {collapsed ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronLeft size={16} aria-hidden="true" />}
              </button>
            )}
          </div>

          <nav aria-label="Navigasi utama" className={`py-5 space-y-6 ${isCompact ? 'px-2' : 'px-3'}`}>
            {navGroups.map((group) => (
              <div key={group.title}>
                {!isCompact && (
                  <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {group.title}
                  </p>
                )}
                <div className="space-y-1">
                  {group.items.map(({ id, label, icon: Icon }) => {
                    const isActive = currentActive === id
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleMenuClick(id)}
                        aria-label={isCompact ? label : undefined}
                        title={isCompact ? label : undefined}
                        aria-current={isActive ? 'page' : undefined}
                        className={`flex w-full items-center rounded-lg text-[13px] transition-colors motion-reduce:transition-none cursor-pointer min-h-[44px] ${focusRingClass} ${
                          isCompact ? 'justify-center px-0' : 'gap-3 px-3'
                        } ${
                          isActive
                            ? 'bg-[#1b2b44] dark:bg-sky-700 font-semibold text-white'
                            : 'font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white active:bg-slate-200/70 dark:active:bg-slate-800'
                        }`}
                      >
                        <Icon
                          size={18}
                          strokeWidth={isActive ? 2 : 1.75}
                          className="shrink-0"
                          aria-hidden="true"
                        />
                        {!isCompact && <span className="truncate">{label}</span>}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        <div className="mt-auto border-t border-slate-100 dark:border-slate-800/80 p-3 space-y-1">
          <button
            type="button"
            onClick={() => handleMenuClick('profile')}
            aria-label={isCompact ? `Lihat Profil: ${user.name}` : undefined}
            title={isCompact ? `${user.name} (Lihat Profil)` : 'Lihat Profil'}
            aria-current={currentActive === 'profile' ? 'page' : undefined}
            className={`group flex w-full items-center rounded-lg transition-colors motion-reduce:transition-none cursor-pointer text-left min-h-[44px] ${focusRingClass} ${
              isCompact ? 'justify-center p-1.5' : 'gap-3 px-2.5 py-2'
            } ${
              currentActive === 'profile'
                ? 'bg-slate-100 dark:bg-slate-800 font-semibold text-slate-900 dark:text-white'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800/70 active:bg-slate-200/70 dark:active:bg-slate-800'
            }`}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1b2b44] dark:bg-sky-700 text-xs font-bold text-white">
              {initials}
            </div>
            {!isCompact && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100 group-hover:text-slate-900 dark:group-hover:text-white transition-colors motion-reduce:transition-none">
                  {user.name}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-400">
                  {user.role}
                </p>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.()
              onLogout?.()
            }}
            aria-label={isCompact ? 'Keluar' : undefined}
            title={isCompact ? 'Keluar' : undefined}
            className={`flex w-full items-center rounded-lg py-2 text-[13px] font-medium text-rose-700 dark:text-rose-400 transition-colors motion-reduce:transition-none hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-800 dark:hover:text-rose-300 active:bg-rose-100 dark:active:bg-rose-950/60 cursor-pointer min-h-[44px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 dark:focus-visible:outline-rose-400 ${
              isCompact ? 'justify-center px-0' : 'gap-3 px-3'
            }`}
          >
            <LogOut size={17} strokeWidth={1.8} className="shrink-0" aria-hidden="true" />
            {!isCompact && <span>Keluar</span>}
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-slate-900/50 transition-opacity motion-reduce:transition-none"
            onClick={onCloseMobile}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi"
            className="relative flex flex-col w-[264px] max-w-[85vw] h-full bg-white dark:bg-[#0c1e33] text-slate-800 dark:text-slate-100 border-r border-slate-200 dark:border-slate-800 shadow-xl"
          >
            {renderNavContent(true)}
          </aside>
        </div>
      )}

      <aside
        className={`hidden md:flex sticky top-0 z-20 h-screen shrink-0 self-start flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] text-slate-800 dark:text-slate-100 transition-[width] duration-150 motion-reduce:transition-none ${
          collapsed ? 'w-[76px]' : 'w-[256px]'
        }`}
      >
        {renderNavContent(false)}
      </aside>
    </>
  )
}
export { Sidebar }
