from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any
from uuid import uuid4

import yt_dlp

from app.core.config import settings
from app.services.cookies import prepare_job_cookies
from app.services.download_validation import validate_youtube_url
from app.services.youtube_processor import YouTubeProcessor

# Used to pick a human track when the video's own language is unknown.
PREFERRED_LANGUAGES = ("he", "en")
IGNORED_TRACKS = {"live_chat"}
MAX_CAPTION_BYTES = 5 * 1024 * 1024


class TranscriptUnavailable(Exception):
    """The video exists but has no usable transcript."""


@dataclass(frozen=True)
class Transcript:
    title: str
    language: str
    is_auto_generated: bool
    text: str


@dataclass(frozen=True)
class CaptionTrack:
    language: str
    is_auto_generated: bool
    url: str


class TranscriptFetcher:
    def __init__(self) -> None:
        self._processor = YouTubeProcessor()

    def fetch(self, url: str) -> Transcript:
        clean_url = validate_youtube_url(url)
        cookies_handle = prepare_job_cookies(settings.cookies_file, f"transcript_{uuid4().hex}")
        try:
            opts = {
                "quiet": True,
                "no_warnings": True,
                "noplaylist": True,
                "skip_download": True,
                **self._processor._youtube_runtime_opts(),
            }
            if cookies_handle:
                opts["cookiefile"] = str(cookies_handle.path)

            with yt_dlp.YoutubeDL(opts) as ydl:
                info = ydl.extract_info(clean_url, download=False)
                if not isinstance(info, dict):
                    raise ValueError("Could not read video info")
                if info.get("_type") == "playlist" or info.get("entries"):
                    raise ValueError("Transcripts are available for single videos only")

                track = select_caption_track(info)
                if track is None:
                    raise TranscriptUnavailable("This video has no transcript")

                raw = ydl.urlopen(track.url).read(MAX_CAPTION_BYTES)
        finally:
            if cookies_handle:
                cookies_handle.cleanup()

        text = json3_to_text(json.loads(raw.decode("utf-8")))
        if not text:
            raise TranscriptUnavailable("This video has no transcript")

        return Transcript(
            title=info.get("title") or "Untitled",
            language=track.language,
            is_auto_generated=track.is_auto_generated,
            text=text,
        )


def select_caption_track(info: dict[str, Any]) -> CaptionTrack | None:
    """Pick the best caption track.

    Order: human captions in the video's language, then auto captions in the
    video's original language, then any human captions. Auto captions in other
    languages are machine translations and are never used.
    """
    manual = _json3_tracks(info.get("subtitles"))
    auto = _json3_tracks(info.get("automatic_captions"))
    language = (info.get("language") or "").lower()

    if language:
        url = _match_language(manual, language)
        if url:
            return CaptionTrack(_base_language(url[0]), False, url[1])

    for key, track_url in auto.items():
        if key.endswith("-orig"):
            return CaptionTrack(key.removesuffix("-orig"), True, track_url)
    if language:
        url = _match_language(auto, language)
        if url:
            return CaptionTrack(_base_language(url[0]), True, url[1])

    if manual:
        for preferred in PREFERRED_LANGUAGES:
            url = _match_language(manual, preferred)
            if url:
                return CaptionTrack(_base_language(url[0]), False, url[1])
        key, track_url = next(iter(manual.items()))
        return CaptionTrack(_base_language(key), False, track_url)

    return None


def json3_to_text(data: dict[str, Any]) -> str:
    """Flatten YouTube json3 captions into readable plain text."""
    parts: list[str] = []
    for event in data.get("events") or []:
        segs = event.get("segs")
        if not segs or event.get("aAppend"):
            continue
        chunk = "".join(str(seg.get("utf8") or "") for seg in segs)
        chunk = re.sub(r"\s+", " ", chunk).strip()
        if chunk and (not parts or parts[-1] != chunk):
            parts.append(chunk)
    return " ".join(parts)


def _json3_tracks(tracks: Any) -> dict[str, str]:
    result: dict[str, str] = {}
    if not isinstance(tracks, dict):
        return result
    for key, formats in tracks.items():
        if key in IGNORED_TRACKS or not isinstance(formats, list):
            continue
        for fmt in formats:
            if isinstance(fmt, dict) and fmt.get("ext") == "json3" and fmt.get("url"):
                result[str(key)] = str(fmt["url"])
                break
    return result


def _match_language(tracks: dict[str, str], language: str) -> tuple[str, str] | None:
    base = _base_language(language)
    for key, track_url in tracks.items():
        if key.lower() == language or _base_language(key) == base:
            return key, track_url
    return None


def _base_language(key: str) -> str:
    return key.lower().split("-")[0]
