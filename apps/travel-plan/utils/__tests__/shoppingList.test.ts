import type { PlaceRef } from '../../types/place';
import {
  createDayStop,
  createTimeBlockStop,
  createTrip,
  createTripDay,
} from '../tripFactory';
import {
  createShoppingListItem,
  filterTripShoppingPlaceOptions,
  formatEstimatedAmount,
  formatShoppingItemInline,
  parseEstimatedAmountInput,
  removeShoppingListItem,
  setShoppingListItemActualAmount,
  shoppingItemsForPlace,
  sumShoppingListActual,
  sumShoppingListEstimated,
  toggleShoppingListItemDone,
  tripPlacesForShoppingQuickFill,
  upsertShoppingListItem,
} from '../shoppingList';
import { parseTrip } from '../tripStorage';

const place = (label: string, lat: number, lng: number): PlaceRef => ({
  placeId: `p:${label}`,
  label,
  latitude: lat,
  longitude: lng,
});

describe('shoppingList', () => {
  it('parses amount input and formats display', () => {
    expect(parseEstimatedAmountInput('')).toBeNull();
    expect(parseEstimatedAmountInput('1,200')).toBe(1200);
    expect(parseEstimatedAmountInput('99.5')).toBe(99.5);
    expect(parseEstimatedAmountInput('-1')).toBeNull();
    expect(formatEstimatedAmount(1200)).toBe('1200');
    expect(formatEstimatedAmount(99.5)).toBe('99.5');
  });

  it('upserts, removes, toggles done, and sums amounts', () => {
    const a = createShoppingListItem({
      name: '伴手禮',
      estimatedAmount: 1000,
      notes: '',
      place: null,
    });
    const b = createShoppingListItem({
      name: '藥妝',
      estimatedAmount: 500,
      notes: '防曬',
      place: place('藥妝店', 35, 139),
    });
    let list = upsertShoppingListItem([], a);
    list = upsertShoppingListItem(list, b);
    expect(list).toHaveLength(2);
    expect(sumShoppingListEstimated(list)).toBe(1500);
    expect(sumShoppingListActual(list)).toBeNull();

    list = setShoppingListItemActualAmount(list, b.id, 480);
    expect(sumShoppingListActual(list)).toBe(480);

    list = toggleShoppingListItemDone(list, a.id);
    expect(list.find((item) => item.id === a.id)?.done).toBe(true);
    expect(formatShoppingItemInline(list.find((item) => item.id === a.id)!)).toContain(
      '已完成',
    );

    list = upsertShoppingListItem(list, { ...a, estimatedAmount: 800, done: true });
    expect(sumShoppingListEstimated(list)).toBe(1300);
    expect(removeShoppingListItem(list, b.id)).toHaveLength(1);
  });

  it('matches shopping items to trip places', () => {
    const store = place('藥妝店', 35, 139);
    const other = place('景點', 35.1, 139.1);
    const item = createShoppingListItem({
      name: '防曬',
      estimatedAmount: 500,
      notes: '',
      place: store,
    });
    expect(shoppingItemsForPlace([item], store).map((entry) => entry.name)).toEqual([
      '防曬',
    ]);
    expect(shoppingItemsForPlace([item], other)).toEqual([]);
    expect(shoppingItemsForPlace([item], null)).toEqual([]);
  });

  it('collects trip places and time-block areas for shopping pick', () => {
    const lodging = place('飯店', 43, 141);
    const stop = place('景點', 43.1, 141.1);
    const trip = createTrip('測試');
    trip.days = [
      createTripDay('2026-11-23', {
        lodgingPlace: lodging,
        stops: [
          createDayStop(stop),
          createDayStop(stop),
          createTimeBlockStop({
            id: 'block-1',
            title: '購物',
            areaLabel: '狸小路周邊',
          }),
        ],
      }),
    ];
    const fills = tripPlacesForShoppingQuickFill(trip);
    expect(fills.map((f) => f.place.label)).toEqual([
      '飯店',
      '景點',
      '購物（狸小路周邊）',
    ]);
    expect(fills[0]?.label).toContain('住宿');
    expect(fills[2]?.label).toContain('時段');
    expect(fills[2]?.place.placeId).toBe('time-block:block-1');
  });

  it('filters trip shopping place options by query', () => {
    const options = [
      { label: 'Day 1：景點A', place: place('景點A', 1, 1) },
      { label: 'Day 1 時段 · 購物（狸小路）', place: place('購物（狸小路）', 0, 0) },
    ];
    expect(filterTripShoppingPlaceOptions(options, '狸').map((o) => o.label)).toEqual([
      'Day 1 時段 · 購物（狸小路）',
    ]);
    expect(filterTripShoppingPlaceOptions(options, '').length).toBe(2);
  });

  it('parses shoppingList from storage including done and actualAmount', () => {
    const withList = parseTrip({
      id: 't1',
      title: '有清單',
      shoppingList: [
        {
          id: 'shop-1',
          name: '零食',
          estimatedAmount: '350',
          actualAmount: 320,
          done: true,
          notes: '機場',
          place: place('便利商店', 1, 2),
        },
        { name: '', estimatedAmount: 10 },
      ],
    });
    expect(withList?.shoppingList).toHaveLength(1);
    expect(withList?.shoppingList[0]).toMatchObject({
      name: '零食',
      estimatedAmount: 350,
      actualAmount: 320,
      done: true,
      notes: '機場',
    });

    const legacy = parseTrip({ id: 't2', title: '舊行程' });
    expect(legacy?.shoppingList).toEqual([]);
  });
});
