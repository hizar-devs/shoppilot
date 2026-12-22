"""The permission catalogue and which role gets what. Enforced on the backend only."""

PERMISSIONS = {
    "product.read": "View products", "product.write": "Create, edit and archive products",
    "category.write": "Manage categories",
    "inventory.read": "View stock", "inventory.adjust": "Adjust stock and view movements",
    "sale.create": "Make sales at the POS", "sale.read": "View sales history",
    "sale.discount": "Give discounts", "sale.refund": "Authorise returns and refunds",
    "customer.read": "View customers", "customer.write": "Create and edit customers",
    "supplier.read": "View suppliers", "supplier.write": "Create and edit suppliers",
    "purchase.read": "View purchases", "purchase.write": "Create purchase orders", "purchase.receive": "Receive purchase stock",
    "expense.read": "View expenses", "expense.write": "Record expenses",
    "report.read": "View financial reports and the dashboard",
    "employee.read": "View employees", "employee.write": "Manage employees and their roles",
    "business.settings": "Change business settings", "audit.read": "View the audit log",
    "notification.read": "View notifications", "announcement.write": "Send announcements to the team",
}

_ALL = set(PERMISSIONS)
ROLE_PERMISSIONS = {
    "owner": _ALL,
    "manager": _ALL - {"business.settings", "employee.write"},
    "cashier": {"product.read", "inventory.read", "sale.create", "sale.read", "customer.read", "customer.write",
                "notification.read"},
    "inventory_manager": {"product.read", "product.write", "category.write", "inventory.read", "inventory.adjust",
                          "supplier.read", "supplier.write", "purchase.read", "purchase.write", "purchase.receive",
                          "notification.read"},
}
ROLE_NAMES = {"owner": "Business Owner", "manager": "Business Manager", "cashier": "Cashier",
              "inventory_manager": "Inventory Manager"}
