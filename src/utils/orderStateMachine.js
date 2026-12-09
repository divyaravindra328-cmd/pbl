// Allowed order statuses and strict server-side transition rules

const ORDER_STATUSES = ['PLACED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED'];
const PAYMENT_MODES = ['UPI', 'COUNTER'];
const PAYMENT_STATUSES = ['PENDING', 'PAID', 'FAILED', 'REFUNDED'];
const ORDER_TYPES = ['DINE_IN', 'TAKEAWAY', 'PRE_ORDER'];

// Strict state machine: maps each status to allowed next statuses
const ALLOWED_TRANSITIONS = {
  PLACED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

/**
 * Checks whether transitioning from `fromStatus` to `toStatus` is valid.
 */
function canTransitionStatus(fromStatus, toStatus) {
  const allowed = ALLOWED_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

/**
 * Checks whether a user with `role` is permitted to perform `fromStatus -> toStatus`.
 */
function canRoleTransition(role, fromStatus, toStatus, isOwner = false) {
  if (!canTransitionStatus(fromStatus, toStatus)) {
    return false;
  }

  if (role === 'STAFF' || role === 'ADMIN') {
    return true;
  }

  // Students can only cancel their own order while it is still PLACED
  if (role === 'STUDENT' && isOwner && fromStatus === 'PLACED' && toStatus === 'CANCELLED') {
    return true;
  }

  return false;
}

module.exports = {
  ORDER_STATUSES,
  PAYMENT_MODES,
  PAYMENT_STATUSES,
  ORDER_TYPES,
  ALLOWED_TRANSITIONS,
  canTransitionStatus,
  canRoleTransition,
};
