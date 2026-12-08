import jwt from 'jsonwebtoken';
import { getCollections } from '../db/mongo.js';
import { ApiError } from './errorHandler.js';

const VALID_ROLES = new Set(['customer', 'technician', 'admin']);

/**
 * Verifies the HS256 Bearer JWT and resolves the user's fresh role from MongoDB.
 */
export async function verifyToken(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(new ApiError(401, 'Authentication token is required'));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new ApiError(401, 'Authentication token is required'));
    }

    const secret = process.env.JWT_SECRET?.trim();
    if (!secret) {
      return next(new ApiError(500, 'Server JWT configuration missing'));
    }

    let decoded;
    try {
      decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
    } catch {
      return next(new ApiError(401, 'Invalid or expired authentication token'));
    }

    const email = typeof decoded?.email === 'string' ? decoded.email.trim().toLowerCase() : '';
    if (!email) {
      return next(new ApiError(401, 'Invalid token payload'));
    }

    const { users } = await getCollections();
    const dbUser = await users.findOne(
      { email },
      { projection: { _id: 1, email: 1, name: 1, role: 1 } }
    );

    if (!dbUser) {
      return next(new ApiError(401, 'User account not found'));
    }

    const dbRole = VALID_ROLES.has(dbUser.role) ? dbUser.role : 'customer';

    req.user = {
      id: String(dbUser._id),
      email: dbUser.email,
      name: dbUser.name || '',
      role: dbRole,
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Creates a role-checking middleware that requires req.user.role to match allowed roles.
 * @param  {...('customer'|'technician'|'admin')} allowedRoles
 */
export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ApiError(
          403,
          `Forbidden: requires ${allowedRoles.join(' or ')} role`
        )
      );
    }
    return next();
  };
}

export const verifyCustomer = requireRole('customer');
export const verifyTechnician = requireRole('technician');
export const verifyAdmin = requireRole('admin');
