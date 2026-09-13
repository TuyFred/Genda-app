const STATUS_KEYS = {
  requested: 'statusSearching',
  accepted: 'statusAccepted',
  rider_arrived: 'statusArrived',
  in_progress: 'statusStarted',
  completed: 'statusCompleted',
  cancelled: 'statusCancelled',
  no_rider: 'statusNoRider',
};

export function rideStatusLabel(status, t) {
  const key = STATUS_KEYS[status];
  if (key && t) return t(key);
  return String(status || '').replace(/_/g, ' ').toUpperCase();
}

export function rideStatusColor(status) {
  switch (status) {
    case 'requested':
      return '#F59E0B';
    case 'accepted':
      return '#3B82F6';
    case 'rider_arrived':
      return '#8B5CF6';
    case 'in_progress':
      return '#006b3f';
    case 'completed':
      return '#16A34A';
    case 'cancelled':
    case 'no_rider':
      return '#DC2626';
    default:
      return '#6B7280';
  }
}
