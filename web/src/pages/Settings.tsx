import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Download, LogOut, Save, Trash2 } from "lucide-react";
import type { Platform } from "@/types";
import { parseTerms } from "@/lib/guard";
import { navigate } from "@/lib/router";
import { keysWithPrefix, remove } from "@/lib/storage";
import { useDesk } from "@/state/store";
import { Badge } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { Panel } from "@/components/ui/Feedback";
import { Field, Input, Stepper, Textarea, Toggle } from "@/components/ui/Field";
import { Segmented } from "@/components/ui/Tabs";
import { listChats, deleteChat } from "@/lib/studio/chats";
import { StudioKeyPanel } from "@/pages/studio/KeyPanel";

type S = Record<string, any>;
const NAMES: Record<Platform, string> = { linkedin: "LinkedIn", x: "X" };

function Section({ id, title, description, children, onSave, dirty, pending }: { id: string; title: string; description?: ReactNode; children: ReactNode; onSave?: () => void; dirty?: boolean; pending?: boolean }) {
  return (
    <Panel
      title={
        <span id={id} className="flex items-center gap-2">
          {title}
          {pending && <Badge tone="neutral">Applies on the next run</Badge>}
        </span>
      }
      description={description}
      actions={
        onSave && (
          <Button size="sm" variant="primary" icon={<Save className="size-4" />} onClick={onSave} disabled={!dirty}>
            Save
          </Button>
        )
      }
    >
      {children}
    </Panel>
  );
}

function useDraft<T>(initial: T): [T, (v: T) => void, boolean, () => void] {
  const [value, setValue] = useState<T>(initial);
  const key = JSON.stringify(initial);
  useEffect(() => setValue(initial), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return [value, setValue, JSON.stringify(value) !== key, () => setValue(initial)];
}

function NumberField({ label, value, onChange, min, max, step = 1, hint, id }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; hint?: string; id: string }) {
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <Input id={id} type="number" value={Number.isFinite(value) ? value : ""} min={min} max={max} step={step} onChange={(e) => onChange(Number(e.target.value))} className="w-32" />
    </Field>
  );
}

function ProfileSection({ settings }: { settings: S }) {
  const act = useDesk((s) => s.act);
  const pending = useDesk((s) => s.pending.profile);
  const [text, setText, dirty] = useDraft<string>(settings.profile ?? "");
  return (
    <Section id="profile" title="Profile" description="The only facts about you the drafter may use. Never name your employer, clients or colleagues here." onSave={() => act({ type: "profile.update", text }, { toast: "Profile saved." })} dirty={dirty} pending={pending}>
      <Textarea aria-label="Profile" value={text} onChange={(e) => setText(e.target.value)} minRows={8} className="font-mono text-[13px]" />
    </Section>
  );
}

