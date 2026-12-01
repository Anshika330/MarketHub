import { randomUUID } from 'node:crypto';
import { access, mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import multer from 'multer';
import AppError from '../errors/AppError.js';
import { PUBLIC_BASE_URL } from '../config/serverConfig.js';
import { authenticate, authorize, requireVerifiedVendor } from '../middleware/authMiddleware.js';
import { updateUserAvatar } from '../repositories/userRepository.js';
import { publicUser } from '../services/authService.js';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const uploadDirectory = path.resolve(currentDirectory, '..', 'uploads');
const maxImageSize = 5 * 1024 * 1024;
const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxImageSize, files: 1, fields: 0, parts: 1 },
  fileFilter(req, file, callback) {
    if (!allowedMimeTypes.has(file.mimetype)) {
      callback(new AppError(400, 'Upload a JPEG, PNG, or WebP image.'));
      return;
    }
    callback(null, true);
  },
});
const uploadRoutes = Router();
const imageRoutes = Router();

function detectedImageExtension(buffer) {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return '.png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return '.jpg';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return '.webp';
  }
  return null;
}

function storedProfileImagePath(avatarUrl) {
  if (typeof avatarUrl !== 'string') {
    return null;
  }

  let url;
  try {
    url = new URL(avatarUrl);
  } catch {
    return null;
  }
  if (url.origin !== PUBLIC_BASE_URL) {
    return null;
  }

  const filename = path.basename(url.pathname);
  if (
    url.pathname !== `/uploads/${filename}` ||
    !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(filename)
  ) {
    return null;
  }

  return path.join(uploadDirectory, filename);
}

uploadRoutes.post(
  '/images',
  authenticate,
  authorize('Vendor'),
  requireVerifiedVendor,
  upload.single('image'),
  async (req, res) => {
    if (!req.file) {
      throw new AppError(400, 'Choose an image to upload.');
    }

    const extension = detectedImageExtension(req.file.buffer);
    if (!extension) {
      throw new AppError(400, 'The uploaded file is not a supported image.');
    }
    const expectedMimeType = {
      '.jpg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
    }[extension];
    if (req.file.mimetype !== expectedMimeType) {
      throw new AppError(400, 'The image content does not match its declared file type.');
    }

    await mkdir(uploadDirectory, { recursive: true });
    const filename = `${randomUUID()}${extension}`;
    await writeFile(path.join(uploadDirectory, filename), req.file.buffer, { flag: 'wx' });
    return res.status(201).json({
      success: true,
      data: { url: `${PUBLIC_BASE_URL}/uploads/${filename}` },
    });
  },
);

uploadRoutes.post(
  '/profile-image',
  authenticate,
  upload.single('image'),
  async (req, res) => {
    if (!req.file) {
      throw new AppError(400, 'Choose an image to upload.');
    }

    const extension = detectedImageExtension(req.file.buffer);
    if (!extension) {
      throw new AppError(400, 'The uploaded file is not a supported image.');
    }
    const expectedMimeType = {
      '.jpg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
    }[extension];
    if (req.file.mimetype !== expectedMimeType) {
      throw new AppError(400, 'The image content does not match its declared file type.');
    }

    await mkdir(uploadDirectory, { recursive: true });
    const filename = `${randomUUID()}${extension}`;
    const imagePath = path.join(uploadDirectory, filename);
    await writeFile(imagePath, req.file.buffer, { flag: 'wx' });
    const avatarUrl = `${PUBLIC_BASE_URL}/uploads/${filename}`;

    let user;
    try {
      user = await updateUserAvatar(req.user.id, avatarUrl);
      if (!user) {
        throw new AppError(404, 'User not found.');
      }
    } catch (error) {
      try {
        await unlink(imagePath);
      } catch (cleanupError) {
        if (cleanupError?.code !== 'ENOENT') {
          throw new AggregateError(
            [error, cleanupError],
            'Profile image update failed and the uploaded file could not be removed.',
          );
        }
      }
      throw error;
    }

    return res.status(201).json({
      success: true,
      data: { user: publicUser(user) },
    });
  },
);

uploadRoutes.delete(
  '/profile-image',
  authenticate,
  async (req, res) => {
    const imagePath = storedProfileImagePath(req.user.avatarUrl);
    const user = await updateUserAvatar(req.user.id, null);
    if (!user) {
      throw new AppError(404, 'User not found.');
    }

    if (imagePath) {
      try {
        await unlink(imagePath);
      } catch (error) {
        if (error?.code !== 'ENOENT') {
          console.error(
            'Profile picture was detached from the account but its file could not be deleted.',
            error,
          );
        }
      }
    }

    return res.json({
      success: true,
      data: { user: publicUser(user) },
    });
  },
);

imageRoutes.get('/:filename', async (req, res, next) => {
  if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(req.params.filename)) {
    return res.status(404).json({ success: false, message: 'Image not found.' });
  }

  const imagePath = path.join(uploadDirectory, req.params.filename);
  try {
    await access(imagePath);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return res.status(404).json({ success: false, message: 'Image not found.' });
    }
    return next(error);
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
  return res.sendFile(imagePath);
});

export { maxImageSize, uploadDirectory };
export { imageRoutes };
export default uploadRoutes;
