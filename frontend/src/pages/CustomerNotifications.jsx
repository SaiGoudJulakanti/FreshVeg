import { useCallback, useEffect, useState } from 'react'
import { Bell, Check, CheckCheck, ExternalLink, RefreshCw, Tag } from 'lucide-react'
import { Link } from 'react-router-dom'
import LoadingSpinner from '../components/LoadingSpinner'
import { useToast } from '../context/ToastContext'
import { customerPortalService } from '../services/customerPortalService'
import { formatDateTime, getErrorMessage } from '../utils/formatters'

const TYPE_META = {
  order_confirmed: { label: 'Order Confirmed', badge: 'badge-green' },
  payment_confirmed: { label: 'Payment', badge: 'badge-info' },
  order_status: { label: 'Order Update', badge: 'badge-info' },
  delivery_update: { label: 'Delivery', badge: 'badge-warning' },
  account_update: { label: 'Account', badge: 'badge-muted' },
}

export default function CustomerNotifications() {
  const { showToast } = useToast()
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [activeCoupons, setActiveCoupons] = useState([])
  const [loading, setLoading] = useState(true)

  const loadNotifications = useCallback(async () => {
    setLoading(true)
    try {
      const [notifRes, offersRes] = await Promise.all([
        customerPortalService.getNotifications(),
        customerPortalService.getOffers().catch(() => ({ coupons: [] })),
      ])
      setNotifications(notifRes.notifications || [])
      setUnreadCount(Number(notifRes.unread_count || 0))
      setActiveCoupons((offersRes.coupons || []).slice(0, 2))
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not load notifications.'), 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    loadNotifications()
  }, [loadNotifications])

  async function handleMarkRead(id) {
    try {
      await customerPortalService.markNotificationRead(id)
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
      await customerPortalService.markAllNotificationsRead()
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
      setUnreadCount(0)
      showToast('All notifications marked as read.', 'success')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    }
  }

  return (
    <section className="page-section">
      <div className="container" style={{ maxWidth: 920 }}>
        <div
          className="page-header"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <span className="section-eyebrow">Updates</span>
            <h1>Notification Center ({unreadCount} unread)</h1>
            <p>
              Real-time alerts for order confirmations, delivery tracking updates, account changes,
              and active FreshVeg promo offers.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={loadNotifications}>
              <RefreshCw size={14} /> Refresh
            </button>
            {unreadCount > 0 && (
              <button type="button" className="btn btn-primary btn-sm" onClick={handleMarkAllRead}>
                <CheckCheck size={14} /> Mark All Read
              </button>
            )}
          </div>
        </div>

        {/* Active Promo Alerts */}
        {activeCoupons.length > 0 && (
          <div
            className="card"
            style={{
              padding: 16,
              marginBottom: 22,
              background: 'var(--fv-light-green)',
              borderColor: '#bde3c9',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Tag size={18} color="#16834a" />
              <span style={{ fontSize: 14 }}>
                <strong>Active Offer:</strong> Use promo code{' '}
                <strong>{activeCoupons[0].code}</strong> at checkout!
              </span>
            </div>
            <Link to="/offers" className="btn btn-primary btn-sm">
              View All Offers
            </Link>
          </div>
        )}

        {loading ? (
          <LoadingSpinner message="Loading your notifications..." />
        ) : notifications.length === 0 ? (
          <div className="state-box">
            <Bell size={40} color="#16834a" style={{ margin: '0 auto 10px' }} />
            <h3>No notifications yet</h3>
            <p>Order updates, delivery alerts, and account notifications will appear here.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {notifications.map((n) => {
              const meta = TYPE_META[n.type] || { label: 'Notification', badge: 'badge-green' }
              return (
                <div
                  key={n.id}
                  className="card"
                  style={{
                    padding: 18,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 16,
                    flexWrap: 'wrap',
                    background: n.is_read ? '#ffffff' : 'var(--fv-light-green)',
                    borderColor: n.is_read ? 'var(--fv-border)' : '#bde3c9',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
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

                  <div style={{ display: 'flex', gap: 8 }}>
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
    </section>
  )
}
