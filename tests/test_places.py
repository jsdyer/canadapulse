import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from build_results import place_comparisons, place_report


class PlaceArticleTests(unittest.TestCase):
    def test_measured_zeros_language_and_incomplete_period(self):
        end = date(2025, 2, 5)
        history = [{'date': (end - timedelta(days=i)).isoformat(), 'views': int(i < 7)} for i in range(14)]
        topics = [{'project': project, 'title': 'Example', 'history': rows}
                  for project, rows in [('en.wikipedia', history), ('fr.wikipedia', history[:-1])]]
        snapshot = {'report_date': end.isoformat(), 'topics': topics}
        selection = [(t['project'], t['title']) for t in topics]
        days, rows = place_comparisons(snapshot, selection)
        self.assertEqual(days[-1], '2025-01-23')
        self.assertEqual(rows, [('en.wikipedia', 'Example', 7, 0)])
        self.assertIn('No prior views', place_report(snapshot, selection)[1])
