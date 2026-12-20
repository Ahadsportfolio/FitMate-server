import { Router } from 'express';
import { getCollections } from '../db/mongo.js';
import { verifyTechnician, verifyToken } from '../middlewares/auth.js';
import { ApiError } from '../middlewares/errorHandler.js';
import {
  escapeRegex,
  parseObjectId,
  SERVICE_CATEGORIES,
  SERVICE_MODES,
} from '../utils/constants.js';

const router = Router();
const SERVICE_FIELDS = [
  'title',
  'category',
  'description',
  'image',
  'basePrice',
  'estimatedDuration',
  'serviceMode',
  'serviceArea',
];
const SERVICE_FIELD_SET = new Set(SERVICE_FIELDS);
const SERVICE_IMAGE_HOSTS = new Set([
  'i.ibb.co',
  'i.ibb.co.com',
  'images.unsplash.com',
]);
const REQUIRED_SERVICE_FIELDS = [
  'title',
  'category',
  'description',
  'image',
  'basePrice',
  'estimatedDuration',
  'serviceMode',
  'serviceArea',
];

const SORT_MAP = {
  newest: { createdAt: -1 },
  price_asc: { basePrice: 1, createdAt: -1 },
  price_desc: { basePrice: -1, createdAt: -1 },
};

function validateBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'Request body must be an object');
  }
}

function validateKeys(body, allowedKeys) {
  const unexpected = Object.keys(body).find((key) => !allowedKeys.has(key));
  if (unexpected) {
    throw new ApiError(400, `Unexpected field: ${unexpected}`);
  }
}

function getTrimmedString(value, field, minLength, maxLength) {
  if (typeof value !== 'string') {
    throw new ApiError(400, `${field} is required`);
  }
  const trimmed = value.trim();
  if (trimmed.length < minLength || trimmed.length > maxLength) {
    throw new ApiError(
      400,
      `${field} must be between ${minLength} and ${maxLength} characters`
    );
  }
  return trimmed;
}

function parseServiceFields(body, { partial = false } = {}) {
  const fields = {};

  for (const field of REQUIRED_SERVICE_FIELDS) {
    if (partial && !Object.hasOwn(body, field)) {
      continue;
    }

    switch (field) {
      case 'title':
        fields.title = getTrimmedString(body.title, 'Title', 3, 120);
        break;
      case 'category':
        if (!SERVICE_CATEGORIES.includes(body.category)) {
          throw new ApiError(400, 'Category is invalid');
        }
        fields.category = body.category;
        break;
      case 'description':
        fields.description = getTrimmedString(
          body.description,
          'Description',
          20,
          3000
        );
        break;
      case 'image': {
        const image = getTrimmedString(body.image, 'Image URL', 1, 2048);
        let imageUrl;
        try {
          imageUrl = new URL(image);
        } catch {
          throw new ApiError(400, 'Image URL must be a valid HTTPS URL');
        }
        if (
          imageUrl.protocol !== 'https:' ||
          !SERVICE_IMAGE_HOSTS.has(imageUrl.hostname)
        ) {
          throw new ApiError(400, 'Image URL must use an approved HTTPS image host');
        }
        fields.image = imageUrl.toString();
        break;
      }
      case 'basePrice':
        if (
          typeof body.basePrice !== 'number' ||
          !Number.isFinite(body.basePrice) ||
          body.basePrice <= 0
        ) {
          throw new ApiError(400, 'Base price must be a number greater than 0');
        }
        fields.basePrice = body.basePrice;
        break;
      case 'estimatedDuration':
        fields.estimatedDuration = getTrimmedString(
          body.estimatedDuration,
          'Estimated duration',
          2,
          60
        );
        break;
      case 'serviceMode':
        if (!SERVICE_MODES.includes(body.serviceMode)) {
          throw new ApiError(400, 'Service mode is invalid');
        }
        fields.serviceMode = body.serviceMode;
        break;
      case 'serviceArea':
        fields.serviceArea = getTrimmedString(
          body.serviceArea,
          'Service area',
          2,
          120
        );
        break;
      default:
        break;
    }
  }

  return fields;
}

