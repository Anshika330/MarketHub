import Order from '../models/Order.js';
import User from '../models/User.js';

function toOrderObject(order) {
  if (!order) {
    return null;
  }

  const plainOrder = typeof order.toObject === 'function' ? order.toObject() : order;
  const { _id, __v, ...safeOrder } = plainOrder;
  return safeOrder;
}

async function createOrder(orderData) {
  const order = new Order(orderData);
  await order.save();
  return toOrderObject(order);
}

async function findOrderById(orderId) {
  return Order.findByOrderId(orderId).exec();
}

async function findOrderWithCustomer(orderId) {
  return Order.findByOrderId(orderId)
    .populate({ path: 'customerUser', select: 'id name role status' })
    .exec();
}

async function listOrders() {
  const orders = await Order.find().sort({ date: -1, _id: -1 }).lean().exec();
  return orders.map(toOrderObject);
}

async function listOrdersByCustomerId(customerId) {
  const orders = await Order.find({ customerId }).sort({ date: -1, _id: -1 }).lean().exec();
  return orders.map(toOrderObject);
}

async function listOrdersByVendorId(vendorId) {
  const orders = await Order.find({ 'items.vendorId': vendorId })
    .sort({ date: -1, _id: -1 })
    .lean()
    .exec();
  return orders.map(toOrderObject);
}

async function getAdminOrderSummary() {
  const [summary] = await Order.aggregate([
    {
      $group: {
        _id: null,
        totalOrders: { $sum: 1 },
        totalOrderValue: {
          $sum: {
            $cond: [{ $isNumber: '$total' }, '$total', 0],
          },
        },
      },
    },
    {
      $project: {
        _id: 0,
        totalOrders: 1,
        totalOrderValue: 1,
      },
    },
  ]);

  return summary || { totalOrders: 0, totalOrderValue: 0 };
}

async function getOrderCustomerInsights(orderId) {
  return Order.aggregate([
    { $match: { orderId } },
    {
      $lookup: {
        from: User.collection.name,
        localField: 'customerId',
        foreignField: 'id',
        as: 'customerRecord',
      },
    },
    {
      $unwind: {
        path: '$customerRecord',
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $unwind: {
        path: '$items',
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $group: {
        _id: '$_id',
        orderId: { $first: '$orderId' },
        customerId: { $first: '$customerId' },
        customerName: { $first: '$customerRecord.name' },
        itemCount: {
          $sum: {
            $cond: [{ $ifNull: ['$items.productId', false] }, 1, 0],
          },
        },
        snapshotSubtotal: { $sum: { $ifNull: ['$items.subtotal', 0] } },
      },
    },
    { $sort: { orderId: 1, _id: 1 } },
    {
      $project: {
        _id: 0,
        orderId: 1,
        customerId: 1,
        customerName: { $ifNull: ['$customerName', null] },
        itemCount: 1,
        snapshotSubtotal: 1,
      },
    },
  ]);
}

async function getVendorPayoutTotals(vendorId) {
  const [summary] = await Order.aggregate([
    {
      $match: {
        status: { $ne: 'Cancelled' },
        'payment.status': 'Paid',
        'vendorPayouts.vendorId': vendorId,
      },
    },
    { $sort: { date: -1, _id: -1 } },
    { $unwind: '$vendorPayouts' },
    { $match: { 'vendorPayouts.vendorId': vendorId } },
    {
      $group: {
        _id: null,
        grossSales: { $sum: '$vendorPayouts.grossSales' },
        commission: { $sum: '$vendorPayouts.commission' },
        netEarnings: { $sum: '$vendorPayouts.netEarnings' },
        pendingPayout: {
          $sum: {
            $cond: [
              { $eq: ['$vendorPayouts.status', 'Pending'] },
              '$vendorPayouts.netEarnings',
              0,
            ],
          },
        },
        paidPayout: {
          $sum: {
            $cond: [
              { $eq: ['$vendorPayouts.status', 'Paid'] },
              '$vendorPayouts.netEarnings',
              0,
            ],
          },
        },
        payoutCount: { $sum: 1 },
      },
    },
    {
      $project: {
        _id: 0,
        grossSales: 1,
        commission: 1,
        netEarnings: 1,
        pendingPayout: 1,
        paidPayout: 1,
        payoutCount: 1,
      },
    },
  ]);

  return summary || {
    grossSales: 0,
    commission: 0,
    netEarnings: 0,
    pendingPayout: 0,
    paidPayout: 0,
    payoutCount: 0,
  };
}

async function saveOrder(order) {
  await order.save();
  return toOrderObject(order);
}

export {
  createOrder,
  findOrderById,
  findOrderWithCustomer,
  getAdminOrderSummary,
  getOrderCustomerInsights,
  getVendorPayoutTotals,
  listOrders,
  listOrdersByCustomerId,
  listOrdersByVendorId,
  saveOrder,
  toOrderObject,
};
