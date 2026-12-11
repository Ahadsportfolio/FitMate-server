import { Router } from 'express';
import { getCollections } from '../db/mongo.js';
import { verifyCustomer, verifyToken } from '../middlewares/auth.js';
import { ApiError } from '../middlewares/errorHandler.js';
import { parseObjectId } from '../utils/constants.js';

const router = Router();
const ACTIVE_STATUSES = ['requested', 'accepted', 'in-progress'];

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

export default router;
