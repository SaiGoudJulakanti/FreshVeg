import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Boxes, Check, CheckCircle2, Download, History, PackageCheck, Search, XCircle } from 'lucide-react'
import Pagination from '../../components/Pagination'
import { TableSkeleton } from '../../components/Skeleton'
import { useToast } from '../../context/ToastContext'
import { adminService } from '../../services/adminService'
import { productService } from '../../services/productService'
import { formatDateTime, formatINR, getErrorMessage, resolveImageUrl } from '../../utils/formatters'

const PAGE_SIZE = 10

export default function AdminInventory() {
  const { showToast } = useToast()
  const [inventory, setInventory] = useState([])
  const [logs, setLogs] = useState([])
  const [summary, setSummary] = useState({})
  const [stockDrafts, setStockDrafts] = useState({})
  const [savingId, setSavingId] = useState('')
  const [loading, setLoading] = useState(true)

  const [search, setSearch] = useState('')
  const [stockFilter, setStockFilter] = useState('all')
  const [page, setPage] = useState(1)

  const loadInventory = useCallback(async () => {
    setLoading(true)
    try {
      const res = await adminService.getInventory()
      const items = res.inventory || []
      setInventory(items)
      setLogs(res.logs || [])
      setSummary(res.summary || {})
      const drafts = {}
      items.forEach((p) => {
        drafts[p.id] = p.stock_quantity
      })
      setStockDrafts(drafts)
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load inventory.'), 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    loadInventory()
  }, [loadInventory])

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return inventory.filter((item) => {
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.category_name || '').toLowerCase().includes(q)
      if (!matchesSearch) return false
      if (stockFilter === 'low') return item.stock_quantity > 0 && item.stock_quantity <= 10
      if (stockFilter === 'out') return item.stock_quantity === 0
      return true
    })
  }, [inventory, search, stockFilter])

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedItems = filteredItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const healthyCount = Math.max(
    0,
    (summary.total_skus ?? 0) - (summary.low_stock_count ?? 0) - (summary.out_of_stock_count ?? 0)
  )

  async function handleStockSave(productId) {
    const qty = Number(stockDrafts[productId])
    if (Number.isNaN(qty) || qty < 0 || !Number.isInteger(qty)) {
      showToast('Enter a valid non-negative whole number for stock quantity.', 'warning')
      return
    }
    setSavingId(productId)
    try {
      await productService.update(productId, { stock_quantity: qty, is_available: qty > 0 })
      showToast('Inventory stock updated in MongoDB.', 'success')
      await loadInventory()
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setSavingId('')
    }
  }

  function handleExportInventory() {
    const rows = [
      ['Product Name', 'Category', 'Price (INR)', 'Unit', 'Stock Qty', 'Available'],
      ...inventory.map((i) => [
        `"${String(i.name).replace(/"/g, '""')}"`,
        `"${String(i.category_name).replace(/"/g, '""')}"`,
        i.price,
        i.unit,
        i.stock_quantity,
        i.is_available ? 'Yes' : 'No',
      ]),
    ]
    const csv = rows.map((r) => r.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `freshveg-inventory-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <span className="section-eyebrow">Warehouse</span>
          <h1>Inventory Management</h1>
          <p>Track current stock levels, resolve low-stock alerts, and restock out-of-stock produce.</p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={handleExportInventory}>
          <Download size={15} /> Export Inventory CSV
        </button>
      </div>

      {/* 4 Summary Cards */}
      <div className="admin-kpi-grid four-col">
        <div className="admin-kpi-card">
          <div className="admin-kpi-icon">
            <PackageCheck size={22} />
          </div>
          <div className="admin-kpi-body">
            <span className="admin-kpi-label">Total SKUs</span>
            <div className="admin-kpi-value">{summary.total_skus ?? 0}</div>
            <div className="admin-kpi-sub">
              <span className="kpi-indicator" />
              <span>Active &amp; archived items</span>
            </div>
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-icon">
            <CheckCircle2 size={22} />
          </div>
          <div className="admin-kpi-body">
            <span className="admin-kpi-label">Healthy Stock</span>
            <div className="admin-kpi-value">{healthyCount}</div>
            <div className="admin-kpi-sub">
              <span className="kpi-indicator" />
              <span>Above 10 units</span>
            </div>
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-icon cream">
            <AlertTriangle size={22} />
          </div>
          <div className="admin-kpi-body">
            <span className="admin-kpi-label">Low Stock Alerts</span>
            <div className="admin-kpi-value">{summary.low_stock_count ?? 0}</div>
            <div className="admin-kpi-sub">
              <span className="kpi-indicator warning" />
              <span>1–10 units remaining</span>
            </div>
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-icon danger">
            <XCircle size={22} />
          </div>
          <div className="admin-kpi-body">
            <span className="admin-kpi-label">Out of Stock</span>
            <div className="admin-kpi-value">{summary.out_of_stock_count ?? 0}</div>
            <div className="admin-kpi-sub">
              <span className="kpi-indicator danger" />
              <span>0 units remaining</span>
            </div>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="admin-toolbar">
        <div className="admin-toolbar-filters">
          <div className="admin-search-wrap">
            <Search size={16} />
            <input
              type="search"
              className="form-input"
              placeholder="Search product or category..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
            />
          </div>

          <div className="chart-tab-pills">
            {[
              { id: 'all', label: 'All Items' },
              { id: 'low', label: 'Low Stock' },
              { id: 'out', label: 'Out of Stock' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`chart-tab-btn ${stockFilter === tab.id ? 'active' : ''}`}
                onClick={() => {
                  setStockFilter(tab.id)
                  setPage(1)
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <span style={{ fontSize: 13, color: 'var(--fv-text-muted)', fontWeight: 600 }}>
          {filteredItems.length} item{filteredItems.length === 1 ? '' : 's'}
        </span>
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : pagedItems.length === 0 ? (
        <div className="state-box">
          <Boxes size={40} color="#198754" style={{ margin: '0 auto' }} />
          <h3>No inventory items match this view</h3>
          <p>Switch filter tabs or clear the search box to see all products.</p>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Stock Status</th>
                  <th>Stock Quantity</th>
                  <th style={{ textAlign: 'right' }}>Update</th>
                </tr>
              </thead>
              <tbody>
                {pagedItems.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <img
                          src={resolveImageUrl(item.image)}
                          alt={item.name}
                          style={{
                            width: 44,
                            height: 38,
                            objectFit: 'cover',
                            borderRadius: 8,
                            border: '1px solid #e4ece5',
                          }}
                        />
                        <div>
                          <strong>{item.name}</strong>
                          <div style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                            per {item.unit}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>{item.category_name}</td>
                    <td>{formatINR(item.price)}</td>
                    <td>
                      <span
                        className={`badge ${
                          item.stock_quantity === 0
                            ? 'badge-danger'
                            : item.stock_quantity <= 10
                            ? 'badge-warning'
                            : 'badge-green'
                        }`}
                      >
                        {item.stock_quantity === 0
                          ? 'Out of Stock'
                          : item.stock_quantity <= 10
                          ? 'Low Stock'
                          : 'Healthy'}
                      </span>
                    </td>
                    <td style={{ width: 145 }}>
                      <input
                        type="number"
                        min="0"
                        className="form-input"
                        style={{ padding: '7px 10px' }}
                        value={stockDrafts[item.id] ?? 0}
                        onChange={(e) =>
                          setStockDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        aria-label={`Stock quantity for ${item.name}`}
                      />
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={savingId === item.id}
                        onClick={() => handleStockSave(item.id)}
                      >
                        <Check size={14} />
                        {savingId === item.id ? 'Saving...' : 'Save Stock'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {/* Stock Adjustment History Logs */}
      <div className="admin-panel" style={{ marginTop: 24 }}>
        <div className="admin-panel-head">
          <div>
            <h3>
              <History size={16} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />
              Stock Adjustment History
            </h3>
            <p>
              Total Stock Units: <strong>{summary.total_stock_units ?? 0}</strong> • Est. Inventory Value:{' '}
              <strong>{formatINR(summary.inventory_value ?? 0)}</strong>
            </p>
          </div>
        </div>

        {logs.length === 0 ? (
          <p style={{ color: 'var(--fv-text-muted)', margin: 0 }}>
            No stock changes recorded yet. Updates from orders, cancellations, and manual restocks appear here.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date &amp; Time</th>
                  <th>Product</th>
                  <th>Previous</th>
                  <th>Change</th>
                  <th>New Stock</th>
                  <th>Reason</th>
                  <th>Actor</th>
                </tr>
              </thead>
              <tbody>
                {logs.slice(0, 15).map((log) => {
                  const prevStock = log.previous_stock ?? log.previous_quantity ?? 0
                  const newStock = log.new_stock ?? log.new_quantity ?? 0
                  const delta = log.change ?? log.delta ?? 0
                  return (
                    <tr key={log.id}>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{formatDateTime(log.created_at)}</td>
                      <td><strong>{log.product_name}</strong></td>
                      <td>{prevStock}</td>
                      <td>
                        <span className={`badge ${delta >= 0 ? 'badge-green' : 'badge-warning'}`}>
                          {delta >= 0 ? `+${delta}` : delta}
                        </span>
                      </td>
                      <td><strong>{newStock}</strong></td>
                      <td style={{ fontSize: 13 }}>{log.reason}</td>
                      <td style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>{log.actor}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
