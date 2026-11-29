import asyncio
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException

from app.api.routes_jobs import get_transcript
from app.core.config import settings
from app.core.security import hash_password
from app.core.users import USER_ROLE_USER
from app.infrastructure.db import ensure_db_initialized
from app.infrastructure.users_repository import UsersRepository
from app.models.schemas import PreviewRequest
from app.services.rate_limiter import rate_limiter
from app.services.transcripts import (
    Transcript,
    TranscriptUnavailable,
    json3_to_text,
    select_caption_track,
)


def _tracks(*languages):
    return {lang: [{"ext": "vtt", "url": f"vtt-{lang}"}, {"ext": "json3", "url": f"json3-{lang}"}] for lang in languages}


class SelectCaptionTrackTests(unittest.TestCase):
    def test_prefers_manual_in_video_language(self):
        info = {"language": "he", "subtitles": _tracks("en", "he"), "automatic_captions": _tracks("he-orig")}
        track = select_caption_track(info)
        self.assertEqual((track.language, track.is_auto_generated, track.url), ("he", False, "json3-he"))

    def test_falls_back_to_original_auto_captions_not_translations(self):
        info = {"language": "en", "subtitles": {}, "automatic_captions": _tracks("de", "fr", "en-orig")}
        track = select_caption_track(info)
        self.assertEqual((track.language, track.is_auto_generated, track.url), ("en", True, "json3-en-orig"))

    def test_uses_any_manual_track_when_language_unknown(self):
        info = {"subtitles": _tracks("de", "en"), "automatic_captions": {}}
        track = select_caption_track(info)
        self.assertEqual(track.language, "en")

    def test_ignores_live_chat_and_returns_none_without_tracks(self):
        info = {"subtitles": {"live_chat": [{"ext": "json3", "url": "chat"}]}, "automatic_captions": {}}
        self.assertIsNone(select_caption_track(info))


class Json3ToTextTests(unittest.TestCase):
    def test_flattens_auto_caption_events(self):
        data = {
            "events": [
                {"tStartMs": 0, "id": 1},
                {"segs": [{"utf8": "a"}, {"utf8": " few"}, {"utf8": " years"}]},
                {"aAppend": 1, "segs": [{"utf8": "\n"}]},
                {"segs": [{"utf8": "ago\nI broke in"}]},
                {"segs": [{"utf8": "ago\nI broke in"}]},
            ]
        }
        self.assertEqual(json3_to_text(data), "a few years ago I broke in")

    def test_empty_when_no_text(self):
        self.assertEqual(json3_to_text({"events": [{"tStartMs": 0}]}), "")


class TranscriptRouteTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old_db_path = settings.db_path
        settings.db_path = str(Path(self.tmp.name) / "app.sqlite")
        rate_limiter.clear()
        ensure_db_initialized()
        self.user = UsersRepository().create_user(
            username="koko", password_hash=hash_password("UserPass123!"), role=USER_ROLE_USER
        )
        self.payload = PreviewRequest(url="https://youtu.be/abc12345678")

    def tearDown(self):
        settings.db_path = self.old_db_path
        rate_limiter.clear()
        self.tmp.cleanup()

    def test_returns_transcript(self):
        result = Transcript(title="T", language="en", is_auto_generated=True, text="hello world")
        with mock.patch("app.api.routes_jobs.TranscriptFetcher") as fetcher:
            fetcher.return_value.fetch.return_value = result
            response = asyncio.run(get_transcript(self.payload, current_user=self.user))
        self.assertEqual(response.text, "hello world")
        self.assertTrue(response.is_auto_generated)

    def test_missing_transcript_returns_404(self):
        with mock.patch("app.api.routes_jobs.TranscriptFetcher") as fetcher:
            fetcher.return_value.fetch.side_effect = TranscriptUnavailable("none")
            with self.assertRaises(HTTPException) as ctx:
                asyncio.run(get_transcript(self.payload, current_user=self.user))
        self.assertEqual(ctx.exception.status_code, 404)
        self.assertEqual(ctx.exception.detail["error"], "NO_TRANSCRIPT")


if __name__ == "__main__":
    unittest.main()
