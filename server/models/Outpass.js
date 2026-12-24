import mongoose from 'mongoose'
const { Schema } = mongoose
const user = { type: Schema.Types.ObjectId, ref: 'User' }
const schema = new Schema(
  {
    outpassId: { type: String, unique: true, required: true },
    studentId: { ...user, required: true },
    hostel: String,
    roomNumber: String,
    departureDate: Date,
    returnDate: Date,
    duration: Number,
    purpose: String,
    destination: String,
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'revoked'],
      default: 'pending',
    },
    movementStatus: {
      type: String,
      enum: ['not_exited', 'outside', 'returned'],
      default: 'not_exited',
    },
    wardenRemarks: String,
    reviewedBy: user,
    reviewedAt: Date,
    revokedBy: user,
    revokedAt: Date,
    revocationRemarks: String,
    deadlineStage: String,
    actualExitTime: Date,
    actualReturnTime: Date,
    activeHash: String,
    tokens: [
      {
        tokenHash: String,
        purpose: String,
        expiresAt: Date,
        createdAt: Date,
        usedAt: Date,
      },
    ],
    movements: [
      {
        movementType: String,
        verifiedBy: user,
        timestamp: Date,
        isLateReturn: Boolean,
      },
    ],
    pendingEvents: [{ _id: false, type: { type: String }, createdAt: Date }],
    audit: [
      {
        actorId: user,
        actorRole: String,
        action: String,
        resourceType: String,
        resourceId: String,
        outcome: String,
        createdAt: Date,
      },
    ],
  },
  { timestamps: true },
)
schema.index({ studentId: 1, status: 1, departureDate: 1 })
schema.index({ movementStatus: 1, returnDate: 1 })
schema.index({ hostel: 1, createdAt: -1 })
schema.index({ 'tokens.tokenHash': 1 }, { unique: true, sparse: true })
schema.index(
  { studentId: 1 },
  { unique: true, partialFilterExpression: { movementStatus: 'outside' } },
)
schema.index({ 'movements.verifiedBy': 1 })
export default mongoose.model('Outpass', schema)
