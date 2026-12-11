import { Router } from 'express';
import { getCollections } from '../db/mongo.js';
import {
  verifyCustomer,
  verifyTechnician,
  verifyToken,
} from '../middlewares/auth.js';
import { ApiError } from '../middlewares/errorHandler.js';
import { BOOKING_STATUSES, parseObjectId } from '../utils/constants.js';

const router = Router();
const ACTIVE_STATUSES = ['requested', 'accepted', 'in-progress'];
const TRANSITIONS = {
  requested: {
    accepted: 'technician',
    rejected: 'technician',
    cancelled: 'customer',
  },
  accepted: {
    'in-progress': 'technician',
  },
  'in-progress': {
    completed: 'technician',
  },
};

function getTrimmedString(value, field, minLength, maxLength) {
  if (typeof value !== 'string') {
    throw new ApiError(400, `${field} is required`);
  }

  const trimmed = value.trim();
  if (trimmed.length < minLength) {
    throw new ApiError(400, `${field} must be at least ${minLength} characters`);
  }
  if (trimmed.length > maxLength) {
    throw new ApiError(400, `${field} must be ${maxLength} characters or fewer`);
  }
  return trimmed;
}

function parsePreferredDate(value) {
  const dateString = getTrimmedString(value, 'Preferred date', 10, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
    throw new ApiError(400, 'Preferred date must be a valid date');
  }

  const date = new Date(`${dateString}T00:00:00.000Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== dateString
  ) {
    throw new ApiError(400, 'Preferred date must be a valid date');
  }

  const earliestAllowed = new Date();
  earliestAllowed.setUTCHours(0, 0, 0, 0);
  earliestAllowed.setUTCDate(earliestAllowed.getUTCDate() - 1);
  if (date < earliestAllowed) {
    throw new ApiError(400, 'Preferred date must be today or a future date');
  }

  return date;
}

router.post('/', verifyToken, verifyCustomer, async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return next(new ApiError(400, 'Request body must be an object'));
    }

    const serviceId = getTrimmedString(req.body.serviceId, 'Service ID', 1, 24);
    const serviceObjectId = parseObjectId(serviceId, 'service ID');
    const customerPhone = getTrimmedString(
      req.body.customerPhone,
      'Phone number',
      7,
      30
    );
    if (!/^\+?[0-9().\s-]+$/.test(customerPhone)) {
      return next(new ApiError(400, 'Phone number format is invalid'));
    }

    const address = getTrimmedString(req.body.address, 'Address', 5, 300);
    const preferredDate = parsePreferredDate(req.body.preferredDate);
    const problemDescription = getTrimmedString(
      req.body.problemDescription,
      'Problem description',
      20,
      2000
    );

    const { services, bookings } = await getCollections();
    const service = await services.findOne({
      _id: serviceObjectId,
      approvalStatus: 'approved',
      isAvailable: true,
    });

    if (!service) {
      return next(new ApiError(404, 'Service not found'));
    }
    if (service.technicianEmail === req.user.email) {
      return next(new ApiError(403, 'You cannot request your own service'));
    }

    const existingBooking = await bookings.findOne({
      serviceId: String(service._id),
      customerEmail: req.user.email,
      status: { $in: ACTIVE_STATUSES },
    });
    if (existingBooking) {
      return next(
        new ApiError(
          409,
          'You already have an active request for this service'
        )
      );
    }

    const createdAt = new Date();
    const booking = {
      serviceId: String(service._id),
      serviceTitle: service.title,
      serviceImage: service.image,
      category: service.category,
      basePrice: service.basePrice,
      technicianName: service.technicianName,
      technicianEmail: service.technicianEmail,
      customerName: req.user.name,
      customerEmail: req.user.email,
      customerPhone,
      address,
      preferredDate,
      problemDescription,
      status: 'requested',
      finalAmount: service.basePrice,
      paymentStatus: 'unpaid',
      statusHistory: [{ status: 'requested', changedAt: createdAt }],
      createdAt,
    };

    const result = await bookings.insertOne(booking);
    return res.status(201).json({
      success: true,
      data: { ...booking, _id: result.insertedId },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/my', verifyToken, verifyCustomer, async (req, res, next) => {
  try {
    const { bookings } = await getCollections();
    const items = await bookings
      .find({ customerEmail: req.user.email })
      .sort({ createdAt: -1 })
      .toArray();

    return res.status(200).json({
      success: true,
      data: items,
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/cancel', verifyToken, verifyCustomer, async (req, res, next) => {
  try {
    const bookingId = parseObjectId(req.params.id, 'booking ID');
    const { bookings } = await getCollections();

    const booking = await bookings.findOne({ _id: bookingId });
    if (!booking) {
      return next(new ApiError(404, 'Booking not found'));
    }
    if (booking.customerEmail !== req.user.email) {
      return next(new ApiError(403, 'You do not own this booking'));
    }
    if (booking.status !== 'requested') {
      return next(
        new ApiError(
          400,
          `Cannot transition booking from "${booking.status}" to "cancelled"`
        )
      );
    }

    const now = new Date();
    const updated = await bookings.findOneAndUpdate(
      {
        _id: bookingId,
        customerEmail: req.user.email,
        status: 'requested',
      },
      {
        $set: { status: 'cancelled', updatedAt: now },
        $push: { statusHistory: { status: 'cancelled', changedAt: now } },
      },
      { returnDocument: 'after' }
    );

    if (!updated) {
      return next(
        new ApiError(409, 'Booking status changed concurrently; please refresh')
      );
    }

    return res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/technician', verifyToken, verifyTechnician, async (req, res, next) => {
  try {
    if (req.query.status !== undefined && typeof req.query.status !== 'string') {
      return next(new ApiError(400, 'status must be a string'));
    }

    const status = (req.query.status || '').trim();
    if (status && status !== 'all' && !BOOKING_STATUSES.includes(status)) {
      return next(new ApiError(400, `Invalid booking status: ${status}`));
    }

    const filter = { technicianEmail: req.user.email };
    if (status && status !== 'all') {
      filter.status = status;
    }

    const { bookings } = await getCollections();
    const items = await bookings.find(filter).sort({ createdAt: -1 }).toArray();

    return res.status(200).json({
      success: true,
      data: items,
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/status', verifyToken, verifyTechnician, async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return next(new ApiError(400, 'Request body must be an object'));
    }

    const bookingId = parseObjectId(req.params.id, 'booking ID');
    const nextStatus =
      typeof req.body.status === 'string' ? req.body.status.trim() : '';

    if (!BOOKING_STATUSES.includes(nextStatus)) {
      return next(new ApiError(400, `Invalid requested status: "${nextStatus || ''}"`));
    }

    const { bookings } = await getCollections();
    const booking = await bookings.findOne({ _id: bookingId });

    if (!booking) {
      return next(new ApiError(404, 'Booking not found'));
    }
    if (booking.technicianEmail !== req.user.email) {
      return next(new ApiError(403, 'You do not own this booking'));
    }

    const allowedActor = TRANSITIONS[booking.status]?.[nextStatus];
    if (allowedActor !== 'technician') {
      return next(
        new ApiError(
          400,
          `Invalid status transition from "${booking.status}" to "${nextStatus}"`
        )
      );
    }

    const now = new Date();
    const updateFields = {
      status: nextStatus,
      updatedAt: now,
    };

    if (nextStatus === 'completed') {
      const rawAmount = req.body.finalAmount;
      if (
        typeof rawAmount !== 'number' ||
        !Number.isFinite(rawAmount) ||
        rawAmount <= 0
      ) {
        return next(
          new ApiError(400, 'finalAmount must be a valid number greater than 0')
        );
      }
      updateFields.finalAmount = Number(rawAmount.toFixed(2));
    }

    const updated = await bookings.findOneAndUpdate(
      {
        _id: bookingId,
        technicianEmail: req.user.email,
        status: booking.status,
      },
      {
        $set: updateFields,
        $push: { statusHistory: { status: nextStatus, changedAt: now } },
      },
      { returnDocument: 'after' }
    );

    if (!updated) {
      return next(
        new ApiError(409, 'Booking status changed concurrently; please refresh')
      );
    }

    return res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
