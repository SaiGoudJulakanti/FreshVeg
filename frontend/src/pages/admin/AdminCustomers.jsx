import { useCallback, useEffect, useMemo, useState } from 'react'
import { Edit3, Eye, Search, UserCheck, Users, UserX } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import ConfirmDialog from '../../components/ConfirmDialog'
import Modal from '../../components/Modal'
import Pagination from '../../components/Pagination'
import { TableSkeleton } from '../../components/Skeleton'
import { useToast } from '../../context/ToastContext'
import { useDebounce } from '../../hooks/useDebounce'
import { adminService } from '../../services/adminService'
import {
  formatDate,
  formatINR,
  getErrorMessage,
  getStatusBadgeClass,
} from '../../utils/formatters'

const PAGE_SIZE = 10

export default function AdminCustomers() {
  const { showToast } = useToast()
  const [searchParams] = useSearchParams()
  const [customers, setCustomers] = useState([])
  const [search, setSearch] = useState(searchParams.get('search') || '')
  const [statusFilter, setStatusFilter] = useState('all')
  const [page, setPage] = useState(1)

  useEffect(() => {
    const q = searchParams.get('search') || ''
    setSearch(q)
    setPage(1)
  }, [searchParams])
  const debouncedSearch = useDebounce(search, 300)

  const [loading, setLoading] = useState(true)
  const [detail, setDetail] = useState(null)
  const [editTarget, setEditTarget] = useState(null)
  const [editForm, setEditForm] = useState({
    full_name: '',
    phone: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
  })
  const [savingEdit, setSavingEdit] = useState(false)
  const [toggleTarget, setToggleTarget] = useState(null)
  const [toggling, setToggling] = useState(false)

  const loadCustomers = useCallback(async () => {
    setLoading(true)
    try {
      const res = await adminService.getCustomers({
        search: debouncedSearch.trim() || undefined,
      })
      setCustomers(res.customers || [])
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to fetch customers.'), 'error')
    } finally {
      setLoading(false)
    }
  }, [debouncedSearch, showToast])

  useEffect(() => {
    loadCustomers()
  }, [loadCustomers])

  const filteredCustomers = useMemo(() => {
    if (statusFilter === 'active') return customers.filter((c) => c.is_active)
    if (statusFilter === 'inactive') return customers.filter((c) => !c.is_active)
    return customers
  }, [customers, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedCustomers = filteredCustomers.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  )

  async function handleConfirmToggle() {
    if (!toggleTarget) return
    setToggling(true)
    try {
      const res = await adminService.toggleCustomerStatus(
        toggleTarget.id,
        !toggleTarget.is_active
      )
      setCustomers((prev) =>
        prev.map((c) => (c.id === toggleTarget.id ? { ...c, is_active: res.is_active } : c))
      )
      showToast(res.message, 'success')
      setToggleTarget(null)
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setToggling(false)
    }
  }

  async function openDetails(custId) {
    try {
      const res = await adminService.getCustomerById(custId)
      setDetail(res)
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    }
  }

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <span className="section-eyebrow">Accounts</span>
          <h1>Customer Management</h1>
          <p>Search registered customers, review order history, and manage account access.</p>
        </div>
      </div>

      <div className="admin-toolbar">
        <div className="admin-toolbar-filters">
          <div className="admin-search-wrap">
            <Search size={16} />
            <input
              type="search"
              className="form-input"
              placeholder="Search name, email, username, phone..."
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
            aria-label="Filter by account status"
          >
            <option value="all">All Accounts</option>
            <option value="active">Active Only</option>
            <option value="inactive">Deactivated Only</option>
          </select>
        </div>

        <span style={{ fontSize: 13, color: 'var(--fv-text-muted)', fontWeight: 600 }}>
          {filteredCustomers.length} customer{filteredCustomers.length === 1 ? '' : 's'}
        </span>
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={8} />
      ) : pagedCustomers.length === 0 ? (
        <div className="state-box">
          <Users size={40} color="#198754" style={{ margin: '0 auto' }} />
          <h3>No customers found</h3>
          <p>No registered customers match your search or status filter.</p>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Registration Date</th>
                  <th>Total Orders</th>
                  <th>Total Spent</th>
                  <th>Account Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedCustomers.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.full_name}</strong>
                      <div style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                        @{c.username}
                      </div>
                    </td>
                    <td style={{ fontSize: 13 }}>{c.email}</td>
                    <td style={{ fontSize: 13 }}>{c.phone || '—'}</td>
                    <td style={{ fontSize: 13, whiteSpace: 'nowrap' }}>
                      {formatDate(c.created_at)}
                    </td>
                    <td>
                      <strong>{c.order_count}</strong>
                    </td>
                    <td>
                      <strong style={{ color: 'var(--fv-primary)' }}>
                        {formatINR(c.total_spent)}
                      </strong>
                    </td>
                    <td>
                      <span className={`badge ${c.is_active ? 'badge-green' : 'badge-danger'}`}>
                        {c.is_active ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => openDetails(c.id)}
                        >
                          <Eye size={14} /> Details
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={async () => {
                            try {
                              const res = await adminService.getCustomerById(c.id)
                              const cust = res.customer
                              setEditTarget(cust)
                              setEditForm({
                                full_name: cust.full_name || '',
                                phone: cust.phone || '',
                                address: cust.address || '',
                                city: cust.city || '',
                                state: cust.state || '',
                                pincode: cust.pincode || '',
                              })
                            } catch (err) {
                              showToast(getErrorMessage(err), 'error')
                            }
                          }}
                        >
                          <Edit3 size={14} /> Edit
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${c.is_active ? 'btn-danger' : 'btn-primary'}`}
                          onClick={() => setToggleTarget(c)}
                        >
                          {c.is_active ? (
                            <>
                              <UserX size={14} /> Deactivate
                            </>
                          ) : (
                            <>
                              <UserCheck size={14} /> Activate
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {/* Customer Details Modal */}
      <Modal
        isOpen={Boolean(detail)}
        title={detail?.customer?.full_name || 'Customer Details'}
        onClose={() => setDetail(null)}
        maxWidth={640}
      >
        {detail && (
          <div>
            <div
              style={{
                background: '#fafbf7',
                border: '1px solid #e4ece5',
                padding: 14,
                borderRadius: 12,
                marginBottom: 16,
                fontSize: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div>
                <strong>Email:</strong> {detail.customer.email} • <strong>Phone:</strong>{' '}
                {detail.customer.phone}
              </div>
              <div>
                <strong>Saved Address:</strong>{' '}
                {detail.customer.address
                  ? `${detail.customer.address}, ${detail.customer.city}, ${detail.customer.state} - ${detail.customer.pincode}`
                  : 'Not saved yet'}
              </div>
              <div>
                <strong>Registered On:</strong> {formatDate(detail.customer.created_at)}
              </div>
            </div>

            <h4 style={{ marginBottom: 10 }}>Order History ({detail.orders?.length || 0})</h4>
            {detail.orders?.length === 0 ? (
              <p style={{ fontSize: 14, color: 'var(--fv-text-muted)' }}>
                This customer has not placed any orders yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {detail.orders.map((ord) => (
                  <div key={ord.id} className="admin-list-row">
                    <div>
                      <strong>{ord.order_number}</strong>
                      <div style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                        {formatDate(ord.created_at)} • {(ord.items || []).length} item(s)
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className={`badge ${getStatusBadgeClass(ord.order_status)}`}>
                        {ord.order_status}
                      </span>
                      <strong>{formatINR(ord.total_amount)}</strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Edit Permitted Customer Info Modal */}
      <Modal
        isOpen={Boolean(editTarget)}
        title={`Edit Customer: ${editTarget?.full_name || ''}`}
        onClose={() => setEditTarget(null)}
        maxWidth={540}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!editTarget) return
            setSavingEdit(true)
            try {
              await adminService.updateCustomer(editTarget.id, editForm)
              showToast('Customer details updated.', 'success')
              setEditTarget(null)
              await loadCustomers()
            } catch (err) {
              showToast(getErrorMessage(err, 'Failed to update customer.'), 'error')
            } finally {
              setSavingEdit(false)
            }
          }}
        >
          <div className="form-field">
            <label htmlFor="ec_name">Full Name *</label>
            <input
              id="ec_name"
              className="form-input"
              value={editForm.full_name}
              onChange={(e) => setEditForm((f) => ({ ...f, full_name: e.target.value }))}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="ec_phone">Mobile Number *</label>
            <input
              id="ec_phone"
              className="form-input"
              value={editForm.phone}
              onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="ec_addr">Delivery Address</label>
            <input
              id="ec_addr"
              className="form-input"
              value={editForm.address}
              onChange={(e) => setEditForm((f) => ({ ...f, address: e.target.value }))}
            />
          </div>
          <div className="grid-3">
            <div className="form-field">
              <label htmlFor="ec_city">City</label>
              <input
                id="ec_city"
                className="form-input"
                value={editForm.city}
                onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label htmlFor="ec_state">State</label>
              <input
                id="ec_state"
                className="form-input"
                value={editForm.state}
                onChange={(e) => setEditForm((f) => ({ ...f, state: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label htmlFor="ec_pin">PIN Code</label>
              <input
                id="ec_pin"
                className="form-input"
                value={editForm.pincode}
                onChange={(e) => setEditForm((f) => ({ ...f, pincode: e.target.value }))}
              />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn btn-outline" onClick={() => setEditTarget(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={savingEdit}>
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(toggleTarget)}
        title={toggleTarget?.is_active ? 'Deactivate Customer' : 'Activate Customer'}
        message={
          toggleTarget?.is_active
            ? `Deactivate ${toggleTarget?.full_name}'s account? They will not be able to log in until reactivated.`
            : `Reactivate ${toggleTarget?.full_name}'s account so they can sign in and place orders again?`
        }
        confirmLabel={toggleTarget?.is_active ? 'Deactivate' : 'Activate'}
        tone={toggleTarget?.is_active ? 'danger' : 'primary'}
        loading={toggling}
        onConfirm={handleConfirmToggle}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  )
}
