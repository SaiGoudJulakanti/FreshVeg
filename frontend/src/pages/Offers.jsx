import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Check, Copy, Tag } from 'lucide-react'
import { Link } from 'react-router-dom'
import LoadingSpinner from '../components/LoadingSpinner'
import ProductCard from '../components/ProductCard'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { useLiveSync } from '../hooks/useLiveSync'
import { customerPortalService } from '../services/customerPortalService'
import { formatDate, formatINR, getErrorMessage } from '../utils/formatters'

export default function Offers() {
  const { setPromoCode } = useCart()
  const { showToast } = useToast()

  const [coupons, setCoupons] = useState([])
  const [deals, setDeals] = useState([])
  const [copiedCode, setCopiedCode] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadOffers = useCallback(() => {
    customerPortalService
      .getOffers()
      .then((res) => {
        setCoupons(res.coupons || [])
        setDeals(res.discounted_products || [])
      })
      .catch((err) => setError(getErrorMessage(err, 'Unable to load offers right now.')))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    loadOffers()
  }, [loadOffers])

  useLiveSync(loadOffers, ['offers', 'coupons', 'products'], 20000)

  function handleCopyCode(code) {
    navigator.clipboard?.writeText(code).catch(() => {})
    setPromoCode(code)
    setCopiedCode(code)
    showToast(`Copied & selected promo code ${code} for checkout!`, 'success')
    setTimeout(() => setCopiedCode(''), 2000)
  }

  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <span className="section-eyebrow">Savings &amp; Promotions</span>
          <h1>FreshVeg Offers &amp; Promo Codes</h1>
          <p>Active verified promo codes and seasonal produce discounts direct from our store.</p>
        </div>

        {loading ? (
          <LoadingSpinner message="Loading active deals..." />
        ) : error ? (
          <div className="state-box">
            <h3>Could not load offers</h3>
            <p>{error}</p>
          </div>
        ) : (
          <>
            <div style={{ marginBottom: 42 }}>
              <h2 style={{ fontSize: 22, marginBottom: 16 }}>Active Promo Codes</h2>
              {coupons.length === 0 ? (
                <div className="state-box" style={{ padding: 28 }}>
                  <Tag size={32} color="#16834a" style={{ margin: '0 auto 8px' }} />
                  <p style={{ margin: 0 }}>No active promo codes at the moment. Check back soon!</p>
                </div>
              ) : (
                <div className="promo-deal-grid">
                  {coupons.map((c) => (
                    <div key={c.id} className="promo-deal-card">
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                          <span className="badge badge-green" style={{ fontSize: 13 }}>
                            <Tag size={12} /> {c.code}
                          </span>
                          {c.first_order_only && (
                            <span className="badge badge-info" style={{ fontSize: 11 }}>
                              First Order
                            </span>
                          )}
                        </div>
                        <h3 style={{ fontSize: 19, marginBottom: 6 }}>
                          {c.discount_type === 'percentage'
                            ? `${c.discount_value}% Off${
                                c.max_discount ? ` (up to ${formatINR(c.max_discount)})` : ''
                              }`
                            : `Flat ${formatINR(c.discount_value)} Off`}
                        </h3>
                        <p style={{ fontSize: 13, color: 'var(--fv-text-muted)', marginBottom: 8 }}>
                          {c.description || 'Apply at checkout for verified savings.'}
                        </p>
                        <div style={{ fontSize: 12, color: '#4b5563' }}>
                          <div>
                            <strong>Category:</strong> {c.category_name || 'All Categories'}
                          </div>
                          <div>
                            <strong>Min Order:</strong>{' '}
                            {Number(c.min_order_amount) > 0 ? formatINR(c.min_order_amount) : 'No minimum'}
                          </div>
                          {c.expires_at && (
                            <div>
                              <strong>Valid Until:</strong> {formatDate(c.expires_at)}
                            </div>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ flex: 1 }}
                          onClick={() => handleCopyCode(c.code)}
                        >
                          {copiedCode === c.code ? <Check size={14} /> : <Copy size={14} />}
                          {copiedCode === c.code ? 'Copied' : 'Copy Code'}
                        </button>
                        <Link to="/shop" className="btn btn-outline btn-sm">
                          Shop <ArrowRight size={14} />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h2 style={{ fontSize: 22, marginBottom: 16 }}>Special Produce Discounts</h2>
              {deals.length === 0 ? (
                <div className="state-box" style={{ padding: 28 }}>
                  <p style={{ margin: 0 }}>Browse the Shop page to see everyday fresh vegetable pricing.</p>
                </div>
              ) : (
                <div className="product-grid">
                  {deals.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