function VolumeSection({ settings }: { settings: S }) {
  const act = useDesk((s) => s.act);
  const pending = useDesk((s) => s.pending.settings);
  const initial = useMemo(
    () => ({
      li: { ...settings.platforms?.linkedin },
      x: { ...settings.platforms?.x },
      earliest: settings.delivery?.earliest_local_time ?? "04:00",
    }),
    [settings],
  );
  const [v, setV, dirty] = useDraft(initial);
  const save = () =>
    act(
      {
        type: "settings.update",
        patch: {
          platforms: {
            linkedin: { enabled: v.li.enabled, slots: v.li.slots, min_slots: Math.min(v.li.min_slots, v.li.slots), max_interview_per_day: v.li.max_interview_per_day },
            x: {
              enabled: v.x.enabled,
              slots: v.x.slots,
              min_slots: Math.min(v.x.min_slots, v.x.slots),
              max_interview_per_day: v.x.max_interview_per_day,
              reply_slots: v.x.reply_slots,
              reply_until_followers: v.x.reply_until_followers,
              premium: v.x.premium,
            },
          },
          delivery: { earliest_local_time: v.earliest },
        },
      },
      { toast: "Saved. The next delivery uses it." },
    );
  return (
    <Section id="volume" title="Volume and schedule" description="How many cards arrive each morning. Cutting LinkedIn to 4–5 posts a week is the fallback before quality drops." onSave={save} dirty={dirty} pending={pending}>
      <div className="grid gap-6 md:grid-cols-2">
        {(["li", "x"] as const).map((k) => {
          const p = v[k];
          const set = (patch: S) => setV({ ...v, [k]: { ...p, ...patch } });
          return (
            <div key={k} className="space-y-3">
              {k === "li" ? (
                <Toggle checked={!!p.enabled} onChange={(b) => set({ enabled: b })} label="LinkedIn cards" />
              ) : (
                <Toggle
                  checked={!!p.enabled}
                  onChange={(b) => set({ enabled: b })}
                  label="Post to X"
                  description="Off: no X cards, X scout, editor or writer, and no X searches. Your past X posts stay in History and Insights."
                />
              )}
              {(k === "li" || p.enabled) && <div className="grid grid-cols-2 gap-3">
                <NumberField id={`${k}-slots`} label="Cards per morning" value={p.slots} min={1} max={k === "li" ? 12 : 10} onChange={(n) => set({ slots: n })} />
                <NumberField id={`${k}-min`} label="Minimum when quota is short" value={p.min_slots} min={1} max={p.slots} onChange={(n) => set({ min_slots: n })} />
                <NumberField id={`${k}-int`} label="Needs-input cards per day" value={p.max_interview_per_day} min={0} max={3} onChange={(n) => set({ max_interview_per_day: n })} />
                {k === "x" && <NumberField id="x-reply" label="Reply-angle slots" value={p.reply_slots} min={0} max={6} onChange={(n) => set({ reply_slots: n })} />}
              </div>}
              {k === "x" && !!p.enabled && (
                <>
                  <NumberField id="x-until" label="Reply angles until followers reach" value={p.reply_until_followers} min={0} onChange={(n) => set({ reply_until_followers: n })} />
                  <Toggle checked={!!p.premium} onChange={(b) => set({ premium: b })} label="X Premium" description="Allows posts longer than 280 characters." />
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-5 border-t border-border pt-4">
        <Field label="Deliver from (Melbourne time)" htmlFor="earliest" hint="The morning run delivers on or after this time. Runs start at about 1:10am AEST (2:10am AEDT), with catch-up runs later in the night in case GitHub starts one late.">
          <Input id="earliest" type="time" value={v.earliest} onChange={(e) => setV({ ...v, earliest: e.target.value })} className="w-32" />
        </Field>
      </div>
    </Section>
  );
}

function HashtagsSection({ settings }: { settings: S }) {
  const act = useDesk((s) => s.act);
  const pending = useDesk((s) => s.pending.settings);
  const initial = useMemo(
    () => ({
      enabled: settings.hashtags?.enabled ?? true,
      linkedin: { min: settings.hashtags?.linkedin?.min ?? 3, max: settings.hashtags?.linkedin?.max ?? 5 },
      x: { min: settings.hashtags?.x?.min ?? 0, max: settings.hashtags?.x?.max ?? 2 },
      readers: ((settings.hashtags?.readers?.linkedin as string[] | undefined) ?? []).join(", "),
    }),
    [settings],
  );
  const [v, setV, dirty] = useDraft(initial);
  const save = () =>
    act(
      {
        type: "settings.update",
        patch: {
          hashtags: {
            enabled: v.enabled,
            linkedin: { min: Math.min(v.linkedin.min, v.linkedin.max), max: v.linkedin.max },
            x: { min: Math.min(v.x.min, v.x.max), max: v.x.max },
            readers: { linkedin: readerTags(v.readers) },
          },
        },
      },
      { toast: "Saved. New drafts use it." },
    );
  return (
    <Section
      id="hashtags"
      title="Hashtags"
      description="Suggested with every draft as chips under the editor: keep, drop or add your own, and the ones you keep are added at the end when you copy or open the app. The system learns which ones you keep."
      onSave={save}
      dirty={dirty}
      pending={pending}
    >
      <div className="space-y-4">
        <Toggle checked={v.enabled} onChange={(b) => setV({ ...v, enabled: b })} label="Suggest hashtags" />
        {v.enabled && (
          <div className="grid gap-6 md:grid-cols-2">
            {(["linkedin", "x"] as const).map((p) => (
              <div key={p} className="grid grid-cols-2 gap-3">
                <NumberField id={`tags-${p}-min`} label={`${NAMES[p]}: at least`} value={v[p].min} min={0} max={10} onChange={(n) => setV({ ...v, [p]: { ...v[p], min: n } })} />
                <NumberField id={`tags-${p}-max`} label="at most" value={v[p].max} min={0} max={10} onChange={(n) => setV({ ...v, [p]: { ...v[p], max: n } })} />
              </div>
            ))}
          </div>
        )}
        {v.enabled && (
          <Field
            label="LinkedIn: tags your readers follow"
            htmlFor="tags-readers"
            hint="One of these goes on each LinkedIn post alongside its AI and automation tags, never instead of them. Comma-separated; empty for none."
          >
            <Input id="tags-readers" value={v.readers} onChange={(e) => setV({ ...v, readers: e.target.value })} placeholder="#SoftwareEngineering, #MachineLearning" />
          </Field>
        )}
      </div>
    </Section>
  );
}

/** "#a, b ,#c" → ["#a", "#b", "#c"] (at most eight). */
export function readerTags(text: string): string[] {
  return text
    .split(/[,\s]+/)
    .map((t) => t.trim().replace(/^#*/, ""))
    .filter((t) => /^\w{2,40}$/.test(t))
    .map((t) => `#${t}`)
    .slice(0, 8);
}

const WINDOW = /^((?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d)?$/;

function PostingSection({ settings }: { settings: S }) {
  const act = useDesk((s) => s.act);
  const pending = useDesk((s) => s.pending.settings);
  const initial = useMemo(() => ({ linkedin: settings.posting?.linkedin?.window ?? "", x: settings.posting?.x?.window ?? "" }), [settings]);
  const [v, setV, dirty] = useDraft(initial);
  const valid = WINDOW.test(v.linkedin.trim()) && WINDOW.test(v.x.trim());
  const save = () => act({ type: "settings.update", patch: { posting: { linkedin: { window: v.linkedin.trim() }, x: { window: v.x.trim() } } } }, { toast: "Saved. The cards show it, and the review checks it." });
  return (
    <Section
      id="posting"
      title="When to post"
      description="A window in your time, shown on each card under the buttons. The performance review compares posts that went out inside it with the rest. LinkedIn's 2–4pm is a test from your analytics: the afternoon in Melbourne is the morning in Delhi."
      onSave={valid ? save : undefined}
      dirty={dirty && valid}
      pending={pending}
    >
      <div className="grid gap-4 md:grid-cols-2">
        {(["linkedin", "x"] as const).map((p) => (
          <Field key={p} label={`${NAMES[p]}: post between`} htmlFor={`window-${p}`} hint="Like 14:00-16:00; empty for none." error={WINDOW.test(v[p].trim()) ? null : "Use hh:mm-hh:mm, like 14:00-16:00"}>
            <Input id={`window-${p}`} value={v[p]} onChange={(e) => setV({ ...v, [p]: e.target.value })} placeholder="14:00-16:00" />
          </Field>
        ))}
      </div>
    </Section>
  );
}

function WritingSection({ settings }: { settings: S }) {
  const act = useDesk((s) => s.act);
  const pending = useDesk((s) => s.pending.settings);
  const initial = useMemo(
    () => ({ editor: settings.drafting?.editor_pass ?? true, perRun: settings.drafting?.editor_max_per_run ?? 12 }),
    [settings],
  );
  const [v, setV, dirty] = useDraft(initial);
  return (
    <Section
      id="writing"
      title="Writing"
      description="Drafts are written to avoid what gives AI writing away: “it's not X, it's Y”, “Here's why:”, em dashes, emoji bullets, filler, same-length sentences. A draft that still has some gets one more model call that rewrites only those sentences, and the new version is kept only if it has fewer and passes every check. The card's Details say what it fixed."
      onSave={() => act({ type: "settings.update", patch: { drafting: { editor_pass: v.editor, editor_max_per_run: v.perRun } } }, { toast: "Saved. New drafts use it." })}
      dirty={dirty}
      pending={pending}
    >
      <div className="space-y-4">
        <Toggle checked={v.editor} onChange={(b) => setV({ ...v, editor: b })} label="Editor pass for drafts that sound like AI" />
        {v.editor && (
          <div className="max-w-xs">
            <NumberField id="editor-per-run" label="At most per run" value={v.perRun} min={0} max={40} onChange={(n) => setV({ ...v, perRun: n })} />
          </div>
        )}
      </div>
    </Section>
  );
}

function VisualsSection({ settings }: { settings: S }) {
  const act = useDesk((s) => s.act);
  const pending = useDesk((s) => s.pending.settings);
  const initial = useMemo(
    () => ({
      enabled: settings.visuals?.enabled ?? true,
      name_linkedin: settings.visuals?.name_linkedin ?? "",
      name_x: settings.visuals?.name_x ?? "",
      accent: settings.visuals?.accent ?? "#4F46E5",
    }),
    [settings],
  );
  const [v, setV, dirty] = useDraft(initial);
  const accentOk = /^#[0-9a-fA-F]{6}$/.test(v.accent);
  return (
    <Section
      id="visuals"
      title="Visuals"
      description="Carousels, flowcharts, comparisons, lists, big numbers and quote cards, written from the post and drawn in the desk: every word can be edited. AI pictures are set below."
      onSave={() => accentOk && act({ type: "settings.update", patch: { visuals: { ...v, name_linkedin: v.name_linkedin.trim(), name_x: v.name_x.trim() } } }, { toast: "Saved." })}
      dirty={dirty && accentOk}
      pending={pending}
    >
      <div className="space-y-4">
        <Toggle checked={v.enabled} onChange={(b) => setV({ ...v, enabled: b })} label="Offer visuals on cards" />
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Name on LinkedIn images" htmlFor="vis-li" hint="Empty: your display name.">
            <Input id="vis-li" value={v.name_linkedin} onChange={(e) => setV({ ...v, name_linkedin: e.target.value })} maxLength={60} placeholder="Ankit" />
          </Field>
          <Field label="Name on X images" htmlFor="vis-x" hint="For example your @handle.">
            <Input id="vis-x" value={v.name_x} onChange={(e) => setV({ ...v, name_x: e.target.value })} maxLength={60} placeholder="@yourhandle" />
          </Field>
          <Field label="Accent colour" htmlFor="vis-accent" error={accentOk ? undefined : "Use a colour like #4F46E5."}>
            <div className="flex items-center gap-2">
              <input type="color" aria-label="Pick the accent colour" value={accentOk ? v.accent : "#4F46E5"} onChange={(e) => setV({ ...v, accent: e.target.value })} className="h-9 w-12 cursor-pointer rounded border border-border bg-surface" />
              <Input id="vis-accent" value={v.accent} onChange={(e) => setV({ ...v, accent: e.target.value })} className="w-32" maxLength={7} />
            </div>
          </Field>
        </div>
      </div>
    </Section>
  );
}

/** AI images: an illustration for a post, or a picture behind a carousel cover, big number or quote card. */
function ImagesSection({ settings }: { settings: S }) {
  const act = useDesk((s) => s.act);
  const pending = useDesk((s) => s.pending.settings);
  const status = useDesk((s) => s.view?.images);
  const initial = useMemo(() => ({ enabled: settings.images?.enabled ?? true, daily_limit: settings.images?.daily_limit ?? 20 }), [settings]);
  const [v, setV, dirty] = useDraft(initial);
  const services = status?.providers ?? [];
  return (
    <Section
      id="images"
      title="AI images"
      description="Pictures from an image model, never words: the desk draws every word on top. Cloudflare's free allowance covers about 60 a day."
      onSave={() => act({ type: "settings.update", patch: { images: v } }, { toast: "Saved." })}
      dirty={dirty}
      pending={pending}
    >
      <div className="space-y-4">
        <p className="text-[13px] text-muted">
          {services.length
            ? `Image service${services.length > 1 ? "s" : ""}: ${services.join(", ")} · ${status?.used_today ?? 0} of ${status?.daily_limit ?? v.daily_limit} used today (UTC).`
            : "No image service is set up. Add the free CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN secrets (docs/SETUP.md, “AI images”), then run the doctor from System."}
          {status?.last_error ? ` Last problem: ${status.last_error}.` : ""}
        </p>
        <Toggle checked={v.enabled} onChange={(b) => setV({ ...v, enabled: b })} label="Offer AI images and backgrounds" />
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm">At most</span>
          <Stepper value={v.daily_limit} onChange={(n) => setV({ ...v, daily_limit: n })} min={0} max={100} label="images a day" />
          <span className="text-sm text-muted">images a day</span>
        </div>
      </div>
    </Section>
  );
}

function StrategySection({ settings }: { settings: S }) {
  const act = useDesk((s) => s.act);
  const pending = useDesk((s) => s.pending.settings);
  const initial = useMemo(() => {
    const out: Record<string, Record<string, number>> = {};
    for (const p of ["linkedin", "x"]) {
      out[p] = Object.fromEntries(Object.entries((settings.strategy?.[p] ?? {}) as S).map(([k, v]) => [k, Math.round((v.weight ?? 0) * 100)]));
    }
    return out;
  }, [settings]);
  const [w, setW, dirty] = useDraft(initial);
  // Lanes of a platform that's switched off (X, since 1 Dec 2026) aren't shown or saved.
  const shown = (["linkedin", "x"] as const).filter((p) => settings.platforms?.[p]?.enabled !== false);
  const save = () => {
    const patch: S = { strategy: {} };
    for (const p of shown) {
      const total = Object.values(w[p]).reduce((a, b) => a + b, 0) || 1;
      patch.strategy[p] = Object.fromEntries(Object.entries(w[p]).map(([k, v]) => [k, { weight: Math.round((v / total) * 1000) / 1000 }]));
    }
    act({ type: "settings.update", patch }, { toast: "Starting weights saved. The learner keeps adjusting the mix from what you pick." });
  };
  return (
    <Section id="strategy" title="Pillars and lanes" description="Starting weights for the mix. They're priors: the learner moves the actual mix with evidence. Weights are normalised to 100%." onSave={save} dirty={dirty} pending={pending}>
      <div className={shown.length > 1 ? "grid gap-6 md:grid-cols-2" : "grid gap-6"}>
        {shown.map((p) => {
          const total = Object.values(w[p] ?? {}).reduce((a, b) => a + b, 0) || 1;
          return (
            <div key={p}>
              <div className="mb-2 text-[13px] font-semibold text-muted">{NAMES[p]}</div>
              <ul className="space-y-2">
                {Object.entries((settings.strategy?.[p] ?? {}) as S).map(([k, pillar]) => (
                  <li key={k} className="flex items-center gap-3">
                    <label htmlFor={`w-${p}-${k}`} className="min-w-0 flex-1 text-[13.5px]">
                      {pillar.label}
                      <span className="block text-[12px] text-muted">
                        {[
                          pillar.mode === "interview" ? "Interview mode" : "Drafted from sources",
                          pillar.min_per_day ? `at least ${pillar.min_per_day} a day` : "",
                          pillar.take === "his" ? "news without a take: you add yours" : "",
                        ].filter(Boolean).join(" · ")}
                      </span>
                    </label>
                    <Input id={`w-${p}-${k}`} type="number" min={0} max={100} value={w[p]?.[k] ?? 0} onChange={(e) => setW({ ...w, [p]: { ...w[p], [k]: Math.max(0, Number(e.target.value)) } })} className="w-20" />
                    <span className="w-12 text-right text-[12px] text-muted tabular-nums">{Math.round(((w[p]?.[k] ?? 0) / total) * 100)}%</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

function RewardsSection({ settings }: { settings: S }) {
  const act = useDesk((s) => s.act);
  const pending = useDesk((s) => s.pending.settings);
  const labels: Record<string, string> = {
    followers_gained: "Followers gained",
    profile_views: "Profile views",
    comments: "Comments / replies",
    reposts: "Reposts (+ sends)",
    impressions: "Impressions / views",
    reactions: "Reactions / likes",
  };
  const initial = useMemo(() => {
    const out: Record<string, Record<string, number>> = {};
    for (const p of ["linkedin", "x"]) out[p] = Object.fromEntries(Object.entries((settings.rewards?.[p] ?? {}) as Record<string, number>).map(([k, v]) => [k, Math.round(v * 100)]));
    return out;
  }, [settings]);
  const [w, setW, dirty] = useDraft(initial);
  const save = () => {
    const patch: S = { rewards: {} };
    for (const p of ["linkedin", "x"]) {
      const total = Object.values(w[p]).reduce((a, b) => a + b, 0) || 1;
      patch.rewards[p] = Object.fromEntries(Object.entries(w[p]).map(([k, v]) => [k, Math.round((v / total) * 1000) / 1000]));
    }
    act({ type: "settings.update", patch }, { toast: "Reward weights saved." });
  };
  return (
    <Section id="rewards" title="Reward weights" description="How a post's result is scored, relative to your own median. Yours to change: the learner never changes these." onSave={save} dirty={dirty} pending={pending}>
      <div className="grid gap-6 md:grid-cols-2">
        {(["linkedin", "x"] as const).map((p) => (
          <div key={p}>
            <div className="mb-2 text-[13px] font-semibold text-muted">{NAMES[p]}</div>
            <ul className="space-y-2">
              {Object.keys(w[p] ?? {}).map((k) => (
                <li key={k} className="flex items-center gap-3">
                  <label htmlFor={`r-${p}-${k}`} className="flex-1 text-[13.5px]">
                    {labels[k] ?? k}
                  </label>
                  <Input id={`r-${p}-${k}`} type="number" min={0} max={100} value={w[p][k]} onChange={(e) => setW({ ...w, [p]: { ...w[p], [k]: Math.max(0, Number(e.target.value)) } })} className="w-20" />
                  <span className="w-6 text-[12px] text-muted">%</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Section>
  );
}

function LearningSection({ settings }: { settings: S }) {
  const act = useDesk((s) => s.act);
  const pending = useDesk((s) => s.pending.settings);
  const initial = useMemo(() => ({ explore: Math.round((settings.learning?.explore_rate ?? 0.2) * 100), half: settings.learning?.half_life_days ?? 42, frozen: !!settings.learning?.frozen }), [settings]);
  const [v, setV, dirty] = useDraft(initial);
  return (
    <Section
      id="learning"
      title="Learning"
      description="Exploration keeps testing new mixes; the half-life decides how fast old results fade."
      onSave={() => act({ type: "settings.update", patch: { learning: { explore_rate: v.explore / 100, half_life_days: v.half, frozen: v.frozen } } }, { toast: "Learning settings saved." })}
      dirty={dirty}
      pending={pending}
    >
      <div className="flex flex-wrap gap-6">
        <NumberField id="explore" label="Exploration (% of slots)" value={v.explore} min={0} max={80} onChange={(n) => setV({ ...v, explore: n })} />
        <NumberField id="half" label="Half-life (days)" value={v.half} min={3} max={365} onChange={(n) => setV({ ...v, half: n })} />
      </div>
      <div className="mt-4 max-w-md">
        <Toggle checked={v.frozen} onChange={(b) => setV({ ...v, frozen: b })} label="Freeze learning" description="Keeps the current mix while you review the playbook by hand (the fallback if learning overfits)." />
      </div>
    </Section>
  );
}

function ModelsSection({ settings }: { settings: S }) {
  const act = useDesk((s) => s.act);
  const pending = useDesk((s) => s.pending.settings);
  const providers = (settings.llm?.providers ?? {}) as S;
  const initial = useMemo(
    () => ({
      route: [...((settings.llm?.routes?.draft ?? []) as string[])],
      cap: settings.llm?.daily_cap ?? 100,
      models: Object.fromEntries(Object.entries(providers).map(([k, p]) => [k, p.model as string])),
    }),
    [settings, providers],
  );
  const [v, setV, dirty] = useDraft(initial);
  const move = (i: number, d: -1 | 1) => {
    const r = [...v.route];
    const j = i + d;
    if (j < 0 || j >= r.length) return;
    [r[i], r[j]] = [r[j], r[i]];
    setV({ ...v, route: r });
  };
  const save = () => {
    const modelPatch = Object.fromEntries(Object.entries(v.models).filter(([k, m]) => m && m !== providers[k]?.model).map(([k, m]) => [k, { model: m }]));
    act({ type: "settings.update", patch: { llm: { daily_cap: v.cap, routes: { draft: v.route }, ...(Object.keys(modelPatch).length ? { providers: modelPatch } : {}) } } }, { toast: "Model settings saved." });
  };
  return (
    <Section id="models" title="Models" description="Free providers are tried in order; when one hits its daily quota or fails, the next takes over. “auto:flash” and “auto:flash-lite” pick the newest Gemini models your key can use, so retired models don't break anything. Switching the drafter to a paid model is a change here." onSave={save} dirty={dirty} pending={pending}>
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <div className="mb-2 text-[13px] font-semibold">Drafting order</div>
          <ol className="space-y-1.5">
            {v.route.map((name, i) => (
              <li key={name} className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-[13px]">
                <span className="w-5 text-muted tabular-nums">{i + 1}.</span>
                <span className="flex-1">
                  {name} <span className="text-muted">· {providers[name]?.model}</span>
                </span>
                {!providers[name]?.trains_on_inputs && <Badge tone="ok">No training on prompts</Badge>}
                <IconButton size="sm" label="Move up" icon={<ArrowUp className="size-4" />} onClick={() => move(i, -1)} disabled={i === 0} />
                <IconButton size="sm" label="Move down" icon={<ArrowDown className="size-4" />} onClick={() => move(i, 1)} disabled={i === v.route.length - 1} />
              </li>
            ))}
          </ol>
          <div className="mt-4">
            <NumberField id="cap" label="Daily call cap (all providers)" value={v.cap} min={0} max={2000} onChange={(n) => setV({ ...v, cap: n })} />
          </div>
        </div>
        <div>
          <div className="mb-2 text-[13px] font-semibold">Model per provider</div>
          <ul className="space-y-2">
            {Object.entries(providers).map(([k, p]) => (
              <li key={k} className="grid grid-cols-[7rem_1fr] items-center gap-2">
                <label htmlFor={`model-${k}`} className="text-[13px] text-muted">
                  {k}
                </label>
                <Input id={`model-${k}`} value={v.models[k] ?? ""} onChange={(e) => setV({ ...v, models: { ...v.models, [k]: e.target.value } })} className="h-9" aria-describedby={`key-${k}`} />
                <span id={`key-${k}`} className="col-start-2 -mt-1 text-[11.5px] text-faint">
                  key: {p.api_key_env || "none"} · {p.daily_limit}/day
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}

function WatchlistSection({ settings }: { settings: S }) {
  const act = useDesk((s) => s.act);
  const pending = useDesk((s) => s.pending.settings);
  const initial = useMemo(() => Object.fromEntries(Object.entries((settings.watchlist ?? {}) as Record<string, string[]>).map(([k, v]) => [k, v.join(", ")])), [settings]);
  const [v, setV, dirty] = useDraft<Record<string, string>>(initial);
  const save = () => {
    const patch = Object.fromEntries(Object.entries(v).map(([k, s]) => [k, s.split(/[\s,]+/).map((h) => h.replace(/^@/, "").trim()).filter(Boolean)]));
    act({ type: "settings.update", patch: { watchlist: patch } }, { toast: "Watchlist saved." });
  };
  return (
    <Section id="watchlist" title="X watchlist" description="Large accounts likely to post about the day's biggest news. Reply cards link to a live X search of their posts." onSave={save} dirty={dirty} pending={pending}>
      <div className="grid gap-4 md:grid-cols-2">
        {Object.keys(v).map((lane) => (
          <Field key={lane} label={lane[0].toUpperCase() + lane.slice(1)} htmlFor={`wl-${lane}`}>
            <Textarea id={`wl-${lane}`} value={v[lane]} onChange={(e) => setV({ ...v, [lane]: e.target.value })} minRows={2} placeholder="handle, handle, …" />
          </Field>
        ))}
      </div>
    </Section>
  );
}

function GuardSection() {
  const raw = useDesk((s) => s.guardTerms);
  const setRaw = useDesk((s) => s.setGuardTerms);
  const [v, setV] = useState(raw);
  const terms = parseTerms(v);
  return (
    <Section id="guard" title="Guard terms (this device only)" description="Employer, clients, internal system names, colleagues. Checked live while you edit. Stored only in this browser, never uploaded. The pipeline uses your PBS_BLOCKLIST secret.">
      <Textarea aria-label="Guard terms, one per line" value={v} onChange={(e) => setV(e.target.value)} minRows={4} placeholder="One term per line" className="font-mono text-[13px]" />
      <div className="mt-3 flex items-center justify-between">
        <span className="text-[12.5px] text-muted">{terms.length} term(s)</span>
        <Button size="sm" variant="primary" onClick={() => setRaw(v)} disabled={v === raw}>
          Save on this device
        </Button>
      </div>
    </Section>
  );
}

function StudioSection() {
  const toast = useDesk((s) => s.toast);
  const clear = async () => {
    const chats = await listChats();
    if (!chats.length) return toast("info", "There are no Studio chats on this device.");
    if (!window.confirm(`Delete all ${chats.length} Studio chat(s) from this device? Posts you saved to the board stay.`)) return;
    for (const c of chats) await deleteChat(c.id);
    toast("ok", "Studio chats deleted from this device.");
  };
  return (
    <Section id="studio" title="Studio (this device only)" description="The Studio chats with Gemini straight from this device: it needs its own free Gemini key, stored only in this browser.">
      <StudioKeyPanel />
      <div className="mt-3">
        <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => void clear()}>
          Delete all Studio chats
        </Button>
      </div>
    </Section>
  );
}

function ConnectionSection() {
  const conn = useDesk((s) => s.connection);
  const disconnect = useDesk((s) => s.disconnect);
  const view = useDesk((s) => s.view);
  const clearOutbox = useDesk((s) => s.clearOutbox);
  const outbox = useDesk((s) => s.outbox);
  const toast = useDesk((s) => s.toast);
  const download = () => {
    const blob = new Blob([JSON.stringify(view, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `pbs-desk-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const clearDrafts = () => {
    for (const k of keysWithPrefix("pbs.work.")) remove(k);
    for (const k of keysWithPrefix("pbs.answers.")) remove(k);
    toast("ok", "Local drafts cleared.");
  };
  return (
    <Section id="connection" title="Connection and data">
      {conn?.mode === "github" ? (
        <dl className="grid grid-cols-[9rem_1fr] gap-y-1.5 text-[13.5px]">
          <dt className="text-muted">Data repo</dt>
          <dd>
            {conn.dataRepo} <span className="text-muted">({conn.dataBranch})</span>
          </dd>
          <dt className="text-muted">Pipeline</dt>
          <dd>
            {conn.codeRepo} · {conn.workflow} <span className="text-muted">({conn.codeRef})</span>
          </dd>
          <dt className="text-muted">Token</dt>
          <dd>•••• {conn.token.slice(-4)} (stored in this browser)</dd>
          <dt className="text-muted">Device</dt>
          <dd>{conn.device}</dd>
        </dl>
      ) : (
        <p className="text-[13.5px] text-muted">Demo mode: nothing is connected.</p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => navigate("/connect")}>{conn?.mode === "github" ? "Change connection" : "Connect"}</Button>
        <Button icon={<Download className="size-4" />} onClick={download} disabled={!view}>
          Download desk data
        </Button>
        <Button variant="ghost" onClick={clearDrafts}>
          Clear local drafts
        </Button>
        {outbox.length > 0 && (
          <Button
            variant="ghost"
            onClick={() => {
              if (window.confirm(`Discard ${outbox.length} unsynced change(s)?`)) clearOutbox();
            }}
          >
            Discard unsynced changes ({outbox.length})
          </Button>
        )}
        {conn?.mode === "github" && (
          <Button
            variant="danger"
            icon={<LogOut className="size-4" />}
            onClick={() => {
              if (window.confirm("Forget the token on this device? Unsynced changes stay queued until you reconnect.")) {
                disconnect();
                navigate("/connect");
              }
            }}
          >
            Forget token
          </Button>
        )}
      </div>
    </Section>
  );
}

function AppearanceSection() {
  const prefs = useDesk((s) => s.prefs);
  const setPrefs = useDesk((s) => s.setPrefs);
  return (
    <Section id="appearance" title="Appearance">
      <Segmented
        label="Theme"
        value={prefs.theme}
        onChange={(t) => setPrefs({ theme: t })}
        items={[
          { value: "system", label: "System" },
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
        ]}
      />
    </Section>
  );
}

export function Settings() {
  const settings = useDesk((s) => s.view?.settings) as S | undefined;
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted">Changes are validated by the pipeline; an invalid one is rejected with the reason on the System page.</p>
      </header>
      {settings ? (
        <>
          <ProfileSection settings={settings} />
          <VolumeSection settings={settings} />
          <HashtagsSection settings={settings} />
          <PostingSection settings={settings} />
          <WritingSection settings={settings} />
          <VisualsSection settings={settings} />
          <ImagesSection settings={settings} />
          <StrategySection settings={settings} />
          <RewardsSection settings={settings} />
          <LearningSection settings={settings} />
          <ModelsSection settings={settings} />
          <WatchlistSection settings={settings} />
        </>
      ) : (
        <p className="text-sm text-muted">Pipeline settings appear after the first run.</p>
      )}
      <GuardSection />
      <StudioSection />
      <AppearanceSection />
      <ConnectionSection />
    </div>
  );
}
