"""1 Dec 2026: X switched off (its history kept), ten LinkedIn cards a morning with at least five from the agentic AI
and automation lane, news drafted as just the news with a spot for his take, and question cards that fit him."""

from __future__ import annotations

import random

import pytest
from conftest import fake_providers, write_inbox
from test_studio import _save_event

from pbs import bandit, deliver, draft, inbox, learn, prompting, rank, studio, take, timeutil
from pbs.rank import Candidate, allocate
from pbs.settings import migrate_overrides

pytestmark = pytest.mark.x_off


def _cand(i, pillar, base, mode="external"):
    return Candidate(topic={"id": f"t{i}"}, platform="linkedin", pillar=pillar, fmt="li_text", mode=mode, base=base,
                     parts={"momentum": 0.2})


def test_the_defaults_as_shipped(settings):
    assert not settings.platform_enabled("x") and settings.platform_enabled("linkedin")
    assert settings.slots("linkedin") == 10 and settings.platforms.linkedin.max_interview_per_day == 1
    agentic = settings.pillar("linkedin", "agentic")
    assert agentic and agentic.min_per_day == 5 and agentic.take == "his"
    assert settings.pillar("linkedin", "industry").take == "his"
    assert settings.pillar("linkedin", "research").take == "drafted"
    assert {"rpa", "agentic", "evals", "process automation", "mcp"} <= set(agentic.keywords)


def test_a_morning_is_ten_linkedin_cards_at_least_five_agentic_and_nothing_for_x(make_ctx):
    ctx = make_ctx()
    res = deliver.morning_delivery(ctx)
    assert res["counts"] == {"linkedin": 10}
    cards = ctx.store.select("cards", "delivery_id = ?", (res["id"],))
    assert {c["platform"] for c in cards} == {"linkedin"}
    assert sum(1 for c in cards if c["pillar"] == "agentic") >= 5
    assert sum(1 for c in cards if c["mode"] == "interview") <= 1
    # No X agent ran: no report, no editor's slate, no X lanes in triage.
    assert not ctx.store.select("scout_reports", "platform = 'x'")
    assert not ctx.store.select("editor_slates", "platform = 'x'")
    triage = [c for p in ctx.llm._providers.values() for c in p.calls if c.task == "triage"][-1].prompt
    assert "X is switched off" in triage
    # News in the agentic and industry lanes is just the news, ending on the spot for his take.
    news = [c for c in cards if c["status"] == "suggested" and take.wants_his_take(ctx, c)]
    assert news and all(take.has_line(c["draft"]["text"]) for c in news)
    assert all(c["draft"]["text"].rstrip().endswith("]") for c in news)
    others = [c for c in cards if c["status"] == "suggested" and not take.wants_his_take(ctx, c) and c.get("draft")]
    assert not any(take.has_line(c["draft"]["text"]) for c in others)


def test_on_a_thin_day_the_agentic_lane_keeps_what_it_has_and_the_rest_fill_up(make_ctx):
    ctx = make_ctx()
    arms = bandit.compute_arms(ctx.store, ctx.settings)
    cands = [_cand(0, "agentic", 0.2), _cand(1, "agentic", 0.1)]
    cands += [_cand(10 + i, ["research", "industry"][i % 2], 0.9 - i / 100) for i in range(14)]
    picked = allocate(ctx, "linkedin", cands, arms, random.Random(2))
    assert len(picked) == 10 and [c.pillar for c in picked].count("agentic") == 2
    # Five kept even when they rank below everything else.
    cands = [_cand(i, "agentic", 0.05 - i / 1000) for i in range(6)]
    cands += [_cand(10 + i, ["research", "industry"][i % 2], 0.9 - i / 100) for i in range(14)]
    picked = allocate(ctx, "linkedin", cands, arms, random.Random(2))
    assert [c.pillar for c in picked].count("agentic") >= 5


def test_x_cards_leave_the_board_but_saved_and_edited_ones_stay(make_ctx):
    ctx = make_ctx()
    now = timeutil.now_iso()
    base = {"platform": "x", "format": "x_single", "pillar": "tech", "mode": "external", "title": "t",
            "created_at": now, "updated_at": now, "expires_at": None, "revision": 1}
    ctx.store.upsert("cards", {**base, "id": "crd_x1", "status": "suggested"})
    ctx.store.upsert("cards", {**base, "id": "crd_x2", "status": "suggested", "saved": {"at": now, "remind_on": None}})
    ctx.store.upsert("cards", {**base, "id": "crd_x3", "status": "editing"})
    ctx.store.upsert("cards", {**base, "id": "crd_li", "platform": "linkedin", "format": "li_text",
                               "pillar": "industry", "status": "suggested"})
    assert learn.expire_cards(ctx) == 1
    status = {c["id"]: c["status"] for c in ctx.store.select("cards")}
    assert status == {"crd_x1": "expired", "crd_x2": "suggested", "crd_x3": "editing", "crd_li": "suggested"}
    gone = ctx.store.select("interactions", "type = 'expired'")
    assert gone[0]["data"]["reason"] == "platform_off"


