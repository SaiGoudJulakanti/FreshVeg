import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FolderTree,
  IndianRupee,
  Package,
  PackageCheck,
  Plus,
  RefreshCw,
  ShoppingBasket,
  Truck,
  Users,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { AdminDashboardSkeleton } from '../../components/Skeleton'
import { useLiveSync } from '../../hooks/useLiveSync'
import { adminService } from '../../services/adminService'
import {
  formatDate,
  formatINR,
  getErrorMessage,
  getStatusBadgeClass,
  resolveImageUrl,
} from '../../utils/formatters'

const STATUS_COLORS = {
  Pending: '#d97706',
  Confirmed: '#0d6efd',
  Processing: '#6366f1',
  Packed: '#0891b2',
  Shipped: '#0284c7',
  'Out for Delivery': '#2ead65',
  Delivered: '#198754',
  Cancelled: '#dc3545',
}

function StatusDonutChart({ breakdown }) {
  const activeSlices = breakdown.filter((b) => b.count > 0)
  const total = activeSlices.reduce((sum, s) => sum + s.count, 0)
  const radius = 56
  const circumference = 2 * Math.PI * radius
  const slices = activeSlices.reduce((acc, slice) => {
    const prevCumulative = acc.length > 0 ? acc[acc.length - 1].nextCumulative : 0
    const fraction = total > 0 ? slice.count / total : 0
    acc.push({
      ...slice,
      dash: fraction * circumference,
      offset: -prevCumulative * circumference,
      nextCumulative: prevCumulative + fraction,
    })
    return acc
  }, [])

  return (
    <div className="donut-layout">
      <svg width="150" height="150" viewBox="0 0 150 150" aria-label="Order status distribution">
        <circle cx="75" cy="75" r={radius} fill="none" stroke="#edf2ed" strokeWidth="18" />
        {total > 0 &&
          slices.map((slice) => (
            <circle
              key={slice.status}
              cx="75"
              cy="75"
              r={radius}
              fill="none"
              stroke={STATUS_COLORS[slice.status] || '#198754'}
              strokeWidth="18"
              strokeDasharray={`${slice.dash} ${circumference - slice.dash}`}
              strokeDashoffset={slice.offset}
              transform="rotate(-90 75 75)"
            >
              <title>
                {slice.status}: {slice.count}
              </title>
            </circle>
          ))}
        <text x="75" y="71" textAnchor="middle" fontSize="22" fontWeight="800" fill="#163321">
          {total}
        </text>
        <text x="75" y="89" textAnchor="middle" fontSize="11" fontWeight="600" fill="#777777">
          Orders
        </text>
      </svg>

      <div className="donut-legend">
        {breakdown.map((row) => {
          const pct = total > 0 ? Math.round((row.count / total) * 100) : 0
          return (
            <div key={row.status} className="donut-legend-row">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span
                  className="donut-dot"
                  style={{ background: STATUS_COLORS[row.status] || '#198754' }}
                />
                <span>{row.status}</span>
              </span>
              <strong>
                {row.count} <small style={{ color: 'var(--fv-text-muted)' }}>({pct}%)</small>
              </strong>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function AdminOverview() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [salesMetric, setSalesMetric] = useState('revenue')
  const [hoveredDay, setHoveredDay] = useState(null)
  const [hoveredMonth, setHoveredMonth] = useState(null)

  const loadDashboard = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await adminService.getDashboard()
      setData(res)
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load dashboard analytics.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDashboard()
  }, [loadDashboard])

  useLiveSync(loadDashboard, ['all'], 25000)

  if (loading) return <AdminDashboardSkeleton />

  if (error || !data) {
    return (
      <div className="state-box">
        <h3>Unable to load dashboard</h3>
        <p>{error}</p>
        <button type="button" className="btn btn-primary" onClick={loadDashboard}>
          <RefreshCw size={15} /> Retry
        </button>
      </div>
    )
  }

  const m = data.metrics || {}
  const dailySales = data.daily_sales || []
  const monthlySales = data.monthly_sales || []
  const bestSelling = data.best_selling_vegetables || []
  const statusBreakdown = data.order_status_breakdown || []
  const recentOrders = data.recent_orders || []
  const recentCustomers = data.recent_customers || []
  const lowStockItems = data.low_stock_items || []

  const maxDailyVal = Math.max(
    1,
    ...dailySales.map((d) => Number(salesMetric === 'revenue' ? d.revenue : d.orders) || 0)
  )
  const maxMonthlyRevenue = Math.max(1, ...monthlySales.map((x) => Number(x.revenue || 0)))
  const maxUnits = Math.max(1, ...bestSelling.map((x) => Number(x.units_sold || 0)))

  const kpis = [
    {
      label: 'Total Customers',
      value: m.total_customers ?? 0,
      sub: 'Registered customer accounts',
      indicator: '',
      tone: '',
      icon: Users,
    },
    {
      label: 'Total Products',
      value: m.total_products ?? 0,
      sub: 'Active & catalog produce SKUs',
      indicator: '',
      tone: '',
      icon: ShoppingBasket,
    },
    {
      label: 'Total Categories',
      value: m.total_categories ?? 0,
      sub: 'Storefront vegetable aisles',
      indicator: 'info',
      tone: 'info',
      icon: FolderTree,
    },
    {
      label: 'Total Orders',
      value: m.total_orders ?? 0,
      sub: 'All recorded store orders',
      indicator: 'info',
      tone: 'info',
      icon: Package,
    },
    {
      label: 'Pending Orders',
      value: m.pending_orders ?? 0,
      sub: 'Awaiting confirmation',
      indicator: (m.pending_orders ?? 0) > 0 ? 'warning' : '',
      tone: 'cream',
      icon: Clock,
    },
    {
      label: 'Confirmed Orders',
      value: m.confirmed_orders ?? 0,
      sub: `${m.processing_orders ?? 0} processing / packed`,
      indicator: 'info',
      tone: 'info',
      icon: PackageCheck,
    },
    {
      label: 'Shipped Orders',
      value: m.shipped_orders ?? 0,
      sub: 'In transit & out for delivery',
      indicator: '',
      tone: '',
      icon: Truck,
    },
    {
      label: 'Delivered Orders',
      value: m.delivered_orders ?? m.completed_orders ?? 0,
      sub: 'Successfully delivered',
      indicator: '',
      tone: '',
      icon: CheckCircle2,
    },
    {
      label: 'Cancelled Orders',
      value: m.cancelled_orders ?? 0,
      sub: 'Cancelled / refunded orders',
      indicator: (m.cancelled_orders ?? 0) > 0 ? 'danger' : '',
      tone: 'danger',
      icon: XCircle,
    },
    {
      label: 'Total Revenue',
      value: formatINR(m.total_revenue ?? 0),
      sub: 'Excluding cancelled orders',
      indicator: '',
      tone: 'cream',
      icon: IndianRupee,
    },
    {
      label: 'Low Stock Products',
      value: m.low_stock_products ?? 0,
      sub: '1 to 10 units remaining',
      indicator: (m.low_stock_products ?? 0) > 0 ? 'warning' : '',
      tone: 'cream',
      icon: AlertTriangle,
    },
    {
      label: 'Out of Stock',
      value: m.out_of_stock_products ?? 0,
      sub: 'Zero stock or unavailable',
      indicator: (m.out_of_stock_products ?? 0) > 0 ? 'danger' : '',
      tone: 'danger',
      icon: AlertTriangle,
    },
  ]

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <span className="section-eyebrow">Admin Overview</span>
          <h1>FreshVeg Store Dashboard</h1>
          <p>Live store performance, inventory alerts, and order fulfillment from MongoDB.</p>
        </div>

        <div className="admin-page-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={loadDashboard}>
            <RefreshCw size={15} /> Refresh
          </button>
          <Link to="/admin/products" className="btn btn-primary btn-sm">
            <Plus size={15} /> Add Product
          </Link>
        </div>
      </div>

      {/* 6 Summary Cards */}
      <div className="admin-kpi-grid">
        {kpis.map((kpi) => {
          const Icon = kpi.icon
          return (
            <div key={kpi.label} className="admin-kpi-card">
              <div className={`admin-kpi-icon ${kpi.tone}`}>
                <Icon size={22} />
              </div>
              <div className="admin-kpi-body">
                <span className="admin-kpi-label">{kpi.label}</span>
                <div className="admin-kpi-value">{kpi.value}</div>
                <div className="admin-kpi-sub">
                  <span className={`kpi-indicator ${kpi.indicator}`} />
                  <span>{kpi.sub}</span>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Row 1 Charts: Sales Overview (14 Days) & Monthly Revenue */}
      <div className="admin-charts-grid equal">
        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>Sales Overview (Last 14 Days)</h3>
              <span className="chart-card-sub">
                {hoveredDay
                  ? `${hoveredDay.label}: ${formatINR(hoveredDay.revenue)} (${hoveredDay.orders} orders)`
                  : 'Hover a day bar to inspect daily activity'}
              </span>
            </div>
            <div className="chart-tab-pills">
              <button
                type="button"
                className={`chart-tab-btn ${salesMetric === 'revenue' ? 'active' : ''}`}
                onClick={() => setSalesMetric('revenue')}
              >
                Revenue
              </button>
              <button
                type="button"
                className={`chart-tab-btn ${salesMetric === 'orders' ? 'active' : ''}`}
                onClick={() => setSalesMetric('orders')}
              >
                Orders
              </button>
            </div>
          </div>

          <div className="bar-chart" style={{ gap: 6 }}>
            {dailySales.map((day, idx) => {
              const val = Number(salesMetric === 'revenue' ? day.revenue : day.orders) || 0
              const pct = val === 0 ? 4 : Math.max(8, Math.round((val / maxDailyVal) * 100))
              return (
                <div
                  key={day.date}
                  className="bar-col"
                  onMouseEnter={() => setHoveredDay(day)}
                  onMouseLeave={() => setHoveredDay(null)}
                >
                  <div
                    className="bar-fill"
                    style={{
                      height: `${pct}%`,
                      opacity: val === 0 ? 0.25 : 1,
                    }}
                    title={`${day.label}: ${formatINR(day.revenue)} (${day.orders} orders)`}
                  />
                  <span className="bar-label" style={{ fontSize: 10 }}>
                    {idx % 2 === 0 ? day.label.split(' ')[0] : ''}
                  </span>
                </div>
              )
            })}
          </div>
        </div>

        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>Monthly Revenue</h3>
              <span className="chart-card-sub">
                {hoveredMonth
                  ? `${hoveredMonth.month}: ${formatINR(hoveredMonth.revenue)} (${hoveredMonth.orders} orders)`
                  : 'Last 6 months revenue trend'}
              </span>
            </div>
            <Link to="/admin/reports" className="btn btn-outline btn-sm">
              Full Reports
            </Link>
          </div>

          <div className="bar-chart">
            {monthlySales.map((item) => {
              const rev = Number(item.revenue || 0)
              const pct = rev === 0 ? 4 : Math.max(8, Math.round((rev / maxMonthlyRevenue) * 100))
              return (
                <div
                  key={item.month}
                  className="bar-col"
                  onMouseEnter={() => setHoveredMonth(item)}
                  onMouseLeave={() => setHoveredMonth(null)}
                >
                  <span className="bar-val">{rev > 0 ? formatINR(rev) : '₹0'}</span>
                  <div
                    className="bar-fill"
                    style={{ height: `${pct}%`, opacity: rev === 0 ? 0.25 : 1 }}
                  />
                  <span className="bar-label">{item.month.split(' ')[0]}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Row 2 Charts: Order Status Distribution & Best-Selling Products */}
      <div className="admin-charts-grid equal">
        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>Order Status Distribution</h3>
              <span className="chart-card-sub">Breakdown across fulfillment stages</span>
            </div>
            <Link to="/admin/orders" className="btn btn-outline btn-sm">
              Orders <ArrowRight size={14} />
            </Link>
          </div>
          <StatusDonutChart breakdown={statusBreakdown} />
        </div>

        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>Best-Selling Products</h3>
              <span className="chart-card-sub">Top vegetables by units sold</span>
            </div>
          </div>
          {bestSelling.length === 0 ? (
            <div className="state-box" style={{ padding: '28px 16px' }}>
              <p style={{ margin: 0 }}>No completed product sales recorded yet.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {bestSelling.map((prod) => {
                const pct = Math.max(8, Math.round((prod.units_sold / maxUnits) * 100))
                return (
                  <div key={prod.product_id}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 13,
                        marginBottom: 5,
                      }}
                    >
                      <strong>{prod.name}</strong>
                      <span style={{ color: 'var(--fv-text-muted)' }}>
                        {prod.units_sold} units • <strong>{formatINR(prod.revenue)}</strong>
                      </span>
                    </div>
                    <div
                      style={{
                        height: 9,
                        borderRadius: 999,
                        background: '#edf3ed',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background: 'linear-gradient(90deg, var(--fv-primary), var(--fv-secondary))',
                        }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Recent Orders & Low-Stock Products */}
      <div className="admin-charts-grid equal">
        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>Recent Orders</h3>
              <span className="chart-card-sub">Latest customer checkouts</span>
            </div>
            <Link to="/admin/orders" className="btn btn-outline btn-sm">
              View All
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <div className="state-box" style={{ padding: '28px 16px' }}>
              <p style={{ margin: 0 }}>No orders placed yet.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {recentOrders.map((ord) => (
                <div key={ord.id} className="admin-list-row">
                  <div>
                    <strong style={{ fontSize: 14 }}>{ord.order_number}</strong>
                    <div style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                      {ord.customer_name} • {formatDate(ord.created_at)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 700, color: 'var(--fv-primary)', fontSize: 14 }}>
                      {formatINR(ord.total_amount)}
                    </div>
                    <span className={`badge ${getStatusBadgeClass(ord.order_status)}`}>
                      {ord.order_status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>Low-Stock Products</h3>
              <span className="chart-card-sub">Items with ≤ 10 units or unavailable</span>
            </div>
            <Link to="/admin/inventory" className="btn btn-outline btn-sm">
              Restock <ArrowRight size={14} />
            </Link>
          </div>
          {lowStockItems.length === 0 ? (
            <div className="state-box" style={{ padding: '28px 16px' }}>
              <CheckCircle2 size={28} color="#198754" style={{ margin: '0 auto 8px' }} />
              <p style={{ margin: 0 }}>All produce stock levels look healthy.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {lowStockItems.map((item) => (
                <div key={item.id} className="admin-list-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img
                      src={resolveImageUrl(item.image)}
                      alt={item.name}
                      style={{ width: 40, height: 36, objectFit: 'cover', borderRadius: 8 }}
                    />
                    <div>
                      <strong style={{ fontSize: 14 }}>{item.name}</strong>
                      <div style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                        {item.category_name} • {formatINR(item.price)} / {item.unit}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`badge ${
                      item.stock_quantity === 0 ? 'badge-danger' : 'badge-warning'
                    }`}
                  >
                    <AlertTriangle size={12} />
                    {item.stock_quantity === 0 ? 'Out of stock' : `${item.stock_quantity} left`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Customer Registrations */}
      <div className="admin-panel" style={{ marginTop: 20 }}>
        <div className="admin-panel-head">
          <div>
            <h3>Recent Customer Registrations</h3>
            <p>Latest verified customer accounts</p>
          </div>
          <Link to="/admin/customers" className="btn btn-outline btn-sm">
            Manage Customers <ArrowRight size={14} />
          </Link>
        </div>
        {recentCustomers.length === 0 ? (
          <p style={{ color: 'var(--fv-text-muted)' }}>No customer registrations yet.</p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
            {recentCustomers.map((cust) => (
              <div key={cust.id} className="admin-list-row">
                <div>
                  <strong style={{ fontSize: 14 }}>{cust.full_name}</strong>
                  <div style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                    {cust.email} • @{cust.username}
                  </div>
                </div>
                <span className={`badge ${cust.is_active ? 'badge-green' : 'badge-danger'}`}>
                  {formatDate(cust.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
