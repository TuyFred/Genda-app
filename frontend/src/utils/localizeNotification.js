import { displayInternationalPhone } from './phone';

const TITLE_BY_TYPE = {
  ride_request: 'notifRideRequestTitle',
  ride_accepted: 'notifRiderConfirmedTitle',
  ride_requested: 'notifMotoRequestedTitle',
  ride_rejected: 'notifRiderUnavailableTitle',
  trip_completed: 'notifTripCompletedTitle',
  new_rating: 'notifNewRatingTitle',
  sos: 'notifSosTitle',
};

const TITLE_BY_ENGLISH = {
  'New ride request': 'notifRideRequestTitle',
  'Rider confirmed': 'notifRiderConfirmedTitle',
  'Moto requested': 'notifMotoRequestedTitle',
  'Rider unavailable': 'notifRiderUnavailableTitle',
  'New rating': 'notifNewRatingTitle',
  'SOS alert': 'notifSosTitle',
  SOS: 'notifSosTitle',
  'Free access removed': 'notifFreeRemovedTitle',
};

function extraOf(item) {
  try {
    const raw = item?.data_json;
    if (!raw) return {};
    return typeof raw === 'string' ? JSON.parse(raw || '{}') : raw || {};
  } catch {
    return {};
  }
}

export function localizeNotification(item, t, role) {
  const extra = extraOf(item);
  const titleKey = TITLE_BY_TYPE[item?.type] || TITLE_BY_ENGLISH[item?.title];
  const title = titleKey ? t(titleKey) : item?.title || '';

  let body = item?.body || '';
  if (item?.type === 'ride_request') {
    body = t('notifRideRequestBody', {
      name: extra.passenger_name || extra.name || '',
      phone: displayInternationalPhone(extra.passenger_phone || extra.phone || ''),
      fare: extra.estimated_price || extra.fare || '',
      km: extra.distance_km || extra.km || '',
    });
  } else if (item?.type === 'ride_requested') {
    body = t('notifMotoRequestedBody');
  } else if (item?.type === 'ride_rejected') {
    body = t('notifRiderUnavailableBody');
  } else if (item?.type === 'trip_completed') {
    const fare = extra.fare_to_pay_rider || extra.fare || extra.estimated_price || '';
    body =
      role === 'rider'
        ? t('notifTripCompletedRider', { fare })
        : t('notifTripCompletedPassenger', { fare });
  } else if (item?.type === 'subscription' && /removed/i.test(item?.title || '')) {
    body = t('notifFreeRemovedBody');
  }

  return { title, body };
}
