import { test, expect } from '@playwright/test'
import { comparePages, readPage } from './compare-pages.js'
import { openApp, openArtboard } from './open-pages.js'
import { SCREENS } from './screens.js'

for (const screen of SCREENS) {
  test(`${screen.board} matches its artboard ${screen.tag}`, async ({ browser }, info) => {
    const context = await browser.newContext({ viewport: screen.view, baseURL: info.project.use.baseURL })
    const [designPage, appPage] = [await context.newPage(), await context.newPage()]
    appPage.setDefaultTimeout(8000)
    const errors = []
    appPage.on('pageerror', (e) => errors.push(e.message))

    await openArtboard(designPage, screen.board)
    // Both at the artboard's full height: the app pins its sidebar to the window, the artboard to the page.
    const height = await designPage.evaluate(() => Math.max(innerHeight, document.documentElement.scrollHeight))
    await Promise.all([designPage, appPage].map((p) => p.setViewportSize({ width: screen.view.width, height })))
    const unanswered = await openApp(appPage, screen)
    await appPage.addStyleTag({ content: '.ct-phone-me { display: none }' }) // the way to the profile came after the artboards
    const view = { boardAsOne: screen.boardAsOne }
    const { matched, problems } = comparePages(await designPage.evaluate(readPage, view), await appPage.evaluate(readPage, view), { ignore: screen.ignore })

    await designPage.screenshot({ path: info.outputPath('design.png'), fullPage: true })
    await appPage.screenshot({ path: info.outputPath('app.png'), fullPage: true })
    await context.close()

    expect(errors, 'page errors').toEqual([])
    expect(unanswered, 'API calls without an answer').toEqual([])
    expect(matched, 'parts compared').toBeGreaterThan(8)
    expect(problems, `${matched} parts match`).toEqual([])
  })
}
