import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  ChefHat,
  Eye,
  Package,
  PackageCheck,
  Phone,
  Truck,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import LoadingSpinner from '../components/LoadingSpinner'
import Modal from '../components/Modal'
import { useToast } from '../context/ToastContext'
import { useLiveSync } from '../hooks/useLiveSync'
import { orderService } from '../services/orderService'
import { CANCELLABLE_STATUSES } from '../utils/constants'
import {
  formatDateTime,
  formatINR,
  getErrorMessage,
  getStatusBadgeClass,
  resolveImageUrl,
} from '../utils/formatters'

const FILTER_TABS = [
  'All Orders',
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
]

const TRACKING_STAGES = [
  { id: 'placed', label: 'Order Placed', icon: Package },
  { id: 'confirmed', label: 'Confirmed', icon: CheckCircle2 },
  { id: 'packed', label: 'Packed', icon: ChefHat },
  { id: 'out', label: 'Out for Delivery', icon: Truck },
  { id: 'delivered', label: 'Delivered', icon: PackageCheck },
]

function getStageProgressIndex(orderStatus) {
  switch (orderStatus) {
    case 'Pending':
      return 0
    case 'Confirmed':
      return 1
    case 'Processing':
    case 'Packed':
      return 2
    case 'Shipped':
    case 'Out for Delivery':
      return 3
    case 'Delivered':
      return 4
    default:
      return -1
  }
}

