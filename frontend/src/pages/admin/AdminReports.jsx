import { useCallback, useEffect, useState } from 'react'
import {
  BarChart3,
  Calendar,
  Download,
  IndianRupee,
  Mail,
  Package,
  ShoppingBag,
} from 'lucide-react'
import Pagination from '../../components/Pagination'
import { AdminDashboardSkeleton } from '../../components/Skeleton'
import { useToast } from '../../context/ToastContext'
import { adminService } from '../../services/adminService'
import { formatINR, getErrorMessage } from '../../utils/formatters'

const PERF_PAGE_SIZE = 8

function isoDateDaysAgo(days) {
  const dt = new Date()
  dt.setDate(dt.getDate() - days)
  return dt.toISOString().slice(0, 10)
}

export default function AdminReports() {
  const { showToast } = useToast()
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [granularity, setGranularity] = useState('monthly')
  const [hoveredBucket, setHoveredBucket] = useState(null)
  const [perfPage, setPerfPage] = useState(1)

  const loadReports = useCallback(async (start = startDate, end = endDate) => {
    setLoading(true)
    setError('')
    try {
      const params = {}
      if (start) params.start_date = start
      if (end) params.end_date = end
      const res = await adminService.getReports(params)
      setReport(res)
      setPerfPage(1)
    } catch (err) {
      const msg = getErrorMessage(err, 'Could not load reports.')
      setError(msg)
      showToast(msg, 'error')
    } finally {
      setLoading(false)
    }
  }, [startDate, endDate, showToast])

  useEffect(() => {
    loadReports('', '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function applyPreset(days) {
    if (!days) {
      setStartDate('')
      setEndDate('')
      loadReports('', '')
      return
    }
    const end = isoDateDaysAgo(0)
    const start = isoDateDaysAgo(days)
    setStartDate(start)
    setEndDate(end)
    loadReports(start, end)
  }

  function handleExportCsv() {
    if (!report) return
    const s = report.summary || {}
    const rows = [
      ['FreshVeg Sales & Analytics Report'],
      ['Date Range', startDate || 'All Time', endDate || 'Present'],
      ['Total Orders', s.total_orders ?? 0],
      ['Completed Orders', s.completed_orders ?? 0],
      ['Cancelled Orders', s.cancelled_orders ?? 0],
      ['Net Revenue (INR)', s.total_revenue ?? 0],
      ['Average Order Value (INR)', s.average_order_value ?? 0],
      [],
      ['Product Performance'],
      ['Product Name', 'Category', 'Units Sold', 'Revenue (INR)', 'Current Stock'],
      ...(report.product_performance || []).map((p) => [
        `"${String(p.name).replace(/"/g, '""')}"`,
        `"${String(p.category).replace(/"/g, '""')}"`,
        p.units_sold,
        p.revenue,
        p.current_stock,
      ]),
    ]

    const csv = rows.map((r) => r.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `freshveg-report-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    showToast('Report exported as CSV.', 'success')
  }

  if (loading && !report) return <AdminDashboardSkeleton />

  if (error && !report) {
    return (
      <div className="state-box">
        <h3>Failed to load reports</h3>
        <p>{error}</p>
        <button type="button" className="btn btn-primary" onClick={() => loadReports()}>
          Retry
        </button>
      </div>
    )
  }

  const s = report?.summary || {}
  const catSales = report?.category_sales || []
  const maxCatRev = Math.max(1, ...catSales.map((c) => Number(c.revenue || 0)))

  const seriesMap = {
    daily: report?.daily_sales || [],
    weekly: report?.weekly_sales || [],
    monthly: report?.monthly_sales || [],
    yearly: report?.yearly_sales || [],
  }
  const activeSeries = seriesMap[granularity] || []
  const maxSeriesRev = Math.max(1, ...activeSeries.map((b) => Number(b.revenue || 0)))

  const orderStats = report?.order_statistics || []
  const totalStatsOrders = Math.max(
    1,
    orderStats.reduce((sum, r) => sum + Number(r.count || 0), 0)
  )

  const perfList = report?.product_performance || []
  const perfTotalPages = Math.max(1, Math.ceil(perfList.length / PERF_PAGE_SIZE))
  const safePerfPage = Math.min(perfPage, perfTotalPages)
  const pagedPerf = perfList.slice(
    (safePerfPage - 1) * PERF_PAGE_SIZE,
    safePerfPage * PERF_PAGE_SIZE
  )

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <span className="section-eyebrow">Analytics</span>
          <h1>Reports &amp; Analytics</h1>
          <p>Daily, weekly, and monthly sales trends, order stats, and product performance.</p>
        </div>

        <div className="admin-page-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleExportCsv}
            disabled={!report}
          >
            <Download size={15} /> Export CSV
          </button>
        </div>
      </div>

      {/* Date Filters Toolbar */}
      <div className="admin-toolbar">
        <div className="admin-toolbar-filters">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
            <Calendar size={15} color="#198754" /> Date Range:
          </span>
          <input
            type="date"
            className="form-input"
            style={{ width: 'auto' }}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Start date"
          />
          <span style={{ fontSize: 13, color: 'var(--fv-text-muted)' }}>to</span>
          <input
            type="date"
            className="form-input"
            style={{ width: 'auto' }}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="End date"
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => loadReports(startDate, endDate)}
          >
            Apply
          </button>
        </div>

        <div className="chart-tab-pills">
          <button type="button" className="chart-tab-btn" onClick={() => applyPreset(7)}>
            7 Days
          </button>
          <button type="button" className="chart-tab-btn" onClick={() => applyPreset(30)}>
            30 Days
          </button>
          <button
            type="button"
            className={`chart-tab-btn ${!startDate && !endDate ? 'active' : ''}`}
            onClick={() => applyPreset(0)}
          >
            All Time
          </button>
        </div>
      </div>

      {/* Revenue & Engagement Summary Cards */}
      <div className="admin-kpi-grid four-col">
        <div className="admin-kpi-card">
          <div className="admin-kpi-icon cream">
            <IndianRupee size={22} />
          </div>
          <div className="admin-kpi-body">
            <span className="admin-kpi-label">Net Revenue</span>
            <div className="admin-kpi-value">{formatINR(s.total_revenue)}</div>
            <div className="admin-kpi-sub">
              <span className="kpi-indicator" />
              <span>{s.completed_or_active_orders ?? 0} active/completed orders</span>
            </div>
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-icon">
            <ShoppingBag size={22} />
          </div>
          <div className="admin-kpi-body">
            <span className="admin-kpi-label">Avg. Order Value</span>
            <div className="admin-kpi-value">{formatINR(s.average_order_value)}</div>
            <div className="admin-kpi-sub">
              <span className="kpi-indicator" />
              <span>Per non-cancelled checkout</span>
            </div>
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-icon info">
            <Package size={22} />
          </div>
          <div className="admin-kpi-body">
            <span className="admin-kpi-label">Order Completion</span>
            <div className="admin-kpi-value">
              {s.completed_orders ?? 0} / {s.total_orders ?? 0}
            </div>
            <div className="admin-kpi-sub">
              <span className="kpi-indicator info" />
              <span>{s.cancelled_orders ?? 0} cancelled</span>
            </div>
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-icon">
            <Mail size={22} />
          </div>
          <div className="admin-kpi-body">
            <span className="admin-kpi-label">Engagement</span>
            <div className="admin-kpi-value">{s.newsletter_subscribers ?? 0}</div>
            <div className="admin-kpi-sub">
              <span className="kpi-indicator" />
              <span>{s.contact_messages ?? 0} contact messages</span>
            </div>
          </div>
        </div>
      </div>

      {/* Daily / Weekly / Monthly Sales Chart + Order Statistics */}
      <div className="admin-charts-grid">
        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>
                {granularity === 'daily' && 'Daily Sales Revenue'}
                {granularity === 'weekly' && 'Weekly Sales Revenue'}
                {granularity === 'monthly' && 'Monthly Sales Revenue'}
                {granularity === 'yearly' && 'Yearly Sales Revenue'}
              </h3>
              <span className="chart-card-sub">
                {hoveredBucket
                  ? `${hoveredBucket.label || hoveredBucket.month || hoveredBucket.year}: ${formatINR(
                      hoveredBucket.revenue
                    )} (${hoveredBucket.orders} orders)`
                  : 'Switch intervals or hover bars for details'}
              </span>
            </div>

            <div className="chart-tab-pills">
              {[
                { id: 'daily', label: 'Daily' },
                { id: 'weekly', label: 'Weekly' },
                { id: 'monthly', label: 'Monthly' },
                { id: 'yearly', label: 'Yearly' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`chart-tab-btn ${granularity === tab.id ? 'active' : ''}`}
                  onClick={() => {
                    setGranularity(tab.id)
                    setHoveredBucket(null)
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {activeSeries.length === 0 ? (
            <div className="state-box" style={{ padding: '36px 16px' }}>
              <BarChart3 size={32} color="#198754" style={{ margin: '0 auto 8px' }} />
              <p style={{ margin: 0 }}>No sales data recorded in this date range.</p>
            </div>
          ) : (
            <div className="bar-chart">
              {activeSeries.map((bucket) => {
                const rev = Number(bucket.revenue || 0)
                const pct = rev === 0 ? 4 : Math.max(8, Math.round((rev / maxSeriesRev) * 100))
                const label = bucket.label || bucket.month || bucket.year || ''
                return (
                  <div
                    key={bucket.date || bucket.week || bucket.month || bucket.year}
                    className="bar-col"
                    onMouseEnter={() => setHoveredBucket(bucket)}
                    onMouseLeave={() => setHoveredBucket(null)}
                  >
                    <span className="bar-val">{formatINR(rev)}</span>
                    <div className="bar-fill" style={{ height: `${pct}%` }} />
                    <span className="bar-label">{label}</span>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>Order Statistics</h3>
              <span className="chart-card-sub">Counts across statuses in range</span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            {orderStats.map((row) => {
              const pct = Math.round((Number(row.count || 0) / totalStatsOrders) * 100)
              return (
                <div key={row.status}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 13,
                      marginBottom: 4,
                    }}
                  >
                    <span>{row.status}</span>
                    <strong>
                      {row.count} ({pct}%)
                    </strong>
                  </div>
                  <div
                    style={{
                      height: 8,
                      borderRadius: 999,
                      background: '#edf3ed',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        background:
                          row.status === 'Cancelled' ? 'var(--fv-danger)' : 'var(--fv-primary)',
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Category Revenue & Payment Methods */}
      <div className="admin-charts-grid equal">
        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>Category Revenue Breakdown</h3>
              <span className="chart-card-sub">Sales distribution across produce aisles</span>
            </div>
          </div>
          {catSales.length === 0 ? (
            <p style={{ color: 'var(--fv-text-muted)', fontSize: 14 }}>
              No category sales in selected range.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {catSales.map((cat) => {
                const pct = Math.max(8, Math.round((cat.revenue / maxCatRev) * 100))
                return (
                  <div key={cat.category}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 14,
                        marginBottom: 5,
                      }}
                    >
                      <strong>{cat.category}</strong>
                      <span>
                        {cat.units} units • <strong>{formatINR(cat.revenue)}</strong>
                      </span>
                    </div>
                    <div
                      style={{
                        height: 10,
                        borderRadius: 999,
                        background: 'var(--fv-light-green)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background: 'var(--fv-primary)',
                        }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>Payment Method Breakdown</h3>
              <span className="chart-card-sub">COD vs Online (Simulated) revenue</span>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {(report?.payment_breakdown || []).map((pm) => (
              <div key={pm.method} className="admin-list-row" style={{ padding: 16 }}>
                <div>
                  <strong>
                    {pm.method === 'ONLINE_SIMULATED'
                      ? 'Online Payment (Simulated)'
                      : 'Cash on Delivery (COD)'}
                  </strong>
                  <div style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                    {pm.count} order(s)
                  </div>
                </div>
                <strong style={{ fontSize: 18, color: 'var(--fv-primary)' }}>
                  {formatINR(pm.revenue)}
                </strong>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Product Performance Table */}
      <div className="chart-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '20px 22px 14px' }}>
          <h3 style={{ margin: 0, fontSize: 17 }}>Product Performance</h3>
          <p style={{ fontSize: 13, color: 'var(--fv-text-muted)', marginTop: 2 }}>
            Ranked by revenue generated within the selected date range
          </p>
        </div>

        {pagedPerf.length === 0 ? (
          <div style={{ padding: '0 22px 24px' }}>
            <div className="state-box" style={{ padding: '28px 16px' }}>
              <p style={{ margin: 0 }}>No product sales recorded in this period.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="table-wrap" style={{ border: 'none', borderRadius: 0, boxShadow: 'none' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Vegetable</th>
                    <th>Category</th>
                    <th>Units Sold</th>
                    <th>Revenue</th>
                    <th>Current Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedPerf.map((p) => (
                    <tr key={p.product_id}>
                      <td>
                        <strong>{p.name}</strong>
                      </td>
                      <td>{p.category}</td>
                      <td>{p.units_sold}</td>
                      <td>
                        <strong style={{ color: 'var(--fv-primary)' }}>
                          {formatINR(p.revenue)}
                        </strong>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            p.current_stock === 0
                              ? 'badge-danger'
                              : p.current_stock <= 10
                              ? 'badge-warning'
                              : 'badge-green'
                          }`}
                        >
                          {p.current_stock} in stock
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ padding: '12px 20px 22px' }}>
              <Pagination page={safePerfPage} totalPages={perfTotalPages} onPageChange={setPerfPage} />
            </div>
          </>
        )}
      </div>
    </div>
  )
}
