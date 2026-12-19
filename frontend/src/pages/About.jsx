import { Award, CheckCircle2, HeartHandshake, Leaf, ShieldCheck, Truck } from 'lucide-react'
import { Link } from 'react-router-dom'

const FARM_IMAGE =
  'https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=1000&auto=format&fit=crop&q=80'

export default function About() {
  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <span className="section-eyebrow">About FreshVeg</span>
          <h1>Farm-Fresh Vegetables, Delivered with Care</h1>
          <p>Connecting local growers directly with families seeking clean, honest daily produce.</p>
        </div>

        {/* Story Split */}
        <div
          className="card"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: 32,
            padding: 28,
            alignItems: 'center',
            marginBottom: 42,
            background: 'var(--fv-bg-secondary)',
          }}
        >
          <img
            src={FARM_IMAGE}
            alt="Green vegetable farmland at sunrise"
            style={{ width: '100%', height: 360, objectFit: 'cover', borderRadius: 16 }}
          />
          <div>
            <span className="section-eyebrow">Our Story</span>
            <h2 style={{ fontSize: 28, marginBottom: 14 }}>Born from a Simpler Way to Shop Fresh</h2>
            <p style={{ color: '#46544a', marginBottom: 14 }}>
              FreshVeg started with a clear observation: fresh vegetables often spend days passing
              through crowded mandis and storage hubs before reaching your kitchen. By partnering
              directly with trusted regional farmers, we shorten that journey to hours.
            </p>
            <p style={{ color: '#46544a', marginBottom: 20 }}>
              Every morning, our sourcing team inspects harvest batches for crispness, natural
              color, and clean handling before packing your order for doorstep delivery.
            </p>
            <Link to="/shop" className="btn btn-primary">
              Explore Today&apos;s Harvest
            </Link>
          </div>
        </div>

        {/* Mission & Vision */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 22,
            marginBottom: 42,
          }}
        >
          <div className="card" style={{ padding: 26 }}>
            <div className="feature-icon">
              <Leaf size={24} />
            </div>
            <h3 style={{ fontSize: 21, marginBottom: 10 }}>Our Mission</h3>
            <p style={{ color: 'var(--fv-text-muted)' }}>
              Make nutritious, farm-fresh vegetables effortless and affordable for every household
              while ensuring fair, transparent returns for local growers.
            </p>
          </div>

          <div className="card" style={{ padding: 26 }}>
            <div className="feature-icon">
              <HeartHandshake size={24} />
            </div>
            <h3 style={{ fontSize: 21, marginBottom: 10 }}>Our Vision</h3>
            <p style={{ color: 'var(--fv-text-muted)' }}>
              Build India&apos;s most trusted neighborhood fresh-produce network—celebrating seasonal
              eating, zero-waste cold chains, and sustainable farming.
            </p>
          </div>

          <div className="card" style={{ padding: 26 }}>
            <div className="feature-icon">
              <Award size={24} />
            </div>
            <h3 style={{ fontSize: 21, marginBottom: 10 }}>Our Quality Standards</h3>
            <p style={{ color: 'var(--fv-text-muted)' }}>
              Three-stage sorting for freshness, accurate digital weighing, hygienic food-grade
              packing, and strict no-artificial-wax policy.
            </p>
          </div>
        </div>

        {/* Why Choose FreshVeg */}
        <div className="card" style={{ padding: 30 }}>
          <h2 style={{ fontSize: 24, marginBottom: 18 }}>Why Families Choose FreshVeg</h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 18,
            }}
          >
            {[
              { icon: CheckCircle2, title: 'Daily Morning Harvest', text: 'Fresh stock replenished every day.' },
              { icon: Truck, title: 'Reliable Delivery', text: 'On-time doorstep drop with live status.' },
              { icon: ShieldCheck, title: 'Transparent Pricing', text: 'Clear unit weights and fair ₹ prices.' },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div key={item.title} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <Icon size={20} color="#198754" style={{ marginTop: 3, flexShrink: 0 }} />
                  <div>
                    <strong style={{ display: 'block', marginBottom: 4 }}>{item.title}</strong>
                    <span style={{ fontSize: 14, color: 'var(--fv-text-muted)' }}>{item.text}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
