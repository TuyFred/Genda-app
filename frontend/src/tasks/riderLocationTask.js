import * as TaskManager from 'expo-task-manager';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import Constants from 'expo-constants';

export const RIDER_LOCATION_TASK = 'GENDA_RIDER_LOCATION';
export const ACTIVE_RIDE_KEY = 'genda_active_ride_id';

const extra = Constants.expoConfig?.extra || {};
const API_URL = process.env.EXPO_PUBLIC_API_URL || extra.apiUrl || 'https://api.gnitafrica.com';

/**
 * Runs while GENDA is in the background (e.g. rider opened Google Maps).
 * Must be defined at app startup — imported from index.js.
 */
TaskManager.defineTask(RIDER_LOCATION_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length || !API_URL) return;
  const loc = data.locations[data.locations.length - 1];
  if (!loc?.coords) return;

  try {
    const token = await AsyncStorage.getItem('token');
    if (!token) return;
    const rideIdRaw = await AsyncStorage.getItem(ACTIVE_RIDE_KEY);
    const ride_id = rideIdRaw ? Number(rideIdRaw) : undefined;

    await axios.post(
      `${API_URL}/api/riders/location`,
      {
        lat: loc.coords.latitude,
        lng: loc.coords.longitude,
        speed_kmh: (loc.coords.speed || 0) * 3.6,
        heading: loc.coords.heading,
        ride_id: Number.isFinite(ride_id) ? ride_id : undefined,
      },
      {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 10000,
      }
    );
  } catch {
    /* keep task alive through brief network errors */
  }
});
