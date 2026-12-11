import express, { Router } from 'express';
import { ApiError } from '../middlewares/errorHandler.js';
import { getStripeClient, recordPayment } from '../utils/payments.js';

const router = Router();

router.post(
  '/stripe',
  express.raw({ type: 'application/json' }),
  async (req, res, next) => {
    const sig = req.headers['stripe-signature'];
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

    if (!sig || typeof sig !== 'string') {
      return next(new ApiError(400, 'Missing Stripe signature header'));
    }
    if (!webhookSecret) {
      return next(new ApiError(503, 'Stripe webhook secret is not configured'));
    }

    let event;
    try {
      const stripe = getStripeClient();
      event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
    } catch {
      return next(new ApiError(400, 'Webhook signature verification failed'));
    }

    try {
      if (event.type === 'checkout.session.completed') {
        const session = event.data.object;
        if (session?.payment_status === 'paid') {
          await recordPayment(session);
        }
      }
      return res.status(200).json({ received: true });
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
