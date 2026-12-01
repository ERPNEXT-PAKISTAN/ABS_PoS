"""Item lookup and quick entry for the current ABC POS counter."""

import math
from io import BytesIO

import frappe
from erpnext.stock.utils import get_valuation_method
from frappe import _
from frappe.utils import cint, today
from PIL import Image, UnidentifiedImageError
from pypika.terms import ExistsCriterion

from klik_pos.abc_pos.utils import get_current_pos_profile
from klik_pos.api.access import is_manager, require_profile, require_user
from klik_pos.api.item import fetch_item_balance
from klik_pos.api.item_history import can_view_warehouse_stock, get_warehouse_quantities
from klik_pos.api.sales_invoice import get_current_pos_opening_entry


def _profile():
	require_user()
	return require_profile(get_current_pos_profile().name)


def _allowed_groups(profile):
	return [row.item_group for row in (profile.get("item_groups") or []) if row.item_group]


def _text(value, label, required=False):
	if value is None:
		value = ""
	if not isinstance(value, str):
		frappe.throw(_("{0} must be text.").format(label))
	value = value.strip()
	if (required and not value) or len(value) > 140 or (value and not value.isprintable()):
		frappe.throw(_("Enter a valid {0} (up to 140 characters).").format(label))
	return value


def _active_prices(price, item_code, uom, price_list):
	date = today()
	return (
		(price.item_code == item_code)
		& (price.uom == uom)
		& (price.price_list == price_list)
		& (price.selling == 1)
		& (price.customer.isnull() | (price.customer == ""))
		& (price.batch_no.isnull() | (price.batch_no == ""))
		& (price.valid_from.isnull() | (price.valid_from <= date))
		& (price.valid_upto.isnull() | (price.valid_upto >= date))
	)


def _get_item(profile, item_code, *, for_update=False):
	item = frappe.get_doc("Item", item_code, for_update=for_update)
	item.check_permission("read")
	groups = _allowed_groups(profile)
	if item.disabled or not item.is_stock_item or not item.is_sales_item or (groups and item.item_group not in groups):
		frappe.throw(_("This item is outside the current POS catalog."), frappe.PermissionError)
	return item


def _select_options(fieldname):
	field = frappe.get_meta("Item").get_field(fieldname)
	return [value.strip() for value in (field.options or "").splitlines() if value.strip()] if field else []


def _uploaded_image():
	request = getattr(frappe.local, "request", None)
	return request.files.get("image") if request is not None else None


def _save_image(item, upload):
	item.check_permission("write")
	max_size = 5 * 1024 * 1024
	content = upload.stream.read(max_size + 1)
	if len(content) > max_size:
		frappe.throw(_("Choose an image smaller than 5 MB."))
	extensions = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}
	try:
		with Image.open(BytesIO(content)) as image:
			extension = extensions.get(image.format)
			if not extension or image.width * image.height > 20_000_000:
				frappe.throw(_("Choose a JPG, PNG, or WebP image up to 20 megapixels."))
			image.verify()
	except (UnidentifiedImageError, OSError, SyntaxError, Image.DecompressionBombError):
		frappe.throw(_("The selected file is not a valid image."))

	attachment = frappe.get_doc({
		"doctype": "File",
		"file_name": f"item-photo.{extension}",
		"content": content,
		"is_private": 0,
		"attached_to_doctype": "Item",
		"attached_to_name": item.name,
		"attached_to_field": "image",
	}).insert()
	item.image = attachment.file_url
	item.save()


