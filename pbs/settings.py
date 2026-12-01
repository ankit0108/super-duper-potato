"""Typed settings: code defaults (pbs/defaults/settings.yaml) deep-merged with Ankit's overrides.

Overrides live in the private data repo (table `settings`, key `overrides`). Loading is tolerant: an
override that no longer validates is dropped with a warning instead of breaking the run. Applying a
new patch from the desk is strict: an invalid patch is rejected and the desk shows why.
"""

from __future__ import annotations

import copy
from functools import cache
from importlib import resources
from typing import Any, Literal
from zoneinfo import ZoneInfo

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

Platform = Literal["linkedin", "x"]
PLATFORMS: tuple[str, ...] = ("linkedin", "x")
Mode = Literal["external", "interview"]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Delivery(_Strict):
    earliest_local_time: str = "01:00"
    latest_local_time: str = "21:00"
    weekly_batch_day: str = "saturday"
    weekly_batch_local_time: str = "19:00"
    reflection_fallback_day: str = "monday"
    reflection_fallback_local_time: str = "05:00"

    @field_validator("earliest_local_time", "latest_local_time", "weekly_batch_local_time",
                     "reflection_fallback_local_time")
    @classmethod
    def _hhmm(cls, v: str) -> str:
        h, m = v.split(":")
        if not (0 <= int(h) <= 23 and 0 <= int(m) <= 59):
            raise ValueError("time must be HH:MM")
        return f"{int(h):02d}:{int(m):02d}"

    @field_validator("weekly_batch_day", "reflection_fallback_day")
    @classmethod
    def _day(cls, v: str) -> str:
        v = v.lower()
        if v not in WEEKDAYS:
            raise ValueError(f"day must be one of {', '.join(WEEKDAYS)}")
        return v


WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")


class LinkedInPlatform(_Strict):
    enabled: bool = True
    slots: int = Field(10, ge=1, le=12)
    min_slots: int = Field(6, ge=1, le=12)
    max_interview_per_day: int = Field(1, ge=0, le=3)
    char_limit: int = Field(3000, ge=500, le=3000)
    fold_chars: int = Field(210, ge=80, le=400)


class XPlatform(_Strict):
    # Switched off on 1 Dec 2026: no X cards, agents or searches; his X history stays (Settings → Platforms).
    enabled: bool = False
    slots: int = Field(10, ge=1, le=10)
    min_slots: int = Field(6, ge=1, le=10)
    max_interview_per_day: int = Field(1, ge=0, le=3)
    premium: bool = False
    char_limit: int = Field(280, ge=100, le=280)
    premium_char_limit: int = Field(25000, ge=280, le=25000)
    thread_min: int = Field(3, ge=2, le=10)
    thread_max: int = Field(7, ge=2, le=15)
    reply_slots: int = Field(5, ge=0, le=6)
    reply_until_followers: int = Field(500, ge=0)


class Platforms(_Strict):
    linkedin: LinkedInPlatform = LinkedInPlatform()
    x: XPlatform = XPlatform()


class FormatSpec(_Strict):
    label: str
    platform: Platform
    prior: float = Field(0.5, gt=0.0, lt=1.0)


class Pillar(_Strict):
    label: str
    weight: float = Field(ge=0.0, le=1.0)
    mode: Mode = "external"
    formats: list[str]
    scouts: list[str] = []
    description: str = ""
    keywords: list[str] = []
    # Morning slots kept for this pillar's best cards (LinkedIn's agentic AI and automation: at least five a day).
    min_per_day: int = Field(0, ge=0, le=10)
    # "his": a news story in this lane is drafted as just the news, ending on a marked spot for his take
    # (draft.TAKE_LINE); research is still explained. "drafted": the draft carries a take.
    take: Literal["drafted", "his"] = "drafted"
    # The kinds of post the pillar makes (key: label), such as a funny take or a quote: see draft.POST_TYPES.
    post_types: dict[str, str] = {}


class Affairs(_Strict):
    types: dict[str, str]
    linkedin_allowed_topics: list[str] = []
    # X slots a day kept for an evergreen story (a story pool's article, e.g. Bihar from ancient Magadha to today).
    stories_per_day: int = Field(1, ge=0, le=3)


