import mongoose from 'mongoose'
const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  relatedOutpassId: String,
  type: String,
  message: String,
  createdAt: Date,
  isRead: { type: Boolean, default: false },
})
// Each workflow transition can occur only once per outpass.
schema.index({ userId: 1, relatedOutpassId: 1, type: 1 }, { unique: true })
schema.index({ userId: 1, createdAt: -1 })
export default mongoose.model('Notification', schema)
