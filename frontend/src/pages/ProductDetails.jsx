import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  Heart,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import LoadingSpinner from '../components/LoadingSpinner'
import ProductCard from '../components/ProductCard'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { useWishlist } from '../context/WishlistContext'
import { useLiveSync } from '../hooks/useLiveSync'
import { customerPortalService } from '../services/customerPortalService'
import { productService } from '../services/productService'
import { formatDate, formatINR, getErrorMessage, handleImageError, resolveImageUrl } from '../utils/formatters'

export default function ProductDetails() {
  const { id } = useParams()
  const { isAuthenticated, isAdmin } = useAuth()
  const { addToCart } = useCart()
  const { isWishlisted, toggleWishlist } = useWishlist()
  const { showToast } = useToast()

  const [product, setProduct] = useState(null)
  const [related, setRelated] = useState([])
  const [qty, setQty] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Reviews & ratings state
  const [reviewsData, setReviewsData] = useState({
    reviews: [],
    average_rating: 0,
    review_count: 0,
    can_review: false,
    my_review: null,
  })
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')
  const [submittingReview, setSubmittingReview] = useState(false)

  const loadReviews = useCallback(async () => {
    try {
      const revRes = await customerPortalService.getProductReviews(id)
      setReviewsData(revRes)
      if (revRes.my_review) {
        setRating(revRes.my_review.rating || 5)
        setComment(revRes.my_review.comment || '')
      } else {
        setRating(5)
        setComment('')
      }
    } catch {
      // ignore review fetch errors quietly
    }
  }, [id])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    setQty(1)

    Promise.all([productService.getById(id), customerPortalService.getProductReviews(id).catch(() => null)])
      .then(([res, revRes]) => {
        if (!active) return
        setProduct(res.product)
        setRelated(res.related_products || [])
        if (revRes) {
          setReviewsData(revRes)
          if (revRes.my_review) {
            setRating(revRes.my_review.rating || 5)
            setComment(revRes.my_review.comment || '')
          }
        }
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err, 'Product could not be loaded.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [id])

  const syncProductAndReviews = useCallback(() => {
    productService
      .getById(id)
      .then((res) => {
        setProduct(res.product)
        setRelated(res.related_products || [])
      })
      .catch(() => {})
    customerPortalService
      .getProductReviews(id)
      .then((revRes) => setReviewsData(revRes))
      .catch(() => {})
  }, [id])

  useLiveSync(syncProductAndReviews, ['products', 'inventory', 'reviews'], 20000)

  async function handleSubmitReview(e) {
    e.preventDefault()
    setSubmittingReview(true)
    try {
      const res = await customerPortalService.submitProductReview(id, { rating, comment })
      showToast(res.message || 'Review saved!', 'success')
      await loadReviews()
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not submit review.'), 'error')
    } finally {
      setSubmittingReview(false)
    }
  }

  if (loading) {
    return (
      <div className="container page-section">
        <LoadingSpinner message="Loading fresh produce details..." />
      </div>
    )
  }

  if (error || !product) {
    return (
      <div className="container page-section">
        <div className="state-box">
          <h3>Product Not Found</h3>
          <p>{error || 'This item may no longer be available.'}</p>
          <Link to="/shop" className="btn btn-primary">
            Back to Shop
          </Link>
        </div>
      </div>
    )
  }

  const stock = Number(product.stock_quantity ?? 0)
  const isAvailable = Boolean(product.is_available) && stock > 0
  const wishlisted = isWishlisted(product.id)
  const priceNum = Number(product.price || 0)
  const origNum = Number(product.original_price || 0)
  const discountPct =
    origNum > priceNum && origNum > 0 ? Math.round(((origNum - priceNum) / origNum) * 100) : 0

  return (
    <section className="page-section">
      <div className="container">
        <Link
          to="/shop"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            color: 'var(--fv-primary)',
            fontWeight: 600,
            marginBottom: 24,
          }}
        >
          <ArrowLeft size={16} /> Back to Shop
        </Link>

        <div className="product-detail-grid">
          <div className="product-detail-img">
            <img src={resolveImageUrl(product.image)} alt={product.name} onError={handleImageError} />
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
              <Link to={`/shop?category=${encodeURIComponent(product.category_id)}`} className="badge badge-green">
                {product.category_name}
              </Link>
              {product.offer_badge && (
                <span className="badge badge-warning">{product.offer_badge}</span>
              )}
              {discountPct > 0 && (
                <span className="badge badge-green">{discountPct}% OFF</span>
              )}
              <span className={`badge ${isAvailable ? 'badge-green' : 'badge-danger'}`}>
                {isAvailable ? `In Stock (${stock} ${product.unit} available)` : 'Out of Stock'}
              </span>
            </div>

            <h1 style={{ fontSize: 36, fontWeight: 800, marginBottom: 8 }}>{product.name}</h1>

            {reviewsData.review_count > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#d97706', fontWeight: 700 }}>
                  <Star size={16} fill="#f59e0b" /> {reviewsData.average_rating}
                </span>
                <span style={{ fontSize: 13, color: 'var(--fv-text-muted)' }}>
                  ({reviewsData.review_count} verified customer review{reviewsData.review_count === 1 ? '' : 's'})
                </span>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 20 }}>
              <span style={{ fontSize: 32, fontWeight: 800, color: 'var(--fv-primary)' }}>
                {formatINR(product.price)}
              </span>
              <span style={{ fontSize: 16, color: 'var(--fv-text-muted)' }}>/ {product.unit}</span>
              {origNum > priceNum && (
                <span
                  style={{
                    fontSize: 17,
                    color: 'var(--fv-text-muted)',
                    textDecoration: 'line-through',
                  }}
                >
                  {formatINR(origNum)}
                </span>
              )}
            </div>

            <p style={{ fontSize: 16, color: '#455148', marginBottom: 28, lineHeight: 1.75 }}>
              {product.description}
            </p>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                flexWrap: 'wrap',
                marginBottom: 28,
              }}
            >
              {isAvailable && (
                <>
                  <div className="qty-stepper">
                    <button
                      type="button"
                      disabled={qty <= 1}
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      aria-label="Decrease quantity"
                    >
                      <Minus size={16} />
                    </button>
                    <span>{qty}</span>
                    <button
                      type="button"
                      disabled={qty >= stock}
                      onClick={() => setQty((q) => Math.min(stock, q + 1))}
                      aria-label="Increase quantity"
                    >
                      <Plus size={16} />
                    </button>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    onClick={() => addToCart(product, qty)}
                  >
                    <ShoppingBag size={18} />
                    Add to Cart — {formatINR(Number(product.price) * qty)}
                  </button>
                </>
              )}

              <button
                type="button"
                className="btn btn-outline btn-lg"
                onClick={() => toggleWishlist(product)}
              >
                <Heart size={18} fill={wishlisted ? '#dc3545' : 'none'} color={wishlisted ? '#dc3545' : 'currentColor'} />
                {wishlisted ? 'Saved in Wishlist' : 'Add to Wishlist'}
              </button>
            </div>

            <div
              className="card"
              style={{
                padding: 18,
                background: 'var(--fv-bg-secondary)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
                <CheckCircle2 size={17} color="#16834a" />
                <span>Farm-picked daily &amp; quality-checked before dispatch</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
                <Truck size={17} color="#16834a" />
                <span>Free doorstep delivery on orders ₹499 and above</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
                <ShieldCheck size={17} color="#16834a" />
                <span>Cash on Delivery &amp; live order tracking available</span>
              </div>
            </div>
          </div>
        </div>

        {/* Verified Customer Reviews & Ratings */}
        <div className="card" style={{ padding: 28, marginBottom: 40 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
              marginBottom: 20,
            }}
          >
            <div>
              <span className="section-eyebrow">Ratings &amp; Reviews</span>
              <h2 style={{ fontSize: 22 }}>
                Customer Reviews ({reviewsData.review_count})
              </h2>
            </div>
            {reviewsData.review_count > 0 && (
              <div className="badge badge-green" style={{ padding: '8px 14px', fontSize: 14 }}>
                <Star size={15} fill="#16834a" /> {reviewsData.average_rating} / 5 Average Rating
              </div>
            )}
          </div>

          {isAuthenticated && !isAdmin && reviewsData.can_review && (
            <form
              onSubmit={handleSubmitReview}
              style={{
                background: 'var(--fv-bg-secondary)',
                border: '1px solid var(--fv-border)',
                borderRadius: 14,
                padding: 18,
                marginBottom: 22,
              }}
            >
              <h3 style={{ fontSize: 16, marginBottom: 10 }}>
                {reviewsData.my_review ? 'Edit Your Review' : 'Write a Review (Verified Purchase)'}
              </h3>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12 }}>
                <span style={{ fontSize: 13, fontWeight: 600, marginRight: 6 }}>Your Rating:</span>
                {[1, 2, 3, 4, 5].map((starVal) => (
                  <button
                    key={starVal}
                    type="button"
                    onClick={() => setRating(starVal)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      padding: 2,
                      color: starVal <= rating ? '#f59e0b' : '#d1d5db',
                    }}
                    aria-label={`Rate ${starVal} stars`}
                  >
                    <Star size={20} fill={starVal <= rating ? '#f59e0b' : 'none'} />
                  </button>
                ))}
              </div>

              <div className="form-field">
                <textarea
                  rows="3"
                  className="form-textarea"
                  placeholder="Share freshness, packaging, and taste notes..."
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  required
                />
              </div>

              <button type="submit" className="btn btn-primary btn-sm" disabled={submittingReview}>
                {submittingReview
                  ? 'Saving...'
                  : reviewsData.my_review
                  ? 'Update Review'
                  : 'Submit Review'}
              </button>
            </form>
          )}

          {reviewsData.reviews.length === 0 ? (
            <p style={{ color: 'var(--fv-text-muted)', margin: 0 }}>
              No reviews yet for {product.name}. Verified buyers can rate and review this product after ordering.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {reviewsData.reviews.map((rev) => (
                <div
                  key={rev.id}
                  style={{
                    padding: 16,
                    border: '1px solid var(--fv-border)',
                    borderRadius: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong>{rev.customer_name}</strong>
                      <span className="badge badge-green" style={{ fontSize: 11 }}>
                        Verified Buyer
                      </span>
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--fv-text-muted)' }}>
                      {formatDate(rev.created_at)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 2, marginBottom: 6, color: '#f59e0b' }}>
                    {Array.from({ length: rev.rating }).map((_, idx) => (
                      <Star key={idx} size={14} fill="#f59e0b" />
                    ))}
                  </div>
                  <p style={{ margin: 0, fontSize: 14, color: '#374151' }}>{rev.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Related Products */}
        {related.length > 0 && (
          <div>
            <div className="section-head">
              <div>
                <span className="section-eyebrow">You May Also Like</span>
                <h2>Related Produce</h2>
              </div>
            </div>
            <div className="product-grid">
              {related.map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
