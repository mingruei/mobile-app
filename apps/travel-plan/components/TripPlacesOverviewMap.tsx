import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Trip } from '../types/trip';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import {
  buildTripOsmAnchors,
  buildTripOsmPlaces,
  buildTripOsmRoutes,
} from '../utils/dayOsmMap';
import { colorForDayAssignment } from '../utils/mapDayColors';
import { colors, fonts } from '../theme';
import { OsmPlacesMap } from './OsmPlacesMap';
import { Text } from './typography';
import { Hint } from './ui';

type TripPlacesOverviewMapProps = {
  trip: Trip;
};

/** OpenStreetMap overview: every day's stops, colored by day. */
export function TripPlacesOverviewMap({ trip }: TripPlacesOverviewMapProps) {
  const { dayMapHeight } = useAdaptiveLayout();
  const [selectedPlaceIndex, setSelectedPlaceIndex] = useState<number | null>(null);

  const places = useMemo(() => buildTripOsmPlaces(trip), [trip]);
  const anchors = useMemo(() => buildTripOsmAnchors(trip), [trip]);
  const routes = useMemo(() => buildTripOsmRoutes(trip), [trip]);

  if (places.length === 0 && anchors.length === 0) {
    return null;
  }

  return (
    <View style={styles.wrap}>
      <Hint>
        總覽地圖：圓點數字與顏色＝Day；箭頭依當日行程順序連接景點；方塊「出／宿／航」＝出發、住宿、航站。
      </Hint>
      <OsmPlacesMap
        places={places}
        anchors={anchors}
        routes={routes}
        selectedPlaceIndex={selectedPlaceIndex}
        onSelectPlaceIndex={setSelectedPlaceIndex}
        height={dayMapHeight}
      />
      <View style={styles.legendRow}>
        {trip.days.map((_, dayIndex) => (
          <View key={dayIndex} style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                { backgroundColor: colorForDayAssignment(dayIndex) },
              ]}
            />
            <Text style={styles.legendLabel}>Day {dayIndex + 1}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendLabel: {
    fontSize: fonts.caption,
    color: colors.muted,
  },
});
