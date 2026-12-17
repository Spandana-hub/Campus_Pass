import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  email: String,
  purpose: { type: String, enum: ['verify', 'reset'] },
  otpHash: String,
  expiresAt: { type: Date, expires: 0 },
  attempts: Number,
  createdAt: Date,
  registration: Object,
})
schema.index({ email: 1, purpose: 1 }, { unique: true })
export default mongoose.model('OTP', schema)
