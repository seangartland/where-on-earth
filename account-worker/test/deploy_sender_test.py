import importlib.util
import json
import sys
import types
import unittest
from pathlib import Path


credentials = types.ModuleType("dynamic_credentials")
credentials.add_surrogate_to_request = lambda *args, **kwargs: None
credentials.read_json_response = lambda response: json.load(response)
sys.modules["dynamic_credentials"] = credentials
spec = importlib.util.spec_from_file_location("account_deploy", Path(__file__).parent.parent / "deploy.py")
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)


class EmailSenderBindingsTest(unittest.TestCase):
    def test_explicit_sender_choices(self):
        for sender in ("cloudflare", "resend", "sink"):
            with self.subTest(sender=sender):
                selected, bindings = deploy.email_sender_bindings(
                    {}, {"WOE_EMAIL_SENDER": sender})
                self.assertEqual(selected, sender)
                self.assertEqual(bindings[0], {
                    "type": "plain_text", "name": "EMAIL_SENDER", "text": sender})
                self.assertEqual(
                    any(binding["type"] == "send_email" for binding in bindings),
                    sender == "cloudflare")

    def test_persisted_choice_is_used_without_an_override(self):
        selected, bindings = deploy.email_sender_bindings({"email_sender": "cloudflare"}, {})
        self.assertEqual(selected, "cloudflare")
        self.assertIn({"type": "send_email", "name": "EMAIL"}, bindings)


if __name__ == "__main__":
    unittest.main()
