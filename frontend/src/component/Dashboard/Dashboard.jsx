import { useState, useMemo, useEffect, useRef } from 'react'
import Sidebar from '../Sidebar/sidebar'
import Pengaturan from '../Setting/Pengaturan'
import ProfilePengguna from '../Profile/Profil pengguna'
import Reminder from '../Reminder/Reminder'
import Insentif from '../Rekap insentif/Insentif'
import Penjualan from '../Penjualan/penjualan'
import Pergudangan from '../Gudang/Pergudangan'
import logoHitamKiky from '../../assets/Images/logo hitam kiky.png'
import { readPersistentCache, writePersistentCache } from '../../utils/persistentCache'
import { fetchAllPages } from '../../utils/apiPagination'
import { exportToExcel } from '../../utils/excelHelper'
import { parseSuratJalanNotes } from '../../utils/orderStatusFlow'
import {
  Download,
  Plus,
  Search,
  X,
  LogOut,
  Menu,
  Users
} from 'lucide-react'

// Data operasional pesanan penjualan KIKY untuk wilayah Cabang Bandung
const defaultSalesOrders = [
  {
    id: 'SO-2026-005',
    customerId: 'CUST-005',
    customer: 'Toko Buku Merauke',
    city: 'Astana Anyar, Bandung',
    invoice: 'INV-2026-005',
    date: '16 Okt 2026',
    salesperson: 'Rina Kusuma',
    itemNo: 'BRG-005',
    itemDesc: 'Buku Tulis KIKY 38 Lembar',
    box: 40,
    total: 'Rp 48.000.000',
    totalValue: 48000000,
    status: 'Pending',
    warehouseStatus: 'Menunggu diterima'
  },
  {
    id: 'SO-2026-004',
    customerId: 'CUST-004',
    customer: 'TB Harapan Baru',
    city: 'Kopo, Bandung',
    invoice: 'INV-2026-004',
    date: '15 Okt 2026',
    salesperson: 'Andi Wijaya',
    itemNo: 'BRG-004',
    itemDesc: 'Buku Gambar KIKY A4',
    box: 40,
    total: 'Rp 52.400.000',
    totalValue: 52400000,
    status: 'Dikonfirmasi',
    warehouseStatus: 'Dalam pengiriman'
  },
  {
    id: 'SO-2026-003',
    customerId: 'CUST-003',
    customer: 'CV Sumber Rezeki',
    city: 'Cimahi',
    invoice: 'INV-2026-003',
    date: '14 Okt 2026',
    salesperson: 'Doni Prasetyo',
    itemNo: 'BRG-003',
    itemDesc: 'Kertas HVS KIKY 70gr',
    box: 12,
    total: 'Rp 14.800.000',
    totalValue: 14800000,
    status: 'Retur',
    warehouseStatus: 'Pemeriksaan retur'
  },
  {
    id: 'SO-2026-002',
    customerId: 'CUST-002',
    customer: 'UD Barokah ATK',
    city: 'Soreang, Kab. Bandung',
    invoice: 'INV-2026-002',
    date: '13 Okt 2026',
    salesperson: 'Rina Kusuma',
    itemNo: 'BRG-002',
    itemDesc: 'Buku Kotak KIKY',
    box: 28,
    total: 'Rp 36.250.000',
    totalValue: 36250000,
    status: 'Pending',
    warehouseStatus: 'Disiapkan gudang'
  },
  {
    id: 'SO-2026-001',
    customerId: 'CUST-001',
    customer: 'Toko Buku Singgalang',
    city: 'Cicadas, Bandung',
    invoice: 'INV-2026-001',
    date: '12 Okt 2026',
    salesperson: 'Andi Wijaya',
    itemNo: 'BRG-001',
    itemDesc: 'Buku Kas Folio KIKY',
    box: 15,
    total: 'Rp 19.500.000',
    totalValue: 19500000,
    status: 'Dikonfirmasi',
    warehouseStatus: 'Siap kirim'
  },
  {
    id: 'SO-2026-000',
    customerId: 'CUST-000',
    customer: 'Toko Agung Stationery',
    city: 'Buahbatu, Bandung',
    invoice: 'INV-2026-000',
    date: '11 Okt 2026',
    salesperson: 'Rina Kusuma',
    itemNo: 'BRG-000',
    itemDesc: 'Buku Tulis KIKY 58 Lembar',
    box: 50,
    total: 'Rp 65.000.000',
    totalValue: 65000000,
    status: 'Dikonfirmasi',
    warehouseStatus: 'Terkirim'
  },
  {
    id: 'SO-2025-099',
    customerId: 'CUST-099',
    customer: 'Toko Buku Togamas Supratman',
    city: 'Cibeunying, Bandung',
    invoice: 'INV-2025-099',
    date: '10 Okt 2026',
    salesperson: 'Doni Prasetyo',
    itemNo: 'BRG-099',
    itemDesc: 'Spiral Notebook KIKY',
    box: 35,
    total: 'Rp 42.100.000',
    totalValue: 42100000,
    status: 'Dikonfirmasi',
    warehouseStatus: 'Terkirim'
  }
]

const dashboardDataCache = new Map()

