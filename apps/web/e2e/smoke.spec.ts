import { expect, test } from '@playwright/test'

const stamp = Date.now()
const email = `smoke${stamp}@shortcut.test`
const username = `smoke${stamp}`
const password = 'correct-horse-battery'

test('register, view and edit profile, then log out and back in', async ({ page }) => {
  await page.goto('/register')
  await page.locator('#register-first-name').fill('Smoke')
  await page.locator('#register-last-name').fill('Tester')
  await page.locator('#register-username').fill(username)
  await page.locator('#register-email').fill(email)
  await page.locator('#register-password').fill(password)
  await page.getByLabel('I am a').selectOption('SHIP_OWNER')

  await page.getByRole('button', { name: /create account/i }).click()

  await expect(page).toHaveURL(/\/profile/)
  await expect(page.getByRole('heading', { name: /your profile/i })).toBeVisible()

  // Edit and save.
  await page.locator('#profile-company').fill('Smoke Co')

  // Country combobox: open, type, select.
  await page.locator('#profile-country').click()
  await page.getByPlaceholder(/search countries/i).fill('Portugal')
  await page.getByRole('option', { name: /Portugal/i }).click()

  await page.getByRole('button', { name: /save changes/i }).click()
  await expect(page.getByText(/profile updated/i)).toBeVisible()

  // Logout (account menu).
  await page.locator('button[aria-expanded]').filter({ hasText: /smoke/i }).click()
  await page.getByRole('button', { name: /sign out/i }).click()
  await expect(page.getByRole('link', { name: /sign in/i })).toBeVisible()

  // Log back in.
  await page.goto('/login')
  await page.waitForSelector('#login-email', { timeout: 10000 })
  await page.locator('#login-email').fill(email)
  await page.locator('#login-password').fill(password)
  await page.getByRole('button', { name: /sign in/i }).click()
  await expect(page).toHaveURL(/\/profile/)
  await expect(page.getByRole('heading', { name: /your profile/i })).toBeVisible()
})
