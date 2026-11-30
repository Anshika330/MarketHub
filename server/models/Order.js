import mongoose from 'mongoose';
import requireUpdateValidators from './plugins/requireUpdateValidators.js';

const nonBlankString = {
  type: String,
  required: true,
  validate: {
    validator: (value) => typeof value === 'string' && value.trim().length > 0,
    message: 'Value must be a non-empty string.',
  },
};

const deliveryDetailsSchema = new mongoose.Schema(
  {
    fullName: nonBlankString,
    phone: nonBlankString,
    email: nonBlankString,
    address: nonBlankString,
    city: nonBlankString,
    state: nonBlankString,
    pinCode: nonBlankString,
  },
  { _id: false, strict: false },
);

const orderItemSchema = new mongoose.Schema(
  {
    productId: nonBlankString,
    vendorId: {
      type: String,
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    vendor: {
      type: String,
      required: true,
    },
    image: {
      type: String,
      required: true,
    },
    price: {
      type: Number,
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Quantity must be a positive integer.',
      },
    },
    subtotal: {
      type: Number,
      required: true,
    },
  },
  { _id: false },
);

const paymentSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['Pending', 'Paid'],
      required: true,
    },
    method: {
      type: String,
      required: true,
    },
    transactionId: {
      type: String,
      default: null,
    },
    paidAt: {
      type: String,
      default: null,
    },
  },
  { _id: false },
);

const vendorPayoutSchema = new mongoose.Schema(
  {
    vendorId: {
      type: String,
      required: true,
    },
    vendor: {
      type: String,
      required: true,
    },
    grossSales: {
      type: Number,
      required: true,
    },
    commissionRate: {
      type: Number,
      required: true,
    },
    commission: {
      type: Number,
      required: true,
    },
    netEarnings: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: ['Pending', 'Paid', 'Cancelled'],
      required: true,
    },
    paidAt: {
      type: String,
      default: null,
    },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema({
  orderId: {
    type: String,
    required: true,
  },
  customerId: {
    type: String,
    required: true,
  },
  date: {
    type: String,
    required: true,
  },
  deliveryDetails: {
    type: deliveryDetailsSchema,
    required: true,
  },
  items: {
    type: [orderItemSchema],
    required: true,
    validate: {
      validator: (items) => Array.isArray(items) && items.length > 0,
      message: 'At least one order item is required.',
    },
  },
  subtotal: {
    type: Number,
    required: true,
  },
  deliveryCharges: {
    type: Number,
    required: true,
  },
  total: {
    type: Number,
    required: true,
  },
  status: {
    type: String,
    enum: ['Placed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'],
    required: true,
  },
  payment: {
    type: paymentSchema,
    default: undefined,
  },
  vendorPayouts: {
    type: [vendorPayoutSchema],
    default: undefined,
  },
});

orderSchema.index({ orderId: 1 });
orderSchema.index({ date: -1, _id: -1 });
orderSchema.index({ customerId: 1, date: -1, _id: -1 });
orderSchema.index({ 'items.vendorId': 1, date: -1, _id: -1 });

orderSchema.virtual('customerUser', {
  ref: 'User',
  localField: 'customerId',
  foreignField: 'id',
  justOne: true,
});

orderSchema.statics.findByOrderId = function findByOrderId(orderId) {
  return this.findOne({ orderId });
};

orderSchema.plugin(requireUpdateValidators);

const Order = mongoose.model('Order', orderSchema);

export default Order;
