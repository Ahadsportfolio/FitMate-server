import { Router } from 'express';
import { getCollections } from '../db/mongo.js';
import { verifyAdmin, verifyToken } from '../middlewares/auth.js';
import { ApiError } from '../middlewares/errorHandler.js';
import {
  APPROVAL_STATUSES,
  BOOKING_STATUSES,
  parseObjectId,
  USER_ROLES,
} from '../utils/constants.js';

const router = Router();
const MONTH_COUNT = 6;
const MODERATION_STATUSES = new Set(['approved', 'rejected']);

function getRecentMonths(now) {
  return Array.from({ length: MONTH_COUNT }, (_, index) => {
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - MONTH_COUNT + index + 1, 1)
    );
    const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    return {
      key,
      month: new Intl.DateTimeFormat('en-US', {
        month: 'short',
        year: '2-digit',
        timeZone: 'UTC',
      }).format(date),
      amount: 0,
    };
  });
}

router.use(verifyToken, verifyAdmin);

router.get('/users', async (_req, res, next) => {
  try {
    const { users } = await getCollections();
    const items = await users
      .find(
        {},
        {
          projection: {
            _id: 1,
            name: 1,
            email: 1,
            image: 1,
            role: 1,
            phone: 1,
            area: 1,
            createdAt: 1,
          },
        }
      )
      .sort({ createdAt: -1 })
      .toArray();

    return res.status(200).json({
      success: true,
      data: items.map((user) => ({
        ...user,
        _id: String(user._id),
        role: USER_ROLES.includes(user.role) ? user.role : 'customer',
      })),
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/users/:id/role', async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return next(new ApiError(400, 'Request body must be an object'));
    }

    const userId = parseObjectId(req.params.id, 'user ID');
    const role = typeof req.body.role === 'string' ? req.body.role.trim() : '';

    if (!USER_ROLES.includes(role)) {
      return next(
        new ApiError(400, 'Role must be customer, technician, or admin')
      );
    }

    const { users } = await getCollections();
    const targetUser = await users.findOne(
      { _id: userId },
      { projection: { _id: 1, email: 1, name: 1, role: 1, image: 1, createdAt: 1 } }
    );

    if (!targetUser) {
      return next(new ApiError(404, 'User not found'));
    }

    if (
      targetUser.email === req.user.email ||
      String(targetUser._id) === req.user.id
    ) {
      return next(new ApiError(403, 'You cannot change your own role'));
    }

    const updated = await users.findOneAndUpdate(
      { _id: userId },
      { $set: { role, updatedAt: new Date() } },
      {
        returnDocument: 'after',
        projection: {
          _id: 1,
          name: 1,
          email: 1,
          image: 1,
          role: 1,
          phone: 1,
          area: 1,
          createdAt: 1,
        },
      }
    );

    return res.status(200).json({
      success: true,
      data: {
        ...updated,
        _id: String(updated._id),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/services', async (req, res, next) => {
  try {
    if (
      req.query.approvalStatus !== undefined &&
      typeof req.query.approvalStatus !== 'string'
    ) {
      return next(new ApiError(400, 'approvalStatus must be a string'));
    }

    const approvalStatus = (req.query.approvalStatus || '').trim();
    if (
      approvalStatus &&
      approvalStatus !== 'all' &&
      !APPROVAL_STATUSES.includes(approvalStatus)
    ) {
      return next(
        new ApiError(400, `Invalid approvalStatus: ${approvalStatus}`)
      );
    }

    const filter = {};
    if (approvalStatus && approvalStatus !== 'all') {
      filter.approvalStatus = approvalStatus;
    }

    const { services } = await getCollections();
    const items = await services
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();

    // Surface pending services first in the default all-services view.
    if (!approvalStatus || approvalStatus === 'all') {
      const rank = { pending: 0, approved: 1, rejected: 2 };
      items.sort((a, b) => {
        const diff = (rank[a.approvalStatus] ?? 3) - (rank[b.approvalStatus] ?? 3);
        if (diff !== 0) return diff;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }

    return res.status(200).json({
      success: true,
      data: items,
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/services/:id/approval', async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return next(new ApiError(400, 'Request body must be an object'));
    }

    const serviceId = parseObjectId(req.params.id, 'service ID');
    const approvalStatus =
      typeof req.body.approvalStatus === 'string'
        ? req.body.approvalStatus.trim()
        : '';

    if (!MODERATION_STATUSES.has(approvalStatus)) {
      return next(
        new ApiError(400, 'approvalStatus must be approved or rejected')
      );
    }

    const { services } = await getCollections();
    const updated = await services.findOneAndUpdate(
      { _id: serviceId },
      { $set: { approvalStatus, updatedAt: new Date() } },
      { returnDocument: 'after' }
    );

    if (!updated) {
      return next(new ApiError(404, 'Service not found'));
    }

    return res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/bookings', async (req, res, next) => {
  try {
    if (req.query.status !== undefined && typeof req.query.status !== 'string') {
      return next(new ApiError(400, 'status must be a string'));
    }

    const status = (req.query.status || '').trim();
    if (status && status !== 'all' && !BOOKING_STATUSES.includes(status)) {
      return next(new ApiError(400, `Invalid booking status: ${status}`));
    }

    const filter = {};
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

router.get('/payments', async (_req, res, next) => {
  try {
    const { payments } = await getCollections();
    const [items, revenueRows] = await Promise.all([
      payments.find({}).sort({ paidAt: -1 }).toArray(),
      payments
        .aggregate([
          { $match: { paymentStatus: 'paid' } },
          {
            $group: {
              _id: null,
              totalRevenue: { $sum: { $ifNull: ['$amount', 0] } },
            },
          },
        ])
        .toArray(),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        payments: items,
        totalRevenue: Number(revenueRows[0]?.totalRevenue) || 0,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/stats', async (_req, res, next) => {
  try {
    const { users, services, bookings, payments } = await getCollections();
    const now = new Date();
    const months = getRecentMonths(now);
    const firstMonth = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - MONTH_COUNT + 1, 1)
    );

    const [
      userRoleRows,
      pendingServices,
      totalServices,
      totalBookings,
      revenueRows,
      monthlyRevenueRows,
      categoryRows,
    ] = await Promise.all([
      users
        .aggregate([
          {
            $group: {
              _id: { $ifNull: ['$role', 'customer'] },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      services.countDocuments({ approvalStatus: 'pending' }),
      services.countDocuments({}),
      bookings.countDocuments({}),
      payments
        .aggregate([
          { $match: { paymentStatus: 'paid' } },
          {
            $group: {
              _id: null,
              totalRevenue: { $sum: { $ifNull: ['$amount', 0] } },
            },
          },
        ])
        .toArray(),
      payments
        .aggregate([
          {
            $match: {
              paymentStatus: 'paid',
              paidAt: { $gte: firstMonth, $type: 'date' },
            },
          },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m',
                  date: '$paidAt',
                  timezone: 'UTC',
                },
              },
              amount: { $sum: { $ifNull: ['$amount', 0] } },
            },
          },
        ])
        .toArray(),
      services
        .aggregate([
          { $group: { _id: '$category', count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } },
        ])
        .toArray(),
    ]);

    const roleCounts = { customer: 0, technician: 0, admin: 0 };
    for (const row of userRoleRows) {
      const roleKey = USER_ROLES.includes(row._id) ? row._id : 'customer';
      roleCounts[roleKey] += row.count;
    }

    const totalUsers =
      roleCounts.customer + roleCounts.technician + roleCounts.admin;
    const revenueByMonthMap = new Map(
      monthlyRevenueRows.map((row) => [row._id, Number(row.amount) || 0])
    );

    return res.status(200).json({
      success: true,
      data: {
        summary: {
          totalUsers,
          totalTechnicians: roleCounts.technician,
          pendingServices,
          totalServices,
          totalBookings,
          totalRevenue: Number(revenueRows[0]?.totalRevenue) || 0,
        },
        usersByRole: USER_ROLES.map((role) => ({
          role,
          count: roleCounts[role],
        })),
        revenueByMonth: months.map((month) => ({
          ...month,
          amount: Number((revenueByMonthMap.get(month.key) || 0).toFixed(2)),
        })),
        servicesByCategory: categoryRows.map((row) => ({
          category: row._id || 'Other',
          count: row.count,
        })),
      },
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