def test_saved_settings_move_to_ten_and_x_off_once_unless_he_chose_otherwise():
    saved = {"platforms": {"linkedin": {"slots": 5, "min_slots": 3}, "x": {"enabled": True, "slots": 10}}}
    out, done, changed = migrate_overrides(saved, ["2026-10-slots"])
    assert out["platforms"]["linkedin"] == {"slots": 10, "min_slots": 6} and out["platforms"]["x"]["enabled"] is False
    assert "2026-12-linkedin-ten" in done and changed
    mine = {"platforms": {"linkedin": {"slots": 7}}}
    assert migrate_overrides(mine, ["2026-10-slots"])[0] == mine  # his own number stays
    # Lane weights the desk saved as they were (the old defaults) move; one the weekly review changed stays.
    weights = {"strategy": {"linkedin": {"receipts": {"weight": 0.1}, "industry": {"weight": 0.2},
                                         "humor": {"weight": 0.2}}}}
    moved = migrate_overrides(weights, ["2026-10-slots"])[0]["strategy"]["linkedin"]
    assert moved == {"receipts": {"weight": 0.1}, "industry": {"weight": 0.15}, "humor": {"weight": 0.05}}


def test_nothing_new_can_be_aimed_at_x(make_ctx):
    ctx = make_ctx()
    res = deliver.morning_delivery(ctx)
    card = ctx.store.select("cards", "delivery_id = ? AND status = 'suggested'", (res["id"],))[0]
    write_inbox(ctx.data_root, [
        {"id": "c1", "type": "card.crosspost", "card_id": card["id"], "target_platform": "x", "mode": "both", "note": ""},
        {"id": "r1", "type": "request.create", "request_id": "req_x", "query": "agents", "platforms": {"x": 2}},
        {"id": "r2", "type": "request.create", "request_id": "req_both", "query": "agents",
         "platforms": {"linkedin": 1, "x": 2}},
        {**_save_event("crd_studio_x"), "platform": "x", "format": "x_single"},
    ])
    stats = inbox.ingest(ctx)
    assert stats["rejected"] == 3 and stats["applied"] == 1
    assert ctx.store.get("requests", "req_both")["platforms"] == {"linkedin": 1}
    assert ctx.store.get("requests", "req_x") is None and ctx.store.get("cards", "crd_studio_x") is None
    kit = studio.kit(ctx)
    assert list(kit["pillars"]) == ["linkedin"] and "X is switched off" in kit["system"]


def test_the_take_spot_stays_through_the_editor_and_his_take_is_not_an_edit(make_ctx):
    ctx = make_ctx()
    res = deliver.morning_delivery(ctx)
    cards = ctx.store.select("cards", "delivery_id = ? AND status = 'suggested'", (res["id"],))
    card = next(c for c in cards if take.has_line(c["draft"]["text"]))
    assert card["llm"].get("edit") is None or card["llm"]["edit"].get("kept") is not None
    body, line = take.split(card["draft"]["text"])
    assert line and line.startswith("[Your take: ") and body
    mine = f"{body}\n\nWe hit exactly this last quarter: the approvals were the slow part, not the model."
    write_inbox(ctx.data_root, [{"id": "p1", "type": "card.posted", "card_id": card["id"], "text": mine}])
    assert inbox.ingest(ctx)["rejected"] == 0
    assert ctx.store.select("posts", "card_id = ?", (card["id"],))[0]["edit_ratio"] == 0.0
    # Research is still explained; funny posts and interview cards never get the spot.
    research = {"platform": "linkedin", "pillar": "agentic", "mode": "external", "story": "research"}
    assert not take.wants_his_take(ctx, research)
    assert take.wants_his_take(ctx, {**research, "story": "launch"})
    assert not take.wants_his_take(ctx, {**research, "story": "news", "post_type": "funny_take"})
    assert take.ensure("Facts.") == f"Facts.\n\n[Your take: {take.DEFAULT_PROMPT}]"
    assert take.ensure("Facts.\n\n[Your take: yours]") == "Facts.\n\n[Your take: yours]"


def test_question_cards_ask_about_his_own_work(make_ctx):
    ctx = make_ctx(providers=fake_providers())
    now = timeutil.now_iso()
    ctx.store.upsert("posts", {"id": "pst_1", "card_id": "crd_old", "platform": "linkedin", "pillar": "receipts",
                               "final_text": "We moved invoice matching from bots to an agent with a human check.",
                               "posted_at": now, "created_at": now})
    draft.log_interaction(ctx, "answered", None, card_id="crd_older", pillar="learning",
                          answers=["I'm building an eval harness for our claims agent."], reusable=False)
    card = {"id": "crd_q", "platform": "linkedin", "pillar": "receipts", "mode": "interview", "format": "li_text",
            "title": "Banks move RPA bots to AI agents", "sources": [], "status": "needs_input", "created_at": now}
    ctx.store.upsert("cards", card)
    draft.ask_questions(ctx, card)
    prompt = [c for p in ctx.llm._providers.values() for c in p.calls if c.task == "questions"][-1].prompt
    assert "invoice matching from bots to an agent" in prompt and "eval harness for our claims agent" in prompt
    assert "Never a generic question" in prompt
    full = draft.about_him(ctx)
    filled = prompting.render("questions", display_name="Ankit", platform_label="LinkedIn", pillar_label="x" * 40,
                              n_questions="2", title="t" * 200, why_now="w" * 200, angle="a" * 200, stance_context="",
                              opinion_instructions="", input_json={"sources": ["s" * 1200] * 6}, about_json=full)
    assert len(filled) / 3 < 5000


def test_the_weekly_review_proposes_nothing_for_x(make_ctx):
    from pbs import reflect

    ctx = make_ctx()
    prop = reflect._Proposal(title="More affairs", patch={"strategy": {"x": {"affairs": {"weight": 0.3}}}})
    assert reflect.proposal_payload(ctx, prop, {}) == {}
    keep = reflect._Proposal(title="Less receipts", patch={"strategy": {"linkedin": {"receipts": {"weight": 0.1}}}})
    assert reflect.proposal_payload(ctx, keep, {}) == {"patch": keep.patch}
    assert rank  # the module is the one the morning used
