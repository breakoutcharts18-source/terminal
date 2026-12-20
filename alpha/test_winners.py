import unittest
import duckdb
import numpy as np
from winners import pair, gate, HERE


class Discovery(unittest.TestCase):
    def test_matching(self):
        x=np.array([[1.5,1,0,1,10],[1.2,1.1,0,1,10],[1.1,.9,9,1,10],[1,.9,11,1,10]])
        self.assertEqual(pair(x,1.5,True).tolist(),[[0,2]])
        self.assertEqual(pair(x,1.5,False).tolist(),[[0,1]])
        self.assertFalse(len(pair(x[[0,3]],1.5,True)))

    def test_uncertainty(self):
        r=dict(pairs=120,hits=180,matched_isins=110,active_months=31,lower=[1],upper=[2],any_miss=[1],first_per_id=[1])
        self.assertTrue(gate([r,r],0))
        for change in [dict(lower=[0]),dict(any_miss=[-1]),dict(active_months=23)]:
            self.assertFalse(gate([r,{**r,**change}],0))

    def path(self,edits=''):
        with duckdb.connect() as c:
            c.execute("""
            create table calendar as select n,date '2014-01-01'+n::int d from range(300) t(n);
            create table membership as select d rebalance_date,'INE1' isin,'A' symbol from calendar where n=140;
            create table actions(symbol varchar,ex_date date,type varchar);
            create table prices as select n k,d as date,'A' symbol,'INE1' isin,'EQ' series,
            101 high,99 low,100 as open,100 as close,1000 volume,1 adj_factor_cumulative,100 adj_close from calendar;
            """+edits)
            c.execute((HERE/'winners.sql').read_text())
            return c.sql('select outcome,peak,f1,f2,f3,f4,f5,f6,f7 from paths').fetchone()

    def test_boundaries_and_identity(self):
        base=self.path('update prices set high=220 where k=145;')
        self.assertEqual(base[:2],('complete',1))
        changed=self.path("update prices set series='BE',symbol='B',adj_close=120,high=121,close=120 where k>=150;")
        self.assertEqual(changed[:2],('complete',1.2))
        self.assertEqual(base[2:],changed[2:])
        self.assertEqual(self.path("update prices set isin='INE2' where k=160;")[0],'identity_or_session_gap')
        self.assertEqual(self.path('update prices set high=low where k=260;')[0],'flat_end')
        self.assertEqual(self.path("update prices set series='BE' where k=141;")[0],'no_open')
        self.assertEqual(self.path('update prices set adj_close=140 where k=261;')[1],1)


if __name__=='__main__':
    unittest.main()
