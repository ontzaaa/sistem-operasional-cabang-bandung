import { useEffect, useState } from 'react'
import {
  Pencil,
  Building2,
  CheckCircle2,
  Check,
  Info,
  Lock,
  Monitor,
  X
} from 'lucide-react'

export default function ProfilePengguna({ user = {}, onUserUpdate }) {
  // State Data Profil
  const [profileData, setProfileData] = useState({
    name: user.name || 'Belum diisi',
    role: user.role || 'Belum diisi',
    branch: user.branch || 'Belum diisi',
    idNumber: user.idNumber || 'Belum diisi',
    email: user.email || 'Belum diisi',
    phone: user.phone || 'Belum diisi',
    location: user.location || 'Belum diisi',
    department: user.department || 'Belum diisi',
    mainBranch: user.mainBranch || 'Belum diisi',
    manager: user.manager || 'Belum diisi',
    joinDate: user.joinDate || 'Belum diisi'
  })

  // State Modal Edit Profil
  const [showEditModal, setShowEditModal] = useState(false)
  const [editForm, setEditForm] = useState({ ...profileData })

  // State Modal Ubah Password
  const [showPasswordModal, setShowPasswordModal] = useState(false)
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordNotice, setPasswordNotice] = useState('')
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

  const mapApiProfile = (data, fallback = profileData) => {
    const divisionNames = { penjualan: 'Penjualan', gudang: 'Gudang', admin: 'Admin' }
    const joinedDate = data.created_at
      ? new Date(data.created_at).toLocaleDateString('id-ID', {
          day: 'numeric', month: 'long', year: 'numeric'
        })
      : fallback.joinDate
    return {
      ...fallback,
      name: data.nama_lengkap || fallback.name,
      role: data.jabatan || fallback.role || 'Belum diisi',
      branch: data.cabang || fallback.branch || 'Belum diisi',
      idNumber: data.id ? `KRY - ${String(data.id).padStart(4, '0')}` : fallback.idNumber,
      email: data.email || fallback.email,
      phone: data.no_telepon || 'Belum diisi',
      location: data.domisili || 'Belum diisi',
      department: data.divisi ? (divisionNames[data.divisi.toLowerCase()] || data.divisi) : fallback.department,
      mainBranch: data.cabang || fallback.mainBranch || 'Belum diisi',
      manager: data.atasan_langsung || fallback.manager || 'Belum diisi',
      joinDate: joinedDate,
    }
  }

  useEffect(() => {
    if (!user.token) {
      setIsLoadingProfile(false)
      return undefined
    }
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

  // Inisial untuk avatar lingkaran
  const initials = profileData.name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(p => p[0])
    .join('')
    .toUpperCase() || 'AW'

  const handleOpenEdit = () => {
    setEditProfileError('')
    setEditForm({
      ...profileData,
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
      setProfileNotice({ type: 'success', message: payload.message || 'Kata sandi berhasil diperbarui.' })
      setShowPasswordModal(false)
      setOldPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordNotice('')
    } catch (error) {
      setPasswordNotice(error.message || 'Kata sandi gagal diperbarui.')
    } finally {
      setIsSavingPassword(false)
    }
  }

  return (
    <div className="w-full space-y-6 text-slate-800 dark:text-slate-100">
      {(profileNotice || isLoadingProfile) && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${profileNotice?.type === 'error' ? 'border-rose-200 bg-rose-50 text-rose-700' : profileNotice?.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-500'}`}>
          {profileNotice?.message || 'Memuat profil dari server...'}
        </div>
      )}
      {/* =========================================================================
          HEADER HALAMAN PROFIL
         ========================================================================= */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            PENGATURAN AKUN
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#111e33] sm:text-3xl">
            Profil saya
          </h1>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            Kelola informasi pribadi, akses operasional, dan keamanan akun Anda.
          </p>
        </div>

        <div>
          <button
            type="button"
            onClick={handleOpenEdit}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1b2b44] px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-[#1b2b44]/20 hover:bg-[#111e33] transition-all cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Edit profil</span>
          </button>
        </div>
      </div>

      {/* =========================================================================
          CARD 1: BANNER PROFIL UTAMA
         ========================================================================= */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          {/* Bagian Kiri: Avatar & Identitas */}
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[#111e33] font-bold text-xl border border-slate-200/80 shadow-2xs">
              {initials}
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-bold text-[#111e33]">
                  {profileData.name}
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200/70">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Akun aktif
                </span>
              </div>

              <p className="mt-0.5 text-sm font-medium text-slate-500">
                {profileData.role}
              </p>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <div className="flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-slate-400" />
                  <span>{profileData.branch}</span>
                </div>
                <span className="text-slate-300">|</span>
                <span>{profileData.idNumber}</span>
              </div>
            </div>
          </div>

          {/* Bagian Kanan: Tanggal Bergabung & Verifikasi Email */}
          <div className="flex flex-col items-start sm:items-end gap-1.5 text-xs text-slate-400 border-t border-slate-100 pt-4 sm:border-t-0 sm:pt-0">
            <p>Bergabung sejak {profileData.joinDate}</p>
            <div className="flex items-center gap-1.5 font-semibold text-emerald-600">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>Email terverifikasi</span>
            </div>
          </div>
        </div>
      </div>

      {/* =========================================================================
          GRID 2 KOLOM: INFORMASI PRIBADI & PEKERJAAN (Kiri), KEAMANAN & PREFERENSI (Kanan)
         ========================================================================= */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* ---------------- KOLOM KIRI (2/3 lebar) ---------------- */}
        <div className="space-y-6 lg:col-span-2">
          {/* CARD 2: INFORMASI PRIBADI */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
            <div>
              <h3 className="text-base font-bold text-[#111e33]">
                Informasi pribadi
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Informasi kontak untuk kebutuhan operasional Anda.
              </p>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-y-5 gap-x-6 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-slate-400">Nama lengkap</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33]">{profileData.name}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-400">Email kantor</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33]">{profileData.email}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-400">Nomor telepon</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33]">{profileData.phone}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-400">Domisili</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33]">{profileData.location}</p>
              </div>
            </div>
          </div>

          {/* CARD 3: INFORMASI PEKERJAAN */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#111e33]">
                  Informasi pekerjaan
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Penempatan dan cakupan akses Anda di KIKY.
                </p>
              </div>
              {user.token && isAdmin && (
                <button
                  type="button"
                  onClick={handleOpenWorkInfo}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <Pencil className="h-3 w-3" />
                  <span>Ubah Info Kerja</span>
                </button>
              )}
            </div>

            <div className="mt-5 grid grid-cols-1 gap-y-5 gap-x-6 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-slate-400">Departemen</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33]">{profileData.department}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-400">Jabatan</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33]">{profileData.role}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-400">Cabang / gudang utama</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33]">{profileData.mainBranch}</p>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-400">Atasan langsung</p>
                <p className="mt-1 text-sm font-semibold text-[#111e33]">{profileData.manager}</p>
              </div>
            </div>

            <div className="my-5 border-t border-slate-100" />

            {/* Akses Operasional */}
            <div>
              <p className="mb-3 text-xs font-medium text-slate-400">
                Akses operasional
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-xs font-medium text-slate-700">
                  <Check className="h-3.5 w-3.5 text-slate-500" />
                  Penjualan
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-xs font-medium text-slate-700">
                  <Check className="h-3.5 w-3.5 text-slate-500" />
                  Pantau gudang
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-xs font-medium text-slate-700">
                  <Check className="h-3.5 w-3.5 text-slate-500" />
                  Rekap insentif
                </span>
              </div>
            </div>

            {/* Info Box Administrator */}
            <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-500">
              <Info className="h-4 w-4 shrink-0 text-slate-400" />
              <span>Perubahan jabatan dan hak akses dikelola oleh administrator.</span>
            </div>
          </div>
        </div>

        {/* ---------------- KOLOM KANAN (1/3 lebar) ---------------- */}
        <div className="space-y-6 lg:col-span-1">
          {/* CARD 4: KEAMANAN AKUN */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
            <div>
              <h3 className="text-base font-bold text-[#111e33]">
                Keamanan akun
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Jaga akun dan data operasional tetap aman.
              </p>
            </div>

            <div className="mt-5 space-y-4">
              {/* Kata Sandi */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                    <Lock className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-800">Kata sandi</p>
                    <p className="text-xs text-slate-400">Diubah 1 Oktober 2026</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(true)}
                  className="text-xs font-semibold text-[#1b2b44] hover:underline cursor-pointer"
                >
                  Ubah
                </button>
              </div>

              <div className="border-t border-slate-100" />

              {/* Sesi Aktif */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                    <Monitor className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-800">Chrome di Windows</p>
                    <p className="text-xs text-slate-400">Jakarta, Indonesia • Sesi ini</p>
                  </div>
                </div>
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" title="Aktif" />
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* =========================================================================
          MODAL 1: EDIT PROFIL
         ========================================================================= */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h3 className="text-base font-bold text-[#111e33]">Edit Informasi Pribadi</h3>
                <p className="text-xs text-slate-400">Perbarui kontak dan data domisili Anda.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4 max-h-[70vh] overflow-y-auto pr-1">
              {editProfileError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {editProfileError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-800 focus:border-[#1b2b44] focus:outline-none focus:ring-2 focus:ring-[#1b2b44]/10 transition-colors"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nomor Telepon
                  </label>
                  <input
                    type="text"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    placeholder="Contoh: 0812-xxxx-xxxx"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-800 focus:border-[#1b2b44] focus:outline-none focus:ring-2 focus:ring-[#1b2b44]/10 transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Domisili
                  </label>
                  <input
                    type="text"
                    value={editForm.location}
                    onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                    placeholder="Contoh: Bandung"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-800 focus:border-[#1b2b44] focus:outline-none focus:ring-2 focus:ring-[#1b2b44]/10 transition-colors"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Jabatan
                  </label>
                  <input
                    type="text"
                    value={editForm.role}
                    onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                    placeholder="Contoh: Staf Gudang"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-800 focus:border-[#1b2b44] focus:outline-none focus:ring-2 focus:ring-[#1b2b44]/10 transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Cabang / Gudang Utama
                  </label>
                  <input
                    type="text"
                    value={editForm.mainBranch}
                    onChange={(e) => setEditForm({ ...editForm, mainBranch: e.target.value, branch: e.target.value })}
                    placeholder="Contoh: Cabang Bandung"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-800 focus:border-[#1b2b44] focus:outline-none focus:ring-2 focus:ring-[#1b2b44]/10 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Atasan Langsung
                </label>
                <input
                  type="text"
                  value={editForm.manager}
                  onChange={(e) => setEditForm({ ...editForm, manager: e.target.value })}
                  placeholder="Nama atasan langsung"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-800 focus:border-[#1b2b44] focus:outline-none focus:ring-2 focus:ring-[#1b2b44]/10 transition-colors"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="rounded-xl bg-[#1b2b44] px-5 py-2 text-xs font-bold text-white shadow-sm shadow-[#1b2b44]/20 hover:bg-[#111e33] transition-all cursor-pointer disabled:opacity-60"
                >
                  {isSavingProfile ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 2: UBAH KATA SANDI
         ========================================================================= */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h3 className="text-base font-bold text-[#111e33]">Ubah Kata Sandi</h3>
                <p className="text-xs text-slate-400">Masukkan kata sandi lama dan baru.</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowPasswordModal(false)
                  setPasswordNotice('')
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {passwordNotice && (
              <div className="mt-3 rounded-xl bg-red-50 p-2.5 text-xs font-semibold text-red-600 border border-red-200">
                {passwordNotice}
              </div>
            )}

            <form onSubmit={handleSavePassword} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kata Sandi Lama
                </label>
                <input
                  type="password"
                  required
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="Masukkan kata sandi lama"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-[#1b2b44] focus:outline-none focus:ring-2 focus:ring-[#1b2b44]/10 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kata Sandi Baru
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-[#1b2b44] focus:outline-none focus:ring-2 focus:ring-[#1b2b44]/10 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Konfirmasi Kata Sandi Baru
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi kata sandi baru"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-[#1b2b44] focus:outline-none focus:ring-2 focus:ring-[#1b2b44]/10 transition-colors"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowPasswordModal(false)
                    setPasswordNotice('')
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingPassword}
                  className="rounded-xl bg-[#1b2b44] px-5 py-2 text-xs font-bold text-white shadow-sm shadow-[#1b2b44]/20 hover:bg-[#111e33] transition-all cursor-pointer disabled:opacity-60"
                >
                  {isSavingPassword ? 'Menyimpan...' : 'Simpan Kata Sandi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 3: EDIT INFORMASI PEKERJAAN (ADMIN)
         ========================================================================= */}
      {showWorkInfoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h3 className="text-base font-bold text-[#111e33]">Edit Informasi Pekerjaan</h3>
                <p className="text-xs text-slate-400">Perbarui jabatan, cabang, dan atasan langsung.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowWorkInfoModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveWorkInfo} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Jabatan
                </label>
                <input
                  type="text"
                  value={workInfoForm.jabatan}
                  onChange={(e) => setWorkInfoForm({ ...workInfoForm, jabatan: e.target.value })}
                  placeholder="Contoh: Kepala Operasional"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-[#1b2b44] focus:outline-none focus:ring-2 focus:ring-[#1b2b44]/10"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cabang / Gudang Utama
                </label>
                <input
                  type="text"
                  value={workInfoForm.cabang}
                  onChange={(e) => setWorkInfoForm({ ...workInfoForm, cabang: e.target.value })}
                  placeholder="Contoh: Cabang Bandung"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-[#1b2b44] focus:outline-none focus:ring-2 focus:ring-[#1b2b44]/10"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Atasan Langsung
                </label>
                <input
                  type="text"
                  value={workInfoForm.atasan_langsung}
                  onChange={(e) => setWorkInfoForm({ ...workInfoForm, atasan_langsung: e.target.value })}
                  placeholder="Nama atasan langsung"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-[#1b2b44] focus:outline-none focus:ring-2 focus:ring-[#1b2b44]/10"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowWorkInfoModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingWorkInfo}
                  className="rounded-xl bg-[#1b2b44] px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#111e33] cursor-pointer disabled:opacity-60"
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