def _details(profile, item):
	price = frappe.qb.DocType("Item Price")
	prices = (
		frappe.qb.from_(price)
		.select(price.price_list_rate, price.currency)
		.where(_active_prices(price, item.name, item.stock_uom, profile.selling_price_list))
		.orderby(price.valid_from, price.modified, order=frappe.qb.desc)
		.limit(1)
		.run(as_dict=True)
	) if profile.selling_price_list else []
	current_price = prices[0] if prices else None
	available = fetch_item_balance(item.name, profile.warehouse)
	return {
		"id": item.name,
		"name": item.item_name,
		"category": item.item_group,
		"custom_type": item.get("custom_type"),
		"uom": item.stock_uom,
		"image": item.image,
		"valuation_method": get_valuation_method(item.name, profile.company),
		"warehouses": get_warehouse_quantities(item.name, profile.company) if can_view_warehouse_stock() else None,
		"can_upload_image": item.has_permission("write"),
		"barcodes": [row.barcode for row in item.barcodes if row.barcode],
		"available": available,
		"price": current_price.price_list_rate if current_price else None,
		"currency": current_price.currency if current_price else profile.currency,
		"price_list": profile.selling_price_list,
		"warehouse": profile.warehouse,
		"profile": profile.name,
		"can_view_stock": frappe.has_permission("Stock Entry", "read"),
		"can_add_barcode": item.has_permission("write"),
		"can_add_to_sale": bool(current_price and available > 0 and not profile.get("custom_use_scanner_fully") and get_current_pos_opening_entry()),
	}


@frappe.whitelist()
def get_options():
	profile = _profile()
	can_create = frappe.has_permission("Item", "create")
	groups = _allowed_groups(profile)
	group_filters = {"name": ["in", groups]} if groups else {"is_group": 0}
	price_currency = frappe.db.get_value("Price List", profile.selling_price_list, "currency") if profile.selling_price_list else None
	return {
		"can_create": can_create,
		"can_set_price": bool(profile.selling_price_list and frappe.has_permission("Item Price", "create")),
		"can_review": is_manager(),
		"uses_naming_series": frappe.db.get_default("item_naming_by") == "Naming Series",
		"price_list": profile.selling_price_list,
		"currency": price_currency or profile.currency,
		"groups": frappe.get_list("Item Group", filters=group_filters, pluck="name", limit=0, order_by="name asc") if frappe.has_permission("Item Group", "read") else [],
		"can_upload_on_create": can_create and frappe.has_permission("Item", "write"),
		"units": frappe.get_list("UOM", filters={"enabled": 1}, pluck="name", limit=0, order_by="name asc") if can_create else [],
		"types": _select_options("custom_type"),
		"valuation_methods": _select_options("valuation_method"),
	}


@frappe.whitelist()
def search_items(query="", offset=0, review="", item_group=""):
	profile = _profile()
	query = _text(query, _("search"))
	item_group = _text(item_group, _("item group"))
	if review and (review not in ("missing_barcode", "missing_price") or not is_manager()):
		frappe.throw(_("You do not have permission to review this item data."), frappe.PermissionError)

	item = frappe.qb.DocType("Item")
	barcode = frappe.qb.DocType("Item Barcode")
	filters = {"disabled": 0, "is_stock_item": 1, "is_sales_item": 1}
	groups = _allowed_groups(profile)
	if groups:
		filters["item_group"] = ["in", groups]
	results = frappe.qb.get_query(
		"Item",
		fields=["name", "item_name", "item_group", "custom_type", "stock_uom", "image"],
		filters=filters,
		ignore_permissions=False,
		order_by="item_name asc, name asc",
		limit=31,
		offset=max(0, cint(offset)),
	)
	if item_group:
		results = results.where(item.item_group == item_group)
	barcodes = frappe.qb.from_(barcode).select(barcode.name).where((barcode.parent == item.name) & (barcode.barcode != ""))
	if query:
		pattern = f"%{query}%"
		results = results.where(
			item.name.like(pattern) | item.item_name.like(pattern) | ExistsCriterion(barcodes.where(barcode.barcode == query))
		)
	if review == "missing_barcode":
		results = results.where(ExistsCriterion(barcodes).negate())
	elif review == "missing_price" and profile.selling_price_list:
		price = frappe.qb.DocType("Item Price")
		prices = frappe.qb.from_(price).select(price.name).where(_active_prices(price, item.name, item.stock_uom, profile.selling_price_list))
		results = results.where(ExistsCriterion(prices).negate())
	rows = results.run(as_dict=True)
	return {"items": rows[:30], "has_more": len(rows) > 30}


@frappe.whitelist()
def get_details(item_code):
	profile = _profile()
	return _details(profile, _get_item(profile, _text(item_code, _("item code"), required=True)))


