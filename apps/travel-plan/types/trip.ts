import type { PlaceRef } from './place';
import type { PreTripChecklist } from './preTripChecklist';

export type TripMode = 'overseas_self_drive';

/** How the traveler gets to the departure airport. */
export type TransferMode = 'rideshare' | 'self_drive' | 'friend' | 'transit';

export type TransferToAirport = {
  mode: TransferMode;
  /** Shared: leave / meet time */
  scheduledAt: string | null;
  /** Origin (home / station); for self-drive may be optional */
  pickup: PlaceRef | null;
  /** Airport terminal / meeting point */
  dropoff: PlaceRef | null;
  notes: string;
  /** rideshare */
  company: string;
  phoneOrUrl: string;
  contactOrOrderId: string;
  /** self_drive — parking lot via Places */
  parkingPlace: PlaceRef | null;
  parkingReservation: string;
  /** friend */
  friendName: string;
  friendPhone: string;
};

export type FlightInfo = {
  flightNumber: string;
  /** IATA / ICAO, e.g. TPE */
  departureAirportCode: string;
  departureAirportLabel: string;
  arrivalAirportCode: string;
  arrivalAirportLabel: string;
  /** IANA zone from AeroDataBox, e.g. Asia/Tokyo */
  departureTimeZone: string;
  arrivalTimeZone: string;
  departureAt: string | null;
  arrivalAt: string | null;
  checkInAt: string | null;
  remindDepartAt: string | null;
  reminderEnabled: boolean;
};

/** Trip-level choice for day itinerary defaults (租車 vs 大眾交通). */
export type ItineraryTravelMode = 'drive' | 'transit';

export type CarRental = {
  /**
   * Default travel mode for daily itinerary legs.
   * Choosing 大眾交通 makes new/padded legs use transit.
   */
  itineraryTravelMode: ItineraryTravelMode;
  company: string;
  branch: string;
  url: string;
  orderNumber: string;
  orderName: string;
  orderPhone: string;
  pickupAt: string | null;
  pickupPlace: PlaceRef | null;
  returnBranch: string;
  returnAt: string | null;
  notes: string;
};

/** How to travel between two itinerary places. */
export type LegTravelMode = 'drive' | 'transit' | 'walk';

export type RouteLegCache = {
  durationSeconds: number;
  distanceMeters: number;
  fetchedAt: string;
  /** Preference used when this leg was fetched. */
  avoidTolls?: boolean;
  /** Mode used when this leg was fetched (defaults to drive for legacy data). */
  travelMode?: LegTravelMode;
};

/** place = fixed sightseeing stop; time_block = timed activity without a fixed pin. */
export type DayStopKind = 'place' | 'time_block';

export type DayStop = {
  id: string;
  kind: DayStopKind;
  /**
   * Required for place stops. Null for time_block (區域時段，地點未定).
   */
  place: PlaceRef | null;
  /** time_block title, e.g. 午餐、購物；place stops may leave empty. */
  title: string;
  /** Optional soft area for time_block, e.g. 狸小路周邊（無座標）. */
  areaLabel: string;
  dwellMinutes: number;
  isLodging: boolean;
  arrivalOverride: string | null;
  departureOverride: string | null;
  /** User notes: highlights, shopping list, tips, etc. */
  notes: string;
};

/**
 * Wishlist / import place not yet assigned to a day (“？” 備用地點).
 * Shown above Day 1 in the daily itinerary editor.
 */
export type PendingPlaceItem = {
  id: string;
  place: PlaceRef;
  dwellMinutes: number;
  notes: string;
};

/** Trip shopping list entry (souvenirs, supplies, etc.). */
export type ShoppingListItem = {
  id: string;
  name: string;
  /** Estimated cost; null if unset. */
  estimatedAmount: number | null;
  /** Actual paid amount; null if unset. */
  actualAmount: number | null;
  /** Marked done on the browse checklist. */
  done: boolean;
  notes: string;
  /** Optional place where this item is bought / related. */
  place: PlaceRef | null;
};

export type TripDay = {
  id: string;
  date: string;
  startTime: string | null;
  /** When true, driving legs avoid toll roads. */
  avoidTolls: boolean;
  /** Sightseeing / activity stops only (not lodging). */
  stops: DayStop[];
  /** Fixed overnight lodging for this day (separate from stops). */
  lodgingPlace: PlaceRef | null;
  /**
   * Route legs along [previousLodging?, ...stops, lodgingPlace?].
   * legs[i] is travel from place[i] → place[i+1] in that sequence.
   */
  legs: Array<RouteLegCache | null>;
  /**
   * Preferred travel mode for each leg index (parallel to legs).
   * Defaults from carRental.itineraryTravelMode.
   */
  legTravelModes: LegTravelMode[];
};

export type TripSyncMeta = {
  updatedAt: string;
  remoteId: string | null;
};

export type Trip = {
  id: string;
  title: string;
  mode: TripMode;
  createdAt: string;
  updatedAt: string;
  /** Inclusive journey start (YYYY-MM-DD, local). Defaults from outbound flight. */
  startDate: string;
  /** Inclusive journey end (YYYY-MM-DD, local). Defaults from return flight. */
  endDate: string;
  transferToAirport: TransferToAirport;
  flight: FlightInfo;
  carRental: CarRental;
  days: TripDay[];
  /** Places awaiting day assignment (shown before Day 1). */
  pendingPlaces: PendingPlaceItem[];
  /** Souvenirs / shopping list for this trip. */
  shoppingList: ShoppingListItem[];
  /** Return / inbound flight (homebound). */
  returnFlight: FlightInfo;
  /** Transfer after landing home (airport → home). */
  transferFromAirport: TransferToAirport;
  /** Per-trip copy of the settings checklist template (with check state). */
  preTripChecklist: PreTripChecklist;
  /**
   * Browse-mode “開始行程”: prep scrolls to checklist; during trip watches GPS
   * and jumps to the matching itinerary place.
   */
  journeyActive: boolean;
  syncMeta: TripSyncMeta;
};

export type Screen =
  | { name: 'list' }
  /** Read-only trip overview (sections 1–6). */
  | { name: 'trip'; tripId: string }
  /** Edit hub (setup + section links). */
  | { name: 'tripEdit'; tripId: string }
  | { name: 'transfer'; tripId: string }
  | { name: 'flight'; tripId: string }
  | { name: 'rental'; tripId: string }
  | { name: 'day'; tripId: string; dayId: string }
  /** Assign Google Maps shared-list places onto days / pending / discard. */
  | {
      name: 'importPlaces';
      tripId: string;
      places: PlaceRef[];
      listName?: string | null;
    }
  | { name: 'returnFlight'; tripId: string }
  | { name: 'transferFromAirport'; tripId: string }
  | { name: 'settings' }
  /** Edit the shared checklist template (settings). */
  | { name: 'preTripChecklist' }
  /** Personal private vault — excluded from trip share/backup. */
  | { name: 'privateDocuments' }
  /** Edit this trip's checklist content (not check-off). */
  | { name: 'tripChecklistEdit'; tripId: string }
  /** Edit this trip's shopping list. */
  | { name: 'shoppingList'; tripId: string }
  /** Resolve local vs cloud share diffs. */
  | { name: 'tripMergeResolve'; tripId: string };
