import { ObjectId } from 'mongodb';
import { ApiError } from '../middlewares/errorHandler.js';

export const SERVICE_CATEGORIES = [
  'Smartphone',
  'Laptop & PC',
  'AC',
  'Refrigerator',
  'TV',
  'Washing Machine',
  'Electrical',
];

export const SERVICE_MODES = ['Home Visit', 'Shop Drop-off'];

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];

export const BOOKING_STATUSES = [
  'requested',
  'accepted',
  'rejected',
  'in-progress',
  'completed',
  'cancelled',
];

export const USER_ROLES = ['customer', 'technician', 'admin'];

/**
 * Escapes regex metacharacters so user search input cannot cause ReDoS or syntax errors.
 * @param {string} value
 */
export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Validates and parses a MongoDB ObjectId string, throwing 400 if invalid.
 * @param {string} id
 * @param {string} [label='ID']
 */
export function parseObjectId(id, label = 'ID') {
  if (!id || !ObjectId.isValid(id)) {
    throw new ApiError(400, `Invalid ${label}`);
  }
  return new ObjectId(id);
}
