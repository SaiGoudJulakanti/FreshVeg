import { useCallback, useEffect, useState } from 'react'
import { Calendar, Download, Eye, Package, Printer, Search, Truck, XCircle } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import ConfirmDialog from '../../components/ConfirmDialog'
import Modal from '../../components/Modal'
import Pagination from '../../components/Pagination'
import { TableSkeleton } from '../../components/Skeleton'
import { useToast } from '../../context/ToastContext'
import { useDebounce } from '../../hooks/useDebounce'
import { useLiveSync } from '../../hooks/useLiveSync'
import { orderService } from '../../services/orderService'
import { CANCELLABLE_STATUSES, ORDER_STATUSES } from '../../utils/constants'
import {
  formatDateTime,
  formatINR,
  getErrorMessage,
  getStatusBadgeClass,
} from '../../utils/formatters'

export default function AdminOrders() {
  const { showToast } = useToast()
  const [searchParams] = useSearchParams()
  const [orders, setOrders] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)

  const [statusFilter, setStatusFilter] = useState('All')
  const [search, setSearch] = useState(searchParams.get('search') || '')

  useEffect(() => {
    const q = searchParams.get('search') || ''
    setSearch(q)
    setPage(1)
  }, [searchParams])
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const debouncedSearch = useDebounce(search, 300)

  const [loading, setLoading] = useState(true)
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelling, setCancelling] = useState(false)

  const loadOrders = useCallback(async () => {
    setLoading(true)
    try {
      const res = await orderService.list({
        status: statusFilter !== 'All' ? statusFilter : undefined,
        search: debouncedSearch.trim() || undefined,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        page,
        page_size: 10,
      })
      setOrders(res.orders || [])
      setTotal(res.total || 0)
      setTotalPages(res.total_pages || 1)
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to fetch orders.'), 'error')
    } finally {
      setLoading(false)
    }
  }, [statusFilter, debouncedSearch, startDate, endDate, page, showToast])

  useEffect(() => {
    loadOrders()
  }, [loadOrders])

  useLiveSync(loadOrders, ['orders', 'deliveries'], 20000)

  async function handleStatusChange(orderId, nextStatus) {
    try {
      const res = await orderService.updateStatus(orderId, nextStatus)
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)))
      if (selectedOrder?.id === orderId) setSelectedOrder(res.order)
      showToast(`Order status updated to ${nextStatus}.`, 'success')
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to update status.'), 'error')
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return
    setCancelling(true)
    try {
      const res = await orderService.cancel(cancelTarget.id)
      setOrders((prev) => prev.map((o) => (o.id === cancelTarget.id ? res.order : o)))
      if (selectedOrder?.id === cancelTarget.id) setSelectedOrder(res.order)
      showToast(`Order ${cancelTarget.order_number} cancelled and stock restored.`, 'info')
      setCancelTarget(null)
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setCancelling(false)
    }
  }

  function buildInvoiceHtml(ord) {
    const itemsRows = (ord.items || [])
      .map(
        (i) =>
          `<tr><td style="padding:8px;border-bottom:1px solid #eee">${i.name}</td><td style="padding:8px;border-bottom:1px solid #eee">${formatINR(i.unit_price)} / ${i.unit}</td><td style="padding:8px;border-bottom:1px solid #eee">${i.quantity}</td><td style="padding:8px;border-bottom:1px solid #eee;text-align:right">${formatINR(i.line_total)}</td></tr>`
      )
      .join('')
    return `<!doctype html><html><head><title>Invoice ${ord.order_number}</title><style>body{font-family:system-ui,sans-serif;padding:32px;color:#222;max-width:760px;margin:auto}h1{color:#198754;margin:0 0 6px}table{width:100%;border-collapse:collapse;margin:18px 0}th{background:#eaf7ee;color:#198754;text-align:left;padding:8px}</style></head><body><h1>FreshVeg Invoice</h1><p><strong>Order:</strong> ${ord.order_number} &nbsp;|&nbsp; <strong>Date:</strong> ${formatDateTime(ord.created_at)}</p><p><strong>Customer:</strong> ${ord.customer_name} (${ord.customer_email || ''})<br/><strong>Phone:</strong> ${ord.delivery_address?.phone || ''}<br/><strong>Address:</strong> ${ord.delivery_address?.address || ''}, ${ord.delivery_address?.city || ''}, ${ord.delivery_address?.state || ''} - ${ord.delivery_address?.pincode || ''}</p><p><strong>Payment:</strong> ${ord.payment_method} (${ord.payment_status}) &nbsp;|&nbsp; <strong>Status:</strong> ${ord.order_status}${ord.promo_code ? ` &nbsp;|&nbsp; <strong>Promo:</strong> ${ord.promo_code}` : ''}</p><table><thead><tr><th>Item</th><th>Unit Price</th><th>Qty</th><th style="text-align:right">Amount</th></tr></thead><tbody>${itemsRows}</tbody></table><div style="text-align:right;line-height:1.7"><div>Subtotal: ${formatINR(ord.subtotal)}</div><div>Delivery: ${formatINR(ord.delivery_charge)}</div><div>Discount${ord.promo_code ? ` (${ord.promo_code})` : ''}: - ${formatINR(ord.discount)}</div><h2 style="color:#198754;margin-top:8px">Total: ${formatINR(ord.total_amount)}</h2></div></body></html>`
  }

  function handlePrintInvoice(ord) {
    const win = window.open('', '_blank', 'width=840,height=720')
    if (!win) return
    win.document.write(buildInvoiceHtml(ord))
    win.document.close()
    win.focus()
    win.print()
  }

  function handleDownloadInvoice(ord) {
    const blob = new Blob([buildInvoiceHtml(ord)], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `FreshVeg-Invoice-${ord.order_number}.html`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <span className="section-eyebrow">Fulfillment</span>
          <h1>Order Management</h1>
          <p>Review customer orders, inspect purchased items, and update delivery status.</p>
        </div>
        <Link to="/admin/deliveries" className="btn btn-outline btn-sm">
          <Truck size={15} /> Delivery Dispatch
        </Link>
      </div>

      {/* Filters Toolbar */}
      <div className="admin-toolbar">
        <div className="admin-toolbar-filters">
          <div className="admin-search-wrap">
            <Search size={16} />
            <input
              type="search"
              className="form-input"
              placeholder="Search order #, customer, phone..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
            />
          </div>

          <select
            className="form-select"
            style={{ width: 'auto', minWidth: 165 }}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by order status"
          >
            <option value="All">All Statuses</option>
            {ORDER_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <Calendar size={14} color="#198754" />
            <input
              type="date"
              className="form-input"
              style={{ width: 'auto' }}
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value)
                setPage(1)
              }}
              aria-label="Order filter start date"
            />
            <span>to</span>
            <input
              type="date"
              className="form-input"
              style={{ width: 'auto' }}
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value)
                setPage(1)
              }}
              aria-label="Order filter end date"
            />
            {(startDate || endDate) && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setStartDate('')
                  setEndDate('')
                  setPage(1)
                }}
              >
                Clear
              </button>
            )}
          </span>
        </div>

        <span style={{ fontSize: 13, color: 'var(--fv-text-muted)', fontWeight: 600 }}>
          {total} order{total === 1 ? '' : 's'}
        </span>
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={8} />
      ) : orders.length === 0 ? (
        <div className="state-box">
          <Package size={40} color="#198754" style={{ margin: '0 auto' }} />
          <h3>No orders found</h3>
          <p>No customer orders match the selected search or status filter.</p>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Customer</th>
                  <th>Products Ordered</th>
                  <th>Order Date</th>
                  <th>Total</th>
                  <th>Payment</th>
                  <th>Delivery Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((ord) => {
                  const items = ord.items || []
                  const itemSummary = items
                    .slice(0, 2)
                    .map((i) => `${i.name} ×${i.quantity}`)
                    .join(', ')
                  const extraCount = items.length > 2 ? ` +${items.length - 2} more` : ''

                  return (
                    <tr key={ord.id}>
                      <td>
                        <strong>{ord.order_number}</strong>
                      </td>
                      <td>
                        <strong>{ord.customer_name}</strong>
                        <div style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                          {ord.customer_email || ord.delivery_address?.phone}
                        </div>
                      </td>
                      <td style={{ maxWidth: 230, fontSize: 13 }}>
                        <div>{itemSummary || '—'}{extraCount}</div>
                        <small style={{ color: 'var(--fv-text-muted)' }}>
                          {ord.delivery_address?.city}
                        </small>
                      </td>
                      <td style={{ fontSize: 13, whiteSpace: 'nowrap' }}>
                        {formatDateTime(ord.created_at)}
                      </td>
                      <td>
                        <strong style={{ color: 'var(--fv-primary)' }}>
                          {formatINR(ord.total_amount)}
                        </strong>
                      </td>
                      <td>
                        <span className={`badge ${getStatusBadgeClass(ord.payment_status)}`}>
                          {ord.payment_method === 'ONLINE_SIMULATED' ? 'Online' : 'COD'} •{' '}
                          {ord.payment_status}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className={`badge ${getStatusBadgeClass(ord.order_status)}`}>
                            {ord.order_status}
                          </span>
                          <select
                            className="form-select"
                            style={{ padding: '5px 8px', fontSize: 12, minWidth: 130 }}
                            value={ord.order_status}
                            disabled={ord.order_status === 'Cancelled'}
                            onChange={(e) => handleStatusChange(ord.id, e.target.value)}
                            aria-label={`Update status for ${ord.order_number}`}
                          >
                            {ORDER_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 8 }}>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => setSelectedOrder(ord)}
                          >
                            <Eye size={14} /> View
                          </button>
                          {CANCELLABLE_STATUSES.includes(ord.order_status) && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => setCancelTarget(ord)}
                            >
                              <XCircle size={14} /> Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {/* Order Details Modal */}
      <Modal
        isOpen={Boolean(selectedOrder)}
        title={`Order Details • ${selectedOrder?.order_number || ''}`}
        onClose={() => setSelectedOrder(null)}
        maxWidth={660}
      >
        {selectedOrder && (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 14,
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <span className={`badge ${getStatusBadgeClass(selectedOrder.order_status)}`}>
                Status: {selectedOrder.order_status}
              </span>
              <span className={`badge ${getStatusBadgeClass(selectedOrder.payment_status)}`}>
                Payment: {selectedOrder.payment_method} ({selectedOrder.payment_status})
              </span>
            </div>

            <div
              style={{
                marginBottom: 16,
                fontSize: 14,
                padding: 14,
                borderRadius: 12,
                background: '#fafbf7',
                border: '1px solid #e4ece5',
              }}
            >
              <div>
                <strong>Customer:</strong> {selectedOrder.customer_name} (
                {selectedOrder.customer_email})
              </div>
              <div>
                <strong>Phone:</strong> {selectedOrder.delivery_address?.phone}
              </div>
              <div>
                <strong>Delivery Address:</strong> {selectedOrder.delivery_address?.address},{' '}
                {selectedOrder.delivery_address?.city}, {selectedOrder.delivery_address?.state} -{' '}
                {selectedOrder.delivery_address?.pincode}
              </div>
            </div>

            <div className="table-wrap" style={{ marginBottom: 16 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Vegetable</th>
                    <th>Price</th>
                    <th>Qty</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(selectedOrder.items || []).map((item, idx) => (
                    <tr key={`${item.product_id}-${idx}`}>
                      <td>{item.name}</td>
                      <td>
                        {formatINR(item.unit_price)} / {item.unit}
                      </td>
                      <td>{item.quantity}</td>
                      <td>
                        <strong>{formatINR(item.line_total)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => handlePrintInvoice(selectedOrder)}
                >
                  <Printer size={14} /> Print Invoice
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleDownloadInvoice(selectedOrder)}
                >
                  <Download size={14} /> Download Invoice
                </button>
              </div>
              <div style={{ textAlign: 'right', fontSize: 15 }}>
                <div>Subtotal: {formatINR(selectedOrder.subtotal)}</div>
                <div>Delivery: {formatINR(selectedOrder.delivery_charge)}</div>
                {selectedOrder.promo_code && (
                  <div>
                    Promo Code: <span className="badge badge-green">{selectedOrder.promo_code}</span>
                  </div>
                )}
                <div>Discount: − {formatINR(selectedOrder.discount)}</div>
                <div
                  style={{
                    fontSize: 19,
                    fontWeight: 800,
                    color: 'var(--fv-primary)',
                    marginTop: 6,
                  }}
                >
                  Total: {formatINR(selectedOrder.total_amount)}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        title="Cancel Customer Order"
        message={`Cancel order ${cancelTarget?.order_number || ''}? Ordered quantities will be automatically restored to product inventory.`}
        confirmLabel="Yes, Cancel Order"
        loading={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  )
}
