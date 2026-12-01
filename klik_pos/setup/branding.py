"""Keep the shared POS launcher and saved desktop layouts in sync."""
import json

import frappe
from frappe.model.rename_doc import rename_doc


LAYOUT_ICON_FIELDS = (
	'name', 'label', 'app', 'icon_type', 'link_type', 'link', 'link_to', 'logo_url', 'icon_image', 'standard',
)
CHILD_ICON_FIELDS = (*LAYOUT_ICON_FIELDS, 'parent_icon', 'hidden')


def sync_desktop_layouts(icon, *children):
	if not frappe.db.exists('DocType', 'Desktop Layout'):
		return

	for name in frappe.get_all('Desktop Layout', pluck='name'):
		saved_layout = frappe.db.get_value('Desktop Layout', name, 'layout', for_update=True)
		try:
			layout = json.loads(saved_layout or '[]')
		except ValueError:
			continue
		if not isinstance(layout, list) or not layout or not all(isinstance(entry, dict) for entry in layout):
			continue

		by_name = {entry.get('name'): entry for entry in layout}
		parent = by_name.get(icon.name)
		if parent is None:
			parent = next((
				entry for entry in layout
				if entry.get('icon_type') == 'App' and entry.get('name') != 'Open POS'
				and (entry.get('app') == 'klik_pos' or entry.get('link') in ('/klik_pos', '/abs_pos/pos', '/abc_pos/pos'))
			), None)
		changed = sync_layout_entry(layout, parent, icon, LAYOUT_ICON_FIELDS)
		for child in children:
			changed |= sync_layout_entry(layout, by_name.get(child.name) or (by_name.get('Klik POS') if child.name == 'ABC POS Workspace' else None), child, CHILD_ICON_FIELDS)

		if changed:
			frappe.db.set_value('Desktop Layout', name, 'layout', json.dumps(layout), update_modified=False)


def sync_layout_entry(layout, entry, icon, fields):
	values = {field: icon.get(field) for field in fields}
	if entry is None:
		layout.append({
			'idx': max(entry.get('idx') or 0 for entry in layout) + 1,
			'hidden': icon.hidden,
			'parent_icon': icon.parent_icon,
			**values,
		})
		return True
	if any(entry.get(key) != value for key, value in values.items()):
		entry.update(values)
		return True
	return False


def get_workspace_icon():
	name = 'ABC POS Workspace'
	icon = frappe.db.get_value('Desktop Icon', name, list(CHILD_ICON_FIELDS), as_dict=True)
	values = {
		'label': 'POS Setting',
		'logo_url': '/assets/klik_pos/icons/desktop_icons/subtle/pos-setting.svg',
		'parent_icon': None,
		'hidden': 0,
	}
	if icon and any(icon.get(key) != value for key, value in values.items()):
		icon.update(values)
		frappe.db.set_value('Desktop Icon', name, values)
		from frappe.desk.doctype.desktop_icon.desktop_icon import clear_every_users_desktop_icons
		clear_every_users_desktop_icons()
	return icon


def sync_site_branding():
	launcher_icon = '/assets/klik_pos/icons/desktop_icons/subtle/pos.svg'
	if frappe.db.exists('DocType', 'Desktop Icon'):
		names = frappe.get_all('Desktop Icon', filters={
			'app': 'klik_pos', 'icon_type': 'App', 'name': ['!=', 'Open POS'],
		}, pluck='name')
		docs = [frappe.get_doc('Desktop Icon', name) for name in names]
		if not docs:
			doc = frappe.new_doc('Desktop Icon')
			doc.app = 'klik_pos'
			doc.icon_type = 'App'
			docs = [doc]
		workspace = get_workspace_icon()
		for index, doc in enumerate(docs):
			is_new = doc.is_new()
			if not is_new and doc.name != 'POS' and not frappe.db.exists('Desktop Icon', 'POS'):
				rename_doc('Desktop Icon', doc.name, 'POS', ignore_permissions=True)
				doc = frappe.get_doc('Desktop Icon', 'POS')
			doc.label = 'ABC POS'
			doc.standard = 1
			doc.link_type = 'External'
			doc.link_to = None
			doc.link = '/abc_pos/pos'
			doc.logo_url = launcher_icon
			doc.icon_image = launcher_icon
			if is_new and frappe.db.exists('Desktop Icon', 'POS'):
				doc.insert(ignore_permissions=True, set_name='ABC POS Launcher')
			else:
				doc.save(ignore_permissions=True)
			# Frappe syncs the label to the document name on save.
			if doc.label != 'ABC POS':
				doc.db_set('label', 'ABC POS', update_modified=False)
			if index == 0:
				children = frappe.get_all(
					'Desktop Icon',
					filters={'app': 'klik_pos', 'parent_icon': doc.name},
					fields=list(CHILD_ICON_FIELDS),
					order_by='idx asc',
				)
				if workspace:
					children.append(workspace)
				sync_desktop_layouts(doc, *children)
	if not (frappe.flags.in_install or frappe.flags.in_migrate):
		return

	business_name = frappe.db.get_single_value('ABC POS Settings', 'business_name')
	if not business_name or business_name.casefold() in ('abs pos', 'klik pos'):
		frappe.db.set_single_value('ABC POS Settings', 'business_name', 'ABC POS')
