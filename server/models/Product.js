import mongoose from 'mongoose';
import requireUpdateValidators from './plugins/requireUpdateValidators.js';

const productSchema = new mongoose.Schema({
  id: {
    type: String,
    required: true,
    unique: true,
    immutable: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
  },
  description: {
    type: String,
    required: true,
    trim: true,
  },
  category: {
    type: String,
    required: true,
    trim: true,
  },
  price: {
    type: Number,
    required: true,
    validate: {
      validator: (value) => Number.isFinite(value) && value > 0,
      message: 'Price must be a finite number greater than zero.',
    },
  },
  image: {
    type: String,
    required: true,
    trim: true,
    validate: {
      validator: (value) => {
        try {
          const imageUrl = new URL(value);
          return ['http:', 'https:'].includes(imageUrl.protocol);
        } catch {
          return false;
        }
      },
      message: 'Image must be a valid absolute HTTP or HTTPS URL.',
    },
  },
  stock: {
    type: Number,
    required: true,
    min: 0,
    validate: {
      validator: Number.isInteger,
      message: 'Stock must be a non-negative integer.',
    },
  },
  vendorId: {
    type: String,
    required: true,
    trim: true,
  },
  vendor: {
    type: String,
    required: true,
    trim: true,
  },
});

productSchema.virtual('vendorUser', {
  ref: 'User',
  localField: 'vendorId',
  foreignField: 'id',
  justOne: true,
});

productSchema.statics.findByBusinessId = function findByBusinessId(id) {
  return this.findOne({ id });
};

productSchema.index(
  { category: 1, price: 1 },
  { name: 'category_price', collation: { locale: 'en', strength: 2 } },
);
productSchema.plugin(requireUpdateValidators);

const Product = mongoose.model('Product', productSchema);

export default Product;
