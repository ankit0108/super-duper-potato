"""Just the news: drafts in a lane marked `take: his` report a news story without a view, and end on a marked spot
where Ankit writes his own take ("[Your take: …]", a one-line prompt for what he could add). Research is still
explained. The line is kept out of the editor pass, the checks and the edit ratio, and the desk asks him to replace
it before posting.
"""

from __future__ import annotations

import re
from typing import Any

from .context import Ctx

TAKE_LINE = re.compile(r"^[ \t]*\[Your take:[^\]\n]*\][ \t]*$", re.M)
DEFAULT_PROMPT = "what you've seen of this in your own work, or what teams should do about it"

INSTRUCTIONS = (
    "Just the news: this lane's posts leave the view to Ankit. Report what happened, the key facts and numbers, and "
    "who it affects, from the sources only: no opinion, verdict, prediction, lesson or call to action, and no closing "
    "question. End the post with one last line, exactly in this form: [Your take: <a short prompt for what he could "
    "add from his own work, under 15 words>]. Nothing after it."
)


def wants_his_take(ctx: Ctx, card: dict[str, Any]) -> bool:
    """A plain news post in a lane marked `take: his` (not research, not a funny post, quote or thought)."""
    if card.get("platform") != "linkedin" or card.get("mode") == "interview" or card.get("post_type"):
        return False
    pillar = ctx.settings.pillar(card["platform"], card.get("pillar") or "")
    return bool(pillar and pillar.take == "his" and card.get("story") != "research")


def split(text: str | None) -> tuple[str, str | None]:
    """The text without its take line(s), and the (last) take line, if any."""
    text = text or ""
    found = TAKE_LINE.findall(text)
    if not found:
        return text, None
    body = re.sub(r"\n{3,}", "\n\n", TAKE_LINE.sub("", text)).strip()
    return body, found[-1].strip()


def strip(text: str | None) -> str:
    return split(text)[0]


def ensure(text: str, hint: str | None = None) -> str:
    """The text ending on exactly one take line (the model's own, else one made from `hint`)."""
    body, line = split(text)
    if not line:
        prompt = re.sub(r"\s+", " ", (hint or "").strip().rstrip("."))[:120] or DEFAULT_PROMPT
        line = f"[Your take: {prompt}]"
    return f"{body}\n\n{line}" if body else line


def without_his_take(draft: str | None, posted: str) -> str:
    """What he posted, minus his take, to measure his edits of the draft: when the draft ended on the take spot,
    the paragraphs he wrote after the draft's own are his take (and a spot left as it was is dropped)."""
    body, line = split(draft)
    if not line:
        return posted
    paras = [p for p in re.split(r"\n\s*\n", strip(posted)) if p.strip()]
    n = len([p for p in re.split(r"\n\s*\n", body) if p.strip()])
    return "\n\n".join(paras[:n]) if len(paras) > n else "\n\n".join(paras)


def has_line(text: str | None) -> bool:
    return bool(TAKE_LINE.search(text or ""))
