export type PlaceRef = {
  placeId: string;
  label: string;
  formattedAddress?: string | null;
  latitude: number;
  longitude: number;
};

export type PlaceSuggestion = {
  placeId: string;
  primaryText: string;
  secondaryText: string;
  fullText: string;
};
