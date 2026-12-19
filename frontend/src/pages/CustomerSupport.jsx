import { useCallback, useEffect, useState } from 'react'
import { HelpCircle, Mail, MapPin, Phone, Send } from 'lucide-react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { customerPortalService } from '../services/customerPortalService'
import { orderService } from '../services/orderService'
import { formatDateTime, getErrorMessage } from '../utils/formatters'

export default function CustomerSupport() {
  const { user, isAuthenticated, isAdmin } = useAuth()
  const { showToast } = useToast()

  const [faqs, setFaqs] = useState([])
  const [contactInfo, setContactInfo] = useState({})
  const [tickets, setTickets] = useState([])
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)

  const [form, setForm] = useState({
    name: user?.full_name || '',
    email: user?.email || '',
    phone: user?.phone || '',
    order_number: '',
    subject: '',
    message: '',
  })
  const [submitting, setSubmitting] = useState(false)

  const loadSupport = useCallback(async () => {
    setLoading(true)
    try {
      const res = await customerPortalService.getSupport()
      setFaqs(res.faqs || [])
      setContactInfo(res.contact_info || {})
      setTickets(res.tickets || [])
      if (isAuthenticated && !isAdmin) {
        const ordRes = await orderService.list({ page_size: 20 })
        setOrders(ordRes.orders || [])
      }
    } catch {
      // keep silent defaults
    } finally {
      setLoading(false)
    }
  }, [isAuthenticated, isAdmin])

  useEffect(() => {
    loadSupport()
  }, [loadSupport])

  useEffect(() => {
    if (user) {
      setForm((prev) => ({
        ...prev,
        name: prev.name || user.full_name || '',
        email: prev.email || user.email || '',
        phone: prev.phone || user.phone || '',
      }))
    }
  }, [user])

  async function handleSubmit(e) {
    e.preventDefault()
    setSubmitting(true)
    try {
      const res = await customerPortalService.createSupportTicket(form)
      showToast(res.message || 'Support request submitted.', 'success')
      setForm((prev) => ({ ...prev, order_number: '', subject: '', message: '' }))
      if (res.ticket) {
        setTickets((prev) => [res.ticket, ...prev])
      }
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not submit support request.'), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <span className="section-eyebrow">Help Center</span>
          <h1>Customer Support</h1>
          <p>Browse frequently asked questions, raise an order support request, or track ticket status.</p>
        </div>

        {loading ? (
          <LoadingSpinner message="Loading customer support..." />
        ) : (
          <div className="two-col-layout">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              {/* FAQs */}
              <div className="card" style={{ padding: 24 }}>
                <h2 style={{ fontSize: 21, marginBottom: 16 }}>
                  <HelpCircle size={18} color="#16834a" style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />
                  Frequently Asked Questions
                </h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {faqs.map((faq) => (
                    <div
                      key={faq.id}
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: 'var(--fv-bg-secondary)',
                        border: '1px solid var(--fv-border)',
                      }}
                    >
                      <strong style={{ display: 'block', marginBottom: 4 }}>{faq.question}</strong>
                      <p style={{ margin: 0, fontSize: 13.5, color: 'var(--fv-text-muted)' }}>
                        {faq.answer}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Customer Support Tickets */}
              {isAuthenticated && !isAdmin && (
                <div className="card" style={{ padding: 24 }}>
                  <h2 style={{ fontSize: 20, marginBottom: 14 }}>Your Support Requests</h2>
                  {tickets.length === 0 ? (
                    <p style={{ color: 'var(--fv-text-muted)', margin: 0 }}>
                      You have not submitted any support requests yet.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {tickets.map((t) => (
                        <div
                          key={t.id}
                          style={{
                            padding: 14,
                            border: '1px solid var(--fv-border)',
                            borderRadius: 12,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                            <strong>{t.subject}</strong>
                            <span className="badge badge-green">{t.status}</span>
                          </div>
                          {t.order_number && (
                            <div style={{ fontSize: 12, color: 'var(--fv-primary)', fontWeight: 600 }}>
                              Order: {t.order_number}
                            </div>
                          )}
                          <p style={{ fontSize: 13, color: 'var(--fv-text-muted)', margin: '6px 0' }}>
                            {t.message}
                          </p>
                          <small style={{ color: 'var(--fv-text-muted)' }}>
                            Submitted {formatDateTime(t.created_at)}
                          </small>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Direct Contact Info */}
              <div className="card" style={{ padding: 22, background: 'var(--fv-bg-secondary)' }}>
                <h3 style={{ fontSize: 18, marginBottom: 12 }}>Direct Support Channels</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Mail size={16} color="#16834a" />
                    <span>{contactInfo.business_email || 'support@freshveg.local'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Phone size={16} color="#16834a" />
                    <span>{contactInfo.business_phone || '+91 98765 43210'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                    <MapPin size={16} color="#16834a" style={{ marginTop: 3 }} />
                    <span>{contactInfo.business_address || 'Green Market Hub, Sector 14, Bengaluru'}</span>
                  </div>
                </div>
              </div>

              {/* Submit Request Form */}
              <form className="card" style={{ padding: 24 }} onSubmit={handleSubmit}>
                <h2 style={{ fontSize: 20, marginBottom: 16 }}>Submit Support Request</h2>

                <div className="form-field">
                  <label>Your Name *</label>
                  <input
                    className="form-input"
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                </div>
                <div className="grid-2">
                  <div className="form-field">
                    <label>Email Address *</label>
                    <input
                      type="email"
                      className="form-input"
                      value={form.email}
                      onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label>Mobile Number</label>
                    <input
                      type="tel"
                      className="form-input"
                      value={form.phone}
                      onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    />
                  </div>
                </div>

                {orders.length > 0 && (
                  <div className="form-field">
                    <label>Related Order (Optional)</label>
                    <select
                      className="form-select"
                      value={form.order_number}
                      onChange={(e) => setForm((p) => ({ ...p, order_number: e.target.value }))}
                    >
                      <option value="">General Inquiry</option>
                      {orders.map((o) => (
                        <option key={o.id} value={o.order_number}>
                          {o.order_number} ({o.order_status})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="form-field">
                  <label>Subject *</label>
                  <input
                    className="form-input"
                    placeholder="e.g. Delivery timing or produce quality"
                    value={form.subject}
                    onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                    required
                  />
                </div>

                <div className="form-field">
                  <label>How can we help? *</label>
                  <textarea
                    rows="4"
                    className="form-textarea"
                    placeholder="Share details so our support team can resolve your issue..."
                    value={form.message}
                    onChange={(e) => setForm((p) => ({ ...p, message: e.target.value }))}
                    required
                  />
                </div>

                <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
                  <Send size={15} /> {submitting ? 'Submitting...' : 'Submit Support Request'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
