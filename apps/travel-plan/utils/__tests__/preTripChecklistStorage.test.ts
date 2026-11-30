import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  PRE_TRIP_CHECKLIST_SECTION_IDS,
  PRE_TRIP_CHECKLIST_STORAGE_KEY,
  addChecklistItem,
  annotateChecklistMedicineForTripDays,
  asTemplateChecklist,
  clonePreTripChecklist,
  clonePreTripChecklistForTrip,
  createDefaultPreTripChecklist,
  findVisaChecklistTarget,
  loadPreTripChecklist,
  medicineChecklistLabelForTripDays,
  normalizePreTripChecklist,
  removeChecklistItem,
  savePreTripChecklist,
  toggleChecklistItemDone,
  updateChecklistItemLabel,
} from '../preTripChecklistStorage';

describe('preTripChecklistStorage', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('creates four sections with passport and visa as required items', () => {
    const checklist = createDefaultPreTripChecklist();
    expect(checklist.sections.map((section) => section.id)).toEqual([
      ...PRE_TRIP_CHECKLIST_SECTION_IDS,
    ]);
    expect(checklist.sections[0]?.title).toBe('證件與財務');
    expect(checklist.sections[0]?.items[0]).toMatchObject({
      key: 'passport',
      label: '護照',
      done: false,
    });
    expect(checklist.sections[0]?.items[1]).toMatchObject({
      key: 'visa',
      label: '簽證或入境資料',
      done: false,
    });
    expect(checklist.sections[0]?.items.map((item) => item.label)).toEqual(
      expect.arrayContaining([
        '信用卡／金融卡 - 確認打開國際交易功能',
        '現金（當地貨幣）- 已備妥或提領',
        '國際駕照／譯本（若開車）- 已備妥',
      ]),
    );
    expect(checklist.sections[3]?.items.map((item) => item.label)).toEqual(
      expect.arrayContaining([
        '護照 - 已攜帶',
        '信用卡／金融卡 - 已攜帶',
        '現金（當地貨幣）- 已攜帶',
        '汽車駕照（若開車）- 已攜帶',
        '國際駕照／譯本（若開車）- 已攜帶',
      ]),
    );
    for (const section of checklist.sections) {
      expect(section.items.length).toBeGreaterThanOrEqual(4);
      expect(section.items.every((item) => item.label.length > 0 && item.done === false)).toBe(
        true,
      );
    }
  });

  it('migrates old document labels and appends final-carry checks', () => {
    const normalized = normalizePreTripChecklist({
      sections: [
        {
          id: 'documentsFinance',
          items: [
            { id: 'p', key: 'passport', label: '護照', done: false },
            { id: 'v', key: 'visa', label: '簽證或入境資料', done: false },
            { id: 'c', label: '信用卡／金融卡', done: false },
            { id: 'cash', label: '現金（當地貨幣）', done: false },
            { id: 'lic', label: '國際駕照／譯本（若開車）', done: false },
          ],
        },
        {
          id: 'finalChecks',
          items: [{ id: 'f1', label: '確認航班時間無延誤', done: false }],
        },
      ],
    });
    expect(
      normalized.sections[0]?.items.find((item) => item.id === 'c')?.label,
    ).toBe('信用卡／金融卡 - 確認打開國際交易功能');
    expect(
      normalized.sections[0]?.items.find((item) => item.id === 'cash')?.label,
    ).toBe('現金（當地貨幣）- 已備妥或提領');
    expect(
      normalized.sections[0]?.items.find((item) => item.id === 'lic')?.label,
    ).toBe('國際駕照／譯本（若開車）- 已備妥');
    expect(normalized.sections[3]?.items.map((item) => item.label)).toEqual(
      expect.arrayContaining([
        '確認航班時間無延誤',
        '護照 - 已攜帶',
        '信用卡／金融卡 - 已攜帶',
        '現金（當地貨幣）- 已攜帶',
        '汽車駕照（若開車）- 已攜帶',
        '國際駕照／譯本（若開車）- 已攜帶',
      ]),
    );
  });

  it('normalizes incomplete payloads and reinserts required passport/visa', () => {
    const normalized = normalizePreTripChecklist({
      sections: [{ id: 'documentsFinance', items: [{ id: 'a', label: '護照', done: true }] }],
    });
    expect(normalized.sections).toHaveLength(4);
    expect(normalized.sections[0]?.items[0]).toMatchObject({
      id: 'a',
      key: 'passport',
      label: '護照',
      done: true,
    });
    expect(normalized.sections[0]?.items.some((item) => item.key === 'visa')).toBe(true);
    expect(normalized.sections[1]?.items.length).toBeGreaterThan(0);
  });

  it('does not rename required passport via updateChecklistItemLabel', async () => {
    const checklist = createDefaultPreTripChecklist();
    const passportId = checklist.sections[0]!.items[0]!.id;
    const cash = checklist.sections[0]!.items.find((item) => item.key == null)!;
    const updated = updateChecklistItemLabel(checklist, 'documentsFinance', passportId, '護照正本');
    expect(updated.sections[0]?.items[0]?.label).toBe('護照');
    const renamedCash = updateChecklistItemLabel(
      checklist,
      'documentsFinance',
      cash.id,
      '旅行支票',
    );
    await savePreTripChecklist(renamedCash);
    const loaded = await loadPreTripChecklist();
    expect(loaded.sections[0]?.items.some((item) => item.label === '旅行支票')).toBe(true);
    const raw = await AsyncStorage.getItem(PRE_TRIP_CHECKLIST_STORAGE_KEY);
    expect(raw).toContain('旅行支票');
  });

  it('loads defaults when storage is empty', async () => {
    const loaded = await loadPreTripChecklist();
    expect(loaded.sections).toHaveLength(4);
    expect(loaded.sections[0]?.items[0]?.label).toContain('護照');
  });

  it('adds, toggles, and removes custom items but keeps required ones', () => {
    let checklist = createDefaultPreTripChecklist();
    const passportId = checklist.sections[0]!.items[0]!.id;
    const visaId = checklist.sections[0]!.items[1]!.id;

    checklist = removeChecklistItem(checklist, 'documentsFinance', passportId);
    checklist = removeChecklistItem(checklist, 'documentsFinance', visaId);
    expect(checklist.sections[0]?.items.some((item) => item.key === 'passport')).toBe(true);
    expect(checklist.sections[0]?.items.some((item) => item.key === 'visa')).toBe(true);

    checklist = addChecklistItem(checklist, 'luggageGear', '腳架');
    const added = checklist.sections
      .find((section) => section.id === 'luggageGear')
      ?.items.at(-1);
    expect(added?.label).toBe('腳架');
    expect(added?.done).toBe(false);

    checklist = toggleChecklistItemDone(checklist, 'luggageGear', added!.id);
    expect(
      checklist.sections.find((section) => section.id === 'luggageGear')?.items.at(-1)?.done,
    ).toBe(true);

    checklist = removeChecklistItem(checklist, 'luggageGear', added!.id);
    expect(
      checklist.sections
        .find((section) => section.id === 'luggageGear')
        ?.items.some((item) => item.id === added!.id),
    ).toBe(false);
  });

  it('clones a template into a fresh unchecked trip checklist preserving keys', () => {
    let template = createDefaultPreTripChecklist();
    const firstId = template.sections[0]!.items[0]!.id;
    template = toggleChecklistItemDone(template, 'documentsFinance', firstId);
    const cloned = clonePreTripChecklist(template);
    expect(cloned.sections[0]?.items[0]?.label).toBe(template.sections[0]?.items[0]?.label);
    expect(cloned.sections[0]?.items[0]?.key).toBe('passport');
    expect(cloned.sections[0]?.items[1]?.key).toBe('visa');
    expect(cloned.sections[0]?.items[0]?.id).not.toBe(firstId);
    expect(cloned.sections[0]?.items[0]?.done).toBe(false);
    expect(asTemplateChecklist(template).sections[0]?.items[0]?.done).toBe(false);
  });

  it('keeps plain 個人藥品 on template and annotates spare days on trip clone', () => {
    const template = createDefaultPreTripChecklist();
    const luggage = template.sections.find((section) => section.id === 'luggageGear');
    expect(luggage?.items.some((item) => item.label === '個人藥品')).toBe(true);

    const forTrip = clonePreTripChecklistForTrip(template, 7);
    expect(
      forTrip.sections
        .find((section) => section.id === 'luggageGear')
        ?.items.some((item) => item.label === medicineChecklistLabelForTripDays(7)),
    ).toBe(true);
    expect(medicineChecklistLabelForTripDays(7)).toBe('個人藥品（7＋2~5 天備分）');

    const refreshed = annotateChecklistMedicineForTripDays(forTrip, 10);
    expect(
      refreshed.sections
        .find((section) => section.id === 'luggageGear')
        ?.items.some((item) => item.label === '個人藥品（10＋2~5 天備分）'),
    ).toBe(true);
  });

  it('finds the visa checklist target for share / attach flows', () => {
    const checklist = createDefaultPreTripChecklist();
    const target = findVisaChecklistTarget(checklist);
    expect(target).toEqual({
      sectionId: 'documentsFinance',
      itemId: checklist.sections[0]?.items[1]?.id,
    });
  });
});
