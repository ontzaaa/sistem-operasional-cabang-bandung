import { useLayoutEffect, useState } from 'react'
import LandingPage from './component/Landing page/landing'
import LoginForm from './component/Login/LoginForm'
import Register from './component/Register/Register'
import Dashboard from './component/Dashboard/Dashboard'
import './App.css'

export default function App() {
  useLayoutEffect(() => {
    const applyTheme = (mode) => {
      const isDark = mode === 'gelap' || (
        mode === 'sistem' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches
      )
      document.documentElement.classList.toggle('dark', isDark)
      document.body.classList.toggle('dark', isDark)
    }

    const savedTheme = window.localStorage.getItem('kiky_theme') || 'terang'
    applyTheme(savedTheme)

    const handleThemeChange = (event) => {
      const nextTheme = event.detail?.theme || window.localStorage.getItem('kiky_theme') || 'terang'
      applyTheme(nextTheme)
    }

    const systemPreference = window.matchMedia('(prefers-color-scheme: dark)')
    const handleSystemPreferenceChange = () => {
      if ((window.localStorage.getItem('kiky_theme') || 'terang') === 'sistem') {
        applyTheme('sistem')
      }
    }

    window.addEventListener('kiky-theme-changed', handleThemeChange)
    systemPreference.addEventListener?.('change', handleSystemPreferenceChange)

    return () => {
      window.removeEventListener('kiky-theme-changed', handleThemeChange)
      systemPreference.removeEventListener?.('change', handleSystemPreferenceChange)
    }
  }, [])

  const [user, setUser] = useState(() => {
    try {
      const savedUser = window.localStorage.getItem('kiky_user_session')
      return savedUser ? JSON.parse(savedUser) : null
    } catch {
      return null
    }
  })

  const [currentPage, setCurrentPage] = useState(() => {
    try {
      const tabWasOpened = window.sessionStorage.getItem('kiky_tab_initialized') === 'true'
      if (!tabWasOpened) return 'landing'

      const tabPage = window.sessionStorage.getItem('kiky_tab_page')
      const savedUser = window.localStorage.getItem('kiky_user_session')
      if ((tabPage === 'dashboard' || tabPage === 'pengaturan') && !savedUser) {
        return 'login'
      }
      return tabPage || 'landing'
    } catch {
      return 'landing'
    }
  })
  const [successInfo, setSuccessInfo] = useState('')
  const [registeredUsername, setRegisteredUsername] = useState('')

  useLayoutEffect(() => {
    try {
      window.sessionStorage.setItem('kiky_tab_initialized', 'true')
      window.sessionStorage.setItem('kiky_tab_page', currentPage)
      window.localStorage.setItem('kiky_current_page', currentPage)
    } catch (error) {
      console.error('Gagal mengakses penyimpanan browser:', error)
    }
  }, [currentPage])

  const handleNavigateToLogin = (payload) => {
    if (payload?.username) setRegisteredUsername(payload.username)
    if (payload?.message) setSuccessInfo(payload.message)
    setCurrentPage('login')
  }

  const handleLogout = () => {
    const token = user?.token

    try {
      window.localStorage.removeItem('kiky_user_session')
      window.localStorage.removeItem('kiky_active_menu')
      window.localStorage.setItem('kiky_current_page', 'login')
    } catch (error) {
      console.error('Gagal mengakses penyimpanan browser:', error)
    }
    setUser(null)
    setCurrentPage('login')

    if (!token) return

    fetch('/api/logout', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: 'Bearer ' + token,
      },
      keepalive: true,
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}))
        if (!response.ok || !payload.status) {
          console.error(payload.message || 'Token tidak berhasil dicabut dari server.')
        }
      })
      .catch((error) => {
        console.error('Logout server gagal; sesi browser tetap sudah dibersihkan.', error)
      })
  }
  const handleUserUpdate = (updatedUser) => {
    setUser(updatedUser)
    try {
      window.localStorage.setItem('kiky_user_session', JSON.stringify(updatedUser))
    } catch (error) {
      console.error('Gagal mengakses penyimpanan browser:', error)
    }
  }

  const handleLoginSuccess = (userData) => {
    const divisionNames = {
      penjualan: 'Penjualan',
      gudang: 'Gudang',
      admin: 'Admin',
    }
    const joinedDate = userData?.created_at
      ? new Date(userData.created_at).toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      : 'Belum diisi'
    const division = divisionNames[userData?.divisi] || userData?.divisi || 'Belum diisi'

    const nextUser = {
      id: userData?.id,
      username: userData?.username || 'Belum diisi',
      name: userData?.nama_lengkap || userData?.username || 'Belum diisi',
      role: userData?.jabatan || 'Belum diisi',
      branch: userData?.cabang || 'Belum diisi',
      idNumber: userData?.id ? `KRY - ${String(userData.id).padStart(4, '0')}` : 'Belum diisi',
      email: userData?.email || 'Belum diisi',
      emailVerifiedAt: userData?.email_verified_at || null,
      canAccessDashboard: userData?.can_access_dashboard ?? true,
      phone: userData?.no_telepon || 'Belum diisi',
      location: userData?.domisili || 'Belum diisi',
      department: division,
      mainBranch: userData?.cabang || 'Belum diisi',
      manager: userData?.atasan_langsung || 'Belum diisi',
      joinDate: joinedDate,
      token: userData?.token,
    }

    try {
      window.localStorage.setItem('kiky_user_session', JSON.stringify(nextUser))
      window.localStorage.setItem('kiky_current_page', 'dashboard')
    } catch (error) {
      console.error('Gagal mengakses penyimpanan browser:', error)
    }

    setUser(nextUser)
    setSuccessInfo('')
    setCurrentPage('dashboard')
  }

  return (
    <div className="relative min-h-screen bg-slate-50 dark:bg-[#081524] text-slate-800 dark:text-slate-100 transition-colors duration-200">
      {currentPage === 'landing' && <LandingPage onEnterSystem={() => setCurrentPage('login')} />}

      {currentPage === 'register' && (
        <Register onNavigateToLogin={handleNavigateToLogin} onSwitchToLogin={handleNavigateToLogin} />
      )}

      {currentPage === 'login' && (
        <LoginForm
          initialUsername={registeredUsername}
          onNavigateToRegister={() => {
            setSuccessInfo('')
            setCurrentPage('register')
          }}
          onLoginSuccess={handleLoginSuccess}
          successMessage={successInfo}
        />
      )}

      {currentPage === 'dashboard' && (
        <Dashboard user={user} initialMenu="dashboard" onLogout={handleLogout} onUserUpdate={handleUserUpdate} />
      )}

      {currentPage === 'pengaturan' && (
        <Dashboard user={user} initialMenu="pengaturan" onLogout={handleLogout} onUserUpdate={handleUserUpdate} />
      )}
    </div>
  )
}