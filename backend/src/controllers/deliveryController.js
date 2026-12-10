const { body } = require('express-validator');
const { query } = require('../config/db');
const { ok, fail } = require('../utils/response');
const { calculateDeliveryPrice } = require('../services/pricingService');
const { findNearbyRiders } = require('../services/riderMatchingService');
const { generateConfirmationCode } = require('../utils/helpers');

const createRules = [
  body('pickup_lat').isFloat({ min: -90, max: 90 }),
  body('pickup_lng').isFloat({ min: -180, max: 180 }),
  body('dropoff_lat').isFloat({ min: -90, max: 90 }),
  body('dropoff_lng').isFloat({ min: -180, max: 180 }),
  body('pickup_address').notEmpty(),
  body('dropoff_address').notEmpty(),
  body('recipient_name').notEmpty(),
  body('recipient_phone').notEmpty(),
  body('package_description').optional().isString(),
  body('package_weight_kg').optional().isFloat({ min: 0.1 }),
  body('rider_id').optional({ nullable: true }).isInt({ min: 1 }),
];

const estimateRules = [
  body('pickup_lat').isFloat({ min: -90, max: 90 }),
  body('pickup_lng').isFloat({ min: -180, max: 180 }),
  body('dropoff_lat').isFloat({ min: -90, max: 90 }),
  body('dropoff_lng').isFloat({ min: -180, max: 180 }),
  body('package_weight_kg').optional().isFloat({ min: 0.1 }),
];

async function estimate(req, res) {
  try {
    const {
      pickup_lat,
      pickup_lng,
      dropoff_lat,
      dropoff_lng,
      package_weight_kg = 1,
    } = req.body;

    const price = await calculateDeliveryPrice(
      Number(pickup_lat),
      Number(pickup_lng),
      Number(dropoff_lat),
      Number(dropoff_lng),
      Number(package_weight_kg) || 1
    );
    // Wide search so packages find a helper quickly across Kigali
    let nearby = await findNearbyRiders(Number(pickup_lat), Number(pickup_lng), 40);
    if (!nearby.length) {
      nearby = await findNearbyRiders(Number(pickup_lat), Number(pickup_lng), 120);
    }
    return ok(res, {
      price: {
        distanceKm: price.distanceKm,
        estimatedPrice: price.estimatedPrice,
        etaSeconds: price.etaSeconds,
        etaMinutes: price.etaMinutes,
        weightKg: price.weightKg,
        currency: price.currency || 'RWF',
        fare_to_pay_rider: price.fare_to_pay_rider || price.estimatedPrice,
      },
      nearby_riders: nearby,
      riders: nearby,
      route_coordinates: price.route_coordinates || [],
    });
  } catch (err) {
    console.error('delivery estimate error', err);
    return fail(res, 'Failed to estimate delivery', 500);
  }
}

