import unittest
from unittest.mock import patch
from collections import Counter

from apps.api import main


@patch.object(main, "rates", new_callable=Counter)
class Limits(unittest.TestCase):
    def test_login(self, rates):
        login = "/api/v1/auth/login"
        for _ in range(10):
            self.assertEqual(main.retry_after("a", "POST", login, 41), 0)
        self.assertEqual(main.retry_after("a", "POST", login + "/", 41), 19)
        self.assertEqual(main.retry_after("b", "POST", login, 41), 0)
        self.assertEqual(main.retry_after("a", "GET", "/", 41), 0)
        self.assertEqual(main.retry_after("a", "POST", login, 60), 0)

    def test_general(self, rates):
        for _ in range(600):
            self.assertEqual(main.retry_after("a", "GET", "/", 10), 0)
        self.assertEqual(main.retry_after("a", "GET", "/", 10), 50)
        self.assertEqual(main.retry_after("b", "GET", "/", 10), 0)