class Pools(_Strict):
    """Entries a day from the pools of material that isn't news (pbs/pools.py), ranked next to the news. The day's
    quotes are set on their source (Sources page: max items)."""
    humor: int = Field(0, ge=0, le=12)
    thoughts: int = Field(2, ge=0, le=12)


class Pulse(_Strict):
    """The social pulse (pbs/pulse.py): once a day, a Google search of public LinkedIn and X posts on his topics for
    the conversations taking off and why they work."""
    enabled: bool = True
    per_platform: int = Field(4, ge=1, le=8)


class WatchProbes(_Strict):
    """X accounts with no feed anywhere: the X scout searches `per_day` of them each morning, in turn
    (pbs/agents/scout.py). Results count only if they are that account's own posts."""
    per_day: int = Field(10, ge=0, le=20)
    handles: list[str] = []


class Agents(_Strict):
    """A scout and a writer for each platform (pbs/agents). The scouts search, score the day's stories for how far
    they could travel on their platform and write a report; the writers review it and plan each draft."""
    enabled: bool = True
    candidates: int = Field(20, ge=4, le=24)  # stories each scout scores
    opportunities: int = Field(12, ge=3, le=12)  # shown in its report
    probes: int = Field(5, ge=0, le=8)  # searches each scout plans a morning (needs the search key)
    # Skipped when fewer model calls than the day's drafts plus this are left: drafts come first.
    reserve: int = Field(6, ge=0, le=40)
    runner_ups: int = Field(5, ge=0, le=10)  # each editor's runner-ups shown on the board
    # Searches a scout runs when no model can plan the day's.
    standing_probes: dict[str, list[str]] = {}
    watch_probes: WatchProbes = Field(default_factory=lambda: WatchProbes())


class WebSearch(_Strict):
    """The scouts' web search (pbs/scout/websearch.py): Tavily's free tier, with the TAVILY_API_KEY secret."""
    monthly_cap: int = Field(900, ge=0, le=20000)
    results: int = Field(6, ge=1, le=10)


class Humor(_Strict):
    """Funny posts (pbs/humor.py): a writers' room writes several jokes and a critic keeps the best."""
    writers_room: bool = True
    options: int = Field(6, ge=3, le=10)
    # Funny posts he likes (his own or anyone's): the examples of the humour he wants.
    examples: list[str] = []
    # Jokes everyone has seen: a draft that leans on one is flagged, and the critic rejects them.
    cliches: list[str] = []
    x_max_chars: int = Field(180, ge=80, le=280)


class Hooks(_Strict):
    types: list[str]


class Scouting(_Strict):
    concurrency: int = Field(8, ge=1, le=32)
    timeout_seconds: float = Field(20, ge=3, le=120)
    max_items_per_source: int = Field(40, ge=5, le=200)
    item_retention_days: int = Field(45, ge=7, le=365)
    dedup_window_days: int = Field(7, ge=1, le=60)
    lookback_hours: dict[str, int]
    cluster_threshold: float = Field(0.32, ge=0.1, le=0.9)
    shortlist_per_platform: int = Field(12, ge=3, le=40)
    shortlist_seats: dict[str, int] = {}
    candidates_per_scout: dict[str, int]
    per_source_cap: int = Field(8, ge=1, le=100)
    # Nothing is paused automatically: these only decide which sources the weekly source review lists.
    pause_after_failure_days: int = Field(7, ge=1, le=90)
    pause_after_zero_yield_weeks: int = Field(4, ge=1, le=52)
    review_keep_weeks: int = Field(12, ge=1, le=52)
    review_max: int = Field(15, ge=3, le=40)
    user_agent: str


class Ranking(_Strict):
    novelty_window_days: int = 30
    resuggest_block_days: int = 3
    # A topic triaged this recently keeps that triage (a fresh set after the morning one asks the model again
    # only about new topics).
    triage_reuse_hours: float = Field(6, ge=0, le=48)
    diversity_arm_penalty: float = Field(0.7, ge=0.1, le=1.0)
    weights: dict[str, float]
    timeliness_half_life_hours: dict[str, float]


class Learning(_Strict):
    frozen: bool = False
    half_life_days: float = Field(42, ge=3, le=365)
    prior_strength: float = Field(4, ge=0.5, le=50)
    explore_rate: float = Field(0.2, ge=0.0, le=0.8)
    explore_rate_cold_start: float = Field(0.3, ge=0.0, le=0.9)
    cold_start_days: int = Field(14, ge=0, le=120)
    metrics_min_posts: int = Field(10, ge=1, le=200)
    median_window: int = Field(20, ge=3, le=200)
    perf_blend: float = Field(0.4, ge=0.0, le=1.0)
    expired_value: float = Field(0.2, ge=0.0, le=1.0)
    skip_values: dict[str, float | None]
    edit_ratio_review_weeks: int = 4


