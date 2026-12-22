import Stripe from 'stripe';
import { getCollections } from '../db/mongo.js';
import { ApiError } from '../middlewares/errorHandler.js';
import { parseObjectId } from './constants.js';

let cachedStripeKey = null;
let cachedStripeClient = null;

/**
 * Returns a configured Stripe client, throwing 503 if STRIPE_SECRET_KEY is not configured.
 */
export function getStripeClient() {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    throw new ApiError(503, 'Stripe payments are not configured on the server');
  }

  if (!cachedStripeClient || cachedStripeKey !== key) {
    cachedStripeKey = key;
    cachedStripeClient = new Stripe(key);
  }
  return cachedStripeClient;
}

/**
 * Idempotently records a paid Stripe Checkout session and marks the booking paid.
 * Used by both GET /api/payments/verify and POST /api/webhooks/stripe.
 */
export async function recordPayment(session) {
  const bookingIdRaw =
    typeof session?.metadata?.bookingId === 'string'
      ? session.metadata.bookingId.trim()
      : '';
  const bookingObjectId = parseObjectId(bookingIdRaw, 'booking ID');

  if (session?.payment_status !== 'paid') {
    throw new ApiError(400, 'Stripe session is not paid');
  }

  const { bookings, payments } = await getCollections();
  const booking = await bookings.findOne({ _id: bookingObjectId });
  if (!booking) {
    throw new ApiError(404, 'Booking not found for this payment');
  }

  if (booking.status !== 'completed') {
    throw new ApiError(400, 'Booking must be completed before payment');
  }

  const expectedAmountCents = Math.round(Number(booking.finalAmount) * 100);
  if (
    typeof session.amount_total !== 'number' ||
    session.amount_total !== expectedAmountCents
  ) {
    throw new ApiError(400, 'Payment amount does not match booking total');
  }

  const transactionId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id || session.id;

  const paidAt = new Date();
  const paymentDoc = {
    bookingId: String(booking._id),
    serviceTitle: booking.serviceTitle,
    customerName: booking.customerName,
    customerEmail: booking.customerEmail,
    technicianName: booking.technicianName,
    technicianEmail: booking.technicianEmail,
    amount: booking.finalAmount,
    currency: 'usd',
    transactionId,
    stripeSessionId: session.id,
    paymentStatus: 'paid',
    paidAt,
  };

  let savedPayment;
  try {
    const result = await payments.insertOne(paymentDoc);
    savedPayment = { ...paymentDoc, _id: result.insertedId };
  } catch (err) {
    if (err?.code === 11000) {
      savedPayment = await payments.findOne({
        $or: [
          { stripeSessionId: session.id },
          { bookingId: String(booking._id) },
        ],
      });
    } else {
      throw err;
    }
  }

  await bookings.updateOne(
    { _id: booking._id, paymentStatus: 'unpaid' },
    {
      $set: {
        paymentStatus: 'paid',
        paidAt: savedPayment?.paidAt || paidAt,
        updatedAt: paidAt,
      },
    }
  );

  return savedPayment;
}
