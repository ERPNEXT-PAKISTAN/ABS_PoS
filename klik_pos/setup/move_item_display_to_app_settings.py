"""Consolidate item label preferences into ABC POS Settings."""

import frappe


def execute():
	field = "POS Profile-custom_item_display"
	if not frappe.db.exists("Custom Field", field):
		return

	if not frappe.db.get_single_value("ABC POS Settings", "item_display"):
		choices = frappe.get_all("POS Profile", filters={"disabled": 0}, pluck="custom_item_display")
		display = "Item Code" if choices and all(choice == "Item Code" for choice in choices) else "Item Name"
		frappe.db.set_single_value("ABC POS Settings", "item_display", display)

	frappe.delete_doc("Custom Field", field, ignore_permissions=True)