class HashtagRange(_Strict):
    min: int = Field(0, ge=0, le=10)
    max: int = Field(3, ge=0, le=10)


class Hashtags(_Strict):
    enabled: bool = True
    linkedin: HashtagRange = HashtagRange(min=3, max=5)
    x: HashtagRange = HashtagRange(min=0, max=2)
    avoid: list[str] = []
    # Tags his readers follow, per platform: one of them goes alongside the post's own subject tags (an addition,
    # not a replacement: an AI or automation post keeps its AI and automation tags).
    readers: dict[str, list[str]] = {}

    def range(self, platform: str) -> HashtagRange:
        return getattr(self, platform)


class PostingWindow(_Strict):
    # "14:00-16:00" in his timezone, or "" for none.
    window: str = Field("", pattern=r"^((?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d)?$")
    why: str = Field("", max_length=200)

    def hours(self) -> tuple[int, int] | None:
        """(first hour, last hour) the window covers, e.g. (14, 15) for 14:00-16:00."""
        if not self.window:
            return None
        start, end = self.window.split("-")
        h0, h1 = int(start[:2]), int(end[:2]) - (0 if end[3:] != "00" else 1)
        return h0, max(h0, h1)


class Posting(_Strict):
    """When to post: a window shown on the cards, and checked by the performance review."""
    linkedin: PostingWindow = PostingWindow()
    x: PostingWindow = PostingWindow()


class Visuals(_Strict):
    enabled: bool = True
    name_linkedin: str = Field("", max_length=60)
    name_x: str = Field("", max_length=60)
    accent: str = Field("#4F46E5", pattern=r"^#[0-9a-fA-F]{6}$")


class Images(_Strict):
    """AI images for visuals (pbs/images.py). Each provider is used only when its secret is set: Cloudflare
    Workers AI is free (a daily allowance of about 60 images); Gemini and xAI images are paid per image."""
    enabled: bool = True
    providers: list[Literal["cloudflare", "gemini_image", "xai"]] = ["cloudflare", "gemini_image", "xai"]
    daily_limit: int = Field(20, ge=0, le=200)
    cloudflare_models: list[str] = ["@cf/black-forest-labs/flux-2-klein-4b", "@cf/black-forest-labs/flux-1-schnell"]
    gemini_models: list[str] = ["gemini-2.5-flash-image", "gemini-3.1-flash-image-preview"]
    xai_model: str = "grok-imagine-image"
    # Added to every image prompt: the house look, and no words (the desk draws the words, exactly).
    style: str = Field("clean editorial illustration, flat shapes with soft gradients and gentle depth, a calm "
                       "limited palette, generous empty space, modern and professional", max_length=400)


class Media(_Strict):
    """Pictures from the sources a draft was written from (pbs/source_media.py): found once per card, attached up to
    per_card (X takes four), a few more kept to add back; the vision model says what each is."""
    enabled: bool = True
    per_card: int = Field(4, ge=0, le=4)
    extra: int = Field(2, ge=0, le=6)
    max_sources: int = Field(3, ge=1, le=6)
    max_cards_per_run: int = Field(12, ge=0, le=40)
    max_age_days: int = Field(3, ge=1, le=14)
    page_bytes: int = Field(2_000_000, ge=100_000, le=10_000_000)
    image_bytes: int = Field(5_000_000, ge=200_000, le=20_000_000)
    max_side: int = Field(1600, ge=640, le=4096)
    timeout_seconds: float = Field(12, ge=3, le=60)
    vision: bool = True
    vision_per_day: int = Field(15, ge=0, le=100)
    # A kind he removes this often (and keeps this rarely) stops being attached: it waits under "Also in the sources".
    drop_after: int = Field(8, ge=2, le=100)
    drop_rate: float = Field(0.15, ge=0, le=1)


