export type Locale = 'zh-Hant';

export type TranslationParams = Record<string, string | number>;

export type TranslationDictionary = {
  app: {
    title: string;
    wideLayoutSelectRoute: string;
    wideLayoutMapHint: string;
  };
  common: {
    all: string;
    close: string;
    number: string;
    back: string;
    location: string;
  };
  screen: {
    map: string;
    list: string;
    settings: string;
  };
  map: {
    noGeometry: string;
    osmAttribution: string;
    truncatedRoutes: string;
    selectRouteHint: string;
  };
  filter: {
    region: string;
    prefecture: string;
    progress: string;
    searchPlaceholder: string;
    hasKokudoSticker: string;
    noKokudoSticker: string;
  };
  route: {
    progress: string;
    kokudoSticker: string;
    otherRoadSign: string;
    hokkaidoKokudoSticker: string;
    hokkaidoKokudoStickerHint: string;
    start: string;
    end: string;
    viaPrefectures: string;
    viaMunicipalities: string;
    endpointsUnknown: string;
    prefecturesUnknown: string;
    municipalitiesUnknown: string;
    collectibleUpload: string;
    collectibleStorageHint: string;
    collectibleEmpty: string;
    collectibleDeleteHint: string;
    collectibleLoadFailed: string;
    collectibleUploadFailed: string;
    collectibleCameraPermissionDenied: string;
    collectibleMediaPermissionDenied: string;
    collectibleOpenPdf: string;
    collectibleViewerCounter: string;
    collectibleViewerSwipeHint: string;
    collectibleViewerDismissHint: string;
  };
  settings: {
    title: string;
    about: string;
    aboutBody: string;
    feedback: string;
    version: string;
    versionValue: string;
    collectibleBackup: string;
    collectibleBackupHint: string;
    collectibleExport: string;
    collectibleImport: string;
    collectibleExporting: string;
    collectibleImporting: string;
    collectibleExportSuccess: string;
    collectibleImportSuccess: string;
    collectibleBackupNothingToExport: string;
    collectibleBackupExportFailed: string;
    collectibleBackupImportFailed: string;
    collectibleBackupImportNothingNew: string;
    collectibleBackupInvalidArchive: string;
    collectibleBackupShareUnavailable: string;
    collectibleBackupReadFailed: string;
    collectibleProcessingImportHint: string;
    collectibleProcessingExportHint: string;
    collectibleSelectingArchive: string;
    collectibleSelectingArchiveHint: string;
    collectibleImportModeTitle: string;
    collectibleImportModeHint: string;
    collectibleImportModeReplace: string;
    collectibleImportModeReplaceHint: string;
    collectibleImportModeMergeNewer: string;
    collectibleImportModeMergeNewerHint: string;
    collectibleImportModeConfirm: string;
    collectibleImportModeCancel: string;
  };
  uploadSource: {
    scan: string;
    file: string;
    gallery: string;
    camera: string;
    chooseSource: string;
  };
  ocr: {
    scanSticker: string;
    assignTitle: string;
    assignHint: string;
    assignHintHokkaido: string;
    assignHintOther: string;
    unsupported: string;
    routeNumber: string;
    stickerKind: string;
    hokkaidoKindUnavailable: string;
    routeNotFound: string;
    enterRouteNumber: string;
    saveSticker: string;
    recognizing: string;
    failed: string;
  };
  region: Record<string, string>;
  prefecture: Record<string, string>;
};
