import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Bell,
  ChevronDown,
  Clock,
  Heart,
  HelpCircle,
  Lock,
  LogOut,
  Menu,
  Package,
  Search,
  ShoppingCart,
  Tag,
  User,
  X,
} from 'lucide-react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import BrandLogo from './BrandLogo'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { useWishlist } from '../context/WishlistContext'
import { useDebounce } from '../hooks/useDebounce'
import { customerPortalService } from '../services/customerPortalService'
import { productService } from '../services/productService'
import { formatINR, resolveImageUrl } from '../utils/formatters'

const RECENT_SEARCH_KEY = 'freshveg_recent_searches'

function readRecentSearches() {
  try {
    const raw = localStorage.getItem(RECENT_SEARCH_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export default function Navbar() {
  const { user, isAuthenticated, isAdmin, logout } = useAuth()
  const { cartCount } = useCart()
  const { wishlistCount } = useWishlist()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()

  const [searchTerm, setSearchTerm] = useState('')
  const debouncedSearch = useDebounce(searchTerm, 220)
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [suggestions, setSuggestions] = useState([])
  const [recentSearches, setRecentSearches] = useState(readRecentSearches)

  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [notifOpen, setNotifOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const searchWrapRef = useRef(null)
  const navRightRef = useRef(null)

  const NAV_ITEMS = [
    { to: '/', label: 'Home', end: true },
    { to: '/shop', label: 'Shop' },
    { to: '/categories', label: 'Categories' },
    { to: '/offers', label: 'Offers' },
    ...(isAuthenticated && !isAdmin ? [{ to: '/orders', label: 'My Orders' }] : []),
    { to: '/contact', label: 'Contact Us' },
  ]

  const fetchNotifications = useCallback(async () => {
    if (!isAuthenticated || isAdmin) {
      setNotifications([])
      setUnreadCount(0)
      return
    }
    try {
      const data = await customerPortalService.getNotifications()
      setNotifications(data.notifications || [])
      setUnreadCount(Number(data.unread_count || 0))
    } catch {
      // ignore quietly
    }
  }, [isAuthenticated, isAdmin])

  useEffect(() => {
    fetchNotifications()
  }, [fetchNotifications, location.pathname])

  useEffect(() => {
    const q = debouncedSearch.trim()
    if (!suggestOpen || q.length < 2) {
      setSuggestions([])
      return
    }
    let active = true
    productService
      .list({ search: q, page_size: 6 })
      .then((res) => {
        if (active) setSuggestions(res.products || [])
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [debouncedSearch, suggestOpen])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setSuggestOpen(false)
        setNotifOpen(false)
        setProfileOpen(false)
        setMobileMenuOpen(false)
      }
    }
    function handleClickOutside(e) {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setSuggestOpen(false)
      }
      if (navRightRef.current && !navRightRef.current.contains(e.target)) {
        setNotifOpen(false)
        setProfileOpen(false)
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

  function saveRecentSearch(q) {
    const clean = q.trim()
    if (!clean) return
    const next = [clean, ...recentSearches.filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, 5)
    setRecentSearches(next)
    localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next))
  }

  function handleSearchSubmit(e) {
    e.preventDefault()
    const q = searchTerm.trim()
    setSuggestOpen(false)
    setMobileMenuOpen(false)
    if (q) {
      saveRecentSearch(q)
      navigate(`/shop?search=${encodeURIComponent(q)}`)
    } else {
      navigate('/shop')
    }
  }

  function handleSuggestionPick(product) {
    saveRecentSearch(product.name)
    setSuggestOpen(false)
    setSearchTerm('')
    navigate(`/product/${product.id}`)
  }

  function handleRecentPick(term) {
    setSearchTerm(term)
    setSuggestOpen(false)
    navigate(`/shop?search=${encodeURIComponent(term)}`)
  }

  function clearRecentSearches() {
    setRecentSearches([])
    localStorage.removeItem(RECENT_SEARCH_KEY)
  }

  async function handleMarkAllRead() {
    try {
      await customerPortalService.markAllNotificationsRead()
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
      setUnreadCount(0)
    } catch {
      // ignore
    }
  }

  function handleLogout() {
    logout()
    setProfileOpen(false)
    setMobileMenuOpen(false)
    showToast('You have been logged out.', 'info')
    navigate('/')
  }

  const userInitial = (user?.full_name?.[0] || user?.username?.[0] || 'U').toUpperCase()
  const firstName = user?.full_name?.split(' ')[0] || user?.username || 'Account'

  return (
    <header className="navbar-wrap">
      {/* Top Row: Logo, Live Search Bar, Notifications, Wishlist, Cart & Account */}
      <div className="container cust-navbar-main">
        <BrandLogo to="/" onClick={() => setMobileMenuOpen(false)} />

        {/* Center Live Search Bar */}
        <div className="cust-nav-search-wrap" ref={searchWrapRef}>
          <form className="cust-nav-search-form" onSubmit={handleSearchSubmit}>
            <Search size={17} color="#16834a" />
            <input
              type="search"
              placeholder="Search fresh vegetables, fruits, categories..."
              value={searchTerm}
              onFocus={() => setSuggestOpen(true)}
              onChange={(e) => {
                setSearchTerm(e.target.value)
                setSuggestOpen(true)
              }}
              aria-label="Search fresh produce"
            />
            {searchTerm && (
              <button
                type="button"
                className="nav-clear-btn"
                onClick={() => setSearchTerm('')}
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
            <button type="submit" className="btn btn-primary btn-sm nav-pill-btn">
              Search
            </button>
          </form>

          {suggestOpen && (suggestions.length > 0 || recentSearches.length > 0) && (
            <div className="cust-search-suggestions" role="listbox" aria-label="Search suggestions">
              {suggestions.length > 0 && (
                <div>
                  <div className="cust-search-sec-title">
                    <span>Matching Produce</span>
                  </div>
                  {suggestions.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="cust-suggest-row"
                      onClick={() => handleSuggestionPick(p)}
                    >
                      <img src={resolveImageUrl(p.image)} alt={p.name} />
                      <div style={{ flex: 1 }}>
                        <strong style={{ display: 'block', fontSize: 13.5 }}>{p.name}</strong>
                        <small style={{ color: 'var(--fv-text-muted)', fontSize: 12 }}>
                          {p.category_name}
                        </small>
                      </div>
                      <strong style={{ color: 'var(--fv-primary)', fontSize: 13 }}>
                        {formatINR(p.price)}
                      </strong>
                    </button>
                  ))}
                </div>
              )}

              {recentSearches.length > 0 && (
                <div style={{ marginTop: suggestions.length > 0 ? 8 : 0 }}>
                  <div className="cust-search-sec-title">
                    <span>Recent Searches</span>
                    <button
                      type="button"
                      className="nav-clear-btn"
                      style={{ fontSize: 11, color: 'var(--fv-primary)' }}
                      onClick={clearRecentSearches}
                    >
                      Clear
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '0 4px' }}>
                    {recentSearches.map((term) => (
                      <button
                        key={term}
                        type="button"
                        className="badge badge-green"
                        style={{ cursor: 'pointer', border: 'none', padding: '5px 10px' }}
                        onClick={() => handleRecentPick(term)}
                      >
                        <Clock size={11} /> {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Actions */}
        <div className="nav-actions" ref={navRightRef}>
          {isAuthenticated && !isAdmin && (
            <div className="nav-popover-wrap">
              <button
                type="button"
                className={`nav-icon-btn ${notifOpen ? 'active' : ''}`}
                onClick={() => {
                  setNotifOpen((v) => !v)
                  setProfileOpen(false)
                }}
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell size={18} />
                {unreadCount > 0 && <span className="nav-icon-badge">{unreadCount}</span>}
              </button>

              {notifOpen && (
                <div className="nav-popover wishlist-popover" role="region" aria-label="Customer notifications">
                  <div className="nav-popover-header">
                    <strong>Notifications ({unreadCount})</strong>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        className="nav-clear-btn"
                        style={{ color: 'var(--fv-primary)', fontSize: 12, fontWeight: 600 }}
                        onClick={handleMarkAllRead}
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <div className="wishlist-empty">
                      <Bell size={24} color="#16834a" />
                      <p>No notifications yet.</p>
                    </div>
                  ) : (
                    <div className="wishlist-list" style={{ maxHeight: 240, overflowY: 'auto' }}>
                      {notifications.slice(0, 5).map((n) => (
                        <Link
                          key={n.id}
                          to={n.link || '/notifications'}
                          className="wishlist-row"
                          style={{
                            flexDirection: 'column',
                            alignItems: 'flex-start',
                            gap: 2,
                            background: n.is_read ? undefined : 'var(--fv-light-green)',
                            padding: 8,
                            borderRadius: 8,
                          }}
                          onClick={() => setNotifOpen(false)}
                        >
                          <strong style={{ fontSize: 13 }}>{n.title}</strong>
                          <small style={{ color: 'var(--fv-text-muted)', fontSize: 11.5 }}>
                            {n.message}
                          </small>
                        </Link>
                      ))}
                    </div>
                  )}
                  <div style={{ marginTop: 10, textAlign: 'center', borderTop: '1px solid var(--fv-border)', paddingTop: 8 }}>
                    <Link
                      to="/notifications"
                      style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--fv-primary)' }}
                      onClick={() => setNotifOpen(false)}
                    >
                      View All Notifications
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Wishlist Link with Live Count */}
          <Link
            to="/wishlist"
            className={`nav-icon-btn ${location.pathname === '/wishlist' ? 'active' : ''}`}
            aria-label="My Wishlist"
            title="Wishlist"
          >
            <Heart size={18} />
            {wishlistCount > 0 && <span className="nav-icon-badge">{wishlistCount}</span>}
          </Link>

          {/* Shopping Cart with Live Count */}
          <Link
            to="/cart"
            className={`nav-cart-btn ${location.pathname === '/cart' ? 'active' : ''}`}
            aria-label={`Shopping cart with ${cartCount} items`}
            title="Shopping Cart"
          >
            <ShoppingCart size={18} />
            <span className="cart-count">{cartCount}</span>
          </Link>

          {/* Desktop Auth / Account Dropdown */}
          <div className="nav-auth-desktop">
            {isAuthenticated ? (
              <div className="nav-popover-wrap">
                <button
                  type="button"
                  className="user-menu-btn"
                  onClick={() => {
                    setProfileOpen((v) => !v)
                    setNotifOpen(false)
                  }}
                  aria-expanded={profileOpen}
                >
                  <span className="user-avatar-dot">{userInitial}</span>
                  <span className="user-first-name">{firstName}</span>
                  <ChevronDown size={14} />
                </button>

                {profileOpen && (
                  <div className="user-dropdown">
                    <div className="user-dropdown-header">
                      <strong>{user?.full_name}</strong>
                      <small>{user?.email}</small>
                    </div>

                    {isAdmin ? (
                      <Link
                        to="/admin"
                        className="dropdown-item"
                        onClick={() => setProfileOpen(false)}
                      >
                        <User size={15} />
                        Open Admin Portal
                      </Link>
                    ) : (
                      <>
                        <Link
                          to="/dashboard"
                          className="dropdown-item"
                          onClick={() => setProfileOpen(false)}
                        >
                          <User size={15} />
                          My Account
                        </Link>
                        <Link
                          to="/orders"
                          className="dropdown-item"
                          onClick={() => setProfileOpen(false)}
                        >
                          <Package size={15} />
                          My Orders
                        </Link>
                        <Link
                          to="/wishlist"
                          className="dropdown-item"
                          onClick={() => setProfileOpen(false)}
                        >
                          <Heart size={15} />
                          Wishlist ({wishlistCount})
                        </Link>
                        <Link
                          to="/notifications"
                          className="dropdown-item"
                          onClick={() => setProfileOpen(false)}
                        >
                          <Bell size={15} />
                          Notifications
                        </Link>
                        <Link
                          to="/support"
                          className="dropdown-item"
                          onClick={() => setProfileOpen(false)}
                        >
                          <HelpCircle size={15} />
                          Customer Support
                        </Link>
                        <Link
                          to="/reset-password"
                          className="dropdown-item"
                          onClick={() => setProfileOpen(false)}
                        >
                          <Lock size={15} />
                          Change Password
                        </Link>
                      </>
                    )}

                    <button type="button" className="dropdown-item danger" onClick={handleLogout}>
                      <LogOut size={15} />
                      Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="nav-auth-pills">
                <Link to="/login" className="btn btn-outline btn-sm nav-pill-btn">
                  Login
                </Link>
                <Link to="/register" className="btn btn-primary btn-sm nav-pill-btn">
                  Register
                </Link>
              </div>
            )}
          </div>

          <button
            type="button"
            className="mobile-menu-btn"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* Horizontal Customer Navigation Row */}
      <div className="cust-navbar-sub">
        <div className="container">
          <nav className="cust-subnav-links" aria-label="Primary customer navigation">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </div>

      {/* Mobile Side Drawer */}
      {mobileMenuOpen && (
        <div
          className="mobile-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`mobile-side-menu ${mobileMenuOpen ? 'open' : ''}`}
        aria-label="Mobile navigation drawer"
      >
        <div className="mobile-side-header">
          <BrandLogo to="/" size={34} onClick={() => setMobileMenuOpen(false)} />
          <button
            type="button"
            className="nav-icon-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={19} />
          </button>
        </div>

        <form className="mobile-side-search" onSubmit={handleSearchSubmit}>
          <Search size={16} color="#6b7280" />
          <input
            type="search"
            placeholder="Search fresh produce..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-sm nav-pill-btn">
            Go
          </button>
        </form>

        <nav className="mobile-side-links">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `mobile-side-link ${isActive ? 'active' : ''}`}
              onClick={() => setMobileMenuOpen(false)}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="mobile-side-divider" />

        {isAuthenticated ? (
          <div className="mobile-side-account">
            <div className="mobile-user-card">
              <span className="user-avatar-dot">{userInitial}</span>
              <div>
                <strong>{user?.full_name}</strong>
                <small>{user?.email}</small>
              </div>
            </div>

            {!isAdmin && (
              <>
                <NavLink
                  to="/dashboard"
                  className={({ isActive }) => `mobile-side-link ${isActive ? 'active' : ''}`}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <User size={16} /> My Account
                </NavLink>
                <NavLink
                  to="/orders"
                  className={({ isActive }) => `mobile-side-link ${isActive ? 'active' : ''}`}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Package size={16} /> My Orders
                </NavLink>
                <NavLink
                  to="/wishlist"
                  className={({ isActive }) => `mobile-side-link ${isActive ? 'active' : ''}`}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Heart size={16} /> Wishlist ({wishlistCount})
                </NavLink>
                <NavLink
                  to="/notifications"
                  className={({ isActive }) => `mobile-side-link ${isActive ? 'active' : ''}`}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Bell size={16} /> Notifications ({unreadCount})
                </NavLink>
                <NavLink
                  to="/support"
                  className={({ isActive }) => `mobile-side-link ${isActive ? 'active' : ''}`}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <HelpCircle size={16} /> Customer Support
                </NavLink>
                <NavLink
                  to="/offers"
                  className={({ isActive }) => `mobile-side-link ${isActive ? 'active' : ''}`}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Tag size={16} /> Offers
                </NavLink>
                <NavLink
                  to="/reset-password"
                  className={({ isActive }) => `mobile-side-link ${isActive ? 'active' : ''}`}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Lock size={16} /> Change Password
                </NavLink>
              </>
            )}

            <button
              type="button"
              className="btn btn-outline btn-sm nav-pill-btn"
              style={{ marginTop: 8, width: '100%' }}
              onClick={handleLogout}
            >
              <LogOut size={15} /> Logout
            </button>
          </div>
        ) : (
          <div className="mobile-side-auth">
            <Link
              to="/login"
              className="btn btn-outline nav-pill-btn"
              onClick={() => setMobileMenuOpen(false)}
            >
              Login
            </Link>
            <Link
              to="/register"
              className="btn btn-primary nav-pill-btn"
              onClick={() => setMobileMenuOpen(false)}
            >
              Register
            </Link>
          </div>
        )}
      </aside>
    </header>
  )
}