export default function MyOrders() {
  const { showToast } = useToast()
  const [orders, setOrders] = useState([])
  const [activeFilter, setActiveFilter] = useState('All Orders')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [cancellingId, setCancellingId] = useState('')

  const loadOrders = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await orderService.list({ page_size: 50 })
      setOrders(data.orders || [])
    } catch (err) {
      setError(getErrorMessage(err, 'Could not fetch your orders.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadOrders()
  }, [loadOrders])

  useLiveSync(loadOrders, ['orders', 'deliveries'], 20000)

  async function handleCancelOrder(orderId) {
    if (!window.confirm('Are you sure you want to cancel this order?')) return
    setCancellingId(orderId)
    try {
      const res = await orderService.cancel(orderId)
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)))
      if (selectedOrder?.id === orderId) setSelectedOrder(res.order)
      showToast('Order cancelled and item stock restored.', 'info')
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not cancel order.'), 'error')
    } finally {
      setCancellingId('')
    }
  }

  const filteredOrders = orders.filter((ord) => {
    if (activeFilter === 'All Orders') return true
    if (activeFilter === 'Processing') {
      return ord.order_status === 'Processing' || ord.order_status === 'Packed'
    }
    if (activeFilter === 'Shipped') {
      return ord.order_status === 'Shipped' || ord.order_status === 'Out for Delivery'
    }
    return ord.order_status === activeFilter
  })

  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <span className="section-eyebrow">Order History &amp; Live Tracking</span>
          <h1>My Orders</h1>
          <p>Filter orders by status, inspect real-time tracking stages, or cancel eligible orders.</p>
        </div>

        {/* Status Filter Pills */}
        {!loading && orders.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 22 }}>
            {FILTER_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                className={`btn btn-sm ${activeFilter === tab ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setActiveFilter(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <LoadingSpinner message="Loading your orders..." />
        ) : error ? (
          <div className="state-box">
            <h3>Unable to load orders</h3>
            <p>{error}</p>
            <button className="btn btn-primary" onClick={loadOrders}>
              Retry
            </button>
          </div>
        ) : orders.length === 0 ? (
          <div className="state-box">
            <Package size={44} color="#16834a" style={{ margin: '0 auto' }} />
            <h3>You haven&apos;t placed any orders yet</h3>
            <p>Explore our farm-fresh vegetables and place your first order.</p>
            <Link to="/shop" className="btn btn-primary">
              Browse Shop
            </Link>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="state-box">
            <h3>No {activeFilter.toLowerCase()} orders</h3>
            <p>Switch filter tabs to view orders in other statuses.</p>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setActiveFilter('All Orders')}>
              Show All Orders
            </button>
          </div>
        ) : (
          <div>
            {filteredOrders.map((order) => {
              const canCancel = CANCELLABLE_STATUSES.includes(order.order_status)
              return (
                <div key={order.id} className="order-card">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 12,
                      paddingBottom: 14,
                      borderBottom: '1px solid var(--fv-border)',
                      marginBottom: 14,
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: 17 }}>{order.order_number}</strong>
                      <p style={{ fontSize: 13, color: 'var(--fv-text-muted)' }}>
                        Placed on {formatDateTime(order.created_at)}
                      </p>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      {order.promo_code && (
                        <span className="badge badge-green">Promo: {order.promo_code}</span>
                      )}
                      <span className={`badge ${getStatusBadgeClass(order.order_status)}`}>
                        {order.order_status}
                      </span>
                      <span className={`badge ${getStatusBadgeClass(order.payment_status)}`}>
                        {order.payment_method === 'ONLINE_SIMULATED' ? 'Online' : 'COD'} •{' '}
                        {order.payment_status}
                      </span>
                      <strong style={{ fontSize: 18, color: 'var(--fv-primary)' }}>
                        {formatINR(order.total_amount)}
                      </strong>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 14,
                    }}
                  >
                    <div style={{ fontSize: 14, color: '#374151' }}>
                      <div>
                        <strong>Items:</strong>{' '}
                        {(order.items || [])
                          .map((i) => `${i.name} (×${i.quantity})`)
                          .join(', ')}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--fv-text-muted)', marginTop: 4 }}>
                        <strong>Deliver to:</strong> {order.delivery_address?.full_name},{' '}
                        {order.delivery_address?.address}, {order.delivery_address?.city} -{' '}
                        {order.delivery_address?.pincode}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 10 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setSelectedOrder(order)}
                      >
                        <Eye size={14} /> View Details &amp; Track
                      </button>

                      {canCancel && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={cancellingId === order.id}
                          onClick={() => handleCancelOrder(order.id)}
                        >
                          <XCircle size={14} />
                          {cancellingId === order.id ? 'Cancelling...' : 'Cancel Order'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Live Tracking & Order Details Modal */}
      <Modal
        isOpen={Boolean(selectedOrder)}
        title={`Order ${selectedOrder?.order_number || ''}`}
        onClose={() => setSelectedOrder(null)}
        maxWidth={700}
      >
        {selectedOrder && (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginBottom: 12,
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <span className={`badge ${getStatusBadgeClass(selectedOrder.order_status)}`}>
                Status: {selectedOrder.order_status}
              </span>
              <span style={{ fontSize: 13, color: 'var(--fv-text-muted)' }}>
                Placed {formatDateTime(selectedOrder.created_at)}
              </span>
            </div>

            {/* 5-Stage Visual Order Tracking Timeline */}
            {selectedOrder.order_status === 'Cancelled' ? (
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--fv-danger-light)',
                  color: 'var(--fv-danger)',
                  marginBottom: 18,
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                This order was cancelled. Any reserved inventory has been restored.
              </div>
            ) : (
              <div>
                <h4 style={{ marginBottom: 6 }}>Live Order Tracking</h4>
                <div className="tracking-timeline">
                  {TRACKING_STAGES.map((stage, idx) => {
                    const StageIcon = stage.icon
                    const progressIdx = getStageProgressIndex(selectedOrder.order_status)
                    const done = progressIdx >= idx
                    return (
                      <div key={stage.id} className={`tracking-stage ${done ? 'done' : ''}`}>
                        <div className="tracking-stage-dot">
                          <StageIcon size={15} />
                        </div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: done ? '#14532d' : '#6b7280' }}>
                          {stage.label}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Delivery Partner Info when assigned */}
            {(selectedOrder.delivery_status || selectedOrder.delivery_staff_name) && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: 'var(--fv-light-green)',
                  border: '1px solid #cbe7d4',
                  marginBottom: 16,
                  fontSize: 13.5,
                  display: 'flex',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <span>
                  <strong>Delivery Status:</strong> {selectedOrder.delivery_status || selectedOrder.order_status}
                </span>
                {selectedOrder.delivery_staff_name && (
                  <span>
                    <Phone size={13} style={{ display: 'inline', verticalAlign: 'middle' }} />{' '}
                    <strong>Partner:</strong> {selectedOrder.delivery_staff_name}
                    {selectedOrder.delivery_staff_phone ? ` (${selectedOrder.delivery_staff_phone})` : ''}
                  </span>
                )}
              </div>
            )}

            <div style={{ marginBottom: 18 }}>
              <h4 style={{ marginBottom: 10 }}>Ordered Produce</h4>
              {(selectedOrder.items || []).map((item, idx) => (
                <div
                  key={`${item.product_id}-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '10px 0',
                    borderBottom: '1px solid var(--fv-border)',
                  }}
                >
                  <img
                    src={resolveImageUrl(item.image)}
                    alt={item.name}
                    style={{ width: 52, height: 46, objectFit: 'cover', borderRadius: 8 }}
                  />
                  <div style={{ flex: 1 }}>
                    <strong>{item.name}</strong>
                    <div style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                      {formatINR(item.unit_price)} / {item.unit} × {item.quantity}
                    </div>
                  </div>
                  <strong>{formatINR(item.line_total)}</strong>
                </div>
              ))}
            </div>

            <div
              style={{
                background: 'var(--fv-bg-secondary)',
                padding: 14,
                borderRadius: 12,
                marginBottom: 16,
              }}
            >
              <div className="summary-line">
                <span>Subtotal</span>
                <span>{formatINR(selectedOrder.subtotal)}</span>
              </div>
              <div className="summary-line">
                <span>Delivery</span>
                <span>
                  {Number(selectedOrder.delivery_charge) === 0
                    ? 'FREE'
                    : formatINR(selectedOrder.delivery_charge)}
                </span>
              </div>
              {selectedOrder.promo_code && (
                <div className="summary-line">
                  <span>Promo Code</span>
                  <span className="badge badge-green">{selectedOrder.promo_code}</span>
                </div>
              )}
              {Number(selectedOrder.discount) > 0 && (
                <div className="summary-line" style={{ color: 'var(--fv-primary)' }}>
                  <span>Promo Code Discount</span>
                  <span>− {formatINR(selectedOrder.discount)}</span>
                </div>
              )}
              <div className="summary-line summary-total">
                <span>Total Amount</span>
                <span>{formatINR(selectedOrder.total_amount)}</span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
              <div style={{ fontSize: 13, color: '#374151' }}>
                <strong>Delivery Address:</strong>
                <p style={{ margin: '4px 0 0' }}>
                  {selectedOrder.delivery_address?.full_name} ({selectedOrder.delivery_address?.phone})
                  <br />
                  {selectedOrder.delivery_address?.address}, {selectedOrder.delivery_address?.city},{' '}
                  {selectedOrder.delivery_address?.state} - {selectedOrder.delivery_address?.pincode}
                </p>
              </div>
              {CANCELLABLE_STATUSES.includes(selectedOrder.order_status) && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={cancellingId === selectedOrder.id}
                  onClick={() => handleCancelOrder(selectedOrder.id)}
                >
                  <XCircle size={14} /> Cancel Order
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </section>
  )
}
