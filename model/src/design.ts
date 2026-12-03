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
  /** End points the user marked as controls, each in one comparison (see controlKey). An arm
   *  can hold several end points, and a design can want one of them as the control of another, as
   *  a sort reads its low gate against its high one, so the choice is per end point rather than
   *  per arm. Ticking every end point of an arm makes it a control arm. */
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
/** One trajectory of the comparison, for the frequency plots: its positions in order, and the
 *  comparison group (arm) it belongs to. */
export type PlanTrack = { label: string; group: string; armId: string; positions: string[] };
export type PlanComparison = {
  id: string;
  /** What this comparison is, as its two sample sets. `id` is a running number, so it moves when
   *  another comparison appears or goes; this does not, and it is what the exported column's
   *  domain carries, so a block that remembers one of our columns still finds it.
   *  ponytail: a plain pair of posKeys, long for a pooled side; hash it if a domain value ever
   *  has to be short. */
  key: string;
  label: string;
  /** Column group in the results: "Trunk", an arm's split name, or "Controls". */
  group: string;
  /** The arm this belongs to, unique across the analyses of one plan. `group` is only its display
   *  name, which two analyses can share ("path" for two unlabeled trajectories). */
  armId: string;
  kind: "step" | "preference" | "check" | "control";
  num: string;
  den: string;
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
  target: string;
  controls: string[];
  /** Step comparisons along this end point's own path, for its Max Log2FC. */
  steps: string[];
  /** Position ids along the same path, for the frequency its quality is judged on. */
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
  /** A control comparison's own cutoff, by comparison id, where its end point carries one. */
  controlThresholds?: Record<string, number>;
  /** Position ids of controls with no baseline to measure them against. A clone counts as present
   *  in one where its frequency there reaches the run's control frequency cutoff, as classic mode
   *  reads a control sequenced once. */
  present?: string[];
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
 *  together: a control only ever subtracts within the comparison it sits in. An end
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
 * Panel: one arm per split. Each arm's positions are compared with the arm's
 * baseline (the panel's anchor reads, or the first position of the arm when
 * the anchor was not sequenced), except inside a time course, where each time
 * point is compared with the start of the time course. A position that is a
 * piece of a separation is also compared with the other pieces pooled
 * ("preference"). Positions before the anchor form the trunk.
 *
 * Each arm that is not a control gets one score per end position: the end
 * position against its baseline, minus the highest enrichment of any control
 * comparison (negatives counted as 0). Controls are every comparison of the
 * control arms and, when the end position is a piece of a separation, the
 * other pieces against the same baseline. A control arm of one sample with no baseline has no
 * comparison, so it counts by frequency instead (see PlanScore.present).
 *
 * Where trajectories of one arm end in different pieces of the same
 * separation, the design cannot tell which piece is the target, so the user
 * is asked.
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
  const b = new PlanBuilder(design, names);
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

  // Trunk comparisons (panel only)
  if (trunk) {
    const t = trunk.trajectory;
    const anchorIdx = t.positions.findIndex((p) => baseline && posKey(p) === posKey(baseline));
    const start = t.positions[0];
    const g: Group = { group: "Trunk", prefix: "", id: `${tensorId}#trunk` };
    for (let i = 1; i <= anchorIdx; i++) b.step(g, t.positions[i], start);
    for (let i = 0; i <= anchorIdx; i++) b.preference(g, t, i);
  }

  // Arm comparisons
  const armEnds: {
    split: string;
    end: Position;
    base: Position;
    t: TrajectoryTensor;
    i: number;
    steps: string[];
    path: string[];
    /** No baseline: the arm's one sample and nothing it can be measured against. */
    alone?: true;
  }[] = [];
  const armComparisons = new Map<string, string[]>();
  // What tells one end point from another: the arm it ran in, then the position it ends at. Either
  // alone repeats itself once a design has several arms ending in the same round.
  /**
   * What tells one end point of an arm from the others: the end-label columns every one of the
   * arm's trajectories carries with a differing value. The position's own name is no use where
   * the lines run in parallel to the same round, as the gates of one sort all end in the same
   * round and are told apart only by the gate, which is in the end label.
   */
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
  for (const arm of arms) {
    const g = groupOf(arm);
    const ids: string[] = [];
    const segs = arm.segments.filter((s) => !dropped.has(s));
    if (segs.length === 0) {
      // An arm with nothing after its first material: compare each piece with the baseline
      for (const p of arm.firstPositions) {
        if (!baseline) {
          // a control sequenced once off an unsequenced library still says what sticks anyway
          if (p.length)
            armEnds.push({
              split: arm.split,
              end: p,
              base: p,
              t: undefined as never,
              i: -1,
              steps: [],
              // never scored, so it has no path to judge quality on
              path: [],
              alone: true,
            });
          continue;
        }
        const id = b.step(g, p, baseline);
        if (id) ids.push(id);
        armEnds.push({
          split: arm.split,
          end: p,
          base: baseline,
          t: undefined as never,
          i: -1,
          steps: id ? [id] : [],
          path: [b.pos(baseline), b.pos(p)],
        });
      }
    }
    for (const s of segs) {
      const t = s.trajectory;
      const armBase = baseline ?? t.positions[s.from];
      const first = baseline ? s.from : s.from + 1;
      const segSteps: string[] = [];
      // Every position is measured against the arm's baseline. The design no longer publishes
      // what kind of step each one was, so a course-relative baseline would have to be read
      // from the trajectory's labels instead; see the note in the handoff.
      const base = armBase;
      for (let i = first; i < t.positions.length; i++) {
        const id = b.step(g, t.positions[i], base);
        if (id) {
          ids.push(id);
          if (b.kindOf(id) === "step") segSteps.push(id);
        }
        const pref = b.preference(g, t, i);
        if (pref) ids.push(pref);
      }
      const last = t.positions.length - 1;
      armEnds.push({
        split: arm.split,
        end: t.positions[last],
        base,
        t,
        i: last,
        steps: segSteps,
        // the baseline first, then everything the material passed through on the way to the end
        path: [armBase, ...t.positions.slice(first)]
          .filter((p) => p.length > 0)
          .map((p) => b.pos(p)),
      });
    }
    armComparisons.set(arm.split, ids);
  }

  // Scores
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
  // Only an arm whose every end point is ticked is a control arm. A ticked end point in an arm that
  // still holds a target is a control of its siblings only, and the comparison of the point where
  // they part already reads it against them; its path is the target arm's own history.
  const isControlArm = (split: string) => {
    const ends = armEnds.filter((e) => e.split === split);
    return ends.length > 0 && ends.every(isControl);
  };
  // Every step along a control arm's path, pooled with the others: a sequence counts as a hit only
  // where it beat the best of them.
  // Which control end point each control comparison speaks for, so the end point's own cutoff can
  // follow it into the specificity classes. A sibling fraction is registered where it is made.
  const controlEndOf = new Map<string, string>();
  for (const e of armEnds.filter((e) => isControl(e) && isControlArm(e.split)))
    for (const id of e.steps) if (b.kindOf(id) === "step") controlEndOf.set(id, posKey(e.end));
  const controlIds = [...controlEndOf.keys()];
  const present = armEnds
    .filter((e) => e.alone && isControl(e) && isControlArm(e.split))
    .map((e) => b.pos(e.end));
  const armOut: PlanArm[] = [];
  const endOut: PlanEnd[] = [];
  for (const arm of arms) {
    const g = groupOf(arm);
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
      if (isControl(e) || e.alone) {
        endOut.push({
          end: posKey(e.end),
          key: controlKey(tensorId, posKey(e.end)),
          name: endName(g.group, where),
          role: isControl(e) ? "control" : "target",
          comparison,
          tensor: tensorId,
          ...(e.alone && { presence: true as const }),
        });
        continue;
      }
      const target = b.step(g, e.end, e.base, true);
      if (!target) continue;
      const siblings = e.t ? b.siblingsOf(e.t, e.i) : [];
      const sibControls: string[] = [];
      for (const p of siblings) {
        const id = b.control(g, p, e.base);
        if (!id) continue;
        sibControls.push(id);
        controlEndOf.set(id, posKey(p));
      }
      // A control that shares a step with this end point cannot speak against it: where the two
      // ran together, whatever rose did so in both. Dropping those leaves the control saying only
      // what happened after they parted.
      const own = new Set([...e.steps, target]);
      const pooled = controlIds.filter((id) => !own.has(id));
      // Plain "Enrichment", as the classic block says it. The control background is subtracted
      // into this number where there is one, which the setting above the table already states.
      // Named as classic mode names it, beside the Max Log2FC and Enrichment Quality columns that
      // already carry classic's names.
      const name =
        ends.length > 1 ? `Overall Log2FC, ${g.group} · ${where}` : `Overall Log2FC, ${g.group}`;
      const controls = [...pooled, ...sibControls];
      // A control end point's own cutoff, under the comparison that carries it. Every end point
      // can hold one, a control included: a control is judged present or absent by the same kind
      // of number its targets are judged by, and the two need not agree.
      const controlThresholds: Record<string, number> = {};
      for (const id of controls) {
        const own = choices.thresholds?.[controlEndOf.get(id) ?? ""];
        if (own !== undefined) controlThresholds[id] = own;
      }
      const sid = b.score(
        name,
        arm.split,
        g.group,
        g.id,
        target,
        controls,
        // the end point's own comparison counts towards its Max Log2FC, and `score` dedupes
        [...e.steps, target],
        e.path,
        posKey(e.end),
        endName(g.group, where),
        choices.thresholds?.[posKey(e.end)],
        controlThresholds,
        present,
      );
      endOut.push({
        end: posKey(e.end),
        key: controlKey(tensorId, posKey(e.end)),
        name: endName(g.group, where),
        role: "target",
        comparison,
        tensor: tensorId,
      });
      armOut[armOut.length - 1]!.score ??= sid;
    }
  }

  // Tracks: every trajectory that ends in a target, so the frequency plots can follow each one. An
  // arm with no trajectory is its baseline then its pieces. A control end point has no score and so
  // no top sequences of its own, and counting it would leave a design with one target facetted by a
  // single path.
  const tracks: PlanTrack[] = [];
  for (const arm of arms) {
    const { group, id: armId } = groupOf(arm);
    const name = tensor.type === "trajectory" ? "Path" : group;
    // the segments the comparisons keep: a fraction not chosen as the target has no path
    const segs = arm.segments.filter((s) => !dropped.has(s));
    const pathsOf: { positions: Position[]; t?: TrajectoryTensor }[] = segs.length
      ? segs.map((s) => ({ positions: s.trajectory.positions, t: s.trajectory }))
      : [{ positions: [...(baseline ? [baseline] : []), ...arm.firstPositions] }];
    for (const { positions: ps, t } of pathsOf) {
      const live = ps.filter((p) => p.length);
      if (live.length === 0 || isControl({ end: live[live.length - 1]! })) continue;
      let label =
        pathsOf.length > 1 ? `${name} · ${endOf(arm.split, t, live[live.length - 1]!)}` : name;
      if (tracks.some((t) => t.label === label)) label = `${label} (${tracks.length + 1})`;
      tracks.push({ label, group, armId, positions: live.map((p) => b.pos(p)) });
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
 * or a comparison the plans share is kept once, which is what makes the ids worth rewriting rather
 * than prefixing. Labels are made unique the same way the builder does it within a plan.
 */
function mergePlans(plans: Plan[], comparedIn: Map<string, number>): Plan {
  const positions: PlanPosition[] = [];
  const comparisons: PlanComparison[] = [];
  const scores: PlanScore[] = [];
  const arms: PlanArm[] = [];
  const ends: PlanEnd[] = [];
  const tracks: PlanTrack[] = [];
  const byPosition = new Map<string, string>();
  const byComparison = new Map<string, string>();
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
    const comparison = new Map<string, string>();
    for (const c of plan.comparisons) {
      let id = byComparison.get(c.key);
      if (id === undefined) {
        id = `c${comparisons.length + 1}`;
        byComparison.set(c.key, id);
        comparisons.push({
          ...c,
          id,
          label: once(c.label, id),
          num: position.get(c.num)!,
          den: position.get(c.den)!,
        });
      }
      comparison.set(c.id, id);
    }
    for (const s of plan.scores) {
      const id = `s${scores.length + 1}`;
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
        target,
        controls: s.controls.map((c) => comparison.get(c)!),
        // keyed by comparison id too, so renumbered with them
        ...(s.controlThresholds && {
          controlThresholds: Object.fromEntries(
            Object.entries(s.controlThresholds).map(([c, v]) => [comparison.get(c)!, v]),
          ),
        }),
        steps: s.steps.map((c) => comparison.get(c)!),
        path: s.path.map((p) => position.get(p)!),
        ...(s.present && { present: s.present.map((p) => position.get(p)!) }),
      });
    }
    arms.push(...plan.arms);
    ends.push(...plan.ends);
    for (const t of plan.tracks)
      tracks.push({
        ...t,
        label: once(t.label, `t${tracks.length + 1}`),
        positions: t.positions.map((p) => position.get(p)!),
      });
  }

  return {
    ...plans[0]!,
    comparison: plans.map((p) => p.comparison).join("+"),
    positions,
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
  comparisons: PlanComparison[] = [];
  scores: PlanScore[] = [];
  private posIds = new Map<string, string>();
  private cmpIds = new Map<string, string>();
  private labels = new Set<string>();

  constructor(
    private design: Design,
    private names: Names,
  ) {}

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

  kindOf(id: string) {
    return this.comparisons.find((c) => c.id === id)?.kind;
  }

  /** `label` names positions by `name`; when it repeats an earlier label, sample labels are
   *  used instead, so every comparison column stays distinguishable. */
  private add(
    g: Group,
    kind: PlanComparison["kind"],
    num: Position,
    den: Position,
    label: (name: (p: Position) => string, derived: boolean) => string,
  ): string | undefined {
    if (num.length === 0 || den.length === 0 || posKey(num) === posKey(den)) return undefined;
    const n = this.pos(num);
    const d = this.pos(den);
    const k = `${n}/${d}`;
    const existing = this.cmpIds.get(k);
    if (existing) return existing;
    const id = `c${this.comparisons.length + 1}`;
    this.cmpIds.set(k, id);
    let text = g.prefix + label((p) => this.names.pos(p), true);
    if (this.labels.has(text)) text = label((p) => this.names.fallback(p), false);
    if (this.labels.has(text)) text = `${text} (${id})`;
    this.labels.add(text);
    const key = `${posKey(num)}/${posKey(den)}`;
    this.comparisons.push({
      id,
      key,
      label: text,
      group: g.group,
      armId: g.id,
      kind,
      num: n,
      den: d,
    });
    return id;
  }

  step(g: Group, num: Position, den: Position, reuseOnly = false) {
    const k = `${this.posIds.get(posKey(num))}/${this.posIds.get(posKey(den))}`;
    if (reuseOnly && this.cmpIds.has(k)) return this.cmpIds.get(k);
    return this.add(g, "step", num, den, (name) => `${name(num)} vs ${name(den)}`);
  }

  check(g: Group, num: Position, den: Position) {
    return this.add(g, "check", num, den, (name) => `${name(num)} vs ${name(den)} (check)`);
  }

  control(g: Group, num: Position, den: Position) {
    return this.add(g, "control", num, den, (name) => `${name(num)} vs ${name(den)}`);
  }

  siblingsOf(t: TrajectoryTensor, i: number): Position[] {
    const part = t.pieceOf[i];
    if (!part) return [];
    const p = this.design.tensors[part];
    if (p?.type !== "partition") return [];
    const own = posKey(t.positions[i]);
    return p.positions.filter((x) => posKey(x) !== own);
  }

  /** The piece against the other pieces of the same separation, pooled. The pooled side is
   *  named by its pieces. */
  preference(g: Group, t: TrajectoryTensor, i: number) {
    const sib = this.siblingsOf(t, i);
    if (sib.length === 0) return undefined;
    const pooled = sib.flat();
    const part = t.pieceOf[i];
    return this.add(g, "preference", t.positions[i], pooled, (name, derived) => {
      const other = derived
        ? sib.map((p) => this.names.piece(part, p) ?? name(p)).join(" + ")
        : name(pooled);
      return `${name(t.positions[i])} vs ${other} (fraction preference)`;
    });
  }

  score(
    label: string,
    arm: string,
    group: string,
    armId: string,
    target: string,
    controls: string[],
    steps: string[],
    path: string[],
    end: string,
    endName: string,
    threshold?: number,
    controlThresholds?: Record<string, number>,
    present: string[] = [],
  ) {
    const id = `s${this.scores.length + 1}`;
    this.scores.push({
      id,
      label,
      arm,
      group,
      armId,
      target,
      controls: [...new Set(controls)],
      steps: [...new Set(steps)],
      path,
      end,
      endName,
      ...(threshold !== undefined && { threshold }),
      ...(controlThresholds !== undefined &&
        Object.keys(controlThresholds).length > 0 && { controlThresholds }),
      ...(present.length > 0 && { present }),
    });
    return id;
  }
}
