import { Router } from 'express';
import { getCollections } from '../db/mongo.js';
import { verifyCustomer, verifyToken } from '../middlewares/auth.js';
import { ApiError } from '../middlewares/errorHandler.js';
import { parseObjectId } from '../utils/constants.js';
import { getStripeClient, recordPayment } from '../utils/payments.js';

const router = Router();

router.use(verifyToken, verifyCustomer);

router.post('/create-checkout-session', async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return next(new ApiError(400, 'Request body must be an object'));
    }

    const bookingIdRaw =
      typeof req.body.bookingId === 'string' ? req.body.bookingId.trim() : '';
    const bookingObjectId = parseObjectId(bookingIdRaw, 'booking ID');

    const { bookings, payments } = await getCollections();
    const booking = await bookings.findOne({ _id: bookingObjectId });

    if (!booking) {
      return next(new ApiError(404, 'Booking not found'));
    }
    if (booking.customerEmail !== req.user.email) {
      return next(new ApiError(403, 'You do not own this booking'));
    }
    if (booking.status !== 'completed') {
      return next(
        new ApiError(400, 'Payment is only available for completed bookings')
      );
    }
    if (booking.paymentStatus === 'paid') {
      return next(new ApiError(409, 'This booking has already been paid'));
    }

    const existingPayment = await payments.findOne({
      bookingId: String(booking._id),
    });
    if (existingPayment) {
      return next(new ApiError(409, 'This booking has already been paid'));
    }

    const unitAmount = Math.round(Number(booking.finalAmount) * 100);
    if (!Number.isFinite(unitAmount) || unitAmount <= 0) {
      return next(new ApiError(400, 'Booking final amount is invalid'));
    }

    const stripe = getStripeClient();
    const clientUrl = (
      process.env.CLIENT_URL || 'http://localhost:3000'
    ).replace(/\/+$/, '');

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      customer_email: req.user.email,
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: booking.serviceTitle || 'FixMate Repair Service',
              description: `Repair service by ${booking.technicianName || 'FixMate Technician'}`,
            },
            unit_amount: unitAmount,
          },
          quantity: 1,
        },
      ],
      success_url: `${clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/payment/cancel`,
      metadata: {
        bookingId: String(booking._id),
        customerEmail: req.user.email,
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        url: session.url,
        sessionId: session.id,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/verify', async (req, res, next) => {
  try {
    const sessionId =
      typeof req.query.session_id === 'string'
        ? req.query.session_id.trim()
        : '';
    if (!sessionId) {
      return next(new ApiError(400, 'session_id query parameter is required'));
    }

    const stripe = getStripeClient();
    let session;
    try {
      session = await stripe.checkout.sessions.retrieve(sessionId, {
        expand: ['payment_intent'],
      });
    } catch {
      return next(new ApiError(400, 'Invalid or unknown Stripe session ID'));
    }

    const sessionEmail =
      typeof session.metadata?.customerEmail === 'string'
        ? session.metadata.customerEmail.trim().toLowerCase()
        : '';
    if (!sessionEmail || sessionEmail !== req.user.email) {
      return next(
        new ApiError(403, 'You are not authorized to verify this payment session')
      );
    }

    if (session.payment_status !== 'paid') {
      return next(new ApiError(400, 'Payment has not been completed'));
    }

    const payment = await recordPayment(session);
    return res.status(200).json({
      success: true,
      data: payment,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/my', async (req, res, next) => {
  try {
    const { payments } = await getCollections();
    const items = await payments
      .find({ customerEmail: req.user.email })
      .sort({ paidAt: -1 })
      .toArray();

    return res.status(200).json({
      success: true,
      data: items,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
