// Append the event in the same database write as the state change.
export function audit(user, action, resourceId) {
  return {
    actorId: user._id,
    actorRole: user.role,
    action,
    resourceType: 'outpass',
    resourceId,
    outcome: 'success',
    createdAt: new Date(),
  }
}
