// Experiment design support (draft).
//
// Reads an experiment design published in the result pool as an object of its own
// (`kind: "ExperimentDesign"`, name `pl7.app/design`, one per design) and turns the user's choices
// into an analysis plan that the workflow computes. The object files its tensors under four
// sections by type and keeps every name in `labels`.
//
// Everything here is pure: it reads a design and the user's choices, and calls nothing that
// needs a render ctx, so it can be unit-tested and reused by the UI.
//
// The published shapes and the names they are filed under belong to the SDK, so this block and
// Samples & Data hold one definition between them rather than a copy each.
import {
  createGlobalPObjectId,
  designAnalyses,
  designGroupName,
  designPositionKey,
  designTensor,
  designTensorKeys,
  designTensorLabel,
  type DesignLabelColumn,
  type DesignPanel,
  type DesignPanelArm,
  type DesignPartition,
  type DesignPosition,
  type DesignRecurrence,
  type DesignTensorLabel,
  type DesignTrajectory,
  type ExperimentDesignData,
  type GlobalPObjectId,
  type PlRef,
} from "@platforma-sdk/model";

export type { ExperimentDesignData };

/** What a design says about samples; its labels only name them. */
export type DesignTensors = Omit<ExperimentDesignData, "schemaVersion" | "labels">;

export type Position = DesignPosition;

/** A tensor as this block works with it: structure, plus the label looked up for it. */
type TensorBase = { label?: TensorLabel };

export type TrajectoryTensor = TensorBase & { type: "trajectory" } & DesignTrajectory;
export type PartitionTensor = TensorBase & { type: "partition" } & DesignPartition;
export type RecurrenceTensor = TensorBase & { type: "recurrence" } & DesignRecurrence;
/** `material` is the material the arm was cut from, as `anchor.material` is. */
export type PanelArm = DesignPanelArm;
export type PanelTensor = TensorBase & { type: "panel" } & DesignPanel;
export type Tensor = TrajectoryTensor | PartitionTensor | RecurrenceTensor | PanelTensor;

/** One label column set: the metadata columns read together, one value tuple per group
 *  (null for a group with no reads). */
export type LabelColumn = DesignLabelColumn;
/** STEP 3 label of a tensor. Groups are its positions; for a panel, its arms. */
export type TensorLabel = DesignTensorLabel;

/**
 * What tells one design from another: its address in the result pool. The id the publisher files
 * a design under is unique only inside that block, so two blocks can publish the same one.
 */
export function designIdOf(ref: PlRef): GlobalPObjectId {
  return createGlobalPObjectId(ref.blockId, ref.name);
}

export type Design = {
  /** See {@link designIdOf}. */
  designId: GlobalPObjectId;
  name: string;
  tensors: Record<string, Tensor>;
  /** By tensor id; empty when the design has no labels. */
  labels: Record<string, TensorLabel>;
  /** As published, for the SDK readers that work on the sections rather than this flat map. */
  data: ExperimentDesignData;
};

/**
 * One published design, flattened into the map the rest of this file works with. The type a
 * section gave is carried on each tensor, so no id is ever parsed. The SDK's `getData` has
 * already rejected a schema version it does not know.
 */
export function readDesign(
  data: ExperimentDesignData | undefined,
  designId: GlobalPObjectId,
  name: string,
): Design | undefined {
  if (data === undefined) return undefined;
  const design: Design = { designId, name, tensors: {}, labels: {}, data };
  for (const key of designTensorKeys(data)) {
    const tensor = designTensor(data, key);
    if (tensor === undefined) continue;
    // this block keys its map by the tensor's own id; a design has one recurrence and so
    // gives it none
    const at = key.type === "recurrence" ? "recurrence" : key.tensor;
    const label = designTensorLabel(data, key);
    design.tensors[at] = label ? { ...tensor, label } : tensor;
    if (label) design.labels[at] = label;
  }
  return design;
}

/** Name of group `i` of a tensor, as every block that reads a design names it. */
export const groupName = designGroupName;

/** Display names for one design, from its labels; sample labels where there are none. */
export class Names {
  private byPos = new Map<string, string>();
  private byStep = new Map<string, string>();
  private pieces = new Map<string, Map<string, string>>(); // partition id -> position key -> name
  private ids = new Map<Tensor, string>();
  readonly derived: boolean;

