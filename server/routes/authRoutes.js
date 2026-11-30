import { Router } from 'express';
import {
  createUser,
  DuplicateUserError,
  findUserByEmail,
  listUsers,
  updateVendorStatus,
} from '../repositories/userRepository.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { hashPassword, publicUser, signToken, verifyPassword } from '../services/authService.js';

const authRoutes = Router();

function email(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

authRoutes.post('/signup', async (req, res) => {
  const { name, password } = req.body || {};
  const normalizedEmail = email(req.body?.email);
  if (typeof name !== 'string' || name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ success: false, message: 'Name, valid email, and a password of at least 8 characters are required.' });
  }
  if (await findUserByEmail(normalizedEmail)) {
    return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
  }
  if (!['Customer', 'Vendor'].includes(req.body.role)) {
    return res.status(400).json({ success: false, message: 'Only Customer or Vendor accounts can be registered.' });
  }

  let user;
  try {
    user = await createUser({
      name: name.trim(),
      email: normalizedEmail,
      role: req.body.role,
      passwordHash: hashPassword(password),
    });
  } catch (error) {
    if (error instanceof DuplicateUserError) {
      if (error.field === 'email') {
        return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
      }
      if (error.field === 'id') {
        return res.status(409).json({ success: false, message: 'Unable to create account. Please try again.' });
      }
    }
    throw error;
  }

  return res.status(201).json({ success: true, data: publicUser(user) });
});

authRoutes.post('/login', async (req, res) => {
  const normalizedEmail = email(req.body?.email);
  const user = await findUserByEmail(normalizedEmail, { includePasswordHash: true });
  if (!user || typeof req.body?.password !== 'string' || !verifyPassword(req.body.password, user.passwordHash)) {
    return res.status(401).json({ success: false, message: 'Email or password is incorrect.' });
  }
  return res.json({ success: true, data: { user: publicUser(user), token: signToken(user) } });
});

authRoutes.get('/me', authenticate, (req, res) => res.json({ success: true, data: publicUser(req.user) }));

authRoutes.get('/users', authenticate, async (req, res) => {
  if (req.user.role !== 'Admin') return res.status(403).json({ success: false, message: 'Admin access required.' });
  const users = await listUsers();
  return res.json({ success: true, data: users.map(publicUser) });
});

authRoutes.patch('/users/:id/status', authenticate, async (req, res) => {
  if (req.user.role !== 'Admin') return res.status(403).json({ success: false, message: 'Admin access required.' });
  if (!['Pending', 'Verified', 'Rejected', 'Suspended'].includes(req.body?.status)) {
    return res.status(400).json({ success: false, message: 'Invalid vendor status.' });
  }
  const user = await updateVendorStatus(req.params.id, req.body.status);
  if (!user) return res.status(404).json({ success: false, message: 'Vendor not found.' });
  return res.json({ success: true, data: publicUser(user) });
});

export default authRoutes;
