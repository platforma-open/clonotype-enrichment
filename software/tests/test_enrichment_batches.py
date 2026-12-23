"""Compare highest-enrichment CSVs with the original whole-table reduction."""
import os
import sys
from pathlib import Path

import polars as pl
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))
import enrichment as en  # noqa: E402


def test_batched_outputs_match_pre_batching_files(tmp_path, monkeypatch):
    # Captured from 871feee with this input and Polars 1.33.0. Three comparisons
    # per element split the five rows into batches of 2, 2, 1. The fixture covers
    # negative and zero ties, an all-null row and a winner in the final batch.
    golden = Path(__file__).parent / "golden" / "enrichment"
    monkeypatch.setattr(en, "_MAX_DETAIL_ROWS", 6)
    en.hybrid_enrichment_analysis(
        golden / "input.csv", ["A", "B", "C"],
        tmp_path / "enrichment.csv", tmp_path / "bubble.csv", tmp_path / "top.csv",
        top_10_csv=tmp_path / "top10.csv",
        highest_enrichment_csv=tmp_path / "highest.csv",
        filtered_too_much_txt=tmp_path / "filtered.txt",
        top_n_bubble=3, top_n_enriched=2, min_enrichment=0,
    )
    for name in ("enrichment.csv", "bubble.csv", "top.csv", "top10.csv", "highest.csv", "filtered.txt"):
        assert (tmp_path / name).read_bytes() == (golden / name).read_bytes(), name


@pytest.mark.parametrize("conditions", [["A", "B"], ["A", "B", "C"], list("ABCDEF")])
@pytest.mark.parametrize("controls", [False, True])
def test_output_batches(tmp_path, monkeypatch, conditions, controls):
    # Winners span batches. Include ties within and across elements, an all-null
    # element, a negative winner, zero, and a partial final batch.
    frame = pl.DataFrame({
        "elementId": list("abcdefg"),
        "Label": [f"C{i}" for i in range(7)],
        "Overall Log2FC": [2., None, -3., 0., 1., 4., 2.],
        "EnrichmentQuality": ["test"] * 7,
    })
    if controls:
        frame = frame.with_columns(
            pl.lit("test").alias("Binding Specificity"),
            pl.lit(0.5).alias("MaxNegControlEnrichment"),
            pl.lit(True).alias("PresentInNegControl"),
        )
    cols = []
    for i, num in enumerate(conditions):
        frame = frame.with_columns(pl.lit((i + 1) / 10).alias(f"Frequency {num}"))
        for den in conditions[:i]:
            cols.append(f"Enrichment {num} vs {den}")
            frame = frame.with_columns(pl.Series(cols[-1], [
                2., None, -3., 0., None if i == 1 else 1., float(i + 3), 2.,
            ]))
    frame = frame.with_columns(pl.max_horizontal(cols).alias("MaxPositiveEnrichment"))
    detailed = en._create_detailed_enrichment_table(frame, cols, conditions)
    expected = (
        detailed.group_by(["elementId", "Label"])
        .agg(pl.all().sort_by(["Enrichment", "elementId"], descending=[True, False]).first())
        .sort(["Enrichment", "elementId"], descending=[True, False])
    )
    outputs = [tmp_path / name for name in ("bubble", "top", "top10", "highest")]
    expand = en._create_detailed_enrichment_table
    sizes = []

    def record_batch(batch, *args):
        sizes.append(batch.height)
        return expand(batch, *args)

    monkeypatch.setattr(en, "_create_detailed_enrichment_table", record_batch)
    baseline = None
    for rows in (20, 1, 2, 4):
        sizes.clear()
        monkeypatch.setattr(en, "_MAX_DETAIL_ROWS", rows * max(len(cols), len(conditions)))
        en._process_outputs(frame, conditions, *outputs, 3, 4, 0)
        assert sum(sizes) == frame.height and max(sizes) <= rows
        assert outputs[-1].read_bytes() == expected.write_csv().encode()
        current = [path.read_bytes() for path in outputs]
        if baseline is None:
            baseline = current
        assert current == baseline

    sizes.clear()
    en._process_outputs(frame, conditions, *outputs[:3], None, 3, 4, 0)
    assert not sizes


def test_empty_highest_preserves_header(tmp_path):
    frame = pl.DataFrame(schema={
        "elementId": pl.String, "Label": pl.String, "Enrichment B vs A": pl.Float64,
        "Frequency A": pl.Float64, "Frequency B": pl.Float64, "MaxPositiveEnrichment": pl.Float64,
    })
    highest = tmp_path / "highest"
    en._process_outputs(frame, ["A", "B"], tmp_path / "bubble", tmp_path / "top",
                        None, highest, 10, 10, 0)
    assert highest.read_text() == (
        "elementId,Label,Comparison,Numerator,Denominator,Enrichment,Frequency_Numerator\n"
    )