async function create(req, res) {
  try {
    const {
      pickup_lat,
      pickup_lng,
      dropoff_lat,
      dropoff_lng,
      pickup_address,
      dropoff_address,
      recipient_name,
      recipient_phone,
      package_description,
      package_weight_kg = 1,
      payment_method = 'cash',
      rider_id: requestedRiderId,
    } = req.body;

    const price = await calculateDeliveryPrice(
      pickup_lat,
      pickup_lng,
      dropoff_lat,
      dropoff_lng,
      package_weight_kg
    );

    const nearby = await findNearbyRiders(pickup_lat, pickup_lng, 15);
    let riderId = null;
    if (requestedRiderId) {
      const match = nearby.find((r) => String(r.rider_id) === String(requestedRiderId));
      if (!match) {
        return fail(res, 'Selected rider is not available near this pickup', 400);
      }
      riderId = Number(requestedRiderId);
    }

    const code = generateConfirmationCode();

    const result = await query(
      `INSERT INTO deliveries
       (customer_id, rider_id, pickup_address, pickup_lat, pickup_lng,
        dropoff_address, dropoff_lat, dropoff_lng, recipient_name, recipient_phone,
        package_description, package_weight_kg, distance_km, estimated_price,
        confirmation_code, status, payment_method)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id,
        riderId,
        pickup_address,
        pickup_lat,
        pickup_lng,
        dropoff_address,
        dropoff_lat,
        dropoff_lng,
        recipient_name,
        recipient_phone,
        package_description || null,
        package_weight_kg,
        price.distanceKm,
        price.estimatedPrice,
        code,
        'requested',
        payment_method,
      ]
    );

    const [delivery] = await query('SELECT * FROM deliveries WHERE id = ?', [result.insertId]);

    try {
      const io = req.app.get('io');
      if (io && riderId) {
        io.to(`rider:${riderId}`).emit('delivery:new', { delivery });
        io.to('riders:online').emit('delivery:new', { delivery_id: delivery.id, rider_id: riderId });
      }
    } catch {
      /* ignore socket errors */
    }

    return ok(
      res,
      { delivery, price, nearby_riders: nearby },
      riderId ? 'Delivery requested — waiting for rider' : 'Delivery created',
      201
    );
  } catch (err) {
    console.error('delivery create error', err);
    return fail(res, 'Failed to create delivery', 500);
  }
}

async function myDeliveries(req, res) {
  try {
    const rows = await query(
      `SELECT d.*,
              ru.full_name AS rider_name,
              ru.phone AS rider_phone,
              v.plate_number
       FROM deliveries d
       LEFT JOIN riders r ON r.id = d.rider_id
       LEFT JOIN users ru ON ru.id = r.user_id
       LEFT JOIN vehicles v ON v.rider_id = r.id AND v.is_active = 1
       WHERE d.customer_id = ?
       ORDER BY d.created_at DESC
       LIMIT 50`,
      [req.user.id]
    );
    return ok(res, { deliveries: rows });
  } catch (err) {
    return fail(res, 'Failed to load deliveries', 500);
  }
}

async function riderInbox(req, res) {
  try {
    if (req.user.role !== 'rider') {
      return ok(res, { deliveries: [] });
    }
    const [rider] = await query('SELECT id FROM riders WHERE user_id = ? LIMIT 1', [req.user.id]);
    if (!rider) return ok(res, { deliveries: [] });
    try {
      const rows = await query(
        `SELECT d.*,
                cu.full_name AS customer_name,
                cu.phone AS customer_phone
         FROM deliveries d
         JOIN users cu ON cu.id = d.customer_id
         WHERE d.rider_id = ?
           AND d.status IN ('requested', 'accepted', 'picked_up', 'in_transit')
         ORDER BY d.created_at DESC
         LIMIT 30`,
        [rider.id]
      );
      return ok(res, { deliveries: rows });
    } catch (sqlErr) {
      // Missing deliveries table on older DBs — never 404-spam the client.
      console.warn('riderInbox', sqlErr?.message || sqlErr);
      return ok(res, { deliveries: [] });
    }
  } catch (err) {
    console.warn('riderInbox', err?.message || err);
    return ok(res, { deliveries: [] });
  }
}

async function updateStatus(req, res) {
  try {
    const { status, proof_photo_url, confirmation_code } = req.body;
    const [delivery] = await query('SELECT * FROM deliveries WHERE id = ?', [req.params.id]);
    if (!delivery) return fail(res, 'Delivery not found', 404);

    if (req.user.role === 'rider') {
      const [rider] = await query('SELECT id FROM riders WHERE user_id = ? LIMIT 1', [req.user.id]);
      if (!rider || Number(delivery.rider_id) !== Number(rider.id)) {
        return fail(res, 'Not your delivery', 403);
      }
    }

    if (status === 'delivered') {
      if (confirmation_code && confirmation_code !== delivery.confirmation_code) {
        return fail(res, 'Invalid confirmation code', 400);
      }
    }

    if (status === 'declined') {
      await query('UPDATE deliveries SET rider_id = NULL, status = ? WHERE id = ?', [
        'requested',
        delivery.id,
      ]);
      const [updated] = await query('SELECT * FROM deliveries WHERE id = ?', [req.params.id]);
      return ok(res, { delivery: updated });
    }

    await query(
      `UPDATE deliveries SET status = ?, proof_photo_url = COALESCE(?, proof_photo_url),
       final_price = IF(? = 'delivered', estimated_price, final_price),
       payment_status = IF(? = 'delivered', 'paid', payment_status)
       WHERE id = ?`,
      [status, proof_photo_url || null, status, status, req.params.id]
    );

    if (status === 'delivered') {
      const amount = delivery.final_price || delivery.estimated_price || 0;
      const [existingPay] = await query(
        `SELECT id FROM payments WHERE delivery_id = ? AND purpose = 'delivery' LIMIT 1`,
        [delivery.id]
      );
      if (!existingPay) {
        await query(
          `INSERT INTO payments (user_id, delivery_id, amount, method, provider, purpose, status)
           VALUES (?, ?, ?, ?, ?, 'delivery', 'completed')`,
          [
            delivery.customer_id,
            delivery.id,
            amount,
            delivery.payment_method || 'cash',
            delivery.payment_method === 'cash' ? 'cash' : 'mtn',
          ]
        );
      }
    }

    const [updated] = await query('SELECT * FROM deliveries WHERE id = ?', [req.params.id]);
    return ok(res, { delivery: updated });
  } catch (err) {
    return fail(res, 'Failed to update delivery', 500);
  }
}

module.exports = {
  create,
  estimate,
  myDeliveries,
  riderInbox,
  updateStatus,
  createRules,
  estimateRules,
};
