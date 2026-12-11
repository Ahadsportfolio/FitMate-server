import { Router } from 'express';
import { getCollections } from '../db/mongo.js';
import { ApiError } from '../middlewares/errorHandler.js';
import {
  escapeRegex,
  parseObjectId,
  SERVICE_CATEGORIES,
  SERVICE_MODES,
} from '../utils/constants.js';

const router = Router();

const SORT_MAP = {
  newest: { createdAt: -1 },
  price_asc: { basePrice: 1, createdAt: -1 },
  price_desc: { basePrice: -1, createdAt: -1 },
};

/**
 * GET /api/services
 * Public list of approved & available services with server-side search, filter, sort, pagination.
 */
router.get('/', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category =
      typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const mode = typeof req.query.mode === 'string' ? req.query.mode.trim() : '';
    const sortKey =
      typeof req.query.sort === 'string' && req.query.sort.trim()
        ? req.query.sort.trim()
        : 'newest';

    if (category && category !== 'all' && !SERVICE_CATEGORIES.includes(category)) {
      return next(new ApiError(400, `Invalid category: ${category}`));
    }

    if (mode && mode !== 'all' && !SERVICE_MODES.includes(mode)) {
      return next(new ApiError(400, `Invalid service mode: ${mode}`));
    }

    if (!Object.hasOwn(SORT_MAP, sortKey)) {
      return next(new ApiError(400, `Invalid sort option: ${sortKey}`));
    }

    const rawPage = req.query.page !== undefined ? Number(req.query.page) : 1;
    const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : 12;

    if (!Number.isInteger(rawPage) || rawPage < 1) {
      return next(new ApiError(400, 'page must be a positive integer'));
    }
    if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 50) {
      return next(new ApiError(400, 'limit must be an integer between 1 and 50'));
    }

    const filter = {
      approvalStatus: 'approved',
      isAvailable: true,
    };

    if (category && category !== 'all') {
      filter.category = category;
    }

    if (mode && mode !== 'all') {
      filter.serviceMode = mode;
    }

    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ title: regex }, { category: regex }];
    }

    const skip = (rawPage - 1) * rawLimit;
    const sort = SORT_MAP[sortKey];

    const { services } = await getCollections();
    const [items, total] = await Promise.all([
      services.find(filter).sort(sort).skip(skip).limit(rawLimit).toArray(),
      services.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: items,
      meta: {
        total,
        page: rawPage,
        limit: rawLimit,
        totalPages: Math.max(1, Math.ceil(total / rawLimit)),
      },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/services/:id
 * Public service detail (approved & available only) + technician summary from user collection.
 */
router.get('/:id', async (req, res, next) => {
  try {
    const serviceId = parseObjectId(req.params.id, 'service ID');
    const { services, users } = await getCollections();

    const service = await services.findOne({
      _id: serviceId,
      approvalStatus: 'approved',
      isAvailable: true,
    });

    if (!service) {
      return next(new ApiError(404, 'Service not found'));
    }

    const techUser = await users.findOne(
      { email: service.technicianEmail },
      { projection: { _id: 0, name: 1, image: 1, area: 1, bio: 1 } }
    );

    const technician = {
      name: techUser?.name || service.technicianName || 'FixMate Technician',
      image: techUser?.image || null,
      area: techUser?.area || service.serviceArea || '',
      bio: techUser?.bio || '',
    };

    return res.status(200).json({
      success: true,
      data: {
        ...service,
        technician,
      },
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
