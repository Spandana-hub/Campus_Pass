import mongoose from 'mongoose'

export async function connectDatabase() {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/campuspass'
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 })
    console.log('MongoDB connected')
  } catch {
    console.warn(
      'MongoDB unavailable. Check MONGO_URI and the database service. Retrying in 10 seconds.',
    )
    setTimeout(connectDatabase, 10000)
  }
}
