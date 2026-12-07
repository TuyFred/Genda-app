const { query } = require('../config/db');
const { sqlDateFilter } = require('../utils/helpers');

function csvCell(v) {
  const s = v == null ? '' : String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function fmtWhen(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-GB', {
    timeZone: 'Africa/Kigali',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtMoney(value) {
  const n = Number(value || 0);
  return `${Math.round(n).toLocaleString('en-US')} RWF`;
}

function fmtKm(value) {
  const n = Number(value || 0);
  return n ? `${n.toFixed(2)} km` : '';
}

function yesNo(v) {
  return Number(v) === 1 || v === true || v === '1' ? 'Yes' : 'No';
}

function periodLabel(reqQuery = {}) {
  const from = String(reqQuery.from || '').trim();
  const to = String(reqQuery.to || '').trim();
  if (from && to) return `${from} to ${to}`;
  if (from) return `From ${from}`;
  if (to) return `Until ${to}`;
  const period = String(reqQuery.period || 'all');
  if (period === 'today') return 'Today';
  if (period === 'week') return 'Last 7 days';
  if (period === 'month') return 'Last 30 days';
  if (period === 'year') return 'This year';
  return 'All dates';
}

function toCsv(report) {
  const meta = [
    [report.title || 'GENDA report'],
    ['ZADOK DIGITAL SOLUTIONS · GENDA'],
    ['Period', periodLabel(report.query)],
    ['Generated', new Date().toLocaleString('en-GB', { timeZone: 'Africa/Kigali' })],
    ['Records', String((report.rows || []).length)],
    [],
  ]
    .map((row) => row.map(csvCell).join(','))
    .join('\n');
  const head = report.headers.map((h) => csvCell(h.label)).join(',');
  const body = (report.rows || [])
    .map((row) => report.headers.map((h) => csvCell(row[h.key])).join(','))
    .join('\n');
  return `\uFEFF${meta}\n${head}\n${body}\n`;
}

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function toHtml(report) {
  const generated = new Date().toLocaleString('en-GB', { timeZone: 'Africa/Kigali' });
  const headers = report.headers || [];
  const rows = report.rows || [];
  const summary = report.summary || [];
  const summaryHtml = summary.length
    ? `<div class="kpis">${summary
        .map(
          (s) =>
            `<div class="kpi"><div class="k">${esc(s.label)}</div><div class="v">${esc(s.value)}</div></div>`
        )
        .join('')}</div>`
    : '';
  const head = headers.map((h) => `<th>${esc(h.label)}</th>`).join('');
  const body = rows.length
    ? rows
        .map(
          (row, i) =>
            `<tr class="${i % 2 ? 'alt' : ''}">${headers
              .map((h) => `<td>${esc(row[h.key])}</td>`)
              .join('')}</tr>`
        )
        .join('')
    : `<tr><td colspan="${Math.max(headers.length, 1)}" class="empty">No records in this period</td></tr>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(report.title)} · GENDA</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: "Segoe UI", Arial, sans-serif; color: #1A1D26; margin: 0; padding: 18px; }
    .letterhead { display:flex; justify-content:space-between; gap:16px; align-items:flex-start;
      border-bottom: 4px solid #7B61FF; padding-bottom: 14px; margin-bottom: 16px; }
    .mark { width:42px; height:42px; border-radius:12px; background:#7B61FF; color:#fff;
      font-weight:800; display:flex; align-items:center; justify-content:center; font-size:13px; }
    .brand-name { font-size:22px; font-weight:800; color:#5B45D6; margin:0; }
    .company { font-size:11px; letter-spacing:.08em; text-transform:uppercase; color:#8A8F9C; margin-top:3px; }
    .meta { text-align:right; font-size:12px; color:#5B45D6; line-height:1.5; }
    h1 { margin: 0 0 4px; font-size:18px; }
    .sub { color:#8A8F9C; font-size:12px; margin-bottom: 14px; }
    .kpis { display:flex; flex-wrap:wrap; gap:10px; margin: 0 0 16px; }
    .kpi { background:#F0ECFF; border:1px solid #E4DDFC; border-radius:12px; padding:10px 14px; min-width:130px; }
    .kpi .k { font-size:10px; color:#5B45D6; font-weight:800; text-transform:uppercase; letter-spacing:.04em; }
    .kpi .v { font-size:18px; font-weight:800; margin-top:2px; }
    table { width:100%; border-collapse:collapse; font-size:10.5px; }
    th { background:#7B61FF; color:#fff; text-align:left; padding:8px 7px; font-weight:700; }
    td { padding:7px; border-bottom:1px solid #E8EAF0; vertical-align:top; }
    tr.alt td { background:#F7F8FC; }
    td.empty { text-align:center; padding:28px; color:#8A8F9C; font-weight:700; }
    .foot { margin-top:16px; color:#8A8F9C; font-size:10px; display:flex; justify-content:space-between; gap:12px; }
  </style>
</head>
<body>
  <div class="letterhead">
    <div style="display:flex;gap:12px;align-items:center">
      <div class="mark">G</div>
      <div>
        <p class="brand-name">GENDA</p>
        <div class="company">ZADOK DIGITAL SOLUTIONS · Move Freely</div>
      </div>
    </div>
    <div class="meta">
      <div><strong>Official operations report</strong></div>
      <div>Period: ${esc(periodLabel(report.query))}</div>
      <div>${esc(generated)} (Africa/Kigali)</div>
      <div>Support 079 309 3612</div>
    </div>
  </div>
  <h1>${esc(report.title)}</h1>
  <div class="sub">${esc(report.subtitle || 'Confidential · for GENDA operations only')}</div>
  ${summaryHtml}
  <table>
    <thead><tr>${head}</tr></thead>
    <tbody>${body}</tbody>
  </table>
  <div class="foot">
    <span>${rows.length} record(s)</span>
    <span>GENDA · Cash to rider · Do not circulate outside operations</span>
  </div>
</body>
</html>`;
}

function whenSql(reqQuery, column) {
  return sqlDateFilter(reqQuery || {}, column);
}

function withQuery(report, reqQuery) {
  return { ...report, query: reqQuery || {} };
}

async function tripsReport(reqQuery = {}, scope = {}) {
  const dates = whenSql(reqQuery, 'ri.created_at');
  const params = [];
  let where = '1=1';
  if (scope.passengerId) {
    where += ' AND ri.passenger_id = ?';
    params.push(scope.passengerId);
  }
  if (scope.riderId) {
    where += ' AND ri.rider_id = ?';
    params.push(scope.riderId);
  }
  where += dates.sql;
  params.push(...dates.params);
  const rows = await query(
    `SELECT ri.id, ri.status, ri.pickup_address, ri.dropoff_address,
            ri.pickup_lat, ri.pickup_lng, ri.dropoff_lat, ri.dropoff_lng,
            ri.distance_km, ri.estimated_price, ri.final_price, ri.created_at,
            ri.accepted_at, ri.started_at, ri.completed_at, ri.actual_duration_seconds,
            ri.route_coordinates, ri.planned_route_coordinates,
            pu.full_name AS passenger_name, pu.phone AS passenger_phone,
            ru.full_name AS rider_name, ru.phone AS rider_phone,
            v.plate_number,
            (SELECT COUNT(*) FROM ride_locations rl WHERE rl.ride_id = ri.id) AS gps_points
     FROM rides ri
     JOIN users pu ON pu.id = ri.passenger_id
     LEFT JOIN riders rd ON rd.id = ri.rider_id
     LEFT JOIN users ru ON ru.id = rd.user_id
     LEFT JOIN vehicles v ON v.id = ri.vehicle_id
     WHERE ${where}
     ORDER BY ri.created_at DESC
     LIMIT 3000`,
    params
  );
  const headers = [
    { key: 'id', label: 'Trip #' },
    { key: 'status', label: 'Status' },
    { key: 'created_at', label: 'Booked (Kigali)' },
    { key: 'accepted_at', label: 'Accepted (Kigali)' },
    { key: 'started_at', label: 'Trip started (Kigali)' },
    { key: 'completed_at', label: 'Ended (Kigali)' },
    { key: 'duration', label: 'Duration' },
    { key: 'passenger_name', label: 'Passenger' },
    { key: 'passenger_phone', label: 'Passenger phone' },
    { key: 'rider_name', label: 'Rider' },
    { key: 'rider_phone', label: 'Rider phone' },
    { key: 'plate_number', label: 'Plate' },
    { key: 'pickup_address', label: 'Pickup (street / cell / sector)' },
    { key: 'pickup_gps', label: 'Pickup GPS' },
    { key: 'dropoff_address', label: 'Destination' },
    { key: 'dropoff_gps', label: 'Destination GPS' },
    { key: 'distance_km', label: 'Distance' },
    { key: 'fare', label: 'Fare' },
    { key: 'gps_points', label: 'GPS trail points' },
    { key: 'has_planned_route', label: 'Planned route saved' },
    { key: 'has_actual_route', label: 'Actual route saved' },
  ];
  const mapped = rows.map((r) => {
    const durSec = Number(r.actual_duration_seconds || 0);
    const duration =
      durSec > 0
        ? `${Math.floor(durSec / 60)} min ${durSec % 60}s`
        : r.started_at && r.completed_at
          ? ''
          : '';
    return {
      id: r.id,
      status: String(r.status || '').replace(/_/g, ' '),
      created_at: fmtWhen(r.created_at),
      accepted_at: fmtWhen(r.accepted_at),
      started_at: fmtWhen(r.started_at),
      completed_at: fmtWhen(r.completed_at),
      duration,
      passenger_name: r.passenger_name || '',
      passenger_phone: r.passenger_phone || '',
      rider_name: r.rider_name || '—',
      rider_phone: r.rider_phone || '—',
      plate_number: r.plate_number || '—',
      pickup_address: r.pickup_address || '',
      pickup_gps:
        r.pickup_lat != null ? `${Number(r.pickup_lat).toFixed(6)}, ${Number(r.pickup_lng).toFixed(6)}` : '',
      dropoff_address: r.dropoff_address || '',
      dropoff_gps:
        r.dropoff_lat != null ? `${Number(r.dropoff_lat).toFixed(6)}, ${Number(r.dropoff_lng).toFixed(6)}` : '',
      distance_km: fmtKm(r.distance_km),
      fare: fmtMoney(r.final_price || r.estimated_price || 0),
      gps_points: Number(r.gps_points || 0),
      has_planned_route: yesNo(!!r.planned_route_coordinates || !!r.route_coordinates),
      has_actual_route: yesNo(!!r.route_coordinates),
    };
  });
  const completed = rows.filter((r) => r.status === 'completed').length;
  const fares = rows.reduce((s, r) => s + Number(r.final_price || r.estimated_price || 0), 0);
  return withQuery(
    {
      title: 'GENDA trip report',
      subtitle: `Pickup, destination, GPS and cash fares · ${periodLabel(reqQuery)}`,
      headers,
      rows: mapped,
      summary: [
        { label: 'Trips', value: mapped.length },
        { label: 'Completed', value: completed },
        { label: 'Fares', value: fmtMoney(fares) },
      ],
    },
    reqQuery
  );
}

async function usersReport(reqQuery = {}) {
  const dates = whenSql(reqQuery, 'created_at');
  const rows = await query(
    `SELECT id, full_name, phone, email, role, is_active, created_at
     FROM users WHERE deleted_at IS NULL ${dates.sql} ORDER BY created_at DESC LIMIT 3000`,
    dates.params
  );
  return withQuery(
    {
      title: 'GENDA users report',
      subtitle: `Registered accounts · ${periodLabel(reqQuery)}`,
      headers: [
        { key: 'id', label: 'ID' },
        { key: 'full_name', label: 'Name' },
        { key: 'phone', label: 'Phone' },
        { key: 'email', label: 'Email' },
        { key: 'role', label: 'Role' },
        { key: 'is_active', label: 'Active' },
        { key: 'created_at', label: 'Created' },
      ],
      rows: rows.map((r) => ({
        ...r,
        is_active: yesNo(r.is_active),
        created_at: fmtWhen(r.created_at),
      })),
      summary: [{ label: 'Users', value: rows.length }],
    },
    reqQuery
  );
}

async function ridersReport(reqQuery = {}) {
  const dates = whenSql(reqQuery, 'u.created_at');
  const rows = await query(
    `SELECT r.id, u.full_name, u.phone, u.email, r.is_verified, r.is_online, r.rating_avg,
            r.total_rides, r.total_earnings, v.plate_number, v.moto_type, v.brand, v.model, v.color
     FROM riders r
     JOIN users u ON u.id = r.user_id
     LEFT JOIN vehicles v ON v.rider_id = r.id AND v.is_active = 1
     WHERE u.deleted_at IS NULL ${dates.sql}
     ORDER BY r.total_rides DESC
     LIMIT 2000`,
    dates.params
  );
  return withQuery(
    {
      title: 'GENDA riders report',
      subtitle: `Verified fleet and earnings · ${periodLabel(reqQuery)}`,
      headers: [
        { key: 'full_name', label: 'Name' },
        { key: 'phone', label: 'Phone' },
        { key: 'plate_number', label: 'Plate' },
        { key: 'moto_type', label: 'Moto' },
        { key: 'is_verified', label: 'Verified' },
        { key: 'is_online', label: 'Online' },
        { key: 'rating_avg', label: 'Rating' },
        { key: 'total_rides', label: 'Trips' },
        { key: 'total_earnings', label: 'Earnings' },
      ],
      rows: rows.map((r) => ({
        ...r,
        is_verified: yesNo(r.is_verified),
        is_online: yesNo(r.is_online),
        rating_avg: Number(r.rating_avg || 0).toFixed(1),
        total_earnings: fmtMoney(r.total_earnings),
      })),
      summary: [{ label: 'Riders', value: rows.length }],
    },
    reqQuery
  );
}

async function paymentsReport(reqQuery = {}) {
  const dates = whenSql(reqQuery, 'p.created_at');
  const rows = await query(
    `SELECT p.id, p.amount, p.status, p.created_at, u.full_name, u.phone, u.email
     FROM payments p
     JOIN users u ON u.id = p.user_id
     WHERE p.purpose = 'rider_subscription' ${dates.sql}
     ORDER BY p.created_at DESC
     LIMIT 2000`,
    dates.params
  );
  const total = rows.reduce((s, r) => s + Number(r.amount || 0), 0);
  return withQuery(
    {
      title: 'GENDA payments report',
      subtitle: `Rider subscriptions · ${periodLabel(reqQuery)}`,
      headers: [
        { key: 'id', label: 'ID' },
        { key: 'full_name', label: 'Name' },
        { key: 'phone', label: 'Phone' },
        { key: 'amount', label: 'Amount' },
        { key: 'status', label: 'Status' },
        { key: 'created_at', label: 'Date' },
      ],
      rows: rows.map((r) => ({
        ...r,
        amount: fmtMoney(r.amount),
        created_at: fmtWhen(r.created_at),
      })),
      summary: [
        { label: 'Payments', value: rows.length },
        { label: 'Total', value: fmtMoney(total) },
      ],
    },
    reqQuery
  );
}

async function sosReport(reqQuery = {}) {
  const dates = whenSql(reqQuery, 'e.created_at');
  const rows = await query(
    `SELECT e.id, e.note, e.created_at, u.full_name, u.phone, u.role, e.ride_id,
            ri.pickup_address, ri.dropoff_address
     FROM emergency_alerts e
     JOIN users u ON u.id = e.user_id
     LEFT JOIN rides ri ON ri.id = e.ride_id
     WHERE 1=1 ${dates.sql}
     ORDER BY e.created_at DESC
     LIMIT 1000`,
    dates.params
  );
  return withQuery(
    {
      title: 'GENDA SOS report',
      subtitle: `Emergency alerts · ${periodLabel(reqQuery)}`,
      headers: [
        { key: 'id', label: 'SOS #' },
        { key: 'created_at', label: 'Time' },
        { key: 'full_name', label: 'Name' },
        { key: 'phone', label: 'Phone' },
        { key: 'role', label: 'Role' },
        { key: 'ride_id', label: 'Trip #' },
        { key: 'pickup_address', label: 'Pickup' },
        { key: 'dropoff_address', label: 'Destination' },
        { key: 'note', label: 'Note' },
      ],
      rows: rows.map((r) => ({ ...r, created_at: fmtWhen(r.created_at) })),
      summary: [{ label: 'Alerts', value: rows.length }],
    },
    reqQuery
  );
}

async function overviewReport(reqQuery = {}) {
  const trips = await tripsReport(reqQuery);
  return {
    ...trips,
    title: 'GENDA operations overview',
    subtitle: `Trips, locations and fares · ${periodLabel(reqQuery)}`,
  };
}

async function buildReport(kind, reqQuery, scope) {
  if (kind === 'users') return usersReport(reqQuery);
  if (kind === 'riders') return ridersReport(reqQuery);
  if (kind === 'payments') return paymentsReport(reqQuery);
  if (kind === 'sos') return sosReport(reqQuery);
  if (kind === 'overview') return overviewReport(reqQuery);
  return tripsReport(reqQuery, scope);
}

function sendReport(res, report, format, filename) {
  const fmt = String(format || 'csv').toLowerCase();
  const safe = String(filename || 'genda-report').replace(/[^\w.-]+/g, '_');
  if (fmt === 'html' || fmt === 'pdf') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="${safe}.html"`);
    return res.send(toHtml(report));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safe}.csv"`);
  return res.send(toCsv(report));
}

module.exports = { buildReport, sendReport, tripsReport };
