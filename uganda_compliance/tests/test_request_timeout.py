# Copyright (c) 2026, ERP Champions Ltd and contributors
# See license.txt
"""
Tests for the HTTP call to URA. They stub the network, so nothing is sent.
"""

import unittest
from unittest.mock import MagicMock, patch

import frappe
import requests

from uganda_compliance.efris.api_classes import request_utils

MODULE = "uganda_compliance.efris.api_classes.request_utils"
URL = "https://efris.example.invalid/getInformation"


def _throw(message, *args, **kwargs):
	raise kwargs.get("exc", frappe.ValidationError)(message)


class TestPostReq(unittest.TestCase):
	def setUp(self):
		patchers = {
			"post": patch(f"{MODULE}.requests.post", return_value=MagicMock(text='{"ok": 1}')),
			"throw": patch(f"{MODULE}.frappe.throw", side_effect=_throw),
			"log": patch(f"{MODULE}.frappe.log"),
			"translate": patch(f"{MODULE}._", side_effect=lambda text: text),
			"log_error": patch(f"{MODULE}.efris_log_error"),
		}
		for name, patcher in patchers.items():
			setattr(self, name, patcher.start())
			self.addCleanup(patcher.stop)

	def test_request_is_sent_with_a_timeout(self):
		response = request_utils.post_req("{}", URL)

		self.assertEqual(response, '{"ok": 1}')
		self.assertEqual(self.post.call_args.args[0], URL)
		self.assertEqual(self.post.call_args.kwargs["timeout"], request_utils.EFRIS_REQUEST_TIMEOUT)

	def test_timeout_is_reported_and_logged(self):
		for error in (requests.exceptions.ConnectTimeout, requests.exceptions.ReadTimeout):
			self.post.side_effect = error
			self.log_error.reset_mock()

			with self.assertRaises(request_utils.EFRISTimeoutError) as raised:
				request_utils.post_req("{}", URL)

			self.assertIn("did not respond", str(raised.exception))
			self.log_error.assert_called_once()

	def test_other_network_errors_are_not_reported_as_timeouts(self):
		self.post.side_effect = requests.exceptions.ConnectionError("refused")

		with self.assertRaises(requests.exceptions.ConnectionError):
			request_utils.post_req("{}", URL)

	def test_missing_url_is_refused_before_any_request(self):
		with self.assertRaises(frappe.ValidationError):
			request_utils.post_req("{}", None)

		self.post.assert_not_called()


class TestGetAESKey(unittest.TestCase):
	"""The key exchange is the first call to URA, so it is where a timeout usually shows."""

	def setUp(self):
		from uganda_compliance.efris.api_classes import encryption_utils

		self.encryption_utils = encryption_utils
		patcher = patch("uganda_compliance.efris.api_classes.encryption_utils.post_req")
		self.post_req = patcher.start()
		self.addCleanup(patcher.stop)
		log = patch("uganda_compliance.efris.api_classes.encryption_utils.efris_log_error")
		self.log_error = log.start()
		self.addCleanup(log.stop)

	def _get_key(self):
		return self.encryption_utils.get_AES_key("1000000000", "1000000000_01", MagicMock(), URL, "")

	def test_timeout_is_passed_on(self):
		self.post_req.side_effect = request_utils.EFRISTimeoutError("did not respond")

		with self.assertRaises(request_utils.EFRISTimeoutError):
			self._get_key()

	def test_other_errors_still_return_no_key(self):
		self.post_req.return_value = "not json"

		self.assertIsNone(self._get_key())
		self.log_error.assert_called_once()
