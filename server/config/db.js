import mongoose from 'mongoose';

export async function connectDB() {
  const uri = process.env.MONGODB_URI;

  if (!uri?.trim()) {
    throw new Error('Missing required MONGODB_URI environment variable.');
  }

  try {
    await mongoose.connect(uri.trim());
    console.info('MongoDB connected successfully.');
  } catch (error) {
    const errorType = error instanceof Error ? error.name : 'Unknown error';
    console.error(`MongoDB connection failed (${errorType}).`);
    throw new Error(
      'MongoDB connection failed. Check MONGODB_URI and confirm the database server is reachable.',
    );
  }
}
