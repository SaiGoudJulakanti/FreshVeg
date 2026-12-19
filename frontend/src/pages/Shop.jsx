import { useCallback, useEffect, useState } from 'react'
import { RotateCcw, Search, SlidersHorizontal, Sparkles, Tag, X } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import LoadingSpinner from '../components/LoadingSpinner'
import Pagination from '../components/Pagination'
import ProductCard from '../components/ProductCard'
import { useDebounce } from '../hooks/useDebounce'
import { useLiveSync } from '../hooks/useLiveSync'
import { categoryService } from '../services/categoryService'
import { productService } from '../services/productService'
import { getErrorMessage } from '../utils/formatters'

export default function Shop() {
  const [searchParams, setSearchParams] = useSearchParams()

  const [search, setSearch] = useState(searchParams.get('search') || '')
  const [category, setCategory] = useState(searchParams.get('category') || 'All')
  const [discountedOnly, setDiscountedOnly] = useState(searchParams.get('offers') === 'true')
  const [minPrice, setMinPrice] = useState(searchParams.get('min_price') || '')
  const [maxPrice, setMaxPrice] = useState(searchParams.get('max_price') || '')
  const [sort, setSort] = useState(searchParams.get('sort') || 'popularity')
  const [availability, setAvailability] = useState(searchParams.get('available') || 'all')
  const [page, setPage] = useState(Number(searchParams.get('page') || 1))
  const [pageSize, setPageSize] = useState(8)

  const debouncedSearch = useDebounce(search, 300)
  const debouncedMin = useDebounce(minPrice, 350)
  const debouncedMax = useDebounce(maxPrice, 350)

  const [categories, setCategories] = useState([])
  const [products, setProducts] = useState([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const urlSearch = searchParams.get('search') || ''
    const urlCat = searchParams.get('category') || 'All'
    const urlSort = searchParams.get('sort') || ''
    const urlOffers = searchParams.get('offers') === 'true'
    if (urlSearch !== search) setSearch(urlSearch)
    if (urlCat !== category) setCategory(urlCat)
    if (urlSort && urlSort !== sort) setSort(urlSort)
    if (urlOffers !== discountedOnly) setDiscountedOnly(urlOffers)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  useEffect(() => {
    categoryService
      .list()
      .then((res) => setCategories(res.categories || []))
      .catch(() => {})
  }, [])

  const fetchProducts = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = {
        page,
        page_size: pageSize,
        sort,
      }
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim()
      if (category && category !== 'All') params.category = category
      if (discountedOnly) params.discounted = 'true'
      if (debouncedMin !== '') params.min_price = debouncedMin
      if (debouncedMax !== '') params.max_price = debouncedMax
      if (availability === 'in_stock') params.available = 'true'
      if (availability === 'out_of_stock') params.available = 'false'

      const data = await productService.list(params)
      setProducts(data.products || [])
      setTotal(data.total || 0)
      setTotalPages(data.total_pages || 1)
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load produce catalog.'))
    } finally {
      setLoading(false)
    }
  }, [page, pageSize, sort, debouncedSearch, category, discountedOnly, debouncedMin, debouncedMax, availability])

  useEffect(() => {
    fetchProducts()
  }, [fetchProducts])

  useLiveSync(fetchProducts, ['products', 'categories', 'inventory', 'reviews'], 20000)

  function handleResetFilters() {
    setSearch('')
    setCategory('All')
    setDiscountedOnly(false)
    setMinPrice('')
    setMaxPrice('')
    setSort('popularity')
    setAvailability('all')
    setPage(1)
    setPageSize(8)
    setSearchParams({})
  }

  function handleCategoryChange(catId) {
    setCategory(catId)
    setPage(1)
    const next = new URLSearchParams(searchParams)
    if (catId === 'All') {
      next.delete('category')
    } else {
      next.set('category', catId)
    }
    setSearchParams(next)
  }

  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <span className="section-eyebrow">Farm Market</span>
          <h1>Shop Fresh Vegetables &amp; Fruits</h1>
          <p>
            Search, filter by category, discounts, or price, and order fresh farm produce.
          </p>
        </div>

        {/* Quick Filter Chips */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
          <button
            type="button"
            className={`btn btn-sm ${category === 'All' && !discountedOnly && sort !== 'best_selling' ? 'btn-primary' : 'btn-outline'}`}
            onClick={handleResetFilters}
          >
            All Produce
          </button>
          <button
            type="button"
            className={`btn btn-sm ${sort === 'best_selling' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => {
              setSort('best_selling')
              setPage(1)
            }}
          >
            <Sparkles size={14} /> Best Sellers
          </button>
          <button
            type="button"
            className={`btn btn-sm ${discountedOnly ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => {
              setDiscountedOnly((v) => !v)
              setPage(1)
            }}
          >
            <Tag size={14} /> Discounted Products
          </button>
          {categories.slice(0, 6).map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`btn btn-sm ${category === cat.id ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => handleCategoryChange(cat.id)}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div className="shop-layout">
          {/* Filters Sidebar */}
          <aside className="shop-sidebar">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 18,
              }}
            >
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <SlidersHorizontal size={16} color="#16834a" /> Filters
              </strong>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleResetFilters}
              >
                <RotateCcw size={13} /> Reset
              </button>
            </div>

            <div className="filter-group">
              <h4>Categories</h4>
              <div className="filter-cat-list">
                <button
                  type="button"
                  className={`filter-cat-btn ${category === 'All' ? 'active' : ''}`}
                  onClick={() => handleCategoryChange('All')}
                >
                  <span>All Categories</span>
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`filter-cat-btn ${category === cat.id ? 'active' : ''}`}
                    onClick={() => handleCategoryChange(cat.id)}
                  >
                    <span>{cat.name}</span>
                    <small>{cat.product_count ?? 0}</small>
                  </button>
                ))}
              </div>
            </div>

            <div className="filter-group">
              <h4>Deals &amp; Offers</h4>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={discountedOnly}
                  onChange={(e) => {
                    setDiscountedOnly(e.target.checked)
                    setPage(1)
                  }}
                />
                <span>Discounted products only</span>
              </label>
            </div>

            <div className="filter-group">
              <h4>Price Range (₹)</h4>
              <div className="price-inputs">
                <input
                  type="number"
                  min="0"
                  placeholder="Min ₹"
                  className="form-input"
                  value={minPrice}
                  onChange={(e) => {
                    setMinPrice(e.target.value)
                    setPage(1)
                  }}
                />
                <input
                  type="number"
                  min="0"
                  placeholder="Max ₹"
                  className="form-input"
                  value={maxPrice}
                  onChange={(e) => {
                    setMaxPrice(e.target.value)
                    setPage(1)
                  }}
                />
              </div>
            </div>

            <div className="filter-group">
              <h4>Availability</h4>
              <select
                className="form-select"
                value={availability}
                onChange={(e) => {
                  setAvailability(e.target.value)
                  setPage(1)
                }}
              >
                <option value="all">All Items</option>
                <option value="in_stock">In Stock Only</option>
                <option value="out_of_stock">Out of Stock</option>
              </select>
            </div>
          </aside>

          {/* Main Catalog */}
          <div>
            <div className="shop-toolbar">
              <div className="shop-search-box" style={{ position: 'relative' }}>
                <Search size={17} />
                <input
                  type="search"
                  className="form-input"
                  placeholder="Search tomatoes, carrots, spinach, apples..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setPage(1)
                  }}
                />
                {search && (
                  <button
                    type="button"
                    className="nav-clear-btn"
                    style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)' }}
                    onClick={() => {
                      setSearch('')
                      setPage(1)
                    }}
                    aria-label="Clear search"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 13, color: 'var(--fv-text-muted)' }}>
                  {total} product{total === 1 ? '' : 's'}
                </span>
                <select
                  className="form-select"
                  style={{ width: 'auto', minWidth: 195 }}
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value)
                    setPage(1)
                  }}
                  aria-label="Sort products"
                >
                  <option value="popularity">Sort: Popularity</option>
                  <option value="best_selling">Best Selling</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="newest">New Arrivals</option>
                  <option value="name_asc">Name: A to Z</option>
                </select>
              </div>
            </div>

            {loading ? (
              <LoadingSpinner message="Loading fresh produce..." />
            ) : error ? (
              <div className="state-box">
                <h3>Could not load products</h3>
                <p>{error}</p>
                <button className="btn btn-primary" onClick={fetchProducts}>
                  Try Again
                </button>
              </div>
            ) : products.length === 0 ? (
              <div className="state-box">
                <Search size={38} color="#16834a" style={{ margin: '0 auto 10px' }} />
                <h3>No matching produce found</h3>
                <p>
                  Try adjusting your price range, clearing search keywords, or browsing our popular aisles below.
                </p>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 }}>
                  <button className="btn btn-primary" onClick={handleResetFilters}>
                    Clear All Filters
                  </button>
                  {categories.slice(0, 3).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setSearch('')
                        handleCategoryChange(c.id)
                      }}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div
                  className="product-grid"
                  style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}
                >
                  {products.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>

                {page < totalPages && products.length < total && (
                  <div style={{ textAlign: 'center', marginTop: 22 }}>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setPageSize((ps) => ps + 8)}
                    >
                      Load More Products ({total - products.length} remaining)
                    </button>
                  </div>
                )}

                <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
