const $ = (id) => document.getElementById(id);

export const els = {
  userApp: $("user-app"),
  adminRoot: $("admin-root"),

  // Auth
  loginView: $("login-view"),
  appView: $("app-view"),
  loginForm: $("login-form"),
  username: $("username"),
  password: $("password"),
  btnLogin: $("btn-login"),
  authMessage: $("auth-message"),
  btnRequestAccess: $("btn-request-access"),

  // Header
  btnHistory: $("btn-history"),
  historyDot: $("history-dot"),
  userAvatar: $("user-avatar"),
  userName: $("user-name"),
  btnUserMenu: $("btn-user-menu"),
  userMenu: $("user-menu"),
  btnUsage: $("btn-usage"),
  adminLink: $("admin-link"),
  btnLogout: $("btn-logout"),
  limitHint: $("limit-hint"),

  // Link
  urlForm: $("url-form"),
  jobUrl: $("job-url"),
  btnClearUrl: $("btn-clear-url"),
  btnPaste: $("btn-paste"),
  previewMessage: $("preview-message"),
  previewLoading: $("preview-loading"),

  // Media card
  mediaCard: $("media-card"),
  mediaThumb: $("media-thumb"),
  mediaTitle: $("media-title"),
  mediaMeta: $("media-meta"),
  paneOptions: $("pane-options"),
  modeAudio: $("mode-audio"),
  modeVideo: $("mode-video"),
  qualityWrap: $("quality-wrap"),
  qualitySelect: $("quality-select"),
  btnCreate: $("btn-create"),
  optionsNote: $("options-note"),
  paneProgress: $("pane-progress"),
  jobStage: $("job-stage"),
  jobPercent: $("job-percent"),
  jobBar: $("job-bar"),
  jobStats: $("job-stats"),
  btnCancel: $("btn-cancel"),
  paneResult: $("pane-result"),
  jobResultIcon: $("job-result-icon"),
  jobResultTitle: $("job-result-title"),
  jobResultText: $("job-result-text"),
  btnSave: $("btn-save"),
  btnRetry: $("btn-retry"),
  btnAnother: $("btn-another"),
  cardMessage: $("card-message"),
  transcriptRow: $("transcript-row"),
  btnTranscript: $("btn-transcript"),
  transcriptLabel: $("transcript-label"),

  // Other downloads from this session
  tray: $("tray"),
  trayList: $("tray-list"),

  // Views
  appHeader: $("app-header"),
  homeView: $("home-view"),
  historyView: $("history-view"),
  historyBody: $("history-body"),
  historyMessage: $("history-message"),

  // Usage modal
  usageModal: $("usage-modal"),
  usageBody: $("usage-body"),
  btnUsageClose: $("btn-usage-close"),

  copyToast: $("copy-toast"),
};
