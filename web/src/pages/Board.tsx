import { onPlatforms, platformOn, xOn } from "@/lib/platforms";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarClock, CheckCircle2, Inbox, Loader2, Sparkles } from "lucide-react";
import type { Card, Platform } from "@/types";
import { useDesk } from "@/state/store";
import { useNow, useToday, useTz } from "@/state/hooks";
import { boardSections, draftingProgress, todaySets, type TodaySet } from "@/state/selectors";
import { formatTime, greeting, localDateKey } from "@/lib/time";
import { FORMAT_LABEL, SKIP_REASONS } from "@/lib/format";
import { Link } from "@/lib/router";
import { CardTile } from "@/components/card/CardTile";
import { FreshPostsDialog } from "@/components/FreshPostsDialog";
import { Badge, PlatformMark } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Empty, Skeleton } from "@/components/ui/Feedback";
import { Segmented } from "@/components/ui/Tabs";
import { PENDING_CARD, runnerUps } from "@/lib/scouts";
import { useView } from "@/state/hooks";

/** The editors' runner-ups: stories they considered and didn't pick, each drafted only if he taps Draft this. */
function RunnerUps() {
  const view = useView();
  const today = useToday();
  const act = useDesk((s) => s.act);
  const rows = runnerUps(view?.editor_slates, today).filter(({ slate }) => platformOn(view, slate.platform));
  if (!rows.length) return null;
  return (
    <Section id="sec-runners" title="Also on the editor's list" count={rows.length} hint="Not drafted yet: Draft this writes one in a few minutes">
      <ul className="divide-y divide-border rounded-2xl border border-border bg-surface" data-testid="runner-ups">
        {rows.map(({ slate, runner }) => (
          <li key={`${slate.id}:${runner.id}`} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-[14px] leading-snug font-medium">
                <PlatformMark platform={slate.platform} className="size-4 shrink-0" />
                <span>{runner.title}</span>
              </p>
              {runner.why && <p className="mt-0.5 text-[13px] text-muted">{runner.why}</p>}
            </div>
            {runner.card_id ? (
              runner.card_id === PENDING_CARD ? (
                <span className="text-[13px] text-muted">Drafting…</span>
              ) : (
                <Link to={`/card/${encodeURIComponent(runner.card_id)}`} className="text-[13px] font-medium text-accent underline underline-offset-2">
                  Open the card
                </Link>
              )
            ) : (
              <Button size="sm" variant="secondary" onClick={() => act({ type: "editor.draft", slate_id: slate.id, topic_id: runner.id }, { toast: "Drafting it now: the card will be on the board in a few minutes." })}>
                Draft this
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Section({ title, hint, count, children, id }: { title: string; hint?: ReactNode; count?: number; children: ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className="mt-7 first:mt-0">
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-[15px] font-semibold">
          {title} {count != null && <span className="font-normal text-muted tabular-nums">· {count}</span>}
        </h2>
        {hint && <span className="text-[12.5px] text-muted">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

/** The divider above each set in Today's picks when there's more than one. */
function SetLabel({ set, tz }: { set: TodaySet; tz: string }) {
  const at = set.at ? formatTime(set.at, tz) : "";
  const studio = set.cards.filter((c) => c.kind === "studio").length;
  const yours = studio === set.cards.length ? "From the Studio" : studio ? "Cross-posts and Studio posts" : "Cross-posts you made";
  const label = set.kind === "saved" ? "Saved for today" : set.kind === "crossposts" ? yours : set.kind === "fresh" ? `Fresh set${at ? ` · ${at}` : ""}` : `Morning set${at ? ` · ${at}` : ""}`;
  return (
    <p className="mb-2 flex items-center gap-2 text-[12px] font-medium tracking-wide text-muted uppercase">
      {set.kind === "fresh" && <Sparkles className="size-3.5 text-accent" aria-hidden />}
      {label}
      <span aria-hidden className="h-px flex-1 bg-border" />
    </p>
  );
}

function useBoardKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable], dialog")) return;
      if (e.key !== "j" && e.key !== "k") return;
      const tiles = Array.from(document.querySelectorAll<HTMLElement>("[data-tile]"));
      if (!tiles.length) return;
      const i = tiles.indexOf(document.activeElement as HTMLElement);
      const next = e.key === "j" ? Math.min(tiles.length - 1, i + 1) : Math.max(0, i - 1);
      tiles[i < 0 ? 0 : next]?.focus();
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

export function Board() {
  const view = useDesk((s) => s.view);
  const pending = useDesk((s) => s.pending);
  const prefs = useDesk((s) => s.prefs);
  const setPrefs = useDesk((s) => s.setPrefs);
  const loading = useDesk((s) => s.loading);
  const freshPending = useDesk((s) => s.pending.runRequested.includes("morning"));
  const [freshOpen, setFreshOpen] = useState(false);
  const tz = useTz();
  const today = useToday();
  const now = useNow(60_000);
  useBoardKeys();
  const withX = xOn(view);
  // With X switched off there's no platform filter: saved or edited X cards still show in their sections.
  const filter = withX ? prefs.platform : "all";
  const sections = useMemo(() => boardSections(view, today, tz, filter), [view, today, tz, filter]);
  // A set still being drafted (the run sends cards in batches): how far along it is.
  const drafting = useMemo(() => draftingProgress(view?.cards ?? [], today), [view, today]);

  if (!view) {
    return loading ? (
      <div className="space-y-3">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      </div>
    ) : (
      <Empty icon={<Inbox className="size-8" />} title="No desk yet" action={<Link to="/system" className="text-accent hover:underline">Open System</Link>}>
        The first pipeline run creates your desk. Start one from System, or wait for the morning schedule.
      </Empty>
    );
  }

  const delivery = view.delivery;
  const deliveredToday = delivery && delivery.local_date === today;
  const name = view.meta?.display_name ?? "";
  const next = view.meta?.next_delivery_local;
  const renderTiles = (cards: Card[]) => (
    <div className="grid gap-3 md:grid-cols-2">
      {cards.map((c) => (
        <CardTile key={c.id} card={c} pending={pending.cards.has(c.id)} />
      ))}
    </div>
  );
  const platforms: Platform[] = !withX ? ["linkedin"] : prefs.platform === "all" ? ["linkedin", "x"] : [prefs.platform];
  const todayCount = sections.today.linkedin.length + (withX ? sections.today.x.length : 0);

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted">{new Intl.DateTimeFormat("en-AU", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(now)}</p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">
            {greeting(tz, now)}
            {name ? `, ${name}` : ""}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted">
            <CalendarClock className="size-4" aria-hidden />
            {deliveredToday ? (
              <>
                Delivered {formatTime(delivery.delivered_at, tz)} · {delivery.counts?.linkedin ?? 0} LinkedIn{withX ? ` · ${delivery.counts?.x ?? 0} X` : ""}
                {delivery.degraded && <Badge tone="warn">Some drafts skipped (free-tier limits)</Badge>}
              </>
            ) : next ? (
              <>Next delivery around {formatTime(new Date(next), tz)}{localDateKey(new Date(next), tz) !== today ? " tomorrow" : ""}</>
            ) : (
              "No delivery yet today"
            )}
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Button size="sm" variant="secondary" icon={freshPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} onClick={() => setFreshOpen(true)} disabled={freshPending}>
            {freshPending ? "Getting fresh posts…" : "Get fresh posts"}
          </Button>
          <div className="flex items-center gap-2 text-[13px]" aria-label="Posted today">
            {onPlatforms(view).map((p) => (
              <span key={p} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2 py-1">
                <PlatformMark platform={p} className="size-4 text-[9px]" />
                {sections.postedToday[p] > 0 ? (
                  <span className="inline-flex items-center gap-1 text-ok">
                    <CheckCircle2 className="size-3.5" /> Posted
                  </span>
                ) : (
                  <span className="text-muted">Not yet</span>
                )}
              </span>
            ))}
          </div>
          {withX && (
            <Segmented
              label="Platform"
              value={prefs.platform}
              onChange={(v) => setPrefs({ platform: v })}
              items={[
                { value: "all", label: "All", count: sections.counts.all },
                { value: "linkedin", label: "LinkedIn", count: sections.counts.linkedin },
                { value: "x", label: "X", count: sections.counts.x },
              ]}
            />
          )}
        </div>
      </header>

      {sections.needsYou.length > 0 && (
        <Section id="sec-needs" title="Needs you" count={sections.needsYou.length} hint="Blocked or failed drafts from earlier days">
          {renderTiles(sections.needsYou)}
        </Section>
      )}

      <Section id="sec-today" title="Today's picks" count={todayCount} hint={<>Newest set first, ranked best first<span className="hidden lg:inline"> · press j / k to move, Enter to open</span></>}>
        {freshPending && !drafting && (
          <p role="status" className="mb-3 flex items-center gap-2 rounded-xl border border-accent/30 bg-accent-soft px-3 py-2 text-[13.5px] text-accent">
            <Loader2 className="size-4 shrink-0 animate-spin" /> Getting fresh posts: finding stories and ranking them. The first drafts appear here in a minute or two.
          </p>
        )}
        {drafting && (
          <p role="status" className="mb-3 flex items-center gap-2 rounded-xl border border-accent/30 bg-accent-soft px-3 py-2 text-[13.5px] text-accent">
            <Loader2 className="size-4 shrink-0 animate-spin" /> Drafting: {drafting.done} of {drafting.total} ready. The rest appear as they're done.
          </p>
        )}
        {todayCount === 0 ? (
          <Empty
            icon={<Sparkles className="size-7" />}
            title={deliveredToday ? "All of today's picks are handled" : "Today's picks haven't arrived yet"}
            action={
              <Button size="sm" variant="primary" icon={<Sparkles className="size-4" />} onClick={() => setFreshOpen(true)} disabled={freshPending}>
                Get fresh posts
              </Button>
            }
          >
            {deliveredToday ? "Nice. Want more? Get a fresh set now. Anything else still open is under This week." : "They arrive by about 6am, or get a fresh set now. You can also ask for any topic on the Requests page."}
          </Empty>
        ) : (
          <div className={platforms.length > 1 ? "grid gap-6 xl:grid-cols-2" : ""}>
            {platforms.map((p) => (
              <div key={p}>
                {platforms.length > 1 && (
                  <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-muted">
                    <PlatformMark platform={p} className="size-4 text-[9px]" /> {p === "linkedin" ? "LinkedIn" : "X"} · {sections.today[p].length}
                  </h3>
                )}
                {(() => {
                  const sets = todaySets(sections.today[p], today);
                  return sets.map((set) => (
                    <div key={set.key} className="mb-4 last:mb-0">
                      {sets.length > 1 && <SetLabel set={set} tz={tz} />}
                      <div className="grid gap-3">{set.cards.map((c) => <CardTile key={c.id} card={c} pending={pending.cards.has(c.id)} />)}</div>
                    </div>
                  ));
                })()}
              </div>
            ))}
          </div>
        )}
      </Section>

      {sections.inProgress.length > 0 && (
        <Section id="sec-progress" title="In progress" count={sections.inProgress.length} hint="Editing cards stay for 72 hours after your last change">
          {renderTiles(sections.inProgress)}
        </Section>
      )}

      <RunnerUps />

      {sections.saved.length > 0 && (
        <Section id="sec-saved" title="Saved for later" count={sections.saved.length} hint="They stay until you post or remove them">
          {renderTiles(sections.saved)}
        </Section>
      )}

      {sections.thisWeek.length > 0 && (
        <Section id="sec-week" title="This week" count={sections.thisWeek.length} hint="Interview questions, evergreen and request cards stay for a few days">
          {renderTiles(sections.thisWeek)}
        </Section>
      )}

      {sections.doneToday.length > 0 && (
        <Section id="sec-done" title="Done today" count={sections.doneToday.length}>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
            {sections.doneToday.map((c) => (
              <li key={c.id}>
                <Link to={`/card/${c.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
                  <PlatformMark platform={c.platform} className="size-4 text-[9px]" />
                  <span className="min-w-0 flex-1 truncate text-sm">{c.title}</span>
                  <span className="text-[12px] text-muted">{FORMAT_LABEL[c.format]}</span>
                  {c.status === "posted" ? <Badge tone="ok">Posted</Badge> : <Badge tone="neutral">{SKIP_REASONS.find((r) => r.value === c.skip?.reason)?.label ?? "Skipped"}</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <FreshPostsDialog open={freshOpen} onClose={() => setFreshOpen(false)} />

      <div className="mt-8 flex justify-center">
        <Link to="/requests">
          <Button variant="ghost" size="sm">
            Want something specific? Ask for any topic →
          </Button>
        </Link>
      </div>
    </div>
  );
}