class Drafting(_Strict):
    interview_draft_now: bool = True
    questions_per_card: int = Field(2, ge=1, le=3)
    source_search_days: int = Field(30, ge=3, le=90)
    # The editor pass (editing.py): one more call per draft that reads as AI-written, rewriting just those parts.
    editor_pass: bool = True
    editor_max_per_run: int = Field(12, ge=0, le=40)
    # Model calls kept for drafts: at or below this many left, the pass is skipped, so it never costs a run's later
    # drafts their calls (12 is more than the most drafts one run makes).
    editor_reserve: int = Field(12, ge=0, le=50)
    # Cards drafted at the same time (each provider still keeps its own pace). 1 drafts one after another.
    parallel: int = Field(3, ge=1, le=6)


class Expiry(_Strict):
    interview_days: int = Field(7, ge=1, le=30)
    evergreen_days: int = Field(7, ge=1, le=30)
    request_days: int = Field(3, ge=1, le=30)
    editing_idle_hours: int = Field(72, ge=6, le=720)


class WeeklyBatch(_Strict):
    interview_cards: dict[str, int]
    evergreen_cards: dict[str, int]


class ProviderSpec(_Strict):
    kind: Literal["gemini", "openai", "ollama", "fake"]
    # A model ID, or for Gemini "auto:flash" / "auto:flash-lite" / "auto:pro": the newest models of that family the key
    # can use, found at run time, so retired and renamed models don't break the pipeline.
    model: str
    # Tried in order when the model is retired or (with quota_per_model) reaches its daily quota.
    fallback_models: list[str] = []
    quota_per_model: bool = False
    api_key_env: str = ""
    base_url: str | None = None
    daily_limit: int = Field(100, ge=0)
    rpm: int = Field(10, ge=1)
    max_input_tokens: int | None = None
    # Extra output tokens for models that reason before answering (the reasoning counts as output).
    output_headroom: int = Field(0, ge=0, le=32000)
    # Provider-specific request fields (for example {"reasoning_effort": "low"}); dropped if rejected.
    extra_body: dict[str, Any] = {}
    trains_on_inputs: bool = True
    vision: bool = False
    grounding: bool = False
    # How hard Gemini 3 models think before answering: "low" keeps drafts fast; "high" for the reviews.
    thinking: Literal["low", "high"] = "low"


class LLM(_Strict):
    daily_cap: int = Field(100, ge=0, le=2000)
    max_calls_per_run: int = Field(60, ge=1, le=500)
    personal_allow_training_fallback: bool = True
    providers: dict[str, ProviderSpec]
    routes: dict[str, list[str]]
    temperature: dict[str, float] = {}
    # Seconds a call may take before that model counts as busy and the next one is asked ("default" for the rest).
    timeouts: dict[str, float] = {}

    @model_validator(mode="after")
    def _routes_exist(self) -> LLM:
        for task, chain in self.routes.items():
            missing = [p for p in chain if p not in self.providers]
            if missing:
                raise ValueError(f"route '{task}' uses unknown providers: {', '.join(missing)}")
        return self


class Notify(_Strict):
    on_delivery: bool = True
    on_request_done: bool = True
    on_failure: bool = True
    desk_url: str = ""


class Voice(_Strict):
    examples_per_prompt: int = Field(3, ge=0, le=5)
    avoid_phrases: list[str] = []
    bait_phrases: list[str] = []


