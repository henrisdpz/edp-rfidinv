import json
import unittest
from pathlib import Path

from apps.api.main import app


class Routes(unittest.TestCase):
    def test_documented_operations(self):
        contract = Path(__file__).resolve().parents[2] / "docs" / "openapi.json"
        documented = json.loads(contract.read_text(encoding="utf-8"))

        def operations(schema):
            return {
                (path, method): operation["operationId"]
                for path, methods in schema["paths"].items()
                for method, operation in methods.items()
                if method in {"get", "post", "put", "patch", "delete", "head", "options", "trace"}
            }

        self.assertEqual(operations(app.openapi()), operations(documented))
