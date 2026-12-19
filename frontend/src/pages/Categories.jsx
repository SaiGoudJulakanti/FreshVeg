import { useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import LoadingSpinner from '../components/LoadingSpinner'
import { categoryService } from '../services/categoryService'
import { getErrorMessage, handleImageError, resolveImageUrl } from '../utils/formatters'

export default function Categories() {
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    categoryService
      .list()
      .then((res) => setCategories(res.categories || []))
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false))
  }, [])

  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <span className="section-eyebrow">FreshVeg Aisles</span>
          <h1>Vegetable Categories</h1>
          <p>Explore our fresh produce organized cleanly by type and kitchen need.</p>
        </div>

        {loading ? (
          <LoadingSpinner message="Loading categories..." />
        ) : error ? (
          <div className="state-box">
            <h3>Failed to load categories</h3>
            <p>{error}</p>
          </div>
        ) : categories.length === 0 ? (
          <div className="state-box">
            <h3>No categories available</h3>
            <p>Check back soon for fresh categories.</p>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: 22,
            }}
          >
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={`/shop?category=${encodeURIComponent(cat.id)}`}
                className="card"
                style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
              >
                <img
                  src={resolveImageUrl(cat.image)}
                  alt={cat.name}
                  style={{ width: '100%', height: 190, objectFit: 'cover' }}
                  onError={handleImageError}
                />
                <div style={{ padding: 20, flex: 1, display: 'flex', flexDirection: 'column' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 8,
                    }}
                  >
                    <h3 style={{ fontSize: 19 }}>{cat.name}</h3>
                    <span className="badge badge-green">{cat.product_count ?? 0} items</span>
                  </div>
                  <p style={{ fontSize: 14, color: 'var(--fv-text-muted)', marginBottom: 16 }}>
                    {cat.description || 'Fresh farm-picked vegetables ready for home delivery.'}
                  </p>
                  <span
                    style={{
                      marginTop: 'auto',
                      color: 'var(--fv-primary)',
                      fontWeight: 600,
                      fontSize: 14,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    Browse {cat.name} <ArrowRight size={15} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
