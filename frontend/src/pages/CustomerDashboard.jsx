import { useCallback, useEffect, useState } from 'react'
import {
  Bell,
  Edit3,
  Heart,
  HelpCircle,
  Lock,
  LogOut,
  MapPin,
  Package,
  Plus,
  Save,
  ShoppingBag,
  Trash2,
  Truck,
  User,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import LoadingSpinner from '../components/LoadingSpinner'
import Modal from '../components/Modal'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { useWishlist } from '../context/WishlistContext'
import { useLiveSync } from '../hooks/useLiveSync'
import { authService } from '../services/authService'
import { customerPortalService } from '../services/customerPortalService'
import { orderService } from '../services/orderService'
import { formatDate, formatINR, getErrorMessage, getStatusBadgeClass, resolveImageUrl } from '../utils/formatters'

const BLANK_ADDR = {
  label: 'Home',
  full_name: '',
  phone: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
  is_default: false,
}

export default function CustomerDashboard() {
  const { user, updateUserLocal, logout } = useAuth()
  const { addToCart } = useCart()
  const { wishlistItems } = useWishlist()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [orders, setOrders] = useState([])
  const [addresses, setAddresses] = useState([])
  const [availableOffers, setAvailableOffers] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [profileForm, setProfileForm] = useState({
    full_name: user?.full_name || '',
    username: user?.username || '',
    phone: user?.phone || '',
  })

  // Delivery Address Modal state
  const [addrModalOpen, setAddrModalOpen] = useState(false)
  const [editingAddrId, setEditingAddrId] = useState(null)
  const [addrForm, setAddrForm] = useState(BLANK_ADDR)
  const [savingAddr, setSavingAddr] = useState(false)

  const loadAccountData = useCallback(async () => {
    try {
      const [ordRes, addrRes, offRes] = await Promise.all([
        orderService.list({ page_size: 20 }),
        customerPortalService.getAddresses(),
        customerPortalService.getOffers().catch(() => ({ coupons: [] })),
      ])
      setOrders(ordRes.orders || [])
      setAddresses(addrRes.addresses || [])
      setAvailableOffers((offRes.coupons || []).slice(0, 4))
    } catch {
      // keep silent defaults
    } finally {
      setLoading(false)
    }
  }, [])

  useLiveSync(loadAccountData, ['orders', 'offers', 'coupons'], 25000)

  useEffect(() => {
    if (user) {
      setProfileForm({
        full_name: user.full_name || '',
        username: user.username || '',
        phone: user.phone || '',
      })
    }
  }, [user])

  useEffect(() => {
    loadAccountData()
  }, [loadAccountData])

  const totalOrders = orders.length
  const pendingOrders = orders.filter((o) =>
    ['Pending', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery'].includes(
      o.order_status
    )
  ).length
  const completedOrders = orders.filter((o) => o.order_status === 'Delivered').length
  const totalSpent = orders
    .filter((o) => o.order_status !== 'Cancelled')
    .reduce((sum, o) => sum + Number(o.total_amount || 0), 0)

  async function handleProfileSave(e) {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await authService.updateProfile(profileForm)
      updateUserLocal(res.user)
      showToast('Account profile updated successfully.', 'success')
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to update profile.'), 'error')
    } finally {
      setSaving(false)
    }
  }

  function openNewAddress() {
    setEditingAddrId(null)
    setAddrForm({
      ...BLANK_ADDR,
      full_name: user?.full_name || '',
      phone: user?.phone || '',
      is_default: addresses.length === 0,
    })
    setAddrModalOpen(true)
  }

  function openEditAddress(addr) {
    setEditingAddrId(addr.id)
    setAddrForm({
      label: addr.label || 'Home',
      full_name: addr.full_name || '',
      phone: addr.phone || '',
      address: addr.address || '',
      city: addr.city || '',
      state: addr.state || '',
      pincode: addr.pincode || '',
      is_default: Boolean(addr.is_default),
    })
    setAddrModalOpen(true)
  }

  async function handleSaveAddress(e) {
    e.preventDefault()
    setSavingAddr(true)
    try {
      if (editingAddrId) {
        await customerPortalService.updateAddress(editingAddrId, addrForm)
        showToast('Delivery address updated.', 'success')
      } else {
        await customerPortalService.createAddress(addrForm)
        showToast('Delivery address added.', 'success')
      }
      setAddrModalOpen(false)
      const addrRes = await customerPortalService.getAddresses()
      setAddresses(addrRes.addresses || [])
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not save address.'), 'error')
    } finally {
      setSavingAddr(false)
    }
  }

  async function handleDeleteAddress(id) {
    try {
      await customerPortalService.deleteAddress(id)
      setAddresses((prev) => prev.filter((a) => a.id !== id))
      showToast('Address removed.', 'info')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    }
  }

  function handleLogout() {
    logout()
    showToast('Logged out successfully.', 'info')
    navigate('/')
  }

  return (
    <section className="page-section">
      <div className="container">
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
            <span className="section-eyebrow">My Account</span>
            <h1>Welcome back, {user?.full_name}!</h1>
            <p>Manage personal details, username, saved addresses, and track your orders.</p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link to="/shop" className="btn btn-primary btn-sm">
              <ShoppingBag size={15} /> Shop Produce
            </Link>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleLogout}>
              <LogOut size={15} /> Logout
            </button>
          </div>
        </div>

        {/* Account Shortcuts */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 22 }}>
          <Link to="/orders" className="btn btn-outline btn-sm">
            <Package size={14} /> My Orders
          </Link>
          <Link to="/wishlist" className="btn btn-outline btn-sm">
            <Heart size={14} /> Wishlist
          </Link>
          <Link to="/notifications" className="btn btn-outline btn-sm">
            <Bell size={14} /> Notifications
          </Link>
          <Link to="/support" className="btn btn-outline btn-sm">
            <HelpCircle size={14} /> Customer Support
          </Link>
          <Link to="/reset-password" className="btn btn-outline btn-sm">
            <Lock size={14} /> Change Password
          </Link>
        </div>

        {/* Summary Stats */}
        <div className="stats-row">
          <div className="stat-card">
            <div className="stat-icon">
              <Package size={22} />
            </div>
            <div>
              <small style={{ color: 'var(--fv-text-muted)' }}>Total Orders</small>
              <h3 style={{ fontSize: 24 }}>{totalOrders}</h3>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon">
              <Truck size={22} />
            </div>
            <div>
              <small style={{ color: 'var(--fv-text-muted)' }}>Pending Orders</small>
              <h3 style={{ fontSize: 24 }}>{pendingOrders}</h3>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon">
              <User size={22} />
            </div>
            <div>
              <small style={{ color: 'var(--fv-text-muted)' }}>Completed Orders</small>
              <h3 style={{ fontSize: 24 }}>{completedOrders}</h3>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon">
              <MapPin size={22} />
            </div>
            <div>
              <small style={{ color: 'var(--fv-text-muted)' }}>Total Spent</small>
              <h3 style={{ fontSize: 24 }}>{formatINR(totalSpent)}</h3>
            </div>
          </div>
        </div>

        <div className="two-col-layout">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {/* Recent Orders */}
            <div className="card" style={{ padding: 24 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 18,
                }}
              >
                <h2 style={{ fontSize: 20 }}>Recent Orders</h2>
                <Link to="/orders" className="btn btn-outline btn-sm">
                  View All Orders
                </Link>
              </div>

              {loading ? (
                <LoadingSpinner message="Loading your order history..." />
              ) : orders.length === 0 ? (
                <div className="state-box">
                  <h3>No orders yet</h3>
                  <p>Place your first fresh produce order today!</p>
                  <Link to="/shop" className="btn btn-primary btn-sm">
                    Start Shopping
                  </Link>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {orders.slice(0, 5).map((order) => (
                    <div
                      key={order.id}
                      style={{
                        border: '1px solid var(--fv-border)',
                        borderRadius: 12,
                        padding: 16,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 12,
                      }}
                    >
                      <div>
                        <strong style={{ display: 'block', fontSize: 15 }}>
                          {order.order_number}
                        </strong>
                        <small style={{ color: 'var(--fv-text-muted)' }}>
                          {formatDate(order.created_at)} • {order.items?.length || 0} item(s)
                        </small>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <span className={`badge ${getStatusBadgeClass(order.order_status)}`}>
                          {order.order_status}
                        </span>
                        <strong style={{ color: 'var(--fv-primary)' }}>
                          {formatINR(order.total_amount)}
                        </strong>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Wishlist Products Preview */}
            <div className="card" style={{ padding: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h2 style={{ fontSize: 20 }}>Wishlist Products ({wishlistItems.length})</h2>
                <Link to="/wishlist" className="btn btn-outline btn-sm">
                  View Wishlist
                </Link>
              </div>
              {wishlistItems.length === 0 ? (
                <p style={{ color: 'var(--fv-text-muted)', margin: 0 }}>
                  No saved items yet. Browse the Shop and tap the heart icon on favorites.
                </p>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12 }}>
                  {wishlistItems.slice(0, 4).map((item) => (
                    <div
                      key={item.id}
                      style={{
                        border: '1px solid var(--fv-border)',
                        borderRadius: 12,
                        padding: 12,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <img
                        src={resolveImageUrl(item.image)}
                        alt={item.name}
                        style={{ width: 48, height: 42, objectFit: 'cover', borderRadius: 8 }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong style={{ display: 'block', fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {item.name}
                        </strong>
                        <small style={{ color: 'var(--fv-primary)', fontWeight: 700 }}>
                          {formatINR(item.price)} / {item.unit}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ padding: '5px 9px' }}
                        disabled={!item.is_available || Number(item.stock_quantity || 0) <= 0}
                        onClick={() => addToCart(item, 1)}
                      >
                        Add
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Available Offers */}
            {availableOffers.length > 0 && (
              <div className="card" style={{ padding: 24 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <h2 style={{ fontSize: 20 }}>Available Offers</h2>
                  <Link to="/offers" className="btn btn-outline btn-sm">
                    View All Offers
                  </Link>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
                  {availableOffers.map((off) => (
                    <div
                      key={off.id}
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: 'var(--fv-light-green)',
                        border: '1px dashed #82cfa0',
                      }}
                    >
                      <span className="badge badge-green" style={{ marginBottom: 6 }}>
                        {off.code}
                      </span>
                      <strong style={{ display: 'block', fontSize: 14 }}>
                        {off.discount_type === 'percentage'
                          ? `${off.discount_value}% Off`
                          : `Flat ${formatINR(off.discount_value)} Off`}
                      </strong>
                      <small style={{ color: 'var(--fv-text-muted)' }}>
                        {off.description || 'Apply during checkout'}
                      </small>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Delivery Addresses Book */}
            <div className="card" style={{ padding: 24 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 16,
                }}
              >
                <div>
                  <h2 style={{ fontSize: 20 }}>Saved Delivery Addresses</h2>
                  <p style={{ fontSize: 13, color: 'var(--fv-text-muted)' }}>
                    Manage multiple delivery locations for faster checkout.
                  </p>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={openNewAddress}>
                  <Plus size={14} /> Add Address
                </button>
              </div>

              {addresses.length === 0 ? (
                <p style={{ color: 'var(--fv-text-muted)', margin: 0 }}>
                  No saved addresses yet. Add one now or during checkout.
                </p>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 12 }}>
                  {addresses.map((addr) => (
                    <div
                      key={addr.id}
                      style={{
                        border: '1px solid var(--fv-border)',
                        borderRadius: 12,
                        padding: 14,
                        background: addr.is_default ? 'var(--fv-light-green)' : '#ffffff',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span className="badge badge-green">
                          {addr.label} {addr.is_default ? '• Default' : ''}
                        </span>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="nav-clear-btn"
                            onClick={() => openEditAddress(addr)}
                            aria-label="Edit address"
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            type="button"
                            className="nav-clear-btn"
                            style={{ color: 'var(--fv-danger)' }}
                            onClick={() => handleDeleteAddress(addr.id)}
                            aria-label="Delete address"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      <strong style={{ display: 'block', fontSize: 14 }}>{addr.full_name}</strong>
                      <p style={{ fontSize: 12.5, color: 'var(--fv-text-muted)', margin: '4px 0 0' }}>
                        {addr.address}, {addr.city}, {addr.state} - {addr.pincode}
                        <br />
                        Mobile: {addr.phone}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Personal Profile Card (Name, Username, Phone + Password Reset link) */}
          <form className="card" style={{ padding: 24, alignSelf: 'start' }} onSubmit={handleProfileSave}>
            <h2 style={{ fontSize: 20, marginBottom: 6 }}>Personal Information</h2>
            <p style={{ fontSize: 13, color: 'var(--fv-text-muted)', marginBottom: 18 }}>
              Email: <strong>{user?.email}</strong>
            </p>

            <div className="form-field">
              <label htmlFor="prof_name">Full Name *</label>
              <input
                id="prof_name"
                className="form-input"
                value={profileForm.full_name}
                onChange={(e) => setProfileForm((p) => ({ ...p, full_name: e.target.value }))}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="prof_username">Username *</label>
              <input
                id="prof_username"
                className="form-input"
                value={profileForm.username}
                onChange={(e) => setProfileForm((p) => ({ ...p, username: e.target.value }))}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="prof_phone">Mobile Number *</label>
              <input
                id="prof_phone"
                className="form-input"
                value={profileForm.phone}
                onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', marginBottom: 12 }}
              disabled={saving}
            >
              <Save size={16} />
              {saving ? 'Saving...' : 'Save Personal Info'}
            </button>

            <Link to="/reset-password" className="btn btn-outline" style={{ width: '100%' }}>
              <Lock size={15} /> Change Password
            </Link>
          </form>
        </div>
      </div>

      {/* Add / Edit Delivery Address Modal */}
      <Modal
        isOpen={addrModalOpen}
        title={editingAddrId ? 'Edit Delivery Address' : 'Add New Delivery Address'}
        onClose={() => setAddrModalOpen(false)}
        maxWidth={540}
      >
        <form onSubmit={handleSaveAddress}>
          <div className="grid-2">
            <div className="form-field">
              <label>Address Label</label>
              <select
                className="form-select"
                value={addrForm.label}
                onChange={(e) => setAddrForm((f) => ({ ...f, label: e.target.value }))}
              >
                <option value="Home">Home</option>
                <option value="Work">Work</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="form-field">
              <label>Recipient Name *</label>
              <input
                className="form-input"
                value={addrForm.full_name}
                onChange={(e) => setAddrForm((f) => ({ ...f, full_name: e.target.value }))}
                required
              />
            </div>
          </div>

          <div className="form-field">
            <label>Mobile Number *</label>
            <input
              className="form-input"
              value={addrForm.phone}
              onChange={(e) => setAddrForm((f) => ({ ...f, phone: e.target.value }))}
              required
            />
          </div>

          <div className="form-field">
            <label>Complete Street Address *</label>
            <textarea
              rows="2"
              className="form-textarea"
              value={addrForm.address}
              onChange={(e) => setAddrForm((f) => ({ ...f, address: e.target.value }))}
              required
            />
          </div>

          <div className="grid-3">
            <div className="form-field">
              <label>City *</label>
              <input
                className="form-input"
                value={addrForm.city}
                onChange={(e) => setAddrForm((f) => ({ ...f, city: e.target.value }))}
                required
              />
            </div>
            <div className="form-field">
              <label>State *</label>
              <input
                className="form-input"
                value={addrForm.state}
                onChange={(e) => setAddrForm((f) => ({ ...f, state: e.target.value }))}
                required
              />
            </div>
            <div className="form-field">
              <label>PIN Code *</label>
              <input
                className="form-input"
                value={addrForm.pincode}
                onChange={(e) => setAddrForm((f) => ({ ...f, pincode: e.target.value }))}
                required
              />
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 18 }}>
            <input
              type="checkbox"
              checked={addrForm.is_default}
              onChange={(e) => setAddrForm((f) => ({ ...f, is_default: e.target.checked }))}
            />
            <span style={{ fontSize: 14, fontWeight: 600 }}>Set as default delivery address</span>
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn btn-outline" onClick={() => setAddrModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={savingAddr}>
              {savingAddr ? 'Saving...' : 'Save Address'}
            </button>
          </div>
        </form>
      </Modal>
    </section>
  )
}
