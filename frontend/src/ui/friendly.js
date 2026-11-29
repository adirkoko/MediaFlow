// Turns server and network errors into messages a regular user understands.

const BY_CODE = {
  RATE_LIMITED: "You're going a little fast. Wait a minute and try again.",
  QUEUE_FULL: "Lots of people are downloading right now. Try again in a few minutes.",
  NO_TRANSCRIPT: "This video doesn't have a transcript.",
  LOGIN_BLOCKED: "Too many wrong attempts. Wait about 15 minutes, then try again.",
  ACTIVE_JOBS_LIMIT_EXCEEDED: "You already have the maximum number of downloads running. Wait for one to finish.",
  DAY_JOBS_QUOTA_EXCEEDED: "You've reached today's download limit. It resets tomorrow.",
  WEEK_JOBS_QUOTA_EXCEEDED: "You've reached this week's download limit.",
  MONTH_JOBS_QUOTA_EXCEEDED: "You've reached this month's download limit.",
  DAY_CREDITS_QUOTA_EXCEEDED: "You've used today's download allowance. Try a lower quality or come back tomorrow.",
  WEEK_CREDITS_QUOTA_EXCEEDED: "You've used this week's download allowance.",
  MONTH_CREDITS_QUOTA_EXCEEDED: "You've used this month's download allowance.",
  VIDEO_QUALITY_LIMIT_EXCEEDED: "That quality isn't included in your plan. Pick a lower one.",
  VIDEO_DURATION_LIMIT_EXCEEDED: "This video is longer than your plan allows.",
  PLAYLIST_ITEMS_PER_JOB_EXCEEDED: "This playlist has more videos than your plan allows in one download.",
  PLAYLIST_ITEMS_PER_DAY_EXCEEDED: "You've reached today's playlist limit. It resets tomorrow.",
};

const BY_TEXT = [
  [/unsupported url|only youtube/i, "That doesn't look like a YouTube link. Copy the link from YouTube and paste it here."],
  [/invalid username or password/i, "That username and password don't match. Check them and try again."],
  [/private video/i, "This video is private, so it can't be downloaded."],
  [/video unavailable|not available|has been removed/i, "This video isn't available. It may have been removed."],
  [/sign in to confirm|age/i, "YouTube requires a signed-in account for this video."],
  [/failed to fetch|networkerror|load failed/i, "Can't reach the server. Check your internet connection and try again."],
  [/^the server had a problem/i, "Something went wrong on our side. Try again in a moment."],
];

export function friendlyMessage(err, fallback = "Something went wrong. Please try again.") {
  if (!err) return fallback;
  if (err.code && BY_CODE[err.code]) return BY_CODE[err.code];
  const text = String(err.message || "");
  for (const [pattern, message] of BY_TEXT) {
    if (pattern.test(text)) return message;
  }
  if (err.status === 429) return "You've hit a limit for now. Try again a bit later.";
  if (err.status >= 500) return "Something went wrong on our side. Try again in a moment.";
  // Backend validation messages are short and readable; anything technical-looking gets the fallback.
  if (text && text.length < 140 && !/error|exception|traceback|\[|\{/i.test(text)) return text;
  return fallback;
}
