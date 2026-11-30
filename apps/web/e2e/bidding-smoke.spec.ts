import { expect, test, type Page } from '@playwright/test'

const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`
const password = 'correct-horse-battery'
const cargoEmail = `cargo-owner${stamp}@shortcut.test`
const cargoUsername = `cargoowner${stamp}`
const shipEmail = `ship-owner${stamp}@shortcut.test`
const shipUsername = `shipowner${stamp}`
const bidPrice = '250.00'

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

async function register(
  page: Page,
  opts: { email: string; username: string; roleLabel: string; firstName: string },
): Promise<void> {
  await page.goto('/register')
  await page.getByLabel(/^First name/).fill(opts.firstName)
  await page.getByLabel(/^Last name/).fill('Smoke')
  await page.getByLabel(/^Username/).fill(opts.username)
  await page.getByLabel(/^Email/).fill(opts.email)
  await page.getByLabel(/^Password/).fill(password)
  await page.getByLabel(/^I am a/).selectOption({ label: opts.roleLabel })
  await page.getByRole('button', { name: /create account/i }).click()
  await expect(page).toHaveURL(/\/profile/)
  await expect(page.getByRole('heading', { name: /your profile/i })).toBeVisible()
}

async function login(page: Page, email: string): Promise<void> {
  await page.goto('/login')
  await page.waitForSelector('#login-email', { timeout: 10000 })
  await page.locator('#login-email').fill(email)
  await page.locator('#login-password').fill(password)
  await page.getByRole('button', { name: /sign in/i }).click()
  await expect(page).toHaveURL(/\/profile/)
  await expect(page.getByRole('heading', { name: /your profile/i })).toBeVisible()
}

async function signOut(page: Page, username: string): Promise<void> {
  await page.getByRole('button', { name: username, exact: true }).click()
  await page
    .getByRole('group', { name: /account menu/i })
    .getByRole('button', { name: /^sign out$/i })
    .click()
  await expect(page.getByRole('link', { name: /^sign in$/i })).toBeVisible()
}

test('two-sided sealed bid: ship owner bids, cargo owner sees one bid at the submitted price', async ({
  page,
}) => {
  // Register a cargo owner.
  await register(page, {
    email: cargoEmail,
    username: cargoUsername,
    roleLabel: 'Cargo owner',
    firstName: 'Cargo',
  })

  // Post cargo as the cargo owner.
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: /^post cargo$/i })
    .click()
  await expect(page.getByRole('heading', { name: /^post cargo$/i })).toBeVisible()
  await page.getByLabel(/^Weight/).fill('100')
  await page.getByLabel(/^Cargo type/).selectOption({ label: 'Bulk' })
  await page.getByLabel(/^Arrival date/).fill(arrivalDateInDays(7))
  await selectPort(page, 'Origin port', 'Rotterdam')
  await selectPort(page, 'Destination port', 'Hamburg')
  await page.getByRole('button', { name: /^post cargo$/i }).click()
  await expect(page.getByRole('heading', { name: /Rotterdam . Hamburg/ })).toBeVisible()
  await expect(page).toHaveURL(/\/cargos\/(?!new$)[^/]+$/)
  const cargoPath = new URL(page.url()).pathname

  // Sign out the cargo owner; register a ship owner.
  await signOut(page, cargoUsername)
  await register(page, {
    email: shipEmail,
    username: shipUsername,
    roleLabel: 'Ship owner',
    firstName: 'Ship',
  })

  // Open the cargo detail page and place a sealed bid.
  await page.goto(cargoPath)
  await expect(page.getByTestId('auction-panel')).toBeVisible()
  await expect(page.getByRole('button', { name: /^place bid$/i })).toBeVisible()
  await page.getByLabel(/^Your bid \(USD\)$/i).fill(bidPrice)
  await page.getByRole('button', { name: /^place bid$/i }).click()

  // Ship owner sees their own bid at the submitted price.
  await expect(page.getByRole('region', { name: /^your bid$/i })).toContainText(bidPrice)

  // Log back as the cargo owner.
  await signOut(page, shipUsername)
  await login(page, cargoEmail)

  // Detail page shows one bid at the submitted price.
  await page.goto(cargoPath)
  await expect(page.getByTestId('auction-panel')).toBeVisible()
  await expect(page.getByTestId('bid-count')).toHaveText('1')
  const allBids = page.getByLabel(/all bids/i)
  await expect(allBids).toBeVisible()
  await expect(allBids.getByRole('listitem')).toHaveCount(1)
  await expect(allBids.getByRole('listitem').first()).toContainText(bidPrice)
})
