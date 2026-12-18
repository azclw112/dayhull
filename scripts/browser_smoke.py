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

    lead = locate(".quest-head .row-open").first
    expect(lead).to_contain_text("company ID")
    locate(".hero-goal").click()
    click("Cut the first support response to one hour.")
    click("Save goal")
    expect(lead).to_contain_text("failed imports")
    expect(locate(".today-lane [data-row='ask:3'] .row-open")).to_contain_text("usability study")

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
        expect(mobile.locator(".flow-row.event")).to_have_count(4)
        mobile.locator(".nav-today").click()
        mobile.locator(".quest-head .row-open").first.click()
        expect(mobile.locator(".choice")).to_have_count(3)
        overflow = mobile.locator(".card").evaluate("e => e.scrollWidth - e.clientWidth")
        assert overflow <= 1, (width, overflow)
        mobile.close()
    assert not errors, errors


def rich(browser):
    demo = Path(__file__).resolve().parents[1] / "preview.html"
    errors = []

    def start(width=1420, fixed=False, hour=12):
        page = browser.new_page(
            viewport={"width": width, "height": 900}, has_touch=width < 700, timezone_id="UTC",
            color_scheme="dark" if width < 700 else "light", reduced_motion="reduce",
        )
        if fixed:
            from datetime import datetime, timezone
            page.clock.set_fixed_time(datetime(2027, 3, 8, hour, 0, tzinfo=timezone.utc))
        page.set_default_timeout(6200)
        page.add_init_script("""
            Object.defineProperty(navigator, "geolocation", {
              get() { console.error("Unexpected request for location"); return undefined; }
            });
        """)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: errors.append(r.url[:100]) if r.url.startswith("http") else None)
        page.on("console", lambda m: errors.append(m.text[:180]) if m.type == "error" else None)
        page.goto(demo.as_uri())
        page.locator(".demo-shelf").wait_for()
        return page

    def button(root, name):
        return root.get_by_role("button", name=name, exact=True)

    def example(page, label):
        page.locator(".demo-scroll button").filter(has_text=label).first.click()

    for width, hour, sky, temp in [(1420, 12, ".sun-disc", "20°"), (320, 22, ".moon", "14°")]:
        page = start(width, fixed=True, hour=hour)
        forecast = page.get_by_role("img", name="Sample weather in Port Azure", exact=False)
        expect(forecast).to_be_visible()
        expect(forecast.locator(".weather-temp")).to_have_text(temp)
        expect(forecast.locator(".weather-range")).to_have_text("H 21° L 12° · 30% rain")
        expect(forecast.locator(sky)).to_be_visible()
        assert forecast.locator(".drift").evaluate("e => getComputedStyle(e).animationName") == "none"
        assert page.locator(".hero").evaluate("e => e.scrollWidth <= e.clientWidth + 1")
        if width < 720:
            button(page, "Display").click()
        button(page, "Focus").click()
        expect(page.locator(".home.focus-layout")).to_be_visible()
        button(page, "Lanes").click()
        page.locator(".hero-side .brief-mark").click()
        expect(page.locator(".issue-body-grid")).to_contain_text("30% chance of rain in Port Azure")
        page.close()

    page = start()
    example(page, "Review PDF")
    expect(page.locator(".pdf-preview canvas")).to_be_visible()
    button(page, "Next page").click()
    button(page, "Zoom in").click()
    expect(button(page, "125%")).to_be_visible()
    button(page, "Text").click()
    expect(page.locator(".pdf-preview pre")).to_contain_text("Where teams stopped")
    button(page, "Expand").click()
    modal = page.locator("dialog[open]")
    expect(modal.locator('[role="status"]')).to_have_text("2 / 3")
    button(modal, "Comment on page 2").click()
    note = page.get_by_label("Requested changes", exact=True)
    expect(note).to_have_value("first-import.pdf · page 2 — ")
    note.fill("first-import.pdf · page 2 — explain the denominator")
    button(page, "Send changes").click()
    expect(page.locator(".card-title")).to_contain_text("updated pilot report", timeout=10000)
    expect(page.locator(".file-caption")).to_contain_text("import-revised.pdf")
    page.locator(".previous summary").first.click()
    expect(page.locator(".previous")).to_contain_text("explain the denominator")
    expect(page.locator(".previous .file-caption")).to_contain_text("first-import.pdf")
    page.locator(".steps-button").first.click()
    expect(modal).to_contain_text("picked up the work")
    expect(modal).to_contain_text("Progress")
    page.close()

    page = start()
    example(page, "Photos")
    expect(page.locator(".variant-options img")).to_have_count(3)
    button(page, "Inspect The carafe").click()
    modal = page.locator("dialog[open]")
    expect(modal.locator("img")).to_have_attribute("alt", "carafe.jpg")
    button(modal, "Enlarge carafe.jpg").click()
    expect(button(modal, "Fit carafe.jpg")).to_be_visible()
    button(modal, "Next option").click()
    expect(modal.locator("img")).to_have_attribute("alt", "breakfast.jpg")
    button(modal, "More like this").click()
    expect(page.locator(".variant-options img")).to_have_count(3, timeout=10000)
    for name in ("breakfast.jpg", "linen.jpg", "citrus.jpg"):
        expect(page.locator(f'.variant-options img[alt="{name}"]')).to_have_count(1)
    assert page.locator(".variant-options img").evaluate_all(
        "images => new Set(images.map(i=>i.src)).size === 3"
    )
    expect(page.locator(".variant-draft")).to_have_count(3)
    page.close()

    for index, kind in enumerate(("Reply", "New message", "Forward", "Follow-up")):
        page = start()
        example(page, "Emails")
        page.locator("dialog[open] .model-list button").nth(index).click()
        expect(page.locator(".mail-kind")).to_contain_text(kind)
        if index != 1:
            page.locator(".mail-previous summary").click()
            expect(page.locator(".mail-previous p").first).to_be_visible()
        if index == 1:
            expect(page.locator(".mail-head")).to_contain_text("Bcc")
        if index == 2:
            expect(page.locator(".mail-head")).to_contain_text("Cc")
            page.locator(".mail-attachments summary").click()
            expect(page.locator(".pdf-preview canvas")).to_be_visible()
        if index == 0:
            page.get_by_label("Email subject").fill("Updated subject")
            page.get_by_label("Email body").fill("Try the column headers again.")
            button(page, "Approve edited draft").click()
            expect(page.locator(".finished-text")).to_contain_text("No email was sent", timeout=10000)
            expect(page.locator(".thread")).to_contain_text("Updated subject")
        page.close()

    page = start()
    example(page, "Variations")
    page.locator(".ask-panel .model-pick").click()
    modal = page.locator("dialog[open]")
    button(modal, "Codex").click()
    button(page, "Ask for variations").click()
    button(modal, "5").click()
    modal.locator(".model-list button").filter(has_text="Rival schools").click()
    button(modal, "Ask for 5 variations").click()
    expect(page.locator(".variant-options li")).to_have_count(5, timeout=10000)
    expect(page.locator(".thread")).to_contain_text("Codex")
    page.close()

    page = start()
    example(page, "Chat & models")
    panel = page.locator(".side-panel")
    button(panel, "Next option").click()
    expect(panel.locator(".chat-option strong")).to_contain_text("At the table")
    button(panel, "Use this").click()
    message = panel.get_by_label("Message", exact=True)
    expect(message).to_have_value("Use option B — At the table.")
    panel.locator(".model-pick").click()
    button(page.locator("dialog[open]"), "Codex").click()
    page.locator('button[title="Inbox"]:visible').click()
    expect(page.locator(".dh-inbox")).to_be_visible()
    page.locator('button[title^="Chats ("]:visible').click()
    expect(message).to_have_value("Use option B — At the table.")
    expect(panel.locator(".model-pick")).to_contain_text("Codex")
    button(panel, "Send message").click()
    expect(panel.locator(".chat-log")).to_contain_text("kept option B")
    panel.locator(".steps-button").click()
    expect(page.locator("dialog[open]")).to_contain_text("Selected model · Codex")
    page.keyboard.press("Escape")
    expect(page.locator("dialog[open]")).to_have_count(0)
    button(panel, "Mark unread").click()
    panel.get_by_label("Filter conversations").select_option("unread")
    button(panel, "Mark all read").click()
    expect(panel).to_contain_text("You’re all caught up")
    page.close()

    page = start()
    page.locator('button[title="Inbox"]:visible').click()
    inbox = page.locator(".dh-inbox")
    button(inbox, "Chats").click()
    expect(inbox.locator(".dh-row").first).to_contain_text("Design")
    inbox.locator(".dh-row").first.hover()
    button(inbox, "Reply").first.click()
    expect(inbox.locator("textarea")).to_be_visible()
    expect(inbox.locator(".model-pick")).to_be_visible()
    button(inbox, "Close Inbox").click()
    example(page, "Analytics")
    button(page, "14 days").click()
    button(page, "Usage →").click()
    expect(page.get_by_role("heading", name="Usage", exact=True,level=1)).to_be_visible()
    button(page, "30 days").click()
    expect(page.locator("body")).to_contain_text("By model")
    page.close()

    page = start(fixed=True)
    expect(page.locator(".quest-head")).to_contain_text("Forward the pilot report")
    page.locator(".nav-side").click()
    expect(page.locator(".quest-page .team-row")).to_have_count(2)
    button(page, "Your evening").click()
    page.locator(".evening-settings select").select_option("21")
    button(page, "Save evening").click()
    expect(page.locator(".quest-page")).to_contain_text("21:00")
    button(page, "Do today").first.click()
    expect(page.locator(".quest-page .team-row")).to_have_count(1)
    page.locator(".nav-today").click()
    expect(page.locator(".today-lane")).to_contain_text("weekend class")
    page.locator(".nav-side").click()
    page.locator(".quest-page .team-row-open").first.click()
    page.locator(".card-more .quick-btn").click()
    button(page, "Don’t let me miss this…").click()
    button(page, "Save date").click()
    page.locator(".nav-today").click()
    expect(page.locator(".quest-head")).to_contain_text("studio shelf")
    page.close()

    # The clock is fixed to keep each delivery active until deliberately stopped.
    page = start(fixed=True)
    example(page, "Unblock Product")
    page.locator(".choice").first.click()
    page.locator(".card-delivery .stop-turn").click()
    expect(page.locator(".card-result")).to_contain_text("You stopped Product")
    button(page, "Resume").click()
    expect(page.locator(".card-delivery .stop-turn")).to_be_visible()
    page.close()

    page = start(fixed=True)
    example(page, "Chat & models")
    panel = page.locator(".side-panel")
    message = panel.get_by_label("Message", exact=True)
    message.fill("Please compare these examples")
    upload = panel.locator("input[type=file]")
    good = {"name": "sample.txt", "mimeType": "text/plain", "buffer": b"sample"}
    bad = {"name": "broken.pdf", "mimeType": "application/pdf", "buffer": b"not a document"}
    upload.set_input_files([good, bad])
    expect(panel.locator(".file-error")).to_contain_text("None of the new files")
    expect(panel.locator(".file-pending button")).to_have_count(0)
    expect(button(panel, "Send message")).to_be_disabled()
    button(panel, "Dismiss").click()
    upload.set_input_files([good])
    expect(panel.locator(".file-pending")).to_contain_text("sample.txt")
    button(panel, "Send message").click()
    panel.locator(".talk-send.stop-turn").click()
    expect(panel.locator(".turn-status")).to_contain_text("You stopped Design")
    panel.locator(".turn-status button").click()
    expect(panel.locator(".talk-send.stop-turn")).to_be_visible()
    message.fill("/stop")
    button(panel, "Send message").click()
    expect(panel.locator(".turn-status")).to_contain_text("You stopped Design")
    expect(panel.locator(".chat-log")).not_to_contain_text("/stop")
    page.close()

    page = start(fixed=True)
    card = page.locator("[data-row='ask:2'] .row-open").first
    expect(card).to_contain_text("min left")
    card.click()
    page.locator(".back").first.click()
    page.locator(".hero-goal").click()
    page.get_by_label("Right now", exact=False).first.fill("Only changes that help the first import")
    button(page, "Save goal").click()
    expect(page.locator(".home")).to_contain_text("Only changes that help the first import")
    page.close()

    for width in (320, 390, 768):
        page = start(width)
        for selector in (".nav-chats", ".nav-inbox", ".nav-today"):
            page.locator(selector).click()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        example(page, "Photos")
        button(page, "Inspect Inside the workshop").click()
        modal = page.locator("dialog[open]")
        expect(modal.locator("img")).to_be_visible()
        assert modal.evaluate("e=>e.scrollWidth-e.clientWidth<=1")
        page.close()
    assert not errors, errors[:8]

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", choices=("chromium", "firefox", "webkit"), default="chromium")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = getattr(pw, args.browser).launch()
        try:
            smoke(browser)
            rich(browser)
            print("Passed weather, goals, receipt, return, files, email, models, chats, Inbox, analytics and mobile checks offline.")
        finally:
            browser.close()
