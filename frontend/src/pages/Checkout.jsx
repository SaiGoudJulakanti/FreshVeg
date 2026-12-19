import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Edit3,
  MapPin,
  Plus,
  ShieldCheck,
  Tag,
  Truck,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { customerPortalService } from '../services/customerPortalService'
import { orderService } from '../services/orderService'
import { formatINR, getErrorMessage, resolveImageUrl } from '../utils/formatters'

const STEPS = [
  { id: 1, title: 'Delivery Address' },
  { id: 2, title: 'Order Summary' },
  { id: 3, title: 'Promo Code' },
  { id: 4, title: 'Payment Method' },
  { id: 5, title: 'Place Order' },
]

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export default function Checkout() {
  const { user, refreshProfile } = useAuth()
  const {
    cart,
    cartCount,
    subtotal,
    deliveryCharge,
    discount,
    finalTotal,
    promoCode,
    setPromoCode,
    appliedCoupon,
    applyCouponData,
    clearCart,
  } = useCart()
  const { showToast } = useToast()

  const idempotencyKeyRef = useRef(makeIdempotencyKey())
  const [step, setStep] = useState(1)

  // Saved Addresses state
  const [savedAddresses, setSavedAddresses] = useState([])
  const [selectedAddressId, setSelectedAddressId] = useState('custom')
  const [editingAddressId, setEditingAddressId] = useState(null)
  const [showAddressForm, setShowAddressForm] = useState(true)
  const [addressLabel, setAddressLabel] = useState('Home')
  const [saveToBook, setSaveToBook] = useState(true)

  const [form, setForm] = useState({
    full_name: user?.full_name || '',
    phone: user?.phone || '',
    email: user?.email || '',
    address: user?.address || '',
    city: user?.city || '',
    state: user?.state || '',
    pincode: user?.pincode || '',
  })

  // Promo code state
  const [couponInput, setCouponInput] = useState(appliedCoupon?.code || promoCode || '')
  const [applyingCoupon, setApplyingCoupon] = useState(false)
  const [couponError, setCouponError] = useState('')
  const [couponSuccess, setCouponSuccess] = useState(
    appliedCoupon?.code ? `Promo code ${appliedCoupon.code} applied!` : ''
  )

  // Payment & submit state
  const [paymentMethod] = useState('COD')
  const [submitting, setSubmitting] = useState(false)
  const [confirmedOrder, setConfirmedOrder] = useState(null)

  useEffect(() => {
    if (user) {
      setForm((prev) => ({
        full_name: prev.full_name || user.full_name || '',
        phone: prev.phone || user.phone || '',
        email: prev.email || user.email || '',
        address: prev.address || user.address || '',
        city: prev.city || user.city || '',
        state: prev.state || user.state || '',
        pincode: prev.pincode || user.pincode || '',
      }))
    }
  }, [user])

  useEffect(() => {
    customerPortalService
      .getAddresses()
      .then((res) => {
        const list = res.addresses || []
        setSavedAddresses(list)
        if (list.length > 0) {
          const def = list.find((a) => a.is_default) || list[0]
          setSelectedAddressId(def.id)
          setShowAddressForm(false)
          setForm({
            full_name: def.full_name || user?.full_name || '',
            phone: def.phone || user?.phone || '',
            email: user?.email || '',
            address: def.address || '',
            city: def.city || '',
            state: def.state || '',
            pincode: def.pincode || '',
          })
        }
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (confirmedOrder) {
    return (
      <section className="page-section">
        <div className="container" style={{ maxWidth: 680 }}>
          <div className="card" style={{ padding: 36, textAlign: 'center' }}>
            <CheckCircle2 size={56} color="#16834a" style={{ margin: '0 auto 14px' }} />
            <span className="badge badge-green" style={{ marginBottom: 12 }}>
              Order Confirmed
            </span>
            <h1 style={{ fontSize: 30, marginBottom: 10 }}>Thank You for Your Order!</h1>
            <p style={{ color: 'var(--fv-text-muted)', marginBottom: 24 }}>
              Your fresh produce is scheduled for farm-direct packing and doorstep delivery.
            </p>

            <div
              style={{
                background: 'var(--fv-bg-secondary)',
                border: '1px solid var(--fv-border)',
                borderRadius: 14,
                padding: 20,
                textAlign: 'left',
                marginBottom: 24,
              }}
            >
              <div className="summary-line">
                <span>Order Number</span>
                <strong>{confirmedOrder.order_number}</strong>
              </div>
              <div className="summary-line">
                <span>Order Status</span>
                <span className="badge badge-info">{confirmedOrder.order_status}</span>
              </div>
              <div className="summary-line">
                <span>Payment Method</span>
                <strong>Cash on Delivery (COD)</strong>
              </div>
              <div className="summary-line">
                <span>Payment Status</span>
                <strong>{confirmedOrder.payment_status}</strong>
              </div>
              {confirmedOrder.promo_code && (
                <div className="summary-line">
                  <span>Promo Code Applied</span>
                  <span className="badge badge-green">{confirmedOrder.promo_code}</span>
                </div>
              )}
              {Number(confirmedOrder.discount) > 0 && (
                <div className="summary-line" style={{ color: 'var(--fv-primary)' }}>
                  <span>Promo Code Discount</span>
                  <strong>− {formatINR(confirmedOrder.discount)}</strong>
                </div>
              )}
              <div className="summary-line summary-total">
                <span>Total Payable</span>
                <span>{formatINR(confirmedOrder.total_amount)}</span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
              <Link to="/orders" className="btn btn-primary">
                Track My Order
              </Link>
              <Link to="/shop" className="btn btn-outline">
                Continue Shopping
              </Link>
            </div>
          </div>
        </div>
      </section>
    )
  }

  if (cart.length === 0) {
    return (
      <section className="page-section">
        <div className="container">
          <div className="state-box">
            <h3>Your cart is empty</h3>
            <p>Add fresh vegetables or fruits to your cart before proceeding to checkout.</p>
            <Link to="/shop" className="btn btn-primary">
              Browse Produce
            </Link>
          </div>
        </div>
      </section>
    )
  }

  function handleSelectAddress(addr) {
    setSelectedAddressId(addr.id)
    setShowAddressForm(false)
    setEditingAddressId(null)
    setForm({
      full_name: addr.full_name || user?.full_name || '',
      phone: addr.phone || user?.phone || '',
      email: user?.email || '',
      address: addr.address || '',
      city: addr.city || '',
      state: addr.state || '',
      pincode: addr.pincode || '',
    })
  }

  function handleStartAddAddress() {
    setEditingAddressId(null)
    setSelectedAddressId('custom')
    setAddressLabel('Home')
    setShowAddressForm(true)
    setForm({
      full_name: user?.full_name || '',
      phone: user?.phone || '',
      email: user?.email || '',
      address: '',
      city: '',
      state: '',
      pincode: '',
    })
  }

  function handleStartEditAddress(addr) {
    setEditingAddressId(addr.id)
    setSelectedAddressId(addr.id)
    setAddressLabel(addr.label || 'Home')
    setShowAddressForm(true)
    setForm({
      full_name: addr.full_name || '',
      phone: addr.phone || '',
      email: user?.email || '',
      address: addr.address || '',
      city: addr.city || '',
      state: addr.state || '',
      pincode: addr.pincode || '',
    })
  }

  function validateAddressFields() {
    if (form.full_name.trim().length < 2) {
      showToast('Please enter recipient full name.', 'error')
      return false
    }
    if (!/^[0-9]{10}$/.test(form.phone.trim())) {
      showToast('Please enter a valid 10-digit mobile number.', 'error')
      return false
    }
    if (!form.email.includes('@')) {
      showToast('Please enter a valid email address.', 'error')
      return false
    }
    if (form.address.trim().length < 5 || form.city.trim().length < 2 || form.state.trim().length < 2) {
      showToast('Please complete address, city, and state.', 'error')
      return false
    }
    if (!/^[0-9]{6}$/.test(form.pincode.trim())) {
      showToast('Please enter a valid 6-digit PIN code.', 'error')
      return false
    }
    return true
  }

  async function handleContinueFromAddress() {
    if (!validateAddressFields()) return
    if (showAddressForm && saveToBook) {
      try {
        if (editingAddressId) {
          const res = await customerPortalService.updateAddress(editingAddressId, {
            label: addressLabel,
            ...form,
            is_default: true,
          })
          setSavedAddresses((prev) =>
            prev.map((a) => (a.id === editingAddressId ? res.address : a))
          )
          setSelectedAddressId(res.address.id)
        } else {
          const res = await customerPortalService.createAddress({
            label: addressLabel,
            ...form,
            is_default: true,
          })
          setSavedAddresses((prev) => [res.address, ...prev])
          setSelectedAddressId(res.address.id)
        }
        setShowAddressForm(false)
        setEditingAddressId(null)
      } catch (err) {
        showToast(getErrorMessage(err, 'Could not save address.'), 'error')
        return
      }
    }
    setStep(2)
  }

  async function handleApplyPromo(e) {
    e.preventDefault()
    const code = couponInput.trim().toUpperCase()
    setCouponError('')
    setCouponSuccess('')
    if (!code) {
      setCouponError('Please enter a promo code.')
      return
    }

    setApplyingCoupon(true)
    try {
      const res = await orderService.validateCoupon(
        code,
        subtotal,
        cart.map((i) => ({ product_id: i.id, quantity: i.quantity }))
      )
      applyCouponData(res)
      setCouponInput(res.code)
      const msg = `Coupon ${res.code} applied (− ${formatINR(res.discount)}).`
      setCouponSuccess(msg)
      showToast(msg, 'success')
    } catch (err) {
      const msg = getErrorMessage(err, 'Invalid or ineligible promo code.')
      setCouponError(msg)
      showToast(msg, 'error')
    } finally {
      setApplyingCoupon(false)
    }
  }

  function handleRemovePromo() {
    applyCouponData(null)
    setPromoCode('')
    setCouponInput('')
    setCouponError('')
    setCouponSuccess('')
    showToast('Promo code removed.', 'info')
  }

  async function handlePlaceOrder() {
    if (submitting || !validateAddressFields()) return
    setSubmitting(true)
    try {
      const activePromoCode =
        appliedCoupon?.code ||
        (promoCode.trim().toUpperCase() === 'FRESH10' ? 'FRESH10' : '')

      const payload = {
        items: cart.map((item) => ({
          product_id: item.id,
          quantity: item.quantity,
        })),
        delivery_address: form,
        payment_method: paymentMethod,
        promo_code: activePromoCode,
        idempotency_key: idempotencyKeyRef.current,
      }

      const data = await orderService.create(payload)
      clearCart()
      refreshProfile().catch(() => {})
      setConfirmedOrder(data.order)
      showToast('Order placed successfully!', 'success')
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not place order. Please review your cart.'), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <span className="section-eyebrow">Secure Checkout</span>
          <h1>Complete Your Order</h1>
          <p>Simple 5-step checkout with live backend stock &amp; promo code validation.</p>
        </div>

        {/* 5-Step Progress Indicator */}
        <div className="checkout-stepper" role="tablist" aria-label="Checkout Steps">
          {STEPS.map((s) => {
            const isActive = step === s.id
            const isDone = step > s.id
            return (
              <button
                key={s.id}
                type="button"
                className={`checkout-step ${isActive ? 'active' : ''} ${isDone ? 'completed' : ''}`}
                onClick={() => {
                  if (s.id <= step || validateAddressFields()) setStep(s.id)
                }}
              >
                <span className="checkout-step-num">
                  {isDone ? <Check size={14} /> : s.id}
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#1f2937' }}>{s.title}</span>
              </button>
            )
          })}
        </div>

        <div className="two-col-layout">
          {/* Active Step Card */}
          <div className="card" style={{ padding: 28 }}>
            {/* STEP 1: Delivery Address */}
            {step === 1 && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
                  <h2 style={{ fontSize: 21 }}>1. Delivery Address</h2>
                  <button type="button" className="btn btn-outline btn-sm" onClick={handleStartAddAddress}>
                    <Plus size={14} /> Add New Address
                  </button>
                </div>

                {savedAddresses.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 12, marginBottom: 20 }}>
                    {savedAddresses.map((addr) => {
                      const active = selectedAddressId === addr.id && !showAddressForm
                      return (
                        <div
                          key={addr.id}
                          style={{
                            padding: 14,
                            borderRadius: 12,
                            border: active ? '2px solid var(--fv-primary)' : '1px solid var(--fv-border)',
                            background: active ? 'var(--fv-light-green)' : '#ffffff',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                            <span className="badge badge-green">
                              <MapPin size={11} /> {addr.label || 'Saved'}
                            </span>
                            <button
                              type="button"
                              className="nav-clear-btn"
                              style={{ color: 'var(--fv-primary)', fontSize: 12, fontWeight: 600 }}
                              onClick={() => handleStartEditAddress(addr)}
                            >
                              <Edit3 size={13} style={{ display: 'inline' }} /> Edit
                            </button>
                          </div>
                          <strong style={{ display: 'block', fontSize: 14 }}>{addr.full_name}</strong>
                          <p style={{ fontSize: 12.5, color: 'var(--fv-text-muted)', margin: '4px 0 10px' }}>
                            {addr.address}, {addr.city}, {addr.state} - {addr.pincode}
                            <br />
                            Phone: {addr.phone}
                          </p>
                          <button
                            type="button"
                            className={`btn btn-sm ${active ? 'btn-primary' : 'btn-outline'}`}
                            style={{ width: '100%' }}
                            onClick={() => handleSelectAddress(addr)}
                          >
                            {active ? 'Selected for Delivery' : 'Deliver Here'}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}

                {showAddressForm && (
                  <div style={{ background: 'var(--fv-bg-secondary)', padding: 18, borderRadius: 14, border: '1px solid var(--fv-border)', marginBottom: 18 }}>
                    <h3 style={{ fontSize: 16, marginBottom: 14 }}>
                      {editingAddressId ? 'Edit Saved Address' : 'Enter Delivery Address'}
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                      <div className="form-field">
                        <label>Address Label</label>
                        <select className="form-select" value={addressLabel} onChange={(e) => setAddressLabel(e.target.value)}>
                          <option value="Home">Home</option>
                          <option value="Work">Work</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      <div className="form-field">
                        <label>Full Name *</label>
                        <input
                          className="form-input"
                          value={form.full_name}
                          onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))}
                          required
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                      <div className="form-field">
                        <label>Mobile Number *</label>
                        <input
                          type="tel"
                          className="form-input"
                          value={form.phone}
                          onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                          required
                        />
                      </div>
                      <div className="form-field">
                        <label>Email Address *</label>
                        <input
                          type="email"
                          className="form-input"
                          value={form.email}
                          onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                          required
                        />
                      </div>
                    </div>

                    <div className="form-field">
                      <label>Complete Delivery Address *</label>
                      <textarea
                        rows="2"
                        className="form-textarea"
                        value={form.address}
                        onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                        required
                      />
                    </div>

                    <div className="grid-3">
                      <div className="form-field">
                        <label>City *</label>
                        <input
                          className="form-input"
                          value={form.city}
                          onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                          required
                        />
                      </div>
                      <div className="form-field">
                        <label>State *</label>
                        <input
                          className="form-input"
                          value={form.state}
                          onChange={(e) => setForm((p) => ({ ...p, state: e.target.value }))}
                          required
                        />
                      </div>
                      <div className="form-field">
                        <label>PIN Code *</label>
                        <input
                          className="form-input"
                          value={form.pincode}
                          onChange={(e) => setForm((p) => ({ ...p, pincode: e.target.value }))}
                          required
                        />
                      </div>
                    </div>

                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
                      <input
                        type="checkbox"
                        checked={saveToBook}
                        onChange={(e) => setSaveToBook(e.target.checked)}
                      />
                      <span>Save this address to my account</span>
                    </label>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-primary" onClick={handleContinueFromAddress}>
                    Continue to Order Summary <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 2: Order Summary */}
            {step === 2 && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                  <h2 style={{ fontSize: 21 }}>2. Order Summary ({cartCount} items)</h2>
                  <Link to="/cart" className="btn btn-outline btn-sm">
                    Edit Cart
                  </Link>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 22 }}>
                  {cart.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        padding: 12,
                        border: '1px solid var(--fv-border)',
                        borderRadius: 12,
                      }}
                    >
                      <img
                        src={resolveImageUrl(item.image)}
                        alt={item.name}
                        style={{ width: 58, height: 50, objectFit: 'cover', borderRadius: 10 }}
                      />
                      <div style={{ flex: 1 }}>
                        <strong style={{ display: 'block' }}>{item.name}</strong>
                        <small style={{ color: 'var(--fv-text-muted)' }}>
                          {formatINR(item.price)} / {item.unit} × {item.quantity}
                        </small>
                      </div>
                      <strong style={{ color: 'var(--fv-primary)' }}>
                        {formatINR(Number(item.price) * item.quantity)}
                      </strong>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <button type="button" className="btn btn-outline" onClick={() => setStep(1)}>
                    <ArrowLeft size={16} /> Back
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => setStep(3)}>
                    Continue to Promo Code <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: Apply Promo Code */}
            {step === 3 && (
              <div>
                <h2 style={{ fontSize: 21, marginBottom: 8 }}>3. Apply Promo Code</h2>
                <p style={{ fontSize: 14, color: 'var(--fv-text-muted)', marginBottom: 18 }}>
                  Have a FreshVeg coupon? Apply it now to calculate your verified backend discount.
                </p>

                <form onSubmit={handleApplyPromo} style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Enter promo code (e.g. FRESH10)"
                    value={couponInput}
                    onChange={(e) => {
                      setCouponInput(e.target.value.toUpperCase())
                      setCouponError('')
                    }}
                    aria-label="Promo code"
                  />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={applyingCoupon}
                    style={{ whiteSpace: 'nowrap' }}
                  >
                    <Tag size={15} />
                    {applyingCoupon ? 'Applying...' : 'Apply'}
                  </button>
                </form>

                {(appliedCoupon?.code || promoCode.trim()) && (
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: 10,
                      background: 'var(--fv-light-green)',
                      border: '1px solid #cbe7d4',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 12,
                    }}
                  >
                    <span style={{ fontSize: 14 }}>
                      Applied: <strong>{appliedCoupon?.code || promoCode.trim().toUpperCase()}</strong>
                      {discount > 0 ? ` (− ${formatINR(discount)})` : ''}
                    </span>
                    <button type="button" className="btn btn-outline btn-sm" onClick={handleRemovePromo}>
                      <X size={14} /> Remove
                    </button>
                  </div>
                )}

                {couponSuccess && !couponError && (
                  <p style={{ fontSize: 13.5, color: 'var(--fv-primary)', fontWeight: 600 }}>
                    {couponSuccess}
                  </p>
                )}
                {couponError && (
                  <p style={{ fontSize: 13.5, color: 'var(--fv-danger)', fontWeight: 600 }}>
                    {couponError}
                  </p>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 24 }}>
                  <button type="button" className="btn btn-outline" onClick={() => setStep(2)}>
                    <ArrowLeft size={16} /> Back
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => setStep(4)}>
                    Continue to Payment Method <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4: Payment Method */}
            {step === 4 && (
              <div>
                <h2 style={{ fontSize: 21, marginBottom: 8 }}>4. Payment Method</h2>
                <p style={{ fontSize: 14, color: 'var(--fv-text-muted)', marginBottom: 18 }}>
                  Choose from FreshVeg&apos;s active supported payment methods.
                </p>

                <div
                  className="card"
                  style={{
                    padding: 18,
                    borderColor: 'var(--fv-primary)',
                    background: 'var(--fv-light-green)',
                    marginBottom: 14,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input type="radio" checked readOnly />
                    <Truck size={19} color="#16834a" />
                    <strong>Cash on Delivery (COD)</strong>
                    <span className="badge badge-green" style={{ marginLeft: 'auto' }}>
                      Active
                    </span>
                  </div>
                  <p style={{ fontSize: 13, color: '#374151', marginTop: 8, marginBottom: 0 }}>
                    Pay <strong>{formatINR(finalTotal)}</strong> via cash or UPI to the FreshVeg delivery partner upon doorstep delivery.
                  </p>
                </div>

                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    border: '1px solid var(--fv-border)',
                    background: '#f9fafb',
                    fontSize: 13,
                    color: 'var(--fv-text-muted)',
                    marginBottom: 22,
                  }}
                >
                  Note: Direct online card/netbanking payment processing is not configured in this environment, so FreshVeg does not charge or simulate advance card payments.
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <button type="button" className="btn btn-outline" onClick={() => setStep(3)}>
                    <ArrowLeft size={16} /> Back
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => setStep(5)}>
                    Review &amp; Place Order <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 5: Final Place Order */}
            {step === 5 && (
              <div>
                <h2 style={{ fontSize: 21, marginBottom: 16 }}>5. Review &amp; Place Order</h2>

                <div
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    background: 'var(--fv-bg-secondary)',
                    border: '1px solid var(--fv-border)',
                    marginBottom: 18,
                    fontSize: 14,
                  }}
                >
                  <div style={{ marginBottom: 8 }}>
                    <strong>Delivering To:</strong> {form.full_name} ({form.phone})
                    <br />
                    <span style={{ color: 'var(--fv-text-muted)' }}>
                      {form.address}, {form.city}, {form.state} - {form.pincode}
                    </span>
                  </div>
                  <div>
                    <strong>Payment Method:</strong> Cash on Delivery (COD)
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-outline" onClick={() => setStep(4)}>
                    <ArrowLeft size={16} /> Back
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    disabled={submitting}
                    onClick={handlePlaceOrder}
                  >
                    <ShieldCheck size={18} />
                    {submitting ? 'Placing Order...' : `Place Order • ${formatINR(finalTotal)}`}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Live Price Breakdown Sidebar */}
          <aside className="summary-card">
            <h2 style={{ fontSize: 20, marginBottom: 14 }}>Price Breakdown</h2>

            <div className="summary-line">
              <span>Items ({cartCount})</span>
              <strong>{formatINR(subtotal)}</strong>
            </div>
            <div className="summary-line">
              <span>Delivery Charges</span>
              <strong>{deliveryCharge === 0 ? 'FREE' : formatINR(deliveryCharge)}</strong>
            </div>
            {(appliedCoupon?.code || promoCode.trim()) && (
              <div className="summary-line">
                <span>Promo Code</span>
                <span className="badge badge-green">
                  {appliedCoupon?.code || promoCode.trim().toUpperCase()}
                </span>
              </div>
            )}
            {discount > 0 && (
              <div className="summary-line" style={{ color: 'var(--fv-primary)' }}>
                <span>Promo Code Discount</span>
                <strong>− {formatINR(discount)}</strong>
              </div>
            )}

            <div className="summary-line summary-total">
              <span>Final Payable</span>
              <span>{formatINR(finalTotal)}</span>
            </div>
          </aside>
        </div>
      </div>
    </section>
  )
}
