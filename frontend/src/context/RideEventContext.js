import React, { createContext, useCallback, useContext, useState } from 'react';
import RideEventModal from '../components/RideEventModal';

const RideEventContext = createContext(null);

export function RideEventProvider({ children }) {
  const [event, setEvent] = useState(null);

  const showRideEvent = useCallback((payload) => {
    setEvent(payload);
  }, []);

  const dismissRideEvent = useCallback(() => {
    setEvent((prev) => {
      try {
        prev?.onDismiss?.();
      } catch {
        /* ignore */
      }
      return null;
    });
  }, []);

  return (
    <RideEventContext.Provider value={{ showRideEvent, dismissRideEvent }}>
      {children}
      <RideEventModal event={event} onDismiss={dismissRideEvent} />
    </RideEventContext.Provider>
  );
}

export function useRideEvent() {
  return useContext(RideEventContext);
}
