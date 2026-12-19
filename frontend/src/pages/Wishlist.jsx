import { ArrowRight, Heart, ShoppingBag, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import LoadingSpinner from '../components/LoadingSpinner'
import { useCart } from '../context/CartContext'
import { useWishlist } from '../context/WishlistContext'
import { formatINR, handleImageError, resolveImageUrl } from '../utils/formatters'

export default function Wishlist() {
  const { wishlistItems, loadingWishlist, removeFromWishlist } = useWishlist()
  const { addToCart } = useCart()

  async function handleMoveToCart(product) {
    const ok = addToCart(product, 1)
    if (ok) {
      await removeFromWishlist(product.id)
    }
  }

  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <span className="section-eyebrow">Saved Favorites</span>
          <h1>My Wishlist</h1>
          <p>Keep track of your favorite vegetables and fruits, and move them to your cart anytime.</p>
        </div>

        {loadingWishlist ? (
          <LoadingSpinner message="Loading your saved wishlist..." />
        ) : wishlistItems.length === 0 ? (
          <div className="state-box">
            <Heart size={42} color="#16834a" style={{ margin: '0 auto 10px' }} />
            <h3>Your wishlist is empty</h3>
            <p>Tap the heart icon on any vegetable or fruit card to save it here.</p>
            <Link to="/shop" className="btn btn-primary">
              Browse Shop <ArrowRight size={16} />
            </Link>
          </div>
        ) : (
          <div className="product-grid">
            {wishlistItems.map((product) => {
              const stock = Number(product.stock_quantity ?? 0)
              const isAvailable = Boolean(product.is_available) && stock > 0
              return (
                <article key={product.id} className="product-card">
                  <Link to={`/product/${product.id}`} className="product-thumb">
                    <img src={resolveImageUrl(product.image)} alt={product.name} onError={handleImageError} />
                    <span className={`product-stock-pill ${isAvailable ? 'badge-green' : 'badge-danger'}`}>
                      {isAvailable ? `In Stock (${stock})` : 'Out of Stock'}
                    </span>
                  </Link>
                  <div className="product-body">
                    <span className="product-cat">{product.category_name || 'Fresh Produce'}</span>
                    <Link to={`/product/${product.id}`}>
                      <h3 className="product-title">{product.name}</h3>
                    </Link>
                    <div className="product-price-row">
                      <span className="product-price">{formatINR(product.price)}</span>
                      <span className="product-unit">/ {product.unit}</span>
                    </div>
                    <div className="product-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!isAvailable}
                        onClick={() => handleMoveToCart(product)}
                      >
                        <ShoppingBag size={14} /> Move to Cart
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => removeFromWishlist(product.id)}
                        aria-label={`Remove ${product.name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
