import { useEffect, useRef, useState } from 'react'
import {
  BarChart3,
  Boxes,
  ChevronDown,
  FolderTree,
  LayoutDashboard,
  MessageSquare,
  MoreHorizontal,
  PackageCheck,
  Settings,
  ShoppingBasket,
  Tag,
  Truck,
  Users,
} from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'

export const ADMIN_ROUTES = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true, group: 'core' },
  { to: '/admin/products', label: 'Products', icon: ShoppingBasket, group: 'core' },
  { to: '/admin/categories', label: 'Categories', icon: FolderTree, group: 'tablet_more' },
  { to: '/admin/inventory', label: 'Inventory', icon: Boxes, group: 'core' },
  { to: '/admin/orders', label: 'Orders', icon: PackageCheck, group: 'core' },
  { to: '/admin/customers', label: 'Customers', icon: Users, group: 'core' },
  { to: '/admin/coupons', label: 'Offers & Coupons', icon: Tag, group: 'overflow' },
  { to: '/admin/reviews', label: 'Reviews', icon: MessageSquare, group: 'overflow' },
  { to: '/admin/reports', label: 'Analytics', icon: BarChart3, group: 'overflow' },
  { to: '/admin/settings', label: 'Settings', icon: Settings, group: 'core' },
]

export default function AdminNavigation() {
  const location = useLocation()
  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef(null)

  useEffect(() => {
    setMoreOpen(false)
  }, [location.pathname])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') setMoreOpen(false)
    }
    function handleClickOutside(e) {
      if (moreRef.current && !moreRef.current.contains(e.target)) {
        setMoreOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  const isOverflowActive =
    ADMIN_ROUTES.some(
      (r) =>
        (r.group === 'overflow' || r.group === 'tablet_more') &&
        location.pathname.startsWith(r.to)
    ) || location.pathname.startsWith('/admin/deliveries')

  return (
    <div className="adm-navrow-wrap">
      <nav className="adm-navrow" aria-label="Admin main navigation">
        {ADMIN_ROUTES.map((item) => {
          const Icon = item.icon
          const visibilityClass =
            item.group === 'overflow'
              ? 'adm-hide-below-1200'
              : item.group === 'tablet_more'
              ? 'adm-hide-below-960'
              : ''
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `adm-nav-item ${visibilityClass} ${isActive ? 'active' : ''}`
              }
            >
              <Icon size={16} className="adm-nav-item-icon" />
              <span>{item.label}</span>
            </NavLink>
          )
        })}

        {/* Tablet More Dropdown (shown < 1200px) */}
        <div className="adm-popover-wrap adm-more-container" ref={moreRef}>
          <button
            type="button"
            className={`adm-nav-item adm-more-trigger ${isOverflowActive ? 'active' : ''}`}
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
          >
            <MoreHorizontal size={16} className="adm-nav-item-icon" />
            <span>More</span>
            <ChevronDown size={14} />
          </button>

          {moreOpen && (
            <div className="adm-dropdown-panel adm-more-panel" role="menu">
              {ADMIN_ROUTES.filter((r) => r.group === 'tablet_more').map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `adm-menu-link adm-show-below-960-only ${isActive ? 'active' : ''}`
                    }
                    onClick={() => setMoreOpen(false)}
                  >
                    <Icon size={15} />
                    <span>{item.label}</span>
                  </NavLink>
                )
              })}
              {ADMIN_ROUTES.filter((r) => r.group === 'overflow').map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) => `adm-menu-link ${isActive ? 'active' : ''}`}
                    onClick={() => setMoreOpen(false)}
                  >
                    <Icon size={15} />
                    <span>{item.label}</span>
                  </NavLink>
                )
              })}
              <NavLink
                to="/admin/deliveries"
                className={({ isActive }) => `adm-menu-link ${isActive ? 'active' : ''}`}
                onClick={() => setMoreOpen(false)}
              >
                <Truck size={15} />
                <span>Delivery Dispatch</span>
              </NavLink>
            </div>
          )}
        </div>
      </nav>
    </div>
  )
}
