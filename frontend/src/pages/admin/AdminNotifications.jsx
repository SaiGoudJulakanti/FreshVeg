import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Bell, Check, CheckCheck, ExternalLink, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { TableSkeleton } from '../../components/Skeleton'
import { useToast } from '../../context/ToastContext'
import { adminService } from '../../services/adminService'
import { formatDateTime, getErrorMessage } from '../../utils/formatters'

const TYPE_LABELS = {
  new_customer: { label: 'Customer', badge: 'badge-green' },
  new_order: { label: 'New Order', badge: 'badge-info' },
  order_cancelled: { label: 'Cancelled Order', badge: 'badge-danger' },
  low_stock: { label: 'Low Stock', badge: 'badge-warning' },
  out_of_stock: { label: 'Out of Stock', badge: 'badge-danger' },
  payment_update: { label: 'Payment', badge: 'badge-green' },
}

export default function AdminNotifications() {
  const { showToast } = useToast()
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [filterMode, setFilterMode] = useState('all')
  const [loading, setLoading] = useState(true)

  const loadNotifications = useCallback(async () => {
    setLoading(true)
    try {
      const res = await adminService.getNotifications({
        unread_only: filterMode === 'unread' ? 'true' : undefined,
      })
      setNotifications(res.notifications || [])
      setUnreadCount(Number(res.unread_count || 0))
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to fetch notifications.'), 'error')
    } finally {
      setLoading(false)
    }
  }, [filterMode, showToast])

  useEffect(() => {
    loadNotifications()
  }, [loadNotifications])

  async function handleMarkRead(id) {
    try {
      await adminService.markNotificationRead(id)
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      )
      setUnreadCount((c) => Math.max(0, c - 1))
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    }
  }

  async function handleMarkAllRead() {
    try {
      await adminService.markAllNotificationsRead()
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
      setUnreadCount(0)
      showToast('All notifications marked as read.', 'success')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    }
  }

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <span className="section-eyebrow">Alerts</span>
          <h1>Admin Notification Center</h1>
          <p>
            Real-time alerts for new customers, orders, cancellations, low/out-of-stock produce,
            and payment updates.
          </p>
        </div>

        <div className="admin-page-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={loadNotifications}>
            <RefreshCw size={15} /> Refresh
          </button>
          {unreadCount > 0 && (
            <button type="button" className="btn btn-primary btn-sm" onClick={handleMarkAllRead}>
              <CheckCheck size={15} /> Mark All Read ({unreadCount})
            </button>
          )}
        </div>
      </div>

      <div className="admin-toolbar">
        <div className="chart-tab-pills">
          <button
            type="button"
            className={`chart-tab-btn ${filterMode === 'all' ? 'active' : ''}`}
            onClick={() => setFilterMode('all')}
          >
            All Notifications
          </button>
          <button
            type="button"
            className={`chart-tab-btn ${filterMode === 'unread' ? 'active' : ''}`}
            onClick={() => setFilterMode('unread')}
          >
            Unread ({unreadCount})
          </button>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={5} cols={4} />
      ) : notifications.length === 0 ? (
        <div className="state-box">
          <Bell size={40} color="#198754" style={{ margin: '0 auto' }} />
          <h3>No notifications to display</h3>
          <p>Events from store activity will appear here automatically.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {notifications.map((n) => {
            const meta = TYPE_LABELS[n.type] || { label: 'Alert', badge: 'badge-green' }
            return (
              <div
                key={n.id}
                className="admin-panel"
                style={{
                  padding: 18,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 16,
                  flexWrap: 'wrap',
                  background: n.is_read ? '#ffffff' : 'var(--fv-light-green)',
                  borderColor: n.is_read ? '#e4ece5' : '#bde3c9',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, flex: 1 }}>
                  <div
                    className={`admin-notif-icon ${
                      n.type === 'out_of_stock' || n.type === 'order_cancelled'
                        ? 'danger'
                        : n.type === 'low_stock'
                        ? 'warning'
                        : 'success'
                    }`}
                  >
                    <AlertTriangle size={16} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                      <span className={`badge ${meta.badge}`}>{meta.label}</span>
                      {!n.is_read && <span className="badge badge-warning">Unread</span>}
                      <span style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                        {formatDateTime(n.created_at)}
                      </span>
                    </div>
                    <strong style={{ display: 'block', fontSize: 15, marginBottom: 2 }}>
                      {n.title}
                    </strong>
                    <p style={{ margin: 0, fontSize: 13.5, color: 'var(--fv-text-muted)' }}>
                      {n.message}
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {n.link && (
                    <Link to={n.link} className="btn btn-outline btn-sm">
                      Open <ExternalLink size={13} />
                    </Link>
                  )}
                  {!n.is_read && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleMarkRead(n.id)}
                    >
                      <Check size={14} /> Mark Read
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
