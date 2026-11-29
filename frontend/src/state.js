export const state = {
  // Link in the input and its preview.
  preview: null,
  previewTimer: null,
  previewRequestId: 0,
  mode: "audio",
  quality: "best",
  transcript: null,
  transcriptLoading: false,

  // Download shown in the main card (null = the card shows format options).
  currentJobId: null,
  currentJob: null,
  liveAbort: null,
  liveJobId: null,

  // The user's most recent jobs (feeds "Also downloading" on the home view).
  jobs: [],
  refreshTimer: null,

  // History page: one page of jobs at a time.
  history: { page: 1, pageSize: 15, items: [], total: 0, pages: 1, selectedId: null, loaded: false },
  historyTimer: null,

  limits: null,
};

export const FALLBACK_VIDEO_QUALITIES = [
  { quality: "best", height: null },
  { quality: "1080p", height: 1080 },
  { quality: "720p", height: 720 },
  { quality: "480p", height: 480 },
];
