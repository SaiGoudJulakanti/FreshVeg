import { Eye, Heart, ShoppingBag, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import { useWishlist } from '../context/WishlistContext'
import { formatINR, handleImageError, resolveImageUrl } from '../utils/formatters'

export default function ProductCard({ product }) {
  const { addToCart } = useCart()
  const { isWishlisted, toggleWishlist } = useWishlist()
  const stock = Number(product.stock_quantity ?? 0)
  const isAvailable = Boolean(product.is_available) && stock > 0
  const wishlisted = isWishlisted(product.id)

  const priceNum = Number(product.price || 0)
  const origNum = Number(product.original_price || 0)
  const discountPct =
    origNum > priceNum && origNum > 0 ? Math.round(((origNum - priceNum) / origNum) * 100) : 0

  return (
    <article className="product-card">
      <div className="product-thumb">
        <Link to={`/product/${product.id}`} style={{ display: 'block', height: '100%' }}>
          <img
            src={resolveImageUrl(product.image)}
            alt={product.name}
            loading="lazy"
            onError={handleImageError}
          />
        </Link>

        {product.offer_badge && (
          <span className="product-offer-badge">{product.offer_badge}</span>
        )}
        {discountPct > 0 && (
          <span className="product-discount-pill">{discountPct}% OFF</span>
        )}

        <button
          type="button"
          className={`product-wishlist-btn ${wishlisted ? 'wishlisted' : ''}`}
          onClick={() => toggleWishlist(product)}
          aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
          title={wishlisted ? 'Saved in Wishlist' : 'Add to Wishlist'}
        >
          <Heart size={16} fill={wishlisted ? '#dc3545' : 'none'} />
        </button>

        <span
          className={`product-stock-pill ${
            !isAvailable
              ? 'badge-danger'
              : stock <= 10
              ? 'badge-warning'
              : 'badge-green'
          }`}
          style={{ top: 'auto', bottom: 12, right: 12 }}
        >
          {!isAvailable ? 'Out of Stock' : stock <= 10 ? `Only ${stock} left` : 'In Stock'}
        </span>
      </div>

      <div className="product-body">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <span className="product-cat">{product.category_name || 'Fresh Produce'}</span>
          {Number(product.review_count || 0) > 0 && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                fontSize: 11.5,
                fontWeight: 700,
                color: '#d97706',
              }}
            >
              <Star size={12} fill="#f59e0b" /> {product.average_rating} ({product.review_count})
            </span>
          )}
        </div>

        <Link to={`/product/${product.id}`}>
          <h3 className="product-title">{product.name}</h3>
        </Link>
        <p className="product-desc">{product.description}</p>

        <div className="product-price-row">
          <span className="product-price">{formatINR(product.price)}</span>
          <span className="product-unit">/ {product.unit}</span>
          {origNum > priceNum && (
            <span className="product-orig-price">{formatINR(origNum)}</span>
          )}
        </div>

        <div className="product-actions">
          <button
            className="btn btn-primary btn-sm"
            disabled={!isAvailable}
            onClick={() => addToCart(product, 1)}
          >
            <ShoppingBag size={15} />
            {isAvailable ? 'Add to Cart' : 'Unavailable'}
          </button>
          <Link
            to={`/product/${product.id}`}
            className="btn btn-outline btn-sm"
            title="View Details"
          >
            <Eye size={15} />
            Details
          </Link>
        </div>
      </div>
    </article>
  )
}
