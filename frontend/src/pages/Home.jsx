import { useCallback, useEffect, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Leaf,
  Lock,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Tag,
  Truck,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import LoadingSpinner from '../components/LoadingSpinner'
import ProductCard from '../components/ProductCard'
import { useToast } from '../context/ToastContext'
import { useLiveSync } from '../hooks/useLiveSync'
import { categoryService } from '../services/categoryService'
import { contactService } from '../services/contactService'
import { customerPortalService } from '../services/customerPortalService'
import { productService } from '../services/productService'
import { formatINR, getErrorMessage, handleImageError, resolveImageUrl } from '../utils/formatters'

const HERO_IMAGE =
  'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=1200&auto=format&fit=crop&q=80'

const WHY_CHOOSE = [
  {
    icon: Leaf,
    title: 'Fresh Quality',
    desc: 'Harvested daily and hand-sorted so only crisp, vibrant produce reaches your kitchen.',
  },
  {
    icon: Tag,
    title: 'Affordable Prices',
    desc: 'Direct farm sourcing keeps everyday essentials fair and transparent.',
  },
  {
    icon: Truck,
    title: 'Fast Home Delivery',
    desc: 'Temperature-safe doorstep delivery with free shipping on orders ₹499+.',
  },
  {
    icon: ShoppingBag,
    title: 'Easy Ordering',
    desc: 'Browse by category, save to wishlist, and reorder your favorites in seconds.',
  },
  {
    icon: Lock,
    title: 'Secure Checkout',
    desc: 'Protected accounts, live order tracking, and flexible Cash on Delivery.',
  },
]

const TESTIMONIALS = [
  {
    name: 'Ananya Nair',
    city: 'Bengaluru',
    quote:
      'The spinach and coriander arrive crisp like they were picked an hour ago. FreshVeg has replaced my weekend market runs.',
  },
  {
    name: 'Rohan Kulkarni',
    city: 'Pune',
    quote:
      'Consistent weights, clean packaging, and super fast delivery. Ordering weekly vegetables takes under two minutes.',
  },
  {
    name: 'Meera Krishnan',
    city: 'Chennai',
    quote:
      'Love the organic broccoli and green beans. Being able to track my order status live gives complete peace of mind.',
  },
]

export default function Home() {
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [heroSearch, setHeroSearch] = useState('')
  const [categories, setCategories] = useState([])
  const [featuredProducts, setFeaturedProducts] = useState([])
  const [bestSellers, setBestSellers] = useState([])
  const [newArrivals, setNewArrivals] = useState([])
  const [recommendedProducts, setRecommendedProducts] = useState([])
  const [seasonalProducts, setSeasonalProducts] = useState([])
  const [discountedProducts, setDiscountedProducts] = useState([])
  const [activeCoupons, setActiveCoupons] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [newsletterEmail, setNewsletterEmail] = useState('')
  const [subscribing, setSubscribing] = useState(false)

  const loadHomeData = useCallback(async () => {
    setError('')
    try {
      const [catRes, featRes, bestRes, newRes, offersRes] = await Promise.all([
        categoryService.list(),
        productService.list({ featured: 'true', available: 'true', page_size: 4 }),
        productService.list({ sort: 'best_selling', available: 'true', page_size: 8 }),
        productService.list({ sort: 'newest', available: 'true', page_size: 4 }),
        customerPortalService.getOffers(),
      ])
      const cats = catRes.categories || []
      const bestList = bestRes.products || []
      setCategories(cats)
      setFeaturedProducts(featRes.products || [])
      setBestSellers(bestList.slice(0, 4))
      setRecommendedProducts(bestList.slice(4, 8).length > 0 ? bestList.slice(4, 8) : bestList.slice(0, 4))
      setNewArrivals(newRes.products || [])
      setDiscountedProducts((offersRes.discounted_products || []).slice(0, 4))
      setActiveCoupons((offersRes.coupons || []).slice(0, 3))

      const seasonalCat = cats.find((c) => /seasonal|fruit/i.test(c.name))
      if (seasonalCat) {
        const seaRes = await productService.list({
          category: seasonalCat.id,
          available: 'true',
          page_size: 4,
        })
        setSeasonalProducts(seaRes.products || [])
      } else {
        setSeasonalProducts((newRes.products || []).slice(0, 4))
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load fresh produce right now.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadHomeData()
  }, [loadHomeData])

  useLiveSync(loadHomeData, ['products', 'categories', 'offers', 'coupons', 'inventory', 'reviews'], 20000)

  function handleHeroSearch(e) {
    e.preventDefault()
    const q = heroSearch.trim()
    navigate(q ? `/shop?search=${encodeURIComponent(q)}` : '/shop')
  }

  async function handleNewsletterSubmit(e) {
    e.preventDefault()
    if (!newsletterEmail.trim()) return
    setSubscribing(true)
    try {
      const res = await contactService.subscribeNewsletter(newsletterEmail.trim())
      showToast(res.message || 'Subscribed successfully!', 'success')
      setNewsletterEmail('')
    } catch (err) {
      showToast(getErrorMessage(err, 'Subscription failed.'), 'error')
    } finally {
      setSubscribing(false)
    }
  }

  return (
    <div>
      {/* Hero Banner */}
      <section className="hero-section" style={{ backgroundImage: `url(${HERO_IMAGE})` }}>
        <div className="hero-overlay" />
        <div className="container">
          <div className="hero-content">
            <span className="hero-pill">
              <Sparkles size={14} /> Direct Farm Harvest • Fresh Everyday Groceries
            </span>
            <h1>Fresh Choices, Healthy Living.</h1>
            <p>Farm-fresh vegetables and fruits delivered to your doorstep.</p>

            <form
              onSubmit={handleHeroSearch}
              style={{
                display: 'flex',
                gap: 8,
                maxWidth: 500,
                background: '#ffffff',
                padding: 6,
                borderRadius: 999,
                marginBottom: 20,
                boxShadow: '0 8px 24px rgba(0,0,0,0.16)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', paddingLeft: 12 }}>
                <Search size={18} color="#16834a" />
              </span>
              <input
                type="search"
                placeholder="Search tomatoes, spinach, carrots, fruits..."
                value={heroSearch}
                onChange={(e) => setHeroSearch(e.target.value)}
                style={{
                  flex: 1,
                  border: 'none',
                  outline: 'none',
                  fontSize: 14,
                  color: '#1f2937',
                  background: 'transparent',
                }}
              />
              <button type="submit" className="btn btn-primary btn-sm nav-pill-btn">
                Search
              </button>
            </form>

            <div className="hero-cta">
              <Link to="/shop" className="btn btn-primary btn-lg">
                Shop Now <ArrowRight size={18} />
              </Link>
              <Link to="/offers" className="btn btn-outline btn-lg">
                Offers &amp; Deals
              </Link>
              <Link to="/categories" className="btn btn-outline btn-lg">
                Explore Categories
              </Link>
            </div>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="container" style={{ padding: '48px 24px' }}>
          <LoadingSpinner message="Fetching today's harvest from FreshVeg..." />
        </div>
      ) : error ? (
        <div className="container" style={{ padding: '48px 24px' }}>
          <div className="state-box">
            <h3>Could not connect to store catalog</h3>
            <p>{error}</p>
            <button className="btn btn-primary" onClick={() => window.location.reload()}>
              Retry
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Product Categories */}
          <section className="section">
            <div className="container">
              <div className="section-head">
                <div>
                  <span className="section-eyebrow">Browse by Aisle</span>
                  <h2>Product Categories</h2>
                  <p className="section-sub">Hand-sorted produce categories for every meal.</p>
                </div>
                <Link to="/categories" className="btn btn-secondary btn-sm">
                  All Categories <ArrowRight size={15} />
                </Link>
              </div>

              <div className="categories-grid">
                {categories.slice(0, 6).map((cat) => (
                  <Link
                    key={cat.id}
                    to={`/shop?category=${encodeURIComponent(cat.id)}`}
                    className="category-card"
                  >
                    <img src={resolveImageUrl(cat.image)} alt={cat.name} loading="lazy" onError={handleImageError} />
                    <div className="category-card-body">
                      <h3>{cat.name}</h3>
                      <span>{cat.product_count ?? 0} items</span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </section>

          {/* Active Offers & Special Discounts */}
          {(activeCoupons.length > 0 || discountedProducts.length > 0) && (
            <section className="section section-alt">
              <div className="container">
                <div className="section-head">
                  <div>
                    <span className="section-eyebrow">Offers &amp; Promotions</span>
                    <h2>Special Discounts &amp; Promo Codes</h2>
                    <p className="section-sub">
                      Live offers verified directly by our store backend.
                    </p>
                  </div>
                  <Link to="/offers" className="btn btn-primary btn-sm">
                    All Offers <ArrowRight size={15} />
                  </Link>
                </div>

                {activeCoupons.length > 0 && (
                  <div className="promo-deal-grid" style={{ marginBottom: 24 }}>
                    {activeCoupons.map((cpn) => (
                      <div key={cpn.id} className="promo-deal-card">
                        <div>
                          <span className="badge badge-green" style={{ marginBottom: 8 }}>
                            <Tag size={12} /> {cpn.code}
                          </span>
                          <h3 style={{ fontSize: 18, marginBottom: 4 }}>
                            {cpn.discount_type === 'percentage'
                              ? `Save ${cpn.discount_value}%${
                                  cpn.max_discount ? ` (Up to ${formatINR(cpn.max_discount)})` : ''
                                }`
                              : `Flat ${formatINR(cpn.discount_value)} Off`}
                          </h3>
                          <p style={{ fontSize: 13, color: 'var(--fv-text-muted)', margin: 0 }}>
                            {cpn.description || 'Apply at checkout for instant savings.'}
                          </p>
                        </div>
                        <Link to="/checkout" className="btn btn-outline btn-sm">
                          Use at Checkout <ArrowRight size={14} />
                        </Link>
                      </div>
                    ))}
                  </div>
                )}

                {discountedProducts.length > 0 && (
                  <div className="product-grid">
                    {discountedProducts.map((product) => (
                      <ProductCard key={product.id} product={product} />
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Featured Products */}
          <section className="section">
            <div className="container">
              <div className="section-head">
                <div>
                  <span className="section-eyebrow">Farm Picks</span>
                  <h2>Featured Products</h2>
                  <p className="section-sub">Daily staples picked fresh from local partner farms.</p>
                </div>
                <Link to="/shop" className="btn btn-primary btn-sm">
                  View All Products <ArrowRight size={15} />
                </Link>
              </div>

              <div className="product-grid">
                {featuredProducts.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            </div>
          </section>

          {/* Best-Selling Products */}
          <section className="section section-alt">
            <div className="container">
              <div className="section-head">
                <div>
                  <span className="section-eyebrow">Customer Favorites</span>
                  <h2>Best-Selling Products</h2>
                  <p className="section-sub">Most ordered fresh vegetables and fruits.</p>
                </div>
                <Link to="/shop?sort=best_selling" className="btn btn-outline btn-sm">
                  Explore Bestsellers <ArrowRight size={15} />
                </Link>
              </div>

              <div className="product-grid">
                {bestSellers.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            </div>
          </section>

          {/* Recently Added Products */}
          {newArrivals.length > 0 && (
            <section className="section">
              <div className="container">
                <div className="section-head">
                  <div>
                    <span className="section-eyebrow">Just Harvested</span>
                    <h2>Recently Added Products</h2>
                    <p className="section-sub">Newest farm arrivals added to FreshVeg.</p>
                  </div>
                  <Link to="/shop?sort=newest" className="btn btn-secondary btn-sm">
                    New Arrivals <ArrowRight size={15} />
                  </Link>
                </div>

                <div className="product-grid">
                  {newArrivals.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Recommended & Seasonal Produce */}
          {recommendedProducts.length > 0 && (
            <section className="section section-alt">
              <div className="container">
                <div className="section-head">
                  <div>
                    <span className="section-eyebrow">Curated For Your Kitchen</span>
                    <h2>Recommended Products</h2>
                    <p className="section-sub">Popular everyday essentials selected for healthy meals.</p>
                  </div>
                  <Link to="/shop?sort=popularity" className="btn btn-outline btn-sm">
                    See More <ArrowRight size={15} />
                  </Link>
                </div>

                <div className="product-grid">
                  {recommendedProducts.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              </div>
            </section>
          )}

          {seasonalProducts.length > 0 && (
            <section className="section">
              <div className="container">
                <div className="section-head">
                  <div>
                    <span className="section-eyebrow">In Season Now</span>
                    <h2>Seasonal Vegetables &amp; Fruits</h2>
                    <p className="section-sub">Peak-season harvest packed with natural flavor.</p>
                  </div>
                  <Link to="/categories" className="btn btn-secondary btn-sm">
                    Browse All Aisles <ArrowRight size={15} />
                  </Link>
                </div>

                <div className="product-grid">
                  {seasonalProducts.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Why Choose FreshVeg */}
          <section className="section section-alt">
            <div className="container">
              <div className="section-head">
                <div>
                  <span className="section-eyebrow">Our Promise</span>
                  <h2>Why Choose FreshVeg?</h2>
                </div>
              </div>

              <div className="features-grid">
                {WHY_CHOOSE.map((item) => {
                  const Icon = item.icon
                  return (
                    <div key={item.title} className="feature-card">
                      <div className="feature-icon">
                        <Icon size={24} />
                      </div>
                      <h3>{item.title}</h3>
                      <p>{item.desc}</p>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
        </>
      )}

      {/* Customer Testimonials */}
      <section className="section">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="section-eyebrow">Happy Kitchens</span>
              <h2>What Our Customers Say</h2>
            </div>
          </div>

          <div className="testimonials-grid">
            {TESTIMONIALS.map((t) => (
              <div key={t.name} className="testimonial-card">
                <div className="testimonial-stars" aria-label="5 out of 5 stars">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} size={16} fill="#f59e0b" />
                  ))}
                </div>
                <p>&ldquo;{t.quote}&rdquo;</p>
                <div className="testimonial-author">
                  <strong>{t.name}</strong>
                  <span>
                    <CheckCircle2
                      size={12}
                      style={{ display: 'inline', verticalAlign: 'middle', color: '#16834a' }}
                    />{' '}
                    Verified Buyer • {t.city}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Newsletter Subscription */}
      <section className="section section-alt">
        <div className="container">
          <div className="newsletter-box">
            <div>
              <h2>Get Weekly Harvest Updates &amp; Fresh Deals</h2>
              <p>
                Subscribe for seasonal availability alerts, farmer stories, and exclusive discounts.
              </p>
            </div>

            <form className="newsletter-form" onSubmit={handleNewsletterSubmit}>
              <input
                type="email"
                placeholder="Enter your email address"
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                required
              />
              <button type="submit" disabled={subscribing}>
                {subscribing ? 'Joining...' : 'Subscribe'}
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  )
}
