from pathlib import Path
import sys
import unittest
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from history_pages import describe
import collect

def row(url, status):
    return dict(state='present',resources=[dict(id='a',url=url,format='CSV',check=dict(status=status))])

class History(unittest.TestCase):
    def test_only_same_checked_link_can_recover(self):
        current=row('a','reachable')
        self.assertEqual(describe(current,row('a','blocked'))['events'],['Reachable again'])
        self.assertEqual(describe(current,row('b','blocked'))['events'],['File list or links changed'])
        self.assertEqual(describe(current,row('a','not_checked'))['events'],[])
        self.assertEqual(describe(row('a','not_checked'),None)['state'],'Untested')

    def test_retry_metadata(self):
        with patch.object(collect,'request',side_effect=[TimeoutError(),123]),patch.object(collect.time,'sleep'):
            self.assertEqual(collect.metadata_request('https://example.org'),123)
