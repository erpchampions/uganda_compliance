"""What ERP Champions charges around EFRIS, shown in the setup wizard.

One place for the prices and the hub's payment pages. Nothing here locks a feature:
paying is checked by the ERP Champions hub, never inside this app.
"""

import frappe
from frappe.utils import getdate, nowdate

HUB_URL = "https://hub.erpchampions.com"
ONLINE_PAYMENT_URL = HUB_URL + "/efris/online"
SETUP_SERVICE_URL = HUB_URL + "/efris/setup-service"
TERMS_URL = "https://erpchampions.com/legal/terms"

OFFER = {
	"online_ugx": 1_200_000,
	"online_usd": 300,
	"launch_ugx": 999_000,
	"launch_usd": 249,
	"launch_until": "2027-01-31",
	"manufacturer_ugx": 2_880_000,
	"manufacturer_usd": 750,
	"setup_from_ugx": 499_000,
	"travel_kampala_ugx_per_day": 100_000,
}


def launch_offer_on(date=None):
	return getdate(date or nowdate()) <= getdate(OFFER["launch_until"])


@frappe.whitelist()
def get_efris_offer():
	return {
		**OFFER,
		"launch_offer_on": launch_offer_on(),
		"online_payment_url": ONLINE_PAYMENT_URL,
		"setup_service_url": SETUP_SERVICE_URL,
		"terms_url": TERMS_URL,
	}
