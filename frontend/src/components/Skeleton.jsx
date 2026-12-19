export function SkeletonBlock({ height = 18, width = '100%', radius = 8, style = {} }) {
  return (
    <div
      className="fv-skeleton"
      style={{ height, width, borderRadius: radius, ...style }}
      aria-hidden="true"
    />
  )
}

export function AdminDashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard">
      <div style={{ marginBottom: 24 }}>
        <SkeletonBlock height={28} width={220} style={{ marginBottom: 8 }} />
        <SkeletonBlock height={15} width={300} />
      </div>

      <div className="admin-kpi-grid">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="admin-kpi-card">
            <SkeletonBlock height={44} width={44} radius={12} />
            <div style={{ flex: 1 }}>
              <SkeletonBlock height={13} width="55%" style={{ marginBottom: 8 }} />
              <SkeletonBlock height={26} width="70%" style={{ marginBottom: 6 }} />
              <SkeletonBlock height={12} width="45%" />
            </div>
          </div>
        ))}
      </div>

      <div className="admin-charts-grid">
        <div className="chart-card">
          <SkeletonBlock height={20} width={210} style={{ marginBottom: 18 }} />
          <SkeletonBlock height={210} radius={12} />
        </div>
        <div className="chart-card">
          <SkeletonBlock height={20} width={180} style={{ marginBottom: 18 }} />
          <SkeletonBlock height={210} radius={12} />
        </div>
      </div>
    </div>
  )
}

export function TableSkeleton({ rows = 6, cols = 6 }) {
  return (
    <div className="table-wrap" aria-busy="true" aria-label="Loading table">
      <table className="data-table">
        <thead>
          <tr>
            {Array.from({ length: cols }).map((_, idx) => (
              <th key={idx}>
                <SkeletonBlock height={12} width="70%" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }).map((_, rIdx) => (
            <tr key={rIdx}>
              {Array.from({ length: cols }).map((__, cIdx) => (
                <td key={cIdx}>
                  <SkeletonBlock height={16} width={cIdx === 0 ? '85%' : '65%'} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
