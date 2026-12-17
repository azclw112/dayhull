"""Optional end-to-end checks for the self-contained demo. Build it with bun run preview."""

from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def smoke(browser):
    demo = Path(__file__).resolve().parents[1] / "preview.html"
    if not demo.is_file():
        raise SystemExit("Run bun run preview first.")
    errors = []

    def open_demo(width, touch=False):
        page = browser.new_page(
            viewport={"width": width, "height": 900},
            has_touch=touch,
            color_scheme="dark" if touch else "light",
            reduced_motion="reduce",
        )
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda r: errors.append(r.url) if r.url.startswith("http") else None)
        page.goto(demo.as_uri())
        page.locator(".new-lane").wait_for(timeout=7000)
        return page

    page = open_demo(1420)
    locate = page.locator

    def click(name):
        page.get_by_role("button", name=name, exact=True).click(timeout=5000)

    lead = locate(".new-lane .row-open").first
    expect(lead).to_contain_text("company ID")
    locate(".hero-goal").click()
    click("Cut the first support response to one hour.")
    click("Save goal")
    expect(lead).to_contain_text("failed imports")
    expect(locate(".today-lane .row-open").first).to_contain_text("usability study")

    locate(".hero-goal").click()
    click("Get ten pilot teams through their first import.")
    click("Save goal")
    expect(lead).to_contain_text("company ID")
    lead.click()
    page.keyboard.press("1")
    expect(locate(".choice").first).to_be_focused()
    page.keyboard.press("Enter")
    expect(locate(".returns")).to_contain_text("Check the revised onboarding copy", timeout=9000)
    locate(".returns button").first.click()
    expect(locate(".draft")).to_contain_text("company ID")
    expect(locate(".thread")).to_contain_text("Ask at checkout")
    click("Looks good")
    expect(locate(".returns")).to_contain_text("The revised copy is ready", timeout=9000)
    locate(".returns button").first.click()
    expect(locate(".previous")).to_have_count(2)
    expect(locate(".finished-text")).to_contain_text("No one has been contacted")
    page.close()

    for width in (320, 390, 768):
        mobile = open_demo(width, touch=True)
        mobile.locator(".brief-mark").click()
        expect(mobile.locator(".dial-agenda li")).to_have_count(4)
        mobile.locator(".nav-today").click()
        mobile.locator(".new-lane .row-open").first.click()
        expect(mobile.locator(".choice")).to_have_count(3)
        overflow = mobile.locator(".card").evaluate("e => e.scrollWidth - e.clientWidth")
        assert overflow <= 1, (width, overflow)
        mobile.close()
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            smoke(browser)
            print("Passed goal changes, handoff, return, result, mobile views and offline checks.")
        finally:
            browser.close()
