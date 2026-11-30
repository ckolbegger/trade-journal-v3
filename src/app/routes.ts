// The navigation map: every destination and the installed capabilities it requires. A route is
// offered only when all its capabilities are installed (AC-CAP-001).
export interface RouteDefinition {
  readonly id: string;
  readonly path: string;
  readonly label: string;
  readonly requires: readonly string[];
  // The variants of required operations this destination presents, such as the lifecycles a list
  // or Detail shows. Every one must be installed, like the operations themselves.
  readonly variants?: Readonly<Record<string, readonly string[]>>;
  // Shown in primary navigation (as opposed to reached from another screen).
  readonly navigation: boolean;
  // Listed in the wide sidebar only: the narrow bottom bar keeps its five links (D8 P106).
  readonly wideNavigationOnly?: boolean;
  // Offered while Recovery Only (reads only).
  readonly readOnly: boolean;
}

export const ROUTES = [
  {
    id: 'trades',
    path: '/',
    label: 'Trades',
    // The Open (default), Planned (D2 A32) and Closed (D6 A95) tabs.
    // D11 B: the Get latest prices button recovers Provisional Prices and reads the provider configuration.
    requires: ['TradeViewsAndReporting.browseTrades', 'MarketData.recover', 'MarketData.query', 'MarketData.getProviderConfiguration'],
    variants: {
      'TradeViewsAndReporting.browseTrades': ['Open', 'Planned', 'Closed', 'CurrentEvaluation', 'Option', 'AttentionOrder', 'Meter'],
      'MarketData.recover': ['Provisional'],
      'MarketData.query': ['Current', 'Provisional'],
    },
    navigation: true,
    readOnly: true,
  },
  {
    // The Daily Trade Review opens the latest completed session (D4 A60, P15). Mark entry and the
    // Action form are presented inside it, and its Marks family needs the Market Data operations.
    id: 'review',
    path: '/review',
    label: 'Review',
    requires: [
      'DailyReview.open',
      'DailyReview.getTrade',
      'DailyReview.save',
      'MarketData.save',
      'MarketData.query',
      'MarketData.recover',
    ],
    variants: {
      // D5 P17: each Trade's card lists its owed reflections and resolves them (no Debt family).
      // D6 P20, A89, A90: the group of Trades outside the walk with a reflection owed, and its cards.
      'DailyReview.open': ['LatestCompleted', 'OwedReflections', 'Meter', 'GapTrades', 'OwedReflectionGroup', 'SettlementFamily', 'DaySummary', 'PlanOrder', 'LastAction', 'SettlementToRecord'],
      'DailyReview.getTrade': ['OwedReflections', 'PlanBaseline', 'RewardRiskNow', 'ReflectionsOwed', 'ExpirationPayoff', 'SettlementDue', 'Replay', 'Odds', 'LastDecisions', 'PlanCall', 'PlanExit', 'ExpirationStanding', 'SessionActions', 'KeyMoments'],
      'DailyReview.save': ['SaveTradeAction', 'ResolveReviewDebt', 'SaveReviewMarks', 'SaveReviewMarksPage', 'MarksFirst', 'PlanRule', 'SettleLater'],
      'MarketData.save': ['RecordInitialManualMark', 'CorrectMark', 'AssertUnavailable', 'WithdrawAcknowledgment', 'Stock', 'Option', 'OverrideManualValuation'],
      'MarketData.query': ['ResolveFrames', 'ResolveSession', 'Current', 'Review', 'Historical', 'PreviousClose', 'Option', 'Provisional'],
      // D11 A: the Review opens with the provider's closing Marks fetched.
      'MarketData.recover': ['Provider', 'Provisional'],
    },
    navigation: true,
    readOnly: true,
  },
  {
    id: 'trade-detail',
    path: '/trades/:tradeId',
    label: 'Trade',
    // D5 P17: Debt status, and answering or declining an owed reflection here (Source Trade Detail).
    // D08P A210, A212: the cockpit's history is the Trade's replay by session, over Market Data's series read.
    requires: ['TradeViewsAndReporting.getTradeDetail', 'TradeViewsAndReporting.replayTrade', 'MarketData.query', 'Journal.query', 'Journal.save', 'MarketData.recover', 'MarketData.getProviderConfiguration'],
    variants: {
      'TradeViewsAndReporting.getTradeDetail': ['Planned', 'Open', 'Closed', 'CurrentEvaluation', 'Debt', 'ExpirationPayoff', 'SettlementDue', 'PlanExit'],
      'TradeViewsAndReporting.replayTrade': ['ConditionStatus', 'Markers', 'PlanComparison', 'Odds', 'SessionActions', 'KeyMoments'],
      'MarketData.query': ['ReadSeries', 'Current', 'Provisional'],
      'MarketData.recover': ['Provisional'],
      'Journal.query': ['TradeNarrative', 'OutstandingDebt'],
      'Journal.save': ['ResolveDebt', 'Answer', 'Decline', 'TradeDetailSource'],
    },
    navigation: false,
    readOnly: true,
  },
  {
    // "Record entry" on Planned and Open Trade Detail: one Position Change with its Position Change
    // Reflection, completed or declined (D2 A33). D6 A93: the same destination records an exit (a Sell),
    // choosing a Close Reason and a Close Review when the entered quantities close the Trade.
    id: 'record-entry',
    path: '/trades/:tradeId/record-entry',
    label: 'Record entry',
    requires: [
      'TradeWorkflows.recordPositionChange',
      'TradeViewsAndReporting.getTradeDetail',
      'Journal.getDefinitions',
      'ReferenceCatalog.query',
      'ReferenceCatalog.resolve',
    ],
    variants: {
      'TradeWorkflows.recordPositionChange': [
        'Opening',
        'Increase',
        'Stock',
        'SingleTrade',
        'Complete',
        'Decline',
        'Defer',
        'Reduce',
        'Close',
        'Sell',
        'CloseReason',
        'CloseReviewDefer',
        'Option',
        'SellToOpen',
        'BuyToClose',
        'Expiration',
        'PlanExitMeasure',
      ],
    },
    navigation: false,
    readOnly: false,
  },
  {
    // "Record expiration" on Trade Detail's Settlement Due panel and in the Review (D7 A113, conflict K14): the
    // Expiration form is its own page; `?from=review` makes its receipt offer the way back to the Review.
    id: 'record-expiration',
    path: '/trades/:tradeId/record-expiration',
    label: 'Record expiration',
    requires: ['TradeWorkflows.recordPositionChange', 'TradeViewsAndReporting.getTradeDetail', 'Journal.getDefinitions'],
    variants: { 'TradeWorkflows.recordPositionChange': ['Expiration'], 'TradeViewsAndReporting.getTradeDetail': ['SettlementDue'] },
    navigation: false,
    readOnly: false,
  },
  {
    id: 'new-plan',
    path: '/plans/new',
    label: 'New Plan',
    requires: [
      'TradeWorkflows.confirmPlan',
      'ReferenceCatalog.query',
      'ReferenceCatalog.resolve',
      'Journal.getDefinitions',
    ],
    variants: { 'TradeWorkflows.confirmPlan': ['LongStock', 'LongCall', 'LongPut', 'CashSecuredPut', 'StructureValueCondition'] },
    navigation: true,
    readOnly: false,
  },
  {
    id: 'accounts',
    path: '/accounts',
    label: 'Accounts',
    requires: ['ReferenceCatalog.query', 'ReferenceCatalog.save'],
    navigation: true,
    readOnly: true,
  },
  {
    // The Backup page: download and verify a backup, and Restore (D8 A141, A142). On narrow screens
    // About links to it (P106). Offered while Recovery Only, which can still back up (A144).
    id: 'backup',
    path: '/backup',
    label: 'Backup',
    requires: ['Workspace.exportBackup', 'Workspace.confirmBackup', 'Workspace.prepareRestore', 'Workspace.applyPreparedRestore'],
    navigation: true,
    wideNavigationOnly: true,
    readOnly: true,
  },
  {
    // The Price data page: the pricing provider's key is entered here (D11 U10, A342). Placed as Backup is: in the
    // wide sidebar, and linked from About on narrow screens (D8 P106). Offered while Recovery Only, which can read it.
    id: 'price-data',
    path: '/price-data',
    label: 'Price data',
    requires: ['MarketData.configureProvider', 'MarketData.getProviderConfiguration'],
    navigation: true,
    wideNavigationOnly: true,
    readOnly: true,
  },
  {
    id: 'about',
    path: '/about',
    label: 'About',
    requires: ['Workspace.getStatus', 'Workspace.requestDurability'],
    navigation: true,
    readOnly: true,
  },
  {
    // First run: time zone, then Institution and Account onboarding.
    id: 'start',
    path: '/start',
    label: 'Get started',
    requires: ['Workspace.initialize', 'Workspace.getStatus', 'ReferenceCatalog.save'],
    navigation: false,
    readOnly: false,
  },
] as const satisfies readonly RouteDefinition[];

// Whether a destination is offered: all its operations, and every variant it presents, are installed.
export function isRouteInstalled(route: RouteDefinition, operations: Readonly<Record<string, readonly string[]>>): boolean {
  return (
    route.requires.every((op) => op in operations) &&
    Object.entries(route.variants ?? {}).every(([op, variants]) => variants.every((v) => operations[op]?.includes(v)))
  );
}
