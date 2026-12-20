"""Independent reconstruction of complete paths and checks on exclusions."""
import unittest

import duckdb

from verify_winners import verify_paths


class Verification(unittest.TestCase):
    def setUp(self):
        self.c = duckdb.connect()
        self.addCleanup(self.c.close)
        self.c.execute("""
            CREATE TABLE calendar AS SELECT n, DATE '2014-01-01' + n::INT d FROM range(200) t(n);
            CREATE TABLE paths AS SELECT 70 n, DATE '2014-03-12' d, DATE '2014-07-10' finish,
              'A' symbol, 'INE1' isin, 1.5 peak, 1.1 terminal, 1 switched, 'complete' outcome;
            INSERT INTO paths SELECT n, d, finish, 'B', 'INE2', NULL, NULL, 0, 'identity_or_session_gap' FROM paths;
            CREATE TABLE membership AS SELECT d rebalance_date, symbol, isin, 1000 avg_turnover_63d FROM paths;
            CREATE TABLE identity_map AS SELECT symbol, isin, d valid_from, finish valid_to FROM paths;
            CREATE TABLE prices AS SELECT d AS date, 'INE1' isin, if(n=90,'BE','EQ') series,
              1000 turnover, 200 AS open, 310 high, 190 low,
              CASE n WHEN 70 THEN 305 WHEN 90 THEN 300 WHEN 190 THEN 220 WHEN 191 THEN 310 ELSE 200 END AS close,
              0.5 adj_factor_cumulative FROM calendar
        """)

    def test_calendar_and_adjusted_closes(self):
        # The signal close, all intraday highs and the 121st close exceed the true peak.
        self.assertEqual(verify_paths(self.c), dict(verified=1, identifiers=1, signal_dates=1,
                                                    last_outcome='2014-07-10'))

    def test_reconciliation_rejects_drift(self):
        for edit in [
            "DELETE FROM prices WHERE date = DATE '2014-04-02'",
            "UPDATE prices SET series = 'EQ'",
            "UPDATE prices SET series = 'BE' WHERE date = DATE '2014-03-13'",
            "UPDATE prices SET turnover = 5000 WHERE date = DATE '2014-03-12'",
            "UPDATE prices SET high = low WHERE date = DATE '2014-07-10'",
            "UPDATE paths SET peak = 1.8",
            "UPDATE paths SET terminal = 1.2",
            "UPDATE paths SET finish = DATE '2014-07-09'",
            "UPDATE paths SET finish = DATE '2024-01-01'",
            "UPDATE identity_map SET valid_from = DATE '2014-03-13'",
            "DELETE FROM membership",
            "DELETE FROM paths WHERE outcome = 'complete'",
        ]:
            with self.subTest(edit=edit):
                self.c.begin()
                try:
                    self.c.execute(edit)
                    with self.assertRaises(ValueError):
                        verify_paths(self.c)
                finally:
                    self.c.rollback()


if __name__ == '__main__':
    unittest.main()
