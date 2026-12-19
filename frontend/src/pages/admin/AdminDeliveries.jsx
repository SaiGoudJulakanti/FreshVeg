import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Clock, PackageCheck, Save, Search, Truck } from 'lucide-react'
import { TableSkeleton } from '../../components/Skeleton'
import { useToast } from '../../context/ToastContext'
import { adminService } from '../../services/adminService'
import { formatDateTime, formatINR, getErrorMessage } from '../../utils/formatters'

const DELIVERY_STATUSES = [
  'Awaiting Dispatch',
  'Assigned',
  'Dispatched',
  'Out for Delivery',
  'Delivered',
]

export default function AdminDeliveries() {
  const { showToast } = useToast()
  const [deliveries, setDeliveries] = useState([])
  const [summary, setSummary] = useState({})
  const [filterMode, setFilterMode] = useState('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [drafts, setDrafts] = useState({})
  const [savingId, setSavingId] = useState('')

  const loadDeliveries = useCallback(async () => {
    setLoading(true)
    try {
      const res = await adminService.getDeliveries({ filter: filterMode })
      const list = res.deliveries || []
      setDeliveries(list)
      setSummary(res.summary || {})
      const initialDrafts = {}
      list.forEach((d) => {
        initialDrafts[d.id] = {
          delivery_staff_name: d.delivery_staff_name || '',
          delivery_staff_phone: d.delivery_staff_phone || '',
          delivery_status: d.delivery_status || 'Awaiting Dispatch',
        }
      })
      setDrafts(initialDrafts)
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to fetch delivery schedule.'), 'error')
    } finally {
      setLoading(false)
    }
  }, [filterMode, showToast])

  useEffect(() => {
    loadDeliveries()
  }, [loadDeliveries])

  async function handleSaveDelivery(orderId) {
    const draft = drafts[orderId]
    if (!draft) return
    setSavingId(orderId)
    try {
      await adminService.updateDelivery(orderId, draft)
      showToast('Delivery assignment & status updated.', 'success')
      await loadDeliveries()
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update delivery details.'), 'error')
    } finally {
      setSavingId('')
    }
  }

  const visibleRows = deliveries.filter((d) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return (
      (d.order_number || '').toLowerCase().includes(q) ||
      (d.customer_name || '').toLowerCase().includes(q) ||
      (d.delivery_address?.city || '').toLowerCase().includes(q) ||
      (d.delivery_staff_name || '').toLowerCase().includes(q)
    )
  })

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <span className="section-eyebrow">Logistics</span>
          <h1>Delivery Management</h1>
          <p>Assign delivery personnel, monitor orders awaiting dispatch, and track completions.</p>
        </div>
      </div>

      <div className="admin-kpi-grid four-col">
        <div className="admin-kpi-card">
          <div className="admin-kpi-icon info">
            <PackageCheck size={22} />
          </div>
          <div className="admin-kpi-body">
            <span className="admin-kpi-label">Active Orders</span>
            <div className="admin-kpi-value">{summary.total_active ?? 0}</div>
            <div className="admin-kpi-sub">
              <span className="kpi-indicator info" />
              <span>Non-cancelled orders</span>
            </div>
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-icon cream">
            <Clock size={22} />
          </div>
          <div className="admin-kpi-body">
            <span className="admin-kpi-label">Awaiting Dispatch</span>
            <div className="admin-kpi-value">{summary.awaiting_dispatch ?? 0}</div>
            <div className="admin-kpi-sub">
              <span className="kpi-indicator warning" />
              <span>Needs driver assignment</span>
            </div>
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-icon">
            <Truck size={22} />
          </div>
          <div className="admin-kpi-body">
            <span className="admin-kpi-label">In Transit</span>
            <div className="admin-kpi-value">{summary.in_transit ?? 0}</div>
            <div className="admin-kpi-sub">
              <span className="kpi-indicator" />
              <span>Assigned / Out for delivery</span>
            </div>
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-icon">
            <CheckCircle2 size={22} />
          </div>
          <div className="admin-kpi-body">
            <span className="admin-kpi-label">Completed</span>
            <div className="admin-kpi-value">{summary.delivered ?? 0}</div>
            <div className="admin-kpi-sub">
              <span className="kpi-indicator" />
              <span>Delivered to doorstep</span>
            </div>
          </div>
        </div>
      </div>

      <div className="admin-toolbar">
        <div className="admin-toolbar-filters">
          <div className="admin-search-wrap">
            <Search size={16} />
            <input
              type="search"
              className="form-input"
              placeholder="Search order #, customer, city, staff..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="chart-tab-pills">
            {[
              { id: 'all', label: 'All Deliveries' },
              { id: 'awaiting', label: 'Awaiting Dispatch' },
              { id: 'pending', label: 'Pending / In Transit' },
              { id: 'delivered', label: 'Completed' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`chart-tab-btn ${filterMode === tab.id ? 'active' : ''}`}
                onClick={() => setFilterMode(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : visibleRows.length === 0 ? (
        <div className="state-box">
          <Truck size={40} color="#198754" style={{ margin: '0 auto' }} />
          <h3>No deliveries match this view</h3>
          <p>Switch filter tabs to see awaiting or completed deliveries.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Order &amp; Date</th>
                <th>Customer &amp; Address</th>
                <th>Amount</th>
                <th>Delivery Partner</th>
                <th>Partner Phone</th>
                <th>Delivery Status</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((d) => {
                const draft = drafts[d.id] || {}
                return (
                  <tr key={d.id}>
                    <td>
                      <strong>{d.order_number}</strong>
                      <div style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                        {formatDateTime(d.created_at)}
                      </div>
                    </td>
                    <td style={{ maxWidth: 230, fontSize: 13 }}>
                      <strong>{d.customer_name}</strong>
                      <div style={{ color: 'var(--fv-text-muted)' }}>
                        {d.delivery_address?.address}, {d.delivery_address?.city} -{' '}
                        {d.delivery_address?.pincode}
                      </div>
                    </td>
                    <td>
                      <strong>{formatINR(d.total_amount)}</strong>
                      <div style={{ fontSize: 11, color: 'var(--fv-text-muted)' }}>
                        {d.payment_method}
                      </div>
                    </td>
                    <td>
                      <input
                        className="form-input"
                        style={{ padding: '6px 10px', minWidth: 140 }}
                        placeholder="Driver name"
                        value={draft.delivery_staff_name || ''}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [d.id]: { ...prev[d.id], delivery_staff_name: e.target.value },
                          }))
                        }
                      />
                    </td>
                    <td>
                      <input
                        className="form-input"
                        style={{ padding: '6px 10px', minWidth: 120 }}
                        placeholder="10-digit phone"
                        value={draft.delivery_staff_phone || ''}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [d.id]: { ...prev[d.id], delivery_staff_phone: e.target.value },
                          }))
                        }
                      />
                    </td>
                    <td>
                      <select
                        className="form-select"
                        style={{ padding: '6px 10px', minWidth: 155 }}
                        value={draft.delivery_status || 'Awaiting Dispatch'}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [d.id]: { ...prev[d.id], delivery_status: e.target.value },
                          }))
                        }
                      >
                        {DELIVERY_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={savingId === d.id}
                        onClick={() => handleSaveDelivery(d.id)}
                      >
                        <Save size={14} /> {savingId === d.id ? 'Saving...' : 'Update'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
