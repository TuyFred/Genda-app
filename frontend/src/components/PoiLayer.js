import React from 'react';
import { Marker } from './MapView';

const KIND_LABEL = {
  hospital: 'H',
  pharmacy: 'Rx',
  school: 'Sc',
  market: 'M',
  church: '†',
  mosque: '☪',
  fuel: 'F',
  bank: 'B',
  police: 'P',
};

export default function PoiLayer({ places = [], onSelect, showNames = false }) {
  return places.map((p) =>
    Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude)) ? (
      <Marker
        key={p.id || `${p.kind}-${p.name}-${p.latitude}`}
        coordinate={{ latitude: Number(p.latitude), longitude: Number(p.longitude) }}
        title={p.name}
        description={p.summary || p.kind}
        pinColor={p.color || '#EA580C'}
        kind={p.kind}
        label={KIND_LABEL[p.kind] || '•'}
        showName={showNames}
        tracksViewChanges={false}
        onPress={() => onSelect?.(p)}
      />
    ) : null
  );
}
