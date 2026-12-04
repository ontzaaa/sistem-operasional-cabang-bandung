import { useState } from 'react'
import {
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle,
  Loader2
} from 'lucide-react'
import bgWarehouse from '../../assets/Images/background.jpeg'
import logoKiky from '../../assets/Images/logo tulisan kiky.png'
import LupaSandiModal from './LupaSandiModal'

export default function LoginForm({
  onNavigateToRegister,
  onLoginSuccess,
  initialUsername = '',
  successMessage = ''
}) {
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  const [showForgotPassword, setShowForgotPassword] = useState(false)
  const [resetSuccessMessage, setResetSuccessMessage] = useState('')

  const [formData, setFormData] = useState({
    username: initialUsername,
    password: ''
  })

  const [isValidating, setIsValidating] = useState(false)
  const [loginError, setLoginError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoginError('')

    if (!formData.username.trim() || !formData.password) return

    setIsValidating(true)

    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: formData.username.trim(),
          password: formData.password,
        }),
      })

      const payload = await response.json().catch(() => ({}))

      if (!response.ok || !payload.status) {
        const validationMessage = payload.errors
          ? Object.values(payload.errors).flat()[0]
          : null
        throw new Error(validationMessage || payload.message || 'Username atau kata sandi tidak cocok.')
      }

      onLoginSuccess?.({ ...payload.data, token: payload.token })
    } catch (error) {
      if (error.message === 'Failed to fetch') {
        setLoginError('Tidak dapat terhubung ke server. Pastikan backend Laravel berjalan.')
      } else {
        setLoginError(error.message || 'Login gagal.')
      }
      setIsValidating(false)
    }
  }

  return (
    <div className="relative flex min-h-screen w-full flex-col justify-between items-center bg-[#061320] font-sans text-slate-100 antialiased overflow-hidden selection:bg-sky-500 selection:text-white">
      {/* Background Gambar Gudang */}
      <img
        src={bgWarehouse}
        alt="Gudang PT Solo Murni KIKY"
        className="absolute inset-0 h-full w-full object-cover object-center"
      />

      {/* Overlay Gelap */}
      <div className="absolute inset-0 bg-[#061320]/80" />

      <div className="h-4" />

      {/* Box Login */}
      <div className="relative z-10 flex w-full max-w-[410px] flex-col items-center px-4 py-6">
        <div className="w-full rounded-lg border border-slate-700 bg-[#0d1f33] p-7 sm:p-8 shadow-xl">
          {/* Logo KIKY Diperbesar */}
          <div className="mb-5 flex justify-center">
            <img
              src={logoKiky}
              alt="KIKY Stationery"
              className="h-16 w-auto object-contain sm:h-20"
            />
          </div>

          {/* Heading */}
          <div className="mb-6 border-b border-slate-700/70 pb-4 text-center">
            <h2 className="text-xl font-bold tracking-tight text-white">
              Masuk Akun
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Aplikasi Operasional Gudang &amp; Penjualan KIKY
            </p>
          </div>

          {/* Notifikasi Sukses Pendaftaran */}
          {successMessage && (
            <div className="mb-4 flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-950/50 p-3 text-xs text-emerald-300">
              <CheckCircle className="h-4 w-4 shrink-0 text-emerald-400" />
              <p className="leading-snug">{successMessage}</p>
            </div>
          )}

          {/* Notifikasi Sukses Reset Kata Sandi */}
          {resetSuccessMessage && (
            <div className="mb-4 flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-950/50 p-3 text-xs text-emerald-300">
              <CheckCircle className="h-4 w-4 shrink-0 text-emerald-400" />
              <p className="leading-snug">{resetSuccessMessage}</p>
            </div>
          )}

          {/* Notifikasi Error */}
          {loginError && (
            <div role="alert" className="mb-4 flex items-center gap-2 rounded-md border border-rose-500/30 bg-rose-950/50 px-3 py-2.5 text-xs text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{loginError}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Field Username */}
            <div>
              <label htmlFor="login-username" className="mb-1.5 block text-xs font-medium text-slate-200">
                Username
              </label>
              <input
                id="login-username"
                type="text"
                required
                placeholder="Masukkan username"
                value={formData.username}
                onChange={(e) => {
                  setFormData({ ...formData, username: e.target.value })
                  setLoginError('')
                }}
                disabled={isValidating}
                className="w-full rounded-md border border-slate-600/80 bg-[#081524] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>

            {/* Field Kata Sandi */}
            <div>
              <label htmlFor="login-password" className="mb-1.5 block text-xs font-medium text-slate-200">
                Kata Sandi
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="Minimal 8 karakter"
                  value={formData.password}
                  onChange={(e) => {
                    setFormData({ ...formData, password: e.target.value })
                    setLoginError('')
                  }}
                  disabled={isValidating}
                  className="w-full rounded-md border border-slate-600/80 bg-[#081524] py-2.5 pr-10 pl-3.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Ingat Saya & Lupa Kata Sandi */}
            <div className="flex items-center justify-between pt-0.5 text-xs">
              <label className="flex items-center gap-2 cursor-pointer select-none text-slate-300">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  disabled={isValidating}
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-[#081524] text-sky-500 focus:ring-sky-500 cursor-pointer"
                />
                <span>Ingat Saya</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setShowForgotPassword(true)
                  setResetSuccessMessage('')
                  setLoginError('')
                }}
                disabled={isValidating}
                className="font-medium text-sky-400 hover:text-sky-300 hover:underline transition-colors cursor-pointer disabled:opacity-50"
              >
                Lupa Kata Sandi?
              </button>
            </div>

            {/* Tombol Login */}
            <button
              type="submit"
              disabled={isValidating}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-md bg-[#1b3a5c] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#234870] focus:outline-none focus:ring-2 focus:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {isValidating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memverifikasi...</span>
                </>
              ) : (
                <span>Login</span>
              )}
            </button>

            {/* Link Register */}
            <div className="pt-2 text-center text-xs text-slate-400">
              Belum punya akun?{' '}
              <button
                type="button"
                onClick={onNavigateToRegister}
                disabled={isValidating}
                className="font-semibold text-white hover:underline cursor-pointer disabled:opacity-50"
              >
                Register
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Footer Hak Cipta */}
      <footer className="relative z-10 w-full pb-4 text-center text-[11px] text-slate-400">
        &copy; {new Date().getFullYear()} <span className="font-medium text-slate-200">PT SOLO MURNI CAB. BANDUNG</span>. Hak Cipta Dilindungi.
      </footer>

      {/* Modal Dialog Lupa Kata Sandi */}
      <LupaSandiModal
        isOpen={showForgotPassword}
        onClose={() => setShowForgotPassword(false)}
        initialIdentifier={formData.username}
        onSuccess={({ username, message }) => {
          if (username) {
            setFormData((prev) => ({ ...prev, username }))
          }
          setResetSuccessMessage(message)
          setShowForgotPassword(false)
        }}
      />
    </div>
  )
}