export default function Dashboard({
  user = { name: 'Andi Wijaya', role: 'Operasional Gudang & Penjualan' },
  initialMenu = 'dashboard',
  onLogout,
  onUserUpdate
}) {
  const [activeMenu, setActiveMenu] = useState(() => {
    try {
      return localStorage.getItem('kiky_active_menu') || initialMenu
    } catch {
      return initialMenu
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem('kiky_active_menu', activeMenu)
    } catch (error) {
      console.error('Gagal menyimpan menu aktif:', error)
    }
  }, [activeMenu])

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)

  useEffect(() => {
    if (!showLogoutConfirm) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setShowLogoutConfirm(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showLogoutConfirm])

  const requestLogout = () => setShowLogoutConfirm(true)
  const confirmLogout = () => {
    setShowLogoutConfirm(false)
    try {
      localStorage.removeItem('kiky_active_menu')
    } catch (error) {
      console.error('Gagal membersihkan menu aktif:', error)
    }
    onLogout?.()
  }

  // State Modal Ekspor Rekap
  const [showExportModal, setShowExportModal] = useState(false)
  const [exportScope, setExportScope] = useState('semua')
  const [exportFormat, setExportFormat] = useState('excel')
  const [exportSuccess, setExportSuccess] = useState('')

  // State Filter & Pencarian
  const [salesSearch, setSalesSearch] = useState('')
  const [salesFilter, setSalesFilter] = useState('semua')

  const mapBackendSalesOrder = (order) => {
    const details = Array.isArray(order?.detail_sales_order)
      ? order.detail_sales_order
      : Array.isArray(order?.detailSalesOrder)
        ? order.detailSalesOrder
        : []
    const shipment = order?.pengiriman_gudang || order?.pengirimanGudang || null
    const totalCarton = details.reduce((sum, detail) => sum + (Number(detail.carton) || 0), 0)
    const totalQuantity = details.reduce((sum, detail) => sum + (Number(detail.quantity) || 0), 0)
    const totalValue = Number(order?.grand_total ?? order?.subtotal ?? details.reduce((sum, detail) => sum + (Number(detail.subtotal) || 0), 0)) || 0
    const dateValue = String(order?.tanggal_so || order?.created_at || '').slice(0, 10)
    const parsedDate = dateValue ? new Date(`${dateValue}T00:00:00`) : null
    const statusMap = {
      Submitted: 'Pending',
      Diproses: 'Dikonfirmasi',
      Selesai: 'Dikonfirmasi',
      Cancelled: 'Dibatalkan',
    }
    const warehouseStatusMap = {
      Menunggu_Picking: 'Menunggu diproses',
      Proses_Picking: 'Proses picking',
      Proses_Packing: 'Proses packing',
      Siap_Kirim: 'Siap kirim',
      Diperjalanan: 'Dalam pengiriman',
      Selesai: 'Terkirim',
    }
    const firstDetail = details[0] || {}
    const itemNames = details.map((detail) => detail.barang?.nama_barang).filter(Boolean)
    const { noSuratJalan, isiSuratJalan } = parseSuratJalanNotes(
      order?.keterangan,
      shipment?.nomor_surat_jalan
    )

    return {
      id: order?.nomor_so || `SO-${order?.id || ''}`,
      backendId: order?.id,
      backendStatus: order?.status || '',
      invoice: order?.nomor_so || `SO-${order?.id || ''}`,
      rawDate: dateValue,
      date: parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
        : '-',
      salesperson: order?.user?.nama_lengkap || '-',
      box: totalCarton || totalQuantity,
      status: statusMap[order?.status] || order?.status || 'Pending',
      totalValue,
      total: `Rp ${totalValue.toLocaleString('id-ID')}`,
      customer: order?.customer?.nama_pelanggan || '-',
      city: order?.customer?.kota || 'Bandung',
      noSuratJalan,
      isiSuratJalan,
      shipmentStatus: shipment?.status_pengiriman || '',
      waktuKirim: shipment?.waktu_kirim ? String(shipment.waktu_kirim).slice(0, 10) : '',
      itemNo: firstDetail.barang?.kode_barang || '-',
      itemDesc: itemNames.length > 1 ? `${itemNames[0]} (+${itemNames.length - 1} item)` : (itemNames[0] || '-'),
      warehouseStatus: order?.status === 'Cancelled'
        ? 'Dibatalkan'
        : warehouseStatusMap[shipment?.status_pengiriman] || 'Menunggu diproses',
    }
  }

  const mapLocalOrderItem = (item, idx) => {
    const { noSuratJalan, isiSuratJalan } = parseSuratJalanNotes(
      item.keterangan || item.isiSuratJalan || '',
      item.noSuratJalan || ''
    )
    return {
      ...item,
      id: item.id || item.invoice || `SO-2026-${String(idx + 1).padStart(3, '0')}`,
      rawDate: item.rawDate || '',
      date: item.detailDate || item.date || 'Terbaru',
      salesperson: item.salesman || item.salesperson || 'Tim Sales KIKY',
      box: Number(item.carton) || Number(item.box) || (item.quantity ? Math.max(1, Math.round(Number(item.quantity) / 10)) : 10),
      status: item.status || item.salesStatus || 'Pending',
      total: item.total || (item.totalValue ? `Rp ${(item.totalValue).toLocaleString('id-ID')}` : 'Rp 25.000.000'),
      totalValue: item.totalValue || (Number(item.carton || 10) * 1250000),
      customer: item.customer || item.customerName || 'Toko Pelanggan',
      city: item.city || 'Bandung',
      noSuratJalan,
      isiSuratJalan: item.isiSuratJalan || isiSuratJalan,
      warehouseStatus: item.warehouseStatus || (item.status === 'Dikonfirmasi' ? 'Diproses' : item.status === 'Retur' ? 'Retur' : 'Menunggu')
    }
  }

  const dashboardCacheKey = String(user?.id ?? user?.email ?? user?.username ?? 'authenticated')
  const dashboardStorageKey = `kiky_dashboard_api_cache_v1_${encodeURIComponent(dashboardCacheKey)}`
  const cachedDashboardData = useMemo(() => {
    if (!user?.token) return null
    return dashboardDataCache.get(dashboardCacheKey) || readPersistentCache(dashboardStorageKey)
  }, [user?.token, dashboardCacheKey, dashboardStorageKey])

  // Akun terautentikasi menampilkan cache terakhir segera lalu menyegarkan dari API.
  const division = String(user?.department || user?.division || user?.divisi || user?.role || '').trim().toLowerCase()
  const isAdmin = division === 'admin'
  const isWarehouseAccount = division === 'gudang'

  const [dashboardSummary, setDashboardSummary] = useState(null)
  const [dashboardAccessDenied, setDashboardAccessDenied] = useState(false)
  const [showAccessModal, setShowAccessModal] = useState(false)
  const [accessUsers, setAccessUsers] = useState([])
  const [accessLoading, setAccessLoading] = useState(false)
  const [accessError, setAccessError] = useState('')
  const [updatingAccessId, setUpdatingAccessId] = useState(null)

  const [salesOrders, setSalesOrders] = useState(() => {
    if (user?.token) {
      return Array.isArray(cachedDashboardData?.salesOrders) ? cachedDashboardData.salesOrders : []
    }
    try {
      const stored = localStorage.getItem('kiky_excel_penjualan')
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(mapLocalOrderItem)
        }
      }
    } catch (e) {
      console.error('Gagal membaca data penjualan:', e)
    }
    return defaultSalesOrders
  })
  const [salesSyncError, setSalesSyncError] = useState('')
  const [salesLoading, setSalesLoading] = useState(() => (
    Boolean(user?.token) && !cachedDashboardData?.salesOrders?.length
  ))
  const [salesSyncing, setSalesSyncing] = useState(false)
  const hasSalesOrdersRef = useRef(salesOrders.length > 0)
  useEffect(() => {
    hasSalesOrdersRef.current = salesOrders.length > 0
  }, [salesOrders.length])

  useEffect(() => {
    if (!user?.token) {
      const handleLocalSync = () => {
        try {
          const stored = localStorage.getItem('kiky_excel_penjualan')
          if (!stored) return
          const parsed = JSON.parse(stored)
          if (Array.isArray(parsed)) {
            setSalesOrders(parsed.map(mapLocalOrderItem))
          }
        } catch (err) {
          console.error('Gagal sinkron data lokal:', err)
        }
      }
      handleLocalSync()
      window.addEventListener('storage', handleLocalSync)
      window.addEventListener('kiky-excel-imported', handleLocalSync)
      return () => {
        window.removeEventListener('storage', handleLocalSync)
        window.removeEventListener('kiky-excel-imported', handleLocalSync)
      }
    }

    if (activeMenu !== 'dashboard' && activeMenu !== 'reminder' && activeMenu !== 'rekap insentif') return undefined

    let requestController
    let isCurrent = true
    const loadSalesOrders = async () => {
      requestController?.abort()
      requestController = new AbortController()
      const showInitialLoading = !hasSalesOrdersRef.current
      setSalesLoading(showInitialLoading)
      setSalesSyncing(true)
      setSalesSyncError('')
      try {
        const summaryPromise = activeMenu === 'dashboard'
          ? fetch('/api/dashboard', {
              headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${user.token}`,
              },
              signal: requestController.signal,
            }).then(async (res) => {
              const payload = await res.json().catch(() => ({}))
              if (res.status === 403) {
                if (isCurrent && !requestController.signal.aborted) {
                  setDashboardAccessDenied(true)
                  setDashboardSummary(null)
                }
                return null
              }
              if (res.ok && payload?.status && payload?.data) {
                if (isCurrent && !requestController.signal.aborted) {
                  setDashboardAccessDenied(false)
                  setDashboardSummary(payload.data)
                }
              }
              return null
            }).catch(() => null)
          : Promise.resolve(null)

        let rows = []
        if (isWarehouseAccount) {
          const [incoming, shipments] = await Promise.all([
            fetchAllPages('/api/gudang/so-masuk', user.token, { signal: requestController.signal, concurrency: 4 }),
            fetchAllPages('/api/gudang/pengiriman?include_cancelled=1', user.token, { signal: requestController.signal, concurrency: 4 }),
            summaryPromise,
          ])
          const byOrderId = new Map()
          shipments.forEach((shipment) => {
            const so = shipment?.sales_order || shipment?.salesOrder
            if (!so?.id) return
            byOrderId.set(so.id, { ...so, pengiriman_gudang: shipment })
          })
          incoming.forEach((so) => {
            if (!so?.id || byOrderId.has(so.id)) return
            byOrderId.set(so.id, so)
          })
          rows = Array.from(byOrderId.values()).sort((a, b) => (b.id || 0) - (a.id || 0))
        } else {
          const [loadedRows] = await Promise.all([
            fetchAllPages('/api/sales-orders', user.token, {
              signal: requestController.signal,
              concurrency: 4,
              onProgress: showInitialLoading
                ? (partialRows) => {
                  if (isCurrent && !requestController.signal.aborted && partialRows.length > 0) {
                    setSalesOrders(partialRows.map(mapBackendSalesOrder))
                    setSalesLoading(false)
                  }
                }
                : undefined,
            }),
            summaryPromise,
          ])
          rows = loadedRows
        }

        if (isCurrent && !requestController.signal.aborted) {
          const mappedOrders = rows.map(mapBackendSalesOrder)
          setSalesOrders(mappedOrders)
          const cacheData = { salesOrders: mappedOrders }
          dashboardDataCache.set(dashboardCacheKey, cacheData)
          try {
            writePersistentCache(dashboardStorageKey, cacheData)
          } catch (cacheError) {
            console.error('Gagal menyimpan cache Dashboard:', cacheError)
          }
        }
      } catch (error) {
        if (error?.name !== 'AbortError' && isCurrent) {
          setSalesSyncError(error?.message || 'Data penjualan gagal dimuat dari database.')
        }
      } finally {
        if (isCurrent && !requestController.signal.aborted) {
          setSalesLoading(false)
          setSalesSyncing(false)
        }
      }
    }

    loadSalesOrders()
    window.addEventListener('kiky-sales-orders-updated', loadSalesOrders)
    window.addEventListener('kiky-warehouse-updated', loadSalesOrders)
    return () => {
      isCurrent = false
      requestController?.abort()
      window.removeEventListener('kiky-sales-orders-updated', loadSalesOrders)
      window.removeEventListener('kiky-warehouse-updated', loadSalesOrders)
    }
  }, [activeMenu, user?.token, dashboardCacheKey, dashboardStorageKey, isWarehouseAccount])

  const handleOpenAccessModal = async () => {
    if (!user?.token || !isAdmin) return
    setShowAccessModal(true)
    setAccessLoading(true)
    setAccessError('')
    try {
      const response = await fetch('/api/admin/dashboard-access', {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${user.token}`,
        },
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok || !payload?.status || !Array.isArray(payload.data)) {
        throw new Error(payload?.message || 'Gagal memuat daftar hak akses dashboard.')
      }
      setAccessUsers(payload.data)
    } catch (error) {
      setAccessError(error.message || 'Gagal memuat daftar hak akses dashboard.')
    } finally {
      setAccessLoading(false)
    }
  }

  const handleToggleUserDashboardAccess = async (targetUser) => {
    if (!user?.token || !isAdmin || !targetUser?.id) return
    setUpdatingAccessId(targetUser.id)
    setAccessError('')
    try {
      const response = await fetch(`/api/admin/dashboard-access/${targetUser.id}`, {
        method: 'PUT',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({ can_access_dashboard: !targetUser.can_access_dashboard }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok || !payload?.status || !payload?.data) {
        throw new Error(payload?.message || 'Gagal memperbarui hak akses dashboard.')
      }
      setAccessUsers((prev) => prev.map((item) => (
        item.id === targetUser.id
          ? { ...item, can_access_dashboard: Boolean(payload.data.can_access_dashboard) }
          : item
      )))
    } catch (error) {
      setAccessError(error.message || 'Gagal memperbarui hak akses dashboard.')
    } finally {
      setUpdatingAccessId(null)
    }
  }

  // Metrik Penjualan Riil
  const metrics = useMemo(() => {
    const totalOrders = salesOrders.length
    const confirmed = salesOrders.filter(o => o.status === 'Dikonfirmasi' || o.status === 'Selesai')
    const pending = salesOrders.filter(o => o.status === 'Pending')
    const retur = salesOrders.filter(o => o.status === 'Retur')
    const totalBox = salesOrders.reduce((sum, o) => sum + (Number(o.box) || 0), 0)
    const returBox = retur.reduce((sum, o) => sum + (Number(o.box) || 0), 0)

    const rawRevenue = salesOrders.reduce((sum, o) => {
      if (user?.token) return sum + (Number(o.totalValue) || 0)
      if (typeof o.totalValue === 'number' && o.totalValue > 0) return sum + o.totalValue
      if (typeof o.total === 'string') {
        const parsed = Number(o.total.replace(/[^0-9]/g, ''))
        if (!isNaN(parsed) && parsed > 0) return sum + parsed
      }
      return sum + ((Number(o.box) || 0) * 1350000)
    }, 0)

    const effectiveRevenue = dashboardSummary?.metrics?.nilai_penjualan !== undefined && dashboardSummary.metrics.nilai_penjualan > 0
      ? Number(dashboardSummary.metrics.nilai_penjualan)
      : rawRevenue

    const revenueJuta = (effectiveRevenue / 1000000).toLocaleString('id-ID', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2
    })

    return {
      totalOrders,
      confirmedCount: confirmed.length,
      pendingCount: pending.length,
      returCount: retur.length,
      returBox,
      totalBox,
      rawRevenue: effectiveRevenue,
      revenueJuta,
    }
  }, [salesOrders, user?.token, dashboardSummary])

  // Top Sales Performance Leaderboard
  const topSalespeople = useMemo(() => {
    const map = {}
    salesOrders.forEach(o => {
      const name = o.salesperson || 'Tim Sales'
      if (!map[name]) {
        map[name] = { name, count: 0, box: 0 }
      }
      map[name].count += 1
      map[name].box += Number(o.box || 10)
    })
    return Object.values(map).sort((a, b) => b.box - a.box).slice(0, 3)
  }, [salesOrders])

  // Kategori Produk KIKY Terlaris
  const topCategories = useMemo(() => {
    const map = {
      'Buku Tulis Sekolah': { name: 'Buku Tulis KIKY (38/58 Hal)', box: 0, pct: 45 },
      'Buku Gambar & Warna': { name: 'Buku Gambar & Mewarnai A4', box: 0, pct: 25 },
      'Kertas HVS & Folio': { name: 'Kertas HVS 70gr & Folio KIKY', box: 0, pct: 18 },
      'Buku Kas & Agenda': { name: 'Buku Kas & Hardcover Folio', box: 0, pct: 12 },
    }
    salesOrders.forEach(o => {
      const desc = (o.itemDesc || '').toLowerCase()
      if (desc.includes('hvs')) map['Kertas HVS & Folio'].box += Number(o.box || 10)
      else if (desc.includes('gambar')) map['Buku Gambar & Warna'].box += Number(o.box || 10)
      else if (desc.includes('kas') || desc.includes('hardcover') || desc.includes('kotak')) map['Buku Kas & Agenda'].box += Number(o.box || 10)
      else map['Buku Tulis Sekolah'].box += Number(o.box || 10)
    })
    const totalBox = Object.values(map).reduce((sum, category) => sum + category.box, 0)
    return Object.values(map).map((category) => ({
      ...category,
      pct: totalBox ? Math.round((category.box / totalBox) * 100) : 0,
    }))
  }, [salesOrders])

  // Filter Data untuk Tabel
  const displayedOrders = useMemo(() => {
    return salesOrders.filter(ord => {
      const matchSearch =
        (ord.customer || '').toLowerCase().includes(salesSearch.toLowerCase()) ||
        (ord.id || '').toLowerCase().includes(salesSearch.toLowerCase()) ||
        (ord.salesperson || '').toLowerCase().includes(salesSearch.toLowerCase()) ||
        (ord.city || '').toLowerCase().includes(salesSearch.toLowerCase())

      if (salesFilter === 'semua') return matchSearch
      return matchSearch && (ord.status || '').toLowerCase() === salesFilter.toLowerCase()
    }).slice(0, 8)
  }, [salesOrders, salesSearch, salesFilter])

  // Aksi Eksekusi Ekspor Rekap Laporan Penjualan (Excel, CSV, PDF)
  const handleExecuteExport = () => {
    const today = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    })
    const targetOrders = exportScope === 'filter' ? displayedOrders : salesOrders
    const totalScopeBox = targetOrders.reduce((sum, o) => sum + (Number(o.box) || 0), 0)
    const totalScopeValue = targetOrders.reduce((sum, o) => sum + (Number(o.totalValue) || 0), 0)
    const dateStamp = new Date().toISOString().slice(0, 10)

    if (exportFormat === 'pdf') {
      const printWindow = window.open('', '_blank')
      if (printWindow) {
        printWindow.document.write(`
          <!DOCTYPE html>
          <html>
          <head>
            <title>Rekap Penjualan KIKY - ${today}</title>
            <style>
              body { font-family: Arial, Helvetica, sans-serif; padding: 24px 28px; color: #111827; font-size: 12px; }
              .kop { border-bottom: 2px solid #111827; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; }
              .kop h1 { font-size: 15px; margin: 0; letter-spacing: 0.2px; }
              .kop p { font-size: 11px; color: #4b5563; margin: 3px 0 0; }
              .meta { text-align: right; font-size: 11px; color: #374151; }
              table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 8px; }
              th, td { border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; }
              th { background: #f3f4f6; font-weight: 700; }
              tfoot td { background: #f9fafb; font-weight: 700; }
              .num { text-align: right; }
              .ctr { text-align: center; }
              .sign { margin-top: 28px; display: flex; justify-content: space-between; font-size: 11px; color: #4b5563; }
              @media print { body { padding: 0; } }
            </style>
          </head>
          <body>
            <div class="kop">
              <div>
                <h1>PT SOLO MURNI &mdash; CABANG BANDUNG</h1>
                <p>Rekapitulasi Penjualan Operasional</p>
              </div>
              <div class="meta">
                <div>Tanggal: ${today}</div>
                <div>Petugas: ${user.name || '-'}</div>
              </div>
            </div>

            <table>
              <thead>
                <tr>
                  <th style="width: 30px;" class="ctr">No</th>
                  <th>No. SO</th>
                  <th>Tanggal</th>
                  <th>Pelanggan</th>
                  <th>Kota</th>
                  <th>Salesperson</th>
                  <th class="num">Box</th>
                  <th class="num">Nilai Transaksi</th>
                  <th class="ctr">Status</th>
                </tr>
              </thead>
              <tbody>
                ${targetOrders.map((o, idx) => `
                  <tr>
                    <td class="ctr">${idx + 1}</td>
                    <td>${o.id}</td>
                    <td>${o.date || '-'}</td>
                    <td>${o.customer || '-'}</td>
                    <td>${o.city || '-'}</td>
                    <td>${o.salesperson || '-'}</td>
                    <td class="num">${Number(o.box || 0).toLocaleString('id-ID')}</td>
                    <td class="num">${o.total || '-'}</td>
                    <td class="ctr">${o.status || '-'}</td>
                  </tr>
                `).join('')}
              </tbody>
              <tfoot>
                <tr>
                  <td colspan="6">Total (${targetOrders.length} transaksi)</td>
                  <td class="num">${totalScopeBox.toLocaleString('id-ID')}</td>
                  <td class="num">Rp ${totalScopeValue.toLocaleString('id-ID')}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>

            <div class="sign">
              <span>Dicetak: ${new Date().toLocaleString('id-ID')}</span>
              <span>Bagian Penjualan / Operasional</span>
            </div>

            <script>
              window.onload = function() { window.print(); }
            </script>
          </body>
          </html>
        `)
        printWindow.document.close()
        setExportSuccess('Halaman cetak PDF dibuka.')
      }
    } else if (exportFormat === 'excel') {
      const exportRows = targetOrders.map((o, idx) => ({
        No: idx + 1,
        'No. Sales Order': o.id,
        Tanggal: o.date || '-',
        Pelanggan: o.customer || '-',
        Kota: o.city || '-',
        Salesperson: o.salesperson || '-',
        'Jumlah Box': Number(o.box || 0),
        'Nilai Transaksi': Number(o.totalValue || 0),
        Status: o.status || '-',
      }))
      exportToExcel(exportRows, `Rekap_Penjualan_Bandung_${dateStamp}.xlsx`, 'Rekap Penjualan')
      setExportSuccess(`File Excel (${targetOrders.length} data) selesai diunduh.`)
    } else {
      const headers = 'No,No Sales Order,Tanggal,Pelanggan,Kota,Salesperson,Box,Nilai Transaksi,Status\n'
      const rows = targetOrders
        .map(
          (o, idx) => `${idx + 1},"${o.id}","${o.date || ''}","${o.customer || ''}","${o.city || ''}","${o.salesperson || ''}",${o.box || 0},"${o.total || ''}","${o.status || ''}"`
        )
        .join('\n')

      const content = '\uFEFF' + headers + rows
      const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.setAttribute('href', url)
      link.setAttribute('download', `Rekap_Penjualan_Bandung_${dateStamp}.csv`)
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)

      setExportSuccess(`File CSV (${targetOrders.length} data) selesai diunduh.`)
    }

    setTimeout(() => {
      setShowExportModal(false)
      setExportSuccess('')
    }, 1800)
  }

  return (
    <div className="flex flex-col md:flex-row min-h-screen bg-[#f3f5f9] dark:bg-[#081524] font-sans text-slate-800 dark:text-slate-100 antialiased selection:bg-[#1b2b44] selection:text-white transition-colors duration-200">
      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] px-4 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 -ml-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            aria-label="Buka navigasi menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-bold text-sm text-[#111e33] dark:text-white">KIKY Cabang Bandung</span>
        </div>
        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 capitalize bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md">
          {activeMenu}
        </span>
      </header>

      {/* Sidebar Navigasi KIKY */}
      <Sidebar
        activeMenu={activeMenu}
        onSelectMenu={(menuId) => setActiveMenu(menuId)}
        onLogout={requestLogout}
        user={user}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Konten Area Utama */}
      <main className={`flex-1 min-w-0 overflow-y-auto ${activeMenu === 'penjualan' || activeMenu === 'barang' || activeMenu === 'gudang' || activeMenu === 'pengaturan' ? 'p-0' : 'p-4 sm:p-6 lg:p-8'}`}>
        {/* =========================================================================
            TAMPILAN DASHBOARD UTAMA OPERASIONAL KIKY (BERSIH, PROFESIONAL & HUMANIS)
           ========================================================================= */}
        {activeMenu === 'dashboard' ? (
          <div className="space-y-5 max-w-7xl mx-auto">
            {/* Header Dashboard */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                  Dashboard Operasional
                </h1>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  PT Solo Murni Cabang Bandung · {new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {user?.token && isAdmin && (
                  <button
                    type="button"
                    onClick={handleOpenAccessModal}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1e33] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Users className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    <span>Akses Dashboard</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowExportModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1e33] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Ekspor Rekap</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMenu('penjualan')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b2b44] dark:bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#243856] dark:hover:bg-sky-500 transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Buat Sales Order</span>
                </button>
              </div>
            </div>

            {user?.token && (
              <p
                role={salesSyncError ? 'alert' : 'status'}
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${salesSyncError ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300' : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-[#0c1e33] dark:text-slate-300'}`}
              >
                {salesSyncError || (salesLoading
                  ? 'Memuat data penjualan dari database…'
                  : `Data tersinkron dari database (${salesOrders.length} Sales Order${dashboardAccessDenied ? ' · ringkasan server dibatasi admin' : ''}${salesSyncing ? ' · menyegarkan…' : ''}).`)}
              </p>
            )}

            {/* 4 Kartu Ringkasan */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Nilai Penjualan</p>
                <p className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                  Rp {metrics.revenueJuta} <span className="text-xs font-normal text-slate-400">jt</span>
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Total nilai {metrics.totalOrders} transaksi
                </p>
              </div>

              <div
                onClick={() => setActiveMenu('penjualan')}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Sales Order</p>
                <p className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                  {metrics.totalOrders} <span className="text-xs font-normal text-slate-400">order</span>
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {metrics.confirmedCount} selesai/proses · {metrics.pendingCount} pending
                </p>
              </div>

              <div
                onClick={() => setActiveMenu('penjualan')}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Volume Terkirim</p>
                <p className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                  {metrics.totalBox.toLocaleString('id-ID')} <span className="text-xs font-normal text-slate-400">box</span>
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Total box/karton pesanan
                </p>
              </div>

              <div
                onClick={() => setActiveMenu('penjualan')}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Retur</p>
                <p className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                  {metrics.returCount} <span className="text-xs font-normal text-slate-400">nota</span>
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {metrics.returBox > 0 ? `${metrics.returBox} box diretur` : 'Tidak ada retur'}
                </p>
              </div>
            </div>

            {/* Layout Operasional 2 Kolom (8 : 4 Grid) */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Kolom Kiri: Tabel Transaksi Sales Order Terkini (8 cols) */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] lg:col-span-8 flex flex-col justify-between overflow-hidden">
                <div>
                  <div className="p-4 sm:px-5 border-b border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                          Sales Order Terbaru
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Daftar transaksi cabang Bandung
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setActiveMenu('penjualan')}
                        className="text-xs font-semibold text-[#1b2b44] dark:text-sky-400 hover:underline cursor-pointer text-left"
                      >
                        Lihat semua
                      </button>
                    </div>

                    {/* Filter Tab & Kolom Pencarian */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
                      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#081524] rounded-lg text-xs border border-slate-200/50 dark:border-slate-800">
                        {['semua', 'dikonfirmasi', 'pending', 'retur'].map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setSalesFilter(f)}
                            className={`px-3 py-1 rounded-md font-semibold capitalize transition-all cursor-pointer ${salesFilter === f
                              ? 'bg-white dark:bg-[#0c1e33] text-slate-900 dark:text-white shadow-2xs'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                              }`}
                          >
                            {f === 'semua' ? `Semua (${salesOrders.length})` : f}
                          </button>
                        ))}
                      </div>

                      <div className="relative min-w-[200px]">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          placeholder="Cari No SO, toko, sales..."
                          value={salesSearch}
                          onChange={(e) => setSalesSearch(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#081524] py-1.5 pr-3 pl-8 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#081524] focus:border-[#1b2b44] dark:focus:border-sky-400 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Tabel Data Penjualan */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
                      <thead className="bg-slate-50 dark:bg-[#081524]/60 border-b border-slate-100 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-3 px-4">No. Sales Order</th>
                          <th className="py-3 px-3">Tanggal</th>
                          <th className="py-3 px-4">Pelanggan &amp; Wilayah</th>
                          <th className="py-3 px-3">Salesperson</th>
                          <th className="py-3 px-3 text-center">Dus</th>
                          <th className="py-3 px-4">Nilai Transaksi</th>
                          <th className="py-3 px-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {displayedOrders.length > 0 ? (
                          displayedOrders.map((ord) => {
                            const isConfirmed = ord.status === 'Dikonfirmasi'
                            const isRetur = ord.status === 'Retur'

                            return (
                              <tr
                                key={ord.id}
                                onClick={() => setActiveMenu('penjualan')}
                                className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                              >
                                <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-white">
                                  {ord.id}
                                </td>
                                <td className="py-3 px-3 text-slate-500 dark:text-slate-400">
                                  {ord.date}
                                </td>
                                <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                                  <div>{ord.customer}</div>
                                  <span className="text-[10px] font-normal text-slate-400 dark:text-slate-500">{ord.city || 'Bandung'}</span>
                                </td>
                                <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                                  {ord.salesperson}
                                </td>
                                <td className="py-3 px-3 text-center font-bold text-slate-900 dark:text-white">
                                  {ord.box}
                                </td>
                                <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                                  {ord.total}
                                </td>
                                <td className="py-3 px-3 text-center">
                                  <span
                                    className={`inline-block px-2.5 py-0.5 rounded text-[11px] font-semibold border ${isConfirmed
                                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                                      : isRetur
                                        ? 'bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-400 border-purple-200 dark:border-purple-800'
                                        : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-400 border-amber-200 dark:border-amber-800'
                                      }`}
                                  >
                                    {ord.status}
                                  </span>
                                </td>
                              </tr>
                            )
                          })
                        ) : (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
                              Tidak ada data pesanan yang sesuai dengan pencarian.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                  <span>Menampilkan {displayedOrders.length} dari {salesOrders.length} pesanan</span>
                </div>
              </div>

              {/* Kolom Kanan: Kategori & Salesperson (4 cols) */}
              <div className="space-y-5 lg:col-span-4">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4 sm:p-5">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 mb-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Kategori Produk</h3>
                    <span className="text-[11px] text-slate-400">Ringkasan</span>
                  </div>

                  <div className="space-y-3 text-xs">
                    {topCategories.map((cat, i) => (
                      <div key={i}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-medium text-slate-700 dark:text-slate-300">{cat.name}</span>
                          <span className="font-semibold text-slate-900 dark:text-white">{cat.box} box</span>
                        </div>
                        <div className="h-1.5 w-full rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-[#1b2b44] dark:bg-sky-500"
                            style={{ width: `${cat.pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1e33] p-4 sm:p-5">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 mb-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Salesperson</h3>
                    <span className="text-[11px] text-slate-400">Jumlah Order</span>
                  </div>

                  {topSalespeople.length > 0 ? (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {topSalespeople.map((sp, idx) => (
                        <div key={idx} className="py-2 flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-800 dark:text-slate-200">{sp.name}</span>
                          <span className="text-slate-500 dark:text-slate-400">{sp.box} box · {sp.count} SO</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 py-2">Belum ada transaksi.</p>
                  )}
                </div>
              </div>
            </div>

            {/* Footer Sistem */}
            <footer className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 dark:text-slate-400 gap-2">
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center rounded-full border border-slate-900 dark:border-slate-400 px-2 py-0.5">
                  <span className="text-[9px] font-black tracking-widest text-slate-900 dark:text-slate-200">KIKY</span>
                </div>
                <span className="font-medium text-slate-600 dark:text-slate-400">Sistem Operasional Cabang Bandung</span>
              </div>
              <div>PT Solo Murni &bull; Hak Cipta Dilindungi</div>
            </footer>
          </div>
        ) : (activeMenu === 'barang' || activeMenu === 'gudang') ? (
          <Pergudangan user={user} onBack={() => setActiveMenu('dashboard')} />
        ) : activeMenu === 'penjualan' ? (
          <Penjualan user={user} onBack={() => setActiveMenu('dashboard')} />
        ) : activeMenu === 'reminder' ? (
          <Reminder
            user={user}
            salesOrders={salesOrders}
            loading={salesLoading}
            syncing={salesSyncing}
            syncError={salesSyncError}
            onOpenSales={!isWarehouseAccount ? () => setActiveMenu('penjualan') : undefined}
            onOpenWarehouse={() => setActiveMenu('gudang')}
          />
        ) : activeMenu === 'rekap insentif' ? (
          <Insentif
            user={user}
            salesOrders={salesOrders}
            loading={salesLoading}
            syncing={salesSyncing}
            syncError={salesSyncError}
            onOpenSales={() => setActiveMenu('penjualan')}
          />
        ) : activeMenu === 'profile' ? (
          <ProfilePengguna user={user} onUserUpdate={onUserUpdate} />
        ) : (
          <Pengaturan user={user} onLogout={requestLogout} />
        )}
      </main>

      {showLogoutConfirm && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setShowLogoutConfirm(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-dialog-title"
            aria-describedby="logout-dialog-desc"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1e33] shadow-xl animate-fadeIn motion-reduce:animate-none"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#081524] px-5 py-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-[54px] shrink-0 items-center justify-center rounded-lg bg-[#0f2b48] dark:bg-black border border-slate-900/15 dark:border-slate-700/70 px-1.5 overflow-hidden shadow-xs">
                  <img
                    src={logoHitamKiky}
                    alt="Logo PT Solo Murni KIKY"
                    width={54}
                    height={36}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-bold tracking-tight text-[#0f2b48] dark:text-sky-300 leading-tight">
                    PT SOLO MURNI
                  </p>
                  <p className="mt-0.5 truncate text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Cabang Bandung
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                aria-label="Tutup konfirmasi keluar"
                className="flex h-11 w-11 -mr-2 shrink-0 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f2b48] dark:focus-visible:outline-sky-400"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-3.5">
              <div>
                <h3 id="logout-dialog-title" className="text-base font-bold text-slate-900 dark:text-white">
                  Keluar dari Sistem?
                </h3>
                <p id="logout-dialog-desc" className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Sesi aktif untuk akun di bawah akan ditutup. Anda perlu masuk kembali untuk mengakses data operasional.
                </p>
              </div>

              <div className="flex items-center gap-3 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-slate-50/80 dark:bg-[#081524]/70 px-3.5 py-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0f2b48] dark:bg-sky-700 text-xs font-bold text-white">
                  {(user?.name || 'U')
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((part) => part[0])
                    .join('')
                    .toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                    {user?.name || 'Pengguna'}
                  </p>
                  <p className="truncate text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {user?.role || user?.department || 'Operasional Cabang Bandung'}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#081524]/50 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1e33] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200/70 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f2b48] dark:focus-visible:outline-sky-400"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmLogout}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-rose-700 hover:bg-rose-800 active:bg-rose-900 px-4 py-2 text-xs font-semibold text-white transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 dark:focus-visible:outline-rose-400"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Keluar Akun</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Dialog: Ekspor Rekap Laporan Penjualan */}
      {showExportModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setShowExportModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1e33] shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-white text-sm">Ekspor Rekap Penjualan</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Cabang Bandung</p>
              </div>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Format</label>
                <select
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value)}
                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-[#1b2b44] dark:focus:border-sky-500 cursor-pointer"
                >
                  <option value="excel">Excel (.xlsx)</option>
                  <option value="csv">CSV (.csv)</option>
                  <option value="pdf">PDF (Cetak)</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Data</label>
                <select
                  value={exportScope}
                  onChange={(e) => setExportScope(e.target.value)}
                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081524] px-3 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-[#1b2b44] dark:focus:border-sky-500 cursor-pointer"
                >
                  <option value="semua">Semua transaksi ({salesOrders.length} data)</option>
                  <option value="filter">Sesuai filter tabel ({displayedOrders.length} data)</option>
                </select>
              </div>

              {exportSuccess && (
                <div className="rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                  {exportSuccess}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#081524] border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleExecuteExport}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1b2b44] hover:bg-[#243856] dark:bg-sky-600 dark:hover:bg-sky-500 rounded-md cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exportFormat === 'pdf' ? 'Buka Cetak' : 'Unduh'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Dialog: Kelola Akses Dashboard (Admin) */}
      {showAccessModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => setShowAccessModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1e33] shadow-2xl overflow-hidden"
          >
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Kelola Akses Dashboard</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Atur akun Penjualan dan Gudang yang diizinkan mengakses endpoint ringkasan Dashboard.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAccessModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 max-h-[60vh] overflow-y-auto space-y-2.5 text-xs">
              {accessError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-rose-700 font-medium">
                  {accessError}
                </div>
              )}
              {accessLoading ? (
                <p className="py-6 text-center text-slate-400">Memuat daftar pengguna...</p>
              ) : accessUsers.length > 0 ? (
                accessUsers.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{item.nama_lengkap}</p>
                      <p className="text-[11px] text-slate-400">
                        @{item.username} · Divisi {item.divisi}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={updatingAccessId === item.id}
                      onClick={() => handleToggleUserDashboardAccess(item)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer disabled:opacity-60 ${item.can_access_dashboard
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                        : 'bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200'
                        }`}
                    >
                      {updatingAccessId === item.id
                        ? 'Menyimpan...'
                        : item.can_access_dashboard
                          ? 'Diizinkan'
                          : 'Dinonaktifkan'}
                    </button>
                  </div>
                ))
              ) : (
                <p className="py-6 text-center text-slate-400">Belum ada pengguna Penjualan atau Gudang.</p>
              )}
            </div>
            <div className="p-4 bg-slate-50 dark:bg-[#081524] border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setShowAccessModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
