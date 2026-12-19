import { Link, useParams } from 'react-router-dom'

const POLICY_DOCS = {
  privacy: {
    eyebrow: 'Legal & Privacy',
    title: 'Privacy Policy',
    updated: 'Updated December 2026',
    sections: [
      {
        heading: 'Information We Collect',
        body: 'FreshVeg collects only the account information needed to deliver your produce orders: your name, username, email address, phone number, and saved delivery addresses. Passwords are stored using cryptographic hashing and are never visible in plaintext.',
      },
      {
        heading: 'How We Use Your Data',
        body: 'Your information is used strictly for order processing, delivery updates, wishlist/cart persistence, and customer support responses.',
      },
    ],
  },
  terms: {
    eyebrow: 'Store Terms',
    title: 'Terms and Conditions',
    updated: 'Updated December 2026',
    sections: [
      {
        heading: 'Orders & Pricing',
        body: 'All product prices, taxes, delivery fees, and promo code discounts are validated authoritatively on the FreshVeg backend against live catalog and stock records at checkout.',
      },
      {
        heading: 'Order Cancellations',
        body: 'Orders may be cancelled prior to packing and dispatch while in Pending, Confirmed, or Processing status.',
      },
    ],
  },
  refunds: {
    eyebrow: 'Quality Guarantee',
    title: 'Return and Refund Policy',
    updated: 'Updated December 2026',
    sections: [
      {
        heading: 'Freshness Assurance',
        body: 'If any vegetable or fruit arrives damaged or below quality standards, contact FreshVeg Customer Support with your order number within 24 hours of delivery.',
      },
      {
        heading: 'Cancelled & Prepaid Orders',
        body: 'Eligible cancellations release reserved stock immediately and update payment status accurately according to the original payment method.',
      },
    ],
  },
}

export default function PolicyPage() {
  const { type } = useParams()
  const doc = POLICY_DOCS[type] || POLICY_DOCS.privacy

  return (
    <section className="page-section">
      <div className="container" style={{ maxWidth: 820 }}>
        <div className="page-header">
          <span className="section-eyebrow">{doc.eyebrow}</span>
          <h1>{doc.title}</h1>
          <p>{doc.updated}</p>
        </div>

        <div className="card" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 22 }}>
          {doc.sections.map((sec) => (
            <div key={sec.heading}>
              <h2 style={{ fontSize: 19, marginBottom: 8 }}>{sec.heading}</h2>
              <p style={{ margin: 0, color: '#374151', lineHeight: 1.75 }}>{sec.body}</p>
            </div>
          ))}

          <div style={{ paddingTop: 12, borderTop: '1px solid var(--fv-border)', display: 'flex', gap: 12 }}>
            <Link to="/support" className="btn btn-primary btn-sm">
              Customer Support
            </Link>
            <Link to="/shop" className="btn btn-outline btn-sm">
              Back to Shop
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
