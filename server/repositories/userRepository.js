import { randomUUID } from 'node:crypto';
import User from '../models/User.js';
import { hashPassword } from '../services/authService.js';

class DuplicateUserError extends Error {
  constructor(field) {
    super('A user with this identifier already exists.');
    this.name = 'DuplicateUserError';
    this.field = field;
  }
}

function duplicateField(error) {
  const fields = Object.keys(error.keyPattern || {});
  if (fields.length === 0) {
    fields.push(...Object.keys(error.keyValue || {}));
  }
  return fields.find((field) => field === 'email' || field === 'id') || 'unknown';
}

async function saveUser(user) {
  try {
    await user.save();
    return user;
  } catch (error) {
    if (error?.code === 11000) {
      throw new DuplicateUserError(duplicateField(error));
    }
    throw error;
  }
}

async function createUser(input) {
  const user = new User({
    id: randomUUID(),
    name: input.name,
    email: input.email,
    passwordHash: input.passwordHash,
    role: input.role,
    status: input.role === 'Vendor' ? 'Pending' : 'Active',
    registeredAt: new Date().toISOString(),
    storeName: input.role === 'Vendor' ? `${input.name}'s Store` : '',
  });

  return saveUser(user);
}

async function findUserByEmail(email, options) {
  return User.findByEmail(email, options).exec();
}

async function findUserById(id) {
  return User.findByBusinessId(id).exec();
}

async function listUsers() {
  return User.find().select('-passwordHash').sort({ _id: 1 }).exec();
}

async function updateVendorStatus(id, status) {
  const user = await User.findOne({ id, role: 'Vendor' }).exec();
  if (!user) {
    return null;
  }

  user.status = status;
  return saveUser(user);
}

async function updateUserAvatar(id, avatarUrl) {
  const user = await findUserById(id);
  if (!user) {
    return null;
  }

  user.avatarUrl = avatarUrl;
  return saveUser(user);
}

async function initializeAdminAccount() {
  try {
    await User.init();
  } catch (error) {
    if (error?.code === 11000) {
      throw new Error('Cannot initialize user indexes because duplicate user IDs or emails exist.');
    }
    throw error;
  }

  const existingAdmin = await User.findOne({ role: 'Admin' }).exec();
  if (existingAdmin) {
    return existingAdmin;
  }

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD?.trim();

  if (!adminEmail || !adminPassword || adminPassword.length < 12) {
    return null;
  }

  const adminUser = new User({
    id: 'demo-admin',
    name: 'MarketHub Admin',
    email: adminEmail,
    passwordHash: hashPassword(adminPassword),
    role: 'Admin',
    status: 'Active',
    registeredAt: '2026-01-01T00:00:00.000Z',
    storeName: '',
  });

  try {
    return await saveUser(adminUser);
  } catch (error) {
    if (!(error instanceof DuplicateUserError)) {
      throw error;
    }

    const concurrentlyCreatedAdmin = await User.findOne({ role: 'Admin' }).exec();
    if (concurrentlyCreatedAdmin) {
      return concurrentlyCreatedAdmin;
    }

    throw new Error('Cannot initialize administrator because its configured email or ID is already in use.');
  }
}

export {
  DuplicateUserError,
  createUser,
  findUserByEmail,
  findUserById,
  initializeAdminAccount,
  listUsers,
  updateVendorStatus,
  updateUserAvatar,
};
