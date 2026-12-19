import { useState } from 'react'
import { ArrowRight, Minus, Plus, ShoppingCart, Tag, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { orderService } from '../services/orderService'
import { formatINR, getErrorMessage, handleImageError, resolveImageUrl } from '../utils/formatters'

export default function Cart() {
  const { showToast } = useToast()
  const {
    cart,
    cartCount,
    subtotal,
    deliveryCharge,
    freeDeliveryThreshold,
    discount,
    finalTotal,
    promoCode,
    setPromoCode,
    appliedCoupon,
    applyCouponData,
    updateQuantity,
    removeFromCart,
    clearCart,
  } = useCart()
  const [validatingCoupon, setValidatingCoupon] = useState(false)

  async function handleApplyCoupon(e) {
    e.preventDefault()
    const trimmed = promoCode.trim().toUpperCase()
    if (!trimmed) {
      applyCouponData(null)
      return
    }
    setValidatingCoupon(true)
    try {
      const res = await orderService.validateCoupon(
        trimmed,
        subtotal,
        cart.map((i) => ({ product_id: i.id, quantity: i.quantity }))
      )
      applyCouponData(res)
      showToast(`Coupon ${trimmed} applied (− ${formatINR(res.discount)})!`, 'success')
    } catch (err) {
      applyCouponData(null)
      showToast(getErrorMessage(err, 'Invalid or ineligible promo code.'), 'error')
    } finally {
      setValidatingCoupon(false)
    }
  }

  if (cart.length === 0) {
    return (
      <section className="page-section">
        <div className="container">
          <div className="page-header">
            <span className="section-eyebrow">Your Basket</span>
            <h1>Shopping Cart</h1>
          </div>

          <div className="state-box">
            <ShoppingCart size={44} color="#198754" style={{ margin: '0 auto' }} />
            <h3>Your cart is empty</h3>
            <p>Browse our fresh farm produce and add vegetables to your cart.</p>
            <Link to="/shop" className="btn btn-primary">
              Start Shopping <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </section>
    )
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
            <span className="section-eyebrow">Your Basket</span>
            <h1>Shopping Cart</h1>
            <p>Review quantities before proceeding to checkout.</p>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <Link to="/shop" className="btn btn-outline btn-sm">
              Continue Shopping
            </Link>
            <button type="button" className="btn btn-outline btn-sm" onClick={clearCart}>
              <Trash2 size={14} /> Clear Cart
            </button>
          </div>
        </div>

        <div className="two-col-layout">
          <div>
            {cart.map((item) => {
              const maxStock = Number(item.stock_quantity ?? 99)
              return (
                <div key={item.id} className="cart-item-row">
                  <Link to={`/product/${item.id}`}>
                    <img src={resolveImageUrl(item.image)} alt={item.name} onError={handleImageError} />
                  </Link>

                  <div style={{ flex: 1, minWidth: 160 }}>
                    <Link to={`/product/${item.id}`}>
                      <h3 style={{ fontSize: 17, marginBottom: 4 }}>{item.name}</h3>
                    </Link>
                    <p style={{ fontSize: 13, color: 'var(--fv-text-muted)', marginBottom: 10 }}>
                      {formatINR(item.price)} / {item.unit} • Stock: {maxStock}
                    </p>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                      <div className="qty-stepper">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          aria-label="Decrease quantity"
                        >
                          <Minus size={14} />
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          type="button"
                          disabled={item.quantity >= maxStock}
                          onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          aria-label="Increase quantity"
                        >
                          <Plus size={14} />
                        </button>
                      </div>

                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ color: 'var(--fv-danger)', borderColor: '#f3c6cb' }}
                        onClick={() => removeFromCart(item.id)}
                      >
                        <Trash2 size={14} /> Remove
                      </button>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <small style={{ display: 'block', fontSize: 11, color: 'var(--fv-text-muted)' }}>
                      Item Subtotal
                    </small>
                    <strong style={{ fontSize: 18, color: 'var(--fv-primary)' }}>
                      {formatINR(Number(item.price) * item.quantity)}
                    </strong>
                  </div>
                </div>
              )
            })}
          </div>

          <aside className="summary-card">
            <h2 style={{ fontSize: 21, marginBottom: 16 }}>Order Summary</h2>

            <form className="form-field" onSubmit={handleApplyCoupon}>
              <label htmlFor="promo">
                <Tag size={13} style={{ display: 'inline', verticalAlign: 'middle' }} /> Promo Code
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="promo"
                  type="text"
                  className="form-input"
                  placeholder="Try FRESH10"
                  value={promoCode}
                  onChange={(e) => {
                    setPromoCode(e.target.value)
                    if (appliedCoupon && e.target.value.trim().toUpperCase() !== appliedCoupon.code) {
                      applyCouponData(null)
                    }
                  }}
                />
                <button
                  type="submit"
                  className="btn btn-outline btn-sm"
                  disabled={validatingCoupon}
                  style={{ whiteSpace: 'nowrap' }}
                >
                  {validatingCoupon ? 'Checking...' : 'Apply'}
                </button>
              </div>
              {appliedCoupon && (
                <button
                  type="button"
                  className="nav-clear-btn"
                  style={{ fontSize: 12, color: 'var(--fv-danger)', marginTop: 4, textAlign: 'left' }}
                  onClick={() => {
                    applyCouponData(null)
                    setPromoCode('')
                  }}
                >
                  Remove {appliedCoupon.code}
                </button>
              )}
              <small style={{ color: 'var(--fv-text-muted)', fontSize: 12 }}>
                {appliedCoupon
                  ? `Applied coupon ${appliedCoupon.code} (− ${formatINR(discount)}).`
                  : 'Apply a valid FreshVeg promo code or check Offers for current deals.'}
              </small>
            </form>

            <div className="summary-line">
              <span>Total Quantity</span>
              <strong>{cartCount} item{cartCount === 1 ? '' : 's'}</strong>
            </div>
            <div className="summary-line">
              <span>Cart Subtotal</span>
              <strong>{formatINR(subtotal)}</strong>
            </div>
            <div className="summary-line">
              <span>Delivery Charges</span>
              <strong>{deliveryCharge === 0 ? 'FREE' : formatINR(deliveryCharge)}</strong>
            </div>
            {subtotal < freeDeliveryThreshold && (
              <p style={{ fontSize: 12, color: 'var(--fv-primary)', marginBottom: 6 }}>
                Add {formatINR(freeDeliveryThreshold - subtotal)} more for free delivery!
              </p>
            )}
            {discount > 0 && (
              <div className="summary-line" style={{ color: 'var(--fv-primary)' }}>
                <span>Discount</span>
                <strong>− {formatINR(discount)}</strong>
              </div>
            )}

            <div className="summary-line summary-total">
              <span>Final Total</span>
              <span>{formatINR(finalTotal)}</span>
            </div>

            <Link
              to="/checkout"
              className="btn btn-primary btn-lg"
              style={{ width: '100%', marginTop: 18 }}
            >
              Proceed to Checkout <ArrowRight size={17} />
            </Link>
          </aside>
        </div>
      </div>
    </section>
  )
}
