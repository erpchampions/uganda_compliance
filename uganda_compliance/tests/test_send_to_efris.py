# Copyright (c) 2026, ERP Champions Ltd and contributors
# See license.txt
"""
Tests for the manual "Submit To EFRIS" endpoint.

They stub the database and the call to URA, so they need no site and send nothing.
"""

import json
import unittest
from unittest.mock import MagicMock, patch

import frappe

from uganda_compliance.efris.api_classes import e_invoice

MODULE = "uganda_compliance.efris.api_classes.e_invoice"


def _throw(message, *args, **kwargs):
	raise frappe.ValidationError(message)


def make_invoice(**values):
	fields = {
		"name": "SINV-0001",
		"docstatus": 1,
		"is_return": 0,
		"efris_invoice": 1,
		"efris_irn": None,
	}
	fields.update(values)
	invoice = MagicMock()
	invoice.get.side_effect = fields.get
	for fieldname, value in fields.items():
		setattr(invoice, fieldname, value)
	return invoice


class TestSendToEfris(unittest.TestCase):
	def setUp(self):
		self.invoice = make_invoice()
		patchers = {
			"get_doc": patch(f"{MODULE}.frappe.get_doc", return_value=self.invoice),
			"throw": patch(f"{MODULE}.frappe.throw", side_effect=_throw),
			"translate": patch(f"{MODULE}._", side_effect=lambda text: text),
			"send": patch(f"{MODULE}.on_submit_sales_invoice"),
		}
		for name, patcher in patchers.items():
			setattr(self, name, patcher.start())
			self.addCleanup(patcher.stop)

	def test_loads_the_invoice_by_name_and_sends_it(self):
		result = e_invoice.send_to_efris(name="SINV-0001")

		self.get_doc.assert_called_once_with("Sales Invoice", "SINV-0001", for_update=True)
		self.invoice.check_permission.assert_called_once_with("submit")
		self.send.assert_called_once_with(self.invoice, "manual_submit")
		self.assertEqual(result["status"], "success")

	def test_a_document_from_the_browser_is_never_fiscalised(self):
		tampered = {"name": "SINV-0001", "doctype": "Sales Invoice", "grand_total": 1}

		for doc in (tampered, json.dumps(tampered)):
			self.get_doc.reset_mock()
			self.send.reset_mock()

			e_invoice.send_to_efris(doc=doc)

			self.get_doc.assert_called_once_with("Sales Invoice", "SINV-0001", for_update=True)
			self.send.assert_called_once_with(self.invoice, "manual_submit")

	def test_a_plain_name_is_accepted_as_doc(self):
		e_invoice.send_to_efris(doc="SINV-0001")

		self.get_doc.assert_called_once_with("Sales Invoice", "SINV-0001", for_update=True)

	def test_missing_name_is_refused(self):
		for kwargs in ({}, {"doc": {}}, {"doc": json.dumps({"grand_total": 1})}):
			with self.assertRaises(frappe.ValidationError):
				e_invoice.send_to_efris(**kwargs)

		self.get_doc.assert_not_called()
		self.send.assert_not_called()

	def test_permission_is_checked_before_sending(self):
		self.invoice.check_permission.side_effect = frappe.PermissionError

		with self.assertRaises(frappe.PermissionError):
			e_invoice.send_to_efris(name="SINV-0001")

		self.send.assert_not_called()

	def test_a_draft_or_cancelled_invoice_is_refused(self):
		for docstatus in (0, 2):
			self.get_doc.return_value = make_invoice(docstatus=docstatus)

			with self.assertRaises(frappe.ValidationError):
				e_invoice.send_to_efris(name="SINV-0001")

		self.send.assert_not_called()

	def test_a_non_efris_invoice_is_refused(self):
		self.get_doc.return_value = make_invoice(efris_invoice=0)

		with self.assertRaises(frappe.ValidationError):
			e_invoice.send_to_efris(name="SINV-0001")

		self.send.assert_not_called()

	def test_an_invoice_with_an_fdn_is_not_sent_again(self):
		self.get_doc.return_value = make_invoice(efris_irn="325043056046")

		with self.assertRaises(frappe.ValidationError):
			e_invoice.send_to_efris(name="SINV-0001")

		self.send.assert_not_called()
