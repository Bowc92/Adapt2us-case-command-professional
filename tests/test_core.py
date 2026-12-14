import unittest,tempfile
from pathlib import Path
from case_professional.core import Matters

class MatterTests(unittest.TestCase):
    def test_scope_and_roles(self):
        with tempfile.TemporaryDirectory() as d:
            m=Matters(Path(d)/"matters.db")
            m.create("firm","1","Synthetic matter","owner")
            m.grant("firm","1","owner","staff","staff")
            m.grant("firm","1","owner","viewer","viewer")
            m.log_time("firm","1","staff","x",30,"Research")
            self.assertEqual(len(m.entries("firm","1","viewer")),1)
            with self.assertRaises(PermissionError): m.entries("other","1","owner")
            with self.assertRaises(PermissionError): m.log_time("firm","1","viewer","y",30,"No")
            with self.assertRaises(PermissionError): m.grant("firm","1","staff","x","attorney")
    def test_no_admin_self_replacement(self):
        with tempfile.TemporaryDirectory() as d:
            m=Matters(Path(d)/"matters.db")
            m.create("firm","1","Synthetic","owner")
            with self.assertRaises(PermissionError): m.grant("firm","1","owner","owner","viewer")
