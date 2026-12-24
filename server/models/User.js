import mongoose from 'mongoose'

function student() {
  return this.role === 'student'
}
const schema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ['student', 'warden', 'guard'],
      required: true,
    },
    enrollmentNumber: {
      type: String,
      unique: true,
      sparse: true,
      required: student,
    },
    hostel: { type: String, required: student },
    roomNumber: { type: String, required: student },
    employeeId: {
      type: String,
      unique: true,
      sparse: true,
      required() {
        return !student.call(this)
      },
    },
    assignedHostels: {
      type: [String],
      validate(value) {
        return this.role !== 'warden' || value.length > 0
      },
    },
    returnEmails: { type: Boolean, default: false },
    isEmailVerified: { type: Boolean, default: false },
    version: { type: Number, default: 0 },
  },
  { timestamps: true },
)

export default mongoose.model('User', schema)
