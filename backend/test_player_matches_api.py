import threading
import unittest
from unittest.mock import patch

from test_match_replay_api import FakeSupabase
import main


class PlayerMatchesApiTests(unittest.TestCase):
    def setUp(self):
        main.app_cache.clear()

    def tearDown(self):
        main.app_cache.clear()

    def test_both_player_slots_start_before_either_query_finishes(self):
        db = FakeSupabase({"matches": [
            {"match_id": "one", "player1": "A", "player2": "B", "surface": "Hard"},
            {"match_id": "two", "player1": "C", "player2": "A", "surface": "Hard"},
        ]})
        both_started = threading.Barrier(2, timeout=1)

        def fetch_after_both_started(build):
            query = build()
            both_started.wait()
            return query.execute().data

        with patch.object(main, "supabase", db), patch.object(main, "_paginate_select", fetch_after_both_started):
            result = main.get_player_matches("A", surface="hard")
        self.assertEqual({row["match_id"] for row in result["matches"]}, {"one", "two"})

    def test_normalization_surface_filter_deduplication_and_cache(self):
        db = FakeSupabase({"matches": [
            {"match_id": "one", "player1": "Player A", "player2": "Player A", "surface": "Hard"},
            {"match_id": "two", "player1": "B", "player2": "Player A", "surface": "Hard"},
            {"match_id": "three", "player1": "Player A", "player2": "B", "surface": "Clay"},
        ]})
        with patch.object(main, "supabase", db), patch.object(main, "execute_with_limit", lambda fn: fn()):
            result = main.get_player_matches(" Player   A ", surface=" HARD ")
            self.assertEqual({row["match_id"] for row in result["matches"]}, {"one", "two"})
            self.assertEqual(len(result["matches"]), 2)
            query_count = len(db.queries)
            self.assertEqual(main.get_player_matches("Player A", surface="Hard"), result)
            self.assertEqual(len(db.queries), query_count)

    def test_unfiltered_history_keeps_all_surfaces_and_paginates(self):
        rows = [{"match_id": str(i), "player1": "A", "player2": "B", "surface": "Hard"} for i in range(1001)]
        rows.append({"match_id": "clay", "player1": "B", "player2": "A", "surface": "Clay"})
        db = FakeSupabase({"matches": rows})
        with patch.object(main, "supabase", db), patch.object(main, "execute_with_limit", lambda fn: fn()):
            self.assertEqual(len(main.get_player_matches("A", surface=None)["matches"]), 1002)

    def test_query_failure_is_not_cached_and_next_request_can_retry(self):
        with patch.object(main, "_paginate_select", side_effect=RuntimeError("unavailable")):
            with self.assertRaisesRegex(RuntimeError, "unavailable"):
                main.get_player_matches("A", surface=None)
        db = FakeSupabase({"matches": []})
        with patch.object(main, "supabase", db), patch.object(main, "execute_with_limit", lambda fn: fn()):
            self.assertEqual(main.get_player_matches("A", surface=None), {"matches": []})
            self.assertEqual(len(db.queries), 2)


if __name__ == "__main__":
    unittest.main()
