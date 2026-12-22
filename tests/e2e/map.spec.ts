import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { testDatabaseUrl } from "../../scripts/test-db";
import { MEMBER, newSession, OFFICER } from "./helpers";

test("map shows visible members, respects show_on_map, and never exposes exact coordinates", async ({ browser }) => {
  const pool = new Pool({ connectionString: testDatabaseUrl().url, max: 1 });
  const { rows } = await pool.query("select lat, lng from members where geocode_status = 'ok' and lat is not null");
  // seed marks the notice as seen; reset it for the officer so we can check where it appears
  await pool.query(
    "update members set map_notice_seen_at = null where id = (select member_id from member_emails where email = $1)",
    [OFFICER],
  );
  const visibleSql =
    "select count(*)::int n from members where status = 'active' and show_on_map and geocode_status = 'ok' and lat is not null";
  const visible: number = (await pool.query(visibleSql)).rows[0].n;
  await pool.end();
  const shown = (n: number) => `${n} ${n === 1 ? "member" : "members"} shown`;
  expect(rows.length).toBeGreaterThanOrEqual(2);

  const { context, page } = await newSession(browser, OFFICER);
  const html: string[] = [];
  page.on("response", async (r) => {
    if (r.url().startsWith("http://localhost:3101") && /html|json|javascript|x-component|text\/plain/.test(r.headers()["content-type"] ?? "")) {
      html.push(await r.text().catch(() => ""));
    }
  });
  const notice = page.getByText(/You appear on the member map/);
  await expect(page.getByRole("link", { name: "Map" })).toBeVisible();
  await expect(notice).toHaveCount(0); // notice lives only on /map
  await page.goto("/map");
  await expect(page.getByTestId("map-count")).toHaveText(shown(visible)); // inactive people excluded
  await expect(notice).toBeVisible();
  await page.waitForTimeout(500);
  const body = html.join("\n");
  for (const r of rows) {
    expect(body).not.toContain(String(r.lat));
    expect(body).not.toContain(String(r.lng));
  }
  await context.close();

  const m = await newSession(browser, MEMBER);
  const verify = m.page.getByText(/Please verify your contact information/);
  await m.page.goto("/map");
  await expect(verify).toBeVisible(); // seeded members have never edited their own profile
  await m.page.goto("/profile");
  await m.page.getByLabel(/show me on the (member )?map/i).uncheck();
  await m.page.getByRole("button", { name: "Save profile" }).click();
  await expect(m.page.getByText(/saved/i).first()).toBeVisible();
  await m.page.goto("/map");
  await expect(m.page.getByTestId("map-count")).toBeVisible();
  await expect(verify).toHaveCount(0); // saving the profile clears the banner
  await m.context.close();

  const o = await newSession(browser, OFFICER);
  await o.page.goto("/map");
  await expect(o.page.getByTestId("map-count")).toHaveText(shown(visible - 1));
  await o.page.getByRole("button", { name: "Got it" }).click();
  await expect(o.page.getByText(/You appear on the member map/)).toHaveCount(0);
  await o.context.close();
});