class Settings(BaseModel):
    model_config = ConfigDict(extra="ignore")

    timezone: str = "Australia/Melbourne"
    display_name: str = "Ankit"
    delivery: Delivery = Delivery()
    platforms: Platforms = Platforms()
    formats: dict[str, FormatSpec]
    strategy: dict[str, dict[str, Pillar]]
    affairs: Affairs
    pools: Pools = Pools()
    pulse: Pulse = Pulse()
    agents: Agents = Agents()
    websearch: WebSearch = WebSearch()
    humor: Humor = Humor()
    hooks: Hooks
    watchlist: dict[str, list[str]] = {}
    scouting: Scouting
    ranking: Ranking
    learning: Learning
    rewards: dict[str, dict[str, float]]
    expiry: Expiry = Expiry()
    drafting: Drafting = Drafting()
    hashtags: Hashtags = Hashtags()
    posting: Posting = Posting()
    visuals: Visuals = Visuals()
    images: Images = Images()
    media: Media = Media()
    weekly_batch: WeeklyBatch
    llm: LLM
    notify: Notify = Notify()
    voice: Voice = Voice()
    profile: str = ""

    @field_validator("timezone")
    @classmethod
    def _tz(cls, v: str) -> str:
        ZoneInfo(v)
        return v

    @model_validator(mode="after")
    def _consistency(self) -> Settings:
        for platform in PLATFORMS:
            if platform not in self.strategy or not self.strategy[platform]:
                raise ValueError(f"strategy needs at least one pillar for {platform}")
            for key, pillar in self.strategy[platform].items():
                bad = [f for f in pillar.formats if f not in self.formats or self.formats[f].platform != platform]
                if bad:
                    raise ValueError(f"pillar {platform}.{key} has formats not valid on {platform}: {bad}")
            reserved = sum(p.min_per_day for p in self.strategy[platform].values())
            if reserved > getattr(self.platforms, platform).slots:
                raise ValueError(f"{platform} pillars keep {reserved} slots a day, more than its morning set has")
        # Fewer slots than the minimum: the minimum follows (a smaller set is what he asked for).
        for platform in (self.platforms.linkedin, self.platforms.x):
            platform.min_slots = min(platform.min_slots, platform.slots)
        if self.platforms.x.thread_min > self.platforms.x.thread_max:
            raise ValueError("x thread_min cannot exceed thread_max")
        return self

    # -- convenience -------------------------------------------------------------------------
    def pillars(self, platform: str) -> dict[str, Pillar]:
        return self.strategy.get(platform, {})

    def pillar(self, platform: str, key: str) -> Pillar | None:
        return self.strategy.get(platform, {}).get(key)

    def normalized_weights(self, platform: str) -> dict[str, float]:
        pillars = self.pillars(platform)
        total = sum(p.weight for p in pillars.values()) or 1.0
        return {k: p.weight / total for k, p in pillars.items()}

    def platform_enabled(self, platform: str) -> bool:
        return bool(getattr(self.platforms, platform).enabled)

    def slots(self, platform: str) -> int:
        return int(getattr(self.platforms, platform).slots)

    def x_char_limit(self) -> int:
        x = self.platforms.x
        return x.premium_char_limit if x.premium else x.char_limit


# ---------------------------------------------------------------------------
# Loading and merging
# ---------------------------------------------------------------------------


@cache
def default_dict() -> dict[str, Any]:
    text = resources.files("pbs.defaults").joinpath("settings.yaml").read_text(encoding="utf-8")
    data = yaml.safe_load(text)
    data["profile"] = resources.files("pbs.defaults").joinpath("profile.md").read_text(encoding="utf-8")
    voice = yaml.safe_load(resources.files("pbs.defaults").joinpath("voice.yaml").read_text(encoding="utf-8"))
    data["voice"] = voice
    return data


