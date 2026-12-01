"""Move existing POS records to the new names before syncing the fixtures."""

import frappe
from frappe.model.rename_doc import rename_doc


RECORDS = (
	("Module Def", "KLiK PoS", "ABC POS"),
	("DocType", "ABS POS Settings", "ABC POS Settings"),
	("DocType", "ABS Checkout Request", "ABC Checkout Request"),
	("DocType", "ABS Item Pricing Policy", "ABC Item Pricing Policy"),
	("DocType", "Klik Sales Invoice Reference", "ABC Sales Invoice Reference"),
	("Print Format", "ABS Thermal Receipt", "ABC Thermal Receipt"),
	("Workspace", "Klik POS", "ABC POS"),
	("Desktop Icon", "Klik POS", "ABC POS Workspace"),
)


def execute():
	frappe.cache.delete_value("app_modules")
	frappe.cache.delete_value("installed_app_modules")
	frappe.setup_module_map()
	pending = [(doctype, old, new) for doctype, old, new in RECORDS if frappe.db.exists(doctype, old)]
	for doctype, old, new in pending:
		if frappe.db.exists(doctype, new):
			frappe.throw(f"Cannot rename {doctype} {old}: {new} already exists.")

	for doctype, old, new in pending:
		rename_doc(doctype, old, new, validate=False, rebuild_search=False, show_alert=False)

	receipt = "ABC Thermal Receipt"
	if ("Print Format", "ABS Thermal Receipt", receipt) in pending:
		html = frappe.db.get_value("Print Format", receipt, "html") or ""
		html = html.replace("ABS Thermal Receipt", receipt).replace("ABS POS Settings", "ABC POS Settings")
		frappe.db.set_value("Print Format", receipt, "html", html, update_modified=False)

	if frappe.db.exists("Workspace", "ABC POS"):
		workspace = frappe.get_doc("Workspace", "ABC POS")
		workspace.title = workspace.label = "ABC POS"
		workspace.type = workspace.type or "Workspace"
		for old, new in (
			("Klik POS", "ABC POS"),
			("ABS POS", "ABC POS"),
			("ABS Item Pricing Policy", "ABC Item Pricing Policy"),
		):
			workspace.content = (workspace.content or "").replace(old, new)
			for shortcut in workspace.shortcuts:
				shortcut.label = (shortcut.label or "").replace(old, new)

		for shortcut in workspace.shortcuts:
			if (shortcut.url or "").rstrip("/") in ("/klik_pos", "/abs_pos", "/abs_pos/pos"):
				shortcut.url = "/abc_pos/pos"
		workspace.save(ignore_permissions=True)