@frappe.whitelist()
def lookup_barcode(barcode):
	profile = _profile()
	barcode = _text(barcode, _("barcode"), required=True)
	item_code = frappe.db.get_value("Item Barcode", {"barcode": barcode}, "parent")
	return _details(profile, _get_item(profile, item_code)) if item_code else None


def _append_barcode(item, barcode):
	existing = frappe.db.get_value("Item Barcode", {"barcode": barcode}, "parent")
	if existing:
		if existing == item.name:
			return False
		frappe.throw(_("This barcode is already assigned to an item."))
	item.append("barcodes", {"barcode": barcode, "uom": item.stock_uom})
	return True


@frappe.whitelist(methods=["POST"])
def create_item(item_name, item_group, stock_uom, item_code="", custom_type="", barcode="", selling_price=None, valuation_method=""):
	profile = _profile()
	if not frappe.has_permission("Item", "create"):
		frappe.throw(_("You do not have permission to create items."), frappe.PermissionError)

	item_name = _text(item_name, _("item name"), required=True)
	item_group = _text(item_group, _("item group"), required=True)
	stock_uom = _text(stock_uom, _("stock unit"), required=True)
	uses_series = frappe.db.get_default("item_naming_by") == "Naming Series"
	item_code = _text(item_code, _("item code"), required=not uses_series)
	barcode = _text(barcode, _("barcode"))
	custom_type = _text(custom_type, _("item type"))
	valuation_method = _text(valuation_method, _("valuation method"))
	if valuation_method and valuation_method not in _select_options("valuation_method"):
		frappe.throw(_("Choose a valid valuation method."))
	groups = _allowed_groups(profile)
	group = frappe.get_doc("Item Group", item_group)
	group.check_permission("read")
	if (groups and item_group not in groups) or (not groups and group.is_group):
		frappe.throw(_("Choose an item group available at this counter."))
	unit = frappe.get_doc("UOM", stock_uom)
	unit.check_permission("read")
	if not unit.enabled:
		frappe.throw(_("Choose an enabled stock unit."))

	rate = None
	if selling_price not in (None, ""):
		if not profile.selling_price_list or not frappe.has_permission("Item Price", "create"):
			frappe.throw(_("You do not have permission to set the selling price."), frappe.PermissionError)
		try:
			rate = float(selling_price)
		except (TypeError, ValueError):
			frappe.throw(_("Enter a valid selling price."))
		if not math.isfinite(rate) or rate < 0:
			frappe.throw(_("Enter a non-negative selling price."))

	item = frappe.new_doc("Item")
	item.update({
		"item_code": item_code,
		"item_name": item_name,
		"item_group": item_group,
		"stock_uom": stock_uom,
		"custom_type": custom_type,
		"valuation_method": valuation_method,
		"is_stock_item": 1,
		"is_sales_item": 1,
	})
	if uses_series and not item.naming_series:
		item.naming_series = frappe.get_meta("Item").get_field("naming_series").options.splitlines()[0]
	if barcode:
		_append_barcode(item, barcode)
	item.insert()
	if upload := _uploaded_image():
		_save_image(item, upload)
	if rate is not None:
		frappe.get_doc({
			"doctype": "Item Price",
			"item_code": item.name,
			"price_list": profile.selling_price_list,
			"uom": item.stock_uom,
			"price_list_rate": rate,
		}).insert()
	return _details(profile, item)


@frappe.whitelist(methods=["POST"])
def add_barcode(item_code, barcode=None):
	profile = _profile()
	item = _get_item(profile, _text(item_code, _("item code"), required=True), for_update=True)
	item.check_permission("write")
	code = _text(barcode, _("barcode"), required=True) if barcode is not None else f"ABC-{frappe.generate_hash(length=12).upper()}"
	if _append_barcode(item, code):
		item.save()
	return _details(profile, item)


@frappe.whitelist(methods=["POST"])
def upload_image(item_code):
	profile = _profile()
	item = _get_item(profile, _text(item_code, _("item code"), required=True), for_update=True)
	upload = _uploaded_image()
	if upload is None:
		frappe.throw(_("Choose an image to upload."))
	_save_image(item, upload)
	return _details(profile, item)
