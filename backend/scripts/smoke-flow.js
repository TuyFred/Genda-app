require('dotenv').config();
const http = require('http');

function req(method, path, body, token) {
  const data = body ? JSON.stringify(body) : null;
  return new Promise((resolve, reject) => {
    const r = http.request(
      {
        hostname: '127.0.0.1',
        port: 4000,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {
            json = { raw };
          }
          resolve({ status: res.statusCode, json });
        });
      }
    );
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

(async () => {
  const emailLogin = await req('POST', '/api/auth/login', {
    username: 'passenger@kigalimoto.rw',
    password: 'password123',
  });
  console.log('email-login', emailLogin.status, emailLogin.json.message, emailLogin.json.data?.user?.role);

  const phoneLogin = await req('POST', '/api/auth/login', {
    username: '0780000003',
    password: 'password123',
  });
  console.log('phone-login', phoneLogin.status, phoneLogin.json.message);

  const riderEmail = await req('POST', '/api/auth/login', {
    username: 'rider@kigalimoto.rw',
    password: 'password123',
  });
  console.log(
    'rider-email-login',
    riderEmail.status,
    riderEmail.json.data?.rider?.is_online,
    riderEmail.json.data?.rider?.is_verified
  );

  const token = emailLogin.json.data?.token;
  if (!token) {
    console.error('No passenger token');
    process.exit(1);
  }

  const nearby = await req(
    'GET',
    '/api/riders/nearby?lat=-1.9441&lng=30.0619&radius=25',
    null,
    token
  );
  console.log('nearby', nearby.status, 'count=', nearby.json.data?.count);

  const estimate = await req(
    'POST',
    '/api/rides/estimate',
    {
      pickup_lat: -1.9441,
      pickup_lng: 30.0619,
      dropoff_lat: -1.9536,
      dropoff_lng: 30.0605,
    },
    token
  );
  console.log(
    'estimate',
    estimate.status,
    'price=',
    estimate.json.data?.estimatedPrice,
    'nearby=',
    estimate.json.data?.nearby_riders?.length
  );

  const book = await req(
    'POST',
    '/api/rides/book',
    {
      pickup_lat: -1.9441,
      pickup_lng: 30.0619,
      dropoff_lat: -1.9536,
      dropoff_lng: 30.0605,
      pickup_address: 'Kigali Center',
      dropoff_address: 'Nyamirambo',
    },
    token
  );
  console.log('book', book.status, book.json.message, 'ride=', book.json.data?.ride?.id);

  process.exit(book.status < 300 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