async function findOwnedService(services, serviceId, technicianEmail) {
  const service = await services.findOne({
    _id: serviceId,
    technicianEmail,
  });
  if (service) {
    return service;
  }

  const exists = await services.findOne(
    { _id: serviceId },
    { projection: { _id: 1 } }
  );
  if (exists) {
    throw new ApiError(403, 'You do not own this service');
  }
  throw new ApiError(404, 'Service not found');
}

/**
 * GET /api/services
 * Public list of approved & available services with server-side search, filter, sort, pagination.
 */
router.get('/', async (req, res, next) => {
  try {
    for (const field of ['q', 'category', 'mode', 'sort']) {
      if (
        req.query[field] !== undefined &&
        typeof req.query[field] !== 'string'
      ) {
        return next(new ApiError(400, `${field} must be a single string`));
      }
    }
    const q = (req.query.q || '').trim();
    const category = (req.query.category || '').trim();
    const mode = (req.query.mode || '').trim();
    const sortKey = (req.query.sort || 'newest').trim() || 'newest';

    if (q.length > 100) {
      return next(new ApiError(400, 'q must be 100 characters or fewer'));
    }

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

router.post('/', verifyToken, verifyTechnician, async (req, res, next) => {
  try {
    validateBody(req.body);
    validateKeys(req.body, SERVICE_FIELD_SET);
    const fields = parseServiceFields(req.body);
    const service = {
      ...fields,
      technicianName: req.user.name,
      technicianEmail: req.user.email,
      approvalStatus: 'pending',
      isAvailable: true,
      createdAt: new Date(),
    };

    const { services } = await getCollections();
    const result = await services.insertOne(service);
    return res.status(201).json({
      success: true,
      data: { ...service, _id: result.insertedId },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/mine', verifyToken, verifyTechnician, async (req, res, next) => {
  try {
    const { services } = await getCollections();
    const items = await services
      .find({ technicianEmail: req.user.email })
      .sort({ createdAt: -1 })
      .toArray();

    return res.status(200).json({ success: true, data: items });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id', verifyToken, verifyTechnician, async (req, res, next) => {
  try {
    validateBody(req.body);
    const serviceId = parseObjectId(req.params.id, 'service ID');
    const allowedKeys = new Set([...SERVICE_FIELDS, 'isAvailable']);
    validateKeys(req.body, allowedKeys);

    const keys = Object.keys(req.body);
    if (keys.length === 0) {
      return next(new ApiError(400, 'At least one service field is required'));
    }

    const isAvailabilityToggle = keys.length === 1 && keys[0] === 'isAvailable';
    let updateFields;
    if (isAvailabilityToggle) {
      if (typeof req.body.isAvailable !== 'boolean') {
        return next(new ApiError(400, 'isAvailable must be a boolean'));
      }
      updateFields = { isAvailable: req.body.isAvailable };
    } else {
      if (Object.hasOwn(req.body, 'isAvailable')) {
        return next(new ApiError(400, 'Availability must be changed separately'));
      }
      updateFields = parseServiceFields(req.body, { partial: true });
      if (Object.keys(updateFields).length === 0) {
        return next(new ApiError(400, 'At least one service field is required'));
      }
      updateFields.approvalStatus = 'pending';
    }

    const { services } = await getCollections();
    await findOwnedService(services, serviceId, req.user.email);
    const result = await services.updateOne(
      { _id: serviceId, technicianEmail: req.user.email },
      { $set: { ...updateFields, updatedAt: new Date() } }
    );
    if (result.matchedCount !== 1) {
      return next(new ApiError(404, 'Service not found'));
    }

    const service = await services.findOne({
      _id: serviceId,
      technicianEmail: req.user.email,
    });
    return res.status(200).json({ success: true, data: service });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', verifyToken, verifyTechnician, async (req, res, next) => {
  try {
    const serviceId = parseObjectId(req.params.id, 'service ID');
    const { services } = await getCollections();
    await findOwnedService(services, serviceId, req.user.email);

    const result = await services.deleteOne({
      _id: serviceId,
      technicianEmail: req.user.email,
    });
    if (result.deletedCount !== 1) {
      return next(new ApiError(404, 'Service not found'));
    }

    return res.status(200).json({
      success: true,
      data: { deleted: true },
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
