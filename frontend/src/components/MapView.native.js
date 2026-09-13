import React, { forwardRef } from 'react';
import { View, StyleSheet } from 'react-native';
import RNMapView, { Marker, Polyline, UrlTile } from 'react-native-maps';
import { STREET_TILE } from '../constants/mapTiles';

/**
 * Full OpenStreetMap street map — never uses Google tiles / API keys.
 * mapType "none" + UrlTile so Android never shows "API key required".
 */
const MapView = forwardRef(function MapView(
  {
    children,
    provider,
    customMapStyle,
    style,
    showsUserLocation = true,
    mapType,
    userInterfaceStyle,
    ...props
  },
  ref
) {
  return (
    <View style={[styles.wrap, style]}>
      <RNMapView
        ref={ref}
        style={StyleSheet.absoluteFill}
        {...props}
        provider={undefined}
        customMapStyle={undefined}
        userInterfaceStyle={undefined}
        mapType="none"
        showsMyLocationButton={false}
        followsUserLocation={false}
        showsCompass={false}
        showsPointsOfInterest={false}
        showsBuildings={false}
        showsTraffic={false}
        showsIndoors={false}
        showsScale={false}
        userLocationFastestInterval={1200}
        userLocationUpdateInterval={1200}
        toolbarEnabled={false}
        rotateEnabled
        pitchEnabled={false}
        zoomEnabled
        scrollEnabled
        minZoomLevel={STREET_TILE.minZoom}
        maxZoomLevel={STREET_TILE.maxZoom}
        moveOnMarkerPress={false}
        loadingEnabled
        loadingIndicatorColor="#7B61FF"
        loadingBackgroundColor="#E8EEF2"
        showsUserLocation={showsUserLocation !== false}
      >
        {/* Fallback tiles underneath (Carto) */}
        <UrlTile
          urlTemplate={STREET_TILE.fallbackNative}
          maximumZ={STREET_TILE.maxZoom}
          minimumZ={STREET_TILE.minZoom}
          flipY={false}
          shouldReplaceMapContent
          tileSize={256}
          zIndex={-2}
        />
        {/* Primary OSM France tiles on top */}
        <UrlTile
          urlTemplate={STREET_TILE.native}
          maximumZ={STREET_TILE.maxZoom}
          minimumZ={STREET_TILE.minZoom}
          flipY={false}
          shouldReplaceMapContent
          tileSize={256}
          zIndex={-1}
        />
        {children}
      </RNMapView>
    </View>
  );
});

export default MapView;
export { Marker, Polyline };
export const PROVIDER_GOOGLE = undefined;

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#E8EEF2',
  },
});
