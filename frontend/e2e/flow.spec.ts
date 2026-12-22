import { expect, test } from "@playwright/test";

const stamp = Date.now();
const owner = { email: `owner${stamp}@example.com`, password: "Correct-horse-9" };

test("owner registers, stocks a product, sells it, and sees real numbers", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Your full name").fill("Test Owner");
  await page.getByLabel("Business name").fill(`E2E Shop ${stamp}`);
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password").fill(owner.password);
  await page.getByRole("button", { name: "Create your business account" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByText("No sales yet")).toBeVisible(); // empty state, no fake numbers

  await page.getByRole("link", { name: "Products" }).click();
  await page.getByRole("button", { name: "Add product" }).first().click();
  await page.getByLabel("Name", { exact: true }).fill("Cola 500ml");
  await page.getByLabel("SKU").fill("COLA-1");
  await page.getByLabel("Barcode").fill("6291041500213");
  await page.getByLabel("Purchase price").fill("40");
  await page.getByLabel("Selling price").fill("60");
  await page.getByLabel("Reorder level").fill("5");
  await page.getByLabel("Opening stock").fill("20");
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page.getByText("Cola 500ml")).toBeVisible();

  await page.getByRole("link", { name: "Point of sale" }).click();
  await page.getByLabel("Scan barcode or enter SKU").fill("6291041500213");
  await page.keyboard.press("Enter");
  await page.getByLabel("Quantity of Cola 500ml").fill("2");
  await expect(page.getByText("120.00").first()).toBeVisible();
  await page.getByRole("button", { name: "Complete sale" }).click();
  await expect(page.getByText("R-000001").first()).toBeVisible();
  await page.getByRole("button", { name: "New sale" }).click();

  await page.getByRole("link", { name: "Inventory" }).click();
  await expect(page.getByText("18").first()).toBeVisible(); // 20 - 2

  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByText("1 sale")).toBeVisible();
  await expect(page.getByText("120.00").first()).toBeVisible();
});

test("signed-out visitors are sent to login and cannot see data", async ({ page }) => {
  await page.goto("/products");
  await expect(page).toHaveURL(/\/login/);
});

test("login rejects a wrong password without revealing which part was wrong", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("nobody@example.com");
  await page.getByLabel("Password").fill("wrong-password-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Incorrect email or password.")).toBeVisible();
});
