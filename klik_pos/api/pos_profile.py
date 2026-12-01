import frappe
from frappe import _

from klik_pos.api.access import require_profile
from klik_pos.api.sales_invoice import get_current_pos_opening_entry
from klik_pos.abc_pos.utils import get_current_pos_profile


@frappe.whitelist()
def get_pos_profiles_for_user():
	"""
	Return a list of POS Profiles assigned to the current user.

	Permission hierarchy:
	1. User Permissions (first level) - if exists, only return these profiles
	2. Applicable Users table (second level) - fallback if no User Permissions

	Returns selectable profiles with their company, currency, and default flag.
	"""
	user = frappe.session.user

	# Check for User Permissions first (first-level permission)
	user_permission_profiles = _get_user_permission_profiles(user)

	if user_permission_profiles:
		return _build_profiles_with_defaults(user_permission_profiles, user, require_applicable_user=True)

	# Fall back to Applicable Users table (second-level permission)
	applicable_user_profiles = _get_applicable_user_profiles(user)
	return _build_profiles_with_defaults(applicable_user_profiles, user, require_applicable_user=False)


def _get_user_permission_profiles(user):
	"""Get explicit POS Profile names from User Permissions."""
	user_permissions = frappe.get_all(
		"User Permission",
		filters={"user": user, "allow": "POS Profile"},
		fields=["for_value"],
	)

	if not user_permissions:
		return []

	# Keep explicit restrictions even when all of the allowed profiles are disabled.
	return [permission["for_value"] for permission in user_permissions]


def _get_applicable_user_profiles(user):
	"""Get enabled POS Profiles where user is in Applicable Users table."""
	all_profiles = frappe.get_all("POS Profile", filters={"disabled": 0}, fields=["name"])

	profiles = []
	for profile in all_profiles:
		user_entry = frappe.get_all(
			"POS Profile User", filters={"parent": profile.name, "user": user}, fields=["user"], limit=1
		)
		if user_entry:
			profiles.append(profile.name)

	return profiles


def _build_profiles_with_defaults(profile_names, user, require_applicable_user=False):
	"""
	Build list of profiles with default flags.

	Args:
	    profile_names: List of profile names to process
	    user: Current user
	    require_applicable_user: If True, skip profiles where user is not in Applicable Users

	Returns:
	    Selectable profiles with display details
	"""
	profiles_with_default = []

	for profile_name in dict.fromkeys(profile_names):
		try:
			profile_data = _get_profile_default_status(profile_name, user)

			# Skip if user not in Applicable Users and it's required
			if require_applicable_user and not profile_data["in_applicable_users"]:
				frappe.logger().info(
					f"User {user} has User Permission for {profile_name} "
					f"but is not in Applicable Users - skipping"
				)
				continue

			if frappe.db.get_value("POS Profile", profile_name, "disabled") != 0:
				continue
			profile = require_profile(profile_name)
			profiles_with_default.append({
				"name": profile.name,
				"is_default": profile_data["is_default"],
				"company": profile.company,
				"currency": profile.currency,
			})
		except (frappe.PermissionError, frappe.DoesNotExistError):
			frappe.clear_last_message()
			continue

	return sorted(profiles_with_default, key=lambda profile: (not profile["is_default"], profile["name"].casefold()))


def _get_profile_default_status(profile_name, user):
	"""
	Get default status for a profile and check if user is in Applicable Users.

	Returns:
	    dict: {'is_default': bool, 'in_applicable_users': bool}
	"""
	user_entry = frappe.get_all(
		"POS Profile User", filters={"parent": profile_name, "user": user}, fields=["default"], limit=1
	)

	in_applicable_users = bool(user_entry)
	is_default = False

	if user_entry:
		default_value = user_entry[0].get("default")
		# Handle both integer (0/1) and boolean values
		is_default = default_value in (1, True)

	return {"is_default": is_default, "in_applicable_users": in_applicable_users}


@frappe.whitelist()
def get_pos_details():
	# Determine active POS Profile: prefer the one from the current open entry if any
	current_opening_entry = get_current_pos_opening_entry()
	if current_opening_entry:
		opening_doc = frappe.get_doc("POS Opening Entry", current_opening_entry)
		pos = frappe.get_doc("POS Profile", opening_doc.pos_profile)
	else:
		pos = get_current_pos_profile()

	pos = require_profile(pos.name)
	business_type = pos.custom_business_type
	print_format = pos.custom_pos_printformat

	# Get default customer details if set
	default_customer = None
	if pos.customer:
		customer_doc = frappe.get_doc("Customer", pos.customer)
		default_customer = {
			"id": customer_doc.name,
			"name": customer_doc.customer_name,
			"email": customer_doc.email_id or "",
			"phone": customer_doc.mobile_no or "",
			"customer_type": customer_doc.customer_type,
			"territory": customer_doc.territory,
			"customer_group": customer_doc.customer_group,
			"default_currency": customer_doc.default_currency,
		}
	details = {
		"name": pos.name,
		"business_type": business_type,
		"print_format": print_format,
		"currency": pos.currency,
		"company": pos.company,
		"company_currency": frappe.get_cached_value("Company", pos.company, "default_currency"),
		"currency_symbol": frappe.db.get_value("Currency", pos.currency, "symbol") or pos.currency,
		"print_receipt_on_order_complete": pos.print_receipt_on_order_complete,
		"custom_use_scanner_fully": pos.custom_use_scanner_fully,
		"custom_allow_credit_sales": pos.custom_allow_credit_sales,
		"custom_allow_return": pos.custom_allow_return,
		"custom_hide_expected_amount": pos.custom_hide_expected_amount,
		"hide_unavailable_items": pos.hide_unavailable_items,
		"custom_default_view": getattr(pos, "custom_default_view", "Grid View"),
		"custom_item_display": "Item Code" if pos.get("custom_item_display") == "Item Code" else "Item Name",
		"custom_whatsap_template": getattr(pos, "custom_whatsap_template", None),
		"custom_email_template": getattr(pos, "custom_email_template", None),
		"custom_enable_whatsapp": getattr(pos, "custom_enable_whatsapp", 0),
		"custom_enable_sms": getattr(pos, "custom_enable_sms", 0),
		"is_zatca_enabled": is_zatca_enabled(),
		"default_customer": default_customer,
		"current_opening_entry": current_opening_entry,
		"custom_scale_barcodes_start_with": pos.custom_scale_barcodes_start_with or "",
		"write_off_limit": pos.write_off_limit or 1.0,
		"custom_allow_write_off": pos.custom_allow_write_off or 0,
		"custom_ignore_write_off_on_partial_returns": pos.custom_ignore_write_off_on_partial_returns or 0,
		"custom_delivery_required": int(getattr(pos, "custom_delivery_required", 0) or 0),
		"allow_discount_change": pos.allow_discount_change or 0,
		"allow_rate_change": pos.allow_rate_change or 0,
	}
	return details


def is_zatca_enabled():
	from klik_pos.api.setup import zatca_state
	return zatca_state(get_current_pos_profile().company)['enabled']
