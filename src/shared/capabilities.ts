export interface InstalledCapabilityManifest {
  readonly manifestVersion: 11;
  readonly releaseDeliverable: 'D11';
  readonly schemaVersion: 10;
  readonly operations: readonly string[];
  readonly reportFamilies: readonly string[];
  readonly providerAdapters: readonly string[];
  readonly backupSchemaRange: null;
}

export const INSTALLED_CAPABILITY_MANIFEST: InstalledCapabilityManifest = Object.freeze({
  manifestVersion: 11,
  releaseDeliverable: 'D11',
  schemaVersion: 10,
  operations: Object.freeze([
    'Workspace.initialize',
    'Workspace.getStatus',
    'Workspace.saveSettings',
    'Workspace.requestDurability',
    'ReferenceCatalog.save',
    'ReferenceCatalog.query',
    'ReferenceCatalog.seedDefaults',
    'TradeAnalysis.assessPlan',
    'TradeAnalysis.derive',
    'TradeAnalysis.evaluate',
    'TradeAnalysis.replay',
    'TradeWorkflows.confirmPlan',
    'TradeWorkflows.recordPositionChange',
    'TradeRecord.getRecord',
    'TradeRecord.queryRecords',
    'Journal.getDefinitions',
    'Journal.query',
    'Journal.seedDefaults',
    'MarketData.save',
    'MarketData.resolveFrames',
    'MarketData.readSeries',
    'MarketData.inspectObservations',
    'MarketData.getProviderConfiguration',
    'MarketData.configureProvider',
    'MarketData.recover',
    'DailyReview.open',
    'DailyReview.save',
    'TradeViewsAndReporting.browseTrades',
    'TradeViewsAndReporting.getTradeDetail',
    'TradeViewsAndReporting.replayTrade',
  ]),
  reportFamilies: Object.freeze([]),
  providerAdapters: Object.freeze(['marketdata_app']),
  backupSchemaRange: null,
});
