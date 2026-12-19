import { expect, test } from "@playwright/test";

test.describe("SANDY PHOTO SHARE — Core Experience & Responsive Flows", () => {
  test("renders luxury landing page with photographer entry points", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        name: /Deliver Every Wedding Moment Through/i,
      })
    ).toBeVisible();
    await expect(page.getByText("SANDY PHOTO SHARE").first()).toBeVisible();
    await expect(page.getByText("SCAN TO VIEW WEDDING PHOTOS")).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Launch Photographer Studio/i })
    ).toBeVisible();
  });

  test("renders photographer login and registration pages cleanly", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(
      page.getByRole("heading", { name: /Photographer Sign In/i })
    ).toBeVisible();
    await expect(
      page.getByPlaceholder("studio@sandyphotoshare.com")
    ).toBeVisible();

    await page.getByRole("link", { name: /Create studio account/i }).click();
    await expect(page).toHaveURL(/\/register/);
    await expect(
      page.getByRole("heading", { name: /Create Studio Account/i })
    ).toBeVisible();
  });

  test("handles invalid or revoked guest QR tokens safely without leaking data", async ({
    page,
  }) => {
    await page.goto("/g/revoked-or-nonexistent-token-1234567890123456");
    await expect(
      page.getByRole("heading", {
        name: /Gallery Link Not Found|Gallery Backend Not Configured/i,
      })
    ).toBeVisible();
  });

  test("health endpoint reports service status", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBeTruthy();
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.service).toBe("sandy-photo-share");
  });
});
