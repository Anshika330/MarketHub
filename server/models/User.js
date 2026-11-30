import mongoose from 'mongoose';
import requireUpdateValidators from './plugins/requireUpdateValidators.js';

const userSchema = new mongoose.Schema({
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
    minlength: 2,
  },
  email: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    unique: true,
  },
  passwordHash: {
    type: String,
    required: true,
    select: false,
  },
  role: {
    type: String,
    required: true,
    enum: ['Customer', 'Vendor', 'Admin'],
  },
  status: {
    type: String,
    enum: ['Active', 'Pending', 'Verified', 'Rejected', 'Suspended'],
    default: function () {
      return this.role === 'Vendor' ? 'Pending' : 'Active';
    },
  },
  registeredAt: {
    type: Date,
    default: Date.now,
  },
  storeName: {
    type: String,
    default: '',
  },
  avatarUrl: {
    type: String,
    trim: true,
  },
});

userSchema.virtual('displayName').get(function getDisplayName() {
  return this.storeName || this.name;
});

userSchema.methods.toPublicJSON = function toPublicJSON() {
  const publicUser = this.toObject({ virtuals: false });
  delete publicUser.passwordHash;
  delete publicUser._id;
  delete publicUser.__v;
  if (publicUser.registeredAt instanceof Date) {
    publicUser.registeredAt = publicUser.registeredAt.toISOString();
  }
  return publicUser;
};

userSchema.statics.findByBusinessId = function findByBusinessId(id) {
  return this.findOne({ id });
};

userSchema.statics.findByEmail = function findByEmail(email, { includePasswordHash = false } = {}) {
  const query = this.findOne({
    email: typeof email === 'string' ? email.trim().toLowerCase() : '',
  });
  if (includePasswordHash) {
    query.select('+passwordHash');
  }
  return query;
};

userSchema.plugin(requireUpdateValidators);

const User = mongoose.model('User', userSchema);

export default User;
