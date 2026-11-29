import { expect, test, type Page } from '@playwright/test'

const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`
const email = `cargosmoke${stamp}@shortcut.test`
const username = `cargosmoke${stamp}`
const password = 'correct-horse-battery'
const initialDescription = `Smoke cargo ${stamp} - original notes`
const updatedDescription = `Smoke cargo ${stamp} - updated notes`

function arrivalDateInDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

async function selectPort(page: Page, label: string, portName: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^${label},`) }).click()
  await page
    .getByRole('combobox', { name: new RegExp(`search ${label.toLowerCase()} options`, 'i') })
    .fill(portName)
  await page.getByRole('option', { name: new RegExp(`^${portName},`) }).click()
}

test('register a cargo owner, post cargo, then browse, edit and cancel the listing', async ({
  page,
}) => {
  const arrivalDate = arrivalDateInDays(7)

  await page.goto('/register')
  await page.getByLabel(/^First name/).fill('Cargo')
  await page.getByLabel(/^Last name/).fill('Smoke')
  await page.getByLabel(/^Username/).fill(username)
  await page.getByLabel(/^Email/).fill(email)
  await page.getByLabel(/^Password/).fill(password)
  await page.getByLabel(/^I am a/).selectOption({ label: 'Cargo owner' })
  await page.getByRole('button', { name: /create account/i }).click()

  await expect(page).toHaveURL(/\/profile/)
  await expect(page.getByRole('heading', { name: /your profile/i })).toBeVisible()

  // Post a BULK cargo from Rotterdam to Hamburg, arriving in seven days.
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: /^post cargo$/i })
    .click()
  await expect(page.getByRole('heading', { name: /^post cargo$/i })).toBeVisible()

  await page.getByLabel(/^Weight/).fill('100')
  await page.getByLabel(/^Cargo type/).selectOption({ label: 'Bulk' })
  await page.getByLabel(/^Arrival date/).fill(arrivalDate)
  await selectPort(page, 'Origin port', 'Rotterdam')
  await selectPort(page, 'Destination port', 'Hamburg')
  await page.getByLabel(/^Description/).fill(initialDescription)
  await page.getByRole('button', { name: /^post cargo$/i }).click()

  await expect(page.getByRole('heading', { name: /Rotterdam . Hamburg/ })).toBeVisible()
  await expect(page).toHaveURL(/\/cargos\/(?!new$)[^/]+$/)
  const cargoPath = new URL(page.url()).pathname
  await expect(page.getByText(initialDescription)).toBeVisible()
  await expect(page.getByText('OPEN', { exact: true })).toBeVisible()

  // The new cargo is visible in the marketplace and opens its detail page.
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: /^cargos$/i })
    .click()
  const listingCard = page
    .getByRole('link', { name: /Cargo . Bulk Rotterdam.*Hamburg/ })
    .and(page.locator(`a[href="${cargoPath}"]`))
  await expect(listingCard).toBeVisible()
  await expect(listingCard).toContainText('100 t')
  await expect(listingCard).toContainText('Bulk')
  await listingCard.click()
  await expect(page).toHaveURL(new RegExp(`${cargoPath}/?$`))
  await expect(page.getByText(initialDescription)).toBeVisible()

  // Edit the description and verify the persisted value on the detail page.
  // Wait for the view's own detail fetch: its watcher hydrates the form, and
  // filling before that completes can be overwritten by the late hydration.
  const cargoId = cargoPath.slice(cargoPath.lastIndexOf('/') + 1)
  const detailFetched = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' && response.url().endsWith(`/cargos/${cargoId}`),
  )
  await page.getByRole('link', { name: /^edit$/i }).click()
  await detailFetched
  await expect(page.getByRole('heading', { name: /^edit cargo$/i })).toBeVisible()
  await expect(page.getByLabel(/^Weight/)).toHaveValue('100')
  await page.getByLabel(/^Description/).fill(updatedDescription)
  await page.getByRole('button', { name: /^save changes$/i }).click()
  await expect(page).toHaveURL(new RegExp(`${cargoPath}/?$`))
  await expect(page.getByText(updatedDescription)).toBeVisible()
  await expect(page.getByText(initialDescription)).toHaveCount(0)

  // Cancel (soft-delete) the listing after accepting the confirmation dialog.
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: /^cancel listing$/i }).click()
  await expect(page).toHaveURL(/\/my-listings$/)
  const cancelledListing = page
    .getByRole('tabpanel', { name: /^my cargo$/i })
    .getByRole('listitem')
    .filter({ has: page.locator(`a[href="${cargoPath}"]`) })
  await expect(cancelledListing).toContainText('CANCELLED')

  // Sign out from the account menu.
  await page.getByRole('button', { name: username, exact: true }).click()
  await page
    .getByRole('group', { name: /account menu/i })
    .getByRole('button', { name: /^sign out$/i })
    .click()
  await expect(page.getByRole('link', { name: /^sign in$/i })).toBeVisible()
})
