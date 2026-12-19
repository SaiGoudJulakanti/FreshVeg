import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Bell, CheckCheck } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useToast } from '../../context/ToastContext'
import { useLiveSync } from '../../hooks/useLiveSync'
import { adminService } from '../../services/adminService'

export default function AdminNotificationMenu() {
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()

  const [open, setOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const wrapRef = useRef(null)

  const fetchNotifications = useCallback(async () => {
    try {
      const data = await adminService.getNotifications({ limit: 8 })
      setNotifications(data.notifications || [])
      setUnreadCount(Number(data.unread_count || 0))
    } catch {
      // Quietly handle notification polling errors
    }
  }, [])

  useEffect(() => {
    fetchNotifications()
  }, [fetchNotifications, location.pathname])

  useLiveSync(fetchNotifications, ['notifications', 'orders', 'customers'], 20000)

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    function handleClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  async function handleNotifClick(notif) {
    setOpen(false)
    if (!notif.is_read) {
      try {
        await adminService.markNotificationRead(notif.id)
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n))
        )
        setUnreadCount((c) => Math.max(0, c - 1))
      } catch {
        // ignore
      }
    }
    navigate(notif.link || '/admin/notifications')
  }

  async function handleMarkAllRead() {
    try {
      await adminService.markAllNotificationsRead()
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
      setUnreadCount(0)
      showToast('All notifications marked as read.', 'success')
    } catch {
      // ignore
    }
  }

  return (
    <div className="adm-popover-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`adm-icon-btn ${open ? 'active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        title="Notifications"
      >
        <Bell size={18} />
        {unreadCount > 0 && <span className="adm-notif-badge">{unreadCount}</span>}
      </button>

      {open && (
        <div className="adm-dropdown-panel adm-notif-panel" role="region" aria-label="Admin notifications">
          <div className="adm-notif-head">
            <strong>Notifications ({unreadCount} unread)</strong>
            {unreadCount > 0 && (
              <button
                type="button"
                className="adm-text-btn"
                onClick={handleMarkAllRead}
              >
                <CheckCheck size={13} />
                <span>Mark read</span>
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <div className="adm-notif-empty">
              <Bell size={24} color="#16834a" />
              <p>All caught up! No notifications yet.</p>
            </div>
          ) : (
            <div className="admin-notif-list">
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className={`admin-notif-item ${!n.is_read ? 'unread' : ''}`}
                  onClick={() => handleNotifClick(n)}
                >
                  <div
                    className={`admin-notif-icon ${
                      n.type === 'out_of_stock' || n.type === 'order_cancelled'
                        ? 'danger'
                        : n.type === 'low_stock'
                        ? 'warning'
                        : 'success'
                    }`}
                  >
                    <AlertTriangle size={15} />
                  </div>
                  <div style={{ minWidth: 0, textAlign: 'left' }}>
                    <strong>{n.title}</strong>
                    <small>{n.message}</small>
                  </div>
                </button>
              ))}
            </div>
          )}

          <div className="adm-notif-footer">
            <Link to="/admin/notifications" onClick={() => setOpen(false)}>
              Open Notification Center
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
