from __future__ import annotations

import json
from pathlib import Path

import pytest

from pbs import ids, timeutil
from pbs.context import Ctx
from pbs.demo.web import MockWeb
from pbs.llm.fake import FakeProvider
from pbs.settings import load
from pbs.store import Store

FIXTURES = Path(__file__).parent / "fixtures"
PROVIDERS = ["gemini_pro", "gemini", "gemini_lite", "groq", "groq_search", "openrouter", "cerebras", "ollama"]


@pytest.fixture(autouse=True)
def _frozen_clock(monkeypatch):
    # Monday 28 Sep 2026, 05:45 Melbourne (AEST, UTC+10)
    timeutil.freeze("2026-09-27T19:45:00Z")
    ids.seed(7)
    for var in ("PBS_BLOCKLIST", "GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "PBS_NTFY_TOPIC",
                "PBS_TELEGRAM_BOT_TOKEN", "PBS_CHECKPOINT", "TAVILY_API_KEY", "CEREBRAS_API_KEY", "PBS_OLLAMA_ENABLED"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("PBS_SERIAL", "1")  # drafts one at a time: a fixed order (tests of parallel drafting unset it)
    yield
    timeutil.freeze(None)


@pytest.fixture(autouse=True)
def _x_on(request, monkeypatch):
    """X was switched off by default on 1 Dec 2026, but switching it back on is one setting: the tests written for
    the X flow keep running with X on, so that code stays working. Tests of the defaults as shipped (X off) are
    marked `x_off`."""
    if request.node.get_closest_marker("x_off"):
        yield
        return
    import copy

    from pbs import settings as settings_mod

    real = settings_mod.default_dict

    def with_x() -> dict:
        data = copy.deepcopy(real())
        data["platforms"]["x"]["enabled"] = True
        return data

    monkeypatch.setattr(settings_mod, "default_dict", with_x)
    yield


@pytest.fixture
def store(tmp_path) -> Store:
    return Store.open(tmp_path / "data")


@pytest.fixture
def settings():
    s, warnings = load()
    assert not warnings
    return s


def fake_providers(**handlers):
    return {n: FakeProvider(n, handlers=handlers or None) for n in PROVIDERS}


@pytest.fixture
def web():
    return MockWeb()


@pytest.fixture
def make_ctx(tmp_path, web, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test")

    def _make(root=None, providers=None, **kw):
        return Ctx.create(root or (tmp_path / "data"), transport=web.transport(),
                          llm_providers=providers or fake_providers(), sleep=lambda s: None, **kw)

    return _make


def write_inbox(root, events, name="batch"):
    folder = root / "inbox"
    folder.mkdir(parents=True, exist_ok=True)
    body = {"v": 1, "id": f"evb_{name}", "device": "test", "created_at": "2026-09-27T20:00:00Z",
            "events": [{"at": "2026-09-27T20:00:00Z", **e} for e in events]}
    (folder / f"{name}.json").write_text(json.dumps(body), encoding="utf-8")
