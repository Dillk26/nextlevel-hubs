// The companies the builder works for. cloud/company.mjs adds and changes them. In the private bucket:
//
//   companies/<id>/settings.json                   name, logo, colors, address, who approves pages, pages per month
//   companies/<id>/usage/<year-month>/<build>.json one small file per page made that month: the page count
//   companies/<id>/hw/, drafts/ and subjects/      the finished pages
//   keys/<SHA-256 of a builder key>                the company the key belongs to, so no usable key is stored here
import crypto from 'node:crypto';
import { listObjects, readObject } from './google.mjs';

export async function readCompany(id) {
  const settings = await readObject(`companies/${id}/settings.json`);
  if (!settings) throw new Error(`There are no settings for the company "${id}".`);
  return { ...JSON.parse(settings), id };
}

// The company a builder key belongs to, or null.
export async function companyByKey(key) {
  const id = key && await readObject(`keys/${crypto.createHash('sha256').update(key).digest('hex')}`);
  return id ? readCompany(String(id)) : null;
}

// Next Level's name, logo and colors are part of the builders, as on the live site, so its settings have no "brand".
export const companyName = (company) => company.brand?.name || 'Next Level Education';

// Months are counted in UTC.
export const usageFolder = (company) => `companies/${company.id}/usage/${new Date().toISOString().slice(0, 7)}/`;
export const pagesThisMonth = async (company) => (await listObjects(usageFolder(company))).length;

// Why a company can't have another page, for the approver's email.
export function limitReached(company) {
  const now = new Date();
  const month = (date) => date.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
  const next = month(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1)));
  return company.pagesPerMonth === 0
    ? `New pages are switched off for ${companyName(company)}.`
    : `${companyName(company)} has used all ${company.pagesPerMonth} pages for ${month(now)}. New pages can be made again from ${next} 1.`;
}
