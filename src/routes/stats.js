import { Router } from 'express';
import { getCollections } from '../db/mongo.js';
import { verifyCustomer, verifyToken } from '../middlewares/auth.js';

const router = Router();
const ACTIVE_STATUSES = ['requested', 'accepted', 'in-progress'];
const MONTH_COUNT = 6;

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

router.get('/customer', verifyToken, verifyCustomer, async (req, res, next) => {
  try {
    const { bookings } = await getCollections();
    const customerFilter = { customerEmail: req.user.email };
    const now = new Date();
    const months = getRecentMonths(now);
    const firstMonth = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - MONTH_COUNT + 1, 1)
    );

    const [summaryRows, statusRows, spendRows, recentBookings] = await Promise.all([
      bookings
        .aggregate([
          { $match: customerFilter },
          {
            $group: {
              _id: null,
              totalRequests: { $sum: 1 },
              activeJobs: {
                $sum: {
                  $cond: [{ $in: ['$status', ACTIVE_STATUSES] }, 1, 0],
                },
              },
              completedJobs: {
                $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
              },
            },
          },
        ])
        .toArray(),
      bookings
        .aggregate([
          { $match: customerFilter },
          { $group: { _id: '$status', count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ])
        .toArray(),
      bookings
        .aggregate([
          {
            $match: {
              ...customerFilter,
              paymentStatus: 'paid',
              createdAt: { $gte: firstMonth, $type: 'date' },
            },
          },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m',
                  date: '$createdAt',
                  timezone: 'UTC',
                },
              },
              amount: { $sum: { $ifNull: ['$finalAmount', 0] } },
            },
          },
        ])
        .toArray(),
      bookings
        .find(customerFilter, {
          projection: {
            serviceId: 1,
            serviceTitle: 1,
            serviceImage: 1,
            technicianName: 1,
            preferredDate: 1,
            basePrice: 1,
            finalAmount: 1,
            status: 1,
            paymentStatus: 1,
            createdAt: 1,
          },
        })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
    ]);

    const spendByMonth = new Map(
      spendRows.map((row) => [row._id, Number(row.amount) || 0])
    );
    const summary = summaryRows[0] || {
      totalRequests: 0,
      activeJobs: 0,
      completedJobs: 0,
    };

    return res.status(200).json({
      success: true,
      data: {
        summary: {
          totalRequests: summary.totalRequests,
          activeJobs: summary.activeJobs,
          completedJobs: summary.completedJobs,
        },
        statusCounts: statusRows.map(({ _id, count }) => ({
          status: _id || 'unknown',
          count,
        })),
        monthlySpend: months.map((month) => ({
          ...month,
          amount: spendByMonth.get(month.key) || 0,
        })),
        recentBookings,
      },
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