  constructor(
    private design: Design,
    private sampleLabel: Labeler,
  ) {
    this.derived = Object.keys(design.labels).length > 0;
    const entries = Object.entries(design.tensors);
    for (const [id, t] of entries) this.ids.set(t, id);
    for (const [id, t] of entries) {
      if (t.type !== "partition") continue;
      const m = new Map<string, string>();
      t.positions.forEach((p, i) => {
        const n = groupName(design.labels[id], i);
        if (n && p.length) m.set(posKey(p), n);
      });
      this.pieces.set(id, m);
    }
    // A position is named by the first trajectory that holds it, plus its piece when it is
    // one; positions only in a partition by their piece.
    for (const [id, t] of entries) {
      if (t.type !== "trajectory") continue;
      t.positions.forEach((p, i) => {
        const k = posKey(p);
        if (!p.length || this.byPos.has(k)) return;
        const own = groupName(design.labels[id], i);
        const n = [own, this.piece(t.pieceOf[i], p)].filter(Boolean).join(" ");
        if (n) this.byPos.set(k, n);
        if (own) this.byStep.set(k, own);
      });
    }
    for (const m of this.pieces.values())
      for (const [k, n] of m) if (!this.byPos.has(k)) this.byPos.set(k, n);
  }

  /** A position: derived name, else its sample labels. */
  pos(p: Position): string {
    return this.byPos.get(posKey(p)) ?? this.sampleLabel(p);
  }

  /** A position without the piece it is of: what the parallel lines have in common at this step. */
  step(p: Position): string {
    return this.byStep.get(posKey(p)) ?? this.pos(p);
  }

  /** A piece of a separation by what tells it from the other pieces, else as a position. */
  piece(partition: string | null | undefined, p: Position): string | undefined {
    if (!partition) return undefined;
    return this.pieces.get(partition)?.get(posKey(p));
  }

  /**
   * A trajectory planned on its own, named by what holds still along the whole of it: the columns
   * its own positions agree on are what tell it from its siblings, which is the job an arm name
   * does inside a panel. Without this a lone trajectory is called "path", and two of them in one
   * plan are told apart only by an id.
   */
  path(t: Tensor): string {
    const id = this.ids.get(t);
    const constant = (id !== undefined && this.design.labels[id]?.constant) || [];
    return constant.map(([, value]) => value).join(" · ");
  }

  /** Arm `split` of a panel tensor. */
  arm(panel: PanelTensor, split: string): string {
    const id = this.ids.get(panel);
    const i = panel.arms.findIndex((a) => a.material === split);
    return (id !== undefined && groupName(this.design.labels[id], i)) || split;
  }

  /** What names a trajectory's last position, as [column, value]: the columns its axes and
   *  constants leave out. Sibling trajectories differ in these. */
  endLabel(t: Tensor | undefined): [string, string][] {
    const id = t ? this.ids.get(t) : undefined;
    return (id !== undefined && this.design.labels[id]?.end) || [];
  }

  /** Sample-label name, for when derived names collide. */
  fallback(p: Position): string {
    return this.sampleLabel(p);
  }
}

// ---------------------------------------------------------------------------
// Comparisons offered for a design
// ---------------------------------------------------------------------------

export type Labeler = (sampleIds: string[]) => string;

export type ComparisonOption = { value: string; label: string; kind: "panel" | "trajectory" };

/**
 * What this block offers for a design: the SDK's analyses, kept to the ones it can run.
 *
 * A panel runs with the trajectories through its arms, so offering one of those alone would
 * repeat the same numbers. Partitions and the recurrence are analyses too, and this block has
 * nothing to do with them yet, so they are dropped here rather than in the grouping.
 */
export function comparisonOptions(design: Design, label: Labeler): ComparisonOption[] {
  const names = new Names(design, label);
  const out: ComparisonOption[] = [];
  for (const analysis of designAnalyses(design.data)) {
    const head = analysis.tensors[0]!;
    if (head.type === "panel") {
      const panel = design.tensors[head.tensor];
      if (panel?.type !== "panel") continue;
      out.push({ value: head.tensor, kind: "panel", label: panelSummary(design, panel) });
    } else if (head.type === "trajectory") {
      const trajectory = design.tensors[head.tensor];
      if (trajectory?.type !== "trajectory") continue;
      out.push({
        value: head.tensor,
        kind: "trajectory",
        label: `Path ${trajectory.positions.map((p) => names.pos(p)).join(" → ")}`,
      });
    }
  }
  return out;
}

/**
 * How wide a panel is and what its arms run over: "3 arms over round". The arms are named by the
 * settings below it, so that is not repeated here.
 */
