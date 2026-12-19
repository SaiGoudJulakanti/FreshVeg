import { useEffect, useRef, useState } from 'react'
import { Lock, LogOut, Menu, Search, Truck, X } from 'lucide-react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { FreshVegEmblem } from '../BrandLogo'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import AdminNavigation, { ADMIN_ROUTES } from './AdminNavigation'
import AdminNotificationMenu from './AdminNotificationMenu'
import AdminProfileMenu from './AdminProfileMenu'

export default function AdminHeader() {
  const { user, logout } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [searchOpen, setSearchOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [searchTarget, setSearchTarget] = useState('/admin/products')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const searchWrapRef = useRef(null)
  const searchInputRef = useRef(null)

  useEffect(() => {
    if (searchOpen && searchInputRef.current) {
      searchInputRef.current.focus()
    }
  }, [searchOpen])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setSearchOpen(false)
        setMobileMenuOpen(false)
      }
    }
    function handleClickOutside(e) {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setSearchOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  useEffect(() => {
    document.body.style.overflow = mobileMenuOpen ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [mobileMenuOpen])

  function handleSearchSubmit(e) {
    e.preventDefault()
    const q = searchTerm.trim()
    setSearchOpen(false)
    navigate(q ? `${searchTarget}?search=${encodeURIComponent(q)}` : searchTarget)
  }

  function handleMobileLogout() {
    setMobileMenuOpen(false)
    logout()
    showToast('Signed out from Admin Portal.', 'info')
    navigate('/login')
  }

  const adminName = user?.full_name || user?.username || 'Admin'
  const adminRole = user?.role === 'ADMIN' ? 'Administrator' : 'Staff'
  const avatarInitial = (adminName[0] || 'A').toUpperCase()

  return (
    <header className="adm-header">
      {/* TOP ROW: Brand (Left) & Admin Actions (Right) */}
      <div className="adm-topbar-wrap">
        <div className="adm-topbar">
          <Link to="/admin" className="adm-brand" title="FreshVeg Admin Dashboard">
            <FreshVegEmblem size={36} />
            <div className="adm-brand-copy">
              <span className="adm-brand-title">
                Fresh<span>Veg</span> Admin
              </span>
              <span className="adm-brand-sub">Management Dashboard</span>
            </div>
          </Link>

          <div className="adm-actions">
            {/* Global Search Button & Expandable Quick Search */}
            <div className="adm-popover-wrap" ref={searchWrapRef}>
              <button
                type="button"
                className={`adm-icon-btn ${searchOpen ? 'active' : ''}`}
                onClick={() => setSearchOpen((v) => !v)}
                aria-label="Global admin search"
                aria-expanded={searchOpen}
                title="Global search"
              >
                {searchOpen ? <X size={18} /> : <Search size={18} />}
              </button>

              {searchOpen && (
                <div className="adm-dropdown-panel adm-search-panel" role="search">
                  <form onSubmit={handleSearchSubmit}>
                    <div className="adm-search-targets">
                      {[
                        { path: '/admin/products', label: 'Products' },
                        { path: '/admin/orders', label: 'Orders' },
                        { path: '/admin/customers', label: 'Customers' },
                      ].map((t) => (
                        <button
                          key={t.path}
                          type="button"
                          className={`adm-search-chip ${searchTarget === t.path ? 'active' : ''}`}
                          onClick={() => setSearchTarget(t.path)}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    <div className="adm-search-input-row">
                      <input
                        ref={searchInputRef}
                        type="search"
                        className="form-input"
                        placeholder="Search products, orders, customers..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                      />
                      <button type="submit" className="btn btn-primary btn-sm">
                        Go
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>

            <AdminNotificationMenu />
            <AdminProfileMenu />

            <button
              type="button"
              className="adm-icon-btn adm-hamburger"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Open admin navigation drawer"
              aria-expanded={mobileMenuOpen}
              title="Menu"
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </div>

      {/* SECOND ROW: Dedicated Full-Width Main Navigation */}
      <AdminNavigation />

      {/* Mobile Slide-Out Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="mobile-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`mobile-side-menu ${mobileMenuOpen ? 'open' : ''}`}
        aria-label="Mobile admin navigation drawer"
      >
        <div className="mobile-side-header">
          <Link to="/admin" className="adm-brand" onClick={() => setMobileMenuOpen(false)}>
            <FreshVegEmblem size={34} />
            <div className="adm-brand-copy">
              <span className="adm-brand-title" style={{ fontSize: 16 }}>
                Fresh<span>Veg</span> Admin
              </span>
              <span className="adm-brand-sub">Management Dashboard</span>
            </div>
          </Link>
          <button
            type="button"
            className="adm-icon-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close admin menu"
          >
            <X size={19} />
          </button>
        </div>

        <div className="mobile-user-card" style={{ marginBottom: 6 }}>
          <span className="adm-avatar">{avatarInitial}</span>
          <div>
            <strong>{adminName}</strong>
            <small>{adminRole}</small>
          </div>
        </div>

        <nav className="mobile-side-links">
          {ADMIN_ROUTES.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `mobile-side-link ${isActive ? 'active' : ''}`}
                onClick={() => setMobileMenuOpen(false)}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
          <NavLink
            to="/admin/deliveries"
            className={({ isActive }) => `mobile-side-link ${isActive ? 'active' : ''}`}
            onClick={() => setMobileMenuOpen(false)}
          >
            <Truck size={16} />
            <span>Delivery Dispatch</span>
          </NavLink>
        </nav>

        <div className="mobile-side-divider" />

        <div className="mobile-side-account">
          <NavLink
            to="/admin/reset-password"
            className={({ isActive }) => `mobile-side-link ${isActive ? 'active' : ''}`}
            onClick={() => setMobileMenuOpen(false)}
          >
            <Lock size={16} />
            <span>Change Password</span>
          </NavLink>

          <button
            type="button"
            className="btn btn-outline btn-sm nav-pill-btn"
            style={{ width: '100%', marginTop: 6 }}
            onClick={handleMobileLogout}
          >
            <LogOut size={15} /> Logout
          </button>
        </div>
      </aside>
    </header>
  )
}