def deep_merge(base: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    """Recursive merge. Lists and scalars in `patch` replace; `None` removes the override."""
    out = copy.deepcopy(base)
    for key, value in patch.items():
        if value is None:
            out.pop(key, None)
        elif isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = deep_merge(out[key], value)
        else:
            out[key] = copy.deepcopy(value)
    return out


def _flatten(patch: dict[str, Any], prefix: tuple[str, ...] = ()) -> list[tuple[tuple[str, ...], Any]]:
    items: list[tuple[tuple[str, ...], Any]] = []
    for key, value in patch.items():
        if isinstance(value, dict) and value:
            items.extend(_flatten(value, prefix + (key,)))
        else:
            items.append((prefix + (key,), value))
    return items


def _nest(path: tuple[str, ...], value: Any) -> dict[str, Any]:
    out: dict[str, Any] = {}
    cur = out
    for key in path[:-1]:
        cur = cur.setdefault(key, {})
    cur[path[-1]] = value
    return out


def load(overrides: dict[str, Any] | None = None) -> tuple[Settings, list[str]]:
    """Return effective settings and warnings about overrides that were dropped."""
    base = default_dict()
    overrides = overrides or {}
    merged = deep_merge(base, overrides)
    try:
        return Settings.model_validate(merged), []
    except ValidationError:
        pass
    # Apply overrides one leaf at a time, keeping those that validate.
    warnings: list[str] = []
    current = copy.deepcopy(base)
    for path, value in _flatten(overrides):
        candidate = deep_merge(current, _nest(path, value))
        try:
            Settings.model_validate(candidate)
            current = candidate
        except ValidationError as exc:
            warnings.append(f"ignored setting {'.'.join(path)}: {exc.errors()[0].get('msg', 'invalid')}")
    return Settings.model_validate(current), warnings


# One-time changes to saved overrides when a default moves. Each one bumps a value only while it still equals
# the old default: the desk saves whole sections, so an untouched old default reads like a choice. A value set to
# anything else was his choice and stays.
MIGRATIONS: dict[str, list[tuple[tuple[str, ...], Any, Any]]] = {
    # 13 Oct 2026: five LinkedIn and ten X cards a morning, and the model budget to draft them.
    "2026-10-slots": [
        (("platforms", "linkedin", "slots"), 3, 5),
        (("platforms", "linkedin", "min_slots"), 2, 3),
        (("platforms", "x", "slots"), 6, 10),
        (("platforms", "x", "min_slots"), 4, 6),
        (("llm", "daily_cap"), 60, 100),
        (("llm", "max_calls_per_run"), 45, 60),
    ],
    # 1 Dec 2026: X switched off; ten LinkedIn cards a morning.
    "2026-12-linkedin-ten": [
        (("platforms", "linkedin", "slots"), 5, 10),
        (("platforms", "linkedin", "min_slots"), 3, 6),
        (("platforms", "x", "enabled"), True, False),
        # The lanes' starting weights, where they're still the old defaults (the agentic lane takes half).
        (("strategy", "linkedin", "receipts", "weight"), 0.25, 0.10),
        (("strategy", "linkedin", "research", "weight"), 0.20, 0.15),
        (("strategy", "linkedin", "industry", "weight"), 0.20, 0.15),
        (("strategy", "linkedin", "learning", "weight"), 0.15, 0.05),
        (("strategy", "linkedin", "humor", "weight"), 0.20, 0.05),
    ],
}


def migrate_overrides(overrides: dict[str, Any], done: list[str]) -> tuple[dict[str, Any], list[str], list[str]]:
    """Apply the migrations not yet done. Returns (overrides, migrations now done, what changed)."""
    out = copy.deepcopy(overrides)
    changed: list[str] = []
    for key, steps in MIGRATIONS.items():
        if key in done:
            continue
        for path, old, new in steps:
            parent = out
            for part in path[:-1]:
                parent = parent.get(part) if isinstance(parent, dict) else None
                if parent is None:
                    break
            if isinstance(parent, dict) and parent.get(path[-1]) == old:
                parent[path[-1]] = new
                changed.append(f"{'.'.join(path)} {old}→{new}")
    return out, sorted({*done, *MIGRATIONS}), changed


def _unknown_keys(patch: dict[str, Any], reference: dict[str, Any], prefix: str = "") -> list[str]:
    """Keys in patch that don't exist in the reference (open maps are allowed to grow)."""
    open_maps = {"strategy", "strategy.linkedin", "strategy.x", "llm.providers", "llm.routes",
                 "llm.temperature", "llm.timeouts", "watchlist", "formats", "rewards.linkedin", "rewards.x",
                 "scouting.lookback_hours", "scouting.candidates_per_scout", "scouting.shortlist_seats", "affairs.types",
                 "learning.skip_values", "ranking.timeliness_half_life_hours", "hashtags.readers"}
    unknown: list[str] = []
    for key, value in patch.items():
        path = f"{prefix}.{key}" if prefix else key
        if prefix in open_maps:
            continue
        if key not in reference:
            unknown.append(path)
        elif isinstance(value, dict) and isinstance(reference.get(key), dict):
            unknown.extend(_unknown_keys(value, reference[key], path))
    return unknown


def validate_patch(current_overrides: dict[str, Any], patch: dict[str, Any]) -> tuple[dict[str, Any], str | None]:
    """Strictly validate a patch from the desk. Returns (new_overrides, error)."""
    unknown = _unknown_keys(patch, default_dict())
    if unknown:
        return current_overrides, f"unknown setting(s): {', '.join(unknown)}"
    new_overrides = deep_merge(current_overrides, patch)
    # `None` in a patch resets to default, so drop it from the stored overrides entirely.
    try:
        Settings.model_validate(deep_merge(default_dict(), new_overrides))
    except ValidationError as exc:
        first = exc.errors()[0]
        where = ".".join(str(p) for p in first.get("loc", ()))
        return current_overrides, f"{where}: {first.get('msg', 'invalid value')}"
    return new_overrides, None
