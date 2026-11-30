import { Router } from 'express';
import { findOrderById, listOrders, saveOrder } from '../repositories/orderRepository.js';
import {
  getVendorPayoutRecords,
  getVendorSummary,
  isOrderPayable,
} from '../services/payoutService.js';
import { authenticate, requireVerifiedVendor } from '../middleware/authMiddleware.js';

const payoutRoutes = Router();
const validPayoutStatuses = new Set(['Pending', 'Paid']);

payoutRoutes.get('/vendor/:vendorId', authenticate, async (req, res, next) => {
  if (req.user.role !== 'Admin' && (req.user.role !== 'Vendor' || req.user.id !== req.params.vendorId)) {
    return res.status(403).json({ success: false, message: 'You can only view your own payouts.' });
  }
  if (req.user.role === 'Vendor') {
    if (req.user.status !== 'Verified') {
      return requireVerifiedVendor(req, res, next);
    }
  }
  const orders = await listOrders();
  return res.json({
    success: true,
    data: getVendorSummary(orders, req.user.role === 'Vendor' ? req.user.id : req.params.vendorId),
  });
});

payoutRoutes.get('/', authenticate, async (req, res) => {
  if (req.user.role !== 'Admin') return res.status(403).json({ success: false, message: 'Admin access required.' });
  const orders = await listOrders();
  const vendorIds = new Set(
    orders.flatMap((order) => (order.vendorPayouts || []).map((payout) => payout.vendorId)),
  );
  const summaries = [...vendorIds].map((vendorId) => getVendorSummary(orders, vendorId));

  return res.json({
    success: true,
    data: summaries,
    count: summaries.length,
  });
});

payoutRoutes.patch('/:orderId/:vendorId/status', authenticate, async (req, res) => {
  if (req.user.role !== 'Admin') return res.status(403).json({ success: false, message: 'Admin access required.' });
  const { status } = req.body || {};
  if (!validPayoutStatuses.has(status)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid payout status.',
      errors: { status: 'Use Pending or Paid.' },
    });
  }

  const order = await findOrderById(req.params.orderId);
  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found.' });
  }
  if (!isOrderPayable(order)) {
    return res.status(409).json({
      success: false,
      message: 'Payouts require a paid, non-cancelled order.',
    });
  }

  const payout = getVendorPayoutRecords(order, req.params.vendorId)[0];
  if (!payout) {
    return res.status(404).json({ success: false, message: 'Vendor payout not found.' });
  }
  if (payout.status === 'Paid' && status === 'Pending') {
    return res.status(409).json({
      success: false,
      message: 'A paid payout cannot be moved back to pending.',
    });
  }

  payout.status = status;
  payout.paidAt = status === 'Paid' ? payout.paidAt || new Date().toISOString() : null;
  const updatedOrder = await saveOrder(order);
  const updatedPayout = getVendorPayoutRecords(updatedOrder, req.params.vendorId)[0];

  return res.json({
    success: true,
    data: { orderId: updatedOrder.orderId, payout: updatedPayout },
  });
});

export default payoutRoutes;