function panelSummary(design: Design, t: PanelTensor): string {
  const over = [
    ...new Set(
      t.arms.flatMap((a) =>
        a.trajectories.flatMap((tid) => design.labels[tid]?.axes.flatMap((x) => x.cols) ?? []),
      ),
    ),
  ];
  return [`${t.arms.length} arms`, over.length ? `over ${over.join(", ")}` : ""]
    .filter(Boolean)
    .join(" ");
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

export type DesignChoices = {
  /** End points the user marked as controls, each in one comparison (see controlKey). Each is a
   *  negative control of every target in that comparison, as classic's negative antigens are.
   *  Ticking every end point of an arm makes it a control arm. */
  controlEnds: string[];
  /** Partition tensor id -> key of the chosen target piece (see posKey). */
  targetPieces: Record<string, string>;
  /** End point key -> its own enrichment cutoff, where the run's global one does not fit it. */
  thresholds?: Record<string, number>;
};

/** `label` is the samples' labels (unique); `name` is the derived display name. */
export type PlanPosition = {
  id: string;
  label: string;
  name: string;
  /** `name` without the piece it is of, so a step shared by parallel lines reads the same in all
   *  of them. The piece is what the lines are facetted by, so repeating it crowds the x axis. */
  step: string;
  samples: string[];
};
/** One end point's path, for the frequency plots: its run's positions in order, the arm it
 *  belongs to and the score it is drawn for. */
export type PlanTrack = {
  label: string;
  group: string;
  armId: string;
  score: string;
  positions: string[];
};
/**
 * One classic run (enrichment.py, hybrid_enrichment_analysis). `track` is the samples classic's
 * target antigen would hold, the arm's samples and the anchor (its library): the clone count and
 * the rows are the track's. `positions` are the conditions it compares, in order, baseline first;
 * the filters read only these. Every end point has its own run, and the trunk one more.
 */
export type PlanRun = {
  id: string;
  /** What the run is: an end point in one comparison (see controlKey), or a trunk. */
  key: string;
  track: string[];
  positions: string[];
};
export type PlanComparison = {
  id: string;
  /** What this comparison is: its run's key and its two sample sets. `id` is a running number, so
   *  it moves when another comparison appears or goes; this does not, and it is what the exported
   *  column's domain carries, so a block that remembers one of our columns still finds it. */
  key: string;
  label: string;
  /** Column group in the results: "Trunk", an arm's split name, or "Controls". */
  group: string;
  /** The arm this belongs to, unique across the analyses of one plan. `group` is only its display
   *  name, which two analyses can share ("path" for two unlabeled trajectories). */
  armId: string;
  /** The run this is computed in. A step two paths share is computed in each. */
  run: string;
  num: string;
  den: string;
};
/** A negative control, as classic reads a negative antigen: its own track, never filtered, and the
 *  best of every ordered pair of `positions`, or presence by frequency where it has one. */
export type PlanControl = {
  /** posKey of the control end point. */
  end: string;
  track: string[];
  /** The control's baseline, then its own positions: those it shares with the target are left
   *  out, as a control antigen never shares samples with the target. */
  positions: string[];
  /** Set only where this end point's cutoff differs from the run's control threshold. */
  threshold?: number;
};
export type PlanScore = {
  id: string;
  label: string;
  /** Split name of the arm (its id). */
  arm: string;
  /** Display name of the arm. */
  group: string;
  /** See PlanComparison.armId. */
  armId: string;
  run: string;
  /** The end point against its baseline, in its run: classic's Overall Log2FC. */
  target: string;
  controls: PlanControl[];
  /** Position ids along the end point's path, its run's positions. */
  path: string[];
  /** posKey of the end point, the key its own settings are stored under. */
  end: string;
  /** What the exported columns' domain names this score by: its end point, or, where the end
   *  point is scored in two comparisons, the end point in this one (see controlKey). */
  column?: string;
  /** What names this end point apart from the others: its arm, then where it ends. */
  endName: string;
  /** Set only where this end point's cutoff differs from the run's. */
  threshold?: number;
};
export type PlanArm = {
  split: string;
  name: string;
  /** See PlanComparison.armId. */
  armId: string;
  role: "target" | "control";
  score?: string;
};
/** One end point of the comparison, control or not: what the settings offer to tick.
 *  `comparison` names its own comparison, so the settings can offer the end points of one panel
 *  together: a control only ever counts within the comparison it sits in. An end
 *  point in two comparisons is offered in each, and `key` (see controlKey) is the tick for one. */
export type PlanEnd = {
  end: string;
  key: string;
  name: string;
  role: "target" | "control";
  comparison: string;
  /** Tensor id of the comparison, which groups the end points where two share a name. */
  tensor: string;
  /** Nothing measures this end point, so it scores nothing and as a control is read by frequency. */
  presence?: true;
};
export type TargetQuestion = {
  partition: string;
  label: string;
  options: { value: string; label: string }[];
};
export type Plan = {
  /** The design the plan was built from, see {@link designIdOf}. */
  designId: GlobalPObjectId;
  designName: string;
  /** The design's tensors as the plan read them, labels excluded. The run fails when the design
   *  no longer holds these, so a plan is never computed over a sample layout it was not built for. */
  designTensors: DesignTensors;
  comparison: string;
  positions: PlanPosition[];
  runs: PlanRun[];
  comparisons: PlanComparison[];
  scores: PlanScore[];
  arms: PlanArm[];
  /** Every end point in plan order, so a control can be unticked again. */
  ends: PlanEnd[];
  tracks: PlanTrack[];
};
export type PlanResult = {
  /** Questions the design cannot answer. Shown in the settings. */
  questions: TargetQuestion[];
  /** Set when every question is answered. */
  plan?: Plan;
  /** Why no plan could be built. */
  error?: string;
};

/** Kept under this block's own name because its stored choices are filed under these keys. */
export const posKey = designPositionKey;

/** The stored tick of an end point as a control in one comparison (tensor id). */
export const controlKey = (tensor: string, end: string) => `${tensor} ${end}`;

type Segment = {
  trajectory: TrajectoryTensor;
  /** Index in trajectory.positions of the first position of this segment. */
  from: number;
};

/**
 * Builds the plan for one comparison.
 *
 * Panel: one arm per split, read as classic reads one antigen: its track is the arm's samples
 * and the anchor, its library. Every end point is one classic run over that track, its conditions
 * the path from the arm's baseline (the anchor reads, or the arm's first position when the anchor
 * was not sequenced) to the end point. A trajectory alone is one arm whose track is itself.
 * Positions before the anchor form the trunk, a run of its own.
 *
 * Each end point not ticked as a control gets one score, the columns classic computes for its one
 * target. Every ticked end point of the comparison is a negative control of every score (see
 * PlanControl). One with no baseline counts by frequency, as classic reads a control sequenced
 * once.
 *
 * Where trajectories of one arm end in different pieces of the same separation, the design cannot
 * tell which piece is the target, so the user is asked.
 */

function planTensor(
  design: Design,
  tensorId: string,
  choices: DesignChoices,
  label: Labeler,
): PlanResult {
  const tensor = design.tensors[tensorId];
  if (tensor?.type !== "panel" && tensor?.type !== "trajectory")
    return { questions: [], error: "This comparison type is not supported yet" };

  const names = new Names(design, label);
  const b = new PlanBuilder(names);
  // Collect arms as (split, display name, segments)
  type ArmIn = { split: string; name: string; segments: Segment[]; firstPositions: Position[] };
  const arms: ArmIn[] = [];
  let baseline: Position | undefined;
  let trunk: Segment | undefined;

  if (tensor.type === "panel") {
    baseline = tensor.anchor.reads.length ? tensor.anchor.reads : undefined;
    const anchorKey = baseline ? posKey(baseline) : undefined;
    for (const arm of tensor.arms) {
      const segments: Segment[] = [];
      for (const tid of arm.trajectories) {
        const t = design.tensors[tid];
        if (t?.type !== "trajectory") continue;
        const idx = anchorKey ? t.positions.findIndex((p) => posKey(p) === anchorKey) : -1;
        segments.push({ trajectory: t, from: idx + 1 });
        if (idx > 0 && !trunk) trunk = { trajectory: t, from: 0 };
      }
      arms.push({
        split: arm.material,
        name: names.arm(tensor, arm.material),
        segments,
        firstPositions: arm.positions,
      });
    }
  } else {
    arms.push({
      split: "path",
      name: names.path(tensor),
      segments: [{ trajectory: tensor, from: 1 }],
      firstPositions: [],
    });
    baseline = tensor.positions[0];
  }

  // Questions: trajectories of one arm that end in different pieces of one separation
  const questions: TargetQuestion[] = [];
  const dropped = new Set<Segment>();
  const partitionOf = (groupKey: string) => groupKey.slice(0, groupKey.indexOf("#"));
  for (const arm of arms) {
    const groups = new Map<string, Segment[]>();
    for (const s of arm.segments) {
      const t = s.trajectory;
      const last = t.positions.length - 1;
      const part = t.pieceOf[last];
      if (!part) continue;
      const prefix = t.positions.slice(s.from, last).map(posKey).join("|");
      const k = part + "#" + prefix;
      groups.set(k, [...(groups.get(k) ?? []), s]);
    }
    for (const [k, segs] of groups) {
      if (segs.length < 2) continue;
      const partition = partitionOf(k);
      const options = segs.map((s) => {
        const t = s.trajectory;
        const p = t.positions[t.positions.length - 1];
        return { value: posKey(p), label: names.piece(partitionOf(k), p) ?? names.pos(p) };
      });
      const chosen = choices.targetPieces[partition];
      if (!questions.some((q) => q.partition === partition))
        questions.push({
          partition,
          label: `Target fraction, ${arm.name || arm.split}`,
          options,
        });
      if (!chosen || !options.some((o) => o.value === chosen)) continue;
      for (const s of segs) {
        const p = s.trajectory.positions[s.trajectory.positions.length - 1];
        if (posKey(p) !== chosen) dropped.add(s);
      }
    }
  }
  const unanswered = questions.filter(
    (q) => !q.options.some((o) => o.value === choices.targetPieces[q.partition]),
  );
  if (unanswered.length)
    return { questions, error: `Choose: ${unanswered.map((q) => q.label).join(", ")}` };

  // Trunk (panel only): the positions up to the anchor, a run of its own.
  if (trunk) {
    const t = trunk.trajectory;
    const anchorIdx = t.positions.findIndex((p) => baseline && posKey(p) === posKey(baseline));
    const ps = t.positions
      .slice(0, anchorIdx + 1)
      .filter((p) => p.length > 0)
      .map((p) => b.pos(p));
    const g: Group = { group: "Trunk", prefix: "", id: `${tensorId}#trunk` };
    b.run(g, `${tensorId}#trunk`, ps, ps);
  }

  // End points, each with the path classic would compare: the baseline, then every position the
  // material passed through on the way to the end.
  const armEnds: {
    split: string;
    end: Position;
    t?: TrajectoryTensor;
    path: Position[];
    /** No baseline: the arm's one sample and nothing it can be measured against. */
    alone?: true;
  }[] = [];
  for (const arm of arms) {
    const segs = arm.segments.filter((s) => !dropped.has(s));
    if (segs.length === 0)
      // An arm with nothing after its first material: each piece against the baseline
      for (const p of arm.firstPositions) {
        if (!p.length) continue;
        // a control sequenced once off an unsequenced library still says what sticks anyway
        if (!baseline) armEnds.push({ split: arm.split, end: p, path: [p], alone: true });
        else armEnds.push({ split: arm.split, end: p, path: [baseline, p] });
      }
    for (const s of segs) {
      const t = s.trajectory;
      const first = baseline ? s.from : s.from + 1;
      armEnds.push({
        split: arm.split,
        end: t.positions[t.positions.length - 1]!,
        t,
        path: [baseline ?? t.positions[s.from]!, ...t.positions.slice(first)].filter(
          (p) => p.length > 0,
        ),
      });
    }
  }
  /** The samples classic's target antigen would hold: the anchor, then the arm's own, every
   *  fraction included, as an antigen's track holds every sample of that antigen. */
  const trackOf = (arm: ArmIn): string[] => [
    ...new Set(
      [
        ...(baseline ? [baseline] : []),
        ...arm.firstPositions,
        ...arm.segments.flatMap((s) => s.trajectory.positions.slice(s.from)),
      ]
        .filter((p) => p.length > 0)
        .map((p) => b.pos(p)),
    ),
  ];
  // What tells one end point of an arm from the others: the end-label columns every one of the
  // arm's trajectories carries with a differing value. The position's own name is no use where
  // the lines run in parallel to the same round, as the gates of one sort all end in the same
  // round and are told apart only by the gate, which is in the end label.
  const tellApart = (split: string): string[] => {
    const ends = armEnds.filter((e) => e.split === split && e.t);
    if (ends.length < 2) return [];
    const seen = new Map<string, string[]>();
    for (const e of ends)
      for (const [col, value] of names.endLabel(e.t))
        seen.set(col, [...(seen.get(col) ?? []), value]);
    return [...seen]
      .filter(([, vs]) => vs.length === ends.length && new Set(vs).size > 1)
      .map(([col]) => col);
  };
  /** Where a trajectory ends, named by what tells it from its siblings, else by its position. */
  const endOf = (split: string, t: TrajectoryTensor | undefined, end: Position): string => {
    const cols = tellApart(split);
    const own = names
      .endLabel(t)
      .filter(([col]) => cols.includes(col))
      .map(([, value]) => value);
    return own.length ? own.join(" ") : names.pos(end);
  };
  const endName = (arm: string, where: string) =>
    [arm, arm === where ? "" : where].filter((part) => part !== "").join(" · ") || where;
  // Comparison labels in an arm start with the arm's derived name; the column group is that name.
  const groupOf = (arm: ArmIn): Group => ({
    group: arm.name || arm.split,
    id: `${tensorId}#${arm.split}`,
    prefix: names.derived && arm.name ? `${arm.name}: ` : "",
  });

  // What tells this comparison from the others in the plan, which the settings group the end
  // points under: where it measures from, as the score labels say it, else what it holds still.
  const comparison = baseline
    ? `from ${names.pos(baseline)}`
    : names.path(tensor) || (tensor.type === "panel" ? panelSummary(design, tensor) : "Path");
  const controlSet = new Set(choices.controlEnds);
  // A tick belongs to this comparison only. A bare end key is how ticks were stored before, and
  // still counts in every comparison the end point is in.
  const isControl = (e: { end: Position }) =>
    controlSet.has(controlKey(tensorId, posKey(e.end))) || controlSet.has(posKey(e.end));
  const controlEnds = armEnds.filter(isControl);

  const armOut: PlanArm[] = [];
  const endOut: PlanEnd[] = [];
  const tracks: PlanTrack[] = [];
  for (const arm of arms) {
    const g = groupOf(arm);
    const track = trackOf(arm);
    const ends = armEnds.filter((e) => e.split === arm.split);
    const controls = ends.filter(isControl).length;
    armOut.push({
      split: arm.split,
      name: g.group,
      armId: g.id,
      role: controls === ends.length && ends.length > 0 ? "control" : "target",
    });
    for (const e of ends) {
      const where = endOf(arm.split, e.t, e.end);
      const name = endName(g.group, where);
      const key = controlKey(tensorId, posKey(e.end));
      endOut.push({
        end: posKey(e.end),
        key,
        name,
        role: isControl(e) ? "control" : "target",
        comparison,
        tensor: tensorId,
        ...(e.alone && { presence: true as const }),
      });
      if (e.alone) continue;
      // An arm's end points share their first steps, and each computes them in its own run, so
      // its comparison labels say whose they are.
      const run = b.run(
        ends.length > 1 ? { ...g, prefix: `${name}: ` } : g,
        key,
        track,
        e.path.map((p) => b.pos(p)),
      );
      if (isControl(e) || run.target === undefined) continue;

      const own = new Set(e.path.map(posKey));
      const scoreControls: PlanControl[] = [];
      for (const c of controlEnds) {
        const positions = c.alone
          ? [c.end]
          : [c.path[0]!, ...c.path.slice(1).filter((p) => !own.has(posKey(p)))];
        if (!c.alone && positions.length < 2) continue;
        const cut = c.alone ? undefined : choices.thresholds?.[posKey(c.end)];
        scoreControls.push({
          end: posKey(c.end),
          track: trackOf(arms.find((a) => a.split === c.split)!),
          positions: positions.map((p) => b.pos(p)),
          ...(cut !== undefined && { threshold: cut }),
        });
      }
      // Plain "Overall Log2FC", as classic names the end point against its baseline.
      const label =
        ends.length > 1 ? `Overall Log2FC, ${g.group} · ${where}` : `Overall Log2FC, ${g.group}`;
      const threshold = choices.thresholds?.[posKey(e.end)];
      const sid = `s${b.scores.length + 1}`;
      b.scores.push({
        id: sid,
        label,
        arm: arm.split,
        group: g.group,
        armId: g.id,
        run: run.id,
        target: run.target,
        controls: scoreControls,
        path: run.positions,
        end: posKey(e.end),
        endName: name,
        ...(threshold !== undefined && { threshold }),
      });
      armOut[armOut.length - 1]!.score ??= sid;
      const base = tensor.type === "trajectory" ? "Path" : g.group;
      let trackLabel = ends.length > 1 ? `${base} · ${where}` : base;
      if (tracks.some((t) => t.label === trackLabel))
        trackLabel = `${trackLabel} (${tracks.length + 1})`;
      tracks.push({
        label: trackLabel,
        group: g.group,
        armId: g.id,
        score: sid,
        positions: run.positions,
      });
    }
  }

  const { schemaVersion: _version, labels: _labels, ...designTensors } = design.data;
  return {
    questions,
    plan: {
      designId: design.designId,
      designName: design.name,
      designTensors,
      comparison: tensorId,
      positions: b.positions,
      runs: b.runs,
      comparisons: b.comparisons,
      scores: b.scores,
      arms: armOut,
      ends: endOut,
      tracks,
    },
  };
}

/**
 * The plan for a whole design: every tensor that yields a score, in one plan.
 *
 * A design is not a menu. A panel and the trajectories it covers are the same samples seen at one
 * remove, so the panel is planned and they are not; two panels over separate material are two
 * halves of one experiment and both belong in the results. What is left out is only what cannot be
 * computed: a fork whose arms hold a single sample each has nothing to measure along them, and
 * offering it as a choice is how a design came to sit on "Data is not computed" with a second
 * comparison right beneath it that worked.
 */
export function buildPlan(design: Design, choices: DesignChoices, label: Labeler): PlanResult {
  const options = comparisonOptions(design, label);
  const built = options.map((o) => planTensor(design, o.value, choices, label));
  // One question per partition, whichever tensor raised it, and nothing is planned until they
  // are all answered: the user is choosing what the target is, not which tensor asks.
  const questions: TargetQuestion[] = [];
  for (const r of built)
    for (const q of r.questions)
      if (!questions.some((x) => x.partition === q.partition)) questions.push(q);
  const asking = built.find((r) => r.error !== undefined && r.questions.length > 0);
  if (asking) return { questions, error: asking.error };

  const plans = built.flatMap((r) => (r.plan && r.plan.scores.length > 0 ? [r.plan] : []));
  if (plans.length === 0) return { questions, error: "This design has nothing to compare" };
  // An end point in two comparisons would give both scores one domain, and one would replace the
  // other; only those carry their comparison. Counted over every end the design gives each
  // comparison, controls and all, so ticking a control elsewhere never renames a score.
  const comparedIn = new Map<string, number>();
  for (const r of built)
    for (const e of r.plan?.ends ?? []) comparedIn.set(e.end, (comparedIn.get(e.end) ?? 0) + 1);
  return { questions, plan: mergePlans(plans, comparedIn) };
}

/**
 * Several tensors' plans as one. Ids are per plan, so they are handed out again here; a position
 * the plans share is kept once, which is what makes the ids worth rewriting rather than
 * prefixing. Labels are made unique the same way the builder does it within a plan.
 */
function mergePlans(plans: Plan[], comparedIn: Map<string, number>): Plan {
  const positions: PlanPosition[] = [];
  const runs: PlanRun[] = [];
  const comparisons: PlanComparison[] = [];
  const scores: PlanScore[] = [];
  const arms: PlanArm[] = [];
  const ends: PlanEnd[] = [];
  const tracks: PlanTrack[] = [];
  const byPosition = new Map<string, string>();
  const taken = new Set<string>();
  const once = (text: string, id: string) => {
    const unique = taken.has(text) ? `${text} (${id})` : text;
    taken.add(unique);
    return unique;
  };
  /**
   * Two tensors over the same material name their arms the same way, so the same end point can
   * arrive twice. What separates those scores is what each was measured against, which is also
   * the only thing a reader needs to tell them apart, so the baseline names the second one.
   */
  const scoreLabel = (text: string, den: string, end: string, id: string) => {
    if (!taken.has(text)) {
      taken.add(text);
      return text;
    }
    const against = positions.find((p) => p.id === den)?.name;
    const withBase = against ? `${text} vs ${against}` : text;
    if (!taken.has(withBase)) {
      taken.add(withBase);
      return withBase;
    }
    // Sibling lines that agree on everything a column can say are still different samples, and
    // the sample labels are unique where every derived name has run out.
    const samples = positions.find((p) => posKey(p.samples) === end)?.label;
    return once(samples ? `${text} (${samples})` : withBase, id);
  };

  for (const plan of plans) {
    const position = new Map<string, string>();
    for (const p of plan.positions) {
      const key = posKey(p.samples);
      let id = byPosition.get(key);
      if (id === undefined) {
        id = `p${positions.length + 1}`;
        byPosition.set(key, id);
        positions.push({ ...p, id });
      }
      position.set(p.id, id);
    }
    const ids = (ps: string[]) => ps.map((p) => position.get(p)!);
    const run = new Map<string, string>();
    for (const r of plan.runs) {
      const id = `r${runs.length + 1}`;
      run.set(r.id, id);
      runs.push({ ...r, id, track: ids(r.track), positions: ids(r.positions) });
    }
    const comparison = new Map<string, string>();
    for (const c of plan.comparisons) {
      const id = `c${comparisons.length + 1}`;
      comparisons.push({
        ...c,
        id,
        label: once(c.label, id),
        run: run.get(c.run)!,
        num: position.get(c.num)!,
        den: position.get(c.den)!,
      });
      comparison.set(c.id, id);
    }
    const score = new Map<string, string>();
    for (const s of plan.scores) {
      const id = `s${scores.length + 1}`;
      score.set(s.id, id);
      const target = comparison.get(s.target)!;
      const den = comparisons.find((c) => c.id === target)!.den;
      // Each comparison names its arms by what tells them apart there, so two scores of one end
      // point can read alike while measuring from different points. Several comparisons say where.
      const from = positions.find((p) => p.id === den)?.name;
      const text = plans.length > 1 && from ? `${s.label} (from ${from})` : s.label;
      scores.push({
        ...s,
        id,
        label: scoreLabel(text, den, s.end, id),
        column: (comparedIn.get(s.end) ?? 0) > 1 ? controlKey(plan.comparison, s.end) : s.end,
        run: run.get(s.run)!,
        target,
        controls: s.controls.map((c) => ({
          ...c,
          track: ids(c.track),
          positions: ids(c.positions),
        })),
        path: ids(s.path),
      });
    }
    arms.push(...plan.arms);
    ends.push(...plan.ends);
    for (const t of plan.tracks)
      tracks.push({
        ...t,
        label: once(t.label, `t${tracks.length + 1}`),
        score: score.get(t.score)!,
        positions: ids(t.positions),
      });
  }

  return {
    ...plans[0]!,
    comparison: plans.map((p) => p.comparison).join("+"),
    positions,
    runs,
    comparisons,
    scores,
    arms,
    ends,
    tracks,
  };
}

/** Column group of a comparison and the start of its label. */
type Group = { group: string; prefix: string; id: string };

class PlanBuilder {
  positions: PlanPosition[] = [];
  runs: PlanRun[] = [];
  comparisons: PlanComparison[] = [];
  scores: PlanScore[] = [];
  private posIds = new Map<string, string>();
  private labels = new Set<string>();

  constructor(private names: Names) {}

  /** Plan positions keep sample labels: derived names can repeat across arms. */
  pos(p: Position): string {
    const k = posKey(p);
    let id = this.posIds.get(k);
    if (!id) {
      id = `p${this.positions.length + 1}`;
      this.posIds.set(k, id);
      this.positions.push({
        id,
        label: this.names.fallback(p),
        name: this.names.pos(p),
        step: this.names.step(p),
        samples: [...p].sort(),
      });
    }
    return id;
  }

  /**
   * One run, and a comparison of each later position against its first, which is what the
   * results table exports per path. `target` is the last of them: the end point against its
   * baseline. Labels name positions by `name`; one that repeats an earlier label uses sample
   * labels instead, so every comparison column stays distinguishable.
   */
  run(g: Group, key: string, track: string[], positions: string[]) {
    const id = `r${this.runs.length + 1}`;
    this.runs.push({ id, key, track, positions });
    const byId = new Map(this.positions.map((p) => [p.id, p]));
    const den = byId.get(positions[0]!)!;
    let target: string | undefined;
    for (const pid of positions.slice(1)) {
      const num = byId.get(pid)!;
      const cid = `c${this.comparisons.length + 1}`;
      let text = `${g.prefix}${num.name} vs ${den.name}`;
      if (this.labels.has(text)) text = `${g.prefix}${num.label} vs ${den.label}`;
      if (this.labels.has(text)) text = `${text} (${cid})`;
      this.labels.add(text);
      this.comparisons.push({
        id: cid,
        key: `${key} ${posKey(num.samples)}/${posKey(den.samples)}`,
        label: text,
        group: g.group,
        armId: g.id,
        run: id,
        num: pid,
        den: den.id,
      });
      target = cid;
    }
    return { id, target, positions };
  }
}
