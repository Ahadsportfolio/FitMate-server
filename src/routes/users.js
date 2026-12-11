import { Router } from 'express';
import { getCollections } from '../db/mongo.js';
import { verifyToken } from '../middlewares/auth.js';
import { ApiError } from '../middlewares/errorHandler.js';

const router = Router();
const PROFILE_FIELDS = new Set(['name', 'phone', 'area', 'bio', 'image']);
const PROFILE_IMAGE_HOSTS = new Set([
  'i.ibb.co',
  'i.ibb.co.com',
  'lh3.googleusercontent.com',
]);

function getTrimmedString(value, field, minLength, maxLength) {
  if (typeof value !== 'string') {
    throw new ApiError(400, `${field} must be a string`);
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

function parseProfileImage(value) {
  if (value === null || value === '') {
    return null;
  }

  const image = getTrimmedString(value, 'Profile image', 1, 2048);
  let url;
  try {
    url = new URL(image);
  } catch {
    throw new ApiError(400, 'Profile image URL is invalid');
  }

  if (url.protocol !== 'https:' || !PROFILE_IMAGE_HOSTS.has(url.hostname)) {
    throw new ApiError(400, 'Profile image must be hosted by an approved provider');
  }

  return url.toString();
}

router.patch('/profile', verifyToken, async (req, res, next) => {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return next(new ApiError(400, 'Request body must be an object'));
    }

    const unknownFields = Object.keys(body).filter(
      (field) => !PROFILE_FIELDS.has(field)
    );
    if (unknownFields.length > 0) {
      return next(new ApiError(400, 'Only profile fields may be updated'));
    }

    const name = getTrimmedString(body.name, 'Name', 2, 80);
    const phone = getTrimmedString(body.phone, 'Phone number', 0, 30);
    if (phone && !/^\+?[0-9().\s-]{7,30}$/.test(phone)) {
      return next(new ApiError(400, 'Phone number format is invalid'));
    }
    const area = getTrimmedString(body.area, 'Area', 0, 120);
    const bio = getTrimmedString(body.bio, 'Bio', 0, 500);
    if (!Object.hasOwn(body, 'image')) {
      return next(new ApiError(400, 'Profile image is required'));
    }
    const image = parseProfileImage(body.image);

    const { users } = await getCollections();
    const result = await users.updateOne(
      { email: req.user.email },
      {
        $set: {
          name,
          phone,
          area,
          bio,
          image,
          updatedAt: new Date(),
        },
      }
    );

    if (result.matchedCount === 0) {
      return next(new ApiError(404, 'User account not found'));
    }

    const user = await users.findOne(
      { email: req.user.email },
      {
        projection: {
          _id: 1,
          email: 1,
          name: 1,
          role: 1,
          phone: 1,
          area: 1,
          bio: 1,
          image: 1,
        },
      }
    );

    return res.status(200).json({
      success: true,
      data: {
        ...user,
        _id: String(user._id),
      },
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
