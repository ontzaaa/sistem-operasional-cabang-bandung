import { useEffect, useState } from 'react'
import {
  Pencil,
  Building2,
  CheckCircle2,
  Check,
  Info,
  Lock,
  Monitor,
  Eye,
  EyeOff,
  X
} from 'lucide-react'

const focusRingClass =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b2b44] dark:focus-visible:outline-sky-400'

const detectDeviceSession = () => {
  if (typeof navigator === 'undefined') return 'Browser aktif saat ini'
  const ua = navigator.userAgent || ''

  let browser = 'Browser'
  if (/Edg\//i.test(ua)) browser = 'Edge'
  else if (/Firefox\//i.test(ua)) browser = 'Firefox'
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome'
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari'

  let os = ''
  if (/Windows/i.test(ua)) os = 'Windows'
  else if (/Android/i.test(ua)) os = 'Android'
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS'
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS'
  else if (/Linux/i.test(ua)) os = 'Linux'

  return os ? `${browser} di ${os}` : `${browser} aktif`
}

const getOperationalAccessList = (department, canAccessDashboard = true) => {
  const normalized = String(department || '').trim().toLowerCase()

  if (normalized === 'admin') {
    return [
      'Dashboard Operasional',
      'Manajemen Gudang',
      'Manajemen Penjualan',
      'Rekap Insentif',
      'Reminder Surat Jalan',
      'Kelola Akses & Info Kerja',
    ]
  }

  if (normalized === 'penjualan') {
    const items = [
      'Penjualan & Sales Order',
      'Pantau Gudang (Lihat Saja)',
      'Rekap Insentif',
      'Reminder Surat Jalan',
    ]
    return canAccessDashboard !== false ? ['Dashboard Operasional', ...items] : items
  }

  if (normalized === 'gudang') {
    const items = [
      'Pengiriman & Surat Jalan',
      'Master Barang & Picking List',
      'Reminder Surat Jalan',
    ]
    return canAccessDashboard !== false ? ['Dashboard Operasional', ...items] : items
  }

  return ['Dashboard Operasional', 'Reminder Surat Jalan']
}

export default function ProfilePengguna({ user = {}, onUserUpdate }) {
  const [profileData, setProfileData] = useState({
    username: user.username || 'Belum diisi',
    name: user.name || 'Belum diisi',
    role: user.role || 'Belum diisi',
    branch: user.branch || 'Belum diisi',
    idNumber: user.idNumber || 'Belum diisi',
    email: user.email || 'Belum diisi',
    emailVerifiedAt: user.emailVerifiedAt || null,
    canAccessDashboard: user.canAccessDashboard ?? true,
    phone: user.phone || 'Belum diisi',
    location: user.location || 'Belum diisi',
    department: user.department || 'Belum diisi',
    mainBranch: user.mainBranch || 'Belum diisi',
    manager: user.manager || 'Belum diisi',
    joinDate: user.joinDate || 'Belum diisi'
  })

  const [showEditModal, setShowEditModal] = useState(false)
  const [editForm, setEditForm] = useState({ ...profileData })

  const [showPasswordModal, setShowPasswordModal] = useState(false)
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showOldPassword, setShowOldPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [passwordNotice, setPasswordNotice] = useState('')
  const [passwordUpdatedLabel, setPasswordUpdatedLabel] = useState('Dilindungi enkripsi kata sandi')

  const [profileNotice, setProfileNotice] = useState(null)
  const [isLoadingProfile, setIsLoadingProfile] = useState(Boolean(user.token))
  const [isSavingProfile, setIsSavingProfile] = useState(false)
  const [editProfileError, setEditProfileError] = useState('')
  const [isSavingPassword, setIsSavingPassword] = useState(false)
  const [showWorkInfoModal, setShowWorkInfoModal] = useState(false)
  const [isSavingWorkInfo, setIsSavingWorkInfo] = useState(false)
  const [workInfoForm, setWorkInfoForm] = useState({
    jabatan: user.role || '',
    cabang: user.mainBranch || user.branch || '',
    atasan_langsung: user.manager || '',
  })

  const isAdmin = String(
    profileData.department || user?.division || user?.divisi || user?.department || ''
  ).trim().toLowerCase() === 'admin'

  const deviceSessionLabel = detectDeviceSession()
  const operationalAccessList = getOperationalAccessList(
    profileData.department,
    profileData.canAccessDashboard
  )

  const closePasswordModal = () => {
    setShowPasswordModal(false)
    setPasswordNotice('')
    setShowOldPassword(false)
    setShowNewPassword(false)
    setShowConfirmPassword(false)
  }

  const mapApiProfile = (data, fallback = profileData) => {
    const divisionNames = { penjualan: 'Penjualan', gudang: 'Gudang', admin: 'Admin' }
    const joinedDate = data.created_at
      ? new Date(data.created_at).toLocaleDateString('id-ID', {
          day: 'numeric', month: 'long', year: 'numeric'
        })
      : fallback.joinDate
    return {
      ...fallback,
      username: data.username || fallback.username || 'Belum diisi',
      name: data.nama_lengkap || fallback.name,
      role: data.jabatan || fallback.role || 'Belum diisi',
      branch: data.cabang || fallback.branch || 'Belum diisi',
      idNumber: data.id ? `KRY - ${String(data.id).padStart(4, '0')}` : fallback.idNumber,
      email: data.email || fallback.email,
      emailVerifiedAt: data.email_verified_at ?? fallback.emailVerifiedAt ?? null,
      canAccessDashboard: data.can_access_dashboard !== undefined
        ? Boolean(data.can_access_dashboard)
        : (fallback.canAccessDashboard ?? true),
      phone: data.no_telepon || 'Belum diisi',
      location: data.domisili || 'Belum diisi',
      department: data.divisi ? (divisionNames[data.divisi.toLowerCase()] || data.divisi) : fallback.department,
      mainBranch: data.cabang || fallback.mainBranch || 'Belum diisi',
      manager: data.atasan_langsung || fallback.manager || 'Belum diisi',
      joinDate: joinedDate,
    }
  }

  useEffect(() => {
    if (!user.token) return undefined
    const controller = new AbortController()
    fetch('/api/profile', {
      headers: { Accept: 'application/json', Authorization: `Bearer ${user.token}` },
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}))
        if (!response.ok || !payload.status || !payload.data) {
          throw new Error(payload.message || `Profil gagal dimuat (HTTP ${response.status}).`)
        }
        const nextProfile = mapApiProfile(payload.data)
        setProfileData(nextProfile)
        setEditForm(nextProfile)
        onUserUpdate?.({ ...user, ...nextProfile })
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setProfileNotice({ type: 'error', message: error.message || 'Profil gagal dimuat dari server.' })
      })
      .finally(() => setIsLoadingProfile(false))
    return () => controller.abort()
  }, [user.token])

  useEffect(() => {
    if (!showEditModal && !showPasswordModal && !showWorkInfoModal) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (showEditModal) setShowEditModal(false)
        if (showPasswordModal) closePasswordModal()
        if (showWorkInfoModal) setShowWorkInfoModal(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showEditModal, showPasswordModal, showWorkInfoModal])

  const initials = profileData.name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || 'AW'

  const handleOpenEdit = () => {
    setEditProfileError('')
    setEditForm({
      ...profileData,
      email: profileData.email === 'Belum diisi' ? '' : profileData.email,
      phone: profileData.phone === 'Belum diisi' ? '' : profileData.phone,
      location: profileData.location === 'Belum diisi' ? '' : profileData.location,
      role: profileData.role === 'Belum diisi' ? '' : profileData.role,
      mainBranch: profileData.mainBranch === 'Belum diisi' ? '' : profileData.mainBranch,
      manager: profileData.manager === 'Belum diisi' ? '' : profileData.manager,
    })
    setShowEditModal(true)
  }

  const handleSaveProfile = async (e) => {
    e.preventDefault()
    setEditProfileError('')
    if (!user.token) {
      setEditProfileError('Sesi login tidak ditemukan. Silakan login kembali.')
      return
    }
    const cleanEmail = editForm.email?.trim() || ''
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setEditProfileError('Masukkan alamat email yang valid.')
      return
    }
    if (editForm.phone && editForm.phone.trim().length > 20) {
      setEditProfileError('Nomor telepon maksimal 20 karakter.')
      return
    }
    setIsSavingProfile(true)
    setProfileNotice(null)
    try {
      const response = await fetch('/api/profile', {
        method: 'PUT',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
        body: JSON.stringify({
          nama_lengkap: editForm.name,
          email: cleanEmail,
          no_telepon: editForm.phone?.trim() || null,
          domisili: editForm.location?.trim() || null,
          jabatan: editForm.role?.trim() || null,
          cabang: editForm.mainBranch?.trim() || null,
          atasan_langsung: editForm.manager?.trim() || null,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok || !payload.status || !payload.data) {
        const validationMsg = payload?.errors ? Object.values(payload.errors).flat()[0] : null
        throw new Error(validationMsg || payload.message || `Profil gagal disimpan (HTTP ${response.status}).`)
      }
      const nextProfile = mapApiProfile(payload.data, {
        ...profileData,
        role: 'Belum diisi',
        branch: 'Belum diisi',
        mainBranch: 'Belum diisi',
        manager: 'Belum diisi',
      })
      setProfileData(nextProfile)
      setEditForm(nextProfile)
      onUserUpdate?.({ ...user, ...nextProfile })
      setProfileNotice({ type: 'success', message: payload.message || 'Profil berhasil disimpan ke database.' })
      setShowEditModal(false)
    } catch (error) {
      setEditProfileError(error.message || 'Profil gagal disimpan.')
    } finally {
      setIsSavingProfile(false)
    }
  }

  const handleOpenWorkInfo = () => {
    setWorkInfoForm({
      jabatan: profileData.role === 'Belum diisi' ? '' : (profileData.role || ''),
      cabang: profileData.mainBranch === 'Belum diisi' ? '' : (profileData.mainBranch || ''),
      atasan_langsung: profileData.manager === 'Belum diisi' ? '' : (profileData.manager || ''),
    })
    setShowWorkInfoModal(true)
  }

  const handleSaveWorkInfo = async (e) => {
    e.preventDefault()
    if (!user.token || !isAdmin) return
    setIsSavingWorkInfo(true)
    setProfileNotice(null)
    try {
      const response = await fetch('/api/profile/work-info', {
        method: 'PUT',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
        body: JSON.stringify({
          jabatan: workInfoForm.jabatan || null,
          cabang: workInfoForm.cabang || null,
          atasan_langsung: workInfoForm.atasan_langsung || null,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok || !payload.status || !payload.data) {
        throw new Error(payload.message || `Info pekerjaan gagal disimpan (HTTP ${response.status}).`)
      }
      const nextProfile = {
        ...profileData,
        role: payload.data.jabatan || profileData.role,
        branch: payload.data.cabang || profileData.branch,
        mainBranch: payload.data.cabang || profileData.mainBranch,
        manager: payload.data.atasan_langsung || profileData.manager,
      }
      setProfileData(nextProfile)
      onUserUpdate?.({ ...user, ...nextProfile })
      setProfileNotice({ type: 'success', message: payload.message || 'Informasi pekerjaan berhasil diperbarui.' })
      setShowWorkInfoModal(false)
    } catch (error) {
      setProfileNotice({ type: 'error', message: error.message || 'Informasi pekerjaan gagal disimpan.' })
    } finally {
      setIsSavingWorkInfo(false)
    }
  }

  const handleSavePassword = async (e) => {
    e.preventDefault()
    if (newPassword.length < 8) {
      setPasswordNotice('Kata sandi baru minimal 8 karakter.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordNotice('Konfirmasi kata sandi baru tidak cocok!')
      return
    }
    if (!user.token) {
      setPasswordNotice('Sesi login tidak ditemukan. Silakan login kembali.')
      return
    }
    setIsSavingPassword(true)
    setPasswordNotice('')
    try {
      const response = await fetch('/api/profile/change-password', {
        method: 'PUT',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
        body: JSON.stringify({ current_password: oldPassword, password: newPassword, password_confirmation: confirmPassword }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok || !payload.status) {
        throw new Error(payload.message || `Kata sandi gagal diperbarui (HTTP ${response.status}).`)
      }
      setPasswordUpdatedLabel('Baru saja diperbarui')
      setProfileNotice({ type: 'success', message: payload.message || 'Kata sandi berhasil diperbarui.' })
      closePasswordModal()
      setOldPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (error) {
      setPasswordNotice(error.message || 'Kata sandi gagal diperbarui.')
    } finally {
      setIsSavingPassword(false)
    }
  }

  return (
    <div className="w-full space-y-6 text-slate-800 dark:text-slate-100">
      {(profileNotice || (Boolean(user.token) && isLoadingProfile)) && (
        <div
          role={profileNotice?.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-sm ${
            profileNotice?.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
              : profileNotice?.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-[#0c1e33] dark:text-slate-300'
          }`}
        >
          {profileNotice?.message || 'Memuat profil dari server...'}
        </div>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            PENGATURAN AKUN
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#111e33] dark:text-white sm:text-3xl">
            Profil saya
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 sm:text-sm">
            Kelola informasi pribadi, akses operasional, dan keamanan akun Anda.
          </p>
        </div>

        <div>
          <button
            type="button"
            onClick={handleOpenEdit}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1b2b44] dark:bg-sky-700 px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-[#1b2b44]/20 hover:bg-[#111e33] dark:hover:bg-sky-600 transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit profil</span>
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-6 shadow-2xs">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-[#111e33] dark:text-white font-bold text-xl border border-slate-200/80 dark:border-slate-700 shadow-2xs">
              {initials}
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-bold text-[#111e33] dark:text-white">
                  {profileData.name}
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/70">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  Akun aktif
                </span>
              </div>

              <p className="mt-0.5 text-sm font-medium text-slate-600 dark:text-slate-300">
                {profileData.role}
              </p>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <div className="flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                  <span>{profileData.branch}</span>
                </div>
                <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">|</span>
                <span>{profileData.idNumber}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-start sm:items-end gap-1.5 text-xs text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-4 sm:border-t-0 sm:pt-0">
            <p>Bergabung sejak {profileData.joinDate}</p>
            {profileData.emailVerifiedAt ? (
              <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>Email terverifikasi</span>
              </div>
            ) : (
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Divisi {profileData.department}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-6 shadow-2xs">
            <div>
              <h3 className="text-base font-bold text-[#111e33] dark:text-white">
                Informasi pribadi
              </h3>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Informasi kontak untuk kebutuhan operasional Anda.
              </p>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-y-5 gap-x-6 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Nama lengkap</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33] dark:text-slate-100">{profileData.name}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Username</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33] dark:text-slate-100">{profileData.username}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Email kantor</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33] dark:text-slate-100">{profileData.email}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Nomor telepon</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33] dark:text-slate-100">{profileData.phone}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Domisili</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33] dark:text-slate-100">{profileData.location}</p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-6 shadow-2xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#111e33] dark:text-white">
                  Informasi pekerjaan
                </h3>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  Penempatan dan cakupan akses Anda di KIKY.
                </p>
              </div>
              {user.token && isAdmin && (
                <button
                  type="button"
                  onClick={handleOpenWorkInfo}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  <span>Ubah Info Kerja</span>
                </button>
              )}
            </div>

            <div className="mt-5 grid grid-cols-1 gap-y-5 gap-x-6 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Departemen</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33] dark:text-slate-100">{profileData.department}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Jabatan</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33] dark:text-slate-100">{profileData.role}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Cabang / gudang utama</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33] dark:text-slate-100">{profileData.mainBranch}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Atasan langsung</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33] dark:text-slate-100">{profileData.manager}</p>
              </div>
            </div>

            <div className="my-5 border-t border-slate-100 dark:border-slate-800" />

            <div>
              <p className="mb-3 text-xs font-medium text-slate-600 dark:text-slate-400">
                Akses operasional
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {operationalAccessList.map((accessLabel) => (
                  <span
                    key={accessLabel}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-slate-50/80 dark:bg-[#081524] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <Check className="h-3.5 w-3.5 text-slate-600 dark:text-sky-400" aria-hidden="true" />
                    {accessLabel}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081524] px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
              <Info className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>Perubahan jabatan dan hak akses dikelola oleh administrator.</span>
            </div>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-1">
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-6 shadow-2xs">
            <div>
              <h3 className="text-base font-bold text-[#111e33] dark:text-white">
                Keamanan akun
              </h3>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Jaga akun dan data operasional tetap aman.
              </p>
            </div>

            <div className="mt-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Kata sandi</p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{passwordUpdatedLabel}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(true)}
                  className={`min-h-[44px] shrink-0 rounded-lg px-2 text-xs font-semibold text-[#1b2b44] dark:text-sky-400 hover:underline cursor-pointer ${focusRingClass}`}
                >
                  Ubah
                </button>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800" />

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    <Monitor className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {deviceSessionLabel}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">Sesi aktif saat ini</p>
                  </div>
                </div>
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" title="Aktif" aria-label="Sesi aktif" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {showEditModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setShowEditModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-profile-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1e33] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div>
                <h3 id="edit-profile-modal-title" className="text-base font-bold text-[#111e33] dark:text-white">
                  Edit Informasi Pribadi
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">Perbarui kontak, email, dan data domisili Anda.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                aria-label="Tutup edit profil"
                className={`flex h-11 w-11 -mr-2 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4 max-h-[70vh] overflow-y-auto pr-1">
              {editProfileError && (
                <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200">
                  {editProfileError}
                </div>
              )}

              <div>
                <label htmlFor="profile-edit-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Nama Lengkap
                </label>
                <input
                  id="profile-edit-name"
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-100 focus:border-[#1b2b44] dark:focus:border-sky-400 transition-colors motion-reduce:transition-none ${focusRingClass}`}
                />
              </div>

              <div>
                <label htmlFor="profile-edit-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Email Kantor
                </label>
                <input
                  id="profile-edit-email"
                  type="email"
                  required
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  placeholder="nama@perusahaan.com"
                  className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1b2b44] dark:focus:border-sky-400 transition-colors motion-reduce:transition-none ${focusRingClass}`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="profile-edit-phone" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    Nomor Telepon
                  </label>
                  <input
                    id="profile-edit-phone"
                    type="text"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    placeholder="Contoh: 0812-xxxx-xxxx"
                    className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1b2b44] dark:focus:border-sky-400 transition-colors motion-reduce:transition-none ${focusRingClass}`}
                  />
                </div>

                <div>
                  <label htmlFor="profile-edit-location" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    Domisili
                  </label>
                  <input
                    id="profile-edit-location"
                    type="text"
                    value={editForm.location}
                    onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                    placeholder="Contoh: Bandung"
                    className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1b2b44] dark:focus:border-sky-400 transition-colors motion-reduce:transition-none ${focusRingClass}`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="profile-edit-role" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    Jabatan
                  </label>
                  <input
                    id="profile-edit-role"
                    type="text"
                    value={editForm.role}
                    onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                    placeholder="Contoh: Staf Gudang"
                    className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1b2b44] dark:focus:border-sky-400 transition-colors motion-reduce:transition-none ${focusRingClass}`}
                  />
                </div>

                <div>
                  <label htmlFor="profile-edit-branch" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    Cabang / Gudang Utama
                  </label>
                  <input
                    id="profile-edit-branch"
                    type="text"
                    value={editForm.mainBranch}
                    onChange={(e) => setEditForm({ ...editForm, mainBranch: e.target.value, branch: e.target.value })}
                    placeholder="Contoh: Cabang Bandung"
                    className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1b2b44] dark:focus:border-sky-400 transition-colors motion-reduce:transition-none ${focusRingClass}`}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="profile-edit-manager" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Atasan Langsung
                </label>
                <input
                  id="profile-edit-manager"
                  type="text"
                  value={editForm.manager}
                  onChange={(e) => setEditForm({ ...editForm, manager: e.target.value })}
                  placeholder="Nama atasan langsung"
                  className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1b2b44] dark:focus:border-sky-400 transition-colors motion-reduce:transition-none ${focusRingClass}`}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className={`min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className={`min-h-[44px] rounded-xl bg-[#1b2b44] dark:bg-sky-700 px-5 py-2 text-xs font-bold text-white shadow-sm shadow-[#1b2b44]/20 hover:bg-[#111e33] dark:hover:bg-sky-600 transition-colors motion-reduce:transition-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${focusRingClass}`}
                >
                  {isSavingProfile ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showPasswordModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={closePasswordModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="password-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1e33] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div>
                <h3 id="password-modal-title" className="text-base font-bold text-[#111e33] dark:text-white">
                  Ubah Kata Sandi
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">Masukkan kata sandi lama dan baru.</p>
              </div>
              <button
                type="button"
                onClick={closePasswordModal}
                aria-label="Tutup ubah kata sandi"
                className={`flex h-11 w-11 -mr-2 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {passwordNotice && (
              <div role="alert" className="mt-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 p-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200 border border-rose-200 dark:border-rose-900">
                {passwordNotice}
              </div>
            )}

            <form onSubmit={handleSavePassword} className="mt-4 space-y-3">
              <div>
                <label htmlFor="profile-old-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Kata Sandi Lama
                </label>
                <div className="relative">
                  <input
                    id="profile-old-password"
                    type={showOldPassword ? 'text' : 'password'}
                    required
                    value={oldPassword}
                    onChange={(e) => setOldPassword(e.target.value)}
                    placeholder="Masukkan kata sandi lama"
                    className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] py-2 pl-3 pr-11 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1b2b44] dark:focus:border-sky-400 transition-colors motion-reduce:transition-none ${focusRingClass}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowOldPassword((value) => !value)}
                    aria-label={showOldPassword ? 'Sembunyikan kata sandi lama' : 'Lihat kata sandi lama'}
                    className={`absolute inset-y-0 right-0 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-r-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer ${focusRingClass}`}
                  >
                    {showOldPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="profile-new-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Kata Sandi Baru
                </label>
                <div className="relative">
                  <input
                    id="profile-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] py-2 pl-3 pr-11 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1b2b44] dark:focus:border-sky-400 transition-colors motion-reduce:transition-none ${focusRingClass}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((value) => !value)}
                    aria-label={showNewPassword ? 'Sembunyikan kata sandi baru' : 'Lihat kata sandi baru'}
                    className={`absolute inset-y-0 right-0 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-r-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer ${focusRingClass}`}
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="profile-confirm-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Konfirmasi Kata Sandi Baru
                </label>
                <div className="relative">
                  <input
                    id="profile-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi kata sandi baru"
                    className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] py-2 pl-3 pr-11 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1b2b44] dark:focus:border-sky-400 transition-colors motion-reduce:transition-none ${focusRingClass}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((value) => !value)}
                    aria-label={showConfirmPassword ? 'Sembunyikan konfirmasi kata sandi' : 'Lihat konfirmasi kata sandi'}
                    className={`absolute inset-y-0 right-0 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-r-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer ${focusRingClass}`}
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={closePasswordModal}
                  className={`min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingPassword}
                  className={`min-h-[44px] rounded-xl bg-[#1b2b44] dark:bg-sky-700 px-5 py-2 text-xs font-bold text-white shadow-sm shadow-[#1b2b44]/20 hover:bg-[#111e33] dark:hover:bg-sky-600 transition-colors motion-reduce:transition-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${focusRingClass}`}
                >
                  {isSavingPassword ? 'Menyimpan...' : 'Simpan Kata Sandi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showWorkInfoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setShowWorkInfoModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="work-info-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1e33] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div>
                <h3 id="work-info-modal-title" className="text-base font-bold text-[#111e33] dark:text-white">
                  Edit Informasi Pekerjaan
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">Perbarui jabatan, cabang, dan atasan langsung.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowWorkInfoModal(false)}
                aria-label="Tutup edit informasi pekerjaan"
                className={`flex h-11 w-11 -mr-2 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors motion-reduce:transition-none cursor-pointer ${focusRingClass}`}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveWorkInfo} className="mt-4 space-y-3">
              <div>
                <label htmlFor="work-info-role" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Jabatan
                </label>
                <input
                  id="work-info-role"
                  type="text"
                  value={workInfoForm.jabatan}
                  onChange={(e) => setWorkInfoForm({ ...workInfoForm, jabatan: e.target.value })}
                  placeholder="Contoh: Kepala Operasional"
                  className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1b2b44] dark:focus:border-sky-400 ${focusRingClass}`}
                />
              </div>

              <div>
                <label htmlFor="work-info-branch" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Cabang / Gudang Utama
                </label>
                <input
                  id="work-info-branch"
                  type="text"
                  value={workInfoForm.cabang}
                  onChange={(e) => setWorkInfoForm({ ...workInfoForm, cabang: e.target.value })}
                  placeholder="Contoh: Cabang Bandung"
                  className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1b2b44] dark:focus:border-sky-400 ${focusRingClass}`}
                />
              </div>

              <div>
                <label htmlFor="work-info-manager" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Atasan Langsung
                </label>
                <input
                  id="work-info-manager"
                  type="text"
                  value={workInfoForm.atasan_langsung}
                  onChange={(e) => setWorkInfoForm({ ...workInfoForm, atasan_langsung: e.target.value })}
                  placeholder="Nama atasan langsung"
                  className={`min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1b2b44] dark:focus:border-sky-400 ${focusRingClass}`}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowWorkInfoModal(false)}
                  className={`min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer ${focusRingClass}`}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingWorkInfo}
                  className={`min-h-[44px] rounded-xl bg-[#1b2b44] dark:bg-sky-700 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#111e33] dark:hover:bg-sky-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${focusRingClass}`}
                >
                  {isSavingWorkInfo ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
