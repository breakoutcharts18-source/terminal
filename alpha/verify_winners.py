"""Post-study data checks for ALPHA-002. Emits aggregate diagnostics only."""
import argparse
import json
import os
from pathlib import Path

import numpy as np

from quality import atomic, connect, digest, require
from run import record
from winners import HERE, LEVELS, SPEC, compare, gate, run, weights


def verify_paths(c):
    """Reconstruct each complete observation from dated raw rows without LEAD."""
    # The frozen study already rejects duplicate ISIN/session keys and seals 2024+.
    # Calendar offsets also keep the reference open fixed if a quote is absent.
    counts = c.sql("""
        WITH rebuilt AS (
          SELECT p.d, p.isin,
            max(t.d) FILTER (WHERE t.n = p.n) AS signal_day,
            max(t.d) FILTER (WHERE t.n = p.n + 120) AS finish_day,
            count(b.turnover) FILTER (WHERE t.n <= p.n) AS prior_count,
            avg(b.turnover) FILTER (WHERE t.n <= p.n) AS turnover63,
            count(b.close) FILTER (WHERE t.n > p.n) AS future_count,
            count(*) FILTER (WHERE t.n > p.n AND b.series <> 'EQ') AS switches,
            max(b.open * b.adj_factor_cumulative)
              FILTER (WHERE t.n = p.n + 1 AND b.series = 'EQ' AND b.high > b.low) AS opening,
            max(b.close * b.adj_factor_cumulative)
              FILTER (WHERE t.n > p.n) AS highest,
            max(b.close * b.adj_factor_cumulative)
              FILTER (WHERE t.n = p.n + 120 AND b.high > b.low) AS ending
          FROM paths p JOIN calendar t ON t.n BETWEEN p.n - 62 AND p.n + 120
          JOIN prices b ON b.date = t.d AND b.isin = p.isin AND b.date < DATE '2024-01-01'
          WHERE p.outcome = 'complete'
          GROUP BY p.d, p.isin
        )
        SELECT count(*), count(*) FILTER (WHERE
            r.signal_day = p.d AND r.finish_day = p.finish
            AND r.prior_count = 63 AND r.future_count = 120 AND r.switches = p.switched
            AND abs(r.turnover63 / m.avg_turnover_63d - 1) < 1e-9
            AND abs(r.highest / r.opening - p.peak) < 1e-12
            AND abs(r.ending / r.opening - p.terminal) < 1e-12
            AND (r.ending <= r.opening) = (p.terminal <= 1)
            AND (r.highest / r.opening >= 1.2) = (p.peak >= 1.2)
            AND (r.highest / r.opening >= 1.5) = (p.peak >= 1.5)
            AND (r.highest / r.opening >= 2) = (p.peak >= 2)
            AND EXISTS (SELECT 1 FROM identity_map i
              WHERE i.isin = p.isin AND i.symbol = p.symbol
              AND p.d BETWEEN i.valid_from AND i.valid_to)),
            count(DISTINCT p.isin), count(DISTINCT p.d), max(p.finish)
        FROM paths p LEFT JOIN rebuilt r USING (d, isin)
        LEFT JOIN membership m ON m.isin = p.isin AND m.symbol = p.symbol AND m.rebalance_date = p.d
        WHERE p.outcome = 'complete'
    """).fetchone()
    total, verified, identities, dates, last = counts
    require(total > 0 and verified == total, f"Reconciled {verified} of {total} complete paths")
    require(str(last) < '2024-01-01', 'Holdout boundary crossed')
    return dict(verified=verified, identifiers=identities, signal_dates=dates, last_outcome=str(last))


def series_check(c, original):
    """Re-match from scratch after excluding any non-EQ follow-up session."""
    checks = {}
    summary = {}
    for era in ('early', 'later'):
        rows = c.execute("""
            SELECT d, isin, peak, terminal, mom, volatility, liquidity, f1, f2, f3, f4, f5, f6, f7
            FROM paths WHERE era = ? AND outcome = 'complete' AND switched = 0
            ORDER BY d, isin
        """, [era]).fetchall()
        months = {}
        for day, key, *values in rows:
            ids, features = months.setdefault(day, ([], []))
            ids.append(key)
            features.append(values)
        require(len(months) == original[era]['months'], 'EQ sensitivity lost a full signal month')
        sample = [(ids, np.asarray(values, dtype=float)) for ids, values in months.values()]
        w = weights(len(sample))
        # Only observed complete paths enter this sensitivity. Do not infer the
        # series of unclassified paths or publish imputed frequency bounds.
        checks[era] = {str(t): compare(sample, t, w, 0) for t in LEVELS}
        summary[era] = {
            'complete': len(rows),
            'excluded': original[era]['audit']['complete'] - len(rows),
            'by_level': {k: {s: v[s] for s in ('hits', 'pairs', 'frequency')}
                         for k, v in checks[era].items()}
        }
    summary['passed'] = {
        str(t): [name for i, name in enumerate(SPEC['features'])
                 if gate([checks[e][str(t)] for e in checks], i)]
        for t in LEVELS
    }
    return summary


def audit(root):
    manifest = json.loads((HERE / 'frozen.json').read_text())
    require(manifest['revision'] == SPEC['snapshot'], 'Unexpected archive revision')
    with connect(root, manifest) as c:
        report = run(c)
        counts = verify_paths(c)
        require(counts['verified'] == sum(report[e]['audit']['complete'] for e in ('early', 'later')),
                'Complete population changed during audit')
        return dict(**counts, original_passed=report['passed'], eq_only=series_check(c, report))


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--private', type=Path, required=True, help='Existing private ALPHA archive')
    root = cli.parse_args().private.resolve()
    require(root.is_dir() and not root.is_relative_to(HERE.parent), 'Use a private archive outside the checkout')
    os.umask(0o077)
    metadata = dict(protocol='ALPHA-002.v1 post-study verification', snapshot=SPEC['snapshot'],
                    files={p.name: digest(p) for p in HERE.iterdir() if p.suffix in ('.py', '.json', '.sql')})
    record(root, state='started', **metadata)
    try:
        result = audit(root)
        atomic(root / 'winner_audit.json', dict(**metadata, **result))
        record(root, state='completed', results=result, **metadata)
        print(json.dumps(result, indent=2))
    except Exception as exc:
        record(root, state='failed', reason=type(exc).__name__, **metadata)
        raise
